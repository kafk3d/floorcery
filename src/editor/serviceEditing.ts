import { projectWalls } from './projectGeometry.ts';
import { projectOpenings } from '../architecture/core/openings.ts';
import { projectCeilingHeight } from '../architecture/core/projectHeights.ts';
import {
  centreHeight,
  isServicePoint,
  isWallMounted,
  serviceGroup,
  serviceGroupLabel,
} from '../furniture/models/serviceTypes.ts';
import {
  activeWalls,
  resolveWallPlacement,
  snapToWall,
  wallMetrics,
} from '../furniture/models/serviceWalls.ts';
import { serviceSelectionMarkup, servicePrintMarkup } from '../furniture/models/servicesSymbols.ts';
import { compareSystems, systemNote, systemTitle } from '../furniture/models/serviceSystems.ts';

export const serviceWalls = (project) => activeWalls(projectWalls(project), project.demolished);
export function snapServicePoint(project, f, x, y, tolerance) {
  if (!isWallMounted(f)) return null;
  return snapToWall(f, x, y, serviceWalls(project), tolerance);
}
export function placeServiceNearWall(project, f, tolerance) {
  const snapped = snapServicePoint(project, f, f.cx, f.cy, tolerance);
  if (snapped)
    Object.assign(f, { cx: snapped.cx, cy: snapped.cy, rot: snapped.rot, wallId: snapped.wallId });
  return !!snapped;
}
export function serviceWallFields(project, f, translate) {
  if (!isWallMounted(f)) return '';
  const metrics = wallMetrics(f, serviceWalls(project));
  if (!metrics)
    return `<p class="col-span-full text-xs leading-relaxed text-mute" data-service-wall="none">${translate('ui.property.wall.unattached')}</p>`;
  const input = (side) =>
    `<label>${translate(`ui.property.corner.${side}`)} (mm)<input type="number" data-service-wall="${side}" value="${metrics[side]}" min="0" step="10"></label>`;
  return `${input('left')}${input('right')}<p class="col-span-full -mt-1 text-[11px] leading-snug text-faint">${translate('ui.property.corner.hint')}</p>`;
}
export function moveServiceAlongWall(project, f, side, distance, translate) {
  const walls = serviceWalls(project),
    metrics = wallMetrics(f, walls);
  if (!metrics || !Number.isFinite(distance)) return translate('ui.property.wall.unattached');
  try {
    resolveWallPlacement(
      f,
      {
        id: metrics.wall.id,
        side: metrics.side,
        from: metrics[`${side}From`],
        distance,
        near: metrics.s,
        ceilingHeight: projectCeilingHeight(project.architecture, project.demolished),
      },
      { walls, rooms: [], openings: projectOpenings(project) },
    );
    return null;
  } catch (error) {
    return error.message;
  }
}
export function serviceSelection(project, f, k) {
  if (!isServicePoint(f)) return '';
  return serviceSelectionMarkup(f, wallMetrics(f, serviceWalls(project)), k);
}
export function serviceStackMap(points) {
  const positions = new Map();
  for (const point of points) {
    if (!isWallMounted(point)) continue;
    const rotation = (((Number(point.rot) || 0) % 360) + 360) % 360;
    const angle = (rotation * Math.PI) / 180;
    const depth = (Number(point.d) || 0) / 2;
    const x = Math.round(point.cx + depth * Math.sin(angle));
    const y = Math.round(point.cy - depth * Math.cos(angle));
    const key = [x, y, Math.round(rotation * 10) % 3600].join(':');
    if (!positions.has(key)) positions.set(key, []);
    positions.get(key).push(point);
  }
  const stacks = new Map();
  for (const points of positions.values()) {
    if (points.length < 2) continue;
    points.sort((a, b) => centreHeight(a) - centreHeight(b));
    for (const point of points) stacks.set(point.id, points);
  }
  return stacks;
}
function scheduleLines(points, translate, name) {
  const counts = new Map();
  for (const f of points) {
    const group = isServicePoint(f)
        ? serviceGroup(f)
        : { key: `item:${f.type}:${name(f)}`, name: name(f), parts: [] },
      line = counts.get(group.key) || { label: serviceGroupLabel(group, translate), count: 0 };
    line.count++;
    counts.set(group.key, line);
  }
  return [...counts.values()].map(({ label, count }) => [label, String(count)]);
}
export function serviceSchedule(points, translate, systems = [], name = (f) => f.name || f.type) {
  if (!systems?.length) return scheduleLines(points, translate, name);
  const rows = [],
    known = new Set(systems.map((system) => system.id));
  for (const system of [...systems].sort(compareSystems)) {
    const members = points.filter((f) => f.system === system.id);
    if (!members.length) continue;
    rows.push([systemTitle(system), String(members.length), 'heading']);
    const note = systemNote(system);
    if (note) rows.push([note, '', 'note']);
    rows.push(...scheduleLines(members, translate, name).map((row) => [...row, 'item']));
  }
  const loose = points.filter((f) => !known.has(f.system));
  if (loose.length) {
    rows.push([translate('ui.systems.unconnected'), String(loose.length), 'heading']);
    rows.push(...scheduleLines(loose, translate, name).map((row) => [...row, 'item']));
  }
  return rows;
}
export { servicePrintMarkup };
