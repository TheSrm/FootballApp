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

export type EvolutionLine = {
  playerId: string;
  name: string;
  /** Posición estable en la porra, para asignar siempre el mismo color. */
  slot: number;
  /** Puntos acumulados al cierre de la última jornada. */
  total: number;
  /** Un valor por jornada de `Evolution.matchdays`. */
  values: number[];
};

export type Evolution = {
  matchdays: number[];
  /** Ordenadas como la clasificación: más puntos primero. */
  lines: EvolutionLine[];
  max: number;
};

/**
 * Puntos acumulados jornada a jornada. Solo cuentan los partidos terminados;
 * las jornadas en juego aparecen al final para que se vea que siguen abiertas.
 */
export function buildEvolution(
  players: Player[],
  predictions: Prediction[],
  fixtures: Fixture[],
): Evolution {
  const started = fixtures.filter(
    (fixture) => fixture.status === "finished" || fixture.status === "live",
  );
  if (started.length === 0) return { matchdays: [], lines: [], max: 0 };

  const matchdays = [...new Set(started.map((fixture) => fixture.matchday))].sort(
    (a, b) => a - b,
  );
  const byId = new Map(fixtures.map((fixture) => [fixture.id, fixture]));

  const perPlayer = new Map<string, Map<number, number>>();
  for (const prediction of predictions) {
    const fixture = byId.get(prediction.fixtureId);
    if (!fixture) continue;
    const points = pointsFor(prediction, fixture);
    if (points === null) continue;

    const byMatchday = perPlayer.get(prediction.playerId) ?? new Map<number, number>();
    byMatchday.set(
      fixture.matchday,
      (byMatchday.get(fixture.matchday) ?? 0) + points,
    );
    perPlayer.set(prediction.playerId, byMatchday);
  }

  const lines = players
    .map<EvolutionLine>((player, slot) => {
      const byMatchday = perPlayer.get(player.id);
      let running = 0;
      const values = matchdays.map((matchday) => {
        running += byMatchday?.get(matchday) ?? 0;
        return running;
      });
      return { playerId: player.id, name: player.name, slot, total: running, values };
    })
    .sort(
      (a, b) =>
        b.total - a.total ||
        a.name.localeCompare(b.name),
    );

  return {
    matchdays,
    lines,
    max: lines.reduce((top, line) => Math.max(top, line.total), 0),
  };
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
