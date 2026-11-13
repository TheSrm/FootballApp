import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import { pathToFileURL } from "node:url";

test("procesos JSON rechazan una descarga anterior sin modificar el fichero", async () => {
  const dbPath = path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), `porra-order-${randomUUID()}.json`);
  const moduleUrl = pathToFileURL(path.resolve("src/lib/db-json.ts")).href;
  const run = (start: number, score: number) => new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
    const code = `
      import { applyFixtures } from ${JSON.stringify(moduleUrl)};
      const fixture = { id: 'espn-synthetic', competition: 'uefa.champions', kickoff: '2030-01-01T00:00:00Z', homeScore: ${score} };
      try { await applyFixtures([fixture], 'espn', 2026, ${start}); }
      catch (error) { console.error(error.message); process.exitCode = 1; }
    `;
    const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], {
      env: { ...process.env, PORRA_DB_PATH: dbPath, DATABASE_URL: "" },
    });
    let stderr = "";
    child.stderr.on("data", (data) => { stderr += data; });
    child.on("error", reject);
    child.on("close", (exitCode) => resolve({ code: exitCode, stderr }));
  });
  try {
    assert.equal((await run(200, 2)).code, 0);
    const before = await fs.readFile(dbPath, "utf8");
    const stale = await run(100, 1);
    assert.equal(stale.code, 1);
    assert.match(stale.stderr, /obsoleta/);
    assert.equal(await fs.readFile(dbPath, "utf8"), before);
    assert.equal(JSON.parse(before).fixtures.find((f: { id: string }) => f.id === "espn-synthetic").homeScore, 2);
  } finally {
    await fs.unlink(dbPath).catch(() => {});
  }
});

test("dos procesos compiten por el bloqueo JSON antes de actualizar fixtures", { timeout: 15000 }, async () => {
  const dbPath = path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), `porra-contention-${randomUUID()}.json`);
  const moduleUrl = pathToFileURL(path.resolve("src/lib/db-json.ts")).href;
  await fs.writeFile(dbPath, JSON.stringify({ accounts: [], memberships: [], sessions: [], groups: [], fixtures: [], predictions: [], lastSync: null, source: "fallback" }));
  const code = `
    import { promises as fs } from 'node:fs';
    import { applyFixtures } from ${JSON.stringify(moduleUrl)};
    const [role, dbPath] = process.argv.slice(1);
    const mkdir = fs.mkdir;
    fs.mkdir = async (...args) => {
      try { return await mkdir(...args); }
      catch (error) {
        if (role === 'waiting' && args[0] === dbPath + '.lock' && error.code === 'EEXIST') process.send('contended');
        throw error;
      }
    };
    const writeFile = fs.writeFile;
    fs.writeFile = async (...args) => {
      if (role === 'holding' && String(args[0]).startsWith(dbPath + '.') && String(args[0]).endsWith('.tmp')) {
        process.send('holding');
        await new Promise(resolve => process.once('message', resolve));
      }
      return writeFile(...args);
    };
    const fixture = { id: 'espn-synthetic', competition: 'uefa.champions', kickoff: '2030-01-01T00:00:00Z', homeScore: role === 'holding' ? 2 : 1 };
    try { await applyFixtures([fixture], 'espn', 2026, role === 'holding' ? 200 : 100); process.send('applied'); }
    catch (error) { process.send('error:' + error.message); }
    process.disconnect();
  `;
  const start = (role: string) => spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code, role, dbPath], {
    env: { ...process.env, PORRA_DB_PATH: dbPath, DATABASE_URL: "" },
    stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  const holding = start("holding");
  let waiting: ReturnType<typeof start> | undefined;
  const messages = (child: ReturnType<typeof start>) => {
    const received: string[] = [];
    const waiters: (() => void)[] = [];
    child.on("message", (message) => { received.push(String(message)); waiters.splice(0).forEach((wake) => wake()); });
    const waitFor = async (predicate: (message: string) => boolean) => {
      while (!received.some(predicate)) {
        if (child.exitCode !== null) throw new Error(`Proceso terminó sin mensaje esperado: ${received.join(", ")}`);
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          child.once("exit", resolve);
        });
      }
    };
    return { received, waitFor };
  };
  const first = messages(holding);
  try {
    await first.waitFor((message) => message === "holding");
    waiting = start("waiting");
    const second = messages(waiting);
    await second.waitFor((message) => message === "contended");
    assert.equal(second.received.some((message) => message === "applied" || message.startsWith("error:")), false);
    holding.send("release");
    await first.waitFor((message) => message === "applied");
    await second.waitFor((message) => message.startsWith("error:"));
    assert.match(second.received.find((message) => message.startsWith("error:"))!, /obsoleta/);
    const stored = JSON.parse(await fs.readFile(dbPath, "utf8"));
    assert.equal(stored.fixtures[0].homeScore, 2);
    assert.equal(stored.syncStartedAt, 200);
  } finally {
    if (holding.connected) holding.kill();
    if (waiting?.connected) waiting.kill();
    await fs.unlink(dbPath).catch(() => {});
  }
});

test("el timeout de un lock JSON no lo elimina e indica cómo actuar", async () => {
  const dbPath = path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), `porra-lock-${randomUUID()}.json`);
  const previous = process.env.PORRA_DB_PATH;
  process.env.PORRA_DB_PATH = dbPath;
  await fs.mkdir(`${dbPath}.lock`);
  try {
    const db = await import("./db-json");
    let now = 0;
    const clock = mock.method(Date, "now", () => { now += 40000; return now; });
    try {
      await assert.rejects(db.savePushSubscription("endpoint", "key", "auth", null), (error: Error) => {
        assert.match(error.message, /Tiempo de espera agotado/);
        assert.ok(error.message.includes(`${dbPath}.lock`));
        assert.match(error.message, /ningún escritor siga activo/);
        return true;
      });
    } finally { clock.mock.restore(); }
    assert.ok((await fs.stat(`${dbPath}.lock`)).isDirectory());
  } finally {
    await fs.rmdir(`${dbPath}.lock`);
    if (previous === undefined) delete process.env.PORRA_DB_PATH;
    else process.env.PORRA_DB_PATH = previous;
  }
});
