import {
  excludedFurniture,
  furnitureSharesHeight,
  furnitureVerticalRange,
  overlapSAT,
  polygonForFurniture,
} from '../furniture/core/collisionEngine.js';
import {
  activeWallPolygons,
  doorSwings,
  pointInPolygon,
  projectRooms,
  roomAt,
  windowPolygons,
} from './geometry.js';
import { inferRoomUse } from './roomUse.js';
import { areCompanions, defaultRulePack, fixedTypes } from './rulePack.js';

const validId = /^[a-zA-Z0-9:_-]{1,120}$/;
const valid = (item) =>
  item &&
  Number.isFinite(item.cx) &&
  Number.isFinite(item.cy) &&
  Number(item.w) > 0 &&
  Number(item.d) > 0;
function bounds(polygon) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of polygon) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return [x0, y0, x1, y1];
}
const boxesMeet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
export function shape(polygon) {
  return { polygon, box: bounds(polygon) };
}
export function hits(a, b) {
  return boxesMeet(a.box, b.box) && overlapSAT(a.polygon, b.polygon);
}
export function footprint(item, pack) {
  const inset = Math.min(pack.tolerance, item.w / 4, item.d / 4);
  return shape(polygonForFurniture(item, -inset));
}
export function createInsightContext(project, options = {}) {
  const pack = { ...defaultRulePack, ...options.rulePack };
  const furniture = (project.furniture || []).filter(valid);
  const rooms = projectRooms(project).map((room) => ({
    ...room,
    ...inferRoomUse(room, furniture, room.settings),
    shape: shape(room.polygon),
  }));
  const solids = furniture
    .filter((item) => !excludedFurniture(item))
    .map((item) => ({ item, shape: footprint(item, pack) }));
  return {
    project,
    pack,
    rooms,
    furniture,
    solids,
    walls: activeWallPolygons(project).map((wall) => ({ ...wall, shape: shape(wall.polygon) })),
    doors: doorSwings(project).map((door) => ({ ...door, shape: shape(door.polygon) })),
    windows: windowPolygons(project).map(shape),
    catalog: options.catalog || [],
  };
}
export const floorLevel = (item, limit) => furnitureVerticalRange(item)[0] < limit;
export const label = (item) => String(item.name || item.type || 'Object');
export const roomOf = (context, item) => roomAt(context.rooms, { x: item.cx, y: item.cy });
export const movable = (item) => !fixedTypes.has(item.type) && validId.test(String(item.id));
export function conflicts(context, item, candidate, ignore = new Set()) {
  const found = [];
  for (const wall of context.walls)
    if (hits(candidate, wall.shape)) found.push({ kind: 'wall', id: wall.id });
  for (const other of context.solids) {
    if (other.item.id === item.id || ignore.has(other.item.id)) continue;
    if (!furnitureSharesHeight(item, other.item) || areCompanions(item, other.item)) continue;
    if (hits(candidate, other.shape)) found.push({ kind: 'furniture', id: other.item.id });
  }
  if (floorLevel(item, context.pack.doorSwingClearHeight))
    for (const door of context.doors)
      if (hits(candidate, door.shape)) found.push({ kind: 'door', id: door.id });
  return found;
}
const directions = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
];
export function findNudge(context, item, { axes = directions, accept = () => true } = {}) {
  const room = roomOf(context, item);
  const { nudgeStep, nudgeLimit } = context.pack;
  for (let distance = nudgeStep; distance <= nudgeLimit; distance += nudgeStep)
    for (const [dx, dy] of axes) {
      const moved = {
        ...item,
        cx: Math.round(item.cx + dx * distance),
        cy: Math.round(item.cy + dy * distance),
      };
      if (room && !pointInPolygon({ x: moved.cx, y: moved.cy }, room.polygon)) continue;
      const candidate = footprint(moved, context.pack);
      if (conflicts(context, moved, candidate).length || !accept(moved)) continue;
      return {
        cx: moved.cx,
        cy: moved.cy,
        distance: Math.round(Math.hypot(moved.cx - item.cx, moved.cy - item.cy)),
      };
    }
  return null;
}
export function moveFix(item, position) {
  if (!position) return null;
  return {
    label: 'ui.insights.fix.move',
    params: { item: label(item), distance: position.distance },
    summary: `Move ${label(item)} by ${position.distance} mm.`,
    operations: [
      { type: 'updateFurniture', id: String(item.id), patch: { cx: position.cx, cy: position.cy } },
    ],
  };
}
function hash(text) {
  let value = 5381;
  for (let i = 0; i < text.length; i++) value = ((value * 33) ^ text.charCodeAt(i)) >>> 0;
  return value.toString(36);
}
export function finding(rule, severity, ids, data) {
  const key = `${rule}:${ids.map(String).join('+')}`;
  return {
    id: key.length <= 200 ? key : `${rule}:${hash(key)}`,
    rule,
    category: rule.split('.')[0],
    severity,
    ...data,
  };
}
