import snapshot from "./data/laliga-2026.json";

type CalendarMatch = { match_id: number; local_slug: string; away_slug: string };
export type CalendarRound = { gameweek_week: number; matches: CalendarMatch[] };

// Identidades explícitas: no se comparan nombres por subcadenas ni por fechas.
const teams: Record<string, string> = {
  "96": "d-alaves", "2922": "getafe-cf", "1068": "atletico-de-madrid", "99": "malaga-cf",
  "85": "rc-celta", "97": "c-a-osasuna", "90": "rc-deportivo", "3751": "elche-c-f",
  "88": "rcd-espanyol", "1538": "levante-ud", "83": "fc-barcelona", "93": "athletic-club",
  "87": "r-racing-club", "102": "villarreal-cf", "86": "real-madrid", "89": "real-sociedad",
  "243": "sevilla-fc", "101": "rayo-vallecano", "94": "valencia-cf", "244": "real-betis",
  "6832": "ud-almeria", "7320": "eldense", "20179": "fc-andorra", "5404": "ad-ceuta-fc",
  "12597": "burgos", "8447": "cordoba-cf", "3842": "cadiz-cf", "131858": "rc-celta-b",
  "3752": "sd-eibar", "245": "cd-tenerife", "9812": "girona-fc", "17534": "cd-leganes",
  "98": "ud-las-palmas", "2737": "albacete-bp", "84": "rcd-mallorca", "95": "r-valladolid-cf",
  "92": "real-oviedo", "3747": "granada-cf", "20983": "r-sociedad-b", "4438": "cd-castellon",
  "3788": "real-sporting", "11487": "ce-sabadell",
};

export function isSpanishLeague(code: string): boolean {
  return code === "esp.1" || code === "esp.2";
}

/** Rechaza calendarios parciales, duplicados y equipos repetidos en una jornada. */
export function validateCalendar(value: unknown, code: string): CalendarRound[] {
  if (!isSpanishLeague(code) || !value || typeof value !== "object") {
    throw new Error(`Calendario LaLiga inválido para ${code}`);
  }
  const count = code === "esp.1" ? 38 : 42;
  const size = code === "esp.1" ? 10 : 11;
  const rounds = Object.values(value) as CalendarRound[];
  const regular = rounds.filter(r => r?.gameweek_week >= 1 && r.gameweek_week <= count);
  if (regular.length !== count || new Set(regular.map(r => r.gameweek_week)).size !== count) {
    throw new Error(`Calendario LaLiga incompleto para ${code}`);
  }
  const ids = new Set<number>();
  const pairs = new Set<string>();
  const allTeams = new Set<string>();
  for (const round of regular) {
    if (!Number.isInteger(round.gameweek_week) || !Array.isArray(round.matches) || round.matches.length !== size) {
      throw new Error(`Jornada LaLiga inválida para ${code}`);
    }
    const roundTeams = new Set<string>();
    for (const match of round.matches) {
      const pair = `${match?.local_slug}|${match?.away_slug}`;
      if (!Number.isInteger(match?.match_id) || typeof match.local_slug !== "string" ||
          typeof match.away_slug !== "string" || !match.local_slug || !match.away_slug ||
          match.local_slug === "por-determinar" || match.away_slug === "por-determinar" ||
          ids.has(match.match_id) || pairs.has(pair) || roundTeams.has(match.local_slug) ||
          roundTeams.has(match.away_slug) || match.local_slug === match.away_slug) {
        throw new Error(`Cruce LaLiga inválido o duplicado para ${code}`);
      }
      ids.add(match.match_id);
      pairs.add(pair);
      roundTeams.add(match.local_slug);
      roundTeams.add(match.away_slug);
      allTeams.add(match.local_slug);
      allTeams.add(match.away_slug);
    }
  }
  if (allTeams.size !== size * 2) throw new Error(`Equipos LaLiga inválidos para ${code}`);
  return regular;
}

export function officialMatchday(rounds: CalendarRound[], homeId: string, awayId: string): number {
  const home = teams[homeId];
  const away = teams[awayId];
  const candidates = rounds.filter(r => r.matches.some(m => m.local_slug === home && m.away_slug === away));
  if (!home || !away || candidates.length !== 1) {
    throw new Error(`No se puede asignar la jornada oficial al cruce ESPN ${homeId}-${awayId}`);
  }
  return candidates[0].gameweek_week;
}

const lastGood = new Map<string, CalendarRound[]>();

export async function loadCalendar(code: string, year: number): Promise<CalendarRound[]> {
  // El ID de temporada es del proveedor, no se deduce sumando años.
  if (year !== 2026) throw new Error(`Calendario oficial LaLiga no configurado para ${year}/${year + 1}`);
  const competition = code === "esp.1" ? 1 : 2;
  const key = `${year}:${code}`;
  try {
    const response = await fetch(`https://assets.laliga.com/assets/calendar/calendar-102-${competition}.json`, {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error(`LaLiga respondió ${response.status}`);
    const rounds = validateCalendar(await response.json(), code);
    lastGood.set(key, rounds);
    return rounds;
  } catch (error) {
    console.warn("[sync] LaLiga no disponible; se usa calendario validado de respaldo:", error instanceof Error ? error.message : error);
    return lastGood.get(key) ?? validateCalendar(snapshot.calendars[code as keyof typeof snapshot.calendars], code);
  }
}
