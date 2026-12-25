import type { CreateFurniture, LayoutGeometry, LayoutGuide } from './shared.ts';
import { room } from './shared.ts';

export const guide: LayoutGuide = {
  name: 'Blank Layout',
  title: 'Custom layout · Interior design',
  enTitle: 'Custom floor plan',
  note: 'Set dimensions, then add walls, openings, rooms and balconies from the library.',
  en: 'Set dimensions, then add walls, openings, rooms and balconies.',
};
export function createEmptyGeometry(width: number = 8000, depth: number = 6000): LayoutGeometry {
  const t = 180;
  return {
    complete: true,
    rooms: [room('space', 'Open Space', 0, 0, width, depth, 'tile800')],
    walls: [
      [0, -t, width, 0, 'e'],
      [-t, -t, 0, depth + t, 'e'],
      [width, -t, width + t, depth + t, 'e'],
      [0, depth, width, depth + t, 'e'],
    ],
    wins: [],
    doors: [],
    slides: [],
  };
}
export const createFurniture: CreateFurniture = () => [];
export default createEmptyGeometry();
