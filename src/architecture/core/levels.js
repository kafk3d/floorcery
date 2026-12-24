import { projectCeilingHeight } from './projectHeights.js';
import { projectWalls, saveWalls } from '../../editor/projectGeometry.js';
import {
  applyStairProperties,
  isStair,
  slabAllowance,
  stairGeometry,
  stairLimits,
} from '../../furniture/models/stairSpec.js';

export const levelKeys = Object.freeze([
  'furniture',
  'rooms',
  'architecture',
  'demolished',
  'measures',
  'areaMeasurements',
  'baseline',
]);
export const defaultLevelId = 'level-1';
export const maxLevels = 12;
export const slabLimits = Object.freeze({ min: 0, max: 1500 });
export const levelCopyModes = Object.freeze(['none', 'exterior', 'walls', 'all']);
export const voidMargin = 70;
export const levelScoped = new Set([
  'setFloorPlan',
  'addWall',
  'updateWall',
  'moveWall',
  'removeWall',
  'addRoom',
  'removeRoom',
  'addOpening',
  'updateOpening',
  'removeOpening',
  'updateArchitecture',
  'setMeasurements',
  'setAreaMeasurements',
  'syncRoomsWithWalls',
  'addFurniture',
  'updateFurniture',
  'removeFurniture',
  'updateRoom',
  'captureBaseline',
  'clearBaseline',
]);

export class LevelError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const hasLevels = (project) => Array.isArray(project?.levels) && project.levels.length > 0;
export const projectLevels = (project) =>
  hasLevels(project) ? project.levels : [{ id: defaultLevelId }];
export const levelCount = (project) => projectLevels(project).length;

export function activeLevelId(project) {
  if (!hasLevels(project)) return defaultLevelId;
  if (project.levels.some((level) => level.id === project.activeLevelId))
    return project.activeLevelId;
  return (project.levels.find((level) => !level.content) || project.levels[0]).id;
}

function findLevel(project, id) {
  const level = projectLevels(project).find((value) => value.id === id);
  if (!level) throw new LevelError('NOT_FOUND', `Unknown level: ${id}`);
  return level;
}

export function levelContent(project, id = activeLevelId(project)) {
  if (id === activeLevelId(project))
    return Object.fromEntries(
      levelKeys.filter((key) => key in project).map((key) => [key, project[key]]),
    );
  return findLevel(project, id).content || { furniture: [], rooms: {} };
}

export function projectWide(project) {
  return Object.fromEntries(
    Object.entries(project).filter(
      ([key]) => !levelKeys.includes(key) && key !== 'levels' && key !== 'activeLevelId',
    ),
  );
}

export const levelProject = (project, id) => ({
  ...projectWide(project),
  furniture: [],
  rooms: {},
  ...levelContent(project, id),
});

export const levelHeight = (content = {}) =>
  projectCeilingHeight(content.architecture || {}, content.demolished || []);
export const levelSlab = (level) => (Number.isFinite(level?.slab) ? level.slab : slabAllowance);

export function levelStack(project) {
  const levels = projectLevels(project),
    active = activeLevelId(project);
  const rows = levels.map((level, index) => ({
    id: level.id,
    name: level.name || null,
    index,
    height: levelHeight(levelContent(project, level.id)),
    slab: levelSlab(level),
    active: level.id === active,
  }));
  const datum = Math.max(
    0,
    levels.findIndex((level) => Number.isFinite(level.elevation)),
  );
  rows[datum].elevation = Number.isFinite(levels[datum].elevation) ? levels[datum].elevation : 0;
  for (let i = datum + 1; i < rows.length; i++)
    rows[i].elevation = rows[i - 1].elevation + rows[i - 1].height + rows[i].slab;
  for (let i = datum - 1; i >= 0; i--)
    rows[i].elevation = rows[i + 1].elevation - rows[i + 1].slab - rows[i].height;
  return rows;
}

export const levelProjects = (project) =>
  levelStack(project).map((row) => ({ ...row, project: levelProject(project, row.id) }));

function reorder(project, order) {
  const entries = Object.entries(project);
  for (const [key] of entries) delete project[key];
  const values = new Map(entries);
  for (const key of order) if (values.has(key)) project[key] = values.get(key);
  for (const [key, value] of entries) if (!(key in project)) project[key] = value;
}

export function swapActiveLevel(project, id) {
  const current = activeLevelId(project);
  if (id === current) return project;
  if (!hasLevels(project)) throw new LevelError('NOT_FOUND', `Unknown level: ${id}`);
  const target = findLevel(project, id),
    source = findLevel(project, current),
    order = Object.keys(project),
    content = {};
  for (const key of levelKeys)
    if (key in project) {
      content[key] = project[key];
      delete project[key];
    }
  source.content = content;
  Object.assign(project, { furniture: [], rooms: {} }, target.content);
  delete target.content;
  project.activeLevelId = id;
  reorder(project, order);
  return project;
}

