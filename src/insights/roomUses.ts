export const roomUses = [
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'toilet',
  'hallway',
  'entry',
  'dining',
  'office',
  'storage',
  'laundry',
  'balcony',
  'other',
] as const;
export type RoomUse = (typeof roomUses)[number];
