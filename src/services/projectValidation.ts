import type { Floor, Level, Project, Wall } from '../types/project.ts';
import { isStair, syncStair } from '../furniture/models/stairSpec.ts';
import { baselineSchema } from '../architecture/core/phases.ts';
import { workPlanSettingsSchema } from '../estimates/workPlan.ts';
import { z } from 'zod';
import { areaMeasurementLimit, validPlanPolygon } from '../editor/planPolygons.ts';
import { projectFinishesSchema } from '../materials/projectFinishes.ts';
import { createProjectQuote } from '../estimates/quoteEngine.ts';
import {
  projectAttachmentsSchema,
  projectNotesSchema,
  sanitizeNotes,
} from '../homeRecord/notes.ts';
import {
  checkSystems,
  sanitizeSystems,
  systemIdPattern,
  systemsSchema,
} from '../furniture/models/serviceSystems.ts';
import { estimateSettingsSchema, savedQuoteSchema, identifier } from '../catalog/contracts.ts';
import { installationSchema } from '../installation/installationSettings.ts';
import { layoutPatterns } from '../catalog/flooring.ts';
import {
  activeLevelId,
  hasLevels,
  levelProjects,
  maxLevels,
  slabLimits,
} from '../architecture/core/levels.ts';
import { projectBidsSchema, sanitizeBids } from '../estimates/bids.ts';
import { maxFrontClearance } from '../models/furnitureSpec.ts';
import { sashHinges, sashSides } from '../architecture/core/windowSpec.ts';
import {
  coordinate,
  point,
  pair,
  areaMeasurementsSchema,
  doorGlassFields,
  wallSchema,
  roomSchema,
  projectWalls,
} from '../editor/projectGeometry.ts';
const rectangle = z.tuple([coordinate, coordinate, coordinate, coordinate]);
const segment = wallSchema.passthrough();
export const architectureSchema = z
  .object({
    version: z.number().int().optional(),
    ceilingHeight: z.number().finite().min(1000).max(10000).optional(),
    walls: z
      .array(
        z.union([
          rectangle,
          z.tuple([
            coordinate,
            coordinate,
            coordinate,
            coordinate,
            z.enum(['b', 'e', 'n', 'low', 'railing']),
          ]),
        ]),
      )
      .max(10000)
      .optional(),
    wallSegments: z.array(segment).max(10000).optional(),
    angledWalls: z.array(segment).max(10000).optional(),
    windows: z.array(rectangle).max(10000).optional(),
    doors: z
      .array(
        z
          .object({
            rect: rectangle,
            h: pair,
            c: pair,
            o: pair,
            len: z.number().finite().positive().max(100000),
            height: z
              .number()
              .finite()
              .min(1000)
              .max(10000)
              .optional()
              .describe(
                'Opening height in mm, 2100 by default. Use the ceiling height for a full-height door.',
              ),
            startsClosed: z
              .boolean()
              .optional()
              .describe(
                'true starts the door closed in 3D, false open. By default it starts as the plan draws it, usually open.',
              ),
            glazed: z
              .boolean()
              .optional()
              .describe('true puts a pane of glass in the leaf, sized by the glass fields.'),
            ...doorGlassFields,
          })
          .passthrough(),
      )
      .max(10000)
      .optional(),
    slides: z
      .array(z.object({ rect: rectangle, v: z.boolean().optional() }).passthrough())
      .max(10000)
      .optional(),
    rooms: z.array(roomSchema.passthrough()).max(1000).optional(),
  })
  .passthrough();
const finite = z.number().finite().min(-1000000).max(1000000);
export const safeIdPattern = /^[^<>"'&`\\]{1,120}$/;
export const safeColorPattern =
  /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+\s*)?\))$/i;
const materialPattern = /^[a-zA-Z0-9:_-]{1,120}$/;
const levelIdPattern = /^[a-zA-Z0-9:_-]{1,60}$/;
export type UnvalidatedFloor = Partial<Floor>;
export type UnvalidatedProject = Partial<Project>;

const isColorKey = (key: string): boolean => key === 'color' || key.endsWith('Color');
const safeId = z
  .string()
  .min(1)
  .max(120)
  .regex(safeIdPattern, 'IDs cannot contain markup characters.');
