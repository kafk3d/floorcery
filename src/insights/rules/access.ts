import {
  finding,
  findNudge,
  footprint,
  floorLevel,
  hits,
  label,
  movable,
  moveFix,
  roomOf,
  shape,
} from '../context.ts';
import type { Finding, InsightContext, Shape } from '../context.ts';
import { hingedDoors, localRect } from '../geometry.ts';
import { hasOpeningClearance } from '../../models/furnitureSpec.ts';
import type { Furniture } from '../../types/project.ts';
import { openingClearance } from '../openingClearance.ts';

const bathroomFixtures = new Set([
  'toilet',
  'bidettoilet',
  'vanity',
  'bathtub',
  'shower',
  'showertray',
  'bathscreen',
]);
const clearanceRules = {
  appliance: 'access.applianceClearance',
  drawer: 'access.drawerClearance',
  swing: 'access.windowSwing',
} as const;

function blocksDoorway(context: InsightContext, door: Furniture, other: Shape): boolean {
  const { doorLanding, doorApproach, doorPassage, tolerance } = context.pack;
  const half = door.w / 2 - tolerance;
  const zones = [
    localRect(door, -half, -door.w - doorLanding, half, -door.d / 2),
    localRect(door, -half, door.d / 2, half, door.d / 2 + doorApproach),
  ].map(shape);
  if (!zones.some((zone) => hits(zone, other))) return false;
  const angle = ((Number(door.rot) || 0) * Math.PI) / 180;
  const xs = other.polygon.map(
    ({ x, y }) => (x - door.cx) * Math.cos(angle) + (y - door.cy) * Math.sin(angle),
  );
  const clear = Math.max(Math.min(...xs) + door.w / 2, door.w / 2 - Math.max(...xs));
  return clear < Math.min(doorPassage, door.w - 2 * tolerance);
}

export function accessRules(context: InsightContext): Finding[] {
  const results: Finding[] = [];
  for (const item of context.furniture) {
    if (!hasOpeningClearance(item) || (!item.frontClearance && !item.sashWidth)) continue;
    const clearance = openingClearance(context.project, item);
    const blocker = clearance.blockers[0];
    if (!blocker) continue;
    const swing = clearance.mode === 'swing';
    results.push(
      finding(clearanceRules[clearance.mode], 'warning', [item.id], {
        title: swing ? 'ui.clearance.swing.blocked' : 'ui.clearance.blocked',
        detail: swing ? 'ui.clearance.swing.blocker' : 'ui.clearance.blocker',
        params: {
          item: label(item),
          blocker: blocker.name || blocker.id,
          required: clearance.frontMm,
          available: blocker.distanceMm,
        },
        summary: swing
          ? `${label(item)} (${item.id}) has a ${clearance.sashWidthMm} mm sash whose 90° swing overlaps ${blocker.name || 'wall'}${blocker.part ? ` (${blocker.part})` : ''} at ${blocker.id}.`
          : `${blocker.name || 'Wall'} (${blocker.id}) is ${blocker.distanceMm} mm in front of ${label(item)} (${item.id}), which has ${clearance.frontMm} mm of required front clearance in the plan.`,
        furnitureIds: [
          ...new Set([
            item.id,
            ...clearance.blockers.filter(({ kind }) => kind === 'furniture').map(({ id }) => id),
          ]),
        ],
        roomId: roomOf(context, item)?.id ?? null,
        at: [item.cx, item.cy],
        fix: null,
      }),
    );
  }
  for (const door of context.doors)
    for (const { item, shape } of context.solids) {
      if (!floorLevel(item, context.pack.doorSwingClearHeight) || !hits(shape, door.shape))
        continue;
      results.push(
        finding('access.doorSwing', 'warning', [door.id, item.id], {
          title: 'ui.insights.door.title',
          detail: 'ui.insights.door.detail',
          params: { item: label(item), door: door.name },
          summary: `${label(item)} is inside the swing of ${door.name}.`,
          furnitureIds: [item.id],
          roomId: roomOf(context, item)?.id ?? null,
          at: [item.cx, item.cy],
          fix: movable(item) ? moveFix(item, findNudge(context, item)) : null,
        }),
      );
    }
  for (const door of context.furniture.filter((item) => hingedDoors.has(item.type)))
    for (const { item, shape: other } of context.solids) {
      if (
        item.id === door.id ||
        hingedDoors.has(item.type) ||
        bathroomFixtures.has(item.type) ||
        !floorLevel(item, context.pack.doorSwingClearHeight) ||
        !blocksDoorway(context, door, other)
      )
        continue;
      results.push(
        finding('access.doorApproach', 'advice', [door.id, item.id], {
          title: 'ui.insights.doorway.title',
          detail: 'ui.insights.doorway.detail',
          params: { item: label(item), door: label(door) },
          summary: `${label(item)} stands in the way through ${label(door)}. Keep a clear landing the width of the door on both sides.`,
          furnitureIds: [item.id],
          roomId: roomOf(context, item)?.id ?? null,
          at: [item.cx, item.cy],
          fix: movable(item)
            ? moveFix(
                item,
                findNudge(context, item, {
                  accept: (moved) => !blocksDoorway(context, door, footprint(moved, context.pack)),
                }),
              )
            : null,
        }),
      );
    }
  return results;
}
