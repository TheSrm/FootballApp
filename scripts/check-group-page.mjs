import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  // Check if group has competitions
  const g = await client.query("select id, slug, name, competition, competitions from groups where slug = 'PglNM93Nh_OU'");
  console.log("Group:", JSON.stringify(g.rows[0]));
  
  // Check fixtures by competition
  const f = await client.query("select competition, count(*)::int as n, min(matchday) as min_md, max(matchday) as max_md from fixtures group by competition");
  console.log("Fixtures by competition:", JSON.stringify(f.rows));
  
  // Check if any fixture has null competition
  const nullComp = await client.query("select count(*)::int as n from fixtures where competition is null");
  console.log("Null competition:", nullComp.rows[0].n);
} finally {
  client.release();
  await pool.end();
}