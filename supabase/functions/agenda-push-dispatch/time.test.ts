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
