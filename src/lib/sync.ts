import { applyFixtures, getFixtures, getSyncMeta } from "./db";
import type { Fixture, LivePhase, MatchStatus, Stage } from "./types";
import { COMPETITIONS } from "./competitions";
import { applyOfficialMatchdays as applyCalendarMatchdays } from "./calendar";

/**
 * Datos reales desde ESPN para múltiples competiciones (Champions, La Liga,
 * Hypermotion). No necesita API key ni cuenta.
 *
 * Se consulta como mucho cada 10 minutos (ensureFresh), más un botón manual
 * y el endpoint /api/sync para un cron.
 */
const TTL_MS = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const FOOTBALL_DATA_COMPETITIONS: Record<string, string> = {
  "esp.1": "PD",
};
const RFEF_CALENDAR_FILES: Record<string, string> = {
  "esp.1": "Campeonato_de_Primera_Division_0.pdf",
  "esp.2": "Campeonato_de_Segunda_Division.pdf",
};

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
  competitions?: Array<{
    notes?: Array<{ text?: string; headline?: string }>;
    altGameNote?: string | null;
    status?: EspnStatus;
    competitors?: Array<{
      homeAway?: string;
      score?: string;
      team?: {
        displayName?: string;
        shortDisplayName?: string;
        abbreviation?: string;
        logo?: string;
      };
    }>;
  }>;
  status?: EspnStatus;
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
  const stage = STAGES.includes(event.season?.slug as Stage)
    ? (event.season?.slug as Stage)
    : "league-phase";
  const note = comp?.notes?.map((item) => `${item.text ?? ""} ${item.headline ?? ""}`).join(" ") ?? "";
  const leg = /(?:1st|first)\s+leg/i.test(note)
    ? 1
    : /(?:2nd|second)\s+leg/i.test(note)
      ? 2
      : null;

  return {
    id: `espn-${event.id}`,
    competition,
    matchday: 0,
    stage,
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
  const sorted = [...fixtures].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  let matchday = 0;

  // Las eliminatorias tienen una fuente fiable en `season.slug` + `notes`:
  // cada ida y cada vuelta debe ser una jornada distinta, aunque haya pocos
  // partidos y estén separados por una semana.
  const stages = [...new Set(sorted.map((fixture) => fixture.stage))];
  for (const stage of stages) {
    const stageFixtures = sorted.filter((fixture) => fixture.stage === stage);
    const legs = [...new Set(stageFixtures.map((fixture) => fixture.leg))].sort((a, b) => (a ?? 3) - (b ?? 3));
    const groups = stageFixtures.some((fixture) => fixture.leg !== null)
      ? legs.map((leg) => stageFixtures.filter((fixture) => fixture.leg === leg))
      : splitLeagueRounds(stageFixtures, roundSize);

    for (const group of groups) {
      if (group.length === 0) continue;
      matchday += 1;
      for (const fixture of group) fixture.matchday = matchday;
    }
  }
  return sorted;
}

function splitLeagueRounds(fixtures: Fixture[], roundSize: number): Fixture[][] {
  const rounds: Fixture[][] = [];
  let current: Fixture[] = [];
  let firstKickoff = 0;
  for (const fixture of fixtures.sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff))) {
    const kickoff = Date.parse(fixture.kickoff);
    const outsideRoundWindow = current.length > 0 && kickoff - firstKickoff > 5 * DAY;
    if (current.length > 0 && (current.length >= roundSize || outsideRoundWindow)) {
      rounds.push(current);
      current = [];
    }
    if (current.length === 0) firstKickoff = kickoff;
    current.push(fixture);
  }
  if (current.length > 0) rounds.push(current);
  return rounds;
}

type FootballDataMatch = {
  utcDate?: string;
  matchday?: number | null;
  homeTeam?: { name?: string | null };
  awayTeam?: { name?: string | null };
};

type RfefMatch = {
  matchday: number;
  line: string;
};

function rfefCalendarUrl(code: string, year: number): string | null {
  const file = RFEF_CALENDAR_FILES[code];
  return file ? `https://rfef.es/sites/default/files/${year}-06/${file}` : null;
}

function compactTeamName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(ii|b)\b/g, "b")
    .replace(/\b(ad|cd|ce|cf|fc|rc|sd|ud|real|club|de|del|la|los|y|deportivo|futbol|balompie)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function rfefLineContainsTeam(line: string, team: string): boolean {
  const compactLine = compactTeamName(line);
  const compactTeam = compactTeamName(team);
  return compactTeam.length >= 4 && compactLine.includes(compactTeam);
}

function parseRfefText(text: string): RfefMatch[] {
  const matches: RfefMatch[] = [];
  let matchday: number | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const header = line.match(/^Jornada\s+(\d+)/i);
    if (header) {
      matchday = Number(header[1]);
      continue;
    }
    if (matchday !== null && line && !/^#?\s*Campeonato|^Calendario|^\d+\s+\d+\//i.test(line)) {
      matches.push({ matchday, line });
    }
  }
  return matches;
}