const numericFields = ['cx', 'cy', 'w', 'd', 'rot', 'h', 'elev'];
function sanitizeFloor(floor: UnvalidatedFloor, used: Set<string>): void {
  if (Array.isArray(floor.furniture))
    floor.furniture = floor.furniture.filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        ['cx', 'cy', 'w', 'd'].every((key) =>
          Number.isFinite(Number((item as Record<string, unknown>)[key])),
        ),
    );
  for (const item of floor.furniture || []) {
    for (const key of numericFields)
      if (key in item) {
        const value = Number((item as Record<string, unknown>)[key]);
        if (Number.isFinite(value)) (item as Record<string, unknown>)[key] = value;
        else delete (item as Record<string, unknown>)[key];
      }
    if (isStair(item)) syncStair(item);
    let next = String(item.id ?? '');
    if (!safeIdPattern.test(next)) next = next.replace(/[<>"'&`\\]/g, '_').slice(0, 120) || 'f';
    let unique = next;
    for (let index = 2; used.has(unique); index++) unique = `${next.slice(0, 110)}-${index}`;
    used.add(unique);
    item.id = unique;
    for (const [key, value] of Object.entries(item as Record<string, unknown>))
      if (isColorKey(key) && (typeof value !== 'string' || !safeColorPattern.test(value)))
        delete (item as Record<string, unknown>)[key];
  }
  for (const room of Object.values(floor.rooms || {}))
    if (room && typeof room.mat === 'string' && !materialPattern.test(room.mat)) room.mat = 'wood';
  for (const measure of floor.measures || [])
    if (measure && 'label' in measure && !Number.isFinite(measure.label)) delete measure.label;
  if (Array.isArray(floor.areaMeasurements)) {
    floor.areaMeasurements = floor.areaMeasurements
      .slice(0, areaMeasurementLimit)
      .filter(validPlanPolygon);
  } else delete floor.areaMeasurements;
}
function sanitizeLevels(project: UnvalidatedProject): void {
  if (!Array.isArray(project.levels) || !project.levels.length) {
    delete project.levels;
    delete project.activeLevelId;
    return;
  }
  const seen = new Set<string>();
  project.levels = project.levels
    .filter(
      (level) =>
        level &&
        typeof level === 'object' &&
        levelIdPattern.test(level.id) &&
        !seen.has(level.id) &&
        seen.add(level.id),
    )
    .slice(0, maxLevels);
  if (!project.levels.length) {
    delete project.levels;
    delete project.activeLevelId;
    return;
  }
  project.activeLevelId = activeLevelId(project as Project);
  for (const level of project.levels) {
    if (level.id === project.activeLevelId) delete level.content;
    else if (!level.content || typeof level.content !== 'object')
      level.content = { furniture: [], rooms: {} };
    else {
      if (!Array.isArray(level.content.furniture)) level.content.furniture = [];
      if (!level.content.rooms || typeof level.content.rooms !== 'object') level.content.rooms = {};
    }
  }
  if (project.levels.filter((level) => 'elevation' in level).length > 1)
    for (const level of project.levels.slice(1)) delete level.elevation;
}
export function sanitizeProjectStrings(project: UnvalidatedProject): UnvalidatedProject {
  sanitizeLevels(project);
  const used = new Set<string>();
  sanitizeFloor(project, used);
  for (const level of project.levels || []) if (level.content) sanitizeFloor(level.content, used);
  sanitizeNotes(project);
  sanitizeSystems(project);
  sanitizeBids(project);
  return project;
}
const furniture = z
  .object({
    id: safeId,
    type: z.string().min(1).max(80),
    name: z.string().max(200).optional(),
    cx: finite,
    cy: finite,
    w: z.number().finite().positive().max(100000),
    d: z.number().finite().positive().max(100000),
    rot: finite.optional(),
    catalogItemId: identifier.optional(),
    catalogVersion: z.number().int().positive().optional(),
    representationId: identifier.optional(),
    system: z.string().regex(systemIdPattern).optional(),
    frontClearance: z.number().int().min(0).max(maxFrontClearance).optional(),
    sashHinge: z.enum(sashHinges).optional(),
    sashSide: z.enum(sashSides).optional(),
    sashWidth: z.number().int().min(0).max(maxFrontClearance).optional(),
    startsClosed: z.boolean().optional(),
    ...doorGlassFields,
  })
  .passthrough()
  .superRefine((item, context) => {
    for (const [key, value] of Object.entries(item))
      if (isColorKey(key) && (typeof value !== 'string' || !safeColorPattern.test(value)))
        context.addIssue({ code: 'custom', path: [key], message: 'Colors must be CSS colors.' });
  });
export const siteSchema = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    timeZone: z
      .string()
      .min(1)
      .max(64)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat('en-US', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }),
    north: z.number().finite().min(0).max(360).optional(),
    label: z.string().max(120).optional(),
  })
  .passthrough();
const floorFields = {
  furniture: z.array(furniture).max(10000),
  rooms: z.record(
    z.string().max(120).regex(safeIdPattern),
    z
      .object({
        name: z.string().max(200).optional(),
        mat: z.string().regex(materialPattern).optional(),
        layout: z
          .object({
            pattern: z.enum(layoutPatterns),
            angle: z.number().finite().min(-360).max(360),
          })
          .strict()
          .optional(),
      })
      .passthrough(),
  ),
  architecture: architectureSchema.optional(),
  demolished: z.array(z.string().max(120)).max(10000).optional(),
  measures: z
    .array(z.object({ a: point, b: point, label: z.number().finite().optional() }).passthrough())
    .max(2000)
    .optional(),
  areaMeasurements: areaMeasurementsSchema.optional(),
  baseline: baselineSchema.optional(),
};
export const levelContentSchema = z
  .object({
    ...floorFields,
    furniture: floorFields.furniture.default([]),
    rooms: floorFields.rooms.default({}),
  })
  .passthrough();
