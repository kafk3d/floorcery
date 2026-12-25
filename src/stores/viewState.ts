import { reactive } from 'vue';
import type { Project } from '../types/project.ts';
import type { ViewState } from '../types/editor.ts';
export const viewState = reactive<ViewState>({
  mode: '2d',
  language: 'zht',
  layoutType: '3',
  site: null,
  readOnly: false,
});

export let viewerProject: Project | null = null;
export function initializeViewer(project: Project): void {
  viewerProject = JSON.parse(JSON.stringify(project));
  viewState.readOnly = true;
}
