import { area } from '../editor/planMetrics.ts';
import type { Room, RoomSettings } from '../types/project.ts';
import { isBalcony } from './roomUse.ts';

export type NetFloorArea = { total: number; withoutBalconies: number | null };

const sum = (rooms: Room[]): number => rooms.reduce((total, room) => total + area(room.poly), 0);

export function netFloorArea(
  rooms: Room[],
  settings: Record<string, RoomSettings> = {},
): NetFloorArea {
  const counted = rooms.filter((room) => room.counted !== false),
    indoor = counted.filter((room) => !isBalcony(room, settings[room.id]));
  return {
    total: sum(counted),
    withoutBalconies: indoor.length < counted.length ? sum(indoor) : null,
  };
}
