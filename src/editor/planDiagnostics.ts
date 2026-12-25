import {
  checkFurnitureCollision,
  furnitureSharesHeight,
  furnitureVerticalRange,
  excludedFurniture,
  polygonForFurniture,
  polygonForWall,
  polygonDistance,
  overlapSAT,
  isDoorOpening,
  sameRun,
  separatedByWall,
} from '../furniture/core/collisionEngine.ts';
import type { PlanWall } from '../furniture/core/collisionEngine.ts';
import { isStair } from '../furniture/models/stairSpec.ts';
import type { Furniture } from '../types/project.ts';
const finite = (n: unknown): boolean => Number.isFinite(Number(n));
export type PlanIssue = {
  id: string;
  kind: 'furniture' | 'wall' | 'walkway';
  severity: 'collision' | 'clearance' | 'advisory';
  furnitureId: string;
  otherId: string | null;
  wallId?: string | number;
  title: string;
  detail: string;
  x: number;
  y: number;
  distance: number;
  required: number;
};
export type IssueSummary = { collisions: number; clearances: number; walkways: number };
export function collectPlanIssues(
  furniture: Furniture[] = [],
  walls: PlanWall[] = [],
  { clearance = 600, walkway = 900 }: { clearance?: number; walkway?: number } = {},
): PlanIssue[] {
  const objects = furniture.filter(
    (f) =>
      f &&
      finite(f.cx) &&
      finite(f.cy) &&
      Number(f.w) > 0 &&
      Number(f.d) > 0 &&
      !excludedFurniture(f),
  );
  const openings = furniture.filter(isDoorOpening);
  const issues: PlanIssue[] = [],
    seen = new Set<string>();
  for (const f of objects) {
    const hits = checkFurnitureCollision(f, objects, walls, { clearance });
    for (const hit of hits) {
      const other = hit.type === 'furniture' ? objects.find((x) => x.id === hit.otherId) : null;
      const key =
        hit.type === 'furniture'
          ? `f:${[String(f.id), String(hit.otherId)].sort().join('|')}`
          : `w:${String(f.id)}:${hit.wallId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      issues.push({
        id: key,
        kind: hit.type,
        severity: hit.severity,
        furnitureId: f.id,
        otherId: other?.id ?? null,
        ...(hit.type === 'wall' ? { wallId: hit.wallId } : {}),
        title: hit.severity === 'collision' ? 'Object Overlap' : 'Insufficient Clearance',
        detail:
          hit.type === 'wall'
            ? 'Furniture overlaps a wall'
            : `${f.name || f.type} / ${other?.name || other?.type || 'Furniture'} · Clearance ${Math.round(hit.distance)} mm`,
        x: (Number(f.cx) + Number(other?.cx ?? f.cx)) / 2,
        y: (Number(f.cy) + Number(other?.cy ?? f.cy)) / 2,
        distance: hit.distance,
        required: hit.required,
      });
    }
  }

  for (let i = 0; i < objects.length; i++)
    for (let j = i + 1; j < objects.length; j++) {
      const a = objects[i],
        b = objects[j],
        key = `f:${[String(a.id), String(b.id)].sort().join('|')}`;
      if (
        seen.has(key) ||
        isStair(a) ||
        isStair(b) ||
        !furnitureSharesHeight(a, b) ||
        furnitureVerticalRange(a)[0] >= 1200 ||
        furnitureVerticalRange(b)[0] >= 1200
      )
        continue;
      const dx = Math.abs(a.cx - b.cx),
        dy = Math.abs(a.cy - b.cy);
      const horizontalFacing = dy < (a.d + b.d) / 2 && dx >= (a.w + b.w) / 2;
      const verticalFacing = dx < (a.w + b.w) / 2 && dy >= (a.d + b.d) / 2;
      if (!horizontalFacing && !verticalFacing) continue;
      const distance = polygonDistance(polygonForFurniture(a), polygonForFurniture(b));
      if (distance >= walkway || distance < clearance) continue;
      if (separatedByWall(polygonForFurniture(a), polygonForFurniture(b), walls, openings))
        continue;
      if (sameRun(a, b, furniture)) continue;
      issues.push({
        id: `path:${key}`,
        kind: 'walkway',
        severity: 'advisory',
        furnitureId: a.id,
        otherId: b.id,
        title: 'Possible Narrow Passage',
        detail: `${a.name || a.type} / ${b.name || b.type} · Approximate clearance ${Math.round(distance)} mm（Recommended ${walkway} mm）`,
        x: (a.cx + b.cx) / 2,
        y: (a.cy + b.cy) / 2,
        distance,
        required: walkway,
      });
    }
  return issues;
}
export function makeDimensionLabel(value: number, unit: 'mm' | 'm' = 'mm'): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '—';
  return unit === 'm'
    ? `${(n / 1000).toFixed(2)} m`
    : `${Math.round(n).toLocaleString('en-US')} mm`;
}
export function chooseIssueSummary(issues: PlanIssue[]): IssueSummary {
  return {
    collisions: issues.filter((i) => i.severity === 'collision').length,
    clearances: issues.filter((i) => i.severity === 'clearance').length,
    walkways: issues.filter((i) => i.severity === 'advisory').length,
  };
}
