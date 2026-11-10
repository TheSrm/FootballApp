import type { Fixture } from "./types";
import { lineMatchesFixture } from "./team-names";

export type RfefMatch = {
  matchday: number;
  line: string;
};

export function parseRfefText(text: string): RfefMatch[] {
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

/** Asigna jornadas únicamente si cada fixture tiene una fila oficial inequívoca. */
export function applyRfefMatchdays(fixtures: Fixture[], matches: RfefMatch[]): boolean {
  let matched = 0;
  const knownTeams = [...new Set(fixtures.flatMap((fixture) => [fixture.home, fixture.away]))];

  for (const fixture of fixtures) {
    const match = matches.find((candidate) =>
      lineMatchesFixture(candidate.line, fixture.home, fixture.away, knownTeams),
    );
    if (!match) continue;
    fixture.matchday = match.matchday;
    matched += 1;
  }

  const complete = fixtures.length > 0 && matched === fixtures.length;
  if (!complete) {
    // Nunca mezclar asignaciones oficiales parciales con jornadas aproximadas.
    for (const fixture of fixtures) fixture.matchday = 0;
  }
  return complete;
}
