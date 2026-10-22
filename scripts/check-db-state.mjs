import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const preds = await client.query(`
    select m.name, f.competition, f.matchday, count(*)::int as n
    from predictions pr
    join memberships m on m.id = pr.membership_id
    join fixtures f on f.id = pr.fixture_id
    group by m.name, f.competition, f.matchday
    order by m.name, f.competition, f.matchday
  `);
  console.log("=== PREDICCIONES EN DB ===");
  let total = 0;
  for (const r of preds.rows) {
    console.log(`${r.name} | ${r.competition} | J${r.matchday} | ${r.n} predicciones`);
    total += r.n;
  }
  console.log(`\nTotal: ${total} predicciones`);

  const groups = await client.query("select slug, name, competitions from groups");
  console.log("\n=== GRUPOS ===");
  for (const g of groups.rows) console.log(g.slug, g.name, g.competitions);

  const fixCount = await client.query("select competition, count(*)::int as n from fixtures group by competition");
  console.log("\n=== FIXTURES ===");
  for (const f of fixCount.rows) console.log(f.competition, f.n);
} finally {
  client.release();
  await pool.end();
}