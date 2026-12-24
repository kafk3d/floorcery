import { projectWalls } from '../../editor/projectGeometry.js';
import { activeWalls } from '../../furniture/models/serviceWalls.js';
import { readableId } from '../../models/readableIds.js';

export const MIN_ROOM_AREA = 500000;
export const DEFAULT_ROOM_MAT = 'tile800';
export const SAMPLE_STEP = 50;
export const SPLIT_MIN_AREA = 500000;
export const COVERAGE_MIN = 0.9;

const NODE_TOL = 1;
const MITER_LIMIT = 4;
const EPS = 1e-9;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (ax, ay, bx, by) => ax * by - ay * bx;
const pointOf = ([x, y]) => ({ x, y });

function shoelace(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      q = points[(i + 1) % points.length];
    sum += p.x * q.y - q.x * p.y;
  }
  return sum / 2;
}

function dedupe(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > 0.01) out.push(p);
  }
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= 0.01) out.pop();
  return out;
}

function inside(point, polygon) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      result = !result;
  }
  return result;
}

function edgeClearance(point, polygon) {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy));
  }
  return best;
}

function bounds(polygons) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons)
    for (const p of polygon) {
      box[0] = Math.min(box[0], p.x);
      box[1] = Math.min(box[1], p.y);
      box[2] = Math.max(box[2], p.x);
      box[3] = Math.max(box[3], p.y);
    }
  return box;
}

function regionContains(region, point) {
  return inside(point, region.outer) && !region.holes.some((hole) => inside(point, hole));
}

export function regionArea(region) {
  return (
    Math.abs(shoelace(region.outer)) -
    region.holes.reduce((sum, hole) => sum + Math.abs(shoelace(hole)), 0)
  );
}

function sampleGrid(a, b, visit) {
  const box = bounds([a.outer, b.outer]);
  const x0 = Math.min(box[0], box[2]),
    x1 = Math.max(box[0], box[2]);
  const y0 = box[1],
    y1 = box[3];
  for (let y = y0 + SAMPLE_STEP / 2; y < y1; y += SAMPLE_STEP)
    for (let x = x0 + SAMPLE_STEP / 2; x < x1; x += SAMPLE_STEP) {
      const p = { x, y };
      if (regionContains(a, p) && regionContains(b, p)) visit(p);
    }
}

export function sampledOverlap(a, b) {
  let count = 0;
  const bboxA = bounds([a.outer]),
    bboxB = bounds([b.outer]);
  if (bboxA[0] >= bboxB[2] || bboxB[0] >= bboxA[2] || bboxA[1] >= bboxB[3] || bboxB[1] >= bboxA[3])
    return 0;
  sampleGrid(a, b, () => count++);
  return count * SAMPLE_STEP * SAMPLE_STEP;
}

function interiorPoint(region) {
  const box = bounds([region.outer]);
  let best = null,
    bestClearance = -1;
  const steps = 40;
  for (let i = 1; i < steps; i++)
    for (let j = 1; j < steps; j++) {
      const p = {
        x: box[0] + ((box[2] - box[0]) * i) / steps,
        y: box[1] + ((box[3] - box[1]) * j) / steps,
      };
      if (!regionContains(region, p)) continue;
      const clearance = Math.min(
        edgeClearance(p, region.outer),
        ...region.holes.map((hole) => edgeClearance(p, hole)),
      );
      if (clearance > bestClearance) {
        bestClearance = clearance;
        best = p;
      }
    }
  const point = best || { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 };
  return [Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10];
}

const round = (value) => Math.round(value * 10) / 10;

function rectSegment(id, [x0, y0, x1, y1]) {
  const horizontal = x1 - x0 >= y1 - y0;
  const cy = (y0 + y1) / 2,
    cx = (x0 + x1) / 2;
  return {
    id,
    a: horizontal ? { x: x0, y: cy } : { x: cx, y: y0 },
    b: horizontal ? { x: x1, y: cy } : { x: cx, y: y1 },
    t: horizontal ? y1 - y0 : x1 - x0,
  };
}

