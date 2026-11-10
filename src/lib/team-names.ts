/**
 * Normaliza los nombres de ESPN y los calendarios RFEF al mismo nombre
 * canónico. La comparación debe ser exacta: `Barcelona` no es `Espanyol de
 * Barcelona`, y buscar una cadena dentro de otra asigna jornadas incorrectas.
 */
export function normalizeTeamName(name: string): string {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bf\s*c\b/g, "fc")
    .replace(/\br\s*c\b/g, "rc")
    .replace(/\bs\s*d\b/g, "sd")
    .replace(/\bu\s*d\b/g, "ud")
    .replace(/\b(ii|b)\b/g, "b")
    // Barcelona forma parte del nombre legal del Espanyol, pero no de su
    // identidad. La transformación por secuencia no afecta al FC Barcelona.
    .replace(/\bespanyol\s+de\s+barcelona\b/g, "espanyol");

  return normalized
    .replace(/\b(ad|cd|ce|cf|fc|rc|sd|ud|real|club|de|del|la|los|y|futbol|balompie)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function sameTeamName(left: string, right: string): boolean {
  const normalizedLeft = normalizeTeamName(left);
  return normalizedLeft.length > 0 && normalizedLeft === normalizeTeamName(right);
}

export function lineContainsTeam(line: string, team: string): boolean {
  return teamIndexInLine(line, team) !== -1;
}

export function teamIndexInLine(line: string, team: string): number {
  const lineTokens = normalizeTeamName(line).split(" ").filter(Boolean);
  const teamTokens = normalizeTeamName(team).split(" ").filter(Boolean);
  if (teamTokens.length === 0 || teamTokens.length > lineTokens.length) return -1;

  return lineTokens.findIndex((_, index) =>
    teamTokens.every((token, tokenIndex) => lineTokens[index + tokenIndex] === token),
  );
}

export function lineMatchesFixture(
  line: string,
  home: string,
  away: string,
  knownTeams: string[],
): boolean {
  const teamPositions = new Set(
    knownTeams
      .map((team) => teamIndexInLine(line, team))
      .filter((position) => position >= 0),
  );
  const homePosition = teamIndexInLine(line, home);
  const awayPosition = teamIndexInLine(line, away);

  return (
    teamPositions.size === 2 &&
    homePosition >= 0 &&
    awayPosition >= 0 &&
    homePosition < awayPosition
  );
}
