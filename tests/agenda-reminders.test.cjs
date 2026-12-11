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
  const due = getDueAgendaReminders([agenda], Date.parse("2026-12-03T06:00:00.000Z"), { timeZone: "Asia/Tokyo" });
  assert.equal(due.length, 1);
  assert.equal(due[0].kind, "AT_START");
});


test("uses each agenda's saved time zone rather than one global device offset", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const tokyoAgenda = { id: "tokyo", date: "2026-12-03", time: "09:30", timeZone: "Asia/Tokyo" };
  const jakartaAgenda = { id: "jakarta", date: "2026-12-03", time: "09:30", timeZone: "Asia/Jakarta" };
  const due = getDueAgendaReminders([tokyoAgenda, jakartaAgenda], Date.parse("2026-12-03T00:00:20.000Z"));
  assert.equal(due.length, 1);
  assert.equal(due[0].agendaId, "tokyo");
  assert.equal(due[0].kind, "30_MINUTES");
  assert.equal(due[0].startsAt, "2026-12-03T00:30:00.000Z");
});

test("skips agenda wall times that do not exist during a spring daylight-saving transition", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const gapAgenda = { id: "gap", date: "2026-03-29", time: "01:30", timeZone: "Europe/London" };
  const due = getDueAgendaReminders([gapAgenda], Date.parse("2026-03-29T01:00:20.000Z"));
  assert.deepEqual(due, []);
});

test("chooses the earlier instant for an ambiguous autumn daylight-saving agenda time", async () => {
  const { getDueAgendaReminders } = await import("../agenda-reminders.mjs");
  const foldAgenda = { id: "fold", date: "2026-10-25", time: "01:30", timeZone: "Europe/London" };
  const due = getDueAgendaReminders([foldAgenda], Date.parse("2026-10-25T00:00:20.000Z"));
  assert.equal(due.length, 1);
  assert.equal(due[0].kind, "30_MINUTES");
  assert.equal(due[0].startsAt, "2026-10-25T00:30:00.000Z");
});
