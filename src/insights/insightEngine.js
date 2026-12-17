import { createInsightContext } from './context.js';
import { layoutRules } from './rules/layout.js';
import { accessRules } from './rules/access.js';
import { kitchenRules } from './rules/kitchen.js';
import { bathroomRules } from './rules/bathroom.js';
import { bedroomRules } from './rules/bedroom.js';
import { estimateRules } from './rules/estimate.js';
import { servicesRules } from './rules/services.js';
import { stairsRules } from './rules/stairs.js';
import { levelProjects, levelScoped } from '../architecture/core/levels.js';

export const insightRules = [
  layoutRules,
  accessRules,
  kitchenRules,
  bathroomRules,
  bedroomRules,
  servicesRules,
  stairsRules,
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
