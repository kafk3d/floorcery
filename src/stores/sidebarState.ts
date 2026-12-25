import { nextTick, reactive } from 'vue';

export type PanelSide = 'left' | 'right';
type SidebarState = {
  hideLib: boolean;
  hidePanel: boolean;
  narrow: boolean;
  mobilePanel: PanelSide | null;
  surface: string | null;
};

const storageKey = 'huxing-panes';
let saved: { hideLib?: boolean; hidePanel?: boolean } = {};
try {
  saved = JSON.parse(localStorage.getItem(storageKey) as string) || {};
} catch {}
const media = matchMedia('(max-width: 1100px)');
export const sidebarState = reactive<SidebarState>({
  hideLib: !!saved.hideLib,
  hidePanel: !!saved.hidePanel,
  narrow: media.matches,
  mobilePanel: null,
  surface: null,
});

const canvasSurfaces = new Set<string>(['studio', 'insights', 'record']);
export function claimSurface(name: string): void {
  if (sidebarState.narrow || canvasSurfaces.has(name) || name?.endsWith('-flyout'))
    sidebarState.surface = name;
  if (name && sidebarState.narrow && sidebarState.mobilePanel && sidebarState.mobilePanel !== name)
    setPanelOpen(null);
}
export function releaseSurface(name: string): void {
  if (sidebarState.surface === name) sidebarState.surface = null;
}

export function isPanelCollapsed(side: PanelSide): boolean {
  return sidebarState.narrow
    ? sidebarState.mobilePanel !== side
    : sidebarState[side === 'left' ? 'hideLib' : 'hidePanel'];
}

export function setPanelOpen(side: PanelSide | null, open?: boolean): void {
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