export function withLevel(project, id, run) {
  const current = activeLevelId(project);
  if (id === current) return run(project);
  findLevel(project, id);
  const order = Object.keys(project);
  swapActiveLevel(project, id);
  try {
    return run(project);
  } finally {
    swapActiveLevel(project, current);
    reorder(project, order);
  }
}

export const allFurniture = (project) =>
  projectLevels(project).flatMap((level) => levelContent(project, level.id).furniture || []);

export function furnitureLevel(project, id) {
  for (const level of projectLevels(project))
    if ((levelContent(project, level.id).furniture || []).some((item) => item.id === id))
      return level.id;
  return null;
}

export function roomLevel(project, id) {
  for (const level of projectLevels(project)) {
    const content = levelContent(project, level.id);
    if (
      Object.hasOwn(content.rooms || {}, id) ||
      (content.architecture?.rooms || []).some((room) => room.id === id)
    )
      return level.id;
  }
  return null;
}

export function wallLevel(project, id) {
  for (const level of projectLevels(project))
    if (projectWalls(levelContent(project, level.id)).some((wall) => wall.id === id))
      return level.id;
  return null;
}

export function levelObjectIds(project, except) {
  const ids = new Map();
  for (const level of projectLevels(project)) {
    if (level.id === except) continue;
    const content = levelContent(project, level.id);
    for (const item of content.furniture || []) ids.set(item.id, level.id);
    for (const wall of projectWalls(content)) ids.set(wall.id, level.id);
    for (const room of content.architecture?.rooms || []) ids.set(room.id, level.id);
    for (const key of Object.keys(content.rooms || {})) ids.set(key, level.id);
  }
  return ids;
}

const clampRise = (value) =>
  Math.round(Math.min(stairLimits.rise.max, Math.max(stairLimits.rise.min, value)));

export function stairTarget(project, levelId, stack = levelStack(project)) {
  const index = stack.findIndex((row) => row.id === levelId);
  return index >= 0 && index < stack.length - 1 ? stack[index + 1].id : null;
}

export function syncLevelStairs(project) {
  const changed = [];
  const stack = levelStack(project);
  for (const row of stack) {
    for (const item of levelContent(project, row.id).furniture || []) {
      if (!isStair(item) || item.toLevel === undefined) continue;
      const target = stack.find((value) => value.id === item.toLevel);
      if (!target || target.elevation <= row.elevation) {
        delete item.toLevel;
        changed.push(item.id);
        continue;
      }
      const rise = clampRise(target.elevation - row.elevation);
      if (item.rise !== rise) {
        applyStairProperties(item, { rise }, { ceilingHeight: row.height });
        changed.push(item.id);
      }
    }
  }
  return changed;
}

