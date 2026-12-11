import { nextTick, reactive } from 'vue';

const storageKey = 'huxing-panes';
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(storageKey)) || {};
} catch {}
const media = matchMedia('(max-width: 1100px)');
export const sidebarState = reactive({
  hideLib: !!saved.hideLib,
  hidePanel: !!saved.hidePanel,
  narrow: media.matches,
  mobilePanel: null,
  surface: null,
});

const canvasSurfaces = new Set(['studio', 'insights', 'record']);
export function claimSurface(name) {
  if (sidebarState.narrow || canvasSurfaces.has(name) || name?.endsWith('-flyout'))
    sidebarState.surface = name;
  if (name && sidebarState.narrow && sidebarState.mobilePanel && sidebarState.mobilePanel !== name)
    setPanelOpen(null);
}
export function releaseSurface(name) {
  if (sidebarState.surface === name) sidebarState.surface = null;
}

export function isPanelCollapsed(side) {
  return sidebarState.narrow
    ? sidebarState.mobilePanel !== side
    : sidebarState[side === 'left' ? 'hideLib' : 'hidePanel'];
}

export function setPanelOpen(side, open) {
  if (side) {
    const expanded = open ?? isPanelCollapsed(side);
    if (sidebarState.narrow) {
      sidebarState.mobilePanel = expanded ? side : null;
      if (expanded) sidebarState.surface = side;
    } else {
      sidebarState[side === 'left' ? 'hideLib' : 'hidePanel'] = !expanded;
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ hideLib: sidebarState.hideLib, hidePanel: sidebarState.hidePanel }),
        );
      } catch {}
    }
  } else sidebarState.mobilePanel = null;
  nextTick(() => window.dispatchEvent(new Event('floorplan:panels-change')));
}

media.addEventListener('change', (event) => {
  sidebarState.narrow = event.matches;
  setPanelOpen(null);
});
