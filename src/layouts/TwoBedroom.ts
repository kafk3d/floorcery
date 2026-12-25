import type { Furniture } from '../types/project.ts';
import type { LayoutGeometry, LayoutGuide } from './shared.ts';
import { R, room, entry } from './shared.ts';
import { F } from '../models/furniture.ts';
const geometry: LayoutGeometry = {
  rooms: [
    room('balcony', 'Balcony', 0, 0, 1600, 2700, 'antislip'),
    room('kitchen', 'Kitchen', 1600, 0, 4600, 2700, 'tile600'),
    room('dining', 'Dining Room', 0, 2700, 4600, 5700, 'tile800'),
    room('living', 'Living Room', 0, 5700, 5200, 10000, 'tile800'),
    room('bed2', 'Second Bedroom', 4600, 0, 7000, 4800, 'wood'),
    room('master', 'Master Bedroom', 7000, 0, 10270, 5800, 'wood'),
    room('hall', 'Hallway', 4600, 4800, 7000, 7800, 'tile800'),
    room('bath', 'Guest Bathroom', 5400, 5800, 7000, 7800, 'antislip'),
    room('mbath', 'Master Bath', 7000, 5800, 9000, 7800, 'antislip'),
    room('foyer', 'Entry', 4600, 7800, 6200, 10560, 'tile800'),
  ],
  walls: [
    [1600, 0, 1840, 2700, 'n'],
    [0, 2700, 4600, 2940, 'n'],
    [4600, 0, 4840, 4800, 'n'],
    [7000, 0, 7240, 5800, 'n'],
    [4600, 4800, 7000, 5040, 'n'],
    [7000, 5800, 10270, 6040, 'n'],
    [5400, 5800, 5640, 7800, 'n'],
    [7000, 5800, 7240, 7800, 'n'],
    [9000, 5800, 9240, 7800, 'n'],
    [0, 5700, 5200, 5940, 'n'],
    [4600, 7800, 4840, 10560, 'n'],
  ],
  doors: [
    entry,
    {
      name: 'Bedroom door',
      rect: [4600, 4000, 4840, 4800],
      h: [4600, 4800],
      c: [0, -1],
      o: [1, 0],
      len: 800,
    },
    {
      name: 'Master bedroom door',
      rect: [7000, 5000, 7240, 5800],
      h: [7000, 5800],
      c: [0, -1],
      o: [1, 0],
      len: 800,
    },
    {
      name: 'Guest bathroom door',
      rect: [5400, 5800, 5640, 6600],
      h: [5400, 5800],
      c: [0, 1],
      o: [-1, 0],
      len: 800,
    },
    {
      name: 'Master bathroom door',
      rect: [7000, 5800, 7240, 6600],
      h: [7000, 5800],
      c: [0, 1],
      o: [1, 0],
      len: 800,
    },
  ],
};
export const guide: LayoutGuide = {
  name: '2 Bedrooms',
  title: 'Two bedrooms · Interior design',
  enTitle: '2BR 1LR 2BA · Interior Design',
  note: 'Two bedrooms and two bathrooms with an open living and dining room.',
  en: 'Two bedrooms, one living room and two baths with an open living-dining area.',
};
export function createFurniture(): Furniture[] {
  return [
    F('washer', 'Washer', 500, 650, 600, 600, 0),
    F('counter', 'Kitchen Counter', 2700, 500, 2200, 600, 0),
    F('stove', 'Gas Stove', 3000, 500, 750, 450, 0),
    F('fridge', 'Fridge', 4200, 700, 700, 700, 0),
    F('table', 'Dining Table', 2300, 4100, 1600, 800, 0),
    F('chair', 'Dining Chair', 1400, 4100, 450, 480, 0),
    F('chair', 'Dining Chair', 3200, 4100, 450, 480, 180),
    F('sofa', '3-Seat Sofa', 3400, 7600, 2400, 900, 90, '#b7c4b0'),
    F('coffeetable', 'Coffee Table', 2200, 7600, 1300, 650, 0),
    F('tvstand', 'TV Stand', 500, 7600, 2200, 400, 90),
    F('bed', 'Single Bed', 5800, 2400, 1500, 2000, 0, '#d8c7dc'),
    F('wardrobe', 'Wardrobe', 6800, 2200, 600, 2000, 90),
    F('bed', 'Double Bed', 8550, 2700, 1800, 2000, 0, '#c9d6df'),
    F('wardrobe', 'Wardrobe', 9950, 2800, 600, 2600, 90),
    F('toilet', 'Toilet', 6500, 7000, 400, 700, 0),
    F('vanity', 'Vanity', 5750, 7000, 800, 500, 0),
    F('toilet', 'Toilet', 8400, 7000, 400, 700, 0),
    F('vanity', 'Vanity', 7500, 7000, 800, 500, 0),
  ];
}
export default geometry;
