import type { Furniture, Polygon, RoomSettings } from '../types/project.ts';
import { pointInPolygon, toPoints } from './geometry.ts';
import { roomUses } from './roomUses.ts';
import type { RoomUse } from './roomUses.ts';

export { roomUses };

export type RoomUseSource = 'explicit' | 'name' | 'fixtures';
export type RoomUseResult = { use: RoomUse | null; source: RoomUseSource | null };

const namePatterns: [RoomUse, RegExp][] = [
  ['bathroom', /\b(bath|bathroom|shower|ensuite|en-suite|washroom)\b/],
  ['toilet', /\b(toilet|wc|powder|restroom|lavatory)\b/],
  ['kitchen', /\b(kitchen|kitchenette)\b/],
  ['laundry', /\b(laundry|utility)\b/],
  ['dining', /\bdining\b/],
  ['living', /\b(living|lounge|family room|sitting)\b/],
  ['bedroom', /\b(bedroom|master|nursery|guest room|kids)\b|^bed/],
  ['office', /\b(office|study|den|workroom)\b/],
  ['hallway', /\b(hall|hallway|corridor|passage|landing)\b/],
  ['entry', /\b(entry|entrance|foyer|vestibule|mudroom)\b/],
  ['storage', /\b(storage|store|closet|pantry|wardrobe|walk-in)\b/],
  ['balcony', /\b(balcony|terrace|loggia|patio|deck)\b/],
];
const wetFixtures = new Set(['shower', 'bathtub', 'showertray', 'bathscreen']);
const toilets = new Set(['toilet', 'bidettoilet']);
const fixtureUses: [RoomUse, Set<string>][] = [
  ['kitchen', new Set(['stove', 'cooktop', 'ksink', 'oven', 'ovencol', 'dishwasher'])],
  ['bedroom', new Set(['bed', 'bunkbed', 'toddlerbed', 'crib'])],
  ['laundry', new Set(['washer', 'dryer', 'laundrytower'])],
  ['living', new Set(['sofa', 'cornersofa', 'tvstand'])],
  ['dining', new Set(['table', 'roundtable'])],
  ['office', new Set(['desk', 'standingdesk', 'studiodesk'])],
];
export function furnitureInRoom<T extends Pick<Furniture, 'cx' | 'cy'>>(
  room: { poly: Polygon },
  furniture: T[] = [],
): T[] {
  const polygon = toPoints(room.poly || []);
  return furniture.filter(
    (item) =>
      Number.isFinite(item?.cx) &&
      Number.isFinite(item?.cy) &&
      pointInPolygon({ x: item.cx, y: item.cy }, polygon),
  );
}
export const isBalcony = (
  room: { id: string; name: string; poly: Polygon },
  settings: RoomSettings = {},
): boolean => inferRoomUse(room, [], settings).use === 'balcony';
export function inferRoomUse(
  room: { id: string; name: string; poly: Polygon },
  furniture: Furniture[] = [],
  settings: RoomSettings = {},
): RoomUseResult {
  if (roomUses.includes(settings.use as RoomUse))
    return { use: settings.use as RoomUse, source: 'explicit' };
  const label = `${settings.name || room.name || ''} ${room.id || ''}`
    .toLowerCase()
    .replace(/[_-]+/g, ' ');
  const named = namePatterns.find(([, pattern]) => pattern.test(label));
  if (named) return { use: named[0], source: 'name' };
  const types = new Set(furnitureInRoom(room, furniture).map((item) => item.type));
  if (
    [...types].some((type) => wetFixtures.has(type)) ||
    (types.has('vanity') && [...types].some((type) => toilets.has(type)))
  )
    return { use: 'bathroom', source: 'fixtures' };
  if ([...types].some((type) => toilets.has(type))) return { use: 'toilet', source: 'fixtures' };
  const fixture = fixtureUses.find(([, set]) => [...types].some((type) => set.has(type)));
  return fixture ? { use: fixture[0], source: 'fixtures' } : { use: null, source: null };
}