function openingSegments(project) {
  const a = project.architecture || {};
  const rects = [
    ...(a.windows || []).filter((w) => Array.isArray(w)).map((w, i) => ['window' + i, w]),
    ...[...(a.doors || []), ...(a.slides || [])]
      .filter((d) => Array.isArray(d?.rect))
      .map((d, i) => ['door' + i, d.rect]),
  ];
  const fromRects = rects.map(([id, rect]) => rectSegment(id, rect));
  const fromItems = (project.furniture || [])
    .filter(
      (f) => /^(door|window)/.test(f.type || '') && Number.isFinite(f.cx) && Number.isFinite(f.cy),
    )
    .map((f) => {
      const angle = ((Number(f.rot) || 0) * Math.PI) / 180,
        ux = (Math.cos(angle) * (Number(f.w) || 0)) / 2,
        uy = (Math.sin(angle) * (Number(f.w) || 0)) / 2;
      return {
        id: 'item-' + String(f.id),
        a: { x: f.cx - ux, y: f.cy - uy },
        b: { x: f.cx + ux, y: f.cy + uy },
        t: Number(f.d) || 0,
      };
    });
  return [...fromRects, ...fromItems].filter((s) => s.t > 0 && dist(s.a, s.b) >= 10);
}

function centreSegments(project) {
  const walls = activeWalls(projectWalls(project), project.demolished || []).map((wall) => ({
    id: String(wall.id),
    a: { x: wall.start.x, y: wall.start.y },
    b: { x: wall.end.x, y: wall.end.y },
    t: Number(wall.thickness) || 0,
  }));
  const key = (s) => [s.a.x, s.a.y, s.b.x, s.b.y, s.t].map((v) => v.toFixed(3)).join(',');
  return [...walls, ...openingSegments(project)]
    .filter((segment) => segment.t > 0 && dist(segment.a, segment.b) >= 10)
    .sort((p, q) => (key(p) < key(q) ? -1 : key(p) > key(q) ? 1 : 0));
}

function projectOn(p, segment) {
  const dx = segment.b.x - segment.a.x,
    dy = segment.b.y - segment.a.y,
    l2 = dx * dx + dy * dy;
  const k = ((p.x - segment.a.x) * dx + (p.y - segment.a.y) * dy) / l2;
  const q = { x: segment.a.x + k * dx, y: segment.a.y + k * dy };
  return { k, q, d: dist(p, q) };
}

