let editor;
let resolveEditor;
const ready = new Promise((resolve) => {
  resolveEditor = resolve;
});
export function registerEditorHost(value) {
  editor = value;
  resolveEditor(editor);
  if (typeof document !== 'undefined') document.documentElement.dataset.editorReady = 'true';
}
export function getEditorHost() {
  return ready;
}
