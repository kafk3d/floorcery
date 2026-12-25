import { createProjectQuote } from './quoteEngine.ts';
import { projectRooms, roomAt } from '../insights/geometry.ts';
import { quoteRowName } from '../services/quoteLabels.ts';
import { isStair, stairSpec } from '../furniture/models/stairSpec.ts';
import { allFurniture, levelProjects } from '../architecture/core/levels.ts';

export const billCategories = {
  Flooring: 'flooring',
  Painting: 'painting',
  Tiling: 'tiling',
  Carpentry: 'carpentry',
  Demolition: 'demolition',
  Construction: 'construction',
  Services: 'services',
  Stairs: 'stairs',
  Furniture: 'furniture',
};
export const billCategoryOrder = Object.values(billCategories);
const prefixes = {
  flooring: 'FL',
  painting: 'PT',
  tiling: 'TL',
  carpentry: 'CP',
  demolition: 'DM',
  construction: 'CN',
  services: 'SV',
  stairs: 'ST',
  furniture: 'FN',
};
const fixedRefs = {
  'renovation:wall-paint': 'PT-WALL',
  'renovation:ceiling-paint': 'PT-CEIL',
  'renovation:wall-tiles': 'TL-WALL',
  'renovation:skirting': 'CP-SKIRT',
  'renovation:demolition': 'DM-WALL',
  'renovation:partitions': 'CN-PART',
};
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function stableCode(text, length = 4) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(String(text))) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  let second = hash ^ 0x5bd1e995;
  second = Math.imul(second ^ (second >>> 15), 0x2c1b3c6d) >>> 0;
  let value = (BigInt(hash) << 32n) | BigInt(second),
    code = '';
  for (let index = 0; index < length; index++) {
    code += alphabet[Number(value % 32n)];
    value /= 32n;
  }
  return code;
}
const stairToken = (source) => {
  const spec = stairSpec(source);
  return [spec.rise, spec.steps, spec.going, spec.width, spec.handrail, spec.openRisers].join('/');
};
const slug = (value, max) =>
  String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, max);
