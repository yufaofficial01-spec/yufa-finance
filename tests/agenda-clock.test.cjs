const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

test("agenda clock arms the next exact minute boundary", async () => {
  const { nextMinuteBoundary } = await import("../agenda-clock.mjs");
  const now = Date.parse("2026-12-05T01:54:33.500Z");
  assert.equal(
    new Date(nextMinuteBoundary(now)).toISOString(),
    "2026-12-05T01:55:00.000Z"
  );
});

test("agenda clock advances when invoked exactly on a boundary", async () => {
  const { nextMinuteBoundary } = await import("../agenda-clock.mjs");
  const now = Date.parse("2026-12-05T01:55:00.000Z");
  assert.equal(
    new Date(nextMinuteBoundary(now)).toISOString(),
    "2026-12-05T01:56:00.000Z"
  );
});

test("agenda clock rejects invalid timestamps", async () => {
  const { nextMinuteBoundary } = await import("../agenda-clock.mjs");
  assert.throws(() => nextMinuteBoundary(Number.NaN), TypeError);
  assert.throws(() => nextMinuteBoundary(-1), TypeError);
});

test("Cloudflare Worker uses a singleton Durable Object alarm for agenda dispatch", () => {
  const worker = fs.readFileSync(path.join(root, "worker.js"), "utf8");
  const config = JSON.parse(fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8"));
  assert.match(worker, /export class AgendaReminderClock extends DurableObject/);
  assert.match(worker, /this\.ctx\.storage\.setAlarm\(nextMinuteBoundary\(Date\.now\(\)\)\)/);
  assert.match(worker, /env\.AGENDA_REMINDER_CLOCK\.idFromName\("global-agenda-reminder-clock"\)/);
  assert.deepEqual(config.durable_objects.bindings, [
    { name: "AGENDA_REMINDER_CLOCK", class_name: "AgendaReminderClock" },
    { name: "YUFA_AI_RATE_LIMITER", class_name: "YufaAIRateLimiter" }
  ]);
  assert.deepEqual(config.migrations, [
    { tag: "v1", new_sqlite_classes: ["AgendaReminderClock"] },
    { tag: "v2", new_sqlite_classes: ["YufaAIRateLimiter"] }
  ]);
});


test("Pages fallback bundle includes the Durable Object clock dependency", () => {
  const buildScript = fs.readFileSync(path.join(root, "scripts/build-pages.sh"), "utf8");
  assert.ok(buildScript.includes('cp agenda-clock.mjs dist/agenda-clock.mjs'));
  assert.ok(buildScript.includes('test -s dist/agenda-clock.mjs'));
});
