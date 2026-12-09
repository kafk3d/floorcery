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

export function accessRules(context) {
  const results = [];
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
