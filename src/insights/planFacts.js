import { projectOpenings } from "../architecture/core/openings.js";
import { projectCeilingHeight } from "../architecture/core/projectHeights.js";
import { levelProjects } from "../architecture/core/levels.js";
import { flooringProduct } from "../catalog/flooring.js";
import { projectWalls } from "../editor/projectGeometry.js";
import {
  edgeDistance,
  pointInPolygon,
  projectRooms,
  roomAt,
} from "./geometry.js";
import { inferRoomUse } from "./roomUse.js";

const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const planSides = [
  "top",
  "top-right",
  "right",
  "bottom-right",
  "bottom",
  "bottom-left",
  "left",
  "top-left",
];
const m2 = (value) => Math.round(value / 1e4) / 100;
const metres = (value) => Math.round(value / 10) / 100;
const length = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const centre = (polygon) => ({
  x: polygon.reduce((sum, point) => sum + point.x, 0) / polygon.length,
  y: polygon.reduce((sum, point) => sum + point.y, 0) / polygon.length,
});
const area = (polygon) =>
  Math.abs(
    polygon.reduce((sum, a, index) => {
      const b = polygon[(index + 1) % polygon.length];
      return sum + a.x * b.y - b.x * a.y;
    }, 0),
  ) / 2;

export function openingTouches(opening, polygon) {
  const depth = Math.min(
    ...opening.polygon.map((p, index) =>
      length(p, opening.polygon[(index + 1) % opening.polygon.length]),
    ),
  );
  return edgeDistance([centre(opening.polygon)], polygon) <= depth / 2 + 30;
}
export const openingAreaBelow = (opening, limit) =>
  opening.width *
  Math.max(0, Math.min(opening.sill + opening.height, limit) - opening.sill);

export function bearing(vector, north = 0) {
  const degrees = (Math.atan2(vector.x, -vector.y) * 180) / Math.PI - north;
  return ((degrees % 360) + 360) % 360;
}
const octant = (degrees) => Math.round(degrees / 45) % 8;

function segmentDistance(point, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    span = dx * dx + dy * dy;
  const t = span
    ? Math.max(
        0,
        Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / span),
      )
    : 0;
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

function mergedEdges(polygon) {
  const edges = polygon.map((a, index) => ({
    a,
    b: polygon[(index + 1) % polygon.length],
  }));
  const straight = (first, second) => {
    const ux = first.b.x - first.a.x,
      uy = first.b.y - first.a.y,
      vx = second.b.x - second.a.x,
      vy = second.b.y - second.a.y;
    return (
      Math.abs(ux * vy - uy * vx) <=
        0.001 * Math.hypot(ux, uy) * Math.hypot(vx, vy) && ux * vx + uy * vy > 0
    );
  };
  const kept = edges.filter((edge) => length(edge.a, edge.b) > 1);
  if (kept.length < 3) return kept;
  let start = kept.findIndex(
    (edge, index) => !straight(kept.at(index - 1), edge),
  );
  if (start < 0) start = 0;
  const ordered = [...kept.slice(start), ...kept.slice(0, start)],
    merged = [];
  for (const edge of ordered) {
    const last = merged.at(-1);
    if (last && straight(last, edge)) last.b = edge.b;
    else merged.push({ ...edge });
  }
  return merged;
}

function outward(edge, polygon) {
  const span = length(edge.a, edge.b),
    normal = {
      x: (edge.b.y - edge.a.y) / span,
      y: -(edge.b.x - edge.a.x) / span,
    },
    mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 };
  return pointInPolygon(
    { x: mid.x + normal.x * 20, y: mid.y + normal.y * 20 },
    polygon,
  )
    ? { x: -normal.x, y: -normal.y }
    : normal;
}

