import { pointInPolygon } from '../../architecture/core/roomSeams.ts';
import { serviceMounting } from './serviceTypes.ts';
import type { Furniture, Room, ServiceSystem } from '../../types/project.ts';

export type LightCircuits = {
  circuits: ReadonlySet<string>;
  lights: ReadonlyMap<string, { light: string; share: number }>;
  rooms: ReadonlySet<string>;
};

const lightTypes: readonly string[] = ['ceilinglight', 'sconce'];
export const switchReach = 60;

export function lightCircuits({
  rooms,
  furniture,
  homeFurniture = furniture,
  systems = [],
}: {
  rooms: readonly Pick<Room, 'id' | 'poly'>[];
  furniture: readonly Furniture[];
  homeFurniture?: readonly Furniture[];
  systems?: readonly Pick<ServiceSystem, 'id' | 'kind'>[];
}): LightCircuits {
  const known = new Set(systems.filter(({ kind }) => kind === 'circuit').map(({ id }) => id)),
    on = (types: readonly string[]): Set<string> =>
      new Set(
        homeFurniture.flatMap(({ type, system }) =>
          system && known.has(system) && types.includes(type) ? [system] : [],
        ),
      ),
    lit = on(lightTypes),
    circuits = new Set([...on(['switch'])].filter((id) => lit.has(id))),
    fixtures = furniture.filter(({ type }) => lightTypes.includes(type)),
    fitted = rooms
      .map(({ id, poly }) => ({
        id,
        inside: fixtures.filter(({ cx, cy }) => pointInPolygon([cx, cy], poly)),
      }))
      .filter(({ inside }) => inside.length > 0),
    lights = new Map(
      fixtures.map((item) => {
        const { id, system } = item,
          count = fitted.find(({ inside }) => inside.includes(item))?.inside.length ?? 1;
        return [
          id,
          {
            light: system && circuits.has(system) ? system : id,
            share: Math.min(1, Math.sqrt(2 / count)),
          },
        ];
      }),
    );
  return {
    circuits,
    lights,
    rooms: new Set(fitted.map(({ id }) => id)),
  };
}

export function switchBeside(
  point: { x: number; y: number; height: number },
  furniture: readonly Furniture[],
): Furniture | null {
  const mounting = serviceMounting.switch;
  let found: Furniture | null = null,
    nearest = switchReach;
  for (const item of furniture) {
    if (item.type !== 'switch') continue;
    const turn = ((item.rot || 0) * Math.PI) / 180,
      dx = point.x - item.cx,
      dy = point.y - item.cy,
      h = item.h ?? mounting.h,
      along = Math.abs(dx * Math.cos(turn) + dy * Math.sin(turn)) - item.w / 2,
      across = Math.abs(dy * Math.cos(turn) - dx * Math.sin(turn)) - item.d / 2,
      above = Math.abs(point.height - (item.elev ?? mounting.elev) - h / 2) - h / 2,
      gap = Math.hypot(Math.max(0, along), Math.max(0, across), Math.max(0, above));
    if (gap >= nearest) continue;
    nearest = gap;
    found = item;
  }
  return found;
}
