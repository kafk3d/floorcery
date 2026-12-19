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
import { hasApplianceClearance } from '../../models/furnitureSpec.js';
import { applianceClearance } from '../applianceClearance.js';

export function accessRules(context) {
  const results = [];
  for (const appliance of context.furniture) {
    if (!hasApplianceClearance(appliance) || !appliance.frontClearance) continue;
    const clearance = applianceClearance(context.project, appliance);
    const blocker = clearance.blockers[0];
    if (!blocker) continue;
    results.push(
      finding('access.applianceClearance', 'warning', [appliance.id], {
        title: 'ui.clearance.blocked',
        detail: 'ui.clearance.blocker',
        params: {
          item: label(appliance),
          blocker: blocker.name || blocker.id,
          required: clearance.frontMm,
          available: blocker.distanceMm,
        },
        summary: `${blocker.name || 'Wall'} (${blocker.id}) is ${blocker.distanceMm} mm in front of ${label(appliance)} (${appliance.id}), which has ${clearance.frontMm} mm of required front clearance in the plan.`,
        furnitureIds: [
          appliance.id,
          ...clearance.blockers.filter(({ kind }) => kind === 'furniture').map(({ id }) => id),
        ],
        roomId: roomOf(context, appliance)?.id ?? null,
        at: [appliance.cx, appliance.cy],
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
