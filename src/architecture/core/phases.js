import { z } from 'zod';
import { projectWalls } from '../../editor/projectGeometry.js';
import { polygonForWall } from '../../furniture/core/collisionEngine.js';
import { projectOpenings } from './openings.js';
import { projectCeilingHeight } from './projectHeights.js';
import { isStair, stairFootprint } from '../../furniture/models/stairSpec.js';

const coordinate = z.number().finite().min(-1000000).max(1000000);
const point = z.object({ x: coordinate, y: coordinate }).strict();
export const baselineSchema = z
  .object({
    version: z.literal(1),
    label: z.string().max(120),
    capturedAt: z.string().max(40),
    ceilingHeight: z.number().finite().min(1000).max(10000),
    walls: z
      .array(
        z
          .object({
            start: point,
            end: point,
            thickness: z.number().finite().min(1).max(2000),
            height: z.number().finite().min(100).max(10000),
            type: z.string().max(40),
          })
          .strict(),
      )
      .max(10000),
    openings: z
      .array(
        z
          .object({
            kind: z.enum(['door', 'window']),
            x: coordinate,
            y: coordinate,
            width: z.number().finite().min(1).max(100000),
            height: z.number().finite().min(1).max(10000),
            sill: z.number().finite().min(0).max(10000).optional(),
            polygon: z.array(point).min(3).max(12),
          })
          .strict(),
      )
      .max(10000),
    stairs: z
      .array(
        z
          .object({
            id: z.string().min(1).max(120),
            polygon: z.array(point).min(3).max(12),
          })
          .strict(),
      )
      .max(1000)
      .optional(),
  })
  .strict();
const round = (value) => Math.round(value);
const roundPoint = ({ x, y }) => ({ x: round(x), y: round(y) });
function activeWalls(project) {
  const demolished = new Set(project.demolished || []);
  return projectWalls(project)
    .filter((wall, index) => !demolished.has(wall.id) && !demolished.has(`w${index}`))
    .map((wall) => ({
      start: roundPoint(wall.start),
      end: roundPoint(wall.end),
      thickness: round(Number(wall.thickness) || 100),
      height: round(Number(wall.height) || projectCeilingHeight(project.architecture)),
      type: String(wall.type || (wall.legacyKind === 'e' ? 'exterior' : 'partition')).slice(0, 40),
    }));
}
function openingsOf(project) {
  return projectOpenings(project).map((opening) => {
    const polygon = opening.polygon.map(roundPoint);
    return {
      kind: opening.kind,
      x: round(polygon.reduce((sum, p) => sum + p.x, 0) / polygon.length),
      y: round(polygon.reduce((sum, p) => sum + p.y, 0) / polygon.length),
      width: round(opening.width),
      height: round(opening.height),
      sill: round(opening.sill || 0),
      polygon,
    };
  });
}
function stairsOf(project) {
  return (project.furniture || [])
    .filter(isStair)
    .map((item) => ({ id: String(item.id), polygon: stairFootprint(item) }));
}
export function captureBaseline(project, { label = 'Existing condition', now = new Date() } = {}) {
  return baselineSchema.parse({
    version: 1,
    label: String(label).slice(0, 120),
    capturedAt: now.toISOString(),
    ceilingHeight: projectCeilingHeight(project.architecture, project.demolished),
    walls: activeWalls(project),
    openings: openingsOf(project),
    stairs: stairsOf(project),
  });
}
const near = (a, b, tolerance) => Math.hypot(a.x - b.x, a.y - b.y) <= tolerance;
const sameWall = (a, b) =>
  a.type === b.type &&
  Math.abs(a.thickness - b.thickness) <= 25 &&
  Math.abs(a.height - b.height) <= 25 &&
  ((near(a.start, b.start, 25) && near(a.end, b.end, 25)) ||
    (near(a.start, b.end, 25) && near(a.end, b.start, 25)));
const sameOpening = (a, b) =>
  a.kind === b.kind &&
  near(a, b, 60) &&
  Math.abs(a.width - b.width) <= 60 &&
  Math.abs(a.height - b.height) <= 60 &&
  Math.abs((a.sill ?? 0) - (b.sill ?? 0)) <= 60;
