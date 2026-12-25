import { furnitureHeight } from '../models/furnitureSpec.ts';
import type { Furniture, Pair, Point } from '../types/project.ts';
import type { RoomShape } from './renderCamera.ts';

export type ItemRole = 'door' | 'window' | 'furniture';
export type ItemMeta = {
  id: string;
  type: string;
  role: ItemRole;
  main: boolean;
  kind: string;
  weight: number;
  frontSign: number;
  cx: number;
  cy: number;
  w: number;
  d: number;
  front: Point;
  height: number;
  flat: boolean;
  tall: boolean;
};
export type OriginKind = 'front' | 'side' | 'corner' | 'doorway' | 'wall' | 'centre' | 'open';
export type PitchView = { yawDeg: number; pitchDeg: number };
export type ProposedView = {
  kind: OriginKind;
  position: Pair;
  yawDeg: number;
  pitchDeg: number;
  eyeMm: number;
  hfovDeg: number;
  depthMm: number;
};
export type ViewProposal = {
  polygon: Point[];
  candidates: ProposedView[];
  eyeMm: number;
  hfovDeg: number;
  items: Map<string, ItemMeta>;
  aspect?: number;
};
export type MeasuredObject = {
  id: string;
  share: number;
  bbox: [number, number, number, number];
  facing: number | null;
  partial?: boolean;
};
export type MeasuredView = { classes?: Record<string, number>; objects?: MeasuredObject[] };
export type Verdict = 'bad' | 'good' | 'usable';
export type MeasureResult = { score: number; verdict: Verdict; reasons: string[] };
export type RoomView = Omit<ProposedView, 'depthMm'> & MeasureResult & { target: Pair };
type Origin = { kind: OriginKind; p: Point; target: Point | null };
type ScoredObject = MeasuredObject & { item: ItemMeta };
type ScoredCandidate = ProposedView &
  MeasureResult & { index: number; measured: MeasuredView; target: Pair };

import {
  edgeDistance,
  footprint,
  heightOf,
  inside,
  isDoor,
  isOpening,
  isWindow,
  point,
  rayDepth,
  toRad,
} from './renderCamera.ts';

export const viewLimit = 24;
export const originLimit = 12;
export const pickLimit = 6;
const wallClearance = 350;
const obstacleMargin = 250;
const flatHeight = 150;
const lowFurnitureHeight = 900;
const lowPitchDeg = -10;
const tallHeight = 1700;
const depthCap = 12000;
export const goodScore = 3;

export const mainKinds: Record<string, string | undefined> = {
  bed: 'bed',
  sofa: 'sofa',
  table: 'table',
  roundtable: 'table',
  counter: 'counter',
  basecabinet: 'counter',
  bathtub: 'bath',
  shower: 'bath',
};
const mainWeight: Record<string, number> = { bed: 3, sofa: 3, table: 2.5, counter: 2, bath: 2.5 };
const frontSigns: Record<string, number> = {};

const toDeg = (rad: number): number => (rad * 180) / Math.PI;
const normalizeDeg = (deg: number): number => ((deg % 360) + 360) % 360;
const angleGap = (a: number, b: number): number => {
  const gap = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return Math.min(gap, 360 - gap);
};
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function fieldOfView(shortSideMm: number): number {
  return shortSideMm < 1900 ? 90 : shortSideMm < 2700 ? 80 : shortSideMm < 3600 ? 75 : 70;
}

export function eyeHeightFor(furniture: readonly Furniture[] = []): number {
  if (furniture.some((item) => !isOpening(item) && heightOf(item) >= tallHeight)) return 1450;
  if (furniture.some((item) => item?.type === 'bathtub')) return 1150;
  if (furniture.some((item) => item?.type === 'bed')) return 1250;
  return 1350;
}

export function frontOf(item: Pick<Furniture, 'type' | 'rot'>): Point {
  const a = toRad(Number(item.rot) || 0),
    sign = frontSigns[item.type] ?? 1;
  return { x: -Math.sin(a) * sign, y: Math.cos(a) * sign };
}

