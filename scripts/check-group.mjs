import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const g = await client.query("select slug, name, competition, competitions from groups where slug = 'PglNM93Nh_OU'");
  console.log("Group:", JSON.stringify(g.rows[0]));
  const f = await client.query("select competition, count(*)::int as n from fixtures group by competition");
  console.log("Fixtures:", JSON.stringify(f.rows));
} finally {
  client.release();
  await pool.end();
}