async function fetchRfefMatchdays(code: string, year: number): Promise<RfefMatch[]> {
  const url = rfefCalendarUrl(code, year);
  if (!url) return [];

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/pdf" },
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) throw new Error(`RFEF respondió ${response.status} para ${code}`);
    // Carga diferida: pdf-parse puede acceder a APIs de Node al inicializarse
    // y no debe formar parte del módulo que renderiza la portada.
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: Buffer.from(await response.arrayBuffer()) });
    try {
      return parseRfefText((await parser.getText()).text);
    } finally {
      await parser.destroy();
    }
  } catch (directError) {
    // Algunas redes bloquean la cadena TLS de rfef.es. Jina devuelve el texto
    // del mismo PDF sin cambiar la fuente ni el contenido del calendario.
    const proxyUrl = `https://r.jina.ai/http://${url.slice("https://".length)}`;
    const response = await fetch(proxyUrl, {
      headers: { Accept: "text/plain" },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw directError;
    const matches = parseRfefText(await response.text());
    if (matches.length === 0) throw directError;
    return matches;
  }
}

function applyRfefMatchdays(fixtures: Fixture[], matches: RfefMatch[]): boolean {
  let matched = 0;
  for (const fixture of fixtures) {
    const match = matches.find(
      (candidate) =>
        rfefLineContainsTeam(candidate.line, fixture.home) &&
        rfefLineContainsTeam(candidate.line, fixture.away),
    );
    if (!match) continue;
    fixture.matchday = match.matchday;
    matched += 1;
  }
  return matched >= Math.ceil(fixtures.length * 0.8);
}

function normalizedTeam(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(fc|cf|sd|cd|ud|real|club|de|del|la|los|y)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function teamsMatch(espnName: string, officialName: string): boolean {
  const left = normalizedTeam(espnName);
  const right = normalizedTeam(officialName);
  return left === right || left.includes(right) || right.includes(left);
}

async function fetchOfficialMatchdays(code: string, year: number): Promise<FootballDataMatch[]> {
  const competition = FOOTBALL_DATA_COMPETITIONS[code];
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!competition || !token) return [];

  const response = await fetch(
    `https://api.football-data.org/v4/competitions/${competition}/matches?season=${year}`,
    {
      headers: { "X-Auth-Token": token, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    },
  );
  if (!response.ok) throw new Error(`football-data.org respondió ${response.status} para ${code}`);
  const payload = (await response.json()) as { matches?: FootballDataMatch[] };
  return payload.matches ?? [];
}

function applyOfficialMatchdays(fixtures: Fixture[], matches: FootballDataMatch[]): boolean {
  const withRound = matches.filter(
    (match) => match.matchday !== null && match.matchday !== undefined && match.utcDate,
  );
  let matched = 0;
  for (const fixture of fixtures) {
    const kickoff = Date.parse(fixture.kickoff);
    const candidates = withRound
      .filter((match) => teamsMatch(fixture.home, match.homeTeam?.name ?? "") && teamsMatch(fixture.away, match.awayTeam?.name ?? ""))
      .sort((a, b) => Math.abs(Date.parse(a.utcDate!) - kickoff) - Math.abs(Date.parse(b.utcDate!) - kickoff));
    const match = candidates[0];
    if (!match || Math.abs(Date.parse(match.utcDate!) - kickoff) > 14 * DAY) continue;
    fixture.matchday = match.matchday!;
    matched += 1;
  }
  return matched >= Math.ceil(fixtures.length * 0.8);
}

async function syncCompetition(code: string, year: number): Promise<Fixture[]> {
  const [current, next] = await Promise.all([
    fetchYear(code, year),
    fetchYear(code, year + 1).catch(() => [] as EspnEvent[]),
  ]);

  const events = [...current, ...next].filter(
    (event) => event.season?.year === year,
  );
  if (events.length === 0) return [];

  const fixtures = events.map((e) => toFixture(e, code)).filter((f): f is Fixture => f !== null);
  try {
    const rfefMatches = await fetchRfefMatchdays(code, year);
    if (applyRfefMatchdays(fixtures, rfefMatches)) return fixtures;
  } catch (error) {
    console.warn(`[sync] no se pudo obtener el calendario oficial de RFEF para ${code}:`, error instanceof Error ? error.message : error);
  }

  // football-data.org no ofrece SD en el plan del token actual. No se consulta
  // para Hypermotion: ESPN sigue siendo la fuente de sus partidos y esta
  // competición usa el agrupador local como respaldo.
  if (FOOTBALL_DATA_COMPETITIONS[code] && process.env.FOOTBALL_DATA_TOKEN) {
    try {
      const officialMatches = await fetchOfficialMatchdays(code, year);
      if (applyOfficialMatchdays(fixtures, officialMatches)) return fixtures;
    } catch (error) {
      console.warn(`[sync] no se pudieron obtener las jornadas oficiales de ${code}:`, error instanceof Error ? error.message : error);
    }
  }
  return groupMatchdays(fixtures);
}

async function runSync(): Promise<SyncResult> {
  const year = seasonYear();
  try {
    const allFixtures: Fixture[] = [];
    for (const comp of COMPETITIONS) {
      const fixtures = await syncCompetition(comp.code, year).catch(() => [] as Fixture[]);
      allFixtures.push(...fixtures);
    }

    if (allFixtures.length === 0) {
      return { ok: false, error: `ESPN no devolvió partidos para la temporada ${year}/${year + 1}.` };
    }

    const previous = await getFixtures();
    try {
      const official = await applyCalendarMatchdays(
        allFixtures,
        year,
        COMPETITIONS.map((competition) => competition.code),
      );
      allFixtures.splice(0, allFixtures.length, ...official.fixtures);
      console.info(`[calendar] SofaScore: ${official.matched}/${allFixtures.length} jornadas reconciliadas`);
    } catch (error) {
      // Si el calendario externo falla, conservar la jornada ya validada de la
      // base de datos antes de recurrir a la heurística para fixtures nuevos.
      const oldById = new Map(previous.map((fixture) => [fixture.id, fixture.matchday]));
      for (const fixture of allFixtures) {
        const oldMatchday = oldById.get(fixture.id);
        if (oldMatchday) fixture.matchday = oldMatchday;
      }
      console.warn("[calendar] No se pudo actualizar SofaScore; se conservan jornadas previas", error);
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
