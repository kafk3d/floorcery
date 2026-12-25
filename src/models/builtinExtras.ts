import type { Furniture } from '../types/project.ts';

type Footprint = Pick<Furniture, 'cx' | 'cy' | 'rot' | 'w' | 'd'>;
type Typed = Footprint & Pick<Furniture, 'type'>;

const seatTypes = new Set(['chair', 'officechair', 'bench', 'stool']);
const SEAT_REACH = 700;
const SCREEN_REACH = 900;

export function edgeDistance(host: Footprint, other: Footprint): number {
  const angle = ((host.rot || 0) * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle),
    dx = other.cx - host.cx,
    dy = other.cy - host.cy,
    lx = dx * cos + dy * sin,
    ly = dy * cos - dx * sin;
  const turn = (((other.rot || 0) - (host.rot || 0)) * Math.PI) / 180,
    halfX = (Math.abs(Math.cos(turn)) * other.w + Math.abs(Math.sin(turn)) * other.d) / 2,
    halfY = (Math.abs(Math.sin(turn)) * other.w + Math.abs(Math.cos(turn)) * other.d) / 2;
  const ox = Math.max(Math.abs(lx) - host.w / 2 - halfX, 0),
    oy = Math.max(Math.abs(ly) - host.d / 2 - halfY, 0);
  return Math.hypot(ox, oy);
}

export function hasNearbyItem(
  host: Footprint,
  furniture: Typed[],
  types: Set<string>,
  reach: number,
): boolean {
  return furniture.some(
    (item) =>
      item !== host &&
      types.has(item?.type) &&
      Number.isFinite(item.cx) &&
      Number.isFinite(item.cy) &&
      edgeDistance(host, item) <= reach,
  );
}

const hostRules: Record<string, [string, Set<string>, number][]> = {
  table: [['seats', seatTypes, SEAT_REACH]],
  tvstand: [['screen', new Set(['tv']), SCREEN_REACH]],
  dresser: [['seat', seatTypes, SEAT_REACH]],
};

export function builtinExtras(item: Typed, furniture: Typed[] = []): Record<string, boolean> {
  const rules = hostRules[item?.type];
  if (!rules) return {};
  const extras: Record<string, boolean> = {};
  for (const [name, types, reach] of rules)
    extras[name] = !hasNearbyItem(item, furniture, types, reach);
  return extras;
}

export function builtinExtrasKey(furniture: (Typed & Pick<Furniture, 'id'>)[] = []): string {
  return furniture
    .map((item) => {
      const extras = builtinExtras(item, furniture);
      const flags = Object.entries(extras).map(([name, on]) => `${name}${on ? 1 : 0}`);
      return flags.length ? `${item.id}:${flags.join(',')}` : null;
    })
    .filter(Boolean)
    .join('|');
}
