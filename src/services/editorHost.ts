import type { createEditorApi } from '../editor/editorApi.ts';
import type { levelStack } from '../architecture/core/levels.ts';
import type { createRenderCapture } from './renderCapture.ts';
import type { FocusNote, FocusOptions, PlanLabelReport, ViewMode } from '../types/editor.ts';
import type { Project } from '../types/project.ts';
import type { CaptureLabelReport } from './sceneController.ts';

type EditorApi = ReturnType<typeof createEditorApi>;

export type EditorHost = {
  focusNote: FocusNote;
  getSelection: () => string[];
  applyBatch: EditorApi['apply_batch'];
  getInsights: EditorApi['get_insights'];
  proposeBatch: EditorApi['propose_batch'];
  reviewProposal: EditorApi['review_proposal'];
  withdrawProposal: EditorApi['withdraw_proposal'];
  focus: (options?: FocusOptions) => Promise<void>;
  getEstimate: EditorApi['get_estimate'];
  checkReplacementFit: EditorApi['check_replacement_fit'];
  getProject: () => Project;
  getRevision: () => number;
  isBusy: () => boolean;
  openProject: (value: Project, options?: { keepLevel?: boolean }) => void;
  newProjectFromLayout: (type?: string) => Project;
  replace: (value: Project, label?: string) => void;
  flush: () => Promise<void>;
  setView: (mode: ViewMode, options?: { levelId?: string }) => Promise<void>;
  setActiveLevel: (id: string, options?: { silent?: boolean }) => boolean;
  getLevels: () => ReturnType<typeof levelStack>;
  prepareRender: ReturnType<typeof createRenderCapture>;
  frameCapture: (options?: { roomId?: string | null }) => Promise<boolean>;
  captureLabels: () => Promise<CaptureLabelReport | PlanLabelReport | null>;
  capture: () => Promise<string>;
};

let editor: Partial<EditorHost> | undefined;
let resolveEditor: (value: EditorHost) => void;
const ready = new Promise<EditorHost>((resolve) => {
  resolveEditor = resolve;
});
export function registerEditorHost(value: Partial<EditorHost>): void {
  editor = value;
  resolveEditor(editor as EditorHost);
  if (typeof document !== 'undefined') document.documentElement.dataset.editorReady = 'true';
}
export function getEditorHost(): Promise<EditorHost> {
  return ready;
}
