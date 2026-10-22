import { Pool } from "pg";
import fs from "node:fs";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const d = JSON.parse(fs.readFileSync("backups/porra-2026-10-20T18-18-19.json", "utf8"));
  console.log("backup Sergio id:", d.tables.players[0].id);
  const res = await client.query("select id, name, group_id from memberships where name = $1", ["Sergio"]);
  console.log("current Sergio:", res.rows);
} finally {
  client.release();
  await pool.end();
}