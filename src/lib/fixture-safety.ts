import type { Fixture } from "./types";

export function validSeason(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 2000;
}

export type LegacySeason = { id: string; season: number };

/** La evidencia se vuelve a contrastar bajo el mismo bloqueo que la escritura. */
export function classifyLegacy(existing: Pick<Fixture, "id" | "competition" | "season">[], incoming: Fixture[], season: number | undefined, evidence: LegacySeason[]): void {
  const byId = new Map(existing.map((fixture) => [fixture.id, fixture]));
  const incomingIds = new Set(incoming.map((fixture) => fixture.id));
  const seen = new Set<string>();
  for (const item of evidence) {
    const old = byId.get(item.id);
    if (!validSeason(season) || !validSeason(item.season) || item.season >= season ||
        !/^espn-\d+$/.test(item.id) || seen.has(item.id) || incomingIds.has(item.id) ||
        !old || old.competition !== "uefa.champions" || old.season != null) {
      throw new Error(`Evidencia de temporada incompatible: ${item.id}`);
    }
    seen.add(item.id);
    old.season = item.season;
  }
}

/** Comprueba identidad y completitud antes de modificar ningún dato. */
export function validateFixtures(existing: Pick<Fixture, "id" | "competition" | "season">[], incoming: Fixture[], season?: number): void {
  if (season !== undefined && !validSeason(season)) throw new Error("Temporada inválida");
  if (!incoming.length) throw new Error("Calendario vacío");
  const ids = new Set<string>();
  const previous = new Map(existing.map((f) => [f.id, f]));
  for (const fixture of incoming) {
    if (typeof fixture.id !== "string" || !fixture.id.trim() || fixture.id !== fixture.id.trim() || !fixture.competition?.trim()) throw new Error("ID o competición inválidos");
    if (ids.has(fixture.id)) throw new Error(`ID duplicado: ${fixture.id}`);
    ids.add(fixture.id);
    if (fixture.season != null && fixture.season !== season) throw new Error(`Temporada incompatible: ${fixture.id}`);
    const old = previous.get(fixture.id);
    if (old && (old.competition !== fixture.competition || (old.season != null && old.season !== season))) throw new Error(`ID de partido incompatible: ${fixture.id}`);
  }
  const competitions = new Set(incoming.map((f) => f.competition));
  for (const old of existing) {
    const unknownChampions = old.competition === "uefa.champions" && old.id.startsWith("espn-") && old.season == null;
    if (competitions.has(old.competition) && ((old.season ?? null) === (season ?? null) || unknownChampions) && !ids.has(old.id)) {
      throw new Error(`Calendario incompleto para ${old.competition}: falta ${old.id}`);
    }
  }
}
