import { levelProjects } from '../architecture/core/levels.ts';
import { roomsOutOfStep } from '../architecture/core/roomDetection.ts';
import { createInsightContext } from '../insights/context.ts';
import { accessRules } from '../insights/rules/access.ts';
import { collectPlanIssues } from './planDiagnostics.ts';
import { projectWalls } from './projectGeometry.ts';

const MAX_WARNINGS = 10;
const MAX_BYTES = 1400;

const short = (value) => String(value ?? '').slice(0, 40);
const named = (item) => `${short(item?.name || item?.type || 'Object')} (${item?.id})`;

function roomProblems(project) {
  return levelProjects(project).flatMap((floor) =>
    roomsOutOfStep(floor.project).map((room) => ({
      key: `room:${room.id}`,
      text: `Room ${short(room.name)} (${room.id}) no longer matches its walls: rebuild it with syncRoomsWithWalls.`,
    })),
  );
}

function overlapProblems(project) {
  return levelProjects(project).flatMap((floor) => {
    const furniture = floor.project.furniture || [];
    const byId = new Map(furniture.map((item) => [item.id, item]));
    return collectPlanIssues(furniture, projectWalls(floor.project))
      .filter((issue) => issue.severity === 'collision')
      .map((issue) => ({
        key: issue.id,
        text:
          issue.kind === 'wall'
            ? `${named(byId.get(issue.furnitureId))} now overlaps wall ${issue.wallId}.`
            : `${named(byId.get(issue.furnitureId))} now overlaps ${named(byId.get(issue.otherId))}.`,
      }));
  });
}

function doorProblems(project, catalog) {
  const floors = levelProjects(project);
  return floors.flatMap((floor) =>
    accessRules(createInsightContext(floors.length > 1 ? floor.project : project, { catalog }))
      .filter(
        (finding) => finding.rule === 'access.doorSwing' || finding.rule === 'access.doorApproach',
      )
      .map((finding) => ({
        key: finding.id,
        text:
          finding.rule === 'access.doorSwing'
            ? `${short(finding.params.item)} (${finding.furnitureIds[0]}) is now inside the swing of ${short(finding.params.door)}.`
            : `${short(finding.params.item)} (${finding.furnitureIds[0]}) now blocks the way through ${short(finding.params.door)}.`,
      })),
  );
}

function bounded(texts) {
  const size = (items) => new TextEncoder().encode(JSON.stringify(items)).length;
  const limit = texts.length > MAX_WARNINGS ? MAX_WARNINGS - 1 : MAX_WARNINGS;
  for (let shown = Math.min(texts.length, limit); shown >= 0; shown--) {
    const items = texts.slice(0, shown);
    const more = texts.length - shown;
    if (more) items.push(`${more} more: check get_insights and diagnostics.`);
    if (size(items) <= MAX_BYTES) return items;
  }
  return [];
}

export function batchWarnings(before, after, { catalog = [] } = {}) {
  const checks = [
    (project) => roomProblems(project),
    (project) => overlapProblems(project),
    (project) => doorProblems(project, catalog),
  ];
  const texts = [];
  checks.forEach((check) => {
    const list = check(after);
    if (!list.length) return;
    const known = new Set(check(before).map(({ key }) => key));
    texts.push(...list.filter(({ key }) => !known.has(key)).map(({ text }) => text));
  });
  return bounded(texts);
}
