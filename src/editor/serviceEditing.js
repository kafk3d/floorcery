import { projectWalls } from './projectGeometry.js';
import { projectOpenings } from '../architecture/core/openings.js';
import { projectCeilingHeight } from '../architecture/core/projectHeights.js';
import {
  isServicePoint,
  isWallMounted,
  serviceGroup,
  serviceGroupLabel,
} from '../furniture/models/serviceTypes.js';
import {
  activeWalls,
  resolveWallPlacement,
  snapToWall,
  wallMetrics,
} from '../furniture/models/serviceWalls.js';
import { serviceSelectionMarkup, servicePrintMarkup } from '../furniture/models/servicesSymbols.js';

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
export function serviceSchedule(points, translate) {
  const counts = new Map();
  for (const f of points) {
    const group = serviceGroup(f),
      line = counts.get(group.key) || { label: serviceGroupLabel(group, translate), count: 0 };
    line.count++;
    counts.set(group.key, line);
  }
  return [...counts.values()].map(({ label, count }) => [label, String(count)]);
}
export { servicePrintMarkup };
