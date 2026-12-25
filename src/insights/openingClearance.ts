import { levelProjects } from '../architecture/core/levels.ts';
import { openingInterval, projectToWall } from '../architecture/core/openingPlacement.ts';
import { projectOpenings } from '../architecture/core/openings.ts';
import { convexIntersection, overlapArea, polygonArea } from '../architecture/core/polygonClip.ts';
import { supportsSashSwing, windowSpec } from '../architecture/core/windowSpec.ts';
import {
  excludedFurniture,
  furnitureVerticalRange,
  polygonForFurniture,
} from '../furniture/core/collisionEngine.ts';
import { showsCounterFixtures, sinkTapPath } from '../models/counterFixtures.ts';
import {
  furnitureHeight,
  furniturePropertyFields,
  hasApplianceClearance,
  hasOpeningClearance,
  maxFrontClearance,
} from '../models/furnitureSpec.ts';
import type { Furniture, Pair, Point, Project } from '../types/project.ts';
import type { ActiveWall } from './geometry.ts';
import {
  activeWallPolygons,
  edgeDistance,
  localFrame,
  localRect,
  projectRooms,
  roomAt,
  swingSector,
} from './geometry.ts';

export type ClearanceMode = 'swing' | 'appliance' | 'drawer';
export type OpeningBlocker = {
  kind: 'furniture' | 'wall';
  id: string;
  name?: string;
  part?: string;
  distanceMm: number;
  polygon: Pair[];
};
export type OpeningClearance = {
  object: { id: string; name: string; type: string };
  mode: ClearanceMode;
  status: 'unknown' | 'blocked' | 'clear';
  missing?: string;
  frontMm?: number | null;
  sashWidthMm?: number;
  openingDegrees?: number;
  side?: 'front' | 'back';
  zone: Pair[];
  blockers: OpeningBlocker[];
};
export type CheckedClearance = OpeningClearance & {
  levelId: string;
  source: 'provided' | 'saved' | null;
  advisory: string;
};

type OpeningDetails = {
  frontMm?: number;
  sashWidthMm?: number;
  openingDegrees?: number;
  side?: 'front' | 'back';
};
type Envelope = {
  zone: Pair[];
  distance: (polygon: Pair[]) => number;
  low: number;
  high: number;
  details: OpeningDetails;
};
type EnvelopeResult = { missing: string } | (Envelope & { missing?: undefined });
type Obstacle = { part?: string; polygon: Pair[]; low: number; high: number };

const pairs = (polygon: Point[]): Pair[] => polygon.map(({ x, y }) => [x, y]);
const points = (polygon: Pair[]): Point[] => polygon.map(([x, y]) => ({ x, y }));
const depthKnown = (value: number | undefined): value is number =>
  Number.isInteger(value) && value! > 0 && value! <= maxFrontClearance;

function windowEnvelope(project: Project, item: Furniture, walls: ActiveWall[]): EnvelopeResult {
  const { sashHinge, sashWidth } = item;
  if (sashHinge !== 'left' && sashHinge !== 'right') return { missing: 'hinge' };
  if (!depthKnown(sashWidth) || sashWidth > item.w) return { missing: 'width' };
  const at = localFrame(item);
  const localNormal = at(0, 1);
  const nx = localNormal.x - item.cx;
  const ny = localNormal.y - item.cy;
  const normalDistance = ({ x, y }: Point): number => (x - item.cx) * nx + (y - item.cy) * ny;
  const attached = walls.find((wall) => wall.id === item.wallId);
  const bearing = (attached ? [attached] : walls).find((wall) => {
    const line = { p: wall.start, q: wall.end, thickness: wall.thickness };
    const hit = projectToWall(item.cx, item.cy, line);
    return hit && hit.distance <= wall.thickness / 2 + 20 && openingInterval(item, line, 0);
  });
  const face = (sign: number): number =>
    sign * Math.max(item.d / 2, ...(bearing?.polygon || []).map((p) => sign * normalDistance(p)));
  const rooms = projectRooms(project);
  const plus = !!roomAt(rooms, at(0, face(1) + 150));
  const minus = !!roomAt(rooms, at(0, face(-1) - 150));
  const side =
    item.sashSide === 'front' ? 1 : item.sashSide === 'back' ? -1 : Number(plus) - Number(minus);
  if (!side) return { missing: 'side' };
  const across = sashHinge === 'left' ? 1 : -1;
  const x = (-across * item.w) / 2;
  const y = face(side);
  const hinge = at(x, y);
  const tangent = at(x + across, y);
  const inward = at(x, y + side);
  const direction = (point: Point): Point => ({ x: point.x - hinge.x, y: point.y - hinge.y });
  const spec = windowSpec(item);
  return {
    zone: pairs(swingSector(hinge, direction(tangent), direction(inward), sashWidth, 24)),
    distance: (polygon) => edgeDistance([hinge], points(polygon)),
    low: spec.sill,
    high: spec.head,
    details: { sashWidthMm: sashWidth, openingDegrees: 90, side: side > 0 ? 'front' : 'back' },
  };
}

