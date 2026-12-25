import { z } from 'zod';
import { projectWalls } from '../editor/projectGeometry.ts';
import { levelProjects } from '../architecture/core/levels.ts';
import { projectRooms, roomAt } from '../insights/geometry.ts';
import type {
  Attachment,
  Floor,
  HomeNote,
  NoteTarget,
  Point,
  Polygon,
  Project,
  Wall,
} from '../types/project.ts';
import {
  locateWallPhoto,
  wallPhotoGeometry,
  wallPhotoReferenceFits,
  wallPhotoReferenceSchema,
  wallPhotoRooms,
  wallPhotoSchema,
} from './wallPhotos.ts';
import type { WallPhotoGeometry, WallPhotoLocation } from './wallPhotos.ts';

type ProjectRoom = ReturnType<typeof projectRooms>[number];
type IdTarget = Exclude<NoteTarget, { kind: 'project' }>;
export type WallPhotoRecord = NonNullable<HomeNote['wallPhoto']>;
export type TargetView = {
  kind?: string;
  id?: string;
  exists: boolean;
  type?: string;
  name?: string | null;
  room?: { id: string; name: string } | null;
  rooms?: ({ id: string; name: string } | null | undefined)[];
  position?: Point | null;
  elevation?: number;
  wallId?: string;
  areaM2?: number;
  wallType?: string;
  lengthMm?: number;
  wallPhotoState?: WallPhotoLocation['state'];
  levelId?: string;
};
export type TargetResolver = (
  target?: NoteTarget | null,
  wallPhoto?: WallPhotoRecord,
) => TargetView;
export type FoundNote = {
  note: HomeNote;
  object: TargetView;
  attachments: (Attachment | { id: string; missing: true })[];
};
export type Anchor = {
  kind: 'furniture' | 'room' | 'wall';
  id: string;
  x: number;
  y: number;
  inset?: boolean;
  count: number;
  issue: boolean;
};
export type NoteOperation = z.infer<(typeof noteOperations)[number]>;
export type AttachmentOperation = z.infer<typeof attachmentOperation>;

export const noteKinds = [
  'note',
  'model',
  'manual',
  'warranty',
  'finish',
  'measurement',
  'photo',
  'wallphoto',
  'issue',
  'keep',
  'maintenance',
];
export const noteSources = ['measured', 'document', 'installer', 'occupant', 'inferred'];
export const noteStatuses = ['recorded', 'proposed', 'installed', 'outdated'];
export const noteTargetKinds = ['furniture', 'room', 'wall', 'project'];
export const attachmentTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
];
export const noteLimits = {
  notes: 2000,
  text: 4000,
  attachmentsPerNote: 20,
  attachments: 5000,
  fileBytes: 15 * 1024 * 1024,
  name: 200,
};

export class NoteError extends Error {
  declare code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const recordId = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9:_-]+$/);
const objectId = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[^<>"'&`\\]{1,120}$/, 'IDs cannot contain markup characters.');
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Use a real calendar date as YYYY-MM-DD.');
const stamp = z.string().min(1).max(40);

export const noteTargetSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('project') }).strict(),
    z
      .object({ kind: z.literal('furniture'), id: objectId.describe('Furniture or service ID.') })
      .strict(),
    z.object({ kind: z.literal('room'), id: objectId.describe('Room ID.') }).strict(),
    z
      .object({
        kind: z.literal('wall'),
        id: objectId.describe('Wall ID from architecture.wallSegments.'),
      })
      .strict(),
  ])
  .describe(
    'What the note is about: a furniture item or service point, a room, a wall, or the whole home (project).',
  );
const kind = z
  .enum(noteKinds)
  .describe(
    'note, model (make, model, serial), manual, warranty, finish (paint or tile code), measurement, photo, wallphoto (dated evidence recorded on a wall face), issue, keep (salvage before demolition) or maintenance (part fitted and when).',
  );
const source = z
  .enum(noteSources)
  .describe(
    'Where the fact comes from: measured on site, document (plan, manual, invoice), installer, occupant, or inferred. Use inferred for anything you deduced; never mark a guess as measured.',
  );
const status = z
  .enum(noteStatuses)
  .describe(
    'recorded (current fact), proposed (planned), installed (done) or outdated (no longer true).',
  );
