import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const res = await client.query("select id, slug, name from groups");
  console.log("Groups:", res.rows);
  const m = await client.query("select id, name, group_id from memberships");
  console.log("Memberships:", m.rows);
} finally {
  client.release();
  await pool.end();
}