import { applyFixtures, getSyncMeta } from "./db";
import type { Fixture, FixtureEvent, FixtureStatistics, LivePhase, MatchStatus, Stage } from "./types";
import { COMPETITIONS } from "./competitions";
import { isSpanishLeague, loadCalendar, officialMatchday } from "./laliga-matchdays";

/**
 * Datos reales desde ESPN para múltiples competiciones (Champions, La Liga,
 * Hypermotion). No necesita API key ni cuenta.
 *
 * Se consulta como mucho cada 10 minutos (ensureFresh), más un botón manual
 * y el endpoint /api/sync para un cron.
 */
const TTL_MS = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

function scoreboardUrl(code: string): string {
  return `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard`;
}

type EspnStatus = {
  period?: number;
  displayClock?: string;
  type?: {
    state?: string;
    completed?: boolean;
    name?: string;
    detail?: string;
  };
};

type EspnEvent = {
  id?: string;
  date?: string;
  season?: { year?: number; slug?: string };
  status?: EspnStatus;
  competitions?: Array<{
    notes?: Array<{ text?: string; headline?: string }>;
    status?: EspnStatus;
    competitors?: Array<{
      homeAway?: string;
      score?: string;
      team?: {
        id?: string;
        displayName?: string;
        shortDisplayName?: string;
        abbreviation?: string;
        logo?: string;
      };
      statistics?: Array<{ name?: string; displayValue?: string }>;
    }>;
    details?: Array<{
      type?: { text?: string };
      clock?: { displayValue?: string };
      team?: { id?: string };
      scoringPlay?: boolean;
      yellowCard?: boolean;
      redCard?: boolean;
      penaltyKick?: boolean;
      ownGoal?: boolean;
      athletesInvolved?: Array<{ displayName?: string }>;
    }>;
  }>;
};

export type SyncResult =
  | { ok: true; fixtures: number; matchdays: number; updatedAt: string; skipped?: boolean }
  | { ok: false; error: string };

function seasonYear(now = new Date()): number {
  const fromEnv = Number(process.env.FOOTBALL_SEASON);
  if (Number.isInteger(fromEnv) && fromEnv > 2000) return fromEnv;
  const year = now.getUTCFullYear();
  return now.getUTCMonth() >= 6 ? year : year - 1;
}

async function fetchYear(code: string, year: number): Promise<EspnEvent[]> {
  const url = `${scoreboardUrl(code)}?dates=${year}&limit=500`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error(`ESPN respondió ${response.status} para ${code}`);
  const payload = (await response.json()) as { events?: EspnEvent[] };
  return payload.events ?? [];
}

function mapStatus(event: EspnEvent): MatchStatus {
  const state = event.competitions?.[0]?.status?.type?.state ?? event.status?.type?.state;
  const completed =
    event.competitions?.[0]?.status?.type?.completed ?? event.status?.type?.completed;
  if (completed || state === "post") return "finished";
  if (state === "in") return "live";
  return "scheduled";
}

