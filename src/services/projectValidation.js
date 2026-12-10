import { baselineSchema } from '../architecture/core/phases.js';
import { workPlanSettingsSchema } from '../estimates/workPlan.js';
import { z } from 'zod';
import { projectFinishesSchema } from '../materials/projectFinishes.js';
import { createProjectQuote } from '../estimates/quoteEngine.js';
import { estimateSettingsSchema, savedQuoteSchema, identifier } from '../catalog/contracts.js';
import {
  coordinate,
  point,
  pair,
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
const furniture = z
  .object({
    id: z.string().min(1).max(120),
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
  })
  .passthrough();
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
    rooms: z.record(
      z.string().max(120),
      z.object({ name: z.string().max(200).optional() }).passthrough(),
    ),
    architecture: architectureSchema.optional(),
    demolished: z.array(z.string().max(120)).max(10000).optional(),
    measures: z
      .array(z.object({ a: point, b: point }).passthrough())
      .max(2000)
      .optional(),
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
  if (value.estimateSettings) createProjectQuote(value);
  return value;
}
