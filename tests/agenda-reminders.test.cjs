const test = require("node:test");
const assert = require("node:assert/strict");

const agenda = {
  id: "agenda-1",
  title: "Rapat penting",
  date: "2026-12-03",
  time: "15:00"
};

test("creates the 30-minute reminder in Asia/Jakarta local time", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const due = getDueAgendaReminders([agenda], Date.parse("2026-12-03T07:30:20.000Z"));
  assert.equal(due.length, 1);
  assert.equal(due[0].kind, "30_MINUTES");
  assert.equal(due[0].dueAt, "2026-12-03T07:30:00.000Z");
  assert.equal(due[0].startsAt, "2026-12-03T08:00:00.000Z");
});

test("creates the start-time reminder independently", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const due = getDueAgendaReminders([agenda], Date.parse("2026-12-03T08:00:59.000Z"));
  assert.equal(due.length, 1);
  assert.equal(due[0].kind, "AT_START");
  assert.match(due[0].idempotencyKey, /agenda-1:AT_START:/);
});

test("does not emit either reminder outside its one-minute delivery bucket", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const due = getDueAgendaReminders([agenda], Date.parse("2026-12-03T07:31:00.000Z"));
  assert.deepEqual(due, []);
});

test("skips all-day, malformed, and unidentified agenda rows", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const due = getDueAgendaReminders([
    { ...agenda, time: "" },
    { ...agenda, id: "bad-date", date: "2026-02-30" },
    { ...agenda, id: "" }
  ], Date.parse("2026-12-03T07:30:00.000Z"));
  assert.deepEqual(due, []);
});

test("supports an explicit time zone", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const due = getDueAgendaReminders([agenda], Date.parse("2026-12-03T15:00:00.000Z"), { timeZone: "Asia/Tokyo" });
  assert.equal(due.length, 1);
  assert.equal(due[0].kind, "AT_START");
});
