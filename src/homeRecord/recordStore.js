import { computed, shallowRef } from 'vue';
import { getEditorHost } from '../services/editorHost.js';
import { translateName } from '../i18n/index.js';
import { createTargetResolver } from './notes.js';

export const kindIcons = {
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
export const sourceIcons = {
  measured: 'ruler',
  document: 'file-text',
  installer: 'wrench',
  occupant: 'house',
  inferred: 'wand',
};
export const recordProject = shallowRef(null);
export const recordFiles = computed(
  () => new Map((recordProject.value?.attachments || []).map((meta) => [meta.id, meta])),
);
export const recordResolver = computed(() =>
  recordProject.value
    ? createTargetResolver(recordProject.value, { label: translateName })
    : () => ({ exists: false }),
);
let host, started, timer;
function refresh() {
  if (host) recordProject.value = host.getProject();
}
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(refresh, 60);
}
export function startRecord() {
  if (!started)
    started = getEditorHost().then((value) => {
      host = value;
      refresh();
      window.addEventListener('floorplan:project-change', schedule);
      window.addEventListener('floorplan:locale-changed', refresh);
      return host;
    });
  return started;
}
export async function runNoteBatch(label, operations) {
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
export async function focusNote(note, inset) {
  const editor = await startRecord();
  return editor.focusNote?.(note.target, inset, note.wallPhoto);
}
