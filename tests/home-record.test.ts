import test from 'node:test';
import type { TranslateParams } from '../src/types/editor.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import {
  batchSchema,
  createEditorApi,
  editorBatchSchema,
  prepareBatch,
  proposalFootprint,
} from '../src/editor/editorApi.ts';
import { createHistoryManager } from '../src/editor/historyManager.ts';
import type { BatchInput, EditorApiOptions } from '../src/editor/editorApi.ts';
import type { z } from 'zod';
import { sanitizeProjectStrings, validateProject } from '../src/services/projectValidation.ts';
import { findNotes, noteAnchors, noteSummary } from '../src/homeRecord/notes.ts';
import type { FoundNote, attachmentOperation } from '../src/homeRecord/notes.ts';
import type { Material, Materials } from '../src/types/catalog.ts';
import type { Project } from '../src/types/project.ts';
import {
  archiveReadme,
  attachmentPath,
  buildHomeArchive,
  markdownText,
  notesCsv,
  readHomeArchive,
} from '../src/homeRecord/archive.ts';
import { crc32, createZip, readZip } from '../src/export/zip.ts';

type EditorOperation =
  | z.input<typeof editorBatchSchema>['operations'][number]
  | z.input<typeof attachmentOperation>;
type EditorOperations = EditorOperation[];
type FindAnswer = { revision: number; total: number; notes: FoundNote[] };

const english: Record<string, string> = JSON.parse(
  readFileSync(new URL('../src/i18n/en.json', import.meta.url), 'utf8'),
);
const t = (key: string, params: TranslateParams = {}): string =>
  (english[key] ?? key).replace(/\{(\w+)\}/g, (_: string, name: string) =>
    String(params[name] ?? `{${name}}`),
  );

test('current note search omits proposals, outdated notes and removed objects', () => {
  const note = {
    target: { kind: 'project' },
    text: 'Paint code',
    kind: 'finish',
    source: 'document',
    updatedAt: '2026-12-10',
  };
  const project = {
    notes: [
      { ...note, id: 'installed', status: 'installed' },
      { ...note, id: 'inferred', source: 'inferred', updatedAt: '2026-12-11' },
      { ...note, id: 'proposed', status: 'proposed', updatedAt: '2026-12-12' },
      { ...note, id: 'outdated', status: 'outdated' },
      { ...note, id: 'removed', target: { kind: 'furniture', id: 'removed' } },
    ],
  } as Project;
  const all = findNotes(project, { query: 'paint code' });
  const current = findNotes(project, { query: 'paint code', mode: 'current' });
  assert.equal(all.total, 5);
  assert.equal(all.notes[0].note.id, 'proposed');
  assert.deepEqual(
    current.notes.map(({ note }) => note.id),
    ['installed', 'inferred'],
  );
});

const materials: Materials = { wood: {} as Material, tile: {} as Material };
const now = '2026-12-01T10:00:00.000Z';
const photo = {
  id: 'att-photo',
  name: 'plate.jpg',
  type: 'image/jpeg',
  size: 4,
  createdAt: now,
};
function home(): Project {
  return {
    furniture: [
      {
        id: 'vent',
        type: 'extractorfan',
        name: 'Ventilation unit',
        cx: 1000,
        cy: 1000,
        w: 300,
        d: 300,
      },
      { id: 'socket', type: 'socket', name: 'Double Socket', cx: 2500, cy: 500, w: 150, d: 40 },
      { id: 'hall-lamp', type: 'pendant', name: 'Pendant', cx: 5000, cy: 1000, w: 300, d: 300 },
    ],
    rooms: {
      kitchen: { name: 'Kitchen', mat: 'tile' },
      bath: { name: 'Bathroom', mat: 'tile' },
    },
    architecture: {
      wallSegments: [
        {
          id: 'wall-k',
          start: { x: 0, y: 0 },
          end: { x: 4000, y: 0 },
          thickness: 200,
          height: 2600,
          type: 'exterior',
        },
      ],
      rooms: [
        {
          id: 'kitchen',
          name: 'Kitchen',
          mat: 'tile',
          poly: [
            [0, 0],
            [3000, 0],
            [3000, 3000],
            [0, 3000],
          ],
        },
        {
          id: 'bath',
          name: 'Bathroom',
          mat: 'tile',
          poly: [
            [3000, 0],
            [4000, 0],
            [4000, 3000],
            [3000, 3000],
          ],
        },
      ],
    },
  } as unknown as Project;
}
const batch = (operations: EditorOperations, requestId = 'notes-1'): BatchInput =>
  ({
    requestId,
    expectedRevision: 0,
    operations,
  }) as BatchInput;
