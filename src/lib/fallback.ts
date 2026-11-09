import type { Db, Fixture } from "./types";

/**
 * Calendario de respaldo: solo se usa si ESPN no responde en el primer
 * arranque (sin internet, endpoint caído). En cuanto la sincronización
 * funciona, se sustituye por el calendario real.
 */
const HOUR = 60 * 60 * 1000;

function fixture(
  id: string,
  matchday: number,
  home: string,
  away: string,
  offsetMs: number,
  score: [number, number] | null = null,
  status: Fixture["status"] = "scheduled",
): Fixture {
  return {
    id,
    competition: "uefa.champions",
    matchday,
    stage: "league-phase",
    leg: null,
    home,
    away,
    homeAbbr: null,
    awayAbbr: null,
    homeLogo: null,
    awayLogo: null,
    kickoff: new Date(Date.now() + offsetMs).toISOString(),
    status,
    homeScore: score?.[0] ?? null,
    awayScore: score?.[1] ?? null,
    liveClock: null,
    livePhase: null,
  };
}

export function fallbackDb(): Db {
  const fixtures: Fixture[] = [
    fixture("fallback-1", 1, "Real Madrid", "Dortmund", -3 * HOUR, [2, 1], "finished"),
    fixture("fallback-2", 1, "Manchester City", "Club Brugge", -1 * HOUR, [3, 0], "finished"),
    fixture("fallback-3", 1, "Inter", "Arsenal", 2 * HOUR),
    fixture("fallback-4", 1, "Paris SG", "Benfica", 4 * HOUR),
    fixture("fallback-5", 1, "Barcelona", "Liverpool", 26 * HOUR),
    fixture("fallback-6", 1, "Atlético", "PSV", 28 * HOUR),
    fixture("fallback-7", 1, "Bayern", "Slavia Praga", 28 * HOUR + 2 * HOUR),
    fixture("fallback-8", 1, "Leverkusen", "Juventus", 30 * HOUR),
  ];

  return {
    accounts: [],
    memberships: [],
    sessions: [],
    groups: [],
    fixtures,
    predictions: [],
    lastSync: null,
    source: "fallback",
  };
}
