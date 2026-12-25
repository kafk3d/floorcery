import { readDocument, writeDocument, deleteDocument } from './projectStorage.ts';
import { computed, reactive } from 'vue';
import { planState } from './planSession.ts';
import { levelState } from '../stores/levelState.ts';

const defaults = {
  image: '',
  name: '',
  x: 0,
  y: 0,
  width: 4000,
  height: 3000,
  opacity: 0.42,
  visible: true,
  calibrated: false,
  scaleSource: null,
};
export const underlay = reactive({ ...defaults, scope: null });
export const underlayScope = computed(() =>
  JSON.stringify([
    planState.externalId ? 'external' : 'local',
    planState.externalId ?? planState.currentId,
    levelState.activeId,
  ]),
);
export const underlayKey = 'floorplan:underlay:v1';
const documentId = (scope) => `underlay:${scope}`;
let underlayWrite = Promise.resolve();
export async function restoreUnderlay(scope) {
  await underlayWrite.catch(() => {});
  try {
    let saved = await readDocument(documentId(scope));
    if (scope !== underlayScope.value || underlay.scope === scope) return;
    if (!saved && !planState.currentId && !planState.externalId) {
      saved = await readDocument('underlay:latest');
      if (!saved) saved = JSON.parse(localStorage.getItem(underlayKey) || 'null');
    }
    if (scope === underlayScope.value && underlay.scope !== scope)
      Object.assign(underlay, defaults, saved?.image?.startsWith('data:image/') ? saved : {}, {
        scope,
      });
  } catch (e) {
    if (scope === underlayScope.value && underlay.scope !== scope)
      Object.assign(underlay, defaults, { scope });
    console.warn('Could not restore underlay', e);
  }
}
export function saveUnderlay() {
  const snapshot = structuredClone({ ...underlay });
  underlayWrite = underlayWrite
    .catch(() => {})
    .then(() => writeDocument(documentId(snapshot.scope), snapshot));
  underlayWrite.catch((e) => {
    console.warn('Could not save underlay', e);
    if (typeof window !== 'undefined')
      window.dispatchEvent(
        new CustomEvent('floorplan:storage-error', {
          detail: { message: 'Could not save underlay; export a project backup' },
        }),
      );
  });
  return true;
}
export async function clearUnderlay() {
  const { scope } = underlay;
  const clearLegacy = !planState.currentId && !planState.externalId;
  underlayWrite = underlayWrite
    .catch(() => {})
    .then(async () => {
      if (clearLegacy) {
        await deleteDocument('underlay:latest');
        localStorage.removeItem(underlayKey);
      }
      await deleteDocument(documentId(scope));
    });
  await underlayWrite;
  if (underlay.scope === scope) Object.assign(underlay, defaults);
}
export function calibrateUnderlay(a, b, millimetres) {
  const measured = Math.hypot(b.x - a.x, b.y - a.y);
  if (!Number.isFinite(millimetres) || millimetres <= 0 || measured < 2)
    throw new Error('Choose two distinct endpoints and enter a positive length');
  const f = millimetres / measured;
  underlay.x = a.x + (underlay.x - a.x) * f;
  underlay.y = a.y + (underlay.y - a.y) * f;
  underlay.width *= f;
  underlay.height *= f;
  underlay.calibrated = true;
  underlay.scaleSource = 'manual';
  return f;
}

export function calibrateUnderlayFromPixels(mmPerPixel, imageWidth, imageHeight) {
  if (
    !Number.isFinite(mmPerPixel) ||
    mmPerPixel <= 0 ||
    !Number.isFinite(imageWidth) ||
    imageWidth <= 0 ||
    !Number.isFinite(imageHeight) ||
    imageHeight <= 0
  )
    throw new Error('Invalid automatic scale');
  const centerX = underlay.x + underlay.width / 2,
    centerY = underlay.y + underlay.height / 2;
  underlay.width = mmPerPixel * imageWidth;
  underlay.height = mmPerPixel * imageHeight;
  underlay.x = centerX - underlay.width / 2;
  underlay.y = centerY - underlay.height / 2;
  underlay.calibrated = true;
}