const apply = (
  project: Project,
  operations: EditorOperations,
  options: { editor?: boolean; now?: string } = {},
): Project => prepareBatch(batch(operations), project, [], materials, { now, ...options }).next;

test('projects without notes stay valid and stored notes are validated', () => {
  assert.doesNotThrow(() => validateProject(home()));
  const project = apply(home(), [
    {
      type: 'addNote',
      id: 'note-vent',
      target: { kind: 'furniture', id: 'vent' },
      kind: 'model',
      text: 'Takes G4 filter 250x250',
      source: 'document',
    },
  ]);
  assert.equal(validateProject(project).notes![0].source, 'document');
  assert.throws(() =>
    validateProject({ ...project, notes: [{ ...project.notes![0], kind: 'x' }] }),
  );
  assert.throws(
    () => validateProject({ ...project, notes: [project.notes![0], project.notes![0]] }),
    /Note IDs must be unique/,
  );
  assert.throws(() =>
    validateProject({
      ...project,
      notes: [{ ...project.notes![0], text: 'x'.repeat(4001) }],
    }),
  );
  const imported = sanitizeProjectStrings({
    ...project,
    notes: [{ ...project.notes![0], kind: 'future-kind', source: 'rumour', status: 'maybe' }],
  });
  assert.deepEqual(
    [imported.notes![0].kind, imported.notes![0].source, imported.notes![0].status],
    ['note', 'inferred', undefined],
  );
  assert.doesNotThrow(() => validateProject(imported));
});

test('note operations are validated, keep stable IDs and detach instead of disappearing', () => {
  const project = apply(home(), [
    {
      type: 'addNote',
      id: 'note-wall',
      target: { kind: 'wall', id: 'wall-k' },
      kind: 'photo',
      text: 'Pipe runs 300 mm below the ceiling',
      source: 'measured',
      date: '2026-03-01',
    },
    {
      type: 'addNote',
      id: 'note-room',
      target: { kind: 'room', id: 'kitchen' },
      kind: 'finish',
      text: 'Tiles: Mutina Tex white 20x20',
      source: 'document',
      status: 'installed',
    },
  ]);
  assert.deepEqual(
    project.notes!.map((note) => [note.id, note.createdAt, note.updatedAt]),
    [
      ['note-wall', now, now],
      ['note-room', now, now],
    ],
  );
  const missing = {
    type: 'addNote',
    target: { kind: 'furniture', id: 'nope' },
    text: 'x',
    source: 'occupant',
  } as const;
  assert.throws(() => apply(project, [missing]), { code: 'NOT_FOUND' });
  assert.throws(
    () => apply(project, [{ type: 'addNote', target: { kind: 'project' }, source: 'occupant' }]),
    { code: 'INVALID_NOTE' },
  );
  assert.throws(() =>
    apply(project, [{ ...missing, target: { kind: 'project' }, date: '2026-02-30' }]),
  );
  assert.throws(
    () => apply(project, [{ type: 'addNote', target: { kind: 'project' }, text: 'x' }] as never),
    /source/,
  );
  const later = prepareBatch(
    batch([
      {
        type: 'updateNote',
        id: 'note-room',
        patch: { status: null, text: 'Tiles replaced', date: '2026-11-11' },
      },
    ]),
    project,
    [],
    materials,
    { now: '2026-12-02T00:00:00.000Z' },
  ).next;
  const room = later.notes!.find((note) => note.id === 'note-room');
  assert.equal(room!.status, undefined);
  assert.equal(room!.date, '2026-11-11');
  assert.equal(room!.createdAt, now);
  assert.equal(room!.updatedAt, '2026-12-02T00:00:00.000Z');
  const withoutWall = apply(later, [{ type: 'removeWall', id: 'wall-k' }]);
  assert.equal(withoutWall.notes!.length, 2);
  const found = findNotes(withoutWall, { detached: true });
  assert.deepEqual(
    found.notes.map((row) => [row.note.id, row.object.exists]),
    [['note-wall', false]],
  );
  assert.equal(noteSummary(withoutWall).detached, 1);
  assert.equal(apply(withoutWall, [{ type: 'removeNote', id: 'note-wall' }]).notes!.length, 1);
  assert.throws(() => apply(withoutWall, [{ type: 'removeNote', id: 'note-gone' }]), {
    code: 'NOT_FOUND',
  });
});

