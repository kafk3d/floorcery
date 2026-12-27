import type { Furniture } from '../../types/project.ts';
import { isStandardWindow, windowSpec } from './windowSpec.ts';

export type WalkSpan = { start: number; end: number; thickness: number };
export type OpeningLeaf = {
  from: number;
  to: number;
  hinge: number;
  turn: number;
  shift: number;
  layer: number;
};
type OpeningItem = Pick<Furniture, 'type' | 'w'> &
  Partial<Pick<Furniture, 'sillHeight' | 'windowHeight' | 'sections' | 'sashHinge' | 'sashSide'>>;

const maxThreshold = 50;
const minHeadroom = 1900;
const minWidth = 600;
const twoPanelWidth = 1400;
const pocketTravel = 0.85;
const quarter = Math.PI / 2;

const swingDoors = new Set(['dooropen', 'doorentry', 'doorglazed']);

export const isSwingDoor = (f: Pick<Furniture, 'type'>): boolean => swingDoors.has(f.type);

export function isWalkThrough(f: OpeningItem): boolean {
  if (f.type.startsWith('door')) return true;
  if (!isStandardWindow(f) || f.w < minWidth) return false;
  const { sill, head } = windowSpec(f);
  return sill <= maxThreshold && head >= minHeadroom;
}

export function solidSpans(
  length: number,
  thickness: number,
  openings: { start: number; end: number }[],
): WalkSpan[] {
  const spans: WalkSpan[] = [];
  const add = (start: number, end: number, jambBefore: boolean, jambAfter: boolean): void => {
    const width = end - start;
    if (width < 1) return;
    const depth = jambBefore || jambAfter ? Math.min(thickness, width) : thickness,
      inset = depth / 2;
    spans.push({
      start: start + (jambBefore ? inset : 0),
      end: end - (jambAfter ? inset : 0),
      thickness: depth,
    });
  };
  let cursor = 0;
  for (const { start, end } of [...openings].sort((a, b) => a.start - b.start)) {
    if (end <= 0 || start >= length) continue;
    if (start > cursor) add(cursor, start, cursor > 0, true);
    cursor = Math.max(cursor, end);
  }
  if (cursor < length) add(cursor, length, cursor > 0, false);
  return spans;
}

function swingLeaves(
  width: number,
  double: boolean,
  side: number,
  hinge: string = 'left',
): OpeningLeaf[] {
  const half = width / 2,
    left = { hinge: -half, turn: -side * quarter, shift: 0, layer: 0 },
    right = { hinge: half, turn: side * quarter, shift: 0, layer: 0 };
  if (double)
    return [
      { from: -half, to: 0, ...left },
      { from: 0, to: half, ...right },
    ];
  return [{ from: -half, to: half, ...(hinge === 'right' ? right : left) }];
}

function slidingLeaves(width: number, count: number): OpeningLeaf[] {
  const panel = width / count;
  return Array.from({ length: count }, (_, k): OpeningLeaf => {
    const from = -width / 2 + k * panel,
      leaf = { from, to: from + panel, hinge: from, turn: 0 };
    if (count === 1) return { ...leaf, shift: -panel * pocketTravel, layer: 0 };
    const towardsEnd = k % 2 === 0 && k < count - 1;
    return { ...leaf, shift: towardsEnd ? panel : -panel, layer: k % 2 };
  });
}

export function openingLeaves(f: OpeningItem, indoorSide: number = 1): OpeningLeaf[] {
  if (f.type.startsWith('door')) {
    if (f.type === 'doorslide' || f.type === 'doorglass')
      return slidingLeaves(f.w, f.w >= twoPanelWidth ? 2 : 1);
    return swingLeaves(f.w, f.type === 'doordouble' || f.type === 'doorfold', -1);
  }
  const { sections } = windowSpec(f);
  if (f.type === 'windowslide' || sections > 2) return slidingLeaves(f.w, sections);
  const side = f.sashSide === 'front' ? 1 : f.sashSide === 'back' ? -1 : indoorSide || 1;
  return swingLeaves(f.w, sections === 2, side, f.sashHinge);
}
