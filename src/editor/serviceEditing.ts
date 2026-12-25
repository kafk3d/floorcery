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
import type { ServiceGroup, ServiceGroupPart } from '../furniture/models/serviceTypes.ts';
import {
  activeWalls,
  resolveWallPlacement,
  snapToWall,
  wallMetrics,
} from '../furniture/models/serviceWalls.ts';
import type { PlacedInput, WallSnap } from '../furniture/models/serviceWalls.ts';
import { serviceSelectionMarkup, servicePrintMarkup } from '../furniture/models/servicesSymbols.ts';
import { compareSystems, systemNote, systemTitle } from '../furniture/models/serviceSystems.ts';
import type { Floor, Furniture, ServiceSystem, Wall } from '../types/project.ts';
import type { Translate } from '../types/editor.ts';

type StackPoint = PlacedInput & Pick<Furniture, 'id'>;
type ScheduleItem = Partial<Furniture>;

export const serviceWalls = (project: Floor): Wall[] =>
  activeWalls(projectWalls(project), project.demolished);
export function snapServicePoint(
  project: Floor,
  f: PlacedInput,
  x: number,
  y: number,
  tolerance: number,
): WallSnap | null {
  if (!isWallMounted(f)) return null;
  return snapToWall(f, x, y, serviceWalls(project), tolerance);
}
export function placeServiceNearWall(project: Floor, f: PlacedInput, tolerance: number): boolean {
  const snapped = snapServicePoint(project, f, f.cx, f.cy, tolerance);
  if (snapped)
    Object.assign(f, { cx: snapped.cx, cy: snapped.cy, rot: snapped.rot, wallId: snapped.wallId });
  return !!snapped;
}
export function serviceWallFields(project: Floor, f: PlacedInput, translate: Translate): string {
  if (!isWallMounted(f)) return '';
  const metrics = wallMetrics(f, serviceWalls(project));
  if (!metrics)
    return `<p class="col-span-full text-xs leading-relaxed text-mute" data-service-wall="none">${translate('ui.property.wall.unattached')}</p>`;
  const input = (side: 'left' | 'right') =>
    `<label>${translate(`ui.property.corner.${side}`)} (mm)<input type="number" data-service-wall="${side}" value="${metrics[side]}" min="0" step="10"></label>`;
  return `${input('left')}${input('right')}<p class="col-span-full -mt-1 text-[11px] leading-snug text-faint">${translate('ui.property.corner.hint')}</p>`;
}
export function moveServiceAlongWall(
  project: Floor,
  f: PlacedInput,
  side: 'left' | 'right',
  distance: number,
  translate: Translate,
): string | null {
  const walls = serviceWalls(project),
    metrics = wallMetrics(f, walls);
  if (!metrics || !Number.isFinite(distance)) return translate('ui.property.wall.unattached');
  try {
    resolveWallPlacement(
      f,
      {
        id: metrics.wall.id,
        side: metrics.side,
        from: metrics[`${side}From` as const],
        distance,
        near: metrics.s,
        ceilingHeight: projectCeilingHeight(project.architecture, project.demolished),
      },
      { walls, rooms: [], openings: projectOpenings(project) },
    );
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}
export function serviceSelection(project: Floor, f: PlacedInput, k: number): string {
  if (!isServicePoint(f)) return '';
  return serviceSelectionMarkup(f, wallMetrics(f, serviceWalls(project)), k);
}
export function serviceStackMap(points: StackPoint[]): Map<string, StackPoint[]> {
  const positions = new Map<string, StackPoint[]>();
  for (const point of points) {
    if (!isWallMounted(point)) continue;
    const rotation = (((Number(point.rot) || 0) % 360) + 360) % 360;
    const angle = (rotation * Math.PI) / 180;
    const depth = (Number(point.d) || 0) / 2;
    const x = Math.round(point.cx + depth * Math.sin(angle));
    const y = Math.round(point.cy - depth * Math.cos(angle));
    const key = [x, y, Math.round(rotation * 10) % 3600].join(':');
    if (!positions.has(key)) positions.set(key, []);
    positions.get(key)!.push(point);
  }
  const stacks = new Map<string, StackPoint[]>();
  for (const points of positions.values()) {
    if (points.length < 2) continue;
    points.sort((a, b) => centreHeight(a) - centreHeight(b));
    for (const point of points) stacks.set(point.id, points);
  }
  return stacks;
}
function scheduleLines(
  points: ScheduleItem[],
  translate: Translate,
  name: (f: ScheduleItem) => string | undefined,
): string[][] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const f of points) {
    const group = isServicePoint(f)
        ? serviceGroup(f)
        : ({
            key: `item:${f.type}:${name(f)}`,
            name: name(f),
            parts: [] as ServiceGroupPart[],
          } as ServiceGroup),
      line = counts.get(group.key) || { label: serviceGroupLabel(group, translate), count: 0 };
    line.count++;
    counts.set(group.key, line);
  }
  return [...counts.values()].map(({ label, count }) => [label, String(count)]);
}
export function serviceSchedule(
  points: ScheduleItem[],
  translate: Translate,
  systems: ServiceSystem[] = [],
  name: (f: ScheduleItem) => string | undefined = (f: ScheduleItem) => f.name || f.type,
): string[][] {
  if (!systems?.length) return scheduleLines(points, translate, name);
  const rows: string[][] = [],
    known = new Set<string | undefined>(systems.map((system) => system.id));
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
