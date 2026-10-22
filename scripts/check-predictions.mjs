import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const res = await client.query("select count(*)::int as n from predictions");
  console.log("Predictions:", res.rows[0].n);
  const fix = await client.query("select id from fixtures limit 5");
  console.log("Sample fixture IDs:", fix.rows.map(r => r.id));
} finally {
  client.release();
  await pool.end();
}