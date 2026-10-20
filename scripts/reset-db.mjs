// Borra grupos, cuentas, sesiones, pronósticos y calendario. La siguiente
// petición vuelve a descargar el calendario de la Champions.
//
// Con DATABASE_URL definida limpia Postgres; si no, borra data/db.json.
import { promises as fs } from "node:fs";
import path from "node:path";

async function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  try {
    const raw = await fs.readFile(path.join(process.cwd(), ".env.local"), "utf8");
    const match = raw.match(/^\s*DATABASE_URL\s*=\s*(.+)$/m);
    return match ? match[1].trim().replace(/^["']|["']$/g, "") : null;
  } catch {
    return null;
  }
}

const databaseUrl = await loadDatabaseUrl();

if (databaseUrl) {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  const { rows } = await client.query(
    "select to_regclass('public.memberships') as memberships, to_regclass('public.players') as players",
  );

  if (rows[0].memberships) {
    await client.query(
      `truncate table
         predictions, sessions, memberships, accounts,
         fixtures, groups, settings, sync_runs`,
    );
  } else if (rows[0].players) {
    await client.query("truncate table predictions, fixtures, players, groups, meta");
  }

  await client.end();
  console.log("Base de datos Postgres vaciada.");
} else {
  const file =
    process.env.PORRA_DB_PATH ?? path.join(process.cwd(), "data", "db.json");
  await fs.rm(file, { force: true });
  console.log(`Base de datos local borrada (${file}).`);
}
