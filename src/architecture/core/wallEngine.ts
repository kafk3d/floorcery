import { length, boundsOfSegment, segmentFootprint } from './geometry.ts';
import { synchronizeWallSegments, normalizeArchitecture } from '../adapters/legacyLayoutAdapter.ts';
import type { Wall } from '../../types/project.ts';

export {
  synchronizeWallSegments,
  normalizeArchitecture,
  length,
  boundsOfSegment,
  segmentFootprint,
};
export function validateWallSegments(
  segments: Pick<Wall, 'id' | 'start' | 'end' | 'thickness' | 'height'>[],
): string[] {
  const ids = new Set<string>(),
    errors: string[] = [];
  for (const s of segments) {
    if (!s.id || ids.has(s.id)) errors.push(`Duplicate or missing wall ID: ${s.id}`);
    ids.add(s.id);
    if (!Number.isFinite(s.thickness) || s.thickness <= 0)
      errors.push(`${s.id} Invalid wall thickness`);
    if (!Number.isFinite(s.height) || s.height <= 0) errors.push(`${s.id} Invalid wall height`);
    if (
      ![s.start.x, s.start.y, s.end.x, s.end.y].every(Number.isFinite) ||
      length(s.start, s.end) < 0.001
    )
      errors.push(`${s.id} Invalid coordinates`);
  }
  return errors;
}