function wallsBehind(edge, normal, walls) {
  const span = length(edge.a, edge.b),
    along = {
      x: (edge.b.x - edge.a.x) / span,
      y: (edge.b.y - edge.a.y) / span,
    };
  return walls.filter((wall) => {
    const half = (Number(wall.thickness) || 100) / 2;
    const wx = wall.end.x - wall.start.x,
      wy = wall.end.y - wall.start.y,
      wl = Math.hypot(wx, wy);
    if (!wl || Math.abs(wx * along.y - wy * along.x) > 0.02 * wl) return false;
    const offset = (point) =>
      (point.x - edge.a.x) * normal.x + (point.y - edge.a.y) * normal.y;
    if (Math.abs(offset(wall.start) - half) > half + 40) return false;
    const project = (point) =>
      (point.x - edge.a.x) * along.x + (point.y - edge.a.y) * along.y;
    const lo = Math.min(project(wall.start), project(wall.end)),
      hi = Math.max(project(wall.start), project(wall.end));
    return Math.min(hi, span) - Math.max(lo, 0) > Math.min(200, span / 2);
  });
}

function neighbours(edge, normal, depth, room, rooms) {
  const found = new Set();
  for (const t of [0.2, 0.5, 0.8]) {
    const point = {
      x: edge.a.x + (edge.b.x - edge.a.x) * t + normal.x * (depth + 60),
      y: edge.a.y + (edge.b.y - edge.a.y) * t + normal.y * (depth + 60),
    };
    const other = roomAt(
      rooms.filter((value) => value.id !== room.id),
      point,
    );
    if (other) found.add(other.id);
  }
  return [...found];
}

export function roomSides(
  room,
  { openings, rooms, walls, ceiling, north = 0, names = new Map() },
) {
  const edges = mergedEdges(room.polygon);
  const touching = openings.filter((opening) =>
    openingTouches(opening, room.polygon),
  );
  const assigned = new Map(edges.map((edge) => [edge, []]));
  for (const opening of touching) {
    const at = centre(opening.polygon);
    const nearest = edges.reduce((best, edge) =>
      segmentDistance(at, edge.a, edge.b) < segmentDistance(at, best.a, best.b)
        ? edge
        : best,
    );
    assigned.get(nearest).push(opening);
  }
  return edges.map((edge, index) => {
    const normal = outward(edge, room.polygon),
      span = length(edge.a, edge.b),
      backing = wallsBehind(edge, normal, walls),
      depth = Math.max(
        0,
        ...backing.map((wall) => Number(wall.thickness) || 100),
      ),
      next = neighbours(edge, normal, depth, room, rooms),
      direction = bearing(normal, north),
      planDirection = bearing(normal, 0),
      list = assigned.get(edge),
      openingArea = list.reduce(
        (sum, opening) => sum + openingAreaBelow(opening, ceiling),
        0,
      ),
      gross = span * ceiling;
    return {
      ref: `${room.id}/s${index + 1}`,
      from: [Math.round(edge.a.x), Math.round(edge.a.y)],
      to: [Math.round(edge.b.x), Math.round(edge.b.y)],
      lengthMm: Math.round(span),
      facing: compass[octant(direction)],
      bearing: Math.round(direction),
      planSide: planSides[octant(planDirection)],
      kind: next.length ? "shared" : backing.length ? "exterior" : "open",
      ...(next.length ? { neighbours: next } : {}),
      wallIds: backing.map((wall) => String(wall.id)),
      openings: list.map((opening) => ({
        id: opening.id,
        ...(names.get(opening.id) ? { name: names.get(opening.id) } : {}),
        kind: opening.kind,
        widthMm: Math.round(opening.width),
        heightMm: Math.round(opening.height),
        sillMm: Math.round(opening.sill),
      })),
      grossMm2: gross,
      openingsMm2: openingArea,
      netMm2: Math.max(0, gross - openingArea),
    };
  });
}

function rectangle(sides) {
  if (sides.length !== 4) return null;
  const square = sides.every((side, index) => {
    const next = sides[(index + 1) % 4];
    const u = [side.to[0] - side.from[0], side.to[1] - side.from[1]],
      v = [next.to[0] - next.from[0], next.to[1] - next.from[1]];
    return (
      Math.abs(u[0] * v[0] + u[1] * v[1]) <=
      0.01 * Math.hypot(...u) * Math.hypot(...v)
    );
  });
  return square ? [sides[0].lengthMm, sides[1].lengthMm] : null;
}

function floorFinish(settings) {
  if (!settings.mat) return null;
  const product = flooringProduct(settings.mat);
  return {
    material: settings.mat,
    ...(product
      ? {
          product: `${product.brand} ${product.series} ${product.decor}${product.code && product.code !== product.decor ? ` ${product.code}` : ""}`,
          plankMm: [
            product.plank.length,
            product.plank.width,
            product.plank.thickness,
          ],
        }
      : {}),
    ...(settings.layout ? { layout: settings.layout } : {}),
  };
}

