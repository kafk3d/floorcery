import { polygonDistance } from '../../furniture/core/collisionEngine.ts';
import type { Furniture, Point } from '../../types/project.ts';
import { furnitureInRoom } from '../roomUse.ts';
import { finding, label } from '../context.ts';
import type { Finding, InsightContext } from '../context.ts';

const sinks = new Set(['ksink']),
  cooktops = new Set(['stove', 'cooktop']),
  fridges = new Set(['fridge']);
const gap = (context: InsightContext, a: Furniture, b: Furniture): number => {
  const shapes = new Map<string, Point[]>(
    context.solids.map((solid): [string, Point[]] => [solid.item.id, solid.shape.polygon]),
  );
  return shapes.has(a.id) && shapes.has(b.id)
    ? polygonDistance(shapes.get(a.id)!, shapes.get(b.id)!)
    : Infinity;
};
export function kitchenRules(context: InsightContext): Finding[] {
  const results: Finding[] = [];
  for (const room of context.rooms.filter((value) => value.use === 'kitchen')) {
    const items = furnitureInRoom(room, context.furniture);
    const sink = items.find((item) => sinks.has(item.type)),
      cooktop = items.find((item) => cooktops.has(item.type)),
      fridge = items.find((item) => fridges.has(item.type));
    if (sink && cooktop && fridge) {
      const points = [sink, cooktop, fridge];
      const length = points.reduce((sum, item, index) => {
        const next = points[(index + 1) % points.length];
        return sum + Math.hypot(next.cx - item.cx, next.cy - item.cy);
      }, 0);
      if (length > context.pack.workTriangleMax)
        results.push(
          finding('kitchen.workTriangle', 'advice', [room.id], {
            title: 'ui.insights.triangle.title',
            detail: 'ui.insights.triangle.detail',
            params: {
              length: (length / 1000).toFixed(1),
              limit: (context.pack.workTriangleMax / 1000).toFixed(1),
            },
            summary: `The sink, cooktop and fridge form a ${(length / 1000).toFixed(1)} m work triangle in ${room.name}; under ${(context.pack.workTriangleMax / 1000).toFixed(1)} m saves steps.`,
            furnitureIds: points.map((item) => item.id),
            roomId: room.id,
            at: [(sink.cx + cooktop.cx + fridge.cx) / 3, (sink.cy + cooktop.cy + fridge.cy) / 3],
            fix: null,
          }),
        );
    }
    for (const stove of items.filter((item) => cooktops.has(item.type)))
      for (const cold of items.filter((item) => fridges.has(item.type))) {
        const distance = gap(context, stove, cold);
        if (distance >= context.pack.cooktopFridgeGap) continue;
        results.push(
          finding('kitchen.cooktopFridge', 'advice', [stove.id, cold.id], {
            title: 'ui.insights.cooktop.title',
            detail: 'ui.insights.cooktop.detail',
            params: { item: label(stove), other: label(cold), gap: Math.round(distance) },
            summary: `${label(stove)} is ${Math.round(distance)} mm from ${label(cold)}; leave a landing counter between a cooktop and a fridge.`,
            furnitureIds: [stove.id, cold.id],
            roomId: room.id,
            at: [(stove.cx + cold.cx) / 2, (stove.cy + cold.cy) / 2],
            fix: null,
          }),
        );
      }
  }
  return results;
}