export const levelSchema = z
  .object({
    id: z.string().regex(levelIdPattern),
    name: z.string().min(1).max(60).optional(),
    slab: z.number().int().min(slabLimits.min).max(slabLimits.max).optional(),
    elevation: z.number().int().min(-100000).max(100000).optional(),
    content: levelContentSchema.optional(),
  })
  .passthrough();
export const projectSchema = z
  .object({
    ...floorFields,
    layoutType: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,40}$/)
      .optional(),
    site: siteSchema.optional(),
    finishes: projectFinishesSchema.optional(),
    estimateSettings: estimateSettingsSchema.optional(),
    installation: installationSchema.optional(),
    quoteSnapshots: z.array(savedQuoteSchema).max(10).optional(),
    insights: z
      .object({ dismissed: z.array(z.string().min(1).max(200)).max(500).optional() })
      .passthrough()
      .optional(),
    workPlan: workPlanSettingsSchema.optional(),
    notes: projectNotesSchema.optional(),
    attachments: projectAttachmentsSchema.optional(),
    systems: systemsSchema.optional(),
    bids: projectBidsSchema.optional(),
    levels: z
      .array(levelSchema)
      .min(1)
      .max(maxLevels)
      .optional()
      .describe(
        'Storeys of one building, bottom to top. The top-level furniture, rooms, architecture, demolished, measures, areaMeasurements and baseline hold the active level; every other level keeps them in content. Elevations derive from each level height plus the slab of the level above.',
      ),
    activeLevelId: z.string().regex(levelIdPattern).optional(),
  })
  .passthrough();
function checkLevels(value: Project): void {
  if (!hasLevels(value)) return;
  const ids: (string | undefined)[] = value.levels.map((level) => level.id);
  if (new Set(ids).size !== ids.length) throw new Error('Level IDs must be unique.');
  if (!ids.includes(value.activeLevelId))
    throw new Error('activeLevelId must name one of the levels.');
  if (value.levels.find((level) => level.id === value.activeLevelId)!.content)
    throw new Error('The active level keeps its content at the top level of the project.');
  if (value.levels.filter((level) => level.elevation !== undefined).length > 1)
    throw new Error('Only one level can set an elevation.');
}
const unique = (entries: [string, string][], label: string): void => {
  const seen = new Map<string, string>();
  for (const [id, level] of entries) {
    if (seen.has(id))
      throw new Error(
        seen.get(id) === level
          ? `${label} IDs must be unique.`
          : `${label} IDs must be unique across levels: ${id} is on ${seen.get(id)} and ${level}.`,
      );
    seen.set(id, level);
  }
};
export function validateProject(input: unknown): Project {
  const serialized = JSON.stringify(input);
  if (new TextEncoder().encode(serialized).length > 5_000_000)
    throw new Error('Project exceeds the 5 MB limit.');
  const parsed = JSON.parse(serialized);
  function checkKeys(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key))
        throw new Error('Reserved project key.');
      checkKeys(child);
    }
  }
  checkKeys(parsed);
  const value = projectSchema.parse(parsed);
  checkLevels(value);
  const floors = levelProjects(value);
  unique(
    floors.flatMap((floor) =>
      floor.project.furniture.map((item): [string, string] => [item.id, floor.id]),
    ),
    'Furniture',
  );
  const walls = floors.flatMap((floor) =>
    projectWalls(floor.project).map((wall): [Wall, string] => [wall, floor.id]),
  );
  unique(
    walls.map(([wall, level]): [string, string] => [wall.id, level]),
    'Wall',
  );
  if (walls.some(([w]) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) < 10))
    throw new Error('Walls must be at least 10 mm long.');
  unique(
    floors.flatMap((floor) =>
      (floor.project.architecture?.rooms || []).map((room): [string, string] => [
        room.id,
        floor.id,
      ]),
    ),
    'Room',
  );
  if (new Set((value.notes || []).map((note) => note.id)).size !== (value.notes || []).length)
    throw new Error('Note IDs must be unique.');
  const files = value.attachments || [];
  if (new Set(files.map((file) => file.id)).size !== files.length)
    throw new Error('Attachment IDs must be unique.');
  checkSystems(value);
  if (new Set((value.bids || []).map((bid) => bid.id)).size !== (value.bids || []).length)
    throw new Error('Quote IDs must be unique.');
  if (value.estimateSettings) createProjectQuote(value);
  return value;
}
