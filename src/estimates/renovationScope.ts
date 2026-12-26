import { projectOpenings } from '../architecture/core/openings.ts';
import { projectCeilingHeight } from '../architecture/core/projectHeights.ts';
import { projectWalls } from '../editor/projectGeometry.ts';
import { pointInPolygon, projectRooms } from '../insights/geometry.ts';
import {
  openingAreaBelow as below,
  openingTouches as touches,
  railingLength,
} from '../insights/planFacts.ts';
import { inferRoomUse } from '../insights/roomUse.ts';
import { phaseChanges } from '../architecture/core/phases.ts';
import type { PhaseChanges } from '../architecture/core/phases.ts';
import type { RoomUse } from '../insights/roomUses.ts';
import type { Point, Project, Wall } from '../types/project.ts';

export { projectOpenings };

export type RenovationSettings = {
  paintCoats: number;
  paintCoverageM2PerLiter: number;
  wetWallTileHeight: number;
  backsplashHeight: number;
  doorHeight: number;
};
export const renovationDefaults: Readonly<RenovationSettings> = Object.freeze({
  paintCoats: 2,
  paintCoverageM2PerLiter: 10,
  wetWallTileHeight: 2100,
  backsplashHeight: 600,
  doorHeight: 2100,
});
const tiledUses = new Set<RoomUse | null>(['bathroom', 'toilet']);
const backsplashTypes = new Set(['counter', 'basecabinet']);
export type RenovationRoom = {
  id: string;
  name: string;
  use: RoomUse | null;
  floorM2: number;
  perimeterM: number;
  ceilingHeightMm: number;
  grossWallM2: number;
  openingsM2: number;
  wallTileM2: number;
  wallPaintM2: number;
  ceilingPaintM2: number;
  skirtingM: number;
  doors: number;
  windows: number;
};
export type RenovationScope = {
  settings: RenovationSettings;
  rooms: RenovationRoom[];
  totals: {
    wallPaintM2: number;
    ceilingPaintM2: number;
    wallTileM2: number;
    skirtingM: number;
    doors: number;
    windows: number;
  };
  demolition: { walls: number; lengthM: number; areaM2: number; volumeM3: number };
  phases: (PhaseChanges['totals'] & { baseline: PhaseChanges['baseline'] }) | null;
  assumptions: string;
};
const m2 = (value: number): number => Math.round(value * 1000) / 1000;
const length = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);
const perimeter = (polygon: Point[]): number =>
  polygon.reduce(
    (sum, point, index) => sum + length(point, polygon[(index + 1) % polygon.length]),
    0,
  );
const area = (polygon: Point[]): number =>
  Math.abs(
    polygon.reduce((sum, a, index) => {
      const b = polygon[(index + 1) % polygon.length];
      return sum + a.x * b.y - b.x * a.y;
    }, 0),
  ) / 2;