function floorFacts(floor, { north, roomId }) {
  const project = floor.project,
    ceiling = projectCeilingHeight(project.architecture, project.demolished),
    demolished = new Set(project.demolished || []),
    walls = projectWalls(project).filter(
      (wall, index) => !demolished.has(wall.id) && !demolished.has(`w${index}`),
    ),
    openings = projectOpenings(project),
    rooms = projectRooms(project),
    names = new Map(
      (project.furniture || [])
        .filter((item) => item.name)
        .map((item) => [String(item.id), item.name]),
    );
  const placed = (project.furniture || []).filter(
    (item) => Number.isFinite(item.cx) && Number.isFinite(item.cy),
  );
  return rooms
    .filter((room) => !roomId || room.id === roomId)
    .map((room) => {
      const sides = roomSides(room, {
          openings,
          rooms,
          walls,
          ceiling,
          north,
          names,
        }),
        { use } = inferRoomUse(room, project.furniture, room.settings),
        floorArea = area(room.polygon),
        perimeter = sides.reduce((sum, side) => sum + side.lengthMm, 0),
        all = sides.flatMap((side) => side.openings),
        doorWidth = all
          .filter((opening) => opening.kind === "door")
          .reduce((sum, opening) => sum + opening.widthMm, 0),
        size = rectangle(sides);
      const sum = (key) => sides.reduce((total, side) => total + side[key], 0);
      return {
        id: room.id,
        name: room.name,
        use,
        level: floor.id,
        floorM2: m2(floorArea),
        perimeterM: metres(perimeter),
        ceilingMm: ceiling,
        ...(size ? { sizeMm: size } : {}),
        floor: floorFinish(room.settings),
        windows: all.filter((opening) => opening.kind === "window").length,
        doors: all.filter((opening) => opening.kind === "door").length,
        wallGrossM2: m2(sum("grossMm2")),
        openingsM2: m2(sum("openingsMm2")),
        wallNetM2: m2(sum("netMm2")),
        ceilingM2: m2(floorArea),
        skirtingM: metres(Math.max(0, perimeter - doorWidth)),
        sides: sides.map(({ grossMm2, openingsMm2, netMm2, ...side }) => ({
          ...side,
          grossM2: m2(grossMm2),
          openingsM2: m2(openingsMm2),
          netM2: m2(netMm2),
        })),
        objects: placed
          .filter(
            (item) =>
              !/^(door|window)/.test(item.type || "") &&
              pointInPolygon({ x: item.cx, y: item.cy }, room.polygon),
          )
          .map((item) => ({
            id: String(item.id),
            type: item.type,
            ...(item.name ? { name: item.name } : {}),
            sizeMm: [
              item.w,
              item.d,
              ...(Number.isFinite(item.h) ? [item.h] : []),
            ].map(Math.round),
          })),
      };
    });
}

export function roomFacts(project, { levelId, roomId } = {}) {
  const north = Number(project.site?.north) || 0;
  return levelProjects(project)
    .filter((floor) => !levelId || floor.id === levelId)
    .flatMap((floor) => floorFacts(floor, { north, roomId }));
}

export function planFacts(project, { levelId, roomId } = {}) {
  const rooms = roomFacts(project, { levelId, roomId });
  const total = (list, key) =>
    Math.round(list.reduce((sum, room) => sum + room[key], 0) * 100) / 100;
  return {
    north: Number(project.site?.north) || 0,
    levels: levelProjects(project)
      .filter((floor) => !levelId || floor.id === levelId)
      .map((floor) => {
        const list = rooms.filter((room) => room.level === floor.id);
        return {
          id: floor.id,
          name: floor.name,
          elevationMm: floor.elevation,
          ceilingMm: floor.height,
          rooms: list.length,
          floorM2: total(list, "floorM2"),
          wallNetM2: total(list, "wallNetM2"),
        };
      }),
    rooms,
    note: "Lengths are interior wall faces in mm; areas in m². Wall areas use the level ceiling height; openings are deducted up to that height. facing is the compass direction the face looks out to, from the plan north; planSide is the same direction on the drawing.",
  };
}
