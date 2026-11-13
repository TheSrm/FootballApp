import type { Fixture, FixtureEvent, FixtureStatistics } from "./types";

/** Datos del partido preparados para la tarjeta de pronóstico. */
export type FixtureView = Omit<Fixture, "events" | "statistics"> & {
  statistics: FixtureStatistics | null;
  events: FixtureEvent[];
  kickoffLabel: string;
  prediction: { home: number; away: number } | null;
  points: number | null;
};