function describe(item: Furniture): ItemMeta {
  const type = String(item.type || '');
  const role = isDoor(item) ? 'door' : isWindow(item) ? 'window' : 'furniture';
  const kind = mainKinds[type];
  let height = 0;
  try {
    height = Number(item.h) || furnitureHeight(item) || 0;
  } catch {
    height = Number(item.h) || 0;
  }
  return {
    id: String(item.id),
    type,
    role,
    main: !!kind,
    kind: kind || type,
    weight: kind ? mainWeight[kind] : 0,
    frontSign: frontSigns[type] ?? 1,
    cx: item.cx,
    cy: item.cy,
    w: Number(item.w) || 0,
    d: Number(item.d) || 0,
    front: frontOf(item),
    height,
    flat: height < flatHeight || /^(rug|carpet|flooring)/.test(type),
    tall: height >= tallHeight,
  };
}

export function describeItems(furniture: readonly Furniture[] = []): Map<string, ItemMeta> {
  return new Map<string, ItemMeta>(
    furniture
      .filter((item) => item && item.id !== undefined)
      .map((item): [string, ItemMeta] => [String(item.id), describe(item)]),
  );
}

function frameDepth(
  origin: Point,
  yawDeg: number,
  polygon: readonly Point[],
  hfovDeg: number,
): number {
  let total = 0;
  const samples = [-0.4, -0.2, 0, 0.2, 0.4];
  for (const k of samples) {
    const depth = rayDepth(origin, toRad(yawDeg) + toRad(hfovDeg) * k, polygon);
    total += Math.min(Number.isFinite(depth) ? depth : depthCap, depthCap);
  }
  return total / samples.length;
}

function openYaws(origin: Point, polygon: readonly Point[]): number[] {
  const rays: { yaw: number; depth: number }[] = [];
  for (let deg = 0; deg < 360; deg += 10) {
    const depth = rayDepth(origin, toRad(deg), polygon);
    rays.push({ yaw: deg, depth: Math.min(Number.isFinite(depth) ? depth : depthCap, depthCap) });
  }
  rays.sort((a, b) => b.depth - a.depth);
  const picked: { yaw: number; depth: number }[] = [];
  for (const ray of rays)
    if (picked.every((other) => angleGap(other.yaw, ray.yaw) >= 60)) picked.push(ray);
  return picked.slice(0, 3).map((ray) => ray.yaw);
}

