import type { Furniture } from '../types/project.ts';
import type { LayoutGeometry, LayoutGuide } from './shared.ts';
import { R, room, entry } from './shared.ts';
import { F } from '../models/furniture.ts';
const geometry: LayoutGeometry = {
  rooms: [
    room('bed1', 'Bedroom 1', 1800, 0, 4300, 3000, 'wood'),
    room('bed2', 'Bedroom 2', 4300, 0, 7000, 3000, 'wood'),
    room('bed3', 'Bedroom 3', 7000, 0, 10270, 3000, 'wood'),
    room('master', 'Master Bedroom', 0, 3000, 3300, 7000, 'wood'),
    room('mbath', 'Master Bath', 0, 7000, 3300, 8500, 'antislip'),
    room('living', 'Living Room', 3300, 3000, 6500, 8500, 'tile800'),
    room('dining', 'Dining Room', 6500, 4500, 8000, 8500, 'tile800'),
    room('bath', 'Guest Bathroom', 8000, 3000, 10270, 4500, 'antislip'),
    room('kitchen', 'Kitchen', 8000, 4500, 10270, 8500, 'tile600'),
    room('balcony', 'Balcony', 8000, 8500, 10270, 10560, 'antislip'),
    room('foyer', 'Entry', 4000, 8500, 5500, 10560, 'tile800'),
  ],
  walls: [
    [1800, 0, 2040, 3000, 'n'],
    [4300, 0, 4540, 3000, 'n'],
    [7000, 0, 7240, 3000, 'n'],
    [0, 3000, 10270, 3240, 'n'],
    [3300, 3000, 3540, 8500, 'n'],
    [0, 7000, 3300, 7240, 'n'],
    [6500, 4500, 6740, 8500, 'n'],
    [8000, 3000, 8240, 10560, 'n'],
    [8000, 4500, 10270, 4740, 'n'],
    [8000, 8500, 10270, 8740, 'n'],
    [4000, 8500, 4240, 10560, 'n'],
  ],
  doors: [
    entry,
    {
      name: 'Bedroom door',
      rect: [3300, 3000, 4200, 3240],
      h: [3300, 3000],
      c: [1, 0],
      o: [0, 1],
      len: 900,
    },
    {
      name: 'Bedroom door',
      rect: [5600, 3000, 6500, 3240],
      h: [5600, 3000],
      c: [1, 0],
      o: [0, 1],
      len: 900,
    },
    {
      name: 'Bedroom door',
      rect: [7800, 3000, 8000, 3900],
      h: [8000, 3000],
      c: [0, 1],
      o: [-1, 0],
      len: 900,
    },
    {
      name: 'Master bedroom door',
      rect: [3300, 4200, 3540, 5100],
      h: [3300, 4200],
      c: [0, 1],
      o: [-1, 0],
      len: 900,
    },
    {
      name: 'Guest bathroom door',
      rect: [8000, 3600, 8240, 4400],
      h: [8000, 3600],
      c: [0, 1],
      o: [-1, 0],
      len: 800,
    },
    {
      name: 'Kitchen door',
      rect: [8000, 5000, 8240, 5900],
      h: [8000, 5000],
      c: [0, 1],
      o: [-1, 0],
      len: 900,
    },
  ],
};
export const guide: LayoutGuide = {
  name: '4 Bedrooms',
  title: 'Four bedrooms · Interior design',
  enTitle: '4BR 2LR 2BA · Interior Design',
  note: 'Four bedrooms and two bathrooms. Check daylight, exits and structural walls before adding partitions.',
  en: 'Four bedrooms, two living areas and two baths; confirm daylight, egress and structural walls before adding partitions.',
};
export function createFurniture(): Furniture[] {
  return [
    F('bed', 'Single Bed', 3000, 1500, 1200, 2000, 0, '#e8d5b5'),
    F('bed', 'Single Bed', 5600, 1500, 1200, 2000, 0, '#d8c7dc'),
    F('bed', 'Single Bed', 8600, 1500, 1200, 2000, 0, '#e8d5b5'),
    F('bed', 'Double Bed', 1700, 4900, 1800, 2000, 0, '#c9d6df'),
    F('wardrobe', 'Wardrobe', 3100, 4900, 600, 2600, 90),
    F('cornersofa', 'Corner Sofa', 5000, 5900, 2600, 1600, 90, '#b7c4b0'),
    F('coffeetable', 'Coffee Table', 4300, 6200, 1300, 650, 0, '#e8dccb'),
    F('tvstand', 'TV Stand', 3500, 4300, 2200, 400, 90),
    F('table', '6-Seat Dining Table', 7200, 6500, 1800, 900, 90, '#d8c2a2'),
    F('chair', 'Dining Chair', 6500, 6500, 450, 480, 90),
    F('chair', 'Dining Chair', 7900, 6500, 450, 480, 270),
    F('counter', 'Kitchen Counter', 9500, 6000, 2200, 600, 90),
    F('stove', 'Gas Stove', 9500, 7000, 750, 450, 90),
    F('fridge', 'Fridge', 9800, 5200, 700, 700, 0),
    F('toilet', 'Toilet', 9100, 4150, 400, 700, 180),
    F('vanity', 'Vanity', 8300, 3700, 800, 500, 0),
    F('toilet', 'Toilet', 900, 7600, 400, 700, 0),
    F('washer', 'Washer', 8700, 9400, 600, 600, 0),
  ];
}
export default geometry;
