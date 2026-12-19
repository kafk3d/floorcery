import { reactive } from 'vue';
export const viewState = reactive({
  mode: '2d',
  language: 'zht',
  layoutType: '3',
  site: null,
  readOnly: false,
});

export let viewerProject = null;
export function initializeViewer(project) {
  viewerProject = JSON.parse(JSON.stringify(project));
  viewState.readOnly = true;
}
