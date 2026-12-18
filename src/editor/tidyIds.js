import { levelContent, projectLevels } from '../architecture/core/levels.js';
import { isOpaqueId, readableId, usedIds } from '../models/readableIds.js';

const history = new Set(['quoteSnapshots', 'bids']);

function remap(value, rename) {
  if (typeof value === 'string') {
    if (rename.has(value)) return rename.get(value);
    if (!value.includes(':')) return value;
    const parts = value.split(':');
    return parts.some((part) => rename.has(part))
      ? parts.map((part) => rename.get(part) ?? part).join(':')
      : value;
  }
  if (Array.isArray(value)) return value.map((item) => remap(item, rename));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [rename.get(key) ?? key, remap(item, rename)]),
    );
  return value;
}

export function tidyIds(project) {
  const used = usedIds(project),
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
    for (const wall of [...(architecture.wallSegments || []), ...(architecture.angledWalls || [])])
      take(wall.id, 'wall');
    for (const room of architecture.rooms || []) take(room.id, 'room');
    for (const id of Object.keys(content.rooms || {})) take(id, 'room');
  }
  for (const [key, value] of Object.entries(project))
    if (!history.has(key)) project[key] = remap(value, rename);
  return [...rename].map(([from, to]) => ({ from, to }));
}