const text = z.string().max(noteLimits.text);
const attachmentIds = z
  .array(recordId)
  .max(noteLimits.attachmentsPerNote)
  .describe('IDs from project.attachments. Agents cannot upload files.');

export const noteSchema = z
  .object({
    id: recordId,
    target: noteTargetSchema,
    kind,
    text,
    source,
    date: isoDate.optional(),
    status: status.optional(),
    attachments: attachmentIds,
    wallPhoto: wallPhotoSchema.optional(),
    createdAt: stamp,
    updatedAt: stamp,
  })
  .passthrough()
  .refine(
    (note) =>
      note.kind === 'wallphoto'
        ? !!note.wallPhoto &&
          note.target.kind === 'wall' &&
          !!note.date &&
          note.attachments.length > 0
        : !note.wallPhoto,
    'A wall photo needs a wall face, a capture date and an attachment.',
  );
export const attachmentSchema = z
  .object({
    id: recordId,
    name: z.string().min(1).max(noteLimits.name),
    type: z.enum(attachmentTypes),
    size: z.number().int().min(0).max(noteLimits.fileBytes),
    createdAt: stamp,
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    width: z.number().int().positive().max(100000).optional(),
    height: z.number().int().positive().max(100000).optional(),
  })
  .passthrough();
export const projectNotesSchema = z.array(noteSchema).max(noteLimits.notes);
export const projectAttachmentsSchema = z.array(attachmentSchema).max(noteLimits.attachments);

export const noteOperations = [
  z
    .object({
      type: z.literal('addNote'),
      id: recordId.optional().describe('Stable note ID. Generated and returned when omitted.'),
      target: noteTargetSchema,
      kind: kind.default('note'),
      text: text.default(''),
      source,
      date: isoDate.optional().describe('When the fact was true, measured or fitted (YYYY-MM-DD).'),
      status: status.optional(),
      attachments: attachmentIds.optional(),
      wallPhoto: wallPhotoReferenceSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('updateNote'),
      id: recordId,
      patch: z
        .object({
          target: noteTargetSchema.optional(),
          kind: kind.optional(),
          text: text.optional(),
          source: source.optional(),
          date: isoDate.nullable().optional(),
          status: status.nullable().optional(),
          attachments: attachmentIds.optional(),
        })
        .strict()
        .describe('Fields to change. Pass null to clear date or status.'),
    })
    .strict(),
  z.object({ type: z.literal('removeNote'), id: recordId }).strict(),
];
export const attachmentOperation = z
  .object({ type: z.literal('addAttachment'), attachment: attachmentSchema.strict() })
  .strict();
export const noteOperationTypes = new Set(['addNote', 'updateNote', 'removeNote', 'addAttachment']);

export function noteTargetExists(project: Project, target: NoteTarget | null | undefined): boolean {
  if (!target || target.kind === 'project') return true;
  return levelProjects(project).some((floor) => floorTargetExists(floor.project, target));
}
function floorTargetExists(project: Floor, target: NoteTarget): boolean {
  if (target.kind === 'furniture')
    return (project.furniture || []).some((item) => item.id === target.id);
  if (target.kind === 'room')
    return (
      Object.hasOwn(project.rooms || {}, target.id) ||
      (project.architecture?.rooms || []).some((room) => room.id === target.id)
    );
  if (target.kind === 'wall') return projectWalls(project).some((wall) => wall.id === target.id);
  return false;
}
export const sameTarget = (a: NoteTarget | null | undefined, b: NoteTarget | null | undefined) =>
  !!a && !!b && a.kind === b.kind && (a.kind === 'project' || a.id === (b as IdTarget).id);
export const targetKey = (target: NoteTarget | null | undefined): string =>
  target?.kind === 'project'
    ? 'project'
    : `${target?.kind}:${(target as IdTarget | null | undefined)?.id}`;

