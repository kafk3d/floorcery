import { z } from 'zod';
import { estimateSettingsWriteSchema, quoteReadSchema } from '../catalog/contracts.js';
import { rightsRecords } from '../catalog/rights.js';
import { createProjectQuote } from '../estimates/quoteEngine.js';
import { projectFinishesSchema } from '../materials/projectFinishes.js';
import {
  resolveCatalogItem,
  placementProperties,
  searchCatalog,
} from '../services/catalogIndex.js';
import { projectCeilingHeight } from '../architecture/core/projectHeights.js';
import { collectPlanIssues, chooseIssueSummary } from './planDiagnostics.js';
import { furniturePropertyFields, applyFurnitureProperties } from '../models/furnitureSpec.js';
import {
  geometryOperations,
  applyGeometryOperation,
  updateRoomGeometry,
  validateRoomGeometry,
  normalizeProjectGeometry,
  floorPlanSchema,
  pair,
  projectWalls,
} from './projectGeometry.js';
import { projectSchema, validateProject } from '../services/projectValidation.js';
import { collectInsights, summarizeInsights } from '../insights/insightEngine.js';
import { roomUses } from '../insights/roomUses.js';
import { captureBaseline } from '../architecture/core/phases.js';
import { mountServicePoint, serviceOptions } from '../furniture/models/serviceTypes.js';
import { isStair, mountStair, stairLimits, stairOptions } from '../furniture/models/stairSpec.js';
import {
  activeWalls,
  resolveWallPlacement,
  wallMetrics,
  WallPlacementError,
} from '../furniture/models/serviceWalls.js';
import { projectOpenings } from '../architecture/core/openings.js';
import { createWorkPlan, workPlanSettingsSchema } from '../estimates/workPlan.js';
import {
  applyNoteOperation,
  attachmentOperation,
  findNotes,
  NoteError,
  noteOperations,
  noteOperationTypes,
  pruneAttachments,
} from '../homeRecord/notes.js';
import { compareReplacementFit } from '../homeRecord/replacementFit.js';
import { systemConnections } from '../furniture/models/serviceSystems.js';
import {
  applySystemOperation,
  connectToSystem,
  describeSystems,
  systemFootprint,
  systemOperations,
  systemOperationTypes,
  SystemOperationError,
} from './systemOperations.js';
import {
  applyBidOperation,
  BidError,
  bidOperations,
  bidOperationTypes,
} from '../estimates/bids.js';
import {
  compareBids,
  compareBidsSchema,
  questionLetter,
  questionText,
} from '../estimates/bidComparison.js';
import { contractorBill } from '../estimates/contractorBill.js';

