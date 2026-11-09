import type { Fixture } from "./types";

type SofaSeason = { id: number; name: string; year?: string };
type SofaEvent = {
  id?: number;
  startTimestamp?: number;
  homeTeam?: { name?: string; shortName?: string };
  awayTeam?: { name?: string; shortName?: string };
  roundInfo?: { round?: number; name?: string };
};

type SofaPage = { events?: SofaEvent[]; hasNextPage?: boolean };

type OfficialEvent = {
  "@type"?: string;
  startDate?: string;
  homeTeam?: { name?: string };
  awayTeam?: { name?: string };
};

const SOFA_TOURNAMENTS: Record<string, number> = {
  "esp.1": 8,
  "esp.2": 54,
  "uefa.champions": 7,
};

const CALENDAR_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_PAGES = 20;

let cache: {
  expiresAt: number;
  year: number;
  competitions: string;
  byCompetition: Map<string, CalendarEvent[]>;
} | null = null;

type CalendarEvent = {
  home: string;
  away: string;
  kickoff: number;
  matchday: number;
};

function normalizeTeam(name: string): string {
  // ESPN ha devuelto ocasionalmente nombres UTF-8 interpretados como Latin-1
  // (por ejemplo, `AtlÃ©tico`). Reparamos solo para comparar; no modificamos
  // el nombre que se muestra ni el que guarda el fixture.
  const repaired = /[ÃÂ]/.test(name)
    ? new TextDecoder("utf-8").decode(
        Uint8Array.from([...name].map((character) => character.charCodeAt(0))),
      )
    : name;
  return repaired
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(deportivo|club|fc|cf|ud|cd|rcd|sd|real|de|del|the)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function pairKey(home: string, away: string): string {
  return `${normalizeTeam(home)}|${normalizeTeam(away)}`;
}

function seasonLabel(year: number): string {
  return `${String(year).slice(-2)}/${String(year + 1).slice(-2)}`;
}

async function sofaFetch<T>(path: string): Promise<T> {
  const response = await fetch(`https://www.sofascore.com/api/v1${path}`, {
    headers: {
      Accept: "application/json",
      Referer: "https://www.sofascore.com/",
      "User-Agent": "Mozilla/5.0",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`SofaScore respondió ${response.status} para ${path}`);
  return (await response.json()) as T;
}

async function findSeason(tournamentId: number, year: number): Promise<SofaSeason> {
  const payload = await sofaFetch<{ seasons?: SofaSeason[] }>(
    `/unique-tournament/${tournamentId}/seasons`,
  );
  const label = seasonLabel(year);
  const season = payload.seasons?.find((item) => item.name.includes(label));
  if (!season) throw new Error(`SofaScore no tiene la temporada ${label} para ${tournamentId}`);
  return season;
}

async function fetchCompetitionCalendar(
  competition: string,
  year: number,
): Promise<CalendarEvent[]> {
  const tournamentId = SOFA_TOURNAMENTS[competition];
  if (!tournamentId) return [];
  const season = await findSeason(tournamentId, year);
  const events: CalendarEvent[] = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const payload = await sofaFetch<SofaPage>(
      `/unique-tournament/${tournamentId}/season/${season.id}/events/last/${page}`,
    );
    for (const event of payload.events ?? []) {
      const home = event.homeTeam?.name;
      const away = event.awayTeam?.name;
      const matchday = event.roundInfo?.round;
      if (!home || !away || !event.startTimestamp || !matchday) continue;
      events.push({ home, away, kickoff: event.startTimestamp * 1000, matchday });
    }
    if (!payload.hasNextPage) break;
  }
  return events;
}

/**
 * LaLiga publica el calendario en JSON-LD dentro de sus páginas oficiales.
 * Es preferible a SofaScore para las dos competiciones españolas porque es
 * accesible desde el runtime de servidor y cada URL lleva la jornada.
 */
async function fetchLaLigaCalendar(
  competition: string,
  year: number,
): Promise<CalendarEvent[]> {
  const slug = competition === "esp.1" ? "laliga-easports" : "laliga-hypermotion";
  const maxMatchdays = competition === "esp.1" ? 38 : 42;
  const season = `${year}-${String(year + 1).slice(-2)}`;
  const pages = await Promise.all(
    Array.from({ length: maxMatchdays }, async (_, index) => {
      const matchday = index + 1;
      const response = await fetch(
        `https://www.laliga.com/en-GB/${slug}/results/${season}/gameweek-${matchday}`,
        { cache: "no-store", signal: AbortSignal.timeout(10_000) },
      );
      if (!response.ok) return [] as CalendarEvent[];
      const html = await response.text();
      const events: CalendarEvent[] = [];
      const scripts = html.matchAll(
        /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
      );
      for (const script of scripts) {
        try {
          const value = JSON.parse(script[1]) as OfficialEvent | OfficialEvent[];
          const candidates = Array.isArray(value) ? value : [value];
          for (const event of candidates) {
            const home = event.homeTeam?.name;
            const away = event.awayTeam?.name;
            const kickoff = event.startDate ? Date.parse(event.startDate) : NaN;
            if (home && away && Number.isFinite(kickoff)) {
              events.push({ home, away, kickoff, matchday });
            }
          }
        } catch {
          // La página puede contener JSON-LD auxiliar no válido para este uso.
        }
      }
      return events;
    }),
  );
  return pages.flat();
}

async function loadCalendar(
  competitions: string[],
  year: number,
): Promise<Map<string, CalendarEvent[]>> {
  const cacheKey = [...competitions].sort().join(",");
  if (
    cache &&
    cache.expiresAt > Date.now() &&
    cache.year === year &&
    cache.competitions === cacheKey
  ) {
    return cache.byCompetition;
  }
  const entries = await Promise.all(competitions.map(async (competition) => {
    try {
      const events = competition === "esp.1" || competition === "esp.2"
        ? await fetchLaLigaCalendar(competition, year)
        : await fetchCompetitionCalendar(competition, year);
      return [competition, events] as const;
    } catch (error) {
      // Una competición bloqueada (por ejemplo, SofaScore/Champions) no debe
      // impedir que se actualicen las demás fuentes oficiales.
      console.warn(`[calendar] No se pudo cargar ${competition}`, error);
      return [competition, [] as CalendarEvent[]] as const;
    }
  }));
  const byCompetition = new Map(entries);
  cache = {
    expiresAt: Date.now() + CALENDAR_TTL_MS,
    year,
    competitions: cacheKey,
    byCompetition,
  };
  return byCompetition;
}

/**
 * Asigna la jornada oficial de SofaScore a los fixtures conservando el ID de
 * ESPN. La fecha solo se usa para desempatar dos enfrentamientos repetidos.
 */
export async function applyOfficialMatchdays(
  fixtures: Fixture[],
  year: number,
  competitions: string[],
): Promise<{ fixtures: Fixture[]; matched: number }> {
  const calendar = await loadCalendar(competitions, year);
  let matched = 0;
  const used = new Set<string>();

  const result = fixtures.map((fixture) => {
    const candidates = (calendar.get(fixture.competition) ?? []).filter(
      (event) => !used.has(`${fixture.competition}:${event.home}|${event.away}:${event.kickoff}`),
    );
    const exact = candidates.filter(
      (event) => pairKey(event.home, event.away) === pairKey(fixture.home, fixture.away),
    );
    if (exact.length === 0) return fixture;

    const kickoff = Date.parse(fixture.kickoff);
    const selected = exact.sort(
      (a, b) => Math.abs(a.kickoff - kickoff) - Math.abs(b.kickoff - kickoff),
    )[0];
    used.add(`${fixture.competition}:${selected.home}|${selected.away}:${selected.kickoff}`);
    matched += 1;
    return { ...fixture, matchday: selected.matchday };
  });

  return { fixtures: result, matched };
}

export function clearCalendarCache(): void {
  cache = null;
}