test('agents reference attachments but only the editor can register uploaded files', () => {
  const upload = { type: 'addAttachment', attachment: photo } as const;
  assert.throws(() => batchSchema.parse(batch([upload])));
  assert.doesNotThrow(() => editorBatchSchema.parse(batch([upload])));
  const project = apply(
    home(),
    [
      upload,
      {
        type: 'addNote',
        id: 'note-plate',
        target: { kind: 'furniture', id: 'vent' },
        kind: 'photo',
        source: 'occupant',
        attachments: ['att-photo'],
      },
    ],
    { editor: true },
  );
  assert.deepEqual(project.attachments, [photo]);
  const linked = apply(project, [
    {
      type: 'addNote',
      id: 'note-copy',
      target: { kind: 'project' },
      text: 'Same rating plate',
      source: 'occupant',
      attachments: ['att-photo'],
    },
  ]);
  assert.equal(linked.notes![1].attachments[0], 'att-photo');
  assert.throws(
    () =>
      apply(project, [
        {
          type: 'addNote',
          target: { kind: 'project' },
          text: 'x',
          source: 'occupant',
          attachments: ['att-missing'],
        },
      ]),
    { code: 'NOT_FOUND' },
  );
  const removed = apply(project, [{ type: 'removeNote', id: 'note-plate' }]);
  assert.equal(removed.attachments, undefined);
  assert.equal(removed.notes, undefined);
  assert.equal(
    proposalFootprint(project, [{ type: 'removeNote', id: 'note-plate' }]),
    JSON.stringify([project.notes![0]]),
  );
});