function checkTarget(project: Project, target: NoteTarget): void {
  if (!noteTargetExists(project, target))
    throw new NoteError('NOT_FOUND', `Unknown ${target.kind}: ${(target as IdTarget).id}`);
}
function checkAttachments(project: Project, ids: string[] = []): void {
  if (new Set(ids).size !== ids.length)
    throw new NoteError('INVALID_NOTE', 'List each attachment once.');
  const known = new Set((project.attachments || []).map((item) => item.id));
  const missing = ids.find((value) => !known.has(value));
  if (missing) throw new NoteError('NOT_FOUND', `Unknown attachment: ${missing}`);
}
function checkContent(project: Project, note: HomeNote): void {
  if (note.kind === 'wallphoto') {
    if (!note.wallPhoto || note.target.kind !== 'wall' || !note.date)
      throw new NoteError('INVALID_WALL_PHOTO', 'Choose a wall face and enter the photo date.');
    const attachments = new Map((project.attachments || []).map((item) => [item.id, item]));
    if (
      !note.attachments.length ||
      note.attachments.some((id) => !attachments.get(id)?.type.startsWith('image/'))
    )
      throw new NoteError('INVALID_WALL_PHOTO', 'A wall photo requires image attachments.');
  } else if (note.wallPhoto) {
    throw new NoteError(
      'INVALID_WALL_PHOTO',
      'Keep the wall photo kind to preserve its reference.',
    );
  }
  if (!note.text.trim() && !note.attachments.length)
    throw new NoteError('INVALID_NOTE', 'A note needs text or an attachment.');
}
export function applyNoteOperation(
  project: Project,
  operation: NoteOperation | AttachmentOperation,
  { now = new Date().toISOString() }: { now?: string } = {},
): string | null {
  if (operation.type === 'addAttachment') {
    project.attachments ||= [];
    const existing = project.attachments.find((item) => item.id === operation.attachment.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(operation.attachment))
      throw new NoteError('DUPLICATE_ID', `Attachment already exists: ${operation.attachment.id}`);
    if (!existing) project.attachments.push(operation.attachment);
    return null;
  }
  project.notes ||= [];
  if (operation.type === 'addNote') {
    const id = operation.id || `note-${globalThis.crypto.randomUUID()}`;
    if (project.notes.some((note) => note.id === id))
      throw new NoteError('DUPLICATE_ID', `Note already exists: ${id}`);
    if (project.notes.length >= noteLimits.notes)
      throw new NoteError('LIMIT', `A project can hold at most ${noteLimits.notes} notes.`);
    checkTarget(project, operation.target);
    checkAttachments(project, operation.attachments);
    const note: HomeNote = {
      id,
      target: operation.target,
      kind: operation.kind,
      text: operation.text,
      source: operation.source,
      ...(operation.date ? { date: operation.date } : {}),
      ...(operation.status ? { status: operation.status } : {}),
      attachments: operation.attachments || [],
      createdAt: now,
      updatedAt: now,
    };
    if (operation.wallPhoto) {
      const geometry = note.target.kind === 'wall' && wallPhotoGeometry(project, note.target.id);
      if (!geometry || !wallPhotoReferenceFits(geometry, operation.wallPhoto))
        throw new NoteError('INVALID_WALL_PHOTO', 'The reference must fit the selected wall.');
      const reference = operation.wallPhoto;
      const room = wallPhotoRooms(project, geometry, reference.offsetMm)[reference.face];
      note.wallPhoto = {
        geometry,
        reference,
        ...(room?.name
          ? { recordedRoom: { id: room.id, name: String(room.name).slice(0, 200) } }
          : {}),
      };
    }
    checkContent(project, note);
    project.notes.push(note);
    return id;
  }
  const note = project.notes.find((value) => value.id === operation.id);
  if (!note) throw new NoteError('NOT_FOUND', `Unknown note: ${operation.id}`);
  if (operation.type === 'removeNote') {
    project.notes.splice(project.notes.indexOf(note), 1);
    return null;
  }
  const { date, status, ...patch } = operation.patch;
  if (patch.target && !sameTarget(patch.target, note.target)) {
    if (note.wallPhoto)
      throw new NoteError('INVALID_WALL_PHOTO', 'A wall photo retains its original wall.');
    checkTarget(project, patch.target);
  }
  if (patch.attachments) checkAttachments(project, patch.attachments);
  Object.assign(note, patch);
  if (date) note.date = date;
  else if (date === null) delete note.date;
  if (status) note.status = status;
  else if (status === null) delete note.status;
  checkContent(project, note);
  note.updatedAt = now;
  return null;
}
export function pruneAttachments(project: Project): void {
  if (!project.attachments) return;
  const used = new Set((project.notes || []).flatMap((note) => note.attachments || []));
  project.attachments = project.attachments.filter((item) => used.has(item.id));
  if (!project.attachments.length) delete project.attachments;
  if (project.notes && !project.notes.length) delete project.notes;
}
export function sanitizeNotes<T extends Partial<Project>>(project: T): T {
  if (Array.isArray(project.notes)) {
    project.notes = project.notes.filter(
      (note) => note && typeof note === 'object' && note.target && typeof note.id === 'string',
    );
    for (const note of project.notes) {
      if (!noteKinds.includes(note.kind)) note.kind = 'note';
      if (!noteSources.includes(note.source)) note.source = 'inferred';
      if ('status' in note && !noteStatuses.includes(note.status as string)) delete note.status;
      if (typeof note.text !== 'string') note.text = String(note.text ?? '');
      note.text = note.text.slice(0, noteLimits.text);
      if (!Array.isArray(note.attachments)) note.attachments = [];
      note.attachments = [
        ...new Set(note.attachments.filter((value) => typeof value === 'string')),
      ].slice(0, noteLimits.attachmentsPerNote);
      note.createdAt = typeof note.createdAt === 'string' ? note.createdAt : '';
      note.updatedAt = typeof note.updatedAt === 'string' ? note.updatedAt : note.createdAt;
      if (!note.createdAt) note.createdAt = note.updatedAt = new Date(0).toISOString();
    }
  }
  return project;
}

