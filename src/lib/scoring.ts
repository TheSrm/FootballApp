import type { Fixture, Player, Prediction, Standing } from "./types";

export const POINTS = {
  exact: 3,
  outcome: 1,
} as const;

const outcome = (home: number, away: number) => Math.sign(home - away);

/** Puntos de un pronóstico. `null` si el partido todavía no ha terminado. */
export function pointsFor(
  prediction: Pick<Prediction, "home" | "away">,
  fixture: Fixture,
): number | null {
  if (fixture.status !== "finished") return null;
  if (fixture.homeScore === null || fixture.awayScore === null) return null;

  if (
    prediction.home === fixture.homeScore &&
    prediction.away === fixture.awayScore
  ) {
    return POINTS.exact;
  }
  if (outcome(prediction.home, prediction.away) === outcome(fixture.homeScore, fixture.awayScore)) {
    return POINTS.outcome;
  }
  return 0;
}

export function buildStandings(
  players: Player[],
  predictions: Prediction[],
  fixtures: Fixture[],
): Standing[] {
  const byId = new Map(fixtures.map((f) => [f.id, f]));

  const rows = players.map<Standing>((player) => {
    const mine = predictions.filter((p) => p.playerId === player.id);
    let points = 0;
    let exact = 0;
    let hits = 0;
    let played = 0;

    for (const prediction of mine) {
      const fixture = byId.get(prediction.fixtureId);
      if (!fixture) continue;
      played += 1;
      const pts = pointsFor(prediction, fixture);
      if (pts === null) continue;
      points += pts;
      if (pts === POINTS.exact) exact += 1;
      if (pts > 0) hits += 1;
    }

    return { playerId: player.id, name: player.name, points, exact, hits, played };
  });

  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.exact - a.exact ||
      b.hits - a.hits ||
      a.name.localeCompare(b.name),
  );
}
