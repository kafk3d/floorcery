import { reactive } from 'vue';

const KEY_STYLE = 'floorplan:render-style';
const KEY_AREA = 'floorplan:area-units';
const AREA_UNITS = ['auto', 'metric', 'ping', 'imperial'];
const RENDER_STYLES = ['default', 'handDrawn', 'furnished'];

function readStylePreference() {
  try {
    const style = localStorage.getItem(KEY_STYLE);
    return RENDER_STYLES.includes(style) ? style : 'default';
  } catch {
    return 'default';
  }
}

function readAreaPreference() {
  try {
    const value = localStorage.getItem(KEY_AREA);
    return AREA_UNITS.includes(value) ? value : 'auto';
  } catch {
    return 'auto';
  }
}

export const editorPreferences = reactive({
  renderStyle: readStylePreference(),
  areaUnits: readAreaPreference(),
});

export function resolveAreaDisplay(locale) {
  const value = editorPreferences.areaUnits;
  if (value !== 'auto') return value;
  return locale === 'zh-TW' ? 'ping' : 'metric';
}

export function setAreaUnits(value) {
  editorPreferences.areaUnits = AREA_UNITS.includes(value) ? value : 'auto';
  try {
    localStorage.setItem(KEY_AREA, editorPreferences.areaUnits);
  } catch {}
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent('floorplan:preferences-changed'));
}

export function applyRenderStyleToDOM(style = editorPreferences.renderStyle) {
  if (typeof document === 'undefined') return;
  const isHand = style === 'handDrawn';
  document.body.classList.toggle('style-hand-drawn', isHand);
  const app = document.querySelector('.app');
  if (app) app.classList.toggle('style-hand-drawn', isHand);
}

export function setRenderStyle(style) {
  const validStyle = RENDER_STYLES.includes(style) ? style : 'default';
  editorPreferences.renderStyle = validStyle;
  try {
    localStorage.setItem(KEY_STYLE, validStyle);
  } catch {}
  applyRenderStyleToDOM(validStyle);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('floorplan:render-style-changed', { detail: validStyle }));
  }
}