function buildGraph(segments) {
  const points = [];
  const parent = [];
  const own = segments.map(() => []);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const join = (i, j) => {
    const a = find(i),
      b = find(j);
    if (a !== b) a < b ? (parent[b] = a) : (parent[a] = b);
  };
  const add = (point) => {
    points.push(point);
    parent.push(points.length - 1);
    return points.length - 1;
  };

  segments.forEach((segment, w) => {
    own[w].push({ p: add({ ...segment.a, split: false }), k: 0 });
    own[w].push({ p: add({ ...segment.b, split: false }), k: 1 });
  });

  segments.forEach((segment, i) => {
    for (const end of [0, 1]) {
      const p = end ? segment.b : segment.a;
      const pi = own[i][end].p;
      let done = false;
      segments.forEach((other, j) => {
        if (j === i || done) return;
        const tol = Math.max(segment.t, other.t) / 2;
        const hit = [other.a, other.b].findIndex((q) => dist(p, q) <= tol);
        if (hit >= 0) {
          join(pi, own[j][hit].p);
          done = true;
          return;
        }
        const { k, q, d } = projectOn(p, other);
        if (k > 0 && k < 1 && d <= tol) {
          const si = add({ x: q.x, y: q.y, split: true });
          own[j].push({ p: si, k });
          join(pi, si);
          done = true;
        }
      });
    }
  });

  for (let i = 0; i < segments.length; i++)
    for (let j = i + 1; j < segments.length; j++) {
      const A = segments[i],
        B = segments[j];
      const rx = A.b.x - A.a.x,
        ry = A.b.y - A.a.y,
        sx = B.b.x - B.a.x,
        sy = B.b.y - B.a.y;
      const denom = cross(rx, ry, sx, sy);
      if (Math.abs(denom) < EPS) continue;
      const qx = B.a.x - A.a.x,
        qy = B.a.y - A.a.y;
      const u = cross(qx, qy, sx, sy) / denom;
      const v = cross(qx, qy, rx, ry) / denom;
      if (u < -EPS || u > 1 + EPS || v < -EPS || v > 1 + EPS) continue;
      const p = add({ x: A.a.x + u * rx, y: A.a.y + u * ry, split: true });
      own[i].push({ p, k: u });
      own[j].push({ p, k: v });
    }

  const groupOf = [];
  segments.forEach((_, w) => {
    const list = own[w].slice().sort((a, b) => a.k - b.k || a.p - b.p);
    own[w] = list;
    for (let n = 1; n < list.length; n++)
      if (dist(points[list[n - 1].p], points[list[n].p]) <= NODE_TOL)
        join(list[n - 1].p, list[n].p);
  });

  const nodeIndex = new Map();
  const nodes = [];
  const groups = new Map();
  points.forEach((point, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(index);
  });
  for (const root of [...groups.keys()].sort((a, b) => a - b)) {
    const members = groups.get(root);
    const preferred = members.filter((index) => points[index].split);
    const source = preferred.length ? preferred : members;
    const x = source.reduce((sum, index) => sum + points[index].x, 0) / source.length;
    const y = source.reduce((sum, index) => sum + points[index].y, 0) / source.length;
    nodeIndex.set(root, nodes.length);
    nodes.push({ x, y });
  }
  for (let index = 0; index < points.length; index++) groupOf[index] = nodeIndex.get(find(index));

  const edges = new Map();
  segments.forEach((segment, w) => {
    const list = own[w];
    for (let n = 1; n < list.length; n++) {
      const u = groupOf[list[n - 1].p],
        v = groupOf[list[n].p];
      if (u === v || dist(nodes[u], nodes[v]) < EPS) continue;
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      const edge = edges.get(key);
      if (!edge) edges.set(key, { u, v, t: segment.t });
      else edge.t = Math.max(edge.t, segment.t);
    }
  });
  return { nodes, edges: [...edges.keys()].sort().map((key) => edges.get(key)) };
}

function prune(nodes, edges) {
  const alive = edges.map(() => true);
  const degree = nodes.map(() => 0);
  const incident = nodes.map(() => []);
  edges.forEach((edge, i) => {
    degree[edge.u]++;
    degree[edge.v]++;
    incident[edge.u].push(i);
    incident[edge.v].push(i);
  });
  const queue = nodes.map((_, n) => n).filter((n) => degree[n] === 1);
  while (queue.length) {
    const n = queue.pop();
    if (degree[n] !== 1) continue;
    const i = incident[n].find((index) => alive[index]);
    if (i === undefined) continue;
    alive[i] = false;
    const edge = edges[i];
    const other = edge.u === n ? edge.v : edge.u;
    degree[n]--;
    degree[other]--;
    if (degree[other] === 1) queue.push(other);
  }
  return edges.filter((_, i) => alive[i]);
}