function frontEnvelope(item: Furniture, front: number): Envelope {
  const depth = item.d / 2;
  const at = localFrame(item);
  const face = at(0, depth);
  const ahead = at(0, depth + 1);
  const [low, high] = furnitureVerticalRange(item);
  return {
    zone: pairs(localRect(item, -item.w / 2, depth, item.w / 2, depth + front)),
    distance: (polygon) =>
      Math.min(
        ...polygon.map(
          ([x, y]) => (x - face.x) * (ahead.x - face.x) + (y - face.y) * (ahead.y - face.y),
        ),
      ),
    low,
    high,
    details: { frontMm: front },
  };
}

function obstacleParts(item: Furniture, project: Project, mode: ClearanceMode): Obstacle[] {
  const elevation = furniturePropertyFields(item).find((field) => field.key === 'elev')?.value as
    | number
    | undefined;
  const [bottom, top] = furnitureVerticalRange({ ...item, elev: item.elev ?? elevation });
  const base: Obstacle = { polygon: pairs(polygonForFurniture(item)), low: bottom, high: top };
  if (mode !== 'swing') return [base];
  if (item.type !== 'ksink' && item.type !== 'counter') return [base];
  const counterTop = item.type === 'counter' ? furnitureHeight(item) - 40 : undefined;
  const parts: Obstacle[] = [
    item.type === 'ksink' ? { ...base, low: bottom + 820, high: bottom + 875 } : base,
  ];
  if (counterTop !== undefined && item.uppers !== false) {
    const upper = Math.max(1480, counterTop + 660);
    parts.push({
      polygon: pairs(localRect(item, -item.w / 2, -item.d / 2, item.w / 2, -item.d / 2 + 330)),
      low: bottom + upper,
      high: bottom + upper + 700,
    });
  }
  if (counterTop !== undefined && (item.w < 1600 || !showsCounterFixtures(item, project.furniture)))
    return parts;
  const tap = sinkTapPath(item.w, item.d, counterTop);
  const xs = tap.map(([x]) => x);
  const ys = tap.map(([, y]) => y);
  const zs = tap.map(([, , z]) => z);
  parts.push({
    part: 'tap',
    polygon: pairs(
      localRect(
        item,
        Math.min(...xs) - 28,
        Math.min(...zs) - 28,
        Math.max(...xs) + 45,
        Math.max(...zs) + 12,
      ),
    ),
    low: bottom + (counterTop === undefined ? 870 : Math.min(...ys) - 10),
    high: bottom + Math.max(...ys) + 12,
  });
  return parts;
}

