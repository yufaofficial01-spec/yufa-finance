export function nextMinuteBoundary(nowMs = Date.now()) {
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new TypeError("nowMs must be a non-negative finite timestamp");
  }
  return (Math.floor(nowMs / 60_000) + 1) * 60_000;
}