const id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9:_-]+$/);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const coordinate = z.number().finite().min(-1000000).max(1000000);
const dimension = z.number().finite().min(10).max(100000);
const furniturePatch = z
  .object({
    name: z.string().min(1).max(120).optional(),
    cx: coordinate.optional(),
    cy: coordinate.optional(),
    w: dimension.optional(),
    d: dimension.optional(),
    rot: z.number().finite().min(-36000).max(36000).optional(),
    color: color.optional(),
    frameColor: color.optional(),
    h: z.number().finite().min(5).max(100000).optional(),
    elev: z.number().int().min(0).max(6000).optional(),
    sillHeight: z.number().int().min(0).max(5000).optional(),
    windowHeight: z.number().int().min(100).max(6000).optional(),
    sections: z.number().int().min(1).max(12).optional(),
    sillProjection: z.number().int().min(0).max(1500).optional(),
    sillThickness: z.number().int().min(5).max(200).optional(),
    sillExtend: z.number().int().min(0).max(500).optional(),
    count: z.number().int().min(1).max(8).optional(),
    vertical: z.boolean().optional(),
    integrated: z.boolean().optional(),
    enclosure: z.boolean().optional(),
    hood: z.boolean().optional(),
    uppers: z.boolean().optional(),
    fixtures: z.boolean().optional(),
    handles: z.boolean().optional(),
    topColor: color.optional(),
    drawers: z.boolean().optional(),
    finish: z
      .enum(serviceOptions.finish)
      .optional()
      .describe('Service point finish. custom uses the item color.'),
    standard: z
      .enum(serviceOptions.standard)
      .optional()
      .describe('Socket or switch standard: eu (Schuko), uk (BS 1363) or us (NEMA 5-15).'),
    gangs: z
      .number()
      .int()
      .min(1)
      .max(4)
      .optional()
      .describe('Up to four socket modules or three switch gangs.'),
    socketLayout: z
      .enum(serviceOptions.socketLayout)
      .optional()
      .describe('Socket plate layout. grid uses two columns.'),
    usb: z.boolean().optional(),
    switchKind: z.enum(serviceOptions.switchKind).optional(),
    outletKind: z.enum(serviceOptions.outletKind).optional(),
    lightKind: z.enum(serviceOptions.lightKind).optional(),
    drainKind: z.enum(serviceOptions.drainKind).optional(),
    water: z.enum(serviceOptions.water).optional(),
    mount: z.enum(serviceOptions.mount).optional(),
    diameter: z.number().int().min(20).max(200).optional(),
    rise: z
      .number()
      .int()
      .min(stairLimits.rise.min)
      .max(stairLimits.rise.max)
      .optional()
      .describe(
        'Staircases: total rise in mm from the lower floor to the upper floor. Defaults to the project ceiling height plus 250 mm.',
      ),
    matchCeiling: z
      .literal(true)
      .optional()
      .describe('Staircases: set the rise to the project ceiling height plus a 250 mm slab.'),
    steps: z
      .number()
      .int()
      .min(stairLimits.steps.min)
      .max(stairLimits.steps.max)
      .optional()
      .describe(
        'Staircases: number of risers, 8 to 30. Computed from the rise (about 175 mm per riser) until set.',
      ),
    stepsAuto: z
      .boolean()
      .optional()
      .describe('Staircases: true computes the steps from the rise again.'),
    going: z
      .number()
      .int()
      .min(stairLimits.going.min)
      .max(stairLimits.going.max)
      .optional()
      .describe('Staircases: tread depth in mm, 200 to 350.'),
    width: z
      .number()
      .int()
      .min(stairLimits.width.min)
      .max(stairLimits.width.max)
      .optional()
      .describe('Staircases: clear width of each flight in mm, 600 to 1500.'),
    landing: z
      .number()
      .int()
      .min(stairLimits.landing.min)
      .max(stairLimits.landing.max)
      .optional()
      .describe('L and U staircases: landing depth in mm, at least the stair width.'),
    turn: z
      .enum(stairOptions.turn)
      .optional()
      .describe('L and U staircases: whether the stair turns left or right walking up.'),
    handrail: z.enum(stairOptions.handrail).optional().describe('Staircases: handrail side.'),
    openRisers: z.boolean().optional().describe('Staircases: open instead of closed risers.'),
    walkLine: z.boolean().optional().describe('Staircases: draw the walk line arrow on the plan.'),
    openingAbove: z
      .boolean()
      .optional()
      .describe('Staircases: draw the floor opening above as a dashed outline.'),
    mountingHeight: z
      .number()
      .int()
      .min(0)
      .max(6000)
      .optional()
      .describe(
        'Wall-mounted service points only: height of the device centre above the finished floor in mm. Sets elev (the bottom edge) to mountingHeight - h/2.',
      ),
    system: id
      .nullable()
      .optional()
      .describe(
        'Connect a service point to a system from project.systems (socket to a circuit, water point to a water branch, drain to drainage, radiator to a heating zone, data outlet to a data port). null disconnects it.',
      ),
  })
  .strict();
const wallPlacement = z
  .object({
    id: id.optional().describe('Wall ID from get_project. Required when adding.'),
    from: z
      .enum(['start', 'end'])
      .default('start')
      .describe('Which end of the wall the distance is measured from.'),
    distance: z
      .number()
      .finite()
      .min(0)
      .max(100000)
      .optional()
      .describe(
        'Millimetres from the inner corner at that end (where the wall face meets the adjoining wall, or the bare wall end) to the centre of the point, along the wall face. Required when adding.',
      ),
    side: z
      .enum(['left', 'right'])
      .optional()
      .describe(
        'Wall face, seen walking from wall start to wall end. Defaults to the face inside a room, or the face toward the plan centre; required when rooms lie on both faces unless room is given.',
      ),
    room: id
      .optional()
      .describe(
        'Room ID whose wall face to use. Prefer room to side. If both are given, they must agree.',
      ),
    height: z
      .number()
      .int()
      .min(0)
      .max(6000)
      .optional()
      .describe(
        'Centre of the point above the finished floor in mm, as installers measure it. Defaults to the typical height for the type.',
      ),
  })
  .strict()
  .describe(
    'Mount a wall service point flush on a wall face, facing into the room. Computes cx, cy and rot and stores wallId so the point follows the wall when updateWall moves it.',
  );
const operationSchemas = [
  ...geometryOperations,
  ...systemOperations,
  z.object({ type: z.literal('setProjectFinishes'), finishes: projectFinishesSchema }).strict(),
  z
    .object({
      type: z.literal('setEstimateSettings'),
      settings: estimateSettingsWriteSchema,
    })
    .strict(),
  z.object({ type: z.literal('saveQuote'), id, label: z.string().min(1).max(120) }).strict(),
  z
    .object({
      type: z.literal('captureBaseline'),
      label: z.string().min(1).max(120).optional(),
    })
    .strict(),
  z.object({ type: z.literal('clearBaseline') }).strict(),
  z.object({ type: z.literal('updateWorkPlan'), patch: workPlanSettingsSchema }).strict(),
  z
    .object({
      type: z.literal('setDismissedInsights'),
      ids: z.array(z.string().min(1).max(200)).max(500),
    })
    .strict(),
  z
    .object({
      type: z.literal('addFurniture'),
      catalogId: id,
      id: id.optional(),
      cx: coordinate.optional().describe('Centre X in mm. Required unless wall is given.'),
      cy: coordinate.optional().describe('Centre Y in mm. Required unless wall is given.'),
      rot: z.number().finite().default(0),
      color: color.optional(),
      properties: furniturePatch
        .optional()
        .describe('Detailed properties applied after placement, as in updateFurniture.'),
      wall: wallPlacement.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('updateFurniture'),
      id,
      patch: furniturePatch.default({}),
      wall: wallPlacement
        .optional()
        .describe(
          'Move a wall service point along or onto a wall. Omitted fields keep the current wall, face, distance from the given corner and height.',
        ),
    })
    .strict(),
  z.object({ type: z.literal('removeFurniture'), id }).strict(),
  z
    .object({
      type: z.literal('updateRoom'),
      id,
      patch: z
        .object({
          name: z.string().min(1).max(120).optional(),
          mat: id.optional(),
          poly: z.array(pair).min(3).max(500).optional(),
          at: pair.optional(),
          use: z.enum(roomUses).nullable().optional(),
        })
        .strict(),
    })
    .strict(),
  ...noteOperations,
  ...bidOperations,
];
const batchOf = (operations) =>
  z
    .object({
      requestId: id.describe(
        'Unique ID for this edit. Retrying with the same requestId and payload returns the original result instead of applying it twice.',
      ),
      expectedRevision: z
        .number()
        .int()
        .nonnegative()
        .describe(
          'Current project revision from get_project. The edit is rejected if the project has changed since.',
        ),
      label: z
        .string()
        .min(1)
        .max(120)
        .default('Agent edit')
        .describe('Short name for this edit in the undo history.'),
      operations: z
        .array(z.discriminatedUnion('type', operations))
        .min(1)
        .max(100)
        .describe(
          'Between 1 and 100 operations applied in order as one undo step. Read get_project_schema for every operation type.',
        ),
    })
    .strict();
export const batchSchema = batchOf(operationSchemas);
export const editorBatchSchema = batchOf([...operationSchemas, attachmentOperation]);
export const proposalSchema = batchSchema.extend({
  rationale: z
    .string()
    .min(1)
    .max(600)
    .describe(
      'Why this change helps, in one or two sentences the user will read before approving.',
    ),
});
export const reviewProposalSchema = z
  .object({ id, decision: z.enum(['approve', 'reject']) })
  .strict();
export const replaceProjectSchema = z
  .object({
    requestId: id.describe(
      'Unique ID for this edit. Retrying with the same requestId and payload returns the original result instead of applying it twice.',
    ),
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .describe(
        'Current project revision from get_project. The edit is rejected if the project has changed since.',
      ),
    label: z
      .string()
      .min(1)
      .max(120)
      .default('Replace project')
      .describe('Short name for this edit in the undo history.'),
    project: projectSchema.describe(
      'Complete native project snapshot in the shape returned by get_project_schema.',
    ),
  })
  .strict();
export const setFloorPlanSchema = z
  .object({
    requestId: id.describe(
      'Unique ID for this edit. Retrying with the same requestId and payload returns the original result instead of applying it twice.',
    ),
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .describe(
        'Current project revision from get_project. The edit is rejected if the project has changed since.',
      ),
    label: z
      .string()
      .min(1)
      .max(120)
      .default('Set floor plan')
      .describe('Short name for this edit in the undo history.'),
    floorPlan: floorPlanSchema.describe(
      'Walls, room polygons, doors, windows and ceiling height in millimetres, as defined by get_project_schema.',
    ),
    preserveFurniture: z
      .boolean()
      .default(true)
      .describe('Keep existing furniture. Set false to start the design from an empty plan.'),
  })
  .strict();
export function prepareProjectReplacement(input, materials) {
  const command = replaceProjectSchema.parse(input);
  const next = validateProject(command.project);
  next.architecture = {
    version: 2,
    walls: [],
    windows: [],
    doors: [],
    slides: [],
    rooms: [],
    ...next.architecture,
  };
  normalizeProjectGeometry(next);
  next.demolished ||= [];
  next.measures ||= [];
  next.layoutType ||= 'empty';
  validateRoomGeometry(next, materials);
  next.archVersion = (next.archVersion || 0) + 1;
  return { command, next, created: [] };
}
const capabilities = [
  'walls',
  'doors',
  'windows',
  'roomPolygons',
  'roomMaterials',
  'ceilingHeight',
  'furniture',
  'measurements',
  'areaMeasurements',
  'replaceProject',
  'undo',
  'estimates',
  'quoteSnapshots',
  'projectFinishes',
  'roomUse',
  'insights',
  'proposals',
  'phases',
  'workPlan',
  'notes',
  'systems',
  'bids',
];
export function getProjectSchema() {
  return {
    schemaVersion: 2,
    units: 'mm',
    wallCoordinates:
      'Centerline endpoints. Opening offset is measured from wall.start, not the wall edge. Room polygons close implicitly; do not repeat the first vertex.',
    floorPlan: z.toJSONSchema(floorPlanSchema),
    batch: z.toJSONSchema(batchSchema),
    project: z.toJSONSchema(projectSchema),
    capabilities,
    notes:
      'project.notes records facts about furniture, service points, rooms, walls or the whole home, each with a kind, a source (provenance) and optional date, status and attachment IDs. project.attachments lists file metadata only; files stay in the browser and cannot be uploaded by agents. Notes whose object was removed stay in the project as detached notes.',
    systemConnections,
    bids: 'project.bids holds the quotes contractors sent back for the contractor package. Every amount is an integer in minor units of the quote currency, and each line refers to a bill line by its Ref. A line is priced, allowance, included-elsewhere (in a lump sum or another line), excluded or question; a bill line the quote does not mention is missing. Use compare_bids to read the comparison.',
  };
}