const turnPoint = (x, y, degrees) => {
  const a = ((Number(degrees) || 0) * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

function stairOpening(item, exit, margin) {
  const { w, d, spec } = stairGeometry(item),
    W = spec.width,
    side = spec.turn === 'left' ? -1 : 1,
    x0 = -w / 2 - margin,
    x1 = w / 2 + margin,
    y0 = -d / 2 - margin,
    y1 = d / 2 + margin;
  const corners = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  let gap = null;
  if (exit && spec.type === 'stair-straight') gap = { edge: 0, from: x0, to: x1 };
  else if (exit && spec.type === 'stair-l')
    gap =
      side > 0
        ? { edge: 1, from: y0, to: -d / 2 + W + margin }
        : { edge: 3, from: y0, to: -d / 2 + W + margin };
  else if (exit && spec.type === 'stair-u')
    gap = side > 0 ? { edge: 2, from: w / 2 - W, to: x1 } : { edge: 2, from: x0, to: -(w / 2 - W) };
  const rails = [];
  corners.forEach((a, edge) => {
    const b = corners[(edge + 1) % 4],
      axis = edge % 2 === 0 ? 0 : 1;
    if (!gap || gap.edge !== edge) return rails.push([a, b]);
    const lo = Math.min(a[axis], b[axis]),
      hi = Math.max(a[axis], b[axis]),
      at = (value) => (axis === 0 ? [value, a[1]] : [a[0], value]);
    if (gap.from - lo > 1) rails.push([at(lo), at(gap.from)]);
    if (hi - gap.to > 1) rails.push([at(gap.to), at(hi)]);
  });
  const world = ([x, y]) => {
    const [px, py] = turnPoint(x, y, item.rot);
    return [Math.round(item.cx + px), Math.round(item.cy + py)];
  };
  return { poly: corners.map(world), rails: rails.map((rail) => rail.map(world)) };
}

export function levelVoids(project, levelId = activeLevelId(project), margin = voidMargin) {
  const stack = levelStack(project),
    target = stack.find((row) => row.id === levelId);
  if (!target) return [];
  const voids = [];
  for (const row of stack) {
    if (row.elevation >= target.elevation) continue;
    for (const item of levelContent(project, row.id).furniture || []) {
      if (!isStair(item) || !item.toLevel) continue;
      const to = stack.find((value) => value.id === item.toLevel);
      if (!to || to.elevation < target.elevation) continue;
      voids.push({
        id: `void-${item.id}`,
        stairId: item.id,
        levelId: row.id,
        exit: to.id === levelId,
        ...stairOpening(item, to.id === levelId, margin),
      });
    }
  }
  return voids;
}

function materialize(project) {
  if (hasLevels(project)) return;
  project.levels = [{ id: defaultLevelId }];
  project.activeLevelId = defaultLevelId;
}

const safeId = (value) => String(value).replace(/[^a-zA-Z0-9:_-]/g, '-');

function copyContent(project, source, copy, levelId) {
  const architecture = {
    version: 2,
    ceilingHeight: levelHeight(source),
    walls: [],
    windows: [],
    doors: [],
    slides: [],
    rooms: [],
  };
  const content = { furniture: [], rooms: {}, architecture, demolished: [], measures: [] };
  if (copy === 'none') return content;
  const used = new Set(levelObjectIds(project).keys());
  const fresh = (id) => {
    const base = safeId(`${levelId}-${id}`).slice(0, 110);
    let value = base;
    for (let index = 2; used.has(value); index++) value = `${base}-${index}`;
    used.add(value);
    return value;
  };
  const demolished = new Set(source.demolished || []);
  const kept = projectWalls(source).filter(
    (wall, index) => !demolished.has(wall.id) && !demolished.has(`w${index}`),
  );
  const walls =
    copy === 'exterior'
      ? kept.filter((wall) => ['exterior', 'structural'].includes(wall.type))
      : kept;
  const wallIds = new Map(walls.map((wall) => [wall.id, fresh(wall.id)]));
  if (walls.length)
    saveWalls(
      content,
      walls.map((wall) => ({ ...wall, id: wallIds.get(wall.id) })),
    );
  if (copy !== 'all') return content;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const roomIds = new Map();
  for (const room of source.architecture?.rooms || []) {
    const id = fresh(room.id);
    roomIds.set(room.id, id);
    architecture.rooms.push({ ...clone(room), id });
  }
  for (const [key, value] of Object.entries(source.rooms || {}))
    content.rooms[roomIds.get(key) || fresh(key)] = clone(value);
  for (const key of ['windows', 'doors', 'slides'])
    architecture[key] = clone(source.architecture?.[key] || []);
  for (const item of source.furniture || []) {
    const next = { ...clone(item), id: fresh(item.id) };
    if (next.wallId) {
      if (wallIds.has(next.wallId)) next.wallId = wallIds.get(next.wallId);
      else delete next.wallId;
    }
    delete next.toLevel;
    delete next.system;
    delete next.groupId;
    content.furniture.push(next);
  }
  content.measures = clone(source.measures || []);
  if (source.areaMeasurements?.length) content.areaMeasurements = clone(source.areaMeasurements);
  return content;
}

export function addLevel(
  project,
  { level, position = 'above', relativeTo, copyFrom, copy = 'none' },
) {
  materialize(project);
  if (project.levels.length >= maxLevels)
    throw new LevelError('LEVEL_LIMIT', `A project can have at most ${maxLevels} levels.`);
  if (project.levels.some((value) => value.id === level.id))
    throw new LevelError('DUPLICATE_ID', `Level already exists: ${level.id}`);
  const anchor = relativeTo ?? activeLevelId(project),
    index = project.levels.findIndex((value) => value.id === anchor);
  if (index < 0) throw new LevelError('NOT_FOUND', `Unknown level: ${anchor}`);
  const content = copyContent(project, levelContent(project, copyFrom ?? anchor), copy, level.id);
  if (
    position === 'below' &&
    index === 0 &&
    !project.levels.some((value) => Number.isFinite(value.elevation))
  )
    project.levels[0].elevation = 0;
  const record = {
    id: level.id,
    ...(level.name ? { name: level.name } : {}),
    ...(Number.isFinite(level.slab) ? { slab: level.slab } : {}),
    content,
  };
  project.levels.splice(position === 'below' ? index : index + 1, 0, record);
  if (position === 'above')
    for (const item of levelContent(project, anchor).furniture || [])
      if (isStair(item) && item.toLevel === undefined) item.toLevel = level.id;
  return level.id;
}

export function updateLevel(project, { id, patch }) {
  materialize(project);
  const level = findLevel(project, id);
  if (patch.name === null || patch.name === '') delete level.name;
  else if (patch.name !== undefined) level.name = patch.name;
  if (patch.slab !== undefined) level.slab = patch.slab;
  if (patch.elevation !== undefined) {
    for (const value of project.levels) delete value.elevation;
    level.elevation = patch.elevation;
  }
  return id;
}

export function removeLevel(project, { id }) {
  findLevel(project, id);
  if (levelCount(project) < 2)
    throw new LevelError('LAST_LEVEL', 'A project needs at least one level.');
  const index = project.levels.findIndex((value) => value.id === id);
  if (activeLevelId(project) === id)
    swapActiveLevel(project, project.levels[index > 0 ? index - 1 : index + 1].id);
  project.levels.splice(index, 1);
  return id;
}
