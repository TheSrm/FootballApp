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
    // Nombres oficiales completos que ESPN publica abreviados (y viceversa).
    // Aplicar estas equivalencias antes de retirar prefijos genéricos evita
    // que los apodos/sufijos geográficos rompan la identidad del equipo.
    .replace(/\brcd\s+espanyol\s+de\s+barcelona\b/g, "espanyol")
    .replace(/\breal\s+racing\s+club\s+de\s+santander\b/g, "racing santander")
    .replace(/\brayo\s+vallecano\s+de\s+madrid\b/g, "rayo vallecano")
    .replace(/\bdeportivo\s+alaves\b/g, "alaves")
    .replace(/\bclub\s+atletico\s+osasuna\b/g, "osasuna")
    .replace(/\breal\s+sociedad\s+de\s+futbol\b/g, "real sociedad")
    .replace(/\breal\s+betis\s+balompie\b/g, "real betis")
    .replace(/\brc\s+celta\s+de\s+vigo\b/g, "celta vigo")
    .replace(/\breal\s+sporting\s+de\s+gijon\b/g, "sporting gijon")
    .replace(/\bf\s*c\b/g, "fc")
    .replace(/\br\s*c\b/g, "rc")
    .replace(/\bs\s*d\b/g, "sd")
    .replace(/\bu\s*d\b/g, "ud")
    .replace(/\b(ii|b)\b/g, "b");

  return normalized
    .replace(/\b(ad|cd|ce|cf|fc|rc|sd|ud|club|de|del|la|los|y|futbol|balompie)\b/g, " ")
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