test('the editor API applies note batches as one undo step and answers find_notes', async () => {
  let state = home(),
    revision = 0;
  const history = createHistoryManager<Project>();
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => [],
    materials,
    transact(next: Project) {
      const before = history.snapshot(state);
      state = next;
      if (history.record(before, state)) revision++;
      return true;
    },
    undo() {
      state = history.undo(state) as Project;
      revision++;
    },
  } as unknown as EditorApiOptions);
  const result = await api.apply_batch(
    batch([
      {
        type: 'addNote',
        id: 'note-vent',
        target: { kind: 'furniture', id: 'vent' },
        kind: 'maintenance',
        text: 'Filter replaced with G4 250x250, next change in six months',
        source: 'installer',
        date: '2026-09-01',
      },
      {
        type: 'addNote',
        id: 'note-socket',
        target: { kind: 'furniture', id: 'socket' },
        kind: 'issue',
        text: 'Loose faceplate',
        source: 'occupant',
      },
      {
        type: 'addNote',
        id: 'note-paint',
        target: { kind: 'room', id: 'kitchen' },
        kind: 'finish',
        text: 'Ceiling paint: white matt',
        source: 'inferred',
      },
    ]),
  );
  assert.deepEqual(result.created, ['note-vent', 'note-socket', 'note-paint']);
  assert.equal(history.undoEntries.length, 1);
  await assert.rejects(async () =>
    api.apply_batch({
      ...batch([{ type: 'addAttachment', attachment: photo }], 'up'),
      expectedRevision: 1,
    }),
  );
  const answer = api.find_notes({
    query: 'which filter does the ventilation unit take?',
  }) as FindAnswer;
  assert.equal(answer.revision, 1);
  assert.equal(answer.notes[0].note.id, 'note-vent');
  assert.deepEqual(answer.notes[0].object, {
    kind: 'furniture',
    id: 'vent',
    exists: true,
    type: 'extractorfan',
    name: 'Ventilation unit',
    room: { id: 'kitchen', name: 'Kitchen' },
    position: { x: 1000, y: 1000 },
  });
  assert.deepEqual(
    (api.find_notes({ roomId: 'kitchen', kind: ['finish', 'issue'] }) as FindAnswer).notes
      .map((row) => row.note.id)
      .sort(),
    ['note-paint', 'note-socket'],
  );
  assert.equal((api.find_notes({ source: 'inferred' }) as FindAnswer).total, 1);
  assert.equal(
    (api.find_notes({ query: 'faceplate' }) as FindAnswer).notes[0].object.name,
    'Double Socket',
  );
  assert.equal((api.find_notes({ query: 'zzz' }) as FindAnswer).total, 0);
  assert.throws(() => api.find_notes({ kind: 'gossip' }));
  assert.ok((api.get_project() as { project: Project }).project.notes!.length === 3);
  assert.ok(api.get_project_schema().capabilities.includes('notes'));
  const anchors = noteAnchors(state);
  assert.deepEqual(
    anchors.map((anchor) => [anchor.kind, anchor.id, anchor.issue]),
    [
      ['furniture', 'vent', false],
      ['furniture', 'socket', true],
      ['room', 'kitchen', false],
    ],
  );
  api.undo_agent_batch({ expectedRevision: 1 });
  assert.equal(state.notes, undefined);
});

function sample() {
  return apply(
    home(),
    [
      { type: 'addAttachment', attachment: { ...photo, name: 'rating/plate:1.jpg' } },
      {
        type: 'addNote',
        id: 'note-vent',
        target: { kind: 'furniture', id: 'vent' },
        kind: 'model',
        text: '=Brand X 300\nSerial 42',
        source: 'document',
        date: '2025-04-01',
        attachments: ['att-photo'],
      },
      {
        type: 'addNote',
        id: 'note-home',
        target: { kind: 'project' },
        kind: 'maintenance',
        text: 'Boiler serviced',
        source: 'installer',
        status: 'installed',
      },
      {
        type: 'addNote',
        id: 'note-lamp',
        target: { kind: 'furniture', id: 'hall-lamp' },
        kind: 'keep',
        text: 'Keep the brass pendant',
        source: 'occupant',
      },
    ],
    { editor: true },
  );
}

