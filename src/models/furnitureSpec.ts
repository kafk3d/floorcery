import {
  isWindow,
  isStandardWindow,
  windowSpec,
  sashHinges,
  sashSides,
  supportsSashSwing,
} from '../architecture/core/windowSpec.ts';
import {
  doorGlassKeys,
  doorGlassLimits,
  doorGlassSize,
  hasDoorGlass,
  placedLeafHeight,
} from '../architecture/core/doorGlass.ts';
import { isSwingDoor } from '../architecture/core/walkOpenings.ts';
import { isSizePreset } from '../data/furnitureSizePresets.ts';
import {
  serviceMounting,
  servicePropertyFields,
  applyServiceProperties,
  isServicePoint,
} from '../furniture/models/serviceTypes.ts';
import {
  applyStairProperties,
  isStair,
  stairPropertyFields,
} from '../furniture/models/stairSpec.ts';
import type { StairContext, StairPropertyContext } from '../furniture/models/stairSpec.ts';
import type { ServiceType } from '../furniture/models/serviceTypes.ts';
import type { NumberField, PropertyField, SelectField, ToggleField } from '../types/fields.ts';
import type { Furniture, FurniturePatch } from '../types/project.ts';

export const heightDefaults: Record<string, number> = {
  patiodiningset: 900,
  sunlounger: 850,
  parasol: 2500,
  barbecue: 1150,
  largeplanter: 1100,
  hammock: 1200,
  outdoorsofa: 800,
  bunkbed: 1800,
  toddlerbed: 600,
  changingtable: 1000,
  highchair: 1000,
  toystorage: 750,
  playtent: 1500,
  exercisebike: 1250,
  rowingmachine: 1000,
  powerrack: 2200,
  weightbench: 450,
  dumbbellrack: 850,
  yogamat: 8,
  dogbed: 200,
  dogcrate: 750,
  cattree: 1500,
  aquarium: 1300,
  standingdesk: 1100,
  filingcabinet: 1300,
  printercabinet: 950,
  ironingboard: 900,
  dryingrack: 1050,
  clothesrack: 1700,
  ivytrellis: 1100,

  grandpiano: 1020,
  digitalpiano: 780,
  synthesizer: 950,
  drumkit: 1250,
  electronicdrums: 1150,
  electricguitar: 1100,
  acousticguitar: 1150,
  guitaramplifier: 550,
  djtable: 1050,
  musicstand: 1400,
  studiodesk: 1250,
  pooltable: 800,
  tabletennis: 913,
  foosball: 900,
  arcade: 1750,

  chair: 900,
  bookshelf: 1800,
  bed: 1050,
  sofa: 850,
  cornersofa: 850,
  vanity: 850,
  washer: 850,
  dryer: 850,
  dishwasher: 850,
  bench: 850,
  freezer: 1860,
  chestfreezer: 850,
  microwave: 280,
  oven: 600,
  cooktop: 50,
  extractor: 700,
  laundrytower: 1700,
  basecabinet: 860,
  uppercabinet: 720,
  tallcabinet: 2200,
  ottoman: 450,
  console: 800,
  shelfunit: 1800,
  showertray: 60,
  bathscreen: 2000,
  desk: 745,
  table: 750,
  roundtable: 750,
  nightstand: 500,
  wardrobe: 2200,
  cabinet: 850,
  shoecab: 1000,
  counter: 860,
  radiator: 600,
  wallglass: 2400,
  fridge: 1800,
  ovencol: 2100,
  accesspanel: 400,
  pipe: 2800,
  ...Object.fromEntries(Object.entries(serviceMounting).map(([type, value]) => [type, value.h])),
};
export const maxFrontClearance = 10000;
export const hasApplianceClearance = (item: Pick<Furniture, 'type'> | undefined): boolean =>
  item?.type === 'dishwasher' || item?.type === 'fridge';
export const hasDrawerClearance = (
  item: Pick<Furniture, 'type' | 'drawers'> | undefined,
): boolean => item?.type === 'basecabinet' && item.drawers === true;
export const hasOpeningClearance = (
  item: Pick<Furniture, 'type' | 'drawers'> | undefined,
): boolean => hasApplianceClearance(item) || hasDrawerClearance(item) || supportsSashSwing(item);
const minimumHeights: Record<string, number> = {
  ...Object.fromEntries(Object.keys(serviceMounting).map((type) => [type, 5])),
  yogamat: 5,
  rug: 5,
  desk: 200,
  table: 200,
  roundtable: 200,
  nightstand: 200,
  wardrobe: 300,
  cabinet: 400,
  shoecab: 300,
  counter: 400,
  fridge: 1200,
  ovencol: 2000,
};
const propertyLabel = (name: string): string =>
  `ui.property.${name.replace(/[A-Z]/g, (letter) => '.' + letter.toLowerCase())}`;
