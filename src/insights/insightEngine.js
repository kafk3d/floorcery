import { createInsightContext, finding } from './context.js';
import { pointInPolygon } from './geometry.js';
import { layoutRules } from './rules/layout.js';
import { accessRules } from './rules/access.js';
import { kitchenRules } from './rules/kitchen.js';
import { bathroomRules, toiletClearanceRules } from './rules/bathroom.js';
import { bedroomRules } from './rules/bedroom.js';
import { estimateRules } from './rules/estimate.js';
import { servicesRules } from './rules/services.js';
import { stairsRules } from './rules/stairs.js';
import { roomWallRules } from './rules/rooms.js';
import { enclosedRoomRules } from './rules/enclosure.js';
import { levelProjects, levelScoped, levelVoids } from '../architecture/core/levels.js';

export const insightRules = [
  layoutRules,
  accessRules,
  kitchenRules,
  bathroomRules,
  toiletClearanceRules,
  bedroomRules,
  servicesRules,
  stairsRules,
  roomWallRules,
  enclosedRoomRules,
  estimateRules,
];
const severityOrder = { warning: 0, advice: 1, info: 2 };
export const insightAdvisory =
  'Suggestions are general planning guidance. They do not certify building-code, accessibility or safety compliance.';
const onLevel = (insight, levelId) => ({
  ...insight,
  levelId,
  ...(insight.fix
    ? {
        fix: {
          ...insight.fix,
          operations: insight.fix.operations.map((operation) =>
            levelScoped.has(operation.type) ? { ...operation, levelId } : operation,
          ),
        },
      }
    : {}),
});
const overVoid = /^(door|window|rug|roomzone|stair)/;
function voidInsights(project, floors) {
  return floors.flatMap((floor) => {
    const voids = levelVoids(project, floor.id);
    if (!voids.length) return [];
    return floor.project.furniture
      .filter((item) => !overVoid.test(item.type || ''))
      .flatMap((item) => {
        const opening = voids.find((value) =>
          pointInPolygon(
            { x: item.cx, y: item.cy },
            value.poly.map(([x, y]) => ({ x, y })),
          ),
        );
        if (!opening) return [];
        return [
          {
            ...finding('stairs.void', 'warning', [item.id, opening.stairId], {
              title: 'ui.insights.stairs.void.title',
              detail: 'ui.insights.stairs.void.detail',
              params: { name: item.name || item.type },
              summary: `${item.name || item.type} stands over the floor opening of staircase ${opening.stairId}.`,
              furnitureIds: [item.id],
              roomId: null,
              at: [Math.round(item.cx), Math.round(item.cy)],
              fix: null,
            }),
            levelId: floor.id,
          },
        ];
      });
  });
}
export function collectInsights(project, options = {}) {
  const floors = levelProjects(project);
  const contexts = floors.map((floor) => ({
    floor,
    context: createInsightContext(floors.length > 1 ? floor.project : project, options),
  }));
  const context = contexts[0].context;
  const dismissed = new Set(options.dismissed || project.insights?.dismissed || []);
  const seen = new Set();
  const found =
    floors.length > 1
      ? [
          ...contexts.flatMap(({ floor, context }) =>
            insightRules
              .filter((rule) => rule !== estimateRules)
              .flatMap((rule) => rule(context))
              .map((insight) => onLevel(insight, floor.id)),
          ),
          ...estimateRules({ ...context, project }),
          ...voidInsights(project, floors),
        ]
      : insightRules.flatMap((rule) => rule(context));
  const insights = found
    .filter((insight) => !seen.has(insight.id) && seen.add(insight.id))
    .map((insight) => ({ ...insight, dismissed: dismissed.has(insight.id) }))
    .sort(
      (a, b) =>
        severityOrder[a.severity] - severityOrder[b.severity] ||
        a.rule.localeCompare(b.rule) ||
        a.id.localeCompare(b.id),
    );
  return {
    rulePack: { id: context.pack.id, label: context.pack.label },
    advisory: insightAdvisory,
    rooms: contexts.flatMap(({ floor, context }) =>
      context.rooms.map(({ id, name, use, source }) => ({
        id,
        name,
        use,
        source,
        ...(floors.length > 1 ? { levelId: floor.id } : {}),
      })),
    ),
    insights,
  };
}
export function summarizeInsights(insights) {
  const active = insights.filter((insight) => !insight.dismissed);
  return {
    warning: active.filter((insight) => insight.severity === 'warning').length,
    advice: active.filter((insight) => insight.severity === 'advice').length,
    info: active.filter((insight) => insight.severity === 'info').length,
    dismissed: insights.length - active.length,
  };
}
