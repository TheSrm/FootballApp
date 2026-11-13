// Keep this selection aligned with the backends' default getFixtures() scope.
export const activeFixturesSql = `
  f.competition = any($1::text[])
  and f.season is not distinct from (s.value->'activeSeasons'->>f.competition)::int`;

export function groupCompetitions(group) {
  return group.competitions ?? (group.competition ? [group.competition] : ["uefa.champions"]);
}

export function activeJsonFixtures(db, group) {
  const competitions = groupCompetitions(group);
  return (db.fixtures ?? []).filter((fixture) => {
    const competition = fixture.competition ?? "uefa.champions";
    return competitions.includes(competition) &&
      (fixture.season ?? null) === (db.activeSeasons?.[competition] ?? null);
  });
}