export function proposeViews(
  room: RoomShape | null | undefined,
  furniture: readonly Furniture[] = [],
  { aspect = 4 / 3 }: { aspect?: number } = {},
): ViewProposal {
  const polygon = (room?.poly || room?.polygon || []).map(point);
  if (polygon.length < 3)
    return {
      polygon,
      candidates: [],
      eyeMm: 1350,
      hfovDeg: 70,
      items: new Map<string, ItemMeta>(),
    };
  const xs = polygon.map((p) => p.x),
    ys = polygon.map((p) => p.y),
    short = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
    hfovDeg = fieldOfView(short);
  const valid = furniture.filter(
    (item) =>
      item && Number.isFinite(item.cx) && Number.isFinite(item.cy) && item.w > 0 && item.d > 0,
  );
  const roomItems = valid.filter(
    (item) => inside({ x: item.cx, y: item.cy }, polygon) && !isOpening(item),
  );
  const openings = valid.filter(
    (item) => isOpening(item) && edgeDistance({ x: item.cx, y: item.cy }, polygon) <= 450,
  );
  const items = describeItems(valid),
    eyeMm = eyeHeightFor(roomItems);
  const obstacles = roomItems
    .filter((item) => !items.get(String(item.id))?.flat && !isOpening(item))
    .map((item) => footprint(item, obstacleMargin));
  const clear = (p: Point, clearance: number = wallClearance): boolean =>
    inside(p, polygon) &&
    edgeDistance(p, polygon) >= clearance &&
    obstacles.every((shape) => !inside(p, shape));
  const mains = roomItems
    .map((item) => ({ item, meta: items.get(String(item.id))! }))
    .filter(({ meta }) => meta.main)
    .sort((a, b) => b.meta.weight * b.meta.w * b.meta.d - a.meta.weight * a.meta.w * a.meta.d)
    .slice(0, 4);
  const origins: Origin[] = [];
  const add = (kind: OriginKind, p: Point, target: Point | null = null): void => {
    if (origins.some((o) => dist(o.p, p) < 250)) return;
    origins.push({ kind, p: { x: Math.round(p.x), y: Math.round(p.y) }, target });
  };
  for (const { item, meta } of mains.slice(0, 3)) {
    const frontDeg = toDeg(Math.atan2(meta.front.y, meta.front.x)),
      half = Math.max(meta.w, meta.d) / 2,
      fit = half / Math.tan(toRad(hfovDeg) / 2),
      ring: { p: Point; deg: number }[] = [];
    for (const reach of [400, fit * 0.9, fit * 1.2])
      for (let deg = 0; deg < 360; deg += 30) {
        const a = toRad(deg),
          p = {
            x: item.cx + Math.cos(a) * (half + reach),
            y: item.cy + Math.sin(a) * (half + reach),
          };
        if (clear(p)) ring.push({ p, deg });
      }
    ring.sort((a, b) => angleGap(a.deg, frontDeg) - angleGap(b.deg, frontDeg));
    const picked: { p: Point; deg: number }[] = [];
    for (const point of ring)
      if (picked.every((other) => angleGap(other.deg, point.deg) >= 90)) picked.push(point);
    for (const point of picked.slice(0, 2))
      add(angleGap(point.deg, frontDeg) <= 90 ? 'front' : 'side', point.p, {
        x: item.cx,
        y: item.cy,
      });
  }
  polygon.forEach((v, i) => {
    const prev = polygon[(i - 1 + polygon.length) % polygon.length],
      next = polygon[(i + 1) % polygon.length],
      a = { x: prev.x - v.x, y: prev.y - v.y },
      b = { x: next.x - v.x, y: next.y - v.y },
      la = Math.hypot(a.x, a.y),
      lb = Math.hypot(b.x, b.y);
    if (la < 600 || lb < 600) return;
    const sum = { x: a.x / la + b.x / lb, y: a.y / la + b.y / lb },
      ls = Math.hypot(sum.x, sum.y);
    if (ls < 1e-6) return;
    const bis = { x: sum.x / ls, y: sum.y / ls };
    if (!inside({ x: v.x + bis.x * 20, y: v.y + bis.y * 20 }, polygon)) return;
    for (const reach of [600, 900, 1200]) {
      const p = { x: v.x + bis.x * reach, y: v.y + bis.y * reach };
      if (clear(p)) {
        add('corner', p);
        return;
      }
    }
  });
  for (const door of openings.filter(isDoor)) {
    const meta = items.get(String(door.id))!;
    for (const sign of [1, -1])
      for (const reach of [800, 1100]) {
        const p = {
          x: door.cx + meta.front.x * sign * reach,
          y: door.cy + meta.front.y * sign * reach,
        };
        if (clear(p)) {
          add('doorway', p);
          break;
        }
      }
  }
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length],
      length = dist(a, b);
    if (length < 1800) return;
    const nx = -(b.y - a.y) / length,
      ny = (b.x - a.x) / length,
      mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      inward = inside({ x: mid.x + nx * 50, y: mid.y + ny * 50 }, polygon) ? 1 : -1;
    for (const reach of [900, 700]) {
      const p = { x: mid.x + nx * inward * reach, y: mid.y + ny * inward * reach };
      if (clear(p)) {
        add('wall', p);
        return;
      }
    }
  });
  const centre = polygon.reduce(
    (acc, p) => ({ x: acc.x + p.x / polygon.length, y: acc.y + p.y / polygon.length }),
    { x: 0, y: 0 },
  );
  if (clear(centre)) add('centre', centre);
  if (!origins.length) {
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 400)
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += 400) {
        const p = { x, y };
        if (clear(p, 200) && origins.every((o) => dist(o.p, p) >= 800)) add('open', p);
      }
  }
  const lowHero = mains.length > 0 && mains[0].meta.height < lowFurnitureHeight;
  const kept = origins.slice(0, originLimit).map((origin) => {
    const aim = origin.target || (mains[0] && { x: mains[0].item.cx, y: mains[0].item.cy });
    const views: PitchView[] = [];
    if (aim) {
      const yawDeg = toDeg(Math.atan2(aim.y - origin.p.y, aim.x - origin.p.x));
      views.push({ yawDeg, pitchDeg: 0 });
      if (lowHero) views.push({ yawDeg, pitchDeg: lowPitchDeg });
    }
    for (const yaw of openYaws(origin.p, polygon))
      if (views.every((other) => angleGap(other.yawDeg, yaw) >= 20))
        views.push({ yawDeg: yaw, pitchDeg: 0 });
    return { ...origin, views: views.slice(0, 4) };
  });
  const candidates: ProposedView[] = [];
  for (let round = 0; round < 4 && candidates.length < viewLimit; round++)
    for (const origin of kept) {
      const option = origin.views[round];
      if (candidates.length >= viewLimit || !option) continue;
      const yawDeg = Math.round(normalizeDeg(option.yawDeg) * 10) / 10;
      candidates.push({
        kind: origin.kind,
        position: [origin.p.x, origin.p.y],
        yawDeg,
        pitchDeg: option.pitchDeg,
        eyeMm,
        hfovDeg,
        depthMm: Math.round(frameDepth(origin.p, yawDeg, polygon, hfovDeg)),
      });
    }
  return { polygon, candidates, eyeMm, hfovDeg, items, aspect };
}

