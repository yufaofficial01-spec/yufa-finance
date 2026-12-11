/**
 * Deterministic agenda reminder calculation for server-side scheduled delivery.
 * Agenda date/time values are local wall-clock strings from calendarAgendas.
 * Delivery is evaluated in one-minute UTC buckets by the scheduled Worker.
 */
const DEFAULT_TIME_ZONE = "Asia/Jakarta";
const REMINDER_OFFSETS = Object.freeze([
  { kind: "30_MINUTES", offsetMinutes: 30 },
  { kind: "AT_START", offsetMinutes: 0 }
]);

function zonedParts(epochMs, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(epochMs));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.year), month: Number(values.month), day: Number(values.day),
    hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second)
  };
}

function offsetMinutesAt(epochMs, timeZone) {
  const actual = zonedParts(epochMs, timeZone);
  const actualAsUtc = Date.UTC(
    actual.year, actual.month - 1, actual.day,
    actual.hour, actual.minute, actual.second
  );
  return Math.round((actualAsUtc - epochMs) / 60000);
}

function localDateTimeToEpoch(date, time, timeZone) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ""));
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(String(time || ""));
  if (!dateMatch || !timeMatch) return null;
  const target = {
    year: Number(dateMatch[1]), month: Number(dateMatch[2]), day: Number(dateMatch[3]),
    hour: Number(timeMatch[1]), minute: Number(timeMatch[2]), second: 0
  };
  if (target.month < 1 || target.month > 12 || target.day < 1 || target.day > 31 ||
      target.hour > 23 || target.minute > 59) return null;
  const wallClockAsUtc = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute);
  const normalized = new Date(wallClockAsUtc);
  if (normalized.getUTCFullYear() !== target.year || normalized.getUTCMonth() + 1 !== target.month ||
      normalized.getUTCDate() !== target.day) return null;

  // Sample nearby offsets so both sides of a daylight-saving transition are
  // considered. A spring-forward wall time has no valid candidate and is
  // skipped; an autumn repeated wall time deterministically chooses the
  // earlier instant, matching the app's default agenda disambiguation.
  const offsets = new Set();
  for (const deltaHours of [-36, -24, -12, 0, 12, 24, 36]) {
    offsets.add(offsetMinutesAt(wallClockAsUtc + deltaHours * 3600000, timeZone));
  }
  const candidates = [];
  for (const offset of offsets) {
    const candidate = wallClockAsUtc - offset * 60000;
    const actual = zonedParts(candidate, timeZone);
    if (Object.keys(target).every((key) => actual[key] === target[key]) && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  }
  candidates.sort((left, right) => left - right);
  return candidates.length ? candidates[0] : null;
}

export function getDueAgendaReminders(agendas, now = Date.now(), options = {}) {
  if (!Array.isArray(agendas)) throw new TypeError("agendas must be an array");
  const nowMs = Number(now);
  if (!Number.isFinite(nowMs)) throw new TypeError("now must be a finite timestamp");
  const fallbackTimeZone = options.timeZone || DEFAULT_TIME_ZONE;
  const bucketStart = Math.floor(nowMs / 60000) * 60000;
  const bucketEnd = bucketStart + 60000;
  const due = [];

  for (const agenda of agendas) {
    if (!agenda || typeof agenda !== "object" || !agenda.id || !agenda.time) continue;
    const timeZone = agenda.timeZone || fallbackTimeZone;
    let startAt = null;
    try { startAt = localDateTimeToEpoch(agenda.date, agenda.time, timeZone); }
    catch (_) { startAt = null; }
    if (startAt === null) continue;
    for (const reminder of REMINDER_OFFSETS) {
      const dueAt = startAt - reminder.offsetMinutes * 60000;
      if (dueAt < bucketStart || dueAt >= bucketEnd) continue;
      due.push({
        agendaId: String(agenda.id),
        title: String(agenda.title || "Agenda"),
        date: String(agenda.date),
        time: String(agenda.time),
        kind: reminder.kind,
        dueAt: new Date(dueAt).toISOString(),
        startsAt: new Date(startAt).toISOString(),
        idempotencyKey: String(agenda.id) + ":" + reminder.kind + ":" + new Date(startAt).toISOString()
      });
    }
  }
  return due.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.agendaId.localeCompare(b.agendaId));
}

export { DEFAULT_TIME_ZONE };