const span = (wall) => Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
function pairUp(before, after, match) {
  const used = new Set(),
    kept = [];
  for (const item of before) {
    const index = after.findIndex((other, position) => !used.has(position) && match(item, other));
    if (index >= 0) {
      used.add(index);
      kept.push(item);
    }
  }
  return {
    removed: before.filter((item) => !kept.includes(item)),
    added: after.filter((_, position) => !used.has(position)),
  };
}
const fixed = (value) => Math.round(value * 1000) / 1000;
export function phaseChanges(project) {
  if (!project.baseline) return null;
  const baseline = baselineSchema.parse(project.baseline);
  const current = activeWalls(project),
    openings = openingsOf(project);
  const walls = pairUp(baseline.walls, current, sameWall),
    doors = pairUp(baseline.openings, openings, sameOpening);
  const currentStairs = stairsOf(project),
    newStairs = baseline.stairs
      ? currentStairs.filter((item) => !baseline.stairs.some((old) => old.id === item.id))
      : [],
    removedStairs = baseline.stairs
      ? baseline.stairs.filter((old) => !currentStairs.some((item) => item.id === old.id))
      : [];
  const removedWalls = walls.removed,
    newWalls = walls.added,
    removedOpenings = doors.removed,
    newOpenings = doors.added;
  const sum = (walls, value) => fixed(walls.reduce((total, wall) => total + value(wall), 0));
  return {
    baseline: { label: baseline.label, capturedAt: baseline.capturedAt },
    keptWalls: baseline.walls.filter((wall) => !removedWalls.includes(wall)),
    keptOpenings: baseline.openings.filter((opening) => !removedOpenings.includes(opening)),
    removedWalls,
    newWalls,
    removedOpenings,
    newOpenings,
    newStairs,
    removedStairs,
    totals: {
      newStairs: newStairs.length,
      removedStairs: removedStairs.length,
      removedWalls: removedWalls.length,
      newWalls: newWalls.length,
      removedOpenings: removedOpenings.length,
      newOpenings: newOpenings.length,
      removedLengthM: sum(removedWalls, (wall) => span(wall) / 1000),
      removedAreaM2: sum(removedWalls, (wall) => (span(wall) * wall.height) / 1e6),
      removedVolumeM3: sum(
        removedWalls,
        (wall) => (span(wall) * wall.height * wall.thickness) / 1e9,
      ),
      newLengthM: sum(newWalls, (wall) => span(wall) / 1000),
      newAreaM2: sum(newWalls, (wall) => (span(wall) * wall.height) / 1e6),
      drywallSheets: newWalls.reduce(
        (total, wall) => total + Math.ceil(((span(wall) * wall.height) / 1e6 / 2.88) * 2),
        0,
      ),
      studs: newWalls.reduce((total, wall) => total + Math.ceil(span(wall) / 600) + 1, 0),
    },
  };
}
const points = (polygon) => polygon.map((p) => `${round(p.x)},${round(p.y)}`).join(' ');
const wallPolygon = (wall) => polygonForWall(wall);
export function phaseMarkup(changes, mode, style = {}) {
  if (!changes) return '';
  const stroke = style.stroke ?? 1.5,
    ink = style.ink ?? '#111',
    remove = style.remove ?? ink,
    removeFill = style.removeFill ?? '#fff',
    build = style.build ?? ink,
    fill = style.fill ?? 'none',
    dash = style.dash ?? '6 4';
  const line = `vector-effect="non-scaling-stroke" stroke-width="${stroke}"`;
  const removals = [
    ...changes.removedWalls.map((wall) => wallPolygon(wall)),
    ...changes.removedOpenings.map((opening) => opening.polygon),
    ...changes.removedStairs.map((stair) => stair.polygon),
  ].map(
    (polygon) =>
      `<polygon class="phase-remove" points="${points(polygon)}" fill="${removeFill}" stroke="${remove}" stroke-dasharray="${dash}" ${line}/>`,
  );
  if (mode === 'removals') return removals.join('');
  if (mode === 'demolition')
    return [
      ...changes.keptWalls.map(
        (wall) => `<polygon points="${points(wallPolygon(wall))}" fill="${ink}" stroke="none"/>`,
      ),
      ...changes.keptOpenings.map(
        (opening) =>
          `<polygon points="${points(opening.polygon)}" fill="#fff" stroke="${ink}" ${line}/>`,
      ),
      ...removals,
    ].join('');
  if (mode === 'construction')
    return [
      ...changes.newWalls.map(
        (wall) =>
          `<polygon class="phase-new" points="${points(wallPolygon(wall))}" fill="${fill}" stroke="${build}" ${line}/>`,
      ),
      ...changes.newOpenings.map(
        (opening) =>
          `<polygon class="phase-new" points="${points(opening.polygon)}" fill="none" stroke="${build}" stroke-width="${stroke * 2}" vector-effect="non-scaling-stroke"/>`,
      ),
      ...changes.newStairs.map(
        (stair) =>
          `<polygon class="phase-new" points="${points(stair.polygon)}" fill="${style.stairFill ?? 'none'}" stroke="${build}" stroke-width="${stroke * 2}" vector-effect="non-scaling-stroke"/>`,
      ),
    ].join('');
  return '';
}
