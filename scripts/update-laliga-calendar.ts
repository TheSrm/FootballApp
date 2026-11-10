// Solo genera el respaldo versionado. No importa la app ni accede a la BD.
import { writeFile } from "node:fs/promises";
import { validateCalendar } from "../src/lib/laliga-matchdays";

async function main() {
const calendars: Record<string, unknown> = {};
for (const [code, id] of [["esp.1", 1], ["esp.2", 2]] as const) {
  const response = await fetch(`https://assets.laliga.com/assets/calendar/calendar-102-${id}.json`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`LaLiga: ${response.status}`);
  calendars[code] = validateCalendar(await response.json(), code).map(round => ({
    gameweek_week: round.gameweek_week,
    matches: round.matches.map(({ match_id, local_slug, away_slug }) => ({ match_id, local_slug, away_slug })),
  }));
}
await writeFile(new URL("../src/lib/data/laliga-2026.json", import.meta.url), JSON.stringify({ season: 2026, calendars }, null, 2) + "\n");
console.log("Calendarios validados: Primera 380 partidos; Hypermotion 462 partidos.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