export function renovationScope(
  project: Project,
  overrides: Partial<RenovationSettings> = {},
): RenovationScope {
  const settings: RenovationSettings = { ...renovationDefaults, ...overrides };
  const ceiling = projectCeilingHeight(project.architecture, project.demolished);
  const openings = projectOpenings(project, settings);
  const demolished = new Set(project.demolished || []);
  const isDemolished = (wall: Wall, index: number): boolean =>
    demolished.has(wall.id) || demolished.has(`w${index}`);
  const standing = projectWalls(project).filter((wall, index) => !isDemolished(wall, index));
  const rooms: RenovationRoom[] = projectRooms(project).map((room): RenovationRoom => {
    const { use } = inferRoomUse(room, project.furniture, room.settings);
    const edge = perimeter(room.polygon),
      walled = Math.max(0, edge - railingLength(room.polygon, standing)),
      floor = area(room.polygon);
    const adjacent = openings.filter((opening) => touches(opening, room.polygon));
    const openingArea = adjacent.reduce((sum, opening) => sum + below(opening, ceiling), 0);
    const doorWidth = adjacent
      .filter((opening) => opening.kind === 'door')
      .reduce((sum, opening) => sum + opening.width, 0);
    const tileHeight = tiledUses.has(use) ? Math.min(settings.wetWallTileHeight, ceiling) : 0;
    const wetTile = tileHeight
      ? Math.max(
          0,
          walled * tileHeight -
            adjacent.reduce((sum, opening) => sum + below(opening, tileHeight), 0),
        )
      : 0;
    const backsplash = (project.furniture || [])
      .filter(
        (item) =>
          backsplashTypes.has(item.type) &&
          Number.isFinite(item.cx) &&
          pointInPolygon({ x: item.cx, y: item.cy }, room.polygon),
      )
      .reduce((sum, item) => sum + item.w * settings.backsplashHeight, 0);
    const grossWall = walled * ceiling,
      netWall = Math.max(0, grossWall - openingArea);
    const tiled = Math.min(netWall, wetTile + backsplash);
    return {
      id: room.id,
      name: room.name,
      use,
      floorM2: m2(floor / 1e6),
      perimeterM: m2(edge / 1000),
      ceilingHeightMm: ceiling,
      grossWallM2: m2(grossWall / 1e6),
      openingsM2: m2(openingArea / 1e6),
      wallTileM2: m2(tiled / 1e6),
      wallPaintM2: m2((netWall - tiled) / 1e6),
      ceilingPaintM2: m2(floor / 1e6),
      skirtingM: m2(Math.max(0, walled - doorWidth) / 1000),
      doors: adjacent.filter((opening) => opening.kind === 'door').length,
      windows: adjacent.filter((opening) => opening.kind === 'window').length,
    };
  });
  const removed = projectWalls(project).filter(isDemolished);
  const demolition = removed.reduce(
    (sum, wall) => {
      const span = length(wall.start, wall.end),
        height = Number(wall.height) || ceiling;
      return {
        walls: sum.walls + 1,
        lengthM: sum.lengthM + span / 1000,
        areaM2: sum.areaM2 + (span * height) / 1e6,
        volumeM3: sum.volumeM3 + (span * height * (Number(wall.thickness) || 100)) / 1e9,
      };
    },
    { walls: 0, lengthM: 0, areaM2: 0, volumeM3: 0 },
  );
  const phases = phaseChanges(project);
  if (phases)
    Object.assign(demolition, {
      walls: phases.totals.removedWalls,
      lengthM: phases.totals.removedLengthM,
      areaM2: phases.totals.removedAreaM2,
      volumeM3: phases.totals.removedVolumeM3,
    });
  const total = (key: 'wallPaintM2' | 'ceilingPaintM2' | 'wallTileM2' | 'skirtingM') =>
    m2(rooms.reduce((sum, room) => sum + room[key], 0));
  return {
    settings,
    rooms,
    totals: {
      wallPaintM2: total('wallPaintM2'),
      ceilingPaintM2: total('ceilingPaintM2'),
      wallTileM2: total('wallTileM2'),
      skirtingM: total('skirtingM'),
      doors: openings.filter((opening) => opening.kind === 'door').length,
      windows: openings.filter((opening) => opening.kind === 'window').length,
    },
    demolition: {
      walls: demolition.walls,
      lengthM: m2(demolition.lengthM),
      areaM2: m2(demolition.areaM2),
      volumeM3: m2(demolition.volumeM3),
    },
    phases: phases && {
      baseline: phases.baseline,
      ...phases.totals,
    },
    assumptions:
      'Wall areas use room perimeters and the project ceiling height, minus doors and windows on each room boundary. Wet-room walls are tiled to the tile height and kitchen counters get a backsplash; the rest is painted. With an existing condition saved, demolition is the walls removed since then and new walls are partitions, with drywall sheets of 1.2 × 2.4 m on both faces and studs at 600 mm centres. Quantities are planning estimates, not a surveyed bill of quantities.',
  };
}
