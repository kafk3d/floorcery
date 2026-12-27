import { pointInPolygon } from './roomSeams.ts';
import { hasDoorGlass } from './doorGlass.ts';
import { glazedDoors } from './sunPatches.ts';
import type { Furniture, Pair, Room } from '../../types/project.ts';

type Opening = Pick<Furniture, 'cx' | 'cy' | 'd' | 'rot'>;
const reach = 420,
  step = 60;

function fromRect([x0, y0, x1, y1]: readonly number[]): Opening {
  const w = Math.abs(x1 - x0),
    h = Math.abs(y1 - y0);
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, d: Math.min(w, h), rot: w >= h ? 0 : 90 };
}

export function daylitRooms({
  rooms,
  openings = [],
  furniture = [],
  outdoor = () => false,
}: {
  rooms: readonly Pick<Room, 'id' | 'poly'>[];
  openings?: readonly (readonly number[])[];
  furniture?: readonly (Opening & Pick<Furniture, 'type'>)[];
  outdoor?: (id: string) => boolean;
}): Set<string> {
  const indoor = rooms.filter(({ id }) => !outdoor(id)),
    found = new Set<string>();
  for (const { cx, cy, d, rot } of [
    ...openings.map(fromRect),
    ...furniture.filter(
      (item) => item.type.startsWith('window') || glazedDoors[item.type] || hasDoorGlass(item),
    ),
  ]) {
    const turn = ((rot || 0) * Math.PI) / 180,
      side = (sign: number): string | undefined => {
        for (let away = d / 2 + step; away <= d / 2 + reach; away += step) {
          const at: Pair = [cx - Math.sin(turn) * away * sign, cy + Math.cos(turn) * away * sign],
            room = indoor.find(({ poly }) => pointInPolygon(at, poly));
          if (room) return room.id;
        }
      },
      [front, back] = [side(1), side(-1)];
    if (front && !back) found.add(front);
    if (back && !front) found.add(back);
  }
  return found;
}
