import { readDocument, writeDocument, deleteDocument } from './projectStorage.ts';
import { computed, reactive } from 'vue';
import { planState } from './planSession.ts';
import { levelState } from '../stores/levelState.ts';
import type { Point } from '../types/project.ts';

export type UnderlayDefaults = {
  image: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  visible: boolean;
  calibrated: boolean;
  scaleSource: string | null;
};
export type Underlay = UnderlayDefaults & { scope: string | null };
type SavedUnderlay = Partial<UnderlayDefaults> | null | undefined;

const defaults: UnderlayDefaults = {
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
export const underlay = reactive<Underlay>({ ...defaults, scope: null });
export const underlayScope = computed<string>(() =>
  JSON.stringify([
    planState.externalId ? 'external' : 'local',
    planState.externalId ?? planState.currentId,
    levelState.activeId,
  ]),
);
export const underlayKey = 'floorplan:underlay:v1';
const documentId = (scope: string | null): string => `underlay:${scope}`;
let underlayWrite: Promise<unknown> = Promise.resolve();
export async function restoreUnderlay(scope: string): Promise<void> {
  await underlayWrite.catch(() => {});
  try {
    let saved: SavedUnderlay = (await readDocument(documentId(scope))) as SavedUnderlay;
    if (scope !== underlayScope.value || underlay.scope === scope) return;
    if (!saved && !planState.currentId && !planState.externalId) {
      saved = (await readDocument('underlay:latest')) as SavedUnderlay;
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
export function saveUnderlay(): boolean {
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
export async function clearUnderlay(): Promise<void> {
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
export function calibrateUnderlay(a: Point, b: Point, millimetres: number | null): number {
  const measured = Math.hypot(b.x - a.x, b.y - a.y);
  if (!Number.isFinite(millimetres) || millimetres! <= 0 || measured < 2)
    throw new Error('Choose two distinct endpoints and enter a positive length');
  const f = millimetres! / measured;
  underlay.x = a.x + (underlay.x - a.x) * f;
  underlay.y = a.y + (underlay.y - a.y) * f;
  underlay.width *= f;
  underlay.height *= f;
  underlay.calibrated = true;
  underlay.scaleSource = 'manual';
  return f;
}

export function calibrateUnderlayFromPixels(
  mmPerPixel: number,
  imageWidth: number,
  imageHeight: number,
): void {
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
