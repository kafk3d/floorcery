import { computed, shallowRef } from 'vue';
import { getEditorHost, type EditorHost } from '../services/editorHost.ts';
import { translateName } from '../i18n/index.ts';
import { createTargetResolver } from './notes.ts';
import type { AttachmentOperation, NoteOperation, WallPhotoRecord } from './notes.ts';
import type { Attachment, HomeNote, NoteTarget, Project } from '../types/project.ts';
import type { ViewInset } from '../types/editor.ts';

type RecordEditor = EditorHost & {
  applyBatch(batch: {
    requestId: string;
    expectedRevision: string | number;
    label: string;
    operations: (NoteOperation | AttachmentOperation)[];
  }): Promise<unknown>;
  getRevision(): string | number;
  focusNote?(target: NoteTarget, inset?: ViewInset, wallPhoto?: WallPhotoRecord): unknown;
};

export const kindIcons: Record<string, string> = {
  note: 'sticky-note',
  model: 'barcode',
  manual: 'file-text',
  warranty: 'shield-check',
  finish: 'paint-bucket',
  measurement: 'ruler',
  photo: 'camera',
  wallphoto: 'camera',
  issue: 'warning',
  keep: 'recycle',
  maintenance: 'wrench',
};
export const sourceIcons: Record<string, string> = {
  measured: 'ruler',
  document: 'file-text',
  installer: 'wrench',
  occupant: 'house',
  inferred: 'wand',
};
export const recordProject = shallowRef<Project | null>(null);
export const recordFiles = computed(
  () => new Map((recordProject.value?.attachments || []).map((meta) => [meta.id, meta])),
);
export const recordResolver = computed(() =>
  recordProject.value
    ? createTargetResolver(recordProject.value, { label: translateName })
    : () => ({ exists: false }),
);
let host: RecordEditor | undefined,
  started: Promise<RecordEditor> | undefined,
  timer: ReturnType<typeof setTimeout> | undefined;
function refresh(): void {
  if (host) recordProject.value = host.getProject();
}
function schedule(): void {
  clearTimeout(timer);
  timer = setTimeout(refresh, 60);
}
export function startRecord(): Promise<RecordEditor> {
  if (!started)
    started = getEditorHost().then((value) => {
      host = value as RecordEditor;
      refresh();
      window.addEventListener('floorplan:project-change', schedule);
      window.addEventListener('floorplan:locale-changed', refresh);
      return host;
    });
  return started;
}
export async function runNoteBatch(
  label: string,
  operations: (NoteOperation | AttachmentOperation)[],
): Promise<unknown> {
  const editor = await startRecord();
  const result = await editor.applyBatch({
    requestId: `note-${crypto.randomUUID()}`,
    expectedRevision: editor.getRevision(),
    label,
    operations,
  });
  refresh();
  return result;
}
export async function focusNote(note: HomeNote, inset?: ViewInset): Promise<unknown> {
  const editor = await startRecord();
  return editor.focusNote?.(note.target, inset, note.wallPhoto);
}
