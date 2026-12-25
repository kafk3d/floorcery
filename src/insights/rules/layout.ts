import { furnitureSharesHeight } from '../../furniture/core/collisionEngine.ts';
import { areCompanions } from '../rulePack.ts';
import type { Furniture } from '../../types/project.ts';
import { finding, findNudge, hits, label, movable, moveFix, roomOf } from '../context.ts';
import type { Fix, Finding, InsightContext } from '../context.ts';

const area = (item: Pick<Furniture, 'w' | 'd'>): number => item.w * item.d;
function fixFor(context: InsightContext, items: Furniture[]): Fix | null {
  for (const item of items.filter(movable).sort((a, b) => area(a) - area(b))) {
    const fix = moveFix(item, findNudge(context, item));
    if (fix) return fix;
  }
  return null;
}
export function layoutRules(context: InsightContext): Finding[] {
  const results: Finding[] = [];
  const { solids } = context;
  for (let i = 0; i < solids.length; i++)
    for (let j = i + 1; j < solids.length; j++) {
      const a = solids[i].item,
        b = solids[j].item;
      if (!furnitureSharesHeight(a, b) || areCompanions(a, b)) continue;
      if (!hits(solids[i].shape, solids[j].shape)) continue;
      results.push(
        finding('layout.overlap', 'warning', [a.id, b.id].sort(), {
          title: 'ui.insights.overlap.title',
          detail: 'ui.insights.overlap.detail',
          params: { item: label(a), other: label(b) },
          summary: `${label(a)} overlaps ${label(b)}.`,
          furnitureIds: [a.id, b.id],
          roomId: roomOf(context, a)?.id ?? null,
          at: [(a.cx + b.cx) / 2, (a.cy + b.cy) / 2],
          fix: fixFor(context, [a, b]),
        }),
      );
    }
  for (const { item, shape } of solids) {
    const wall = context.walls.find((value) => hits(shape, value.shape));
    if (!wall || ['radiator', 'pipe', 'acwall', 'baycushion'].includes(item.type)) continue;
    results.push(
      finding('layout.wall', 'warning', [item.id], {
        title: 'ui.insights.wall.title',
        detail: 'ui.insights.wall.detail',
        params: { item: label(item) },
        summary: `${label(item)} overlaps a wall.`,
        furnitureIds: [item.id],
        roomId: roomOf(context, item)?.id ?? null,
        at: [item.cx, item.cy],
        fix: fixFor(context, [item]),
      }),
    );
  }
  return results;
}
