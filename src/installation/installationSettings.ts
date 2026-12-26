import { z } from 'zod';
import {
  applyServiceProperties,
  centreHeight,
  isServicePoint,
  isWallMounted,
  serviceMounting,
  serviceOptions,
  serviceSpec,
} from '../furniture/models/serviceTypes.ts';
import type { ServiceStandard } from '../furniture/models/serviceTypes.ts';
import type { Furniture } from '../types/project.ts';
import { heightTypes, standardIds } from './standards.ts';
import type { HeightType, StandardId } from './standards.ts';

export const heightLimits = Object.freeze({ min: 40, max: 3000 });
const height = z.number().int().min(heightLimits.min).max(heightLimits.max);
const face = z.enum(serviceOptions.standard as [ServiceStandard, ...ServiceStandard[]]);
const heightsOf = <T extends z.ZodType>(value: T) =>
  z.object({ socket: value, dataoutlet: value, switch: value, sconce: value }).strict();
export const installationSchema = z
  .object({
    heights: heightsOf(height.optional()).optional(),
    socketStandard: face.optional(),
    standards: z
      .array(z.string().regex(/^[a-z0-9-]{1,60}$/))
      .max(20)
      .optional(),
  })
  .passthrough();
export const installationPatchSchema = z
  .object({
    heights: heightsOf(height.nullable().optional())
      .optional()
      .describe(
        'Default centre height in mm for new sockets, data outlets, switches and wall lights. null restores the built-in height.',
      ),
    socketStandard: face
      .nullable()
      .optional()
      .describe('Default face for new sockets and switches: eu, uk or us. null restores eu.'),
    standards: z
      .array(z.enum(standardIds))
      .max(standardIds.length)
      .optional()
      .describe('Standards the user says apply to this home. get_insights reports gaps with them.'),
  })
  .strict();
export type Installation = z.infer<typeof installationSchema>;
export type InstallationPatch = z.infer<typeof installationPatchSchema>;
export type InstallationPreset = {
  country: string;
  heights: Partial<Record<HeightType, number>>;
  socketStandard: ServiceStandard;
  standards: StandardId[];
};

export const installationPresets: readonly InstallationPreset[] = Object.freeze([
  {
    country: 'FR',
    heights: { socket: 300, dataoutlet: 300, switch: 1100 },
    socketStandard: 'eu',
    standards: ['fr-nf-c-15-100', 'fr-accessibility-2015'],
  },
  {
    country: 'GB',
    heights: { socket: 450, dataoutlet: 450, switch: 1050 },
    socketStandard: 'uk',
    standards: ['gb-approved-document-m', 'gb-bs-7671-701'],
  },
  {
    country: 'US',
    heights: { socket: 410, dataoutlet: 410, switch: 1220 },
    socketStandard: 'us',
    standards: ['us-nfpa-70'],
  },
]);
const isHeightType = (type: string | undefined): type is HeightType =>
  heightTypes.includes(type as HeightType);
export const builtInHeight = (type: HeightType): number =>
  centreHeight({ type, ...serviceMounting[type] });
export const defaultHeight = (
  installation: Installation | null | undefined,
  type: HeightType,
): number => installation?.heights?.[type] ?? builtInHeight(type);
const defaultFace = (installation: Installation | null | undefined): ServiceStandard =>
  installation?.socketStandard ?? 'eu';
const hasFace = (item: { type?: string }): boolean =>
  item.type === 'socket' || item.type === 'switch';

export function applyInstallationDefaults(
  item: Furniture,
  installation: Installation | null | undefined,
): Furniture {
  if (!installation || !isServicePoint(item) || !isWallMounted(item)) return item;
  const type = item.type as string;
  const changesFace = hasFace(item) && serviceSpec(item).standard !== defaultFace(installation);
  const target = isHeightType(type) ? installation.heights?.[type] : undefined;
  return applyServiceProperties(item, {
    ...(changesFace ? { standard: defaultFace(installation) } : {}),
    ...(target === undefined ? {} : { mountingHeight: target }),
  });
}
export function patchInstallation(
  current: Installation | undefined,
  patch: InstallationPatch,
): Installation | undefined {
  const next: Installation = { ...current };
  if (patch.heights) {
    const heights = Object.fromEntries(
      Object.entries({ ...current?.heights, ...patch.heights }).filter(
        ([, value]) => typeof value === 'number',
      ),
    );
    if (Object.keys(heights).length) next.heights = heights;
    else delete next.heights;
  }
  if (patch.socketStandard) next.socketStandard = patch.socketStandard;
  else if (patch.socketStandard === null) delete next.socketStandard;
  if (patch.standards?.length) next.standards = [...new Set(patch.standards)];
  else if (patch.standards) delete next.standards;
  return Object.keys(next).length ? next : undefined;
}
export function followInstallation(
  furniture: Furniture[],
  previous: Installation | undefined,
  next: Installation | undefined,
): number {
  let changed = 0;
  for (const item of furniture) {
    if (!isServicePoint(item) || !isWallMounted(item) || !isHeightType(item.type)) continue;
    const from = defaultHeight(previous, item.type),
      to = defaultHeight(next, item.type);
    const moves = from !== to && centreHeight(item) === from;
    const changesFace =
      hasFace(item) &&
      defaultFace(previous) !== defaultFace(next) &&
      serviceSpec(item).standard === defaultFace(previous);
    if (!moves && !changesFace) continue;
    applyServiceProperties(item, {
      ...(changesFace ? { standard: defaultFace(next) } : {}),
      ...(moves ? { mountingHeight: to } : {}),
    });
    changed++;
  }
  return changed;
}
