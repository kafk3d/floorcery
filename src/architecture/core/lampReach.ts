export type LampBlocker = {
  x: number;
  z: number;
  ux: number;
  uz: number;
  length: number;
  thickness: number;
  low?: number;
  high?: number;
};
type Wall = readonly [x0: number, z0: number, x1: number, z1: number, thickness: number];

export const lampRays = 2048;
export const lampRange = 7;
export const lampSlots = 4;
const unbounded = 99;

export function lampMap(lamps = 1): Float32Array {
  const map = new Float32Array(lampRays * lampSlots * lamps * 4);
  for (let at = 0; at < map.length; at += 4)
    map.set([lampRange * 2, lampRange * 2, -unbounded, unbounded], at);
  return map;
}

export function wallBlocker([x0, z0, x1, z1, thickness]: Wall): LampBlocker {
  const dx = x1 - x0,
    dz = z1 - z0,
    across = Math.min(Math.abs(dx), Math.abs(dz)),
    along = Math.max(Math.abs(dx), Math.abs(dz)),
    centre = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  if (Math.abs(across - thickness) < 0.001)
    return {
      ...centre,
      ux: Math.abs(dx) >= Math.abs(dz) ? 1 : 0,
      uz: Math.abs(dx) >= Math.abs(dz) ? 0 : 1,
      length: along,
      thickness,
    };
  const length = Math.hypot(dx, dz) || 1;
  return {
    ...centre,
    ux: dx / length,
    uz: dz / length,
    length: Math.hypot(dx, dz) + thickness,
    thickness,
  };
}

function crossing(from: number, by: number, half: number): [enter: number, leave: number] {
  if (Math.abs(by) < 1e-9) return Math.abs(from) > half ? [Infinity, -Infinity] : [0, Infinity];
  const a = (-half - from) / by,
    b = (half - from) / by;
  return a < b ? [a, b] : [b, a];
}

function block(map: Float32Array, ray: number, wall: readonly number[]): void {
  const place = (slot: number): number => (slot * lampRays + ray) * 4,
    last = place(lampSlots - 1),
    crowded = map[last] < lampRange * 2;
  let slot = 0;
  for (; slot < lampSlots && map[place(slot)] <= wall[0]; slot++)
    if (map[place(slot) + 2] > map[place(slot) + 3]) return;
  if (slot < lampSlots) {
    for (let k = lampSlots - 1; k > slot; k--)
      map.copyWithin(place(k), place(k - 1), place(k - 1) + 4);
    map.set(wall, place(slot));
  }
  if (crowded) map.set([unbounded, -unbounded], last + 2);
}

export function castLamp(
  lamp: { x: number; y: number; z: number },
  blockers: readonly LampBlocker[],
  map: Float32Array,
): Float32Array {
  const rays = lampRays,
    step = (Math.PI * 2) / rays;
  for (const { x, z, ux, uz, length, thickness, low, high } of blockers) {
    const solid = low === undefined && high === undefined,
      from = solid ? unbounded : (low ?? -unbounded) - lamp.y,
      to = solid ? -unbounded : (high ?? unbounded) - lamp.y;
    const ox = lamp.x - x,
      oz = lamp.z - z,
      along = ox * ux + oz * uz,
      across = oz * ux - ox * uz,
      halfLength = length / 2,
      halfThickness = thickness / 2,
      distance = Math.hypot(ox, oz),
      radius = Math.hypot(halfLength, halfThickness);
    if (distance - radius > lampRange) continue;
    if (Math.abs(along) <= halfLength && Math.abs(across) <= halfThickness) continue;
    const spread = distance > radius ? Math.asin(radius / distance) : Math.PI,
      middle = Math.atan2(-oz, -ox),
      first = Math.floor((middle - spread) / step) - 1,
      last = Math.min(first + rays - 1, Math.ceil((middle + spread) / step) + 1);
    for (let ray = first; ray <= last; ray++) {
      const angle = (ray + 0.5) * step,
        dx = Math.cos(angle),
        dz = Math.sin(angle),
        [enterLong, leaveLong] = crossing(along, dx * ux + dz * uz, halfLength),
        [enterWide, leaveWide] = crossing(across, dz * ux - dx * uz, halfThickness),
        enter = Math.max(enterLong, enterWide),
        leave = Math.min(leaveLong, leaveWide);
      if (enter >= 0 && enter <= leave && enter < lampRange * 2)
        block(map, ((ray % rays) + rays) % rays, [enter, leave, from, to]);
    }
  }
  return map;
}
