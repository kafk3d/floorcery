import { z } from 'zod';
import type { Furniture, Point, Project, SavedQuote } from '../types/project.ts';
import type { CatalogItem, Materials } from '../types/catalog.ts';
import type { Translate, ViewMode } from '../types/editor.ts';
import type { StairFurniture } from '../furniture/models/stairSpec.ts';
import type { RenderRequest } from '../render/renderRequest.ts';
import type { RenderCaptureResult } from '../services/renderCapture.ts';
import type { WallPlacement } from '../furniture/models/serviceWalls.ts';
import { estimateSettingsWriteSchema, quoteReadSchema } from '../catalog/contracts.ts';
import { rightsRecords } from '../catalog/rights.ts';
import { createProjectQuote } from '../estimates/quoteEngine.ts';
import { projectFinishesSchema } from '../materials/projectFinishes.ts';
import {
  resolveCatalogItem,
  placementProperties,
  searchCatalog,
} from '../services/catalogIndex.ts';
import { projectCeilingHeight } from '../architecture/core/projectHeights.ts';
import { collectPlanIssues, chooseIssueSummary } from './planDiagnostics.ts';
import {
  furniturePropertyFields,
  applyFurnitureProperties,
  maxFrontClearance,
} from '../models/furnitureSpec.ts';
import {
  applyRoomPlan,
  followRoomsLocally,
  followWallsSync,
  keepUnchangedRooms,
  planRoomSync,
  roomSyncProblem,
  roomsOutOfStep,
} from '../architecture/core/roomDetection.ts';
import {
  geometryOperations,
  applyGeometryOperation,
  GeometryError,
  updateRoomGeometry,
  validateRoomGeometry,
  normalizeProjectGeometry,
  floorPlanSchema,
  pair,
  projectWalls,
  roomPolygon,
  doorGlassFields,
  startsClosedSchema,
  wallMoveDistance,
} from './projectGeometry.ts';
import { batchWarnings } from './batchWarnings.ts';
import { projectSchema, validateProject } from '../services/projectValidation.ts';
import { collectInsights, summarizeInsights } from '../insights/insightEngine.ts';
import { checkApplianceClearance, checkOpeningClearance } from '../insights/openingClearance.ts';
import { sashHinges, sashSides } from '../architecture/core/windowSpec.ts';
import { roomUses } from '../insights/roomUses.ts';
import { captureBaseline } from '../architecture/core/phases.ts';
import {
  isServicePoint,
  mountServicePoint,
  serviceOptions,
} from '../furniture/models/serviceTypes.ts';
import {
  applyInstallationDefaults,
  followInstallation,
  installationPatchSchema,
  patchInstallation,
} from '../installation/installationSettings.ts';
import {
  applyStairProperties,
  isStair,
  mountStair,
  stairLimits,
  stairOptions,
  syncStair,
} from '../furniture/models/stairSpec.ts';
import {
  activeWalls,
  resolveWallPlacement,
  wallMetrics,
  WallPlacementError,
} from '../furniture/models/serviceWalls.ts';
import { projectOpenings } from '../architecture/core/openings.ts';
import { createWorkPlan, workPlanSettingsSchema } from '../estimates/workPlan.ts';
import { planFacts } from '../insights/planFacts.ts';
import { readableId, usedIds } from '../models/readableIds.ts';
import { tidyIds } from './tidyIds.ts';
import {
  applyNoteOperation,
  attachmentOperation,
  findNotes,
  NoteError,
  noteOperations,
  noteOperationTypes,
  pruneAttachments,
} from '../homeRecord/notes.ts';
import { compareReplacementFit } from '../homeRecord/replacementFit.ts';
import { systemConnections } from '../furniture/models/serviceSystems.ts';
import {
  applySystemOperation,
  connectToSystem,
  describeSystems,
  systemFootprint,
  systemOperations,
  systemOperationTypes,
  SystemOperationError,
} from './systemOperations.ts';
import {
  applyBidOperation,
  BidError,
  bidOperations,
  bidOperationTypes,
} from '../estimates/bids.ts';
import {
  compareBids,
  compareBidsSchema,
  questionLetter,
  questionText,
} from '../estimates/bidComparison.ts';
import { contractorBill } from '../estimates/contractorBill.ts';
import { renderRequestSchema } from '../render/renderRequest.ts';
import {
  flooringWaste,
  layoutPatterns,
  normalLayout,
  searchFlooring,
} from '../catalog/flooring.ts';
import {
  activeLevelId,
  addLevel,
  allFurniture,
  levelContent,
  levelCopyModes,
  levelObjectIds,
  LevelError,
  levelProject,
  levelProjects,
  levelScoped,
  levelStack,
  maxLevels,
  removeLevel,
  slabLimits,
  stairTarget,
  syncLevelStairs,
  updateLevel,
  withLevel,
} from '../architecture/core/levels.ts';

const id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9:_-]+$/);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const levelId = z
  .string()
  .regex(/^[a-zA-Z0-9:_-]{1,60}$/)
  .describe('Level ID from get_project levels.');
