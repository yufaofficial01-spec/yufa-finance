export function localDateTimeToUtc(date: string, time: string, timeZone: string): Date | null {
  const dateMatch = date.match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
  const timeMatch = time.match(/^(\\d{2}):(\\d{2})$/);
  if (!dateMatch || !timeMatch) return null;

  const [, year, month, day] = dateMatch.map(Number);
  const [, hour, minute] = timeMatch.map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;

  const desired = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const normalized = new Date(desired);
  if (normalized.getUTCFullYear() !== year || normalized.getUTCMonth() + 1 !== month ||
      normalized.getUTCDate() !== day) return null;

  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    const getParts = (instant: number) => Object.fromEntries(
      formatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]),
    );
    const offsets = new Set<number>();

    // Sample either side of the requested wall time to discover both offsets
    // around DST transitions, including half-hour and other non-hour changes.
    for (let delta = -36 * 60; delta <= 36 * 60; delta += 6 * 60) {
      const probe = desired + delta * 60_000;
      const parts = getParts(probe);
      const observed = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
        Number(parts.hour), Number(parts.minute), Number(parts.second));
      offsets.add(observed - probe);
    }

    // Keep only instants that round-trip to the exact requested local minute.
    // A DST gap has no candidates; a DST fold has two and deterministically
    // selects the earlier instant, matching the browser agenda-time resolver.
    const candidates = Array.from(offsets)
      .map((offset) => desired - offset)
      .filter((instant) => {
        const parts = getParts(instant);
        return Number(parts.year) === year && Number(parts.month) === month &&
          Number(parts.day) === day && Number(parts.hour) === hour &&
          Number(parts.minute) === minute && Number(parts.second) === 0;
      })
      .sort((a, b) => a - b);

    return candidates.length ? new Date(candidates[0]) : null;
  } catch {
    return null;
  }
}
