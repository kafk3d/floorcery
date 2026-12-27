import type { Furniture } from '../../types/project.ts';

export type DoorGlassFields = Partial<Pick<Furniture, 'glassWidth' | 'glassHeight' | 'glassSill'>>;
export type DoorPane = { left: number; right: number; low: number; high: number };

export const doorGlassDefaults = { glassWidth: 500, glassHeight: 1400, glassSill: 400 } as const;
export const doorGlassLimits = {
  glassWidth: [100, 2000],
  glassHeight: [100, 3000],
  glassSill: [60, 2000],
} as const;
export const placedLeafHeight = 2080;
export const doorGlassKeys = ['glassWidth', 'glassHeight', 'glassSill'] as const;
const rail = 60;
const smallest = 100;

const within = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

export const hasDoorGlass = (door: { type?: string; glazed?: boolean }): boolean =>
  door.type === 'doorglazed' || door.glazed === true;

export function doorPane(width: number, height: number, door: DoorGlassFields = {}): DoorPane {
  const glass = within(
      door.glassWidth ?? doorGlassDefaults.glassWidth,
      smallest,
      Math.max(smallest, width - 2 * rail),
    ),
    low = within(door.glassSill ?? doorGlassDefaults.glassSill, rail, height - rail - smallest),
    high = within(
      low + (door.glassHeight ?? doorGlassDefaults.glassHeight),
      low + smallest,
      height - rail,
    );
  return { left: (width - glass) / 2, right: (width + glass) / 2, low, high };
}

export function doorGlassSize(
  width: number,
  height: number,
  door: DoorGlassFields,
): Required<DoorGlassFields> {
  const { left, right, low, high } = doorPane(width, height, door);
  return { glassWidth: right - left, glassHeight: high - low, glassSill: low };
}
