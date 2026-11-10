// Comprobación real sin importar sync/db ni guardar partidos o pronósticos.
import { officialMatchday, validateCalendar } from "../src/lib/laliga-matchdays";
import snapshot from "../src/lib/data/laliga-2026.json";

async function main() {
  for (const code of ["esp.1", "esp.2"] as const) {
    const rounds = validateCalendar(snapshot.calendars[code], code);
    const assigned = new Set<string>();
    for (const year of [2026, 2027]) {
      const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${year}&limit=500`, {
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`ESPN: ${response.status}`);
      const data = await response.json();
      for (const event of data.events.filter((e: { season?: { year?: number } }) => e.season?.year === 2026)) {
        const competitors = event.competitions[0].competitors as { homeAway: string; team: { id: string } }[];
        const home = competitors.find(c => c.homeAway === "home")!.team.id;
        const away = competitors.find(c => c.homeAway === "away")!.team.id;
        officialMatchday(rounds, home, away);
        const key = `${home}:${away}`;
        if (assigned.has(key)) throw new Error(`Cruce duplicado ${code}: ${key}`);
        assigned.add(key);
      }
    }
    const expected = rounds.flatMap(r => r.matches).length;
    if (assigned.size !== expected) throw new Error(`${code}: ${assigned.size}/${expected}`);
    console.log(`${code}: ${assigned.size}/${expected} partidos ESPN con jornada oficial inequívoca.`);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