export function lineKey(row, source) {
  if (row.quantityUnit !== 'item' || row.category === 'Services') return row.id;
  const size =
    source && Number.isFinite(source.w) && Number.isFinite(source.d)
      ? `${Math.round(source.w)}x${Math.round(source.d)}`
      : '';
  return [
    'furniture',
    source?.type || '',
    row.catalogItemId || '',
    String(row.name || '').trim(),
    size,
    ...(isStair(source) ? [stairToken(source)] : []),
  ].join(':');
}
export function billRef(key, category) {
  if (fixedRefs[key]) return fixedRefs[key];
  const prefix = prefixes[category] || 'FN';
  if (key.startsWith('floor:')) return `${prefix}-${slug(key.slice(6), 12) || 'FLOOR'}`;
  if (key.startsWith('services:')) {
    const [, type, ...variant] = key.split(':');
    const name = slug(type, 12) || 'POINT';
    return variant.length ? `${prefix}-${name}-${stableCode(key)}` : `${prefix}-${name}`;
  }
  if (category === 'stairs' && key.startsWith('furniture:')) {
    const name = slug(key.split(':')[1].replace(/^stair-/, ''), 10) || 'STAIR';
    return `${prefix}-${name}-${stableCode(key)}`;
  }
  if (key.startsWith('furniture:')) {
    const name = slug(key.split(':')[1], 10) || 'ITEM';
    return `${prefix}-${name}-${stableCode(key)}`;
  }
  if (key.startsWith('renovation:')) return `${prefix}-${slug(key.slice(11), 12) || 'WORK'}`;
  return `${prefix}-${stableCode(key)}`;
}
export function assignRefs(lines) {
  const used = new Map();
  for (const line of [...lines].sort((a, b) => a.key.localeCompare(b.key))) {
    let ref = billRef(line.key, line.category);
    for (let extra = 6; used.has(ref.toUpperCase()); extra += 2)
      ref = `${billRef(line.key, line.category)}-${stableCode(`${line.key}#`, extra)}`;
    used.set(ref.toUpperCase(), line);
    line.ref = ref;
  }
  return lines;
}
const round = (value, digits = 2) => Number(Number(value || 0).toFixed(digits));
export function contractorBill(
  project,
  {
    catalog = [],
    t = (key) => key,
    roomLabel = (name) => name,
    date = new Date(),
    quote = createProjectQuote(project, { catalog, renovation: true, asOf: date.toISOString() }),
  } = {},
) {
  const floors = levelProjects(project),
    multiple = floors.length > 1;
  const levelName = (floor) => {
    if (floor.name) return floor.name;
    const named = t('ui.levels.default', { n: floor.index + 1 });
    return /^ui\./.test(named) ? `Level ${floor.index + 1}` : named;
  };
  const inLevel = (floor, name) =>
    multiple ? `${levelName(floor)} · ${roomLabel(name)}` : roomLabel(name);
  const rooms = floors.flatMap((floor) =>
    projectRooms(floor.project).map((room) => ({
      ...room,
      levelId: floor.id,
      name: inLevel(floor, room.name),
    })),
  );
  const furnitureRoom = new Map(
    floors.flatMap((floor) =>
      floor.project.furniture.map((item) => [
        String(item.id),
        roomAt(
          rooms.filter((room) => room.levelId === floor.id),
          { x: item.cx, y: item.cy },
        )?.name,
      ]),
    ),
  );
  const furniture = new Map(allFurniture(project).map((item) => [String(item.id), item]));
  const label = (row) => {
    const name = quoteRowName(row, t);
    return /^ui\./.test(name) ? row.name : name;
  };
  const size = (row) => {
    const item = row.instanceId && furniture.get(String(row.instanceId));
    const base =
      item && Number.isFinite(item.w) && Number.isFinite(item.d)
        ? `${Math.round(item.w)} × ${Math.round(item.d)} mm`
        : '';
    if (!isStair(item)) return base;
    const spec = stairSpec(item);
    return [base, t('ui.package.stairs.detail', { rise: spec.rise, steps: spec.steps })]
      .filter(Boolean)
      .join(' · ');
  };
  const scopeRooms = (key) =>
    (quote.renovation?.rooms || [])
      .filter((room) => room[key] > 0)
      .map((room) =>
        inLevel(floors.find((floor) => floor.id === room.levelId) || floors[0], room.name),
      );
  const roomsFor = (row) => {
    if (row.roomIds) return row.roomIds.map((id) => rooms.find((room) => room.id === id)?.name);
    if (row.instanceId) return [furnitureRoom.get(String(row.instanceId))];
    if (row.instanceIds) return row.instanceIds.map((id) => furnitureRoom.get(String(id)));
    return (
      {
        'renovation:wall-paint': scopeRooms('wallPaintM2'),
        'renovation:ceiling-paint': scopeRooms('ceilingPaintM2'),
        'renovation:wall-tiles': scopeRooms('wallTileM2'),
        'renovation:skirting': scopeRooms('skirtingM'),
      }[row.id] || []
    );
  };
  const grouped = new Map();
  for (const row of quote.rows.filter((row) => !row.owned && row.netQuantity > 0)) {
    const category = billCategories[row.category] || 'furniture';
    const source = row.instanceId && furniture.get(String(row.instanceId));
    const key = lineKey(row, source);
    const line = grouped.get(key) || {
      key,
      category,
      categoryLabel: t(`ui.package.category.${category}`),
      item: [label(row), size(row)].filter(Boolean).join(' · '),
      rooms: [],
      quantity: 0,
      unit: row.quantityUnit,
      unitLabel:
        row.quantityUnit === 'item'
          ? t('ui.package.unit.item')
          : row.quantityUnit === 'm2'
            ? 'm²'
            : 'm',
    };
    line.quantity += row.netQuantity;
    line.rooms.push(...roomsFor(row));
    grouped.set(key, line);
  }
  const lines = assignRefs(
    [...grouped.values()].map((line) => ({
      ...line,
      rooms: [...new Set(line.rooms.filter(Boolean))].join(', '),
      quantity: round(line.quantity),
    })),
  );
  return { lines, quote, rooms };
}
export function newPackageId(date = new Date(), random = globalThis.crypto?.randomUUID?.()) {
  const pad = (value) => String(value).padStart(2, '0');
  const day = `${String(date.getFullYear()).slice(2)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `FC-${day}-${stableCode(`${date.toISOString()}:${random ?? Math.random()}`, 4)}`;
}
