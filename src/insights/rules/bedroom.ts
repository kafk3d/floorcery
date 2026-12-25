import { localRect } from '../geometry.ts';
import type { Furniture, Pair } from '../../types/project.ts';
import {
  finding,
  findNudge,
  floorLevel,
  hits,
  label,
  movable,
  moveFix,
  roomOf,
  shape,
} from '../context.ts';
import type { Finding, InsightContext } from '../context.ts';

function sideFree(context: InsightContext, bed: Furniture, side: number): boolean {
  const { bedSideAccess, bedHeadZone } = context.pack;
  const head = -bed.d / 2 + Math.min(bedHeadZone, bed.d * 0.3);
  const strip = shape(
    side < 0
      ? localRect(bed, -bed.w / 2 - bedSideAccess, head, -bed.w / 2, bed.d / 2)
      : localRect(bed, bed.w / 2, head, bed.w / 2 + bedSideAccess, bed.d / 2),
  );
  if (context.walls.some((wall) => hits(strip, wall.shape))) return false;
  return !context.solids.some(
    ({ item, shape: other }) => item.id !== bed.id && floorLevel(item, 1200) && hits(strip, other),
  );
}
function accessible(context: InsightContext, bed: Furniture, double: boolean): boolean {
  const left = sideFree(context, bed, -1),
    right = sideFree(context, bed, 1);
  return double ? left && right : left || right;
}
export function bedroomRules(context: InsightContext): Finding[] {
  const results: Finding[] = [];
  for (const bed of context.furniture.filter((item) => item.type === 'bed')) {
    const double = bed.w >= context.pack.doubleBedWidth;
    if (accessible(context, bed, double)) continue;
    const angle = ((Number(bed.rot) || 0) * Math.PI) / 180;
    const axis: Pair = [Math.cos(angle), Math.sin(angle)];
    const position = movable(bed)
      ? findNudge(context, bed, {
          axes: [axis, [-axis[0], -axis[1]]],
          accept: (moved) => accessible(context, moved, double),
        })
      : null;
    results.push(
      finding('bedroom.access', 'advice', [bed.id], {
        title: 'ui.insights.bed.title',
        detail: double ? 'ui.insights.bed.double' : 'ui.insights.bed.single',
        params: { item: label(bed), required: context.pack.bedSideAccess },
        summary: double
          ? `${label(bed)} needs about ${context.pack.bedSideAccess} mm free along both long sides.`
          : `${label(bed)} has less than ${context.pack.bedSideAccess} mm free along either long side.`,
        furnitureIds: [bed.id],
        roomId: roomOf(context, bed)?.id ?? null,
        at: [bed.cx, bed.cy],
        fix: moveFix(bed, position),
      }),
    );
  }
  return results;
}