const coordinate = z.number().finite().min(-1000000).max(1000000);
const dimension = z.number().finite().min(10).max(100000);
const frontClearance = z.number().int().min(1).max(maxFrontClearance);
export const insightsInputSchema = z.strictObject({
  levelId: levelId.optional(),
  objectId: id
    .optional()
    .describe('Object ID of a dishwasher, fridge, drawer cabinet, or side-hung window.'),
  applianceId: id
    .optional()
    .describe('Object ID of a dishwasher or fridge for a front clearance check.'),
  frontClearance: frontClearance
    .optional()
    .describe(
      'Optional what-if clearance in mm for an appliance or drawer cabinet. Omit to use the saved requirement.',
    ),
});
const furniturePatch = z
  .object({
    name: z.string().min(1).max(120).optional(),
    cx: coordinate.optional(),
    cy: coordinate.optional(),
    w: dimension.optional(),
    d: dimension.optional(),
    rot: z
      .number()
      .finite()
      .min(-36000)
      .max(36000)
      .optional()
      .describe(
        'Rotation in degrees, clockwise seen from above. At 0 the back or head faces the top edge of the plan and the front faces the bottom edge; 90 turns the back to the right, 180 to the bottom, 270 to the left. Example: a bed whose headboard should sit against the left wall uses rot 270, not 0.',
      ),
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
    frontClearance: z
      .number()
      .int()
      .min(0)
      .max(maxFrontClearance)
      .optional()
      .describe(
        'Required front depth for a dishwasher, fridge or drawer cabinet in mm. Zero clears it.',
      ),
    sashHinge: z.enum(sashHinges).optional(),
    sashSide: z.enum(sashSides).optional(),
    sashWidth: z
      .number()
      .int()
      .min(0)
      .max(maxFrontClearance)
      .optional()
      .describe('Measured width of a side-hung sash in mm. Zero clears it.'),
    enclosure: z.boolean().optional(),
    hood: z.boolean().optional(),
    uppers: z.boolean().optional(),
    fixtures: z.boolean().optional(),
    handles: z.boolean().optional(),
    topColor: color.optional(),
    drawers: z.boolean().optional(),
    startsClosed: startsClosedSchema.optional(),
    ...doorGlassFields,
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
    diameter: z
      .number()
      .int()
      .min(20)
      .max(stairLimits.diameter.max)
      .optional()
      .describe(
        'Drains: pipe diameter in mm, 20 to 200. Spiral staircases: overall diameter in mm, 1200 to 2600.',
      ),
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
    landingType: z
      .enum(stairOptions.landingType)
      .optional()
      .describe(
        'L and U staircases: landing for a flat landing, or winders for tapered treads that turn the corner (3 on an L, 6 on a U) and shorten the stair.',
      ),

    openRisers: z.boolean().optional().describe('Staircases: open instead of closed risers.'),
    walkLine: z.boolean().optional().describe('Staircases: draw the walk line arrow on the plan.'),
    openingAbove: z
      .boolean()
      .optional()
      .describe('Staircases: draw the floor opening above as a dashed outline.'),
    toLevel: levelId
      .nullable()
      .optional()
      .describe(
        'Staircases: level the stair climbs to. The rise follows the level elevations and the upper level gets a floor opening with railings. New stairs link to the level above by default; null unlinks.',
      ),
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
const levelOperations = [
  z
    .object({
      type: z.literal('addLevel'),
      level: z
        .object({
          id: levelId.describe('New unique level ID, such as level-2.'),
          name: z.string().min(1).max(60).optional().describe('Name such as First floor.'),
          slab: z
            .number()
            .int()
            .min(slabLimits.min)
            .max(slabLimits.max)
            .optional()
            .describe('Floor structure thickness below this level in mm. Defaults to 250.'),
        })
        .strict(),
      position: z.enum(['above', 'below']).default('above'),
      relativeTo: levelId.optional().describe('Defaults to the active level.'),
      copyFrom: levelId.optional().describe('Level to copy from. Defaults to relativeTo.'),
      copy: z
        .enum(levelCopyModes)
        .default('none')
        .describe(
          'none starts empty with the same ceiling height; exterior copies outer and structural walls; walls copies every wall; all also copies rooms and objects. Copies get new IDs prefixed with the level ID.',
        ),
    })
    .strict()
    .describe(
      `Add a storey. Levels share the plan coordinates, so walls copied up stay aligned. At most ${maxLevels} levels.`,
    ),
  z
    .object({
      type: z.literal('updateLevel'),
      id: levelId,
      patch: z
        .object({
          name: z.string().min(1).max(60).nullable().optional(),
          slab: z.number().int().min(slabLimits.min).max(slabLimits.max).optional(),
          elevation: z
            .number()
            .int()
            .min(-100000)
            .max(100000)
            .optional()
            .describe('Fix this level at an elevation in mm; the others derive from it.'),
        })
        .strict(),
    })
    .strict()
    .describe('Rename a level or change its slab. Change its height with updateArchitecture.'),
  z
    .object({
      type: z.literal('removeLevel'),
      id: levelId,
      removeContent: z
        .literal(true)
        .describe('Confirms that the walls, rooms and objects on the level are deleted.'),
    })
    .strict(),
];
const levelOperationTypes = new Set(levelOperations.map((schema) => schema.shape.type.value));
const targeted = <T extends z.ZodObject<{ type: z.ZodLiteral<string> }>>(schema: T): T => {
  if (!levelScoped.has(schema.shape.type.value)) return schema;
  const extended = schema.extend({
    levelId: levelId
      .optional()
      .describe(
        'Level this operation edits. Defaults to the batch levelId, then the active level.',
      ),
  });
  return (schema.description ? extended.describe(schema.description) : extended) as unknown as T;
};
const operationSchemas = [
  ...levelOperations,
  ...geometryOperations,
  ...systemOperations,
  z.object({ type: z.literal('setProjectFinishes'), finishes: projectFinishesSchema }).strict(),
  z
    .object({
      type: z.literal('setEstimateSettings'),
      settings: estimateSettingsWriteSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('setInstallation'),
      patch: installationPatchSchema,
      moveExisting: z
        .boolean()
        .optional()
        .describe(
          'Also update the points on every level that still have the previous default height or face. Points with their own height stay.',
        ),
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
  z.object({ type: z.literal('tidyIds') }).strict(),
  z.object({ type: z.literal('updateWorkPlan'), patch: workPlanSettingsSchema }).strict(),
  z
    .object({
      type: z.literal('setDismissedInsights'),
      ids: z.array(z.string().min(1).max(200)).max(500),
    })
    .strict(),
  z.object({ type: z.literal('syncRoomsWithWalls') }).strict(),
  z
    .object({
      type: z.literal('addFurniture'),
      catalogId: id,
      id: id.optional(),
      cx: coordinate.optional().describe('Centre X in mm. Required unless wall is given.'),
      cy: coordinate.optional().describe('Centre Y in mm. Required unless wall is given.'),
      rot: z
        .number()
        .finite()
        .default(0)
        .describe(
          'Rotation in degrees, clockwise seen from above. At 0 the back or head faces the top edge of the plan and the front faces the bottom edge; 90 turns the back to the right, 180 to the bottom, 270 to the left. Example: a bed whose headboard should sit against the left wall uses rot 270, not 0.',
        ),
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
          poly: roomPolygon.optional(),
          at: pair.optional(),
          use: z.enum(roomUses).nullable().optional(),
          layout: z
            .object({
              pattern: z
                .enum(layoutPatterns)
                .describe(
                  'straight offsets rows by a third, brick by half, random varies the joints.',
                ),
              angle: z
                .number()
                .finite()
                .min(-360)
                .max(360)
                .describe('Board direction in degrees clockwise from the plan x axis.'),
            })
            .strict()
            .nullable()
            .optional()
            .describe('Laying pattern and direction for flooring products. null clears it.'),
        })
        .strict(),
    })
    .strict(),
  ...noteOperations,
  ...bidOperations,
].map(targeted);
type OperationSchema = (typeof operationSchemas)[number];
const batchOf = (operations: (OperationSchema | typeof attachmentOperation)[]) =>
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
      levelId: levelId
        .optional()
        .describe(
          'Level that walls, rooms, openings, objects and measurements in this batch edit, unless an operation names its own levelId. Defaults to the active level.',
        ),
      operations: z
        .array(z.discriminatedUnion('type', operations as [OperationSchema, ...OperationSchema[]]))
        .min(1)
        .max(100)
        .describe(
          'Between 1 and 100 operations applied in order as one undo step. Read get_project_schema for every operation type.',
        ),
    })
    .strict();
