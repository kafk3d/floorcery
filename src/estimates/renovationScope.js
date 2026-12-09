import { windowSpec } from '../architecture/core/windowSpec.js';
import { projectCeilingHeight } from '../architecture/core/projectHeights.js';
import { projectWalls } from '../editor/projectGeometry.js';
import {
  edgeDistance,
  localRect,
  pointInPolygon,
  projectRooms,
  rectPolygon,
} from '../insights/geometry.js';
import { inferRoomUse } from '../insights/roomUse.js';

export const renovationDefaults = Object.freeze({
  paintCoats: 2,
  paintCoverageM2PerLiter: 10,
  wetWallTileHeight: 2100,
  backsplashHeight: 600,
  doorHeight: 2100,
});
const tiledUses = new Set(['bathroom', 'toilet']);
const backsplashTypes = new Set(['counter', 'basecabinet']);
const m2 = (value) => Math.round(value * 1000) / 1000;
const length = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const perimeter = (polygon) =>
  polygon.reduce(
    (sum, point, index) => sum + length(point, polygon[(index + 1) % polygon.length]),
    0,
  );
const area = (polygon) =>
  Math.abs(
    polygon.reduce((sum, a, index) => {
      const b = polygon[(index + 1) % polygon.length];
      return sum + a.x * b.y - b.x * a.y;
    }, 0),
  ) / 2;
const centre = (polygon) => ({
  x: polygon.reduce((sum, point) => sum + point.x, 0) / polygon.length,
  y: polygon.reduce((sum, point) => sum + point.y, 0) / polygon.length,
});
function rectSpan([x0, y0, x1, y1]) {
  return Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
}
export function projectOpenings(project, settings = renovationDefaults) {
  const architecture = project.architecture || {};
  const doors = (architecture.doors || [])
    .filter((door) => Array.isArray(door.rect))
    .map((door, index) => ({
      id: `door${index}`,
      kind: 'door',
      width: Number(door.len) || rectSpan(door.rect),
      sill: 0,
      height: settings.doorHeight,
      polygon: rectPolygon(door.rect),
    }));
  const slides = (architecture.slides || [])
    .filter((slide) => Array.isArray(slide.rect))
    .map((slide, index) => ({
      id: `slide${index}`,
      kind: 'door',
      width: rectSpan(slide.rect),
      sill: 0,
      height: settings.doorHeight,
      polygon: rectPolygon(slide.rect),
    }));
  const windows = (architecture.windows || [])
    .filter((rect) => Array.isArray(rect) && rect.slice(0, 4).every(Number.isFinite))
    .map((rect, index) => {
      const spec = windowSpec({ type: 'window' });
      return {
        id: `window${index}`,
        kind: 'window',
        width: rectSpan(rect),
        sill: spec.sill,
        height: spec.height,
        polygon: rectPolygon(rect),
      };
    });
  const items = (project.furniture || [])
    .filter(
      (item) =>
        /^(door|window)/.test(item.type || '') &&
        Number.isFinite(item.cx) &&
        Number.isFinite(item.cy) &&
        item.w > 0 &&
        item.d > 0,
    )
    .map((item) => {
      const window = item.type.startsWith('window'),
        spec = window ? windowSpec(item) : null;
      return {
        id: String(item.id),
        kind: window ? 'window' : 'door',
        width: item.w,
        sill: window ? spec.sill : 0,
        height: window ? spec.height : Number(item.h) || settings.doorHeight,
        polygon: localRect(item, -item.w / 2, -item.d / 2, item.w / 2, item.d / 2),
      };
    });
  return [...doors, ...slides, ...windows, ...items];
}
function touches(opening, polygon) {
  const point = centre(opening.polygon);
  if (pointInPolygon(point, polygon)) return true;
  const depth = Math.min(
    ...opening.polygon.map((p, index) =>
      length(p, opening.polygon[(index + 1) % opening.polygon.length]),
    ),
  );
  return edgeDistance([point], polygon) <= depth / 2 + 30;
}
const below = (opening, limit) =>
  opening.width * Math.max(0, Math.min(opening.sill + opening.height, limit) - opening.sill);
export function renovationScope(project, overrides = {}) {
  const settings = { ...renovationDefaults, ...overrides };
  const ceiling = projectCeilingHeight(project.architecture, project.demolished);
  const openings = projectOpenings(project, settings);
  const rooms = projectRooms(project).map((room) => {
    const { use } = inferRoomUse(room, project.furniture, room.settings);
    const edge = perimeter(room.polygon),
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
          edge * tileHeight -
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
    const grossWall = edge * ceiling,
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
      skirtingM: m2(Math.max(0, edge - doorWidth) / 1000),
      doors: adjacent.filter((opening) => opening.kind === 'door').length,
      windows: adjacent.filter((opening) => opening.kind === 'window').length,
    };
  });
  const demolished = new Set(project.demolished || []);
  const removed = projectWalls(project).filter(
    (wall, index) => demolished.has(wall.id) || demolished.has(`w${index}`),
  );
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
  const total = (key) => m2(rooms.reduce((sum, room) => sum + room[key], 0));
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
    assumptions:
      'Wall areas use room perimeters and the project ceiling height, minus doors and windows on each room boundary. Wet-room walls are tiled to the tile height and kitchen counters get a backsplash; the rest is painted. Quantities are planning estimates, not a surveyed bill of quantities.',
  };
}
