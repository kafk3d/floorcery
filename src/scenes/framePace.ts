export function nextFrame(now: number, last: number, interval: number): number | null {
  if (now - last < interval - 1) return null;
  return Math.max(last + interval, now - interval);
}
