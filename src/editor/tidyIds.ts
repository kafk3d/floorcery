import { levelContent, projectLevels } from '../architecture/core/levels.ts';
import { isOpaqueId, readableId, usedIds } from '../models/readableIds.ts';

const history = new Set(['quoteSnapshots', 'bids']);

export function remapObjectIds(value, rename) {
  if (typeof value === 'string') {
    if (rename.has(value)) return rename.get(value);
    return value
      .split(/([:/])/)
      .map((part) => rename.get(part) ?? part)
      .join('');
  }
  if (Array.isArray(value)) return value.map((item) => remapObjectIds(item, rename));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        rename.get(key) ?? key,
        remapObjectIds(item, rename),
      ]),
    );
  return value;
}

export function remapProjectObjectIds(project, rename) {
  for (const [key, value] of Object.entries(project))
    if (!history.has(key)) project[key] = remapObjectIds(value, rename);
  return project;
}

export function tidyIds(project, reserved = []) {
  const used = new Set([...usedIds(project), ...reserved]),
    rename = new Map();
  const take = (id, kind) => {
    const value = String(id);
    if (!isOpaqueId(value) || rename.has(value)) return;
    const next = readableId(kind, used);
    used.add(next);
    rename.set(value, next);
  };
  for (const level of projectLevels(project)) {
    const content = levelContent(project, level.id),
      architecture = content.architecture || {};
    for (const item of content.furniture || []) take(item.id, item.type);
    for (const item of content.baseline?.stairs || []) take(item.id, 'stair');
    for (const wall of [...(architecture.wallSegments || []), ...(architecture.angledWalls || [])])
      take(wall.id, 'wall');
    for (const room of architecture.rooms || []) take(room.id, 'room');
    for (const id of Object.keys(content.rooms || {})) take(id, 'room');
  }
  if (rename.size) remapProjectObjectIds(project, rename);
  return [...rename].map(([from, to]) => ({ from, to }));
}
