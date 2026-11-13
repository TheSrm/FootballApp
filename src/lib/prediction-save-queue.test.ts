import assert from "node:assert/strict";
import test from "node:test";
import { createPredictionSaveQueue } from "./prediction-save-queue";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test("serializa por partido sin bloquear otros partidos ni aplicar respuestas antiguas", async () => {
  const enqueue = createPredictionSaveQueue();
  const first = deferred<string>();
  const second = deferred<string>();
  const events: string[] = [];
  let version = 1;
  const old = enqueue("a", () => version === 1, () => {
    events.push("start old");
    return first.promise;
  }, (result) => events.push(result), () => events.push("old error"));
  await Promise.resolve();
  version = 2;
  const latest = enqueue("a", () => version === 2, () => {
    events.push("start latest");
    return second.promise;
  }, (result) => events.push(result), () => events.push("latest error"));
  const other = enqueue("b", () => true, async () => {
    events.push("start other");
    return "other saved";
  }, (result) => events.push(result), () => events.push("other error"));
  await other;
  assert.deepEqual(events, ["start old", "start other", "other saved"]);
  first.resolve("old saved");
  await old;
  await Promise.resolve();
  assert.deepEqual(events, ["start old", "start other", "other saved", "start latest"]);
  second.resolve("latest saved");
  await latest;
  assert.equal(events.at(-1), "latest saved");
});

test("omite trabajos obsoletos en espera y errores de peticiones obsoletas", async () => {
  const enqueue = createPredictionSaveQueue();
  const first = deferred<string>();
  const events: string[] = [];
  let version = 1;
  const old = enqueue("a", () => version === 1, () => first.promise,
    (result) => events.push(result), () => events.push("old error"));
  await Promise.resolve();
  version = 2;
  const skipped = enqueue("a", () => version === 2, async () => {
    events.push("should not start");
    return "skipped";
  }, (result) => events.push(result), () => events.push("skipped error"));
  version = 3;
  const latest = enqueue("a", () => version === 3, async () => "latest",
    (result) => events.push(result), () => events.push("latest error"));
  first.reject(new Error("network"));
  await Promise.all([old, skipped, latest]);
  assert.deepEqual(events, ["latest"]);
});

test("un error vigente se comunica y no bloquea el siguiente guardado", async () => {
  const enqueue = createPredictionSaveQueue();
  const events: string[] = [];
  const failed = enqueue("a", () => true, async () => { throw new Error("network"); },
    () => events.push("saved"), () => events.push("error"));
  const next = enqueue("a", () => true, async () => "saved",
    (result) => events.push(result), () => events.push("error"));
  await Promise.all([failed, next]);
  assert.deepEqual(events, ["error", "saved"]);
});

test("un trabajo en cola sobrevive al desmontaje y notifica el éxito sin actualizar la vista", async () => {
  const enqueue = createPredictionSaveQueue();
  const first = deferred<string>();
  const events: string[] = [];
  let mounted = true;
  const running = enqueue("a", () => true, () => first.promise, () => {}, () => {});
  await Promise.resolve();
  const queued = enqueue("a", () => true, async () => {
    events.push("started");
    return "saved";
  }, () => { if (mounted) events.push("view"); }, () => {}, () => events.push("refresh"));
  mounted = false;
  first.resolve("first");
  await Promise.all([running, queued]);
  assert.deepEqual(events, ["started", "refresh"]);
});

test("un éxito obsoleto sigue notificando el resultado sin actualizar la vista", async () => {
  const enqueue = createPredictionSaveQueue();
  const pending = deferred<string>();
  const events: string[] = [];
  let current = true;
  const task = enqueue("a", () => current, () => pending.promise,
    () => events.push("view"), () => events.push("error"), () => events.push("refresh"));
  await Promise.resolve();
  current = false;
  pending.resolve("saved");
  await task;
  assert.deepEqual(events, ["refresh"]);
});

test("los errores de callbacks no bloquean la cola ni se confunden con fallos del guardado", async () => {
  const enqueue = createPredictionSaveQueue();
  const events: string[] = [];
  const first = enqueue("a", () => true, async () => "ok",
    () => { throw new Error("result callback"); }, () => events.push("unexpected error"),
    () => { throw new Error("settled callback"); });
  const second = enqueue("a", () => true, async () => { throw new Error("save"); },
    () => {}, () => { throw new Error("error callback"); });
  const third = enqueue("a", () => true, async () => "ok",
    () => events.push("continued"), () => events.push("unexpected error"));
  const fourth = enqueue("a", () => { throw new Error("current callback"); }, async () => "ok",
    () => events.push("unexpected result"), () => events.push("unexpected error"));
  const fifth = enqueue("a", () => true, async () => "ok",
    () => events.push("continued again"), () => events.push("unexpected error"));
  await Promise.all([first, second, third, fourth, fifth]);
  assert.deepEqual(events, ["continued", "continued again"]);
});