const centroid = (poly: Polygon): Point => {
  const xs = poly.map((p) => p[0]),
    ys = poly.map((p) => p[1]);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
};
const polygonArea = (poly: Polygon): number =>
  Math.abs(
    poly.reduce((sum, p, index) => {
      const q = poly[(index + 1) % poly.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0),
  ) / 2;
const round = (value: number): number => Math.round(value);
export function createTargetResolver(
  project: Project,
  options: { label?: (value: string) => string } = {},
): TargetResolver {
  const floors = levelProjects(project);
  const resolvers = floors.map(
    (floor) => [floor.id, floorResolver(floor.project, { ...options, levelId: floor.id })] as const,
  );
  if (resolvers.length < 2) return resolvers[0][1];
  return (target, wallPhoto) => {
    if (!target || target.kind === 'project') return resolvers[0][1](target);
    let missing: TargetView | null = null;
    for (const [levelId, resolve] of resolvers) {
      const value = resolve(target, wallPhoto);
      if (value.exists) return { ...value, levelId };
      missing = value;
    }
    return missing as TargetView;
  };
}
function floorResolver(
  project: Floor,
  {
    label = (value: string) => value,
    levelId,
  }: { label?: (value: string) => string; levelId?: string } = {},
): TargetResolver {
  const rooms = projectRooms(project);
  const walls = projectWalls(project);
  const roomView = (room: { id: string; name: string } | null | undefined) =>
    room ? { id: room.id, name: label(room.name) } : null;
  const facing = (wall: Wall) => {
    const dx = wall.end.x - wall.start.x,
      dy = wall.end.y - wall.start.y,
      length = Math.hypot(dx, dy) || 1,
      offset = (wall.thickness || 100) / 2 + 60;
    const mid = { x: (wall.start.x + wall.end.x) / 2, y: (wall.start.y + wall.end.y) / 2 };
    const sides = [1, -1].map((sign) => ({
      x: mid.x + (-dy / length) * offset * sign,
      y: mid.y + (dx / length) * offset * sign,
    }));
    return {
      mid,
      length,
      rooms: [
        ...new Map(
          (sides.map((point) => roomAt(rooms, point)).filter(Boolean) as ProjectRoom[]).map(
            (room) => [room.id, room] as const,
          ),
        ).values(),
      ],
    };
  };
  return (target, wallPhoto) => {
    if (!target || target.kind === 'project')
      return { kind: 'project', exists: true, name: null, room: null, position: null };
    const base = { kind: target.kind, id: target.id };
    if (target.kind === 'furniture') {
      const item = (project.furniture || []).find((value) => value.id === target.id);
      if (!item) return { ...base, exists: false, room: null, position: null };
      const position = { x: round(item.cx), y: round(item.cy) };
      return {
        ...base,
        exists: true,
        type: item.type,
        name: label(item.name || item.type),
        room: roomView(roomAt(rooms, position)),
        position,
        ...(Number.isFinite(item.elev) ? { elevation: item.elev } : {}),
        ...(item.wallId ? { wallId: item.wallId } : {}),
      };
    }
    if (target.kind === 'room') {
      const room = rooms.find((value) => value.id === target.id);
      const settings = project.rooms?.[target.id];
      if (!room && !settings) return { ...base, exists: false, room: null, position: null };
      const at = (room?.poly?.length as number) >= 3 ? centroid(room!.poly) : null;
      return {
        ...base,
        exists: true,
        type: 'room',
        name: label(settings?.name || room?.name || target.id),
        room: { id: target.id, name: label(settings?.name || room?.name || target.id) },
        position: at && { x: round(at.x), y: round(at.y) },
        ...((room?.poly?.length as number) >= 3
          ? { areaM2: Math.round(polygonArea(room!.poly) / 10000) / 100 }
          : {}),
      };
    }
    const wall = walls.find((value) => value.id === target.id);
    const location = wallPhoto && locateWallPhoto(wallPhoto, wall, levelId, rooms);
    const photo = location && { wallPhotoState: location.state };
    const recordedRoom = roomView(wallPhoto?.recordedRoom);
    if (!wall) return { ...base, exists: false, room: recordedRoom, position: null, ...photo };
    const { mid, length, rooms: sides } = facing(wall);
    return {
      ...base,
      exists: true,
      type: 'wall',
      wallType: wall.type || 'partition',
      name: null,
      lengthMm: round(length),
      room: wallPhoto ? recordedRoom : roomView(sides[0]),
      rooms: wallPhoto ? [recordedRoom].filter(Boolean) : sides.map(roomView),
      position: {
        x: round(location?.position?.x ?? mid.x),
        y: round(location?.position?.y ?? mid.y),
      },
      ...photo,
    };
  };
}
export function noteAnchors(project: Project): Anchor[] {
  const anchors = new Map<string, Anchor>();
  const walls = projectWalls(project);
  const rooms = projectRooms(project);
  for (const note of project.notes || []) {
    const key = targetKey(note.target);
    if (anchors.has(key)) {
      const anchor = anchors.get(key)!;
      anchor.count++;
      if (note.kind === 'issue' && note.status !== 'outdated') anchor.issue = true;
      continue;
    }
    let anchor: Omit<Anchor, 'count' | 'issue'> | null = null;
    if (note.target.kind === 'furniture') {
      const item = (project.furniture || []).find(
        (value) => value.id === (note.target as IdTarget).id,
      );
      if (item) {
        const angle = ((Number(item.rot) || 0) * Math.PI) / 180,
          x = item.w / 2,
          y = -item.d / 2;
        anchor = {
          kind: 'furniture',
          id: item.id,
          x: item.cx + x * Math.cos(angle) - y * Math.sin(angle),
          y: item.cy + x * Math.sin(angle) + y * Math.cos(angle),
        };
      }
    } else if (note.target.kind === 'room') {
      const room = rooms.find((value) => value.id === (note.target as IdTarget).id);
      if (room) {
        const xs = room.poly.map((p) => p[0]),
          ys = room.poly.map((p) => p[1]);
        anchor = { kind: 'room', id: room.id, x: Math.max(...xs), y: Math.min(...ys), inset: true };
      }
    } else if (note.target.kind === 'wall') {
      const wall = walls.find((value) => value.id === (note.target as IdTarget).id);
      if (wall)
        anchor = {
          kind: 'wall',
          id: wall.id,
          x: (wall.start.x + wall.end.x) / 2,
          y: (wall.start.y + wall.end.y) / 2,
        };
    }
    if (anchor)
      anchors.set(key, {
        ...anchor,
        count: 1,
        issue: note.kind === 'issue' && note.status !== 'outdated',
      });
  }
  return [...anchors.values()];
}

export const findNotesSchema = z
  .object({
    query: z
      .string()
      .max(200)
      .optional()
      .describe(
        'Words to look for in note text, object names and types, room names, kinds and file names, such as "ventilation filter".',
      ),
    kind: z.union([z.enum(noteKinds), z.array(z.enum(noteKinds)).max(noteKinds.length)]).optional(),
    source: z.enum(noteSources).optional(),
    status: z.enum(noteStatuses).optional(),
    targetKind: z.enum(noteTargetKinds).optional(),
    targetId: objectId.optional().describe('Only notes on this furniture, room or wall ID.'),
    roomId: objectId
      .optional()
      .describe('Only notes on this room or on objects and walls inside or along it.'),
    mode: z
      .enum(['all', 'current'])
      .optional()
      .describe(
        'Use current for facts about the home today. It omits proposed, outdated and detached notes.',
      ),
    detached: z
      .boolean()
      .optional()
      .describe(
        'true for notes whose object was removed from the plan only, false to leave them out.',
      ),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict();
const tokens = (value: unknown): string[] =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .match(/[\p{L}\p{N}]+/gu) || [];
export function findNotes(
  project: Project,
  input: unknown = {},
  { label = (value: string) => value }: { label?: (value: string) => string } = {},
): { total: number; notes: FoundNote[] } {
  const query = findNotesSchema.parse(input);
  const resolve = createTargetResolver(project, { label });
  const attachments = new Map((project.attachments || []).map((item) => [item.id, item]));
  const kinds = query.kind ? [query.kind].flat() : null;
  const rows = (project.notes || [])
    .map((note) => {
      const object = resolve(note.target, note.wallPhoto);
      const files = (note.attachments || []).map(
        (id) => attachments.get(id) || { id, missing: true as const },
      );
      return { note, object, attachments: files };
    })
    .filter(({ note, object }) => {
      if (kinds && !kinds.includes(note.kind)) return false;
      if (
        query.mode === 'current' &&
        (!object.exists ||
          note.wallPhoto ||
          note.status === 'proposed' ||
          note.status === 'outdated')
      )
        return false;
      if (query.source && note.source !== query.source) return false;
      if (query.status && (note.status || 'recorded') !== query.status) return false;
      if (query.targetKind && note.target.kind !== query.targetKind) return false;
      if (query.targetId && (note.target as { id?: string }).id !== query.targetId) return false;
      if (query.detached !== undefined && query.detached === object.exists) return false;
      if (
        query.roomId &&
        object.room?.id !== query.roomId &&
        !(object.rooms || []).some((room) => room?.id === query.roomId)
      )
        return false;
      return true;
    });
  const words = [...new Set(tokens(query.query).filter((word) => word.length > 1))];
  let scored = rows.map((row) => ({ row, score: 0 }));
  if (words.length) {
    const fields = rows.map(({ note, object, attachments: files }) => ({
      text: tokens(note.text).join(' '),
      meta: tokens(
        [
          note.kind,
          note.wallPhoto && 'pre drywall behind wall photo',
          note.source,
          note.status,
          note.date,
          object.name,
          object.type,
          object.wallType,
          object.room?.name,
          ...(object.rooms || []).map((room) => room?.name),
          ...files.map((file) => (file as Partial<Attachment>).name),
        ].join(' '),
      ).join(' '),
    }));
    const weight = new Map(
      words.map((word) => {
        const hits = fields.filter(
          (field) => field.text.includes(word) || field.meta.includes(word),
        ).length;
        return [word, hits ? Math.log(1 + rows.length / hits) : 0] as const;
      }),
    );
    scored = fields
      .map((field, index) => ({
        row: rows[index],
        score: words.reduce(
          (sum, word) =>
            sum +
            (field.text.includes(word) ? 2 * weight.get(word)! : 0) +
            (field.meta.includes(word) ? weight.get(word)! : 0),
          0,
        ),
      }))
      .filter((entry) => entry.score > 0);
  }
  const evidenceOrder = ({ note }: FoundNote) =>
    Number(note.source !== 'inferred') * 2 + Number(note.status === 'installed');
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (query.mode === 'current' ? evidenceOrder(b.row) - evidenceOrder(a.row) : 0) ||
      String(b.row.note.updatedAt).localeCompare(String(a.row.note.updatedAt)),
  );
  return {
    total: scored.length,
    notes: scored
      .slice(0, query.limit)
      .map(({ row }) => JSON.parse(JSON.stringify(row)) as FoundNote),
  };
}
export function noteSummary(project: Project): { notes: number; files: number; detached: number } {
  const notes = project.notes || [];
  const resolve = createTargetResolver(project);
  return {
    notes: notes.length,
    files: (project.attachments || []).length,
    detached: notes.filter((note) => !resolve(note.target).exists).length,
  };
}
