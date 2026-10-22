import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const res = await client.query(
    "select competition, matchday, count(*)::int as n, min(kickoff)::text as first, max(kickoff)::text as last from fixtures group by competition, matchday order by competition, matchday"
  );
  let currentComp = null;
  for (const row of res.rows) {
    if (row.competition !== currentComp) {
      currentComp = row.competition;
      console.log(`\n=== ${row.competition} ===`);
    }
    console.log(`  J${row.matchday}: ${row.n} partidos (${row.first.slice(0,10)} a ${row.last.slice(0,10)})`);
  }
} finally {
  client.release();
  await pool.end();
}