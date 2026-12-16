import { isStair, syncStair } from '../furniture/models/stairSpec.js';
import { baselineSchema } from '../architecture/core/phases.js';
import { workPlanSettingsSchema } from '../estimates/workPlan.js';
import { z } from 'zod';
import { areaMeasurementLimit, validPlanPolygon } from '../editor/planPolygons.js';
import { projectFinishesSchema } from '../materials/projectFinishes.js';
import { createProjectQuote } from '../estimates/quoteEngine.js';
import {
  projectAttachmentsSchema,
  projectNotesSchema,
  sanitizeNotes,
} from '../homeRecord/notes.js';
import {
  checkSystems,
  sanitizeSystems,
  systemIdPattern,
  systemsSchema,
} from '../furniture/models/serviceSystems.js';
import { estimateSettingsSchema, savedQuoteSchema, identifier } from '../catalog/contracts.js';
import { projectBidsSchema, sanitizeBids } from '../estimates/bids.js';
import {
  coordinate,
  point,
  pair,
  areaMeasurementsSchema,
  wallSchema,
  roomSchema,
  projectWalls,
} from '../editor/projectGeometry.js';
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
          z.tuple([coordinate, coordinate, coordinate, coordinate, z.enum(['b', 'e', 'n', 'low'])]),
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
const isColorKey = (key) => key === 'color' || key.endsWith('Color');
const safeId = z
  .string()
  .min(1)
  .max(120)
  .regex(safeIdPattern, 'IDs cannot contain markup characters.');
const numericFields = ['cx', 'cy', 'w', 'd', 'rot', 'h', 'elev'];
export function sanitizeProjectStrings(project) {
  if (Array.isArray(project.furniture))
    project.furniture = project.furniture.filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        ['cx', 'cy', 'w', 'd'].every((key) => Number.isFinite(Number(item[key]))),
    );
  const used = new Set();
  for (const item of project.furniture || []) {
    for (const key of numericFields)
      if (key in item) {
        const value = Number(item[key]);
        if (Number.isFinite(value)) item[key] = value;
        else delete item[key];
      }
    if (isStair(item)) syncStair(item);
    let next = String(item.id ?? '');
    if (!safeIdPattern.test(next)) next = next.replace(/[<>"'&`\\]/g, '_').slice(0, 120) || 'f';
    let unique = next;
    for (let index = 2; used.has(unique); index++) unique = `${next.slice(0, 110)}-${index}`;
    used.add(unique);
    item.id = unique;
    for (const [key, value] of Object.entries(item))
      if (isColorKey(key) && (typeof value !== 'string' || !safeColorPattern.test(value)))
        delete item[key];
  }
  for (const room of Object.values(project.rooms || {}))
    if (room && typeof room.mat === 'string' && !materialPattern.test(room.mat)) room.mat = 'wood';
  for (const measure of project.measures || [])
    if (measure && 'label' in measure && !Number.isFinite(measure.label)) delete measure.label;
  if (Array.isArray(project.areaMeasurements)) {
    project.areaMeasurements = project.areaMeasurements
      .slice(0, areaMeasurementLimit)
      .filter(validPlanPolygon);
  } else delete project.areaMeasurements;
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
export const projectSchema = z
  .object({
    furniture: z.array(furniture).max(10000),
    layoutType: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,40}$/)
      .optional(),
    rooms: z.record(
      z.string().max(120).regex(safeIdPattern),
      z
        .object({
          name: z.string().max(200).optional(),
          mat: z.string().regex(materialPattern).optional(),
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
    site: siteSchema.optional(),
    finishes: projectFinishesSchema.optional(),
    estimateSettings: estimateSettingsSchema.optional(),
    quoteSnapshots: z.array(savedQuoteSchema).max(10).optional(),
    insights: z
      .object({ dismissed: z.array(z.string().min(1).max(200)).max(500).optional() })
      .passthrough()
      .optional(),
    baseline: baselineSchema.optional(),
    workPlan: workPlanSettingsSchema.optional(),
    notes: projectNotesSchema.optional(),
    attachments: projectAttachmentsSchema.optional(),
    systems: systemsSchema.optional(),
    bids: projectBidsSchema.optional(),
  })
  .passthrough();
export function validateProject(input) {
  const serialized = JSON.stringify(input);
  if (new TextEncoder().encode(serialized).length > 5_000_000)
    throw new Error('Project exceeds the 5 MB limit.');
  const parsed = JSON.parse(serialized);
  function checkKeys(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key))
        throw new Error('Reserved project key.');
      checkKeys(child);
    }
  }
  checkKeys(parsed);
  const value = projectSchema.parse(parsed);
  if (new Set(value.furniture.map((item) => item.id)).size !== value.furniture.length)
    throw new Error('Furniture IDs must be unique.');
  const walls = projectWalls(value);
  if (new Set(walls.map((w) => w.id)).size !== walls.length)
    throw new Error('Wall IDs must be unique.');
  if (walls.some((w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) < 10))
    throw new Error('Walls must be at least 10 mm long.');
  const rooms = value.architecture?.rooms || [];
  if (new Set(rooms.map((r) => r.id)).size !== rooms.length)
    throw new Error('Room IDs must be unique.');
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
