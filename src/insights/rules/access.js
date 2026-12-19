import {
  finding,
  findNudge,
  floorLevel,
  hits,
  label,
  movable,
  moveFix,
  roomOf,
} from '../context.js';
import { hasOpeningClearance } from '../../models/furnitureSpec.js';
import { openingClearance } from '../openingClearance.js';

const clearanceRules = {
  appliance: 'access.applianceClearance',
  drawer: 'access.drawerClearance',
  swing: 'access.windowSwing',
};

export function accessRules(context) {
  const results = [];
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
  return results;
}