export class EditorApiError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
const plain = (value) => JSON.parse(JSON.stringify(value));
export function proposalFootprint(project, operations) {
  const furniture = (id) => project.furniture?.find((item) => item.id === id) ?? null;
  const room = (id) => [
    project.rooms?.[id] ?? null,
    project.architecture?.rooms?.find((value) => value.id === id) ?? null,
  ];
  const wall = (id) => projectWalls(project).find((value) => value.id === id) ?? null;
  return JSON.stringify(
    operations.map((operation) => {
      if (['addFurniture', 'updateFurniture', 'removeFurniture'].includes(operation.type))
        return furniture(operation.id);
      if (['updateOpening', 'removeOpening'].includes(operation.type))
        return furniture(operation.id);
      if (operation.type === 'addOpening') return furniture(operation.opening.id);
      if (systemOperationTypes.includes(operation.type)) return systemFootprint(project, operation);
      if (['updateRoom', 'removeRoom'].includes(operation.type)) return room(operation.id);
      if (operation.type === 'addRoom') return room(operation.room.id);
      if (['updateWall', 'removeWall'].includes(operation.type))
        return [
          wall(operation.id),
          project.furniture?.filter((item) => item.wallId === operation.id),
        ];
      if (operation.type === 'addWall') return wall(operation.wall.id);
      const openings = project.furniture?.filter((item) => /^(door|window)/.test(item.type || ''));
      if (operation.type === 'setFloorPlan')
        return [
          project.architecture ?? null,
          project.rooms ?? null,
          project.measures ?? null,
          project.areaMeasurements ?? null,
          project.demolished ?? null,
          operation.preserveFurniture === false ? (project.furniture ?? null) : openings,
        ];
      if (operation.type === 'updateArchitecture')
        return [project.architecture ?? null, project.furniture?.filter((item) => item.wallId)];
      if (operation.type === 'setMeasurements') return project.measures ?? null;
      if (operation.type === 'setAreaMeasurements') return project.areaMeasurements ?? null;
      if (operation.type === 'setProjectFinishes') return project.finishes ?? null;
      if (operation.type === 'setEstimateSettings') return project.estimateSettings ?? null;
      if (operation.type === 'setDismissedInsights') return project.insights ?? null;
      if (operation.type === 'captureBaseline')
        return [
          project.baseline ?? null,
          project.architecture ?? null,
          project.demolished ?? null,
          project.furniture?.filter((item) => /^(door|window)/.test(item.type || '')),
        ];
      if (operation.type === 'clearBaseline') return project.baseline ?? null;
      if (operation.type === 'updateWorkPlan') return project.workPlan ?? null;
      if (bidOperationTypes.has(operation.type))
        return project.bids?.find((bid) => bid.id === operation.id) ?? null;
      if (['addNote', 'updateNote', 'removeNote'].includes(operation.type))
        return project.notes?.find((note) => note.id === operation.id) ?? null;
      return null;
    }),
  );
}
const placementWalls = (project) => activeWalls(projectWalls(project), project.demolished);
function setProperties(item, patch, ceilingHeight) {
  try {
    applyFurnitureProperties(item, patch, { ceilingHeight });
  } catch (error) {
    throw new EditorApiError('INVALID_PROPERTY', error.message);
  }
}
function systemStep(run) {
  try {
    return run();
  } catch (error) {
    if (error instanceof SystemOperationError) throw new EditorApiError(error.code, error.message);
    throw error;
  }
}
function placeOnWall(project, item, placement, patch = {}) {
  if (Number.isFinite(placement.height) && ('elev' in patch || 'mountingHeight' in patch))
    throw new EditorApiError(
      'INVALID_PLACEMENT',
      'Give the height once: wall.height or properties.elev/mountingHeight.',
    );
  try {
    resolveWallPlacement(
      item,
      {
        ...placement,
        ceilingHeight: projectCeilingHeight(project.architecture, project.demolished),
      },
      {
        walls: placementWalls(project),
        rooms: (project.architecture?.rooms || []).filter((room) => room.poly?.length >= 3),
        openings: projectOpenings(project),
      },
    );
  } catch (error) {
    if (error instanceof WallPlacementError)
      throw new EditorApiError('INVALID_PLACEMENT', error.message);
    throw error;
  }
}
export function prepareBatch(input, project, catalog, materials, options = {}) {
  const batch = (options.editor ? editorBatchSchema : batchSchema).parse(input);
  const next = plain(project),
    created = [],
    now = options.now || new Date().toISOString();
  for (const operation of batch.operations) {
    if (bidOperationTypes.has(operation.type)) {
      try {
        const bidId = applyBidOperation(next, operation);
        if (bidId) created.push(bidId);
      } catch (error) {
        if (error instanceof BidError) throw new EditorApiError(error.code, error.message);
        throw error;
      }
      continue;
    }
    if (noteOperationTypes.has(operation.type)) {
      try {
        const noteId = applyNoteOperation(next, operation, { now });
        if (noteId) created.push(noteId);
      } catch (error) {
        if (error instanceof NoteError) throw new EditorApiError(error.code, error.message);
        throw error;
      }
      continue;
    }
    if (operation.type === 'setProjectFinishes') {
      next.finishes = operation.finishes;
      continue;
    }
    if (operation.type === 'saveQuote') continue;
    if (operation.type === 'captureBaseline') {
      next.baseline = captureBaseline(next, { label: operation.label });
      continue;
    }
    if (operation.type === 'clearBaseline') {
      delete next.baseline;
      continue;
    }
    if (operation.type === 'updateWorkPlan') {
      const { status, ...patch } = operation.patch;
      next.workPlan = {
        ...next.workPlan,
        ...patch,
        ...(status ? { status: { ...next.workPlan?.status, ...status } } : {}),
      };
      if (next.workPlan.startDate === null) delete next.workPlan.startDate;
      continue;
    }
    if (operation.type === 'setDismissedInsights') {
      const dismissed = [...new Set(operation.ids)];
      if (dismissed.length) next.insights = { ...next.insights, dismissed };
      else if (next.insights) {
        delete next.insights.dismissed;
        if (!Object.keys(next.insights).length) delete next.insights;
      }
      continue;
    }
    if (operation.type === 'setEstimateSettings') {
      next.estimateSettings = operation.settings;
      continue;
    }
    if (applyGeometryOperation(next, operation, materials, created)) continue;
    if (systemStep(() => applySystemOperation(next, operation, created))) continue;
    if (operation.type === 'addFurniture') {
      const item = resolveCatalogItem(catalog, operation.catalogId);
      if (!item)
        throw new EditorApiError('NOT_FOUND', `Unknown catalog item: ${operation.catalogId}`);
      const objectId = operation.id || `f-${globalThis.crypto.randomUUID()}`;
      if (next.furniture.some((item) => item.id === objectId))
        throw new EditorApiError('DUPLICATE_ID', `Object already exists: ${objectId}`);
      if (!operation.wall && (operation.cx === undefined || operation.cy === undefined))
        throw new EditorApiError('INVALID_PLACEMENT', 'Pass cx and cy, or a wall placement.');
      const ceilingHeight = projectCeilingHeight(next.architecture, next.demolished);
      const added = {
        id: objectId,
        type: item.type,
        ...placementProperties(item),
        name: item.name,
        cx: operation.cx ?? 0,
        cy: operation.cy ?? 0,
        w: item.w,
        d: item.d,
        ...(item.h ? { h: item.h } : {}),
        rot: operation.rot,
        color: operation.color || item.color,
      };
      mountServicePoint(added, ceilingHeight);
      mountStair(added, ceilingHeight);
      const { system, ...properties } = operation.properties || {};
      if (operation.properties) {
        setProperties(added, properties, ceilingHeight);
        if (isStair(added)) Object.assign(added, { cx: operation.cx ?? 0, cy: operation.cy ?? 0 });
      }
      if (operation.wall) placeOnWall(next, added, operation.wall, properties);
      if (system !== undefined) systemStep(() => connectToSystem(next, added, system));
      next.furniture.push(added);
      created.push(objectId);
    } else if (operation.type === 'updateRoom') {
      if (!Object.hasOwn(next.rooms, operation.id))
        throw new EditorApiError('NOT_FOUND', `Unknown room: ${operation.id}`);
      if (operation.patch.mat && !Object.hasOwn(materials, operation.patch.mat))
        throw new EditorApiError('INVALID_MATERIAL', `Unknown material: ${operation.patch.mat}`);
      const { use, ...patch } = operation.patch;
      Object.assign(next.rooms[operation.id], patch);
      if (use) next.rooms[operation.id].use = use;
      else if (use === null) delete next.rooms[operation.id].use;
      updateRoomGeometry(next, operation.id, patch, materials);
    } else {
      const index = next.furniture.findIndex((item) => item.id === operation.id);
      if (index < 0) throw new EditorApiError('NOT_FOUND', `Unknown object: ${operation.id}`);
      if (operation.type === 'removeFurniture') next.furniture.splice(index, 1);
      else {
        const ceilingHeight = projectCeilingHeight(next.architecture, next.demolished);
        const target = next.furniture[index];
        const before = operation.wall ? wallMetrics(target, placementWalls(next)) : null;
        const { system, ...patch } = operation.patch;
        setProperties(target, patch, ceilingHeight);
        if (system !== undefined) systemStep(() => connectToSystem(next, target, system));
        if (operation.wall) {
          const wall = { ...operation.wall };
          wall.id ??= before?.wall.id;
          if (!wall.id)
            throw new EditorApiError(
              'INVALID_PLACEMENT',
              `Object ${target.id} is not on a wall. Pass wall.id and wall.distance.`,
            );
          const same = before?.wall.id === wall.id;
          if (same && !wall.side && !wall.room) wall.side = before.side;
          if (same && wall.side === before.side && !wall.room) wall.near = before.s;
          if (wall.distance === undefined) {
            if (!same)
              throw new EditorApiError(
                'INVALID_PLACEMENT',
                'Pass wall.distance when moving a point to another wall.',
              );
            wall.distance = wall.from === 'end' ? before.fromEnd : before.fromStart;
          }
          placeOnWall(next, target, wall, patch);
        }
      }
    }
  }
  const saves = batch.operations.filter((operation) => operation.type === 'saveQuote');
  if (saves.length > 1)
    throw new EditorApiError('INVALID_QUOTE', 'Save at most one quote per batch.');
  if (saves.length) {
    const save = saves[0];
    if (next.quoteSnapshots?.some((snapshot) => snapshot.id === save.id))
      throw new EditorApiError('DUPLICATE_ID', 'Quote ID already exists.');
    const quote = createProjectQuote(next, { catalog, revision: null });
    next.quoteSnapshots = [
      ...(next.quoteSnapshots || []),
      {
        id: save.id,
        label: save.label,
        baseRevision: batch.expectedRevision,
        requestId: batch.requestId,
        quote,
      },
    ].slice(-10);
    created.push(save.id);
  }
  if (batch.operations.some((operation) => noteOperationTypes.has(operation.type)))
    pruneAttachments(next);
  return { batch, next: validateProject(next), created };
}
export function createEditorApi({
  getState,
  getRevision,
  getCatalog,
  materials,
  transact,
  undo,
  isBusy = () => false,
  flush = async () => {},
  capture,
  setView,
  onProposalsChange = () => {},
  label = (value) => value,
  translate = (key) => key,
}) {
  const fieldsFor = (f) =>
    furniturePropertyFields(f, {
      ceilingHeight: projectCeilingHeight(getState().architecture, getState().demolished),
    });
  const requests = new Map();
  const proposals = [];
  const proposalRequests = new Set();
  let lastAgentRevision = null;
  const proposalStatus = (proposal) =>
    proposal.status === 'pending' &&
    proposal.baseRevision !== getRevision() &&
    proposalFootprint(getState(), proposal.operations) !== proposal.footprint
      ? 'stale'
      : proposal.status;
  const viewProposal = (proposal) => {
    const { signature, footprint, review, reviewing, ...value } = proposal;
    return { ...plain(value), status: proposalStatus(proposal) };
  };
  const publishProposals = () => onProposalsChange(proposals.map(viewProposal));
  function ready(expectedRevision) {
    if (isBusy())
      throw new EditorApiError('BUSY', 'Finish the current interaction before editing.');
    if (expectedRevision !== getRevision())
      throw new EditorApiError(
        'REVISION_CONFLICT',
        'The project changed. Read it again before applying edits.',
        { revision: getRevision() },
      );
  }
  function commitAgent(command, kind, prepare, { agent = true, proposal = false } = {}) {
    const signature = JSON.stringify({ kind, ...command });
    if (!proposal && proposalRequests.has(command.requestId))
      throw new EditorApiError(
        'REQUEST_ID_REUSED',
        'This requestId belongs to a proposal. Use a new requestId.',
      );
    const existing = requests.get(command.requestId);
    if (existing) {
      if (existing.signature !== signature)
        throw new EditorApiError('REQUEST_ID_REUSED', 'Use a new requestId for a different batch.');
      return existing.result;
    }
    ready(command.expectedRevision);
    const { next, created } = prepare();
    const changed =
        JSON.stringify(next) !== JSON.stringify(getState()) && transact(next, command.label),
      revision = getRevision();
    if (changed) lastAgentRevision = agent ? revision : null;
    const result = Promise.resolve()
      .then(() => (changed ? flush() : undefined))
      .then(
        () => ({ changed, revision, created, persistence: changed ? 'saved' : 'unchanged' }),
        () => ({
          changed,
          revision,
          created,
          persistence: 'failed',
          message: 'Edits are visible and undoable, but local saving failed.',
        }),
      );
    requests.set(command.requestId, { signature, result });

    return result;
  }
  return {
    get_project() {
      return {
        schemaVersion: 2,
        capabilities,
        revision: getRevision(),
        units: 'mm',
        coordinates: {
          origin: 'plan origin',
          x: 'right',
          y: 'down',
          rotation: 'degrees clockwise',
          position: 'furniture center',
        },
        project: plain(getState()),
        propertyDefinitions: Object.fromEntries(
          [...new Set(getState().furniture.map((item) => item.type))]
            .map((type) => [
              type,
              fieldsFor({ type }).map(({ key, type, min, max, options }) => ({
                key,
                type,
                min,
                max,
                ...(options ? { options: options.map((option) => option.value) } : {}),
              })),
            ])
            .filter(([, fields]) => fields.length),
        ),
        materials: plain(materials),
      };
    },
    search_catalog(input = {}) {
      return searchCatalog(getCatalog(), input).map((item) => ({
        ...item,
        properties: fieldsFor({ ...item, ...item.defaults }),
      }));
    },
    get_catalog_item({ id }) {
      const item = resolveCatalogItem(getCatalog(), id);
      if (!item) throw new EditorApiError('NOT_FOUND', `Unknown catalog item: ${id}`);
      return plain({
        ...item,
        rights: rightsRecords[item.rightsId] || null,
        properties: fieldsFor({ ...item, ...item.defaults }),
      });
    },
    get_estimate(input = {}) {
      return createProjectQuote(getState(), {
        ...quoteReadSchema.parse(input),
        catalog: getCatalog(),
        revision: getRevision(),
      });
    },
    get_work_plan() {
      return { revision: getRevision(), ...createWorkPlan(getState(), { catalog: getCatalog() }) };
    },
    get_project_schema: getProjectSchema,
    get_systems() {
      return { revision: getRevision(), ...describeSystems(getState()) };
    },
    check_replacement_fit(input) {
      return { revision: getRevision(), ...compareReplacementFit(getState(), input) };
    },
    apply_batch(input, meta = {}) {
      const editor = meta.origin === 'user';
      const batch = (editor ? editorBatchSchema : batchSchema).parse(input);
      return commitAgent(
        batch,
        'batch',
        () => prepareBatch(batch, getState(), getCatalog(), materials, { editor }),
        { agent: !editor },
      );
    },
    find_notes(input = {}) {
      return { revision: getRevision(), ...findNotes(getState(), input, { label }) };
    },
    compare_bids(input = {}) {
      const options = compareBidsSchema.parse(input);
      const project = getState();
      const { lines } = contractorBill(project, {
        catalog: getCatalog(),
        t: translate,
        roomLabel: label,
      });
      const comparison = compareBids({
        bill: lines,
        bids: project.bids || [],
        currency: options.currency,
        projectCurrency: project.estimateSettings?.currency || null,
        fillGaps: options.fillGaps,
      });
      const { rows, questions, ...rest } = comparison;
      return plain({
        revision: getRevision(),
        ...rest,
        note: 'Amounts are integers in minor units of each quote currency. comparableMinor is the quoted total minus priced lines no longer in the plan, plus (when fillGaps) the median of the other quotes for each gap. Estimates are not prices; differences are not a ranking.',
        rows: rows.map(({ cells, ...row }) => ({
          ...row,
          cells: cells.map(({ comparable, ...cell }) => cell),
        })),
        questions: comparison.bids.map((bid) => ({
          bidId: bid.id,
          contractor: bid.contractor.name,
          questions: questions[bid.id].map((question) => ({
            ...question,
            text: questionText(question, { t: translate, currency: bid.currency }),
          })),
          message: questions[bid.id].length
            ? questionLetter(bid, questions[bid.id], { t: translate })
            : null,
        })),
      });
    },
    set_floor_plan(input) {
      const { floorPlan, preserveFurniture, ...batch } = setFloorPlanSchema.parse(input);
      const command = {
        ...batch,
        operations: [{ type: 'setFloorPlan', floorPlan, preserveFurniture }],
      };
      return commitAgent(command, 'batch', () =>
        prepareBatch(command, getState(), getCatalog(), materials),
      );
    },
    replace_project(input) {
      const command = replaceProjectSchema.parse(input);
      return commitAgent(command, 'replace', () => prepareProjectReplacement(command, materials));
    },
    get_insights() {
      const result = collectInsights(getState(), { catalog: getCatalog() });
      return {
        revision: getRevision(),
        ...result,
        summary: summarizeInsights(result.insights),
        insights: result.insights.filter((insight) => !insight.dismissed),
        proposals: proposals.map(viewProposal),
      };
    },
    propose_batch(input, meta = {}) {
      const { rationale, ...fields } = proposalSchema.parse(input);
      const author = z.string().trim().min(1).max(60).optional().parse(meta.author);
      const batch = batchSchema.parse(fields);
      const signature = JSON.stringify({ kind: 'proposal', rationale, ...batch });
      const existing = proposals.find((proposal) => proposal.requestId === batch.requestId);
      if (existing) {
        if (existing.signature !== signature)
          throw new EditorApiError(
            'REQUEST_ID_REUSED',
            'Use a new requestId for a different proposal.',
          );
        return viewProposal(existing);
      }
      if (requests.has(batch.requestId) || proposalRequests.has(batch.requestId))
        throw new EditorApiError(
          'REQUEST_ID_REUSED',
          'Use a new requestId for a different proposal.',
        );
      if (batch.expectedRevision !== getRevision())
        throw new EditorApiError(
          'REVISION_CONFLICT',
          'The project changed. Read it again before proposing edits.',
          { revision: getRevision() },
        );
      if (proposals.filter((proposal) => proposalStatus(proposal) === 'pending').length >= 5)
        throw new EditorApiError(
          'PROPOSAL_LIMIT',
          'Five proposals are already waiting for the user. Wait for a decision before proposing more.',
        );
      prepareBatch(batch, getState(), getCatalog(), materials);
      const proposal = {
        id: `proposal-${globalThis.crypto.randomUUID()}`,
        requestId: batch.requestId,
        label: batch.label,
        rationale,
        author: author || null,
        ...(typeof meta.review === 'function' ? { review: meta.review } : {}),
        operations: batch.operations,
        baseRevision: batch.expectedRevision,
        footprint: proposalFootprint(getState(), batch.operations),
        status: 'pending',
        createdAt: new Date().toISOString(),
        signature,
      };
      proposals.push(proposal);
      proposalRequests.add(proposal.requestId);
      const closed = proposals.filter((value) => proposalStatus(value) !== 'pending');
      for (const value of closed.slice(0, Math.max(0, proposals.length - 20)))
        proposals.splice(proposals.indexOf(value), 1);
      publishProposals();
      return viewProposal(proposal);
    },
    close_proposals() {
      let closed = 0;
      for (const proposal of proposals)
        if (proposal.status === 'pending' && !proposal.reviewing) {
          proposal.status = 'stale';
          closed++;
        }
      if (closed) publishProposals();
      return closed;
    },
    withdraw_proposal(input) {
      const { id: proposalId } = z.object({ id }).strict().parse(input);
      const proposal = proposals.find((value) => value.id === proposalId);
      if (!proposal || proposal.status !== 'pending') return null;
      proposal.status = 'withdrawn';
      publishProposals();
      return viewProposal(proposal);
    },
    async review_proposal(input) {
      const { id: proposalId, decision } = reviewProposalSchema.parse(input);
      const proposal = proposals.find((value) => value.id === proposalId);
      if (!proposal) throw new EditorApiError('NOT_FOUND', `Unknown proposal: ${proposalId}`);
      if (proposalStatus(proposal) === 'stale') {
        proposal.status = 'stale';
        publishProposals();
      }
      if (proposal.status !== 'pending')
        throw new EditorApiError('PROPOSAL_CLOSED', `This proposal is already ${proposal.status}.`);
      if (proposal.reviewing)
        throw new EditorApiError('BUSY', 'This proposal is already being reviewed.');
      if (decision === 'reject') {
        if (proposal.review) {
          proposal.reviewing = true;
          try {
            await proposal.review('reject');
          } finally {
            proposal.reviewing = false;
          }
        }
        proposal.status = 'rejected';
        publishProposals();
        return viewProposal(proposal);
      }
      if (proposal.review) {
        if (isBusy())
          throw new EditorApiError('BUSY', 'Finish the current interaction before approving.');
        proposal.reviewing = true;
        try {
          const result = await proposal.review('approve');
          proposal.status = 'approved';
          proposal.resultRevision = result?.revision ?? null;
          publishProposals();
          return { ...viewProposal(proposal), ...result };
        } finally {
          proposal.reviewing = false;
        }
      }
      const batch = batchSchema.parse({
        requestId: proposal.requestId,
        expectedRevision: getRevision(),
        label: proposal.label,
        operations: proposal.operations,
      });
      const result = await commitAgent(
        batch,
        'batch',
        () => prepareBatch(batch, getState(), getCatalog(), materials),
        { proposal: true },
      );
      proposal.status = 'approved';
      proposal.resultRevision = result.revision;
      publishProposals();
      return { ...viewProposal(proposal), ...result };
    },
    diagnostics() {
      const state = getState(),
        issues = collectPlanIssues(state.furniture, projectWalls(state));
      return { revision: getRevision(), summary: chooseIssueSummary(issues), issues };
    },
    async undo_agent_batch({ expectedRevision }) {
      ready(expectedRevision);
      if (lastAgentRevision !== expectedRevision)
        throw new EditorApiError(
          'UNDO_CONFLICT',
          'Only the most recent unchanged agent batch can be undone through this tool.',
        );
      undo();
      lastAgentRevision = null;
      try {
        await flush();
        return { revision: getRevision(), persistence: 'saved' };
      } catch {
        return { revision: getRevision(), persistence: 'failed' };
      }
    },
    capture_view: async () => ({ mimeType: 'image/png', data: (await capture()).split(',')[1] }),
    async set_view({ mode }) {
      if (!['2d', '3d'].includes(mode))
        throw new EditorApiError('INVALID_VIEW', 'Choose 2d or 3d.');
      if (isBusy()) throw new EditorApiError('BUSY', 'Finish the current interaction first.');
      await setView(mode);
      return { mode };
    },
  };
}
