import { activeLevelId, levelProject } from '../architecture/core/levels.ts';
import { projectRooms } from '../insights/geometry.ts';
import type { ProjectRoom } from '../insights/geometry.ts';
import { roomFacts } from '../insights/planFacts.ts';
import type { RoomFact } from '../insights/planFacts.ts';
import { isServicePoint } from '../furniture/models/serviceTypes.ts';
import { defaultFinishes } from '../materials/projectFinishes.ts';
import { footprint as itemFootprint } from './renderCamera.ts';
import type { CatalogItem, ProductReference } from '../types/catalog.ts';
import type { Furniture, Point, Project } from '../types/project.ts';

export const renderBriefVersion = 2;

export type MaterialInfo = { name?: string; pattern?: string; sw?: string };
export type RenderCamera = { positionMm?: number[]; [key: string]: unknown };
export type Observed = {
  id: string | number;
  bbox?: number[];
  partial?: boolean;
  share?: number;
  sampledHex?: string | null;
};
export type ItemFact = {
  id: string;
  type: string;
  kind?: string;
  name: string;
  brand?: string;
  series?: string;
  variant?: string;
  color?: string;
  colorHex?: string | null;
  colorSource?: 'sample';
  colorCheck?: string;
  sizeMm: number[];
  position?: string;
  partial?: boolean;
  share: number;
  area: number;
  brandText: string;
  box?: number[];
  distance: number;
  under?: string[];
};
export type RenderItem = {
  id: string;
  ids: string[];
  type: string;
  kind?: string;
  name: string;
  count: number;
  label: string;
  brand?: string;
  series?: string;
  variant?: string;
  color?: string;
  colorHex?: string | null;
  colorSource?: 'sample';
  colorCheck?: string;
  sizeMm: number[];
  position?: string;
  partial?: boolean;
  share?: number;
  under?: string[];
  text: string;
};
export type RenderBrief = {
  version: number;
  levelId: string;
  room: {
    id: string;
    name: string;
    use: RoomFact['use'];
    sizeMm: [number, number] | null;
    floorM2: number;
    ceilingMm: number;
    windows: number;
    doors: number;
  } | null;
  finishes: { floor: string | null; walls: string; ceiling: string };
  furniture: RenderItem[];
  camera: RenderCamera | null;
};
export type RenderBriefOptions = {
  levelId?: string;
  roomId?: string;
  visibleIds?: (string | number)[] | null;
  observed?: Observed[];
  camera?: RenderCamera | null;
  materials?: Record<string, MaterialInfo>;
  catalog?: CatalogItem[];
};

