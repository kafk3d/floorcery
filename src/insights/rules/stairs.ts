import { conflicts, finding, footprint, label, movable, roomOf } from '../context.ts';
import type { Finding, Fix, InsightContext } from '../context.ts';
import { isStair, stairFix, stairSpec, steepRange } from '../../furniture/models/stairSpec.ts';

export function stairsRules(context: InsightContext): Finding[] {
  const results: Finding[] = [];
  for (const item of context.furniture.filter(isStair)) {
    const spec = stairSpec(item),
      steep = spec.riser > steepRange.maxRiser || spec.sum < steepRange.min,
      awkward = !steep && spec.sum > steepRange.max;
    if (!steep && !awkward) continue;
    const next = stairFix(item);
    let fix: Fix | null = null;
    if (next && movable(item)) {
      const moved = { ...item, ...next };
      if (!conflicts(context, moved, footprint(moved, context.pack)).length)
        fix = {
          label: 'ui.insights.fix.stairs.steps',
          params: { item: label(item), steps: next.steps },
          summary: `Set ${label(item)} to ${next.steps} steps.`,
          operations: [
            {
              type: 'updateFurniture',
              id: String(item.id),
              patch: { steps: next.steps, cx: next.cx, cy: next.cy },
            },
          ],
        };
    }
    const params = {
      item: label(item),
      riser: Math.round(spec.riser),
      going: spec.going,
      sum: Math.round(spec.sum),
    };
    results.push(
      finding('stairs.steep', 'advice', [item.id], {
        title: steep ? 'ui.insights.stairs.steep.title' : 'ui.insights.stairs.shallow.title',
        detail: steep ? 'ui.insights.stairs.steep.detail' : 'ui.insights.stairs.shallow.detail',
        params,
        summary: steep
          ? `Steep stairs: ${label(item)} has ${params.riser} mm risers and ${params.going} mm goings (2R+G = ${params.sum} mm).`
          : `Long-stride stairs: ${label(item)} has ${params.riser} mm risers and ${params.going} mm goings (2R+G = ${params.sum} mm).`,
        furnitureIds: [item.id],
        roomId: roomOf(context, item)?.id ?? null,
        at: [item.cx, item.cy],
        fix,
      }),
    );
  }
  return results;
}
