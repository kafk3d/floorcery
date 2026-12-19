import { levelProjects } from '../architecture/core/levels.js';
import { projectOpenings } from '../architecture/core/openings.js';
import { convexIntersection, overlapArea, polygonArea } from '../architecture/core/polygonClip.js';
import {
  excludedFurniture,
  furnitureVerticalRange,
  polygonForFurniture,
} from '../furniture/core/collisionEngine.js';
import {
  furniturePropertyFields,
  hasApplianceClearance,
  maxFrontClearance,
} from '../models/furnitureSpec.js';
import { activeWallPolygons, localFrame, localRect } from './geometry.js';

const pairs = (polygon) => polygon.map(({ x, y }) => [x, y]);
export const applianceClearanceAdvisory =
  'Checks the rectangular area directly in front of this appliance on the drawn plan. Check the actual door geometry, side clearance and manufacturer requirements separately.';

export function applianceClearance(project, item, front = item.frontClearance) {
  const appliance = { id: item.id, name: item.name || item.type, type: item.type };
  if (!Number.isInteger(front) || front < 1 || front > maxFrontClearance)
    return { appliance, status: 'unknown', frontMm: null, zone: [], blockers: [] };
  const [bottom, top] = furnitureVerticalRange(item);
  const depth = item.d / 2;
  const zone = pairs(localRect(item, -item.w / 2, depth, item.w / 2, depth + front));
  const local = localFrame(item);
  const face = local(0, depth);
  const ahead = local(0, depth + 1);
  const blockers = [];
  function add(kind, id, polygon, name) {
    const distance = Math.min(
      ...polygon.map(
        ([x, y]) => (x - face.x) * (ahead.x - face.x) + (y - face.y) * (ahead.y - face.y),
      ),
    );
    blockers.push({
      kind,
      id,
      ...(name ? { name } : {}),
      distanceMm: Math.max(0, Math.round(distance)),
      polygon,
    });
  }
  for (const other of project.furniture || []) {
    if (other.id === item.id || other.type === 'roomzone' || excludedFurniture(other)) continue;
    const polygon = convexIntersection(pairs(polygonForFurniture(other)), zone);
    if (polygonArea(polygon) < 1) continue;
    const modelElevation = furniturePropertyFields(other).find(
      (field) => field.key === 'elev',
    )?.value;
    const [low, high] = furnitureVerticalRange({ ...other, elev: other.elev ?? modelElevation });
    if (low >= top || high <= bottom) continue;
    add('furniture', other.id, polygon, other.name || other.type);
  }
  const openings = projectOpenings(project)
    .filter((opening) => opening.sill <= bottom && opening.sill + opening.height >= top)
    .map((opening) => pairs(opening.polygon));
  for (const wall of activeWallPolygons(project)) {
    const polygon = convexIntersection(pairs(wall.polygon), zone);
    const area = polygonArea(polygon);
    if (area < 1 || openings.some((opening) => overlapArea(polygon, opening) >= area - 0.01))
      continue;
    add('wall', wall.id, polygon);
  }
  blockers.sort((a, b) => a.distanceMm - b.distanceMm || String(a.id).localeCompare(String(b.id)));
  return {
    appliance,
    status: blockers.length ? 'blocked' : 'clear',
    frontMm: front,
    zone,
    blockers,
  };
}

export function checkApplianceClearance(project, applianceId, frontClearance, level) {
  for (const floor of levelProjects(project)) {
    if (level && floor.id !== level) continue;
    const item = floor.project.furniture.find((object) => object.id === applianceId);
    if (!item) continue;
    if (!hasApplianceClearance(item))
      throw new Error('Front clearance is currently available for dishwashers and fridges.');
    return {
      ...applianceClearance(floor.project, item, frontClearance),
      levelId: floor.id,
      source: frontClearance !== undefined ? 'provided' : item.frontClearance ? 'saved' : null,
      advisory: applianceClearanceAdvisory,
    };
  }
  throw new Error('The appliance was not found on the requested plan or level.');
}