export const batchSchema = batchOf(operationSchemas);
export const editorBatchSchema = batchOf([...operationSchemas, attachmentOperation]);
export type BatchOperation = z.infer<(typeof operationSchemas)[number]> & { levelId?: string };
export type BatchCommand = z.infer<typeof batchSchema>;
export type BatchInput = z.input<typeof batchSchema>;
export type ReplaceCommand = z.infer<typeof replaceProjectSchema>;
export type MoveReport = { moved: string[]; stretched: string[] };
export type OperationOf<T extends BatchOperation['type']> = Extract<BatchOperation, { type: T }>;
type FurnitureOp = OperationOf<'updateFurniture' | 'removeFurniture'>;
type UpdateFurnitureOp = OperationOf<'updateFurniture'>;
type WallDraft = NonNullable<UpdateFurnitureOp['wall']> & { near?: number };
type FieldView = {
  key: string;
  type: string;
  min?: number;
  max?: number;
  options?: { value: string }[];
};
export type BatchResult = {
  changed: boolean;
  revision: number;
  created: string[];
  persistence: 'saved' | 'unchanged' | 'failed';
  message?: string;
  movedWalls?: string[];
  stretchedWalls?: string[];
  warnings?: ReturnType<typeof batchWarnings>;
};
export type ProposalStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'stale';
export type ProposalReview = (
  decision: 'approve' | 'reject',
) => Promise<{ revision?: number } | undefined>;
export type ProposalMeta = { author?: unknown; review?: ProposalReview };
export type Proposal = {
  id: string;
  requestId: string;
  label: string;
  rationale: string;
  author: string | null;
  review?: ProposalReview;
  operations: BatchOperation[];
  baseRevision: number;
  footprint: string;
  status: ProposalStatus;
  createdAt: string;
  signature: string;
  reviewing?: boolean;
  resultRevision?: number | null;
};
export type ProposalView = Omit<Proposal, 'footprint' | 'signature' | 'review' | 'reviewing'>;
export type PreparedBatch = {
  batch: BatchCommand;
  next: Project;
  created: string[];
  moves: MoveReport;
};
export type EditorApiOptions = {
  getState: () => Project;
  getRevision: () => number;
  getCatalog: () => CatalogItem[];
  materials: Materials;
  transact: (next: Project, label: string) => boolean;
  undo: () => void;
  isBusy?: (origin?: EditOrigin) => boolean;
  flush?: () => Promise<void>;
  capture: () => Promise<string>;
  prepareRender?: (request: RenderRequest) => Promise<RenderCaptureResult>;
  setView: (mode: ViewMode | undefined, options: { levelId?: string }) => Promise<void>;
  onProposalsChange?: (proposals: ProposalView[]) => void;
  label?: (value: string) => string;
  translate?: Translate;
};
export type EditorApi = {
  get_project(input?: unknown): Record<string, unknown>;
  search_catalog(input?: unknown): Record<string, unknown>[];
  search_flooring(input?: unknown): Record<string, unknown>;
  get_catalog_item(input: { id: string }): Record<string, unknown>;
  get_estimate(input?: Record<string, unknown>): ReturnType<typeof createProjectQuote>;
  get_work_plan(): Record<string, unknown>;
  get_room_facts(input?: { levelId?: string; roomId?: string }): Record<string, unknown>;
  get_project_schema(): ReturnType<typeof getProjectSchema>;
  get_systems(): Record<string, unknown>;
  check_replacement_fit(input: unknown): Record<string, unknown>;
  apply_batch(input: unknown, meta?: { origin?: string }): Promise<BatchResult>;
  find_notes(input?: Record<string, unknown>): Record<string, unknown>;
  compare_bids(input?: Record<string, unknown>): Record<string, unknown>;
  set_floor_plan(input: unknown): Promise<BatchResult>;
  replace_project(input: unknown): Promise<BatchResult>;
  get_insights(input?: unknown): Record<string, unknown>;
  propose_batch(input: unknown, meta?: ProposalMeta): ProposalView;
  close_proposals(): number;
  withdraw_proposal(input: unknown): ProposalView | null;
  review_proposal(input: unknown): Promise<ProposalView & Partial<BatchResult>>;
  diagnostics(input?: unknown): Record<string, unknown>;
  undo_agent_batch(input: { expectedRevision: number }): Promise<{
    revision: number;
    persistence: 'saved' | 'failed';
  }>;
  capture_view(input?: unknown): Promise<{ mimeType: string; data: string }>;
  set_view(input: { mode?: ViewMode; levelId?: string }): Promise<{
    mode?: ViewMode;
    activeLevelId: string;
    revision: number;
  }>;
  prepare_render(input?: unknown): Promise<{
    mimeType: string;
    data: string;
    revision: number;
    request: RenderRequest;
    angles: number;
    brief: RenderCaptureResult['brief'];
  }>;
};
export function batchOperations(batch: BatchCommand): BatchOperation[] {
  return batch.levelId
    ? batch.operations.map((operation: BatchOperation) =>
        levelScoped.has(operation.type) && !operation.levelId
          ? { ...operation, levelId: batch.levelId }
          : operation,
      )
    : batch.operations;
}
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
export function prepareProjectReplacement(
  input: unknown,
  materials: Materials,
): { command: ReplaceCommand; next: Project; created: string[] } {
  const command = replaceProjectSchema.parse(input);
  const next = validateProject(command.project);
  for (const level of levelStack(next))
    withLevel(next, level.id, () => {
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
      validateRoomGeometry(next, materials);
    });
  next.layoutType ||= 'empty';
  syncLevelStairs(next);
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
  'levels',
  'levelTargeting',
  'stairLevelLinks',
  'splitView',
  'flooringProducts',
  'roomFacts',
  'readableIds',
];
export function getProjectSchema() {
  return {
    schemaVersion: 2,
    units: 'mm',
    wallCoordinates:
      'Walls are centre lines (start and end) with a thickness centred on them. Room polygons trace the inner wall faces, so a room area is the clear floor inside the walls. Opening offset is measured from wall.start along the centre line. Room polygons close implicitly; do not repeat the first vertex. moveWall moves a whole wall and carries its joined walls and openings.',
    floorPlan: z.toJSONSchema(floorPlanSchema),
    batch: z.toJSONSchema(batchSchema),
    project: z.toJSONSchema(projectSchema),
    capabilities,
    notes:
      'project.notes records facts about furniture, service points, rooms, walls or the whole home, each with a kind, a source (provenance) and optional date, status and attachment IDs. project.attachments lists file metadata only; files stay in the browser and cannot be uploaded by agents. Wall photos are historical evidence with a dated face and optional measured offset and height. Notes whose object was removed stay in the project as detached notes.',
    systemConnections,
    levels:
      'A project is one building. levels lists its storeys bottom to top; each has an ID, a name, a slab (structure below its floor, default 250 mm) and a height (its ceiling height). Elevations derive from the heights and slabs. All levels share the plan coordinates. Furniture, wall, room and opening IDs must be unique across levels, so prefix them per level (g-, l1-). Set levelId on a batch or an operation to edit a level other than the active one, and use addLevel with copy: exterior to start an upper floor from the outer walls. A staircase links to the level above (toLevel); its rise follows the levels and the upper level gets a floor opening with railings. Use separate plans only for separate homes or design variants.',
    bids: 'project.bids holds the quotes contractors sent back for the contractor package. Every amount is an integer in minor units of the quote currency, and each line refers to a bill line by its Ref. A line is priced, allowance, included-elsewhere (in a lump sum or another line), excluded or question; a bill line the quote does not mention is missing. Use compare_bids to read the comparison.',
  };
}

