import type {
  Furniture,
  LegacyDoor,
  LegacySlide,
  LegacyWall,
  Pair,
  Polygon,
  Rect,
  Room,
} from '../types/project.ts';

export type LayoutRoom = Room;
export type LayoutGeometry = {
  ceilingHeight?: number;
  complete?: boolean;
  height?: number;
  rooms: LayoutRoom[];
  walls: LegacyWall[];
  wins?: Rect[];
  doors?: LegacyDoor[];
  slides?: LegacySlide[];
};
export type LayoutGuide = {
  name: string;
  title: string;
  enTitle: string;
  note: string;
  en: string;
};
export type CreateFurniture = () => Furniture[];
export type Layout = {
  geometry: LayoutGeometry;
  guide: LayoutGuide;
  createFurniture: CreateFurniture;
};

export const R = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
export const room = (
  id: string,
  name: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  mat: string,
): Room => ({
  id,
  name,
  poly: R(x0, y0, x1, y1),
  mat,
  at: [(x0 + x1) / 2, (y0 + y1) / 2] as Pair,
});
export const shell = (entryRect: Rect, height: number = 10560): LegacyWall[] => {
  const [entryX0, , ,] = entryRect,
    entryX1 = entryRect[2];
  return [
    [0, -240, 10270, 0, 'e'],
    [-240, 0, 0, height, 'e'],
    [10270, 0, 10510, height, 'e'],
    [0, height, entryX0, height + 240, 'e'],
    [entryX1, height, 10270, height + 240, 'e'],
  ];
};
export const entry: LegacyDoor = {
  name: 'Entrance Door',
  rect: [4300, 10320, 5200, 10560],
  h: [4300, 10560],
  c: [0, -1],
  o: [1, 0],
  len: 900,
  entry: true,
};
