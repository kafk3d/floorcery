import type { Pair, Polygon } from '../../types/project.ts';

export type OpeningSpan = { start: number; end: number; low: number; high: number };
export type WallOutline = { outline: Pair[]; holes: Polygon[] };

const EDGE = 2;
const LEVEL = 5;
const MIN_LENGTH = 5;

function outlineOf(from: number, to: number, height: number, openings: OpeningSpan[]): WallOutline {
  const doors = openings.filter((opening) => opening.low <= LEVEL),
    tall = openings.filter((opening) => opening.low > LEVEL && opening.high >= height - LEVEL),
    holes = openings.filter((opening) => opening.low > LEVEL && opening.high < height - LEVEL);
  return {
    outline: [
      [from, 0],
      ...doors.flatMap(({ start, end, high }): Pair[] => [
        [start, 0],
        [start, high],
        [end, high],
        [end, 0],
      ]),
      [to, 0],
      [to, height],
      ...tall
        .slice()
        .reverse()
        .flatMap(({ start, end, low }): Pair[] => [
          [end, height],
          [end, low],
          [start, low],
          [start, height],
        ]),
      [from, height],
    ],
    holes: holes.map(({ start, end, low, high }): Polygon => [
      [start, low],
      [start, high],
      [end, high],
      [end, low],
    ]),
  };
}

export function wallOutlines({
  from,
  to,
  height,
  openings = [],
}: {
  from: number;
  to: number;
  height: number;
  openings?: OpeningSpan[];
}): WallOutline[] {
  const pieces: WallOutline[] = [];
  let start = from,
    cursor = from,
    kept: OpeningSpan[] = [];
  const close = (end: number): void => {
    if (end - start >= MIN_LENGTH && height >= LEVEL)
      pieces.push(outlineOf(start, end, height, kept));
    kept = [];
  };
  for (const opening of openings.slice().sort((a, b) => a.start - b.start)) {
    const left = Math.max(opening.start, cursor + EDGE),
      right = Math.min(opening.end, to - EDGE),
      low = Math.min(height, Math.max(0, opening.low)),
      high = Math.min(height, Math.max(0, opening.high));
    if (right - left < EDGE || high - low < LEVEL) continue;
    if (low <= LEVEL && high >= height - LEVEL) {
      close(left);
      start = right;
    } else kept.push({ start: left, end: right, low, high });
    cursor = right;
  }
  close(to);
  return pieces;
}
