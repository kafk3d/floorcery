import { readDocument, writeDocument, deleteDocument } from './projectStorage.js';
import { reactive } from 'vue';

export const underlay = reactive({
  image: '',
  name: '',
  x: 0,
  y: 0,
  width: 4000,
  height: 3000,
  opacity: 0.42,
  visible: true,
  calibrated: false,
});
export const underlayKey = 'floorplan:underlay:v1';
export async function restoreUnderlay() {
  try {
    const saved = await readDocument('underlay:latest');
    if (saved?.image?.startsWith('data:image/')) {
      Object.assign(underlay, saved);
      return;
    }
  } catch (e) {
    console.warn('Could not read underlay backup', e);
  }
  try {
    const data = JSON.parse(localStorage.getItem(underlayKey) || 'null');
    if (data && typeof data.image === 'string' && data.image.startsWith('data:image/')) {
      Object.assign(underlay, data);
      saveUnderlay();
    }
  } catch (e) {
    console.warn('Could not restore underlay', e);
  }
}
let underlayWrite = Promise.resolve();
export function saveUnderlay() {
  const snapshot = structuredClone({ ...underlay });
  underlayWrite = underlayWrite
    .catch(() => {})
    .then(() => writeDocument('underlay:latest', snapshot));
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
export function clearUnderlay() {
  Object.assign(underlay, {
    image: '',
    name: '',
    x: 0,
    y: 0,
    width: 4000,
    height: 3000,
    opacity: 0.42,
    visible: true,
    calibrated: false,
  });
  underlayWrite = underlayWrite.catch(() => {}).then(() => deleteDocument('underlay:latest'));
  underlayWrite.catch((e) => console.warn('Could not delete underlay', e));
  try {
    localStorage.removeItem(underlayKey);
  } catch {}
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