function traceFaces(nodes, edges) {
  const from = (h) => (h & 1 ? edges[h >> 1].v : edges[h >> 1].u);
  const to = (h) => (h & 1 ? edges[h >> 1].u : edges[h >> 1].v);
  const thickness = (h) => edges[h >> 1].t;
  const angle = (h) =>
    Math.atan2(nodes[to(h)].y - nodes[from(h)].y, nodes[to(h)].x - nodes[from(h)].x);
  const outgoing = nodes.map(() => []);
  for (let h = 0; h < edges.length * 2; h++) outgoing[from(h)].push(h);
  const slot = new Array(edges.length * 2);
  for (const list of outgoing) {
    list.sort((a, b) => angle(a) - angle(b) || a - b);
    list.forEach((h, index) => (slot[h] = index));
  }
  const next = (h) => {
    const list = outgoing[to(h)];
    return list[(slot[h ^ 1] - 1 + list.length) % list.length];
  };
  const seen = new Uint8Array(edges.length * 2);
  const faces = [];
  for (let start = 0; start < edges.length * 2; start++) {
    if (seen[start]) continue;
    const cycle = [];
    let h = start;
    do {
      seen[h] = 1;
      cycle.push(h);
      h = next(h);
    } while (h !== start);
    const centre = cycle.map((c) => nodes[from(c)]);
    faces.push({
      cycle,
      area: shoelace(centre),
      node: from(start),
    });
  }
  return { faces, from, to, thickness };
}

function offsetRing(cycle, { nodes, from, to, thickness }) {
  const lines = cycle.map((h) => {
    const a = nodes[from(h)],
      b = nodes[to(h)];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    const nx = -dy / len,
      ny = dx / len,
      half = thickness(h) / 2;
    return {
      px: a.x + nx * half,
      py: a.y + ny * half,
      dx: dx / len,
      dy: dy / len,
      nx,
      ny,
      half,
      end: b,
    };
  });
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const prev = lines[(i - 1 + lines.length) % lines.length],
      cur = lines[i];
    const c = cross(prev.dx, prev.dy, cur.dx, cur.dy);
    if (Math.abs(c) < 1e-9) {
      out.push({ x: prev.end.x + prev.nx * prev.half, y: prev.end.y + prev.ny * prev.half });
      out.push({ x: cur.px, y: cur.py });
      continue;
    }
    const s = cross(cur.px - prev.px, cur.py - prev.py, cur.dx, cur.dy) / c;
    const miter = { x: prev.px + s * prev.dx, y: prev.py + s * prev.dy };
    const vertex = prev.end;
    if (dist(miter, vertex) <= MITER_LIMIT * Math.max(prev.half, cur.half)) out.push(miter);
    else {
      out.push({ x: vertex.x + prev.nx * prev.half, y: vertex.y + prev.ny * prev.half });
      out.push({ x: vertex.x + cur.nx * cur.half, y: vertex.y + cur.ny * cur.half });
    }
  }
  return dedupe(out);
}

function rounded(points) {
  const out = points.map((p) => ({ x: round(p.x), y: round(p.y) }));
  return out.filter((p, i) => {
    const prev = out[(i - 1 + out.length) % out.length],
      next = out[(i + 1) % out.length];
    const ax = p.x - prev.x,
      ay = p.y - prev.y,
      bx = next.x - p.x,
      by = next.y - p.y;
    return Math.abs(cross(ax, ay, bx, by)) > 0.05 || ax * bx + ay * by < 0;
  });
}

function componentsOf(nodes, edges) {
  const parent = nodes.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (const edge of edges) parent[find(edge.u)] = find(edge.v);
  return (n) => find(n);
}

