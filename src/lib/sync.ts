import { applyFixtures, getSyncMeta } from "./db";
import type { Fixture, LivePhase, MatchStatus, Stage } from "./types";

/**
 * Datos reales de la Champions desde el endpoint público de ESPN.
 * No necesita API key ni cuenta: devuelve el calendario completo de la
 * temporada, horarios en UTC, estado (programado / en juego / final) y marcador.
 *
 * Se consulta como mucho cada 10 minutos (ensureFresh), más un botón manual
 * y el endpoint /api/sync para un cron.
 */
const SCOREBOARD =
  "https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard";
const TTL_MS = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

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
};

export type SyncResult =
  | { ok: true; fixtures: number; matchdays: number; updatedAt: string; skipped?: boolean }
  | { ok: false; error: string };

export function seasonYear(now = new Date()): number {
  const fromEnv = Number(process.env.FOOTBALL_SEASON);
  if (Number.isInteger(fromEnv) && fromEnv > 2000) return fromEnv;
  const year = now.getUTCFullYear();
  // La temporada empieza en julio: antes de esa fecha seguimos en la anterior.
  return now.getUTCMonth() >= 6 ? year : year - 1;
}

async function fetchYear(year: number): Promise<EspnEvent[]> {
  const url = `${SCOREBOARD}?dates=${year}&limit=500`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error(`ESPN respondió ${response.status}`);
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

/**
 * Minuto y fase del partido, tal cual los da ESPN. El reloj solo tiene sentido
 * mientras se juega; en el descanso se queda en la fase.
 */
function liveInfo(event: EspnEvent): {
  clock: string | null;
  phase: LivePhase | null;
} {
  const status = event.competitions?.[0]?.status ?? event.status;
  const name = status?.type?.name ?? "";
  const period = status?.period ?? 0;
  // `detail` suele ser el minuto ("67'"), pero a veces es texto ("2nd Half").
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

function toFixture(event: EspnEvent): Fixture | null {
  const competition = event.competitions?.[0];
  const home = competition?.competitors?.find((c) => c.homeAway === "home");
  const away = competition?.competitors?.find((c) => c.homeAway === "away");
  if (!event.id || !event.date || !home?.team?.displayName || !away?.team?.displayName) {
    return null;
  }

  const status = mapStatus(event);
  const hasScore = status !== "scheduled";
  const live = liveInfo(event);

  return {
    id: `espn-${event.id}`,
    matchday: 0, // se asigna al agrupar en jornadas
    stage: STAGES.includes(event.season?.slug as Stage)
      ? (event.season?.slug as Stage)
      : "league-phase",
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

/**
 * Agrupa los partidos en jornadas/tandas. Dentro de una fase, los partidos de
 * una misma jornada caen en días consecutivos; entre jornadas pasan 2-3 semanas.
 */
function groupMatchdays(fixtures: Fixture[]): Fixture[] {
  const sorted = [...fixtures].sort(
    (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff),
  );
  let matchday = 0;
  let previous: Fixture | null = null;

  for (const fixture of sorted) {
    const sameStage = previous?.stage === fixture.stage;
    const close =
      previous !== null && Date.parse(fixture.kickoff) - Date.parse(previous.kickoff) <= 5 * DAY;
    if (!previous || !sameStage || !close) matchday += 1;
    fixture.matchday = matchday;
    previous = fixture;
  }
  return sorted;
}

async function runSync(): Promise<SyncResult> {
  const year = seasonYear();
  try {
    const [current, next] = await Promise.all([
      fetchYear(year),
      fetchYear(year + 1).catch(() => [] as EspnEvent[]),
    ]);

    const events = [...current, ...next].filter(
      (event) => event.season?.year === year,
    );
    if (events.length === 0) {
      return { ok: false, error: `ESPN no devolvió partidos para la temporada ${year}/${year + 1}.` };
    }

    const fixtures = groupMatchdays(
      events.map(toFixture).filter((f): f is Fixture => f !== null),
    );

    await applyFixtures(fixtures, "espn");

    return {
      ok: true,
      fixtures: fixtures.length,
      matchdays: new Set(fixtures.map((f) => f.matchday)).size,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error desconocido al sincronizar.",
    };
  }
}

let inFlight: Promise<SyncResult> | null = null;

/** Fuerza una sincronización (comparte la petición si ya hay una en curso). */
export function syncFixtures(): Promise<SyncResult> {
  if (!inFlight) {
    inFlight = runSync().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

/**
 * ¿Hay partidos en juego? Incluye los que acaban de empezar y ESPN todavía no
 * ha marcado como `live`, para no quedarnos con el 0-0 inicial.
 */
export function hasLiveWindow(fixtures: Fixture[]): boolean {
  const now = Date.now();
  return fixtures.some((fixture) => {
    if (fixture.status === "live") return true;
    if (fixture.status === "finished") return false;
    const kickoff = Date.parse(fixture.kickoff);
    return !Number.isNaN(kickoff) && kickoff <= now && now - kickoff < 3 * 60 * 60 * 1000;
  });
}

/** Sincroniza solo si los datos tienen más de 10 minutos. */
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
  return syncFixtures();
}
