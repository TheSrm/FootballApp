const code = "esp.1";
const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=2026&limit=10`;
const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(9000) });
const payload = await res.json();
const event = payload.events?.[0];
console.log(JSON.stringify(event, null, 2).slice(0, 2000));