test('README and CSV describe the home record in plain language', () => {
  const project = sample();
  const readme = archiveReadme(project, {
    t,
    title: 'Garden flat',
    date: new Date('2026-12-11T12:00:00Z'),
    missing: new Set(),
  });
  assert.match(readme, /^# Garden flat: home record/);
  assert.match(readme, /Exported from Floorcery on 2026-12-11/);
  assert.match(readme, /\| Kitchen \| 9\.0 m² \|/);
  assert.match(readme, /Total floor area: 12\.0 m²/);
  assert.ok(readme.indexOf('### Whole home') < readme.indexOf('### Kitchen'));
  assert.match(readme, /### Outside rooms\n\n- \*\*Pendant\*\* · Keep or salvage/);
  assert.match(
    readme,
    /- \*\*Ventilation unit\*\* · Model & serial · Source: Document · 2025-04-01/,
  );
  assert.match(readme, /\n {2}Serial 42\n/);
  const path = attachmentPath(project.attachments![0]);
  assert.equal(path, 'attachments/att-photo-rating-plate-1.jpg');
  assert.ok(readme.includes(`(${path})`));
  assert.match(
    archiveReadme(project, { t, missing: new Set(['att-photo']) }),
    /not in this archive/,
  );
  const csv = notesCsv(project);
  const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
  assert.ok(lines[0].startsWith('"note_id","kind","text","source"'));
  assert.ok(lines[1].includes(`"'=Brand X 300\nSerial 42"`));
  assert.ok(lines[1].includes(`"${path}"`));
  assert.ok(lines[1].includes('"Kitchen"'));
});

test('README escapes Markdown in names written by the user', () => {
  assert.equal(markdownText('Hall\\'), 'Hall\\\\');
  assert.equal(markdownText('A|B\\|C'), 'A\\|B\\\\\\|C');
  assert.equal(markdownText('**Loft** [x](y)\n#1'), '\\*\\*Loft\\*\\* \\[x\\](y) \\#1');
  const project = sample();
  project.rooms.kitchen = { ...project.rooms.kitchen, name: 'Kitchen | Pantry\\' };
  project.attachments![0].name = 'plate`]x.jpg';
  const readme = archiveReadme(project, { t, missing: new Set() });
  assert.match(readme, /\| Kitchen \\\| Pantry\\\\ \| 9\.0 m² \|/);
  assert.ok(readme.includes('[plate\\`\\]x.jpg]('));
  assert.ok(!attachmentPath(project.attachments![0]).includes('`'));
});
test('home archives round-trip the project and its files through a zip', async () => {
  const project = sample();
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
  project.attachments![0].sha256 = digest;
  const entries = buildHomeArchive({
    project,
    files: new Map([['att-photo', bytes]]),
    t,
    title: 'Garden flat',
  });
  assert.deepEqual(
    entries.map((entry) => entry.name),
    [
      'project.floorcery.json',
      'README.md',
      'notes.csv',
      'attachments/att-photo-rating-plate-1.jpg',
    ],
  );
  const archive = await readHomeArchive(createZip(entries));
  assert.deepEqual(archive.project.notes, project.notes);
  assert.deepEqual(archive.missing, []);
  assert.deepEqual([...archive.files[0].bytes], [1, 2, 3, 4]);
  const tampered = entries.map((entry) =>
    entry.name.startsWith('attachments/')
      ? { ...entry, content: new Uint8Array([9, 9, 9, 9]) }
      : entry,
  );
  assert.deepEqual((await readHomeArchive(createZip(tampered))).missing, ['att-photo']);
  const withoutFiles = buildHomeArchive({ project, t });
  assert.equal(withoutFiles.length, 3);
  assert.deepEqual((await readHomeArchive(createZip(withoutFiles))).missing, ['att-photo']);
  await assert.rejects(() => readHomeArchive(createZip([{ name: 'a.txt', content: 'x' }])));
  await assert.rejects(() => readHomeArchive(new Uint8Array([1, 2, 3])));
});

test('the zip reader inflates deflated entries and rejects damaged ones', async () => {
  const text = new TextEncoder().encode('hello home record '.repeat(50));
  const packed = deflateRawSync(text);
  const name = new TextEncoder().encode('folder/project.txt');
  const local = new Uint8Array(30 + name.length + packed.length);
  const view = new DataView(local.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(8, 8, true);
  view.setUint32(14, crc32(text), true);
  view.setUint32(18, packed.length, true);
  view.setUint32(22, text.length, true);
  view.setUint16(26, name.length, true);
  local.set(name, 30);
  local.set(packed, 30 + name.length);
  const central = new Uint8Array(46 + name.length);
  const c = new DataView(central.buffer);
  c.setUint32(0, 0x02014b50, true);
  c.setUint16(10, 8, true);
  c.setUint32(16, crc32(text), true);
  c.setUint32(20, packed.length, true);
  c.setUint32(24, text.length, true);
  c.setUint16(28, name.length, true);
  central.set(name, 46);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, 1, true);
  e.setUint16(10, 1, true);
  e.setUint32(12, central.length, true);
  e.setUint32(16, local.length, true);
  const zip = new Uint8Array([...local, ...central, ...end]);
  const [entry] = readZip(zip);
  assert.equal(entry.name, 'folder/project.txt');
  assert.deepEqual(await entry.read(), text);
  const broken = zip.slice();
  broken[30 + name.length + 3] ^= 0xff;
  await assert.rejects(() => readZip(broken)[0].read());
  const stored = readZip(createZip([{ name: 'a.txt', content: 'abc' }]));
  assert.equal(new TextDecoder().decode(await stored[0].read()), 'abc');
});

test('wall photo evidence keeps its dated face and measured reference through edits and archive export', () => {
  const operation: Extract<EditorOperation, { type: 'addNote' }> = {
    type: 'addNote',
    id: 'note-before-drywall',
    target: { kind: 'wall', id: 'wall-k' },
    kind: 'wallphoto',
    text: 'Install photo of the cold water line',
    source: 'installer',
    date: '2026-10-14',
    attachments: [photo.id],
    wallPhoto: { face: 'right', offsetMm: 1600, heightMm: 800 },
  };
  const existing = { ...home(), attachments: [photo] };
  assert.throws(() => apply(existing, [{ ...operation, date: undefined }]), /photo date/i);
  assert.throws(
    () => apply(existing, [{ ...operation, wallPhoto: { face: 'left', offsetMm: 1500 } }]),
    /both the offset and height/i,
  );
  assert.throws(
    () =>
      apply(existing, [
        { ...operation, wallPhoto: { face: 'right', offsetMm: 4600, heightMm: 800 } },
      ]),
    /reference must fit/i,
  );
  assert.throws(
    () => apply({ ...existing, attachments: [{ ...photo, type: 'application/pdf' }] }, [operation]),
    /image attachments/i,
  );

  const original = validateProject(apply(existing, [operation]));
  const [entry] = findNotes(original, { kind: 'wallphoto', query: 'before drywall' }).notes;
  assert.equal(entry.note.date, '2026-10-14');
  assert.equal(entry.note.source, 'installer');
  assert.equal(entry.note.wallPhoto!.geometry.levelId, 'level-1');
  assert.equal(entry.note.wallPhoto!.recordedRoom!.id, 'kitchen');
  assert.equal(entry.object.wallPhotoState, 'matched');
  assert.deepEqual(entry.object.position, { x: 1600, y: 100 });
  assert.equal(findNotes(original, { kind: 'wallphoto', roomId: 'bath' }).total, 0);
  assert.equal(findNotes(original, { kind: 'wallphoto', mode: 'current' }).total, 0);
  assert.throws(
    () =>
      apply(original, [
        {
          type: 'updateNote',
          id: operation.id!,
          patch: { target: { kind: 'room', id: 'kitchen' } },
        },
      ]),
    /original wall/i,
  );

  const changed = structuredClone(original);
  changed.architecture!.wallSegments![0].start.y = -100;
  changed.architecture!.wallSegments![0].end.y = -100;
  const [old] = findNotes(changed, { roomId: 'kitchen', kind: 'wallphoto' }).notes;
  assert.equal(old.object.wallPhotoState, 'changed');
  assert.deepEqual(old.note.wallPhoto, entry.note.wallPhoto);
  assert.match(notesCsv(changed), /offset_from_wall_start_mm/);
  assert.match(archiveReadme(changed, { t }), /1600 mm from wall start, 800 mm above floor/);
  changed.architecture!.wallSegments = [];
  const [detached] = findNotes(changed, { detached: true, kind: 'wallphoto' }).notes;
  assert.equal(detached.object.wallPhotoState, 'detached');
  assert.equal(detached.note.attachments[0], photo.id);
});