function parseScore(value: string | undefined): number | null {
  if (value === undefined || value === "") return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

function liveInfo(event: EspnEvent): {
  clock: string | null;
  phase: LivePhase | null;
} {
  const status = event.competitions?.[0]?.status ?? event.status;
  const name = status?.type?.name ?? "";
  const period = status?.period ?? 0;
  const detail = status?.type?.detail;
  const clock =
    (detail && /\d/.test(detail) ? detail : status?.displayClock) || null;

  if (!status || status.type?.state !== "in") return { clock: null, phase: null };
  if (name.includes("HALFTIME")) return { clock: null, phase: "Descanso" };
  if (name.includes("SHOOTOUT") || name.includes("PENALT")) {
    return { clock, phase: "Penaltis" };
  }
  if (period >= 3) return { clock, phase: "Prórroga" };
  if (period === 1) return { clock, phase: "1T" };
  if (period === 2) return { clock, phase: "2T" };
  return { clock, phase: null };
}

const STAGES: Stage[] = [
  "league-phase",
  "knockout-round-playoffs",
  "round-of-16",
  "quarterfinals",
  "semifinals",
  "final",
];

function toFixture(event: EspnEvent, competition: string): Fixture | null {
  const comp = event.competitions?.[0];
  const home = comp?.competitors?.find((c) => c.homeAway === "home");
  const away = comp?.competitors?.find((c) => c.homeAway === "away");
  if (!event.id || !event.date || !home?.team?.displayName || !away?.team?.displayName) {
    return null;
  }

  const status = mapStatus(event);
  const hasScore = status !== "scheduled";
  const live = liveInfo(event);
  const note = comp?.notes?.map((item) => `${item.text ?? ""} ${item.headline ?? ""}`).join(" ") ?? "";
  const leg = /(?:1st|first)\s+leg/i.test(note)
    ? 1
    : /(?:2nd|second)\s+leg/i.test(note)
      ? 2
      : null;
  const teamNames = new Map(
    (comp?.competitors ?? []).map((competitor) => [competitor.team?.id ?? "", competitor.team?.displayName ?? ""]),
  );
  const events: FixtureEvent[] = (comp?.details ?? []).flatMap((detail) => {
    const type = detail.type?.text?.toLowerCase() ?? "";
    const kind = detail.scoringPlay || (type.includes("goal") && !type.includes("missed"))
      ? "goal"
      : detail.redCard
        ? "red-card"
        : detail.yellowCard
          ? "yellow-card"
          : null;
    const team = teamNames.get(detail.team?.id ?? "");
    if (!kind || !team) return [];
    return [{
      kind,
      minute: detail.clock?.displayValue ?? null,
      player: detail.athletesInvolved?.[0]?.displayName ?? null,
      team,
      ownGoal: detail.ownGoal ?? false,
      penalty: detail.penaltyKick ?? false,
    }];
  });
  const toTeamStatistics = (homeAway: "home" | "away") => {
    const values = comp?.competitors?.find((competitor) => competitor.homeAway === homeAway)?.statistics ?? [];
    const read = (name: string): number | null => {
      const value = values.find((stat) => stat.name === name)?.displayValue;
      if (!value) return null;
      const parsed = Number(value.replace("%", ""));
      return Number.isFinite(parsed) ? parsed : null;
    };
    return {
      possession: read("possessionPct"),
      shots: read("totalShots"),
      shotsOnTarget: read("shotsOnTarget"),
      corners: read("wonCorners"),
      fouls: read("foulsCommitted"),
    };
  };
  const teamStatistics = { home: toTeamStatistics("home"), away: toTeamStatistics("away") };
  const statistics: FixtureStatistics | null = Object.values(teamStatistics.home).some((value) => value !== null) ||
    Object.values(teamStatistics.away).some((value) => value !== null)
    ? teamStatistics
    : null;

  return {
    id: `espn-${event.id}`,
    competition,
    matchday: 0,
    stage: STAGES.includes(event.season?.slug as Stage)
      ? (event.season?.slug as Stage)
      : "league-phase",
    leg,
    home: home.team.displayName,
    away: away.team.displayName,
    homeAbbr: home.team.abbreviation ?? null,
    awayAbbr: away.team.abbreviation ?? null,
    homeLogo: home.team.logo ?? null,
    awayLogo: away.team.logo ?? null,
    kickoff: event.date,
    status,
    homeScore: hasScore ? parseScore(home.score) : null,
    awayScore: hasScore ? parseScore(away.score) : null,
    liveClock: live.clock,
    livePhase: live.phase,
    events,
    statistics,
  };
}

function matchesPerRound(competition: string): number {
  if (competition === "esp.2") return 11;
  if (competition === "esp.1") return 10;
  return 18; // Champions
}

function groupMatchdays(fixtures: Fixture[]): Fixture[] {
  const competition = fixtures[0]?.competition ?? "uefa.champions";
  const roundSize = matchesPerRound(competition);
  const sorted = [...fixtures].sort(
    (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff),
  );
  let matchday = 0;
  let previous: Fixture | null = null;
  let countInRound = 0;

  for (const fixture of sorted) {
    const sameStage = previous?.stage === fixture.stage;
    const close =
      previous !== null &&
      Date.parse(fixture.kickoff) - Date.parse(previous.kickoff) <= 3 * DAY;
    const roundFull = countInRound >= roundSize;

    if (!previous || !sameStage || (!close && countInRound >= Math.ceil(roundSize / 2)) || roundFull) {
      matchday += 1;
      countInRound = 0;
    }
    fixture.matchday = matchday;
    countInRound += 1;
    previous = fixture;
  }
  return sorted;
}

async function syncCompetition(code: string, year: number): Promise<Fixture[]> {
  const [current, next] = await Promise.all([
    fetchYear(code, year),
    fetchYear(code, year + 1),
  ]);

  const events = [...current, ...next].filter(
    (event) => event.season?.year === year,
  );
  if (events.length === 0) return [];

  if (!isSpanishLeague(code)) {
    return groupMatchdays(events.map((e) => toFixture(e, code)).filter((f): f is Fixture => f !== null));
  }

  const calendar = await loadCalendar(code, year);
  const fixtures: Fixture[] = [];
  const assigned = new Set<string>();
  for (const event of new Map(events.map(event => [event.id, event])).values()) {
    const fixture = toFixture(event, code);
    if (!fixture) throw new Error(`Partido ESPN incompleto para ${code}: ${event.id}`);
    const competitors = event.competitions?.[0]?.competitors;
    const homeId = competitors?.find(c => c.homeAway === "home")?.team?.id;
    const awayId = competitors?.find(c => c.homeAway === "away")?.team?.id;
    if (fixture.leg !== null) throw new Error(`Eliminatoria LaLiga todavía no configurada: ${fixture.home} - ${fixture.away}`);
    fixture.matchday = officialMatchday(calendar, homeId ?? "", awayId ?? "");
    const pairing = `${homeId}:${awayId}`;
    if (assigned.has(pairing)) throw new Error(`Cruce ESPN repetido para ${code}; revisa las eliminatorias`);
    assigned.add(pairing);
    fixtures.push(fixture);
  }
  const expected = calendar.reduce((total, round) => total + round.matches.length, 0);
  if (fixtures.length !== expected) throw new Error(`Calendario ESPN incompleto para ${code}: ${fixtures.length}/${expected}`);
  return fixtures;
}

async function runSync(): Promise<SyncResult> {
  const year = seasonYear();
  try {
    const competitions = await Promise.all(COMPETITIONS.map(async (comp) => {
      // No guardar un calendario parcial: el backend JSON elimina los pronósticos
      // de los partidos ausentes. Fallar antes de escribir protege los existentes.
      const fixtures = await syncCompetition(comp.code, year);
      if (fixtures.length === 0) throw new Error(`ESPN no devolvió partidos para ${comp.code}`);
      return fixtures;
    }));
    const allFixtures = competitions.flat();

    if (allFixtures.length === 0) {
      return { ok: false, error: `ESPN no devolvió partidos para la temporada ${year}/${year + 1}.` };
    }

    await applyFixtures(allFixtures, "espn");

    const matchdays = new Set(allFixtures.map((f) => `${f.competition}-${f.matchday}`)).size;
    return {
      ok: true,
      fixtures: allFixtures.length,
      matchdays,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}

export function hasLiveWindow(fixtures: Fixture[]): boolean {
  const now = Date.now();
  return fixtures.some((fixture) => {
    const kickoff = Date.parse(fixture.kickoff);
    return fixture.status === "live" || (fixture.status === "scheduled" && kickoff <= now + 15 * 60 * 1000);
  });
}

export async function ensureFresh(maxAgeMs = TTL_MS): Promise<SyncResult> {
  const meta = await getSyncMeta();
  if (meta.lastSync && Date.now() - Date.parse(meta.lastSync) < maxAgeMs) {
    return {
      ok: true,
      fixtures: meta.fixtures,
      matchdays: 0,
      updatedAt: meta.lastSync,
      skipped: true,
    };
  }
  return runSync();
}

export async function syncFixtures(): Promise<SyncResult> {
  return runSync();
}