export function scoreMeasurement(
  measured: MeasuredView,
  { items, depthMm = 0 }: { items: Map<string, ItemMeta>; depthMm?: number },
): MeasureResult {
  const classes: Record<string, number> = measured.classes || {},
    objects: ScoredObject[] = (measured.objects || [])
      .map((o) => ({ ...o, item: items.get(String(o.id))! }))
      .filter((o) => o.item && o.share >= 0.004),
    wall = classes.wall || 0,
    floor = classes.floor || 0,
    ceiling = classes.ceiling || 0,
    glass = classes.glass || 0,
    doorShare = sum(objects.filter((o) => o.item.role === 'door')),
    windowShare = glass + sum(objects.filter((o) => o.item.role === 'window')),
    furniture = objects.filter((o) => o.item.role === 'furniture'),
    mains = objects.filter((o) => o.item.main),
    reasons: string[] = [];
  let score = 0,
    bad: string | null = null,
    frontSeen = 0,
    cutMain = 0;
  const wholeMains = mains.filter(
    (o) => !(o.bbox[0] <= 0 || o.bbox[1] <= 0 || o.bbox[2] >= 1) && o.share >= 0.02,
  );
  for (const o of mains) {
    const w = o.item.weight / 3,
      sideCut = o.bbox[0] <= 0 || o.bbox[1] <= 0 || o.bbox[2] >= 1,
      bottomCut = !sideCut && o.bbox[3] >= 1;
    score += (2.4 * w * Math.min(o.share, 0.2)) / 0.2;
    if (!sideCut && !bottomCut) score += 0.4 * w;
    else if (sideCut && o.share >= 0.01) {
      score -= 1.2 * w;
      cutMain++;
    } else if (bottomCut && o.share >= 0.01) score -= 0.3 * w;
    if (o.facing !== null) {
      const seen = o.facing * o.item.frontSign;
      if (seen > 0.35 && !sideCut) {
        score += 1.0 * w;
        frontSeen++;
      } else if (seen < -0.35) {
        score -= 1.5 * w;
        reasons.push(`${o.item.type} seen from behind`);
      }
    }
  }
  if (cutMain) reasons.push('main furniture cut by the frame');
  if (!wholeMains.length) score -= 0.8;
  const kinds = new Set(wholeMains.map((o) => o.item.kind));
  score += 0.6 * Math.min(kinds.size, 3);
  const distinct = furniture.filter((o) => o.share >= 0.01 && !o.partial).length;
  score += 0.25 * Math.min(distinct, 5);
  const dominant = Math.max(
    0,
    ...objects
      .filter((o) => o.item.role !== 'door')
      .map((o) => o.share - (o.item.main ? 0.45 : 0.3)),
  );
  if (dominant > 0) {
    score -= 6 * dominant;
    reasons.push('one near object fills much of the frame');
  }
  const furnitureShare = sum(furniture);
  if (wall < 0.04) {
    score -= 1.5;
    reasons.push('no walls in frame');
  } else if (wall > 0.7) {
    score -= 3;
    if (wall > 0.85 || furnitureShare < 0.1) bad = 'blank wall fills the frame';
  } else if (wall >= 0.1) score += 0.6;
  if (floor >= 0.12) score += 0.5;
  if (floor < 0.03) score -= 0.8;
  if (ceiling > 0.3) score -= 1;
  if (doorShare > 0.1) {
    score -= 2.5;
    bad = bad || 'closed door fills the frame';
  } else if (doorShare > 0.03) score -= 0.8;
  if (windowShare >= 0.02) score += 0.5;
  if (windowShare >= 0.06) score += 0.3;
  score += (0.8 * Math.min(depthMm, 5000)) / 5000;
  if (depthMm < 1500) score -= 0.6;
  if (furnitureShare < 0.04) {
    score -= 1.2;
    reasons.push('almost empty frame');
  }
  if (!wholeMains.length && cutMain && sum(mains) < 0.1)
    bad = bad || 'main furniture cut by the frame';
  if (behindOnly(mains, frontSeen)) bad = bad || 'main furniture seen from behind';
  if (!objects.length && wall < 0.1) bad = bad || 'nothing but a blank wall';
  const verdict = bad
    ? 'bad'
    : score >= goodScore && (frontSeen > 0 || kinds.size + distinct >= 2)
      ? 'good'
      : 'usable';
  return {
    score: Math.round(score * 1000) / 1000,
    verdict,
    reasons: bad ? [bad, ...reasons] : reasons,
  };
}

