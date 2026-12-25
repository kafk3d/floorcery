export type BalconyPresetItem = [
  type: string,
  name: string,
  dx: number,
  dy: number,
  width: number,
  depth: number,
];
export type BalconyPreset = { name: string; mat: string; items: BalconyPresetItem[] };
export const balconyPresets: Record<string, BalconyPreset> = {
  balconyutility: {
    name: 'Laundry Balcony',
    mat: 'antislip',
    items: [
      ['washer', 'Washer', -850, -300, 600, 600],
      ['vanity', 'Laundry Sink', 0, -350, 600, 500],
      ['cabinet', 'Balcony storage', 900, -400, 700, 400],
    ],
  },
  balconylounge: {
    name: 'Leisure Balcony',
    mat: 'walnut',
    items: [
      ['roundtable', 'Balcony table', 0, 0, 600, 600],
      ['armchair', 'Outdoor chair', -850, 0, 650, 650],
      ['armchair', 'Outdoor chair', 850, 0, 650, 650],
      ['plant', 'Potted plant', 1050, 450, 400, 400],
    ],
  },
  balconygarden: {
    name: 'Garden Balcony',
    mat: 'wood',
    items: [
      ['plant', 'Large potted plant', -1000, -300, 600, 600],
      ['plant', 'Potted plant', 0, -350, 450, 450],
      ['plant', 'Potted plant', 1000, -350, 450, 450],
      ['bench', 'Outdoor Bench', 200, 400, 1400, 400],
    ],
  },
  roomzone: { name: 'Custom space', mat: 'tile800', items: [] },
};