const hueNames: [number, string][] = [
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

function hsl(hex: unknown): { h: number; s: number; l: number; c: number } | null {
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

function neutralName(l: number, tint: string): string {
  if (l > 0.9) return `${tint}white`;
  if (l > 0.8) return `${tint}off-white`;
  if (l > 0.62) return `${tint}light grey`;
  if (l > 0.38) return `${tint}grey`;
  if (l > 0.14) return 'charcoal';
  return 'black';
}

function mutedName(h: number, l: number): string {
  if (h < 70 || h >= 330)
    return l > 0.7 ? 'greige' : l > 0.5 ? 'sand beige' : l > 0.4 ? 'taupe' : 'dark taupe';
  if (h < 170) {
    if (l > 0.62) return 'sage green';
    if (l > 0.4) return h >= 125 ? 'sage green' : 'olive green';
    return 'forest green';
  }
  if (h < 260) return l > 0.62 ? 'misty blue-grey' : l > 0.38 ? 'slate blue-grey' : 'dark slate';
  return l > 0.6 ? 'lilac grey' : 'aubergine grey';
}

function warmName(h: number, s: number, l: number): string {
  if (s > 0.7 && l > 0.4 && l < 0.68) return 'orange';
  if (l > 0.78) return h < 30 ? 'peach' : 'beige';
  if (h < 30) {
    if (l > 0.55) return 'terracotta';
    if (l > 0.36) return s >= 0.42 ? 'rust' : 'tan brown';
    return l > 0.24 ? 'brown' : 'dark brown';
  }
  if (h >= 38 && s > 0.5 && l > 0.4 && l < 0.6) return 'mustard';
  if (l > 0.6) return s > 0.5 ? 'honey' : 'sand beige';
  if (l > 0.42) return 'tan brown';
  return l > 0.24 ? 'brown' : 'dark brown';
}

export function colorName(hex: unknown): string {
  const color = hsl(hex);
  if (!color) return '';
  const { h, s, l, c } = color;
  const warm = h < 75 || h >= 320;
  if (s < 0.06 || c < 0.035) return neutralName(l, '');
  if (l > 0.9 && s < 0.65) return neutralName(l, warm ? 'warm ' : 'cool ');
  if (s < 0.2 || (l > 0.8 && s < 0.35)) return mutedName(h, l);
  if ((h < 22 || h >= 330) && l > 0.62 && s < 0.5) return 'dusty pink';
  if (h >= 15 && h < 48) return warmName(h, s, l);
  let name = hueNames.find(([limit]) => h < limit)![1];
  if (name === 'yellow' && l < 0.42) name = 'olive';
  if (name === 'olive' && l > 0.6) name = 'lime green';
  if (name === 'red' && l < 0.35) name = 'burgundy';
  if (name === 'pink' && s < 0.4) name = 'dusty pink';
  if (name === 'blue' && s < 0.35) name = 'dusty blue';
  const shade =
    l > 0.8 ? 'pale ' : l > 0.65 ? 'light ' : l < 0.22 ? 'deep ' : l < 0.36 ? 'dark ' : '';
  return `${shade}${name}`;
}

export function colorsDiffer(planHex: unknown, sampledHex: unknown): boolean {
  const plan = hsl(planHex),
    sample = hsl(sampledHex);
  if (!plan || !sample) return false;
  if (plan.c >= 0.08 && sample.c < 0.04) return true;
  if (plan.c < 0.08 || sample.c < 0.08) return false;
  const gap = Math.abs(plan.h - sample.h) % 360;
  return Math.min(gap, 360 - gap) > 60;
}

const kindByType: Record<string, string> = {
  rug: 'floor covering',
  carpet: 'floor covering',
  floorlamp: 'light',
  pendant: 'light',
  ceilinglight: 'light',
  sconce: 'light',
};

const hexOf = (value: unknown): string | null => {
  const hex = String(value || '')
    .trim()
    .toLowerCase();
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
};

const describeColor = (hex: unknown): string => {
  const name = colorName(hex);
  return name ? `${name} (${String(hex).toLowerCase()})` : '';
};

const layoutWords: Record<string, string> = {
  straight: 'laid straight',
  brick: 'laid in a brick bond',
  random: 'laid in random lengths',
};

function floorDescription(
  fact: RoomFact | null | undefined,
  materials: Record<string, MaterialInfo> | undefined,
): string {
  const floor = fact?.floor;
  if (!floor) return '';
  const material: MaterialInfo = materials?.[floor.material] || {};
  const base = floor.product || material.name || String(floor.material);
  const pattern = material.pattern || (floor.product ? 'wood' : '');
  const kind = /wood|plank|oak|walnut|parquet|laminate|vinyl/i.test(`${pattern} ${base}`)
    ? 'planks'
    : /tile|marble|terrazzo|stone/i.test(`${pattern} ${base}`)
      ? 'tiles'
      : '';
  const layout = floor.layout?.pattern ? layoutWords[floor.layout.pattern] || '' : '';
  const angle = Number(floor.layout?.angle) ? ` at ${Number(floor.layout!.angle)}°` : '';
  const tone = material.sw ? `, ${colorName(material.sw)} tone` : '';
  return [base, kind, layout && `${layout}${angle}`].filter(Boolean).join(' ') + tone;
}

const floorCover = (item: Pick<Furniture, 'type'>): boolean =>
  kindByType[item.type] === 'floor covering';

function pointInside(x: number, y: number, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function coverShare(area: Point[], item: Parameters<typeof itemFootprint>[0]): number {
  const [origin, along, , across] = itemFootprint(item, 0);
  const steps = 8;
  let inside = 0;
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j <= steps; j++) {
      const u = i / steps,
        v = j / steps;
      const x = origin.x + (along.x - origin.x) * u + (across.x - origin.x) * v,
        y = origin.y + (along.y - origin.y) * u + (across.y - origin.y) * v;
      if (pointInside(x, y, area)) inside += 1;
    }
  return inside / ((steps + 1) * (steps + 1));
}

function productFor(
  item: Pick<Furniture, 'type' | 'catalogItemId'>,
  catalog: CatalogItem[],
): NonNullable<CatalogItem['product']> | null {
  const entry =
    catalog.find(
      (candidate) =>
        candidate.id === item.catalogItemId &&
        (!item.type || !candidate.type || candidate.type === item.type),
    ) || null;
  return entry?.product || null;
}

function pluralName(name: string): string {
  const words = name.split(' ');
  const last = words.pop()!;
  const plural = /[^aeiou]y$/i.test(last)
    ? last.replace(/y$/i, 'ies')
    : /(s|x|ch|sh)$/i.test(last)
      ? `${last}es`
      : `${last}s`;
  return [...words, plural].join(' ');
}

function framePosition(bbox: number[], distanceMm: number): string {
  const centre = (bbox[0] + bbox[2]) / 2;
  const horizontal = centre < 1 / 3 ? 'left' : centre > 2 / 3 ? 'right' : 'centre';
  const depth = distanceMm < 1800 ? 'foreground' : distanceMm < 3600 ? 'middle' : 'background';
  return `${horizontal} ${depth}`;
}

function distanceFrom(
  item: Pick<Furniture, 'cx' | 'cy'>,
  camera: RenderCamera | null | undefined,
): number {
  const [x, y] = camera?.positionMm || [0, 0];
  return Math.hypot(item.cx - x, item.cy - y);
}

function describeItem(
  item: Furniture,
  catalog: CatalogItem[],
  seen: Observed | undefined,
  camera: RenderCamera | null | undefined,
): ItemFact {
  const product = productFor(item, catalog);
  const name = String(item.name || item.type || 'object').trim();
  const series = product?.series && !name.includes(product.series) ? ` ${product.series}` : '';
  const brand = product
    ? ` (${product.brand}${series}${product.variant ? `, ${product.variant}` : ''})`
    : '';
  const planHex = hexOf(item.color);
  const sampledHex = seen?.sampledHex || null;
  const colorHex = planHex || sampledHex;
  const color = colorHex ? colorName(colorHex) : '';
  const colorCheck =
    planHex && sampledHex && colorsDiffer(planHex, sampledHex)
      ? 'sampled colour differs in hue'
      : undefined;
  return {
    id: String(item.id),
    type: item.type,
    ...(kindByType[item.type] ? { kind: kindByType[item.type] } : {}),
    name,
    ...(product
      ? { brand: product.brand, series: product.series, variant: product.variant || undefined }
      : {}),
    ...(color ? { color, colorHex, ...(planHex ? {} : { colorSource: 'sample' as const }) } : {}),
    ...(colorCheck ? { colorCheck } : {}),
    sizeMm: [item.w, item.d, ...(Number(item.h) > 0 ? [item.h] : [])].map((value) =>
      Math.round(Number(value) || 0),
    ),
    ...(seen?.bbox ? { position: framePosition(seen.bbox, distanceFrom(item, camera)) } : {}),
    ...(seen?.partial ? { partial: true } : {}),
    share: seen?.share || 0,
    area: (item.w || 0) * (item.d || 0),
    brandText: brand,
    box: seen?.bbox,
    distance: distanceFrom(item, camera),
  };
}

function groupItems(entries: ItemFact[]): RenderItem[] {
  const groups = new Map<string, ItemFact[]>();
  for (const entry of entries) {
    const key = JSON.stringify([entry.type, entry.name, entry.brand, entry.color, entry.sizeMm]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(entry);
  }
  return [...groups.values()]
    .map((members) => {
      const first = members[0];
      const count = members.length;
      const boxes = members.map((member) => member.box).filter(Boolean) as number[][];
      const union = boxes.length
        ? [
            Math.min(...boxes.map((box) => box[0])),
            Math.min(...boxes.map((box) => box[1])),
            Math.max(...boxes.map((box) => box[2])),
            Math.max(...boxes.map((box) => box[3])),
          ]
        : null;
      const distance = members.reduce((sum, member) => sum + member.distance, 0) / count;
      const label = count > 1 ? `${count} ${pluralName(first.name)}` : first.name;
      const colorText = first.color
        ? `, ${first.color}${first.colorHex ? ` (${first.colorHex})` : ''}`
        : '';
      const colorCheck = members.find((member) => member.colorCheck)?.colorCheck;
      const share = members.reduce((sum, member) => sum + member.share, 0);
      const entry = {
        id: first.id,
        ids: members.map((member) => member.id),
        type: first.type,
        ...(first.kind ? { kind: first.kind } : {}),
        name: first.name,
        count,
        label,
        ...(first.brand
          ? { brand: first.brand, series: first.series, variant: first.variant }
          : {}),
        ...(first.color ? { color: first.color, colorHex: first.colorHex } : {}),
        ...(first.colorSource ? { colorSource: first.colorSource } : {}),
        ...(colorCheck ? { colorCheck } : {}),
        sizeMm: first.sizeMm,
        ...(union ? { position: framePosition(union, distance) } : {}),
        ...(members.some((member) => member.partial) ? { partial: true } : {}),
        ...(share ? { share: Math.round(share * 1000) / 1000 } : {}),
        ...(first.under?.length ? { under: first.under } : {}),
        text: `${label}${first.brandText}${colorText}`,
        area: first.area * count,
      };
      if (!entry.position) delete entry.position;
      return entry;
    })
    .sort((a, b) => (b.share || 0) - (a.share || 0) || b.area - a.area)
    .map(({ area, ...item }) => item);
}

export function pickRenderRoom(
  project: Project,
  {
    levelId,
    roomId,
    selectedRoomId,
  }: { levelId?: string; roomId?: string; selectedRoomId?: string | null } = {},
): ProjectRoom | null {
  const level = levelId || activeLevelId(project);
  const all = projectRooms(levelProject(project, level));
  const rooms = all.filter((room) => room.settings.counted !== false);
  const area = (room: ProjectRoom): number =>
    Math.abs(
      room.poly.reduce((sum, [x, y], i) => {
        const [nx, ny] = room.poly[(i + 1) % room.poly.length];
        return sum + x * ny - nx * y;
      }, 0) / 2,
    );
  return (
    all.find((room) => room.id === roomId) ||
    all.find((room) => room.id === selectedRoomId) ||
    rooms.sort((a, b) => area(b) - area(a))[0] ||
    null
  );
}

export function buildRenderBrief(
  project: Project,
  {
    levelId,
    roomId,
    visibleIds,
    observed,
    camera,
    materials = {},
    catalog = [],
  }: RenderBriefOptions = {},
): RenderBrief {
  const level = levelId || activeLevelId(project);
  const floor = levelProject(project, level);
  const fact = roomId ? roomFacts(project, { levelId: level, roomId })[0] || null : null;
  const seen = new Map<string, Observed>(
    (Array.isArray(observed) ? observed : []).map((entry): [string, Observed] => [
      String(entry.id),
      entry,
    ]),
  );
  const visible = Array.isArray(visibleIds)
    ? new Set(visibleIds.map(String))
    : seen.size
      ? new Set(seen.keys())
      : null;
  const furniture = (floor.furniture || []).filter(
    (item) =>
      !/^(door|window|win)/.test(String(item.type || '')) &&
      !isServicePoint(item) &&
      (visible
        ? visible.has(String(item.id))
        : fact?.objects?.some((object) => object.id === String(item.id))),
  );
  const underOf = (item: Furniture): string[] => {
    const area = itemFootprint(item, 0);
    return furniture
      .filter((other) => other.id !== item.id && !floorCover(other))
      .map((other) => {
        const share = coverShare(area, other);
        return {
          name: String(other.name || other.type || 'object').trim(),
          overlap: share * (other.w || 0) * (other.d || 0),
          share,
        };
      })
      .filter((entry) => entry.share >= 0.05)
      .sort((a, b) => b.overlap - a.overlap)
      .slice(0, 2)
      .map((entry) => entry.name);
  };
  const items = groupItems(
    furniture.map((item): ItemFact => {
      const entry = describeItem(item, catalog, seen.get(String(item.id)), camera || {});
      return floorCover(item) ? { ...entry, under: underOf(item) } : entry;
    }),
  );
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