const sum = (list: readonly { share: number }[]): number =>
  list.reduce((total, o) => total + o.share, 0);
const behindOnly = (mains: readonly ScoredObject[], frontSeen: number): boolean =>
  !frontSeen &&
  mains.some(
    (o) =>
      !o.partial && o.facing !== null && o.share >= 0.03 && o.facing * o.item.frontSign < -0.35,
  );

export function chooseRoomViews(
  proposal: ViewProposal,
  measured: MeasuredView[],
  { limit = pickLimit }: { limit?: number } = {},
): RoomView[] {
  const scored = proposal.candidates
    .map((candidate, index): ScoredCandidate => {
      const result = scoreMeasurement(measured[index] || {}, {
        items: proposal.items,
        depthMm: candidate.depthMm,
      });
      return {
        ...candidate,
        ...result,
        index,
        measured: measured[index] || {},
        target: targetOf(candidate),
      };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const good = scored.filter((view) => view.verdict === 'good');
  const usable = scored.filter((view) => view.verdict === 'usable');
  const pool = good.length ? good : usable.length ? usable : scored.slice(0, 1);
  const picked: ScoredCandidate[] = [];
  for (const view of pool) {
    if (picked.length >= limit) break;
    if (picked.every((other) => clearlyDifferent(other, view))) picked.push(view);
  }
  if (!picked.length && pool.length) picked.push(pool[0]);
  return picked.map(({ index, depthMm, measured: _measured, ...view }) => view);
}

function clearlyDifferent(a: ScoredCandidate, b: ScoredCandidate): boolean {
  const moved =
    dist({ x: a.position[0], y: a.position[1] }, { x: b.position[0], y: b.position[1] }) >= 1500 ||
    angleGap(a.yawDeg, b.yawDeg) >= 60;
  return moved && signatureGap(a.measured, b.measured) >= 0.2;
}

function signatureGap(a: MeasuredView = {}, b: MeasuredView = {}): number {
  const ca: Record<string, number> = a.classes || {},
    cb: Record<string, number> = b.classes || {};
  let gap = 0;
  for (const key of new Set([...Object.keys(ca), ...Object.keys(cb)]))
    if (key !== 'empty') gap += Math.abs((ca[key] || 0) - (cb[key] || 0));
  const oa = new Map<string, number>(
      (a.objects || []).map((o): [string, number] => [o.id, o.share]),
    ),
    ob = new Map<string, number>((b.objects || []).map((o): [string, number] => [o.id, o.share]));
  for (const id of new Set([...oa.keys(), ...ob.keys()]))
    gap += Math.abs((oa.get(id) || 0) - (ob.get(id) || 0));
  return gap;
}

function targetOf(candidate: ProposedView): Pair {
  const reach = Math.min(candidate.depthMm * 1.2, 6000) * 0.6;
  const rad = toRad(candidate.yawDeg);
  return [
    Math.round(candidate.position[0] + Math.cos(rad) * reach),
    Math.round(candidate.position[1] + Math.sin(rad) * reach),
  ];
}
