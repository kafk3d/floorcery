import { activeLevelId, levelProject } from '../architecture/core/levels.js';
import { projectRooms } from '../insights/geometry.js';
import { roomFacts } from '../insights/planFacts.js';
import { isServicePoint } from '../furniture/models/serviceTypes.js';
import { defaultFinishes } from '../materials/projectFinishes.js';

export const renderBriefVersion = 1;

const hueNames = [
  [12, 'red'],
  [40, 'orange'],
  [66, 'yellow'],
  [95, 'olive'],
  [160, 'green'],
  [195, 'teal'],
  [255, 'blue'],
  [290, 'violet'],
  [335, 'pink'],
  [360, 'red'],
];

function hsl(hex) {
  const value = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))?.[1];
  if (!value) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255),
    max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min,
    s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s, l, c: d };
}

function neutralName(l, tint) {
  if (l > 0.9) return `${tint}white`;
  if (l > 0.8) return `${tint}off-white`;
  if (l > 0.62) return `${tint}light grey`;
  if (l > 0.38) return `${tint}grey`;
  if (l > 0.14) return 'charcoal';
  return 'black';
}

function mutedName(h, l) {
  if (h < 70 || h >= 330) return l > 0.7 ? 'greige' : l > 0.4 ? 'taupe' : 'dark taupe';
  if (h < 170) return l > 0.62 ? 'sage green' : l > 0.4 ? 'olive green' : 'forest green';
  if (h < 260) return l > 0.62 ? 'misty blue-grey' : l > 0.38 ? 'slate blue-grey' : 'dark slate';
  return l > 0.6 ? 'lilac grey' : 'aubergine grey';
}

function warmName(s, l) {
  if (s > 0.7 && l > 0.4 && l < 0.68) return 'orange';
  if (l > 0.78) return 'beige';
  if (l > 0.6) return s > 0.5 ? 'honey' : 'sand beige';
  if (l > 0.42) return 'tan brown';
  if (l > 0.24) return 'brown';
  return 'dark brown';
}

export function colorName(hex) {
  const color = hsl(hex);
  if (!color) return '';
  const { h, s, l, c } = color;
  const warm = h < 75 || h >= 320;
  if (s < 0.06 || c < 0.035) return neutralName(l, '');
  if (l > 0.9 && s < 0.65) return neutralName(l, warm ? 'warm ' : 'cool ');
  if (s < 0.2 || (l > 0.8 && s < 0.35)) return mutedName(h, l);
  if ((h < 22 || h >= 330) && l > 0.62 && s < 0.5) return 'dusty pink';
  if (h >= 15 && h < 48) return warmName(s, l);
  let name = hueNames.find(([limit]) => h < limit)[1];
  if (name === 'yellow' && l < 0.42) name = 'olive';
  if (name === 'olive' && l > 0.6) name = 'lime green';
  if (name === 'red' && l < 0.35) name = 'burgundy';
  if (name === 'pink' && s < 0.4) name = 'dusty pink';
  if (name === 'blue' && s < 0.35) name = 'dusty blue';
  const shade =
    l > 0.8 ? 'pale ' : l > 0.65 ? 'light ' : l < 0.22 ? 'deep ' : l < 0.36 ? 'dark ' : '';
  return `${shade}${name}`;
}

const describeColor = (hex) => {
  const name = colorName(hex);
  return name ? `${name} (${String(hex).toLowerCase()})` : '';
};

const metres = (mm) => {
  const value = Math.round(mm / 100) / 10;
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
};

const layoutWords = {
  straight: 'laid straight',
  brick: 'laid in a brick bond',
  random: 'laid in random lengths',
};

function floorDescription(fact, materials) {
  const floor = fact?.floor;
  if (!floor) return '';
  const material = materials?.[floor.material] || {};
  const base = floor.product || material.name || String(floor.material);
  const pattern = material.pattern || (floor.product ? 'wood' : '');
  const kind = /wood|plank|oak|walnut|parquet|laminate|vinyl/i.test(`${pattern} ${base}`)
    ? 'planks'
    : /tile|marble|terrazzo|stone/i.test(`${pattern} ${base}`)
      ? 'tiles'
      : '';
  const layout = floor.layout?.pattern ? layoutWords[floor.layout.pattern] || '' : '';
  const angle = Number(floor.layout?.angle) ? ` at ${Number(floor.layout.angle)}°` : '';
  const tone = material.sw ? `, ${colorName(material.sw)} tone` : '';
  return [base, kind, layout && `${layout}${angle}`].filter(Boolean).join(' ') + tone;
}

