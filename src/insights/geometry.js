import { overlapSAT, polygonForWall } from '../furniture/core/collisionEngine.js';
import { projectWalls } from '../editor/projectGeometry.js';

export const toPoints = (poly = []) => poly.map(([x, y]) => ({ x, y }));
export const rectPolygon = ([x0, y0, x1, y1]) => [
  { x: Math.min(x0, x1), y: Math.min(y0, y1) },
  { x: Math.max(x0, x1), y: Math.min(y0, y1) },
  { x: Math.max(x0, x1), y: Math.max(y0, y1) },
  { x: Math.min(x0, x1), y: Math.max(y0, y1) },
];
export function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
function pointSegmentDistance(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function edgeDistance(a, b) {
  let best = Infinity;
  for (const [p, q] of [
    [a, b],
    [b, a],
  ])
    for (const point of p)
      for (let i = 0; i < q.length; i++)
        best = Math.min(best, pointSegmentDistance(point, q[i], q[(i + 1) % q.length]));
  return best;
}
export function localFrame(item) {
  const angle = ((Number(item.rot) || 0) * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  return (x, y) => ({ x: item.cx + x * cos - y * sin, y: item.cy + x * sin + y * cos });
}
export function localRect(item, x0, y0, x1, y1) {
  const at = localFrame(item);
  return [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
}
export function projectRooms(project) {
  return (project.architecture?.rooms || [])
    .filter((room) => Array.isArray(room.poly) && room.poly.length >= 3)
    .map((room) => ({
      id: room.id,
      name: project.rooms?.[room.id]?.name || room.name || room.id,
      settings: project.rooms?.[room.id] || {},
      poly: room.poly,
      polygon: toPoints(room.poly),
    }));
}
export function roomAt(rooms, point) {
  return (
    rooms
      .filter((room) => pointInPolygon(point, room.polygon))
      .sort((a, b) => polygonArea(a.polygon) - polygonArea(b.polygon))[0] || null
  );
}
function polygonArea(polygon) {
  return Math.abs(
    polygon.reduce((sum, point, index) => {
      const next = polygon[(index + 1) % polygon.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2,
  );
}
export function activeWallPolygons(project) {
  const demolished = new Set(project.demolished || []);
  return projectWalls(project)
    .filter((wall, index) => !demolished.has(wall.id) && !demolished.has(`w${index}`))
    .map((wall) => ({ ...wall, polygon: polygonForWall(wall) }))
    .filter((wall) => wall.polygon.length >= 3);
}
export function doorSwings(project, segments = 8) {
  return (project.architecture?.doors || [])
    .flatMap((door, index) => {
      const [hx, hy] = door.h || [],
        [cx, cy] = door.c || [],
        [ox, oy] = door.o || [],
        radius = Number(door.len);
      if (![hx, hy, cx, cy, ox, oy, radius].every(Number.isFinite) || radius <= 0) return [];
      const from = Math.atan2(cy, cx);
      let sweep = Math.atan2(oy, ox) - from;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      const polygon = [{ x: hx, y: hy }];
      for (let i = 0; i <= segments; i++) {
        const angle = from + (sweep * i) / segments;
        polygon.push({ x: hx + Math.cos(angle) * radius, y: hy + Math.sin(angle) * radius });
      }
      return [{ id: `door${index}`, name: door.name || 'Door', polygon }];
    })
    .concat(furnitureDoorSwings(project, segments));
}
export function swingSector(hinge, closed, open, radius, segments) {
  const from = Math.atan2(closed.y, closed.x);
  let sweep = Math.atan2(open.y, open.x) - from;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const polygon = [hinge];
  for (let i = 0; i <= segments; i++) {
    const angle = from + (sweep * i) / segments;
    polygon.push({ x: hinge.x + Math.cos(angle) * radius, y: hinge.y + Math.sin(angle) * radius });
  }
  return polygon;
}
export const hingedDoors = new Set(['door', 'dooropen', 'doorentry', 'doordouble']);
export function furnitureDoorSwings(project, segments = 8) {
  return (project.furniture || [])
    .filter(
      (item) =>
        hingedDoors.has(item.type) &&
        Number.isFinite(item.cx) &&
        Number.isFinite(item.cy) &&
        item.w > 0,
    )
    .flatMap((item) => {
      const at = localFrame(item),
        angle = ((Number(item.rot) || 0) * Math.PI) / 180,
        along = { x: Math.cos(angle), y: Math.sin(angle) },
        front = { x: Math.sin(angle), y: -Math.cos(angle) },
        name = item.name || 'Door';
      const hingeY = ['door', 'doordouble'].includes(item.type) ? item.d / 2 : 0;
      const leaves =
        item.type === 'doordouble'
          ? [
              [at(-item.w / 2, hingeY), along, item.w / 2],
              [at(item.w / 2, hingeY), { x: -along.x, y: -along.y }, item.w / 2],
            ]
          : [[at(-item.w / 2, hingeY), along, item.w]];
      return leaves.map(([hinge, closed, radius], index) => ({
        id: `${item.id}:${index}`,
        name,
        polygon: swingSector(hinge, closed, front, radius, segments),
      }));
    });
}
export function windowPolygons(project) {
  return [
    ...(project.architecture?.windows || [])
      .filter((rect) => Array.isArray(rect) && rect.slice(0, 4).every(Number.isFinite))
      .map((rect) => rectPolygon(rect)),
    ...(project.furniture || [])
      .filter((item) => /^window/.test(item.type || ''))
      .map((item) => localRect(item, -item.w / 2, -item.d / 2, item.w / 2, item.d / 2)),
  ];
}
export const overlaps = (a, b) => overlapSAT(a, b);
