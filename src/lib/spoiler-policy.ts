/** La jornada se identifica por competición y número, no por la vista seleccionada. */
type MatchdayFixture = { competition: string; matchday: number; status: string };

export function createSpoilerPolicy<T extends MatchdayFixture>(fixtures: readonly T[], enabled: boolean) {
  const incomplete = new Map<string, Set<number>>();
  const known = new Map<string, Set<number>>();
  for (const fixture of fixtures) {
    const knownDays = known.get(fixture.competition) ?? new Set<number>();
    knownDays.add(fixture.matchday);
    known.set(fixture.competition, knownDays);
    if (fixture.status === "finished") continue;
    const days = incomplete.get(fixture.competition) ?? new Set<number>();
    days.add(fixture.matchday);
    incomplete.set(fixture.competition, days);
  }
  const hideResult = (fixture: MatchdayFixture) =>
    enabled && (!known.get(fixture.competition)?.has(fixture.matchday) ||
      (incomplete.get(fixture.competition)?.has(fixture.matchday) ?? false));
  const hideStandings = (scope: readonly T[]) =>
    scope.some((fixture) => hideResult(fixture) && fixture.status !== "scheduled");
  return { hideResult, hideStandings };
}
