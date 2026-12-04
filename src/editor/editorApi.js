import { z } from 'zod';
import { projectCeilingHeight } from '../architecture/core/projectHeights.js';
import { collectPlanIssues, chooseIssueSummary } from './planDiagnostics.js';
import { furniturePropertyFields, applyFurnitureProperties } from '../models/furnitureSpec.js';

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
    h: dimension.optional(),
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
  })
  .strict();
export const batchSchema = z
  .object({
    requestId: id,
    expectedRevision: z.number().int().nonnegative(),
    label: z.string().min(1).max(120).default('Agent edit'),
    operations: z
      .array(
        z.discriminatedUnion('type', [
          z
            .object({
              type: z.literal('addFurniture'),
              catalogId: id,
              id: id.optional(),
              cx: coordinate,
              cy: coordinate,
              rot: z.number().finite().default(0),
              color: color.optional(),
            })
            .strict(),
          z.object({ type: z.literal('updateFurniture'), id, patch: furniturePatch }).strict(),
          z.object({ type: z.literal('removeFurniture'), id }).strict(),
          z
            .object({
              type: z.literal('updateRoom'),
              id,
              patch: z
                .object({ name: z.string().min(1).max(120).optional(), mat: id.optional() })
                .strict(),
            })
            .strict(),
        ]),
      )
      .min(1)
      .max(100),
  })
  .strict();

export class EditorApiError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
const plain = (value) => JSON.parse(JSON.stringify(value));
export function prepareBatch(input, project, catalog, materials) {
  const batch = batchSchema.parse(input);
  const next = plain(project),
    created = [];
  for (const operation of batch.operations) {
    if (operation.type === 'addFurniture') {
      const item = catalog.find((item) => item.id === operation.catalogId);
      if (!item)
        throw new EditorApiError('NOT_FOUND', `Unknown catalog item: ${operation.catalogId}`);
      const objectId = operation.id || `f-${globalThis.crypto.randomUUID()}`;
      if (next.furniture.some((item) => item.id === objectId))
        throw new EditorApiError('DUPLICATE_ID', `Object already exists: ${objectId}`);
      next.furniture.push({
        id: objectId,
        type: item.type,
        name: item.name,
        cx: operation.cx,
        cy: operation.cy,
        w: item.w,
        d: item.d,
        rot: operation.rot,
        color: operation.color || item.color,
      });
      created.push(objectId);
    } else if (operation.type === 'updateRoom') {
      if (!Object.hasOwn(next.rooms, operation.id))
        throw new EditorApiError('NOT_FOUND', `Unknown room: ${operation.id}`);
      if (operation.patch.mat && !Object.hasOwn(materials, operation.patch.mat))
        throw new EditorApiError('INVALID_MATERIAL', `Unknown material: ${operation.patch.mat}`);
      Object.assign(next.rooms[operation.id], operation.patch);
    } else {
      const index = next.furniture.findIndex((item) => item.id === operation.id);
      if (index < 0) throw new EditorApiError('NOT_FOUND', `Unknown object: ${operation.id}`);
      if (operation.type === 'removeFurniture') next.furniture.splice(index, 1);
      else {
        try {
          applyFurnitureProperties(next.furniture[index], operation.patch);
        } catch (error) {
          throw new EditorApiError('INVALID_PROPERTY', error.message);
        }
      }
    }
  }
  return { batch, next, created };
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
}) {
  const fieldsFor = (f) =>
    furniturePropertyFields(f, {
      ceilingHeight: projectCeilingHeight(getState().architecture, getState().demolished),
    });
  const requests = new Map();
  let lastAgentRevision = null;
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
  function applyBatch(input) {
    const batch = batchSchema.parse(input),
      signature = JSON.stringify(batch);
    const existing = requests.get(batch.requestId);
    if (existing) {
      if (existing.signature !== signature)
        throw new EditorApiError('REQUEST_ID_REUSED', 'Use a new requestId for a different batch.');
      return existing.result;
    }
    ready(batch.expectedRevision);
    const { next, created } = prepareBatch(batch, getState(), getCatalog(), materials);
    const changed =
        JSON.stringify(next) !== JSON.stringify(getState()) && transact(next, batch.label),
      revision = getRevision();
    if (changed) lastAgentRevision = revision;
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
    requests.set(batch.requestId, { signature, result });

    return result;
  }
  return {
    get_project() {
      return {
        schemaVersion: 1,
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
              fieldsFor({ type }).map(({ key, type, min, max }) => ({
                key,
                type,
                min,
                max,
              })),
            ])
            .filter(([, fields]) => fields.length),
        ),
        materials: plain(materials),
      };
    },
    search_catalog({ query = '', limit = 30 } = {}) {
      const filter = String(query).toLowerCase();
      return getCatalog()
        .filter((item) =>
          `${item.name} ${item.type} ${item.category}`.toLowerCase().includes(filter),
        )
        .slice(0, Math.max(1, Math.min(100, Number(limit) || 30)))
        .map((item) => ({ ...item, properties: fieldsFor(item) }));
    },
    apply_batch: applyBatch,
    diagnostics() {
      const state = getState(),
        issues = collectPlanIssues(state.furniture, state.architecture?.wallSegments || []);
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