export class EditorApiError extends Error {
  declare code: string;
  declare details: unknown;
  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
function footprintOf(project: Project, operation: BatchOperation): unknown {
  const furniture = (id: string | undefined) =>
    project.furniture?.find((item) => item.id === id) ?? null;
  const room = (id: string) => [
    project.rooms?.[id] ?? null,
    project.architecture?.rooms?.find((value) => value.id === id) ?? null,
  ];
  const wall = (id: string) => projectWalls(project).find((value) => value.id === id) ?? null;
  if (['addFurniture', 'updateFurniture', 'removeFurniture'].includes(operation.type))
    return furniture((operation as { id?: string }).id);
  if (['updateOpening', 'removeOpening'].includes(operation.type))
    return furniture((operation as { id: string }).id);
  if (operation.type === 'addOpening') return furniture(operation.opening.id);
  if ((systemOperationTypes as string[]).includes(operation.type))
    return systemFootprint(project, operation as Parameters<typeof systemFootprint>[1]);
  if (['updateRoom', 'removeRoom'].includes(operation.type))
    return room((operation as { id: string }).id);
  if (operation.type === 'addRoom') return room(operation.room.id);
  if (['updateWall', 'moveWall', 'removeWall'].includes(operation.type))
    return [
      wall((operation as { id: string }).id),
      project.furniture?.filter((item) => item.wallId === (operation as { id: string }).id),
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
  if (operation.type === 'setInstallation')
    return [
      project.installation ?? null,
      operation.moveExisting ? allFurniture(project).filter(isServicePoint) : null,
    ];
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
    return project.bids?.find((bid) => bid.id === (operation as { id: string }).id) ?? null;
  if (['addNote', 'updateNote', 'removeNote'].includes(operation.type))
    return project.notes?.find((note) => note.id === (operation as { id: string }).id) ?? null;
  return null;
}
export function proposalFootprint(project: Project, operations: BatchOperation[]): string {
  const stack = levelStack(project).map(({ id, name, slab, height, elevation }) => ({
    id,
    name,
    slab,
    height,
    elevation,
  }));
  return JSON.stringify(
    operations.map((operation) => {
      if ((levelOperationTypes as Set<string>).has(operation.type))
        return [
          stack,
          operation.type === 'removeLevel' ? levelSummary(project, operation.id) : null,
        ];
      if (!levelScoped.has(operation.type)) return footprintOf(project, operation);
      const target = operation.levelId ?? activeLevelId(project);
      if (!stack.some((level) => level.id === target)) return null;
      return footprintOf(levelProject(project, target), operation);
    }),
  );
}
function levelSummary(project: Project, id: string) {
  try {
    return levelContent(project, id);
  } catch {
    return null;
  }
}
const placementWalls = (project: Project) => activeWalls(projectWalls(project), project.demolished);
function setProperties(item: Furniture, patch: Partial<Furniture>, ceilingHeight: number): void {
  try {
    applyFurnitureProperties(item, patch, { ceilingHeight });
  } catch (error) {
    throw new EditorApiError('INVALID_PROPERTY', (error as Error).message);
  }
}
function systemStep<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof SystemOperationError) throw new EditorApiError(error.code, error.message);
    throw error;
  }
}
function placeOnWall(
  project: Project,
  item: Furniture,
  placement: NonNullable<OperationOf<'addFurniture' | 'updateFurniture'>['wall']>,
  patch: Partial<Furniture> = {},
): void {
  if (Number.isFinite(placement.height) && ('elev' in patch || 'mountingHeight' in patch))
    throw new EditorApiError(
      'INVALID_PLACEMENT',
      'Give the height once: wall.height or properties.elev/mountingHeight.',
    );
  try {
    resolveWallPlacement(
      item,
      {
        ...(placement as WallPlacement),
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
function linkStair(
  project: Project,
  item: StairFurniture,
  toLevel: string | null | undefined,
  placed: boolean = true,
): void {
  if (!toLevel) {
    delete item.toLevel;
    return;
  }
  const stack = levelStack(project),
    own = stack.find((level) => level.id === activeLevelId(project))!,
    target = stack.find((level) => level.id === toLevel);
  if (!target) throw new EditorApiError('NOT_FOUND', `Unknown level: ${toLevel}`);
  if (target.elevation <= own.elevation)
    throw new EditorApiError('INVALID_PROPERTY', `Level ${toLevel} is not above level ${own.id}.`);
  item.toLevel = toLevel;
  const rise = Math.min(
    stairLimits.rise.max,
    Math.max(stairLimits.rise.min, Math.round(target.elevation - own.elevation)),
  );
  if (placed) applyStairProperties(item, { rise }, { ceilingHeight: own.height });
  else syncStair(Object.assign(item, { rise }), { ceilingHeight: own.height });
}
function geometryStep<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof GeometryError) throw new EditorApiError(error.code, error.message);
    throw error;
  }
}
function reportMovedWalls(previous: Project, next: Project, moves: MoveReport): void {
  const before = new Map(projectWalls(previous).map((wall) => [wall.id, wall]));
  for (const wall of projectWalls(next)) {
    const old = before.get(wall.id);
    if (!old) continue;
    const moved = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) > 0.5;
    const start = moved(old.start, wall.start),
      end = moved(old.end, wall.end);
    if (start && end) moves.moved.push(wall.id);
    else if (start || end) moves.stretched.push(wall.id);
  }
}
function applyMoveWall(
  next: Project,
  operation: OperationOf<'moveWall'>,
  materials: Materials,
  moves: MoveReport = { moved: [], stretched: [] },
): void {
  const wall = projectWalls(next).find((value) => value.id === operation.id);
  if (!wall)
    throw new EditorApiError(
      'NOT_FOUND',
      `Unknown wall: ${operation.id}. Read the wall IDs with get_project and retry.`,
    );
  if (Math.abs(geometryStep(() => wallMoveDistance(wall, operation))) < 1e-9) return;
  const previous = structuredClone(next);
  geometryStep(() => applyGeometryOperation(next, operation, materials, []));
  reportMovedWalls(previous, next, moves);
  followRoomsLocally(previous, next);
  if (roomsOutOfStep(next).length) {
    const plan = followWallsSync(previous, next, { materials });
    if (plan) {
      applyRoomPlan(next, plan);
      keepUnchangedRooms(previous, next);
    }
  }
  refuseRoomLoss(previous, next, operation);
}
function refuseRoomLoss(
  previous: Project,
  next: Project,
  operation: OperationOf<'moveWall'>,
): void {
  const distance = Math.round(
    wallMoveDistance(
      projectWalls(previous).find((w) => w.id === operation.id)!,
      operation,
    ),
  );
  const label = (project: Project, id: string): string =>
    project.rooms?.[id]?.name ?? project.architecture?.rooms?.find((r) => r.id === id)?.name ?? id;
  const nextIds = new Set((next.architecture?.rooms || []).map((room) => room.id));
  const lost = (previous.architecture?.rooms || []).find(
    (room) => Array.isArray(room.poly) && room.poly.length >= 3 && !nextIds.has(room.id),
  );
  if (lost)
    throw new EditorApiError(
      'ROOM_WOULD_BE_LOST',
      `Moving ${operation.id} by ${distance} mm would remove room ${label(previous, lost.id)} (${lost.id}): the wall would run across or close it. Move ${operation.id} less, or remove the room with removeRoom first, then move the wall.`,
    );
  const before = new Set(roomsOutOfStep(previous).map((room) => room.id));
  const stale = roomsOutOfStep(next).find((room) => !before.has(room.id));
  if (stale)
    throw new EditorApiError(
      'ROOM_OUT_OF_STEP',
      `Moving ${operation.id} by ${distance} mm would leave room ${label(next, stale.id)} (${stale.id}) out of step with its walls. Move ${operation.id} less, or move the room's other walls with updateWall in the same batch.`,
    );
}
function applyOperation(
  next: Project,
  operation: BatchOperation,
  {
    catalog,
    materials,
    created,
    now,
    moves,
  }: {
    catalog: CatalogItem[];
    materials: Materials;
    created: string[];
    now: string;
    moves: MoveReport;
  },
): void {
  if (bidOperationTypes.has(operation.type)) {
    try {
      const bidId = applyBidOperation(next, operation as Parameters<typeof applyBidOperation>[1]);
      if (bidId) created.push(bidId);
    } catch (error) {
      if (error instanceof BidError) throw new EditorApiError(error.code, error.message);
      throw error;
    }
    return;
  }
  if (noteOperationTypes.has(operation.type)) {
    try {
      const noteId = applyNoteOperation(
        next,
        operation as Parameters<typeof applyNoteOperation>[1],
        {
          now,
        },
      );
      if (noteId) created.push(noteId);
    } catch (error) {
      if (error instanceof NoteError) throw new EditorApiError(error.code, error.message);
      throw error;
    }
    return;
  }
  if (operation.type === 'setProjectFinishes') {
    next.finishes = operation.finishes;
    return;
  }
  if (operation.type === 'saveQuote') return;
  if (operation.type === 'captureBaseline') {
    next.baseline = captureBaseline(next, { label: operation.label });
    return;
  }
  if (operation.type === 'clearBaseline') {
    delete next.baseline;
    return;
  }
  if (operation.type === 'tidyIds') {
    tidyIds(next);
    return;
  }
  if (operation.type === 'updateWorkPlan') {
    const { status, ...patch } = operation.patch;
    next.workPlan = {
      ...next.workPlan,
      ...patch,
      ...(status ? { status: { ...next.workPlan?.status, ...status } } : {}),
    };
    if (next.workPlan.startDate === null) delete next.workPlan.startDate;
    return;
  }
  if (operation.type === 'syncRoomsWithWalls') {
    const plan = planRoomSync(next, { materials });
    if (!plan)
      throw new EditorApiError(
        'INVALID_ROOMS',
        roomSyncProblem(next) ||
          'Rooms cannot be rebuilt from the walls. Check that every room is closed by walls, then run syncRoomsWithWalls again.',
      );
    applyRoomPlan(next, plan);
    return;
  }
  if (operation.type === 'setInstallation') {
    const previous = next.installation;
    const installation = patchInstallation(previous, operation.patch);
    if (installation) next.installation = installation;
    else delete next.installation;
    if (operation.moveExisting)
      for (const level of levelStack(next))
        withLevel(next, level.id, (floor) =>
          followInstallation(floor.furniture, previous, installation),
        );
    return;
  }
  if (operation.type === 'setDismissedInsights') {
    const dismissed = [...new Set(operation.ids)];
    if (dismissed.length) next.insights = { ...next.insights, dismissed };
    else if (next.insights) {
      delete next.insights.dismissed;
      if (!Object.keys(next.insights).length) delete next.insights;
    }
    return;
  }
  if (operation.type === 'setEstimateSettings') {
    next.estimateSettings = operation.settings;
    return;
  }
  if (operation.type === 'moveWall') return applyMoveWall(next, operation, materials, moves);
  if (
    geometryStep(() =>
      applyGeometryOperation(
        next,
        operation as Parameters<typeof applyGeometryOperation>[1],
        materials,
        created,
      ),
    )
  )
    return;
  if (
    systemStep(() =>
      applySystemOperation(next, operation as Parameters<typeof applySystemOperation>[1], created),
    )
  )
    return;
  if (operation.type === 'addFurniture') {
    const item = resolveCatalogItem(catalog, operation.catalogId);
    if (!item)
      throw new EditorApiError('NOT_FOUND', `Unknown catalog item: ${operation.catalogId}`);
    const objectId = operation.id || readableId(item.type, usedIds(next));
    const owner = levelObjectIds(next).get(objectId);
    if (owner)
      throw new EditorApiError(
        'DUPLICATE_ID',
        owner === activeLevelId(next) || levelStack(next).length < 2
          ? `Object already exists: ${objectId}`
          : `ID ${objectId} is already used on level ${owner}. IDs are unique across levels.`,
      );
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
    applyInstallationDefaults(added, next.installation);
    mountStair(added, ceilingHeight);
    const { system, toLevel, ...properties } = operation.properties || {};
    if (isStair(added))
      linkStair(
        next,
        added,
        toLevel === undefined ? stairTarget(next, activeLevelId(next)) : toLevel,
        false,
      );
    else if (toLevel) throw new EditorApiError('INVALID_PROPERTY', 'Only staircases link levels.');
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
      throw new EditorApiError(
        'NOT_FOUND',
        `Unknown room: ${operation.id}. Read the room IDs with get_room_facts and retry.`,
      );
    if (operation.patch.mat && !Object.hasOwn(materials, operation.patch.mat))
      throw new EditorApiError('INVALID_MATERIAL', `Unknown material: ${operation.patch.mat}`);
    const { use, layout, ...patch } = operation.patch;
    Object.assign(next.rooms[operation.id], patch);
    if (use) next.rooms[operation.id].use = use;
    else if (use === null) delete next.rooms[operation.id].use;
    if (layout) next.rooms[operation.id].layout = normalLayout(layout);
    else if (layout === null) delete next.rooms[operation.id].layout;
    updateRoomGeometry(next, operation.id, patch, materials);
  } else {
    const index = next.furniture.findIndex((item) => item.id === (operation as FurnitureOp).id);
    if (index < 0)
      throw new EditorApiError('NOT_FOUND', `Unknown object: ${(operation as FurnitureOp).id}`);
    if (operation.type === 'removeFurniture') next.furniture.splice(index, 1);
    else {
      const ceilingHeight = projectCeilingHeight(next.architecture, next.demolished);
      const target = next.furniture[index];
      const before = (operation as UpdateFurnitureOp).wall
        ? wallMetrics(target, placementWalls(next))
        : null;
      const { system, toLevel, ...patch } = (operation as UpdateFurnitureOp).patch;
      if (toLevel !== undefined) {
        if (!isStair(target))
          throw new EditorApiError('INVALID_PROPERTY', 'Only staircases link levels.');
        linkStair(next, target, toLevel);
      }
      setProperties(target, patch, ceilingHeight);
      if (system !== undefined) systemStep(() => connectToSystem(next, target, system));
      if ((operation as UpdateFurnitureOp).wall) {
        const wall = { ...(operation as UpdateFurnitureOp).wall } as WallDraft;
        wall.id ??= before?.wall.id;
        if (!wall.id)
          throw new EditorApiError(
            'INVALID_PLACEMENT',
            `Object ${target.id} is not on a wall. Pass wall.id and wall.distance.`,
          );
        const same = before?.wall.id === wall.id;
        if (same && !wall.side && !wall.room) wall.side = before!.side;
        if (same && wall.side === before!.side && !wall.room) wall.near = before!.s;
        if (wall.distance === undefined) {
          if (!same)
            throw new EditorApiError(
              'INVALID_PLACEMENT',
              'Pass wall.distance when moving a point to another wall.',
            );
          wall.distance = wall.from === 'end' ? before!.fromEnd : before!.fromStart;
        }
        placeOnWall(next, target, wall, patch);
      }
    }
  }
}
function levelStep<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof LevelError) throw new EditorApiError(error.code, error.message);
    throw error;
  }
}
function applyLevelOperation(next: Project, operation: BatchOperation, created: string[]): void {
  levelStep(() => {
    if (operation.type === 'addLevel') created.push(addLevel(next, operation));
    else if (operation.type === 'updateLevel') updateLevel(next, operation);
    else removeLevel(next, operation as OperationOf<'removeLevel'>);
  });
}
export function prepareBatch(
  input: BatchInput,
  project: Project,
  catalog: CatalogItem[],
  materials: Materials,
  options: { editor?: boolean; now?: string } = {},
): PreparedBatch {
  const batch = (options.editor ? editorBatchSchema : batchSchema).parse(input);
  const next = plain(project),
    created: string[] = [],
    moves: MoveReport = { moved: [], stretched: [] },
    now = options.now || new Date().toISOString(),
    context = { catalog, materials, created, now, moves };
  for (const operation of batchOperations(batch)) {
    if ((levelOperationTypes as Set<string>).has(operation.type)) {
      applyLevelOperation(next, operation, created);
      continue;
    }
    const run = () => applyOperation(next, operation, context);
    if (!levelScoped.has(operation.type)) run();
    else if (operation.levelId) levelStep(() => withLevel(next, operation.levelId!, run));
    else if (['captureBaseline', 'clearBaseline'].includes(operation.type))
      for (const level of levelStack(next)) withLevel(next, level.id, run);
    else run();
  }
  syncLevelStairs(next);
  const saves = batch.operations.filter((operation) => operation.type === 'saveQuote');
  if (saves.length > 1)
    throw new EditorApiError('INVALID_QUOTE', 'Save at most one quote per batch.');
  if (saves.length) {
    const save = saves[0] as OperationOf<'saveQuote'>;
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
        quote: quote as SavedQuote['quote'],
      },
    ].slice(-10);
    created.push(save.id);
  }
  if (batch.operations.some((operation) => noteOperationTypes.has(operation.type)))
    pruneAttachments(next);
  return { batch, next: validateProject(next), created, moves };
}
export type EditOrigin = 'agent' | 'user';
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
  prepareRender,
  setView,
  onProposalsChange = () => {},
  label = (value) => value,
  translate = (key) => key,
}: EditorApiOptions): EditorApi {
  const fieldsFor = (f: Partial<Furniture>) =>
    furniturePropertyFields(f as Furniture, {
      ceilingHeight: projectCeilingHeight(getState().architecture, getState().demolished),
    });
  const requests = new Map<string, { signature: string; result: Promise<BatchResult> }>();
  const proposals: Proposal[] = [];
  const proposalRequests = new Set<string>();
  let lastAgentRevision: number | null = null;
  const proposalStatus = (proposal: Proposal): ProposalStatus =>
    proposal.status === 'pending' &&
    proposal.baseRevision !== getRevision() &&
    proposalFootprint(getState(), proposal.operations) !== proposal.footprint
      ? 'stale'
      : proposal.status;
  const viewProposal = (proposal: Proposal): ProposalView => {
    const { signature, footprint, review, reviewing, ...value } = proposal;
    return { ...plain(value), status: proposalStatus(proposal) };
  };
  const publishProposals = () => onProposalsChange(proposals.map(viewProposal));
  function ready(expectedRevision: number, origin: EditOrigin = 'agent') {
    if (isBusy(origin))
      throw new EditorApiError('BUSY', 'Finish the current interaction before editing.');
    if (expectedRevision !== getRevision())
      throw new EditorApiError(
        'REVISION_CONFLICT',
        'The project changed. Read it again before applying edits.',
        { revision: getRevision() },
      );
  }
  function commitAgent(
    command: { requestId: string; expectedRevision: number; label: string },
    kind: string,
    prepare: () => { next: Project; created: string[]; moves?: MoveReport },
    { agent = true, proposal = false }: { agent?: boolean; proposal?: boolean } = {},
  ): Promise<BatchResult> {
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
    ready(command.expectedRevision, agent ? 'agent' : 'user');
    const { next, created, moves } = prepare();
    const before = getState();
    const differs = JSON.stringify(next) !== JSON.stringify(before);
    const warnings =
      kind === 'batch'
        ? differs
          ? batchWarnings(before, next, { catalog: getCatalog() })
          : []
        : null;
    const changed = differs && transact(next, command.label),
      revision = getRevision();
    if (changed) lastAgentRevision = agent ? revision : null;
    const movement = {
      ...(moves?.moved.length ? { movedWalls: moves.moved } : {}),
      ...(moves?.stretched.length ? { stretchedWalls: moves.stretched } : {}),
    };
    const result = Promise.resolve()
      .then(() => (changed ? flush() : undefined))
      .then(
        (): BatchResult => ({
          changed,
          revision,
          created,
          persistence: changed ? 'saved' : 'unchanged',
          ...movement,
          ...(warnings ? { warnings } : {}),
        }),
        (): BatchResult => ({
          changed,
          revision,
          created,
          persistence: 'failed',
          message: 'Edits are visible and undoable, but local saving failed.',
          ...movement,
          ...(warnings ? { warnings } : {}),
        }),
      );
    requests.set(command.requestId, { signature, result });

    return result;
  }
  async function showView({ mode, levelId: level }: { mode?: ViewMode; levelId?: string } = {}) {
    if (mode !== undefined && !['2d', 'split', '3d'].includes(mode))
      throw new EditorApiError('INVALID_VIEW', 'Choose 2d, split or 3d.');
    if (level !== undefined && !levelStack(getState()).some((value) => value.id === level))
      throw new EditorApiError('NOT_FOUND', `Unknown level: ${level}`);
    if (mode === undefined && level === undefined)
      throw new EditorApiError('INVALID_VIEW', 'Pass a mode, a levelId or both.');
    if (isBusy()) throw new EditorApiError('BUSY', 'Finish the current interaction first.');
    await setView(mode, { levelId: level });
    return {
      ...(mode ? { mode } : {}),
      activeLevelId: activeLevelId(getState()),
      revision: getRevision(),
    };
  }
  return {
    get_project(input = {}) {
      const { levelId: level } = z.object({ levelId: levelId.optional() }).strict().parse(input);
      const state = getState(),
        stack = levelStack(state);
      if (level && !stack.some((value) => value.id === level))
        throw new EditorApiError('NOT_FOUND', `Unknown level: ${level}`);
      return {
        schemaVersion: 2,
        capabilities,
        revision: getRevision(),
        activeLevelId: activeLevelId(state),
        levels: stack.map(({ id, name, index, elevation, height, slab, active }) => {
          const content = levelContent(state, id);
          return {
            id,
            name,
            index,
            elevation,
            height,
            slab,
            active,
            walls: projectWalls(content).length,
            rooms: content.architecture?.rooms?.length || 0,
            objects: content.furniture?.length || 0,
          };
        }),
        ...(level ? { levelId: level } : {}),
        units: 'mm',
        coordinates: {
          origin: 'plan origin',
          x: 'right',
          y: 'down',
          rotation: 'degrees clockwise',
          position: 'furniture center',
        },
        project: plain(level ? levelProject(state, level) : state),
        propertyDefinitions: Object.fromEntries(
          [...new Set(allFurniture(state).map((item) => item.type))]
            .map((type) => [
              type,
              (fieldsFor({ type }) as FieldView[]).map(({ key, type, min, max, options }) => ({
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
    search_flooring(input = {}) {
      const options = z
        .object({
          query: z.string().max(120).optional(),
          category: z.enum(['laminate', 'vinyl']).optional(),
          market: z
            .string()
            .regex(/^[A-Za-z]{2}$/)
            .optional(),
          limit: z.number().int().min(1).max(100).optional(),
        })
        .strict()
        .parse(input);
      return {
        products: searchFlooring(options).map((product) => ({
          ...product,
          materialId: product.id,
          waste: Object.fromEntries(
            layoutPatterns.map((pattern) => [pattern, flooringWaste({ pattern })]),
          ),
        })),
        note: 'Set a product on a room with updateRoom patch.mat = materialId and choose patch.layout { pattern, angle }. Plank sizes, wear class and pack contents come from the listed source pages; decor tones are approximate.',
      };
    },
    get_catalog_item({ id }) {
      const item = resolveCatalogItem(getCatalog(), id);
      if (!item) throw new EditorApiError('NOT_FOUND', `Unknown catalog item: ${id}`);
      return plain({
        ...item,
        rights: rightsRecords[item.rightsId as keyof typeof rightsRecords] || null,
        properties: fieldsFor({ ...item, ...item.defaults }),
      });
    },
    get_estimate({ levelId: level, ...input } = {}) {
      return createProjectQuote(getState(), {
        ...quoteReadSchema.parse(input),
        ...(level ? { levelId: levelId.parse(level) } : {}),
        catalog: getCatalog(),
        revision: getRevision(),
      });
    },
    get_work_plan() {
      return { revision: getRevision(), ...createWorkPlan(getState(), { catalog: getCatalog() }) };
    },
    get_room_facts({ levelId: level, roomId } = {}) {
      const options = {
        ...(level ? { levelId: levelId.parse(level) } : {}),
        ...(roomId ? { roomId: id.parse(roomId) } : {}),
      };
      const facts = planFacts(getState(), options);
      if (roomId && !facts.rooms.length)
        throw new EditorApiError('NOT_FOUND', `Unknown room: ${roomId}`);
      return { revision: getRevision(), ...facts };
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
        operations: [{ type: 'setFloorPlan' as const, floorPlan, preserveFurniture }],
      };
      return commitAgent(command, 'batch', () =>
        prepareBatch(command, getState(), getCatalog(), materials),
      );
    },
    replace_project(input) {
      const command = replaceProjectSchema.parse(input);
      return commitAgent(command, 'replace', () => prepareProjectReplacement(command, materials));
    },
    get_insights(input = {}) {
      const {
        levelId: level,
        applianceId,
        objectId,
        frontClearance,
      } = insightsInputSchema.parse(input);
      if (applianceId && objectId)
        throw new EditorApiError('INVALID_PROPERTY', 'Pass one objectId or applianceId.');
      if (frontClearance !== undefined && !applianceId && !objectId)
        throw new EditorApiError(
          'INVALID_PROPERTY',
          'Pass objectId or applianceId to check a front clearance.',
        );
      const result = collectInsights(getState(), { catalog: getCatalog() });
      const scoped = result.insights.filter(
        (insight) => !level || !insight.levelId || insight.levelId === level,
      );
      return {
        revision: getRevision(),
        ...result,
        summary: summarizeInsights(scoped),
        insights: scoped.filter((insight) => !insight.dismissed),
        ...(objectId
          ? { openingClearance: checkOpeningClearance(getState(), objectId, frontClearance, level) }
          : {}),
        ...(applianceId
          ? {
              applianceClearance: checkApplianceClearance(
                getState(),
                applianceId,
                frontClearance,
                level,
              ),
            }
          : {}),
        proposals: proposals.map(viewProposal),
      };
    },
    propose_batch(input, meta = {}) {
      const { rationale, ...fields } = proposalSchema.parse(input);
      const author = z.string().trim().min(1).max(60).optional().parse(meta.author);
      const parsed = batchSchema.parse(fields);
      const batch = { ...parsed, operations: batchOperations(parsed) };
      delete batch.levelId;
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
      const proposal: Proposal = {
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
    diagnostics(input = {}) {
      const { levelId: level } = z.object({ levelId: levelId.optional() }).strict().parse(input);
      const floors = levelProjects(getState());
      if (level && !floors.some((floor) => floor.id === level))
        throw new EditorApiError('NOT_FOUND', `Unknown level: ${level}`);
      const issues = floors
        .filter((floor) => !level || floor.id === level)
        .flatMap((floor) =>
          collectPlanIssues(floor.project.furniture, projectWalls(floor.project)).map((issue) =>
            floors.length > 1 ? { ...issue, levelId: floor.id } : issue,
          ),
        );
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
    async capture_view(input = {}) {
      const { levelId: level } = z.object({ levelId: levelId.optional() }).strict().parse(input);
      if (level) await showView({ levelId: level });
      return { mimeType: 'image/png', data: (await capture()).split(',')[1] };
    },
    set_view: (input) => showView(input),
    async prepare_render(input = {}) {
      if (!prepareRender)
        throw new EditorApiError('UNAVAILABLE', 'Rendering is not available in this editor.');
      const request = renderRequestSchema.parse(input);
      if (request.levelId && request.levelId !== activeLevelId(getState()))
        await showView({ levelId: request.levelId });
      const result = await prepareRender(request);
      return {
        mimeType: 'image/png',
        data: result.reference.dataUrl.split(',')[1],
        revision: getRevision(),
        request: result.request,
        angles: result.angles,
        brief: result.brief,
      };
    },
  };
}
