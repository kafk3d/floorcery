import { length } from '../core/geometry.ts';
import { readableId } from '../../models/readableIds.ts';
import type {
  Architecture,
  LegacyWall,
  LegacyWallKind,
  Wall,
  WallType,
} from '../../types/project.ts';

export type NormalizedArchitecture = Architecture & {
  walls: LegacyWall[];
  wallSegments: Wall[];
  wallSchemaVersion: number;
};

const kinds: Record<LegacyWallKind, WallType> = {
  b: 'structural',
  e: 'exterior',
  n: 'partition',
  low: 'low',
  railing: 'railing',
};
const legacyKinds: Record<WallType, LegacyWallKind> = {
  structural: 'b',
  exterior: 'e',
  partition: 'n',
  low: 'low',
  railing: 'railing',
};
const round = (v: number): number => Math.round(v * 1000) / 1000;
export function signatureOfWall(w: LegacyWall): string {
  return [round(w[0]), round(w[1]), round(w[2]), round(w[3]), w[4] || 'n'].join(':');
}
function wallId(): string {
  return `wall-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}
export function legacyWallToSegment(
  w: LegacyWall,
  previous?: Partial<Pick<Wall, 'id' | 'height' | 'materialId'>>,
  fresh: () => string = wallId,
): Wall {
  if (!Array.isArray(w) || w.length < 4 || !w.slice(0, 4).every(Number.isFinite))
    throw new TypeError('Invalid legacy wall coordinates');
  const [x0, y0, x1, y1, k = 'n'] = w;
  if (x1 <= x0 || y1 <= y0) throw new RangeError('Legacy walls must be nonzero rectangles');
  const horizontal = x1 - x0 >= y1 - y0;
  const segment: Wall = {
    id: previous?.id || fresh(),
    start: horizontal ? { x: x0, y: (y0 + y1) / 2 } : { x: (x0 + x1) / 2, y: y0 },
    end: horizontal ? { x: x1, y: (y0 + y1) / 2 } : { x: (x0 + x1) / 2, y: y1 },
    thickness: horizontal ? y1 - y0 : x1 - x0,
    height: previous?.height ?? 2800,
    type: kinds[k] || 'partition',
    loadBearing: k === 'b',
    materialId: previous?.materialId ?? null,
    legacyKind: k,
    legacyRect: [...w],
  };
  return segment;
}
export function segmentToLegacyWall(
  s: Pick<Wall, 'start' | 'end' | 'thickness' | 'type' | 'legacyKind'>,
): LegacyWall {
  if (!s || !Number.isFinite(s.thickness) || s.thickness <= 0 || length(s.start, s.end) <= 0)
    throw new RangeError('Invalid wall segment');
  const { start: a, end: b, thickness: t } = s;
  if (Math.abs(a.y - b.y) < 0.001)
    return [
      Math.min(a.x, b.x),
      a.y - t / 2,
      Math.max(a.x, b.x),
      a.y + t / 2,
      legacyKinds[s.type] || s.legacyKind || 'n',
    ];
  if (Math.abs(a.x - b.x) < 0.001)
    return [
      a.x - t / 2,
      Math.min(a.y, b.y),
      a.x + t / 2,
      Math.max(a.y, b.y),
      legacyKinds[s.type] || s.legacyKind || 'n',
    ];
  throw new Error('Angled walls require the segment renderer');
}
export function synchronizeWallSegments(
  walls: LegacyWall[],
  previous: Wall[] = [],
  taken: () => Iterable<string> = () => [],
): Wall[] {
  const buckets = new Map<string, Wall[]>();
  let used: Set<string> | undefined;
  const fresh = (): string => {
    used ??= new Set([...taken(), ...(previous || []).map((s) => s.id)]);
    const id = readableId('wall', used);
    used.add(id);
    return id;
  };
  for (const s of previous || []) {
    const key = s.legacyRect ? signatureOfWall(s.legacyRect) : null;
    if (key) {
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(s);
    }
  }
  return walls.map((w) => legacyWallToSegment(w, buckets.get(signatureOfWall(w))?.shift(), fresh));
}
export function normalizeArchitecture(a: Architecture | undefined): NormalizedArchitecture {
  const walls = Array.isArray(a?.walls)
    ? a.walls
    : (a?.wallSegments || []).map(segmentToLegacyWall);
  const wallSegments = synchronizeWallSegments(walls, a?.wallSegments);
  return { ...a, walls: structuredClone(walls), wallSegments, wallSchemaVersion: 1 };
}