export function detectRooms(project, { minArea = MIN_ROOM_AREA } = {}) {
  const segments = centreSegments(project);
  if (!segments.length) return [];
  const { nodes, edges: raw } = buildGraph(segments);
  const edges = prune(nodes, raw);
  if (!edges.length) return [];
  const traced = traceFaces(nodes, edges);
  const component = componentsOf(nodes, edges);
  const bounded = [];
  const outer = new Map();
  for (const face of traced.faces) {
    if (face.area > 0) bounded.push({ face, comp: component(face.node) });
    else {
      const key = component(face.node);
      const current = outer.get(key);
      if (!current || Math.abs(face.area) > Math.abs(current.area)) outer.set(key, face);
    }
  }
  const rooms = bounded.map(({ face, comp }) => ({
    comp,
    centre: face.cycle.map((h) => nodes[traced.from(h)]),
    area: face.area,
    holes: [],
    outer: offsetRing(face.cycle, { nodes, ...traced }),
  }));
  for (const [comp, face] of outer) {
    const probe = nodes[traced.from(face.cycle[0])];
    let parent = null;
    for (const room of rooms) {
      if (room.comp === comp || !inside(probe, room.centre)) continue;
      if (!parent || Math.abs(room.area) < Math.abs(parent.area)) parent = room;
    }
    if (parent) parent.holes.push(offsetRing(face.cycle, { nodes, ...traced }));
  }
  return rooms
    .map((room) => {
      const region = { outer: room.outer, holes: room.holes };
      return {
        poly: rounded(room.outer).map((p) => [p.x, p.y]),
        holes: room.holes.map((hole) => rounded(hole).map((p) => [p.x, p.y])),
        area: round(regionArea(region)),
        at: interiorPoint(region),
        region,
      };
    })
    .filter((room) => room.area >= minArea)
    .map(({ region, ...room }) => room)
    .sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0] || b.area - a.area);
}

function regionOf(room) {
  return {
    outer: room.poly.map(pointOf),
    holes: (room.holes || []).map((hole) => hole.map(pointOf)),
  };
}

export function compareRoomsWithWalls(project) {
  const detected = detectRooms(project);
  const existing = (project.architecture?.rooms || [])
    .filter((room) => Array.isArray(room.poly) && room.poly.length >= 3)
    .map((room) => ({ id: room.id, region: regionOf(room) }));
  const faces = detected.map((room) => ({ region: regionOf(room), area: room.area }));
  const issues = [];
  const faceCoverage = faces.map((face, index) => {
    const coverage = coveredArea(
      face.region,
      existing.map((room) => room.region),
    );
    if (coverage < COVERAGE_MIN * face.area)
      issues.push({ kind: 'uncovered', face: index, coverage: coverage / face.area });
    return coverage / face.area;
  });
  for (const room of existing) {
    const spans = faces.filter(
      (face) => sampledOverlap(room.region, face.region) >= SPLIT_MIN_AREA,
    ).length;
    if (spans > 1) issues.push({ kind: 'split', room: room.id, faces: spans });
  }
  return { agrees: issues.length === 0, detected, issues, faceCoverage };
}

function coveredArea(region, regions) {
  let count = 0;
  const box = bounds([region.outer]);
  for (let y = box[1] + SAMPLE_STEP / 2; y < box[3]; y += SAMPLE_STEP)
    for (let x = box[0] + SAMPLE_STEP / 2; x < box[2]; x += SAMPLE_STEP) {
      const p = { x, y };
      if (regionContains(region, p) && regions.some((other) => regionContains(other, p))) count++;
    }
  return count * SAMPLE_STEP * SAMPLE_STEP;
}

