import type { LegacyDoor } from '../../types/project.ts';

export const defaultDoorHeight = 2100;

export function doorTop(door: Pick<LegacyDoor, 'height'>, ceiling: number): number {
  return Math.min(door.height || defaultDoorHeight, ceiling);
}