export function openingClearance(
  project: Project,
  item: Furniture,
  front: number | undefined = item.frontClearance,
): OpeningClearance {
  const object = { id: item.id, name: item.name || item.type, type: item.type };
  const mode: ClearanceMode = supportsSashSwing(item)
    ? 'swing'
    : hasApplianceClearance(item)
      ? 'appliance'
      : 'drawer';
  if (mode !== 'swing' && !depthKnown(front))
    return {
      object,
      mode,
      status: 'unknown',
      missing: 'front',
      frontMm: null,
      zone: [],
      blockers: [],
    };
  const walls = activeWallPolygons(project);
  const envelope: EnvelopeResult =
    mode === 'swing' ? windowEnvelope(project, item, walls) : frontEnvelope(item, front!);
  if (envelope.missing)
    return { object, mode, status: 'unknown', missing: envelope.missing, zone: [], blockers: [] };
  const { zone, low, high, distance, details } = envelope as Envelope;
  const blockers: OpeningBlocker[] = [];
  function add(
    kind: 'furniture' | 'wall',
    id: string,
    polygon: Pair[],
    name?: string,
    part?: string,
  ): void {
    blockers.push({
      kind,
      id,
      ...(name ? { name } : {}),
      ...(part ? { part } : {}),
      distanceMm: Math.max(0, Math.round(distance(polygon))),
      polygon,
    });
  }
  for (const other of project.furniture || []) {
    if (other.id === item.id || other.type === 'roomzone' || excludedFurniture(other)) continue;
    if (
      polygonArea(convexIntersection(pairs(polygonForFurniture(other)), zone)) < 1 &&
      other.type !== 'ksink' &&
      other.type !== 'counter'
    )
      continue;
    for (const part of obstacleParts(other, project, mode)) {
      if (part.low >= high || part.high <= low) continue;
      const polygon = convexIntersection(part.polygon, zone);
      if (polygonArea(polygon) >= 1)
        add('furniture', other.id, polygon, other.name || other.type, part.part);
    }
  }
  const openings = projectOpenings(project).map((opening) => ({
    ...opening,
    polygon: pairs(opening.polygon),
  }));
  for (const wall of walls) {
    const wallTop = Math.min(high, wall.height ?? Infinity);
    if (wallTop <= low) continue;
    const polygon = convexIntersection(pairs(wall.polygon), zone);
    const area = polygonArea(polygon);
    if (
      area < 1 ||
      openings.some(
        (opening) =>
          opening.sill <= low &&
          opening.sill + opening.height >= wallTop &&
          overlapArea(polygon, opening.polygon) >= area - 0.01,
      )
    )
      continue;
    add('wall', wall.id, polygon);
  }
  blockers.sort((a, b) => a.distanceMm - b.distanceMm || String(a.id).localeCompare(String(b.id)));
  return {
    object,
    mode,
    status: blockers.length ? 'blocked' : 'clear',
    ...details,
    zone,
    blockers,
  };
}

const advisory: Record<ClearanceMode, string> = {
  appliance:
    'Checks the rectangular area directly in front of this appliance. Verify the actual door geometry and side clearance separately.',
  drawer:
    'Checks the rectangular drawer extension across the cabinet width and height in the plan.',
  swing:
    'Checks a side-hung sash opening 90 degrees at the drawn sill and head heights. Verify the installed hinge, frame and tilt motion separately.',
};

export function checkOpeningClearance(
  project: Project,
  objectId: string,
  frontClearance: number | undefined,
  level?: string,
): CheckedClearance {
  for (const floor of levelProjects(project)) {
    if (level && floor.id !== level) continue;
    const item = floor.project.furniture.find((object) => object.id === objectId);
    if (!item) continue;
    if (!hasOpeningClearance(item))
      throw new Error(
        'Opening clearance is available for dishwashers, fridges, drawer cabinets and supported windows.',
      );
    if (frontClearance !== undefined && supportsSashSwing(item))
      throw new Error(
        'Use the window’s saved sash width, hinge and opening side for a swing check.',
      );
    const result = openingClearance(floor.project, item, frontClearance);
    return {
      ...result,
      levelId: floor.id,
      source:
        frontClearance !== undefined ? 'provided' : result.status === 'unknown' ? null : 'saved',
      advisory: advisory[result.mode],
    };
  }
  throw new Error('The object was not found on the requested plan or level.');
}

export function checkApplianceClearance(
  project: Project,
  applianceId: string,
  frontClearance: number | undefined,
  level?: string,
): Omit<CheckedClearance, 'object' | 'mode'> & { appliance: OpeningClearance['object'] } {
  const { object, mode, ...result } = checkOpeningClearance(
    project,
    applianceId,
    frontClearance,
    level,
  );
  if (mode !== 'appliance') throw new Error('Use objectId to check drawers or window swings.');
  return { appliance: object, ...result };
}