const field = (
  key: string,
  min: number,
  max: number,
  value: number | undefined,
  label: string = key,
  step: number = 10,
): NumberField => ({
  key,
  min,
  max,
  value: Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value as number))) : min,
  step,
  label: propertyLabel(label),
  type: 'number',
});
const toggle = (key: string, value: boolean): ToggleField => ({
  key,
  value,
  label: propertyLabel(key),
  type: 'boolean',
});
const choice = (
  key: string,
  label: string,
  values: readonly string[],
  value: string | undefined,
): SelectField => ({
  key,
  label,
  value: values.includes(value as string) ? (value as string) : values[0],
  type: 'select',
  enhance: true,
  options: values.map((value) => ({ value, label: `${label}.${value}` })),
});

export function furnitureHeight(
  f: Pick<Furniture, 'h' | 'type' | 'representationId'>,
  fallback: number = heightDefaults[f.type] ?? 800,
): number {
  const min = f.representationId?.endsWith(':mesh-v1') ? 50 : (minimumHeights[f.type] ?? 50);
  return Number.isFinite(f.h) && (f.h as number) >= min ? Math.min(6000, f.h as number) : fallback;
}
export function furniturePropertyFields(
  f: Furniture,
  { ceilingHeight = 2800, levels }: StairPropertyContext = {},
): PropertyField[] {
  const fields: PropertyField[] = [];
  const bundledMesh = f.representationId?.endsWith(':mesh-v1');
  const sizePreset = isSizePreset(f.catalogItemId);
  if (isWindow(f)) {
    const spec = windowSpec(f);
    fields.push(
      field('sillHeight', 0, 5000, spec.sill),
      field('windowHeight', 100, 6000, spec.height),
    );
    if (isStandardWindow(f))
      fields.push(
        field('sections', 1, 12, spec.sections, 'sections', 1),
        field('sillProjection', 0, 1500, f.sillProjection ?? 0),
        field('sillThickness', 5, 200, f.sillThickness ?? 30, 'sillThickness', 5),
        field('sillExtend', 0, 500, f.sillExtend ?? 0),
      );
    if (supportsSashSwing(f)) {
      fields.push(choice('sashHinge', 'ui.sash.hinge', sashHinges, f.sashHinge));
      if (f.sashHinge && f.sashHinge !== 'unspecified')
        fields.push(choice('sashSide', 'ui.sash.side', sashSides, f.sashSide), {
          ...field('sashWidth', 0, maxFrontClearance, f.sashWidth, 'sashWidth', 1),
          value: f.sashWidth || '',
        });
    }
  }
  if (bundledMesh || sizePreset || Object.hasOwn(heightDefaults, f.type))
    fields.push(
      field(
        'h',
        bundledMesh ? 50 : (minimumHeights[f.type] ?? 50),
        6000,
        furnitureHeight(f, f.type === 'pipe' ? ceilingHeight : undefined),
        'height',
      ),
    );
  if (
    bundledMesh ||
    [
      'pipe',
      'radiator',
      'accesspanel',
      'uppercabinet',
      'microwave',
      'oven',
      'cooktop',
      'extractor',
      'bathscreen',
    ].includes(f.type) ||
    Object.hasOwn(serviceMounting, f.type)
  )
    fields.push(
      field(
        'elev',
        0,
        6000,
        f.elev ??
          (bundledMesh
            ? 0
            : Object.hasOwn(serviceMounting, f.type)
              ? serviceMounting[f.type as ServiceType].ceiling
                ? Math.max(0, ceilingHeight - serviceMounting[f.type as ServiceType].h)
                : serviceMounting[f.type as ServiceType].elev
              : f.type === 'radiator'
                ? 150
                : f.type === 'accesspanel'
                  ? 300
                  : ['uppercabinet', 'extractor'].includes(f.type)
                    ? 1400
                    : ['microwave', 'cooktop'].includes(f.type)
                      ? 860
                      : f.type === 'oven'
                        ? 100
                        : f.type === 'bathscreen'
                          ? 0
                          : 200),
      ),
    );
  if (f.type === 'pipe')
    fields.push(
      field('count', 1, 8, f.count ?? 2, 'count', 1),
      toggle('vertical', f.vertical !== false),
    );
  if (isSwingDoor(f)) fields.push(toggle('startsClosed', f.startsClosed === true));
  if (hasDoorGlass(f)) {
    const shown = doorGlassSize(f.w, placedLeafHeight, f);
    for (const key of doorGlassKeys) {
      const [min, max] = doorGlassLimits[key];
      fields.push(field(key, min, max, shown[key]));
    }
  }
  if (f.type === 'basecabinet') fields.push(toggle('drawers', f.drawers === true));
  if (hasApplianceClearance(f) || hasDrawerClearance(f))
    fields.push({
      ...field('frontClearance', 0, maxFrontClearance, f.frontClearance, 'frontClearance', 1),
      value: f.frontClearance || '',
      ...(hasDrawerClearance(f) ? { label: 'ui.clearance.drawer.extension' } : {}),
    });
  if (f.type === 'fridge') fields.push(toggle('integrated', f.integrated === true));
  if (f.type === 'shower') fields.push(toggle('enclosure', f.enclosure !== false));
  if (f.type === 'stove') fields.push(toggle('hood', f.hood !== false));
  if (f.type === 'counter')
    fields.push(
      toggle('uppers', f.uppers !== false),
      toggle('fixtures', f.fixtures !== false),
      toggle('handles', f.handles !== false),
      {
        key: 'topColor',
        type: 'color',
        label: 'ui.property.top.color',
        value: f.topColor || '#f8f8f7',
      },
    );
  if (isServicePoint(f)) {
    const service = servicePropertyFields(f);
    if (service.some((field) => field.key === 'mountingHeight'))
      for (const field of fields) if (field.key === 'elev') field.hidden = true;
    fields.push(...service);
  }
  if (isStair(f)) fields.push(...stairPropertyFields(f, { ceilingHeight, levels }));
  if (f.type === 'pipe')
    for (const field of fields) {
      if (field.key === 'h') field.hidden = f.vertical === false;
      if (field.key === 'elev') field.hidden = f.vertical !== false;
    }
  return fields;
}
export function elevationRange(
  f: Furniture,
  ceilingHeight: number = 2800,
): { value: number; max: number } | null {
  const elevation = furniturePropertyFields(f, { ceilingHeight }).find(({ key }) => key === 'elev');
  if (elevation?.type !== 'number' || (elevation.hidden && !isServicePoint(f))) return null;
  const value = Number(elevation.value),
    height = isServicePoint(f)
      ? f.h || serviceMounting[f.type as ServiceType].h
      : furnitureHeight(f);
  return { value, max: Math.max(value, Math.min(elevation.max, ceilingHeight - height)) };
}
export function validateFurnitureProperties(f: Furniture, patch: FurniturePatch): void {
  const fields = new Map<string, PropertyField>(
    [...furniturePropertyFields({ ...f, ...patch }), ...furniturePropertyFields(f)].map(
      (field): [string, PropertyField] => [field.key, field],
    ),
  );
  const base = new Set<string>(['name', 'cx', 'cy', 'w', 'd', 'rot', 'color', 'frameColor']);
  for (const [key, value] of Object.entries(patch)) {
    if (base.has(key)) continue;
    const field = fields.get(key);
    if (!field) throw new RangeError(`Property ${key} is not available for ${f.type}.`);
    if (
      field.type === 'number' &&
      (!Number.isFinite(value) ||
        !Number.isInteger(value) ||
        (value as number) < field.min ||
        (value as number) > field.max)
    )
      throw new RangeError(`Property ${key} must be an integer from ${field.min} to ${field.max}.`);
    if (field.type === 'boolean' && typeof value !== 'boolean')
      throw new TypeError(`Property ${key} must be a boolean.`);
    if (field.type === 'action' && value !== true)
      throw new TypeError(`Property ${key} must be true.`);
    if (field.type === 'readout') throw new RangeError(`Property ${key} is read-only.`);
    if (field.type === 'color' && !/^#[0-9a-f]{6}$/i.test(value as string))
      throw new TypeError(`Property ${key} must be a hex color.`);
    if (field.type === 'select' && !field.options.some((option) => option.value === value))
      throw new TypeError(
        `Property ${key} must be one of ${field.options.map((option) => option.value).join(', ')}.`,
      );
  }
}

export function applyFurnitureProperties(
  f: Furniture,
  patch: FurniturePatch,
  context: StairContext = {},
): Furniture | undefined {
  validateFurnitureProperties(f, patch);
  if (isStair(f)) return applyStairProperties(f, patch, context);
  if (isServicePoint(f as Furniture)) return applyServiceProperties(f, patch, context);
  if (isWindow(f) && ('sillHeight' in patch || 'windowHeight' in patch)) {
    const spec = windowSpec(f);
    f.sillHeight = spec.sill;
    f.windowHeight = spec.height;
  }
  Object.assign(f, patch);
  if (patch.frontClearance === 0) delete f.frontClearance;
  if (patch.sashWidth === 0) delete f.sashWidth;
}