export function planRoomSync(project, { auto = false, materials = null } = {}) {
  const detected = detectRooms(project);
  if (!detected.length || detected.some((room) => room.holes.length)) return null;
  const existing = (project.architecture?.rooms || []).filter(
    (room) => Array.isArray(room.poly) && room.poly.length >= 3,
  );
  const settings = project.rooms || {};
  const pairs = [];
  detected.forEach((face, k) =>
    existing.forEach((room, j) => {
      const overlap = sampledOverlap(regionOf(face), regionOf(room));
      if (overlap > 0) pairs.push({ k, j, overlap });
    }),
  );
  pairs.sort((a, b) => b.overlap - a.overlap || a.k - b.k || a.j - b.j);
  const match = new Array(detected.length).fill(null);
  const takenRooms = new Set();
  for (const pair of pairs) {
    if (match[pair.k] !== null || takenRooms.has(pair.j)) continue;
    if (!auto && pair.overlap < 0.5 * detected[pair.k].area) continue;
    match[pair.k] = pair.j;
    takenRooms.add(pair.j);
  }
  const dropped = existing.filter((_, j) => !takenRooms.has(j));
  if (dropped.length && !auto) return null;
  const used = new Set([...existing.map((room) => room.id), ...Object.keys(settings)]);
  const names = new Set(existing.map((room) => settings[room.id]?.name ?? room.name ?? room.id));
  const rooms = [];
  const roomSettings = {};
  detected.forEach((face, k) => {
    const j = match[k];
    if (j !== null) {
      const source = existing[j];
      const current = settings[source.id] || {};
      const name = current.name ?? source.name ?? source.id;
      const mat = current.mat ?? source.mat ?? DEFAULT_ROOM_MAT;
      rooms.push({ id: source.id, name, poly: face.poly, mat, at: face.at });
      roomSettings[source.id] = { name, mat, ...(current.use ? { use: current.use } : {}) };
      return;
    }
    const origin = pairs
      .filter((pair) => pair.k === k)
      .sort((a, b) => b.overlap - a.overlap || a.j - b.j)[0];
    const mat = origin
      ? (settings[existing[origin.j].id]?.mat ?? existing[origin.j].mat)
      : DEFAULT_ROOM_MAT;
    const id = readableId('room', used);
    used.add(id);
    let number = 2;
    while (names.has(`Room ${number}`)) number++;
    const name = `Room ${number}`;
    names.add(name);
    rooms.push({ id, name, poly: face.poly, mat: mat || DEFAULT_ROOM_MAT, at: face.at });
    roomSettings[id] = { name, mat: mat || DEFAULT_ROOM_MAT };
  });
  if (materials && rooms.some((room) => !Object.hasOwn(materials, room.mat))) return null;
  return { rooms, settings: roomSettings, dropped: dropped.map((room) => room.id) };
}

const FOLLOW_TOLERANCE = 30;

function samePolygon(a, b) {
  const ra = regionOf({ poly: a, holes: [] }),
    rb = regionOf({ poly: b, holes: [] });
  const areaA = regionArea(ra),
    areaB = regionArea(rb);
  if (Math.abs(areaA - areaB) > 0.01 * Math.max(areaA, areaB)) return false;
  return (
    ra.outer.every((p) => edgeClearance(p, rb.outer) <= FOLLOW_TOLERANCE) &&
    rb.outer.every((p) => edgeClearance(p, ra.outer) <= FOLLOW_TOLERANCE)
  );
}

export function roomsFollowWalls(project) {
  const rooms = (project.architecture?.rooms || []).filter(
    (room) => Array.isArray(room.poly) && room.poly.length >= 3,
  );
  if (!rooms.length) return false;
  const faces = detectRooms(project);
  if (faces.length !== rooms.length || faces.some((face) => face.holes.length)) return false;
  const free = rooms.map((room) => room.poly);
  return faces.every((face) => {
    const index = free.findIndex((poly) => samePolygon(poly, face.poly));
    if (index < 0) return false;
    free.splice(index, 1);
    return true;
  });
}

export function followWallsSync(previous, next, { materials = null } = {}) {
  if (next.layoutType !== 'empty' || !roomsFollowWalls(previous)) return null;
  return planRoomSync(next, { auto: true, materials });
}

export function wallSignature(project) {
  const openings = (project.furniture || [])
    .filter((f) => /^(door|window)/.test(f.type || ''))
    .map((f) => [f.id, f.cx, f.cy, f.w, f.d, f.rot]);
  return JSON.stringify([
    projectWalls(project),
    project.demolished || [],
    project.architecture?.windows || [],
    project.architecture?.doors || [],
    project.architecture?.slides || [],
    openings,
  ]);
}

export function applyRoomPlan(project, plan) {
  project.architecture.rooms = plan.rooms.map(({ id, name, poly, mat, at }) => ({
    id,
    name,
    poly,
    mat,
    at,
  }));
  project.rooms = Object.fromEntries(plan.rooms.map((room) => [room.id, plan.settings[room.id]]));
}
