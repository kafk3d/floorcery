import { createInsightContext, finding } from './context.ts';
import type { Finding, InsightOptions, InsightRule, Severity } from './context.ts';
import type { RoomUseSource } from './roomUse.ts';
import type { RoomUse } from './roomUses.ts';
import { pointInPolygon } from './geometry.ts';
import { layoutRules } from './rules/layout.ts';
import { accessRules } from './rules/access.ts';
import { kitchenRules } from './rules/kitchen.ts';
import { bathroomRules, toiletClearanceRules } from './rules/bathroom.ts';
import { bedroomRules } from './rules/bedroom.ts';
import { estimateRules } from './rules/estimate.ts';
import { servicesRules } from './rules/services.ts';
import { stairsRules } from './rules/stairs.ts';
import { roomWallRules } from './rules/rooms.ts';
import { enclosedRoomRules } from './rules/enclosure.ts';
import { standardAudits, standardsRules } from './rules/standards.ts';
import { levelProjects, levelScoped, levelVoids } from '../architecture/core/levels.ts';
import type { LevelProjection } from '../architecture/core/levels.ts';
import type { Project } from '../types/project.ts';

export type Insight = Finding & { levelId?: string; dismissed?: boolean };
export type RoomSummary = {
  id: string;
  name: string;
  use: RoomUse | null;
  source: RoomUseSource | null;
  levelId?: string;
};
export type InsightsResult = {
  rulePack: { id: string; label: string };
  advisory: string;
  standards: ReturnType<typeof standardAudits>;
  rooms: RoomSummary[];
  insights: Insight[];
};
export type InsightSummary = {
  warning: number;
  advice: number;
  info: number;
  dismissed: number;
};

export const insightRules: InsightRule[] = [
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
  standardsRules,
  estimateRules,
];
const severityOrder: Record<Severity, number> = { warning: 0, advice: 1, info: 2 };
export const insightAdvisory =
  'Suggestions are general planning guidance. They do not certify building-code, accessibility or safety compliance.';
const onLevel = (insight: Finding, levelId: string): Insight => ({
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
function voidInsights(project: Project, floors: LevelProjection[]): Insight[] {
  return floors.flatMap((floor): Insight[] => {
    const voids = levelVoids(project, floor.id);
    if (!voids.length) return [];
    return floor.project.furniture
      .filter((item) => !overVoid.test(item.type || ''))
      .flatMap((item): Insight[] => {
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
export function collectInsights(project: Project, options: InsightOptions = {}): InsightsResult {
  const floors = levelProjects(project);
  const contexts = floors.map((floor) => ({
    floor,
    context: createInsightContext(floors.length > 1 ? floor.project : project, options),
  }));
  const context = contexts[0].context;
  const dismissed = new Set(options.dismissed || project.insights?.dismissed || []);
  const seen = new Set<string>();
  const found: Finding[] =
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
  const rooms = contexts.flatMap(({ floor, context }) =>
    context.rooms.map(({ id, name, use, source }) => ({
      id,
      name,
      use,
      source,
      ...(floors.length > 1 ? { levelId: floor.id } : {}),
    })),
  );
  return {
    rulePack: { id: context.pack.id, label: context.pack.label },
    advisory: insightAdvisory,
    standards: standardAudits(
      project.installation?.standards || [],
      insights,
      rooms.filter((room) => !room.use).length,
    ),
    rooms,
    insights,
  };
}
export function summarizeInsights(insights: Insight[]): InsightSummary {
  const active = insights.filter((insight) => !insight.dismissed);
  return {
    warning: active.filter((insight) => insight.severity === 'warning').length,
    advice: active.filter((insight) => insight.severity === 'advice').length,
    info: active.filter((insight) => insight.severity === 'info').length,
    dismissed: insights.length - active.length,
  };
}
