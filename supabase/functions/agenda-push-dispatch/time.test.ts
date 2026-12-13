import { localDateTimeToUtc } from "./time.ts";

function assertEqual(actual: string | null, expected: string | null, label: string) {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, received ${actual}`);
}

Deno.test("Asia/Jakarta wall time converts to UTC exactly once", () => {
  const result = localDateTimeToUtc("2026-12-05", "05:27", "Asia/Jakarta");
  assertEqual(result?.toISOString() ?? null, "2026-12-04T22:27:00.000Z", "WIB conversion");
});

Deno.test("UTC wall time remains unchanged", () => {
  const result = localDateTimeToUtc("2026-12-05", "05:27", "UTC");
  assertEqual(result?.toISOString() ?? null, "2026-12-05T05:27:00.000Z", "UTC conversion");
});

Deno.test("invalid local date or time is rejected", () => {
  assertEqual(localDateTimeToUtc("2026-02-30", "05:27", "Asia/Jakarta")?.toISOString() ?? null, null, "invalid date");
  assertEqual(localDateTimeToUtc("2026-12-05", "25:00", "Asia/Jakarta")?.toISOString() ?? null, null, "invalid time");
});

Deno.test("international IANA zones convert local wall time with their own offsets", () => {
  const cases = [
    ["Africa/Cairo", "2026-12-05T07:00:00.000Z"],
    ["Africa/Casablanca", "2026-12-05T08:00:00.000Z"],
    ["Asia/Beirut", "2026-12-05T07:00:00.000Z"],
    ["Europe/London", "2026-12-05T09:00:00.000Z"],
    ["America/New_York", "2026-12-05T14:00:00.000Z"],
    ["Asia/Tokyo", "2026-12-05T00:00:00.000Z"],
  ] as const;
  for (const [zone, expected] of cases) {
    const result = localDateTimeToUtc("2026-12-05", "09:00", zone);
    assertEqual(result?.toISOString() ?? null, expected, zone);
  }
});

Deno.test("nonexistent spring daylight-saving wall times are rejected", () => {
  assertEqual(
    localDateTimeToUtc("2026-03-29", "01:30", "Europe/London")?.toISOString() ?? null,
    null,
    "London spring DST gap",
  );
  assertEqual(
    localDateTimeToUtc("2026-03-08", "02:30", "America/New_York")?.toISOString() ?? null,
    null,
    "New York spring DST gap",
  );
});

Deno.test("ambiguous autumn daylight-saving wall times choose the earlier instant", () => {
  assertEqual(
    localDateTimeToUtc("2026-10-25", "01:30", "Europe/London")?.toISOString() ?? null,
    "2026-10-25T00:30:00.000Z",
    "London autumn DST fold",
  );
  assertEqual(
    localDateTimeToUtc("2026-11-01", "01:30", "America/New_York")?.toISOString() ?? null,
    "2026-11-01T05:30:00.000Z",
    "New York autumn DST fold",
  );
});
