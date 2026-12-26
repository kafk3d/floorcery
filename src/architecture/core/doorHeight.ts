import type { LegacyDoor } from '../../types/project.ts';

export const defaultDoorHeight = 2100;
const headGap = 50;
const ceilingGap = 10;

export function doorHeights(
  door: Pick<LegacyDoor, 'height'>,
  ceiling: number,
): { head: number; leaf: number } {
  const head = Math.min(door.height || defaultDoorHeight, ceiling);
  return { head, leaf: head - (head >= ceiling ? ceilingGap : headGap) };
}
