import { reactive } from 'vue';

type AreaUnits = 'auto' | 'metric' | 'ping' | 'imperial';
type RenderStyle = 'default' | 'handDrawn' | 'furnished';
type EditorPreferences = { renderStyle: RenderStyle; areaUnits: AreaUnits };

const KEY_STYLE = 'floorplan:render-style';
const KEY_AREA = 'floorplan:area-units';
const AREA_UNITS: readonly AreaUnits[] = ['auto', 'metric', 'ping', 'imperial'];
const RENDER_STYLES: readonly RenderStyle[] = ['default', 'handDrawn', 'furnished'];

function readStylePreference(): RenderStyle {
  try {
    const style = localStorage.getItem(KEY_STYLE);
    return (RENDER_STYLES as readonly (string | null)[]).includes(style)
      ? (style as RenderStyle)
      : 'default';
  } catch {
    return 'default';
  }
}

function readAreaPreference(): AreaUnits {
  try {
    const value = localStorage.getItem(KEY_AREA);
    return (AREA_UNITS as readonly (string | null)[]).includes(value)
      ? (value as AreaUnits)
      : 'auto';
  } catch {
    return 'auto';
  }
}

export const editorPreferences = reactive<EditorPreferences>({
  renderStyle: readStylePreference(),
  areaUnits: readAreaPreference(),
});

export function resolveAreaDisplay(locale: string): AreaUnits {
  const value = editorPreferences.areaUnits;
  if (value !== 'auto') return value;
  return locale === 'zh-TW' ? 'ping' : 'metric';
}

export function setAreaUnits(value: string): void {
  editorPreferences.areaUnits = (AREA_UNITS as readonly string[]).includes(value)
    ? (value as AreaUnits)
    : 'auto';
  try {
    localStorage.setItem(KEY_AREA, editorPreferences.areaUnits);
  } catch {}
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent('floorplan:preferences-changed'));
}

export function applyRenderStyleToDOM(style: RenderStyle = editorPreferences.renderStyle): void {
  if (typeof document === 'undefined') return;
  const isHand = style === 'handDrawn';
  document.body.classList.toggle('style-hand-drawn', isHand);
  const app = document.querySelector('.app');
  if (app) app.classList.toggle('style-hand-drawn', isHand);
}

export function setRenderStyle(style: string): void {
  const validStyle = (RENDER_STYLES as readonly string[]).includes(style)
    ? (style as RenderStyle)
    : 'default';
  editorPreferences.renderStyle = validStyle;
  try {
    localStorage.setItem(KEY_STYLE, validStyle);
  } catch {}
  applyRenderStyleToDOM(validStyle);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('floorplan:render-style-changed', { detail: validStyle }));
  }
}
