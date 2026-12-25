import type { LegacyDoor, LegacySlide, LegacyWall, Rect, Furniture } from '../types/project.ts';
import type { CreateFurniture, Layout, LayoutGeometry, LayoutGuide, LayoutRoom } from './shared.ts';
import geometry1, { guide as guide1, createFurniture as furniture1 } from './OneBedroom.ts';
import geometry2, { guide as guide2, createFurniture as furniture2 } from './TwoBedroom.ts';
import geometry3, { guide as guide3, createFurniture as furniture3 } from './ThreeBedroom.ts';
import geometry4, { guide as guide4, createFurniture as furniture4 } from './FourBedroom.ts';
import emptyGeometry, {
  guide as emptyGuide,
  createFurniture as emptyFurniture,
} from './EmptyLayout.ts';

type RawLayout = {
  height?: number;
  walls?: LegacyWall[];
  wins?: Rect[];
  windows?: Rect[];
  doors?: LegacyDoor[];
  slides?: LegacySlide[];
  rooms?: LayoutRoom[];
};
type JsonLayoutFile = RawLayout & {
  architecture?: RawLayout;
  geometry?: RawLayout;
  furniture?: Furniture[];
  guide?: Partial<LayoutGuide>;
};
export type LayoutEntry = Layout & { source?: string };

const jsonModules: Record<string, JsonLayoutFile> = import.meta.glob('./*.json', {
  eager: true,
  import: 'default',
});
const fileNames: Record<string, string> = {
  1: 'OneBedroom.json',
  2: 'TwoBedroom.json',
  3: 'ThreeBedroom.json',
  4: 'FourBedroom.json',
  empty: 'EmptyLayout.json',
};

function readJsonLayout(type: string | number, fallback: Layout): LayoutEntry {
  const fileName = fileNames[type];
  const data = jsonModules[`./${fileName}`];
  if (!data) return fallback;
  const raw = data.architecture || data.geometry || data;
  const windows = raw.windows || raw.wins || [];
  const result = {
    complete: true,
    height: raw.height || fallback.geometry.height,
    walls: raw.walls as LegacyWall[],
    wins: windows,
    doors: raw.doors || [],
    slides: raw.slides || [],
    rooms: raw.rooms as LayoutRoom[],
  };
  if (!Array.isArray(result.walls) || !Array.isArray(result.rooms)) {
    console.error(`Invalid layout JSON: ${fileName}，Using the built-in layout`);
    return fallback;
  }

  const furniture = Array.isArray(data.furniture) ? data.furniture : fallback.createFurniture();
  return {
    geometry: result,
    guide: { ...fallback.guide, ...(data.guide || {}) },
    createFurniture: () => structuredClone(furniture),
    source: fileName,
  };
}

export const layouts: Record<string, LayoutEntry> = {
  1: { geometry: geometry1, guide: guide1, createFurniture: furniture1 },
  2: { geometry: geometry2, guide: guide2, createFurniture: furniture2 },
  3: { geometry: geometry3, guide: guide3, createFurniture: furniture3 },
  4: { geometry: geometry4, guide: guide4, createFurniture: furniture4 },
};
layouts.empty = { geometry: emptyGeometry, guide: emptyGuide, createFurniture: emptyFurniture };
for (const type of Object.keys(layouts)) {
  layouts[type] = readJsonLayout(type, layouts[type]);
}

export const LAYOUT_GUIDES: Record<string, LayoutGuide> = Object.fromEntries(
  Object.entries(layouts).map(([id, layout]) => [id, layout.guide]),
);
export const layoutFurniture = (type: string | number): Furniture[] =>
  layouts[type].createFurniture();