function productFor(item, catalog) {
  const entry =
    catalog.find(
      (candidate) =>
        candidate.id === item.catalogItemId &&
        (!item.type || !candidate.type || candidate.type === item.type),
    ) || null;
  return entry?.product || null;
}

function describeItem(item, catalog) {
  const product = productFor(item, catalog);
  const name = String(item.name || item.type || 'object').trim();
  const series = product?.series && !name.includes(product.series) ? ` ${product.series}` : '';
  const brand = product
    ? ` (${product.brand}${series}${product.variant ? `, ${product.variant}` : ''})`
    : '';
  const size = [item.w, item.d]
    .filter((value) => Number(value) > 0)
    .map(metres)
    .join(' × ');
  const color = !product && item.color ? colorName(item.color) : '';
  return {
    id: String(item.id),
    type: item.type,
    name,
    ...(product
      ? { brand: product.brand, series: product.series, variant: product.variant || undefined }
      : {}),
    ...(color ? { color } : {}),
    sizeMm: [item.w, item.d, ...(Number(item.h) > 0 ? [item.h] : [])].map((value) =>
      Math.round(Number(value) || 0),
    ),
    text: `${name}${brand}${color ? `, ${color}` : ''}${size ? `, ${size} m` : ''}`,
  };
}

export function pickRenderRoom(project, { levelId, roomId, selectedRoomId } = {}) {
  const level = levelId || activeLevelId(project);
  const rooms = projectRooms(levelProject(project, level)).filter(
    (room) => room.settings?.counted !== false,
  );
  const area = (room) =>
    Math.abs(
      room.poly.reduce((sum, [x, y], i) => {
        const [nx, ny] = room.poly[(i + 1) % room.poly.length];
        return sum + x * ny - nx * y;
      }, 0) / 2,
    );
  return (
    rooms.find((room) => room.id === roomId) ||
    rooms.find((room) => room.id === selectedRoomId) ||
    rooms.sort((a, b) => area(b) - area(a))[0] ||
    null
  );
}

export function buildRenderBrief(
  project,
  { levelId, roomId, visibleIds, camera, materials = {}, catalog = [] } = {},
) {
  const level = levelId || activeLevelId(project);
  const floor = levelProject(project, level);
  const fact = roomId ? roomFacts(project, { levelId: level, roomId })[0] || null : null;
  const visible = Array.isArray(visibleIds) ? new Set(visibleIds.map(String)) : null;
  const furniture = (floor.furniture || []).filter(
    (item) =>
      !/^(door|window|win)/.test(String(item.type || '')) &&
      !isServicePoint(item) &&
      (visible
        ? visible.has(String(item.id))
        : fact?.objects?.some((object) => object.id === String(item.id))),
  );
  const items = furniture
    .map((item) => ({ ...describeItem(item, catalog), area: (item.w || 0) * (item.d || 0) }))
    .sort((a, b) => b.area - a.area)
    .map(({ area, ...item }) => item);
  const finishes = { ...defaultFinishes, ...(project.finishes || {}) };
  return {
    version: renderBriefVersion,
    levelId: level,
    room: fact
      ? {
          id: fact.id,
          name: fact.name,
          use: fact.use || null,
          sizeMm: fact.sizeMm || null,
          floorM2: fact.floorM2,
          ceilingMm: fact.ceilingMm,
          windows: fact.windows,
          doors: fact.doors,
        }
      : null,
    finishes: {
      floor: floorDescription(fact, materials) || null,
      walls: describeColor(finishes.wallColor),
      ceiling: describeColor(finishes.ceilingColor),
    },
    furniture: items,
    camera: camera || null,
  };
}
