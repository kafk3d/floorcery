import { describeCatalogItem, placementProperties } from './catalogIndex.ts';
import { loadBundledFurniture, releaseBundledInstance } from '../furniture/models/bundledModels.ts';
import { quoteRowName } from './quoteLabels.ts';
import { loadCustomFurniture } from '../furniture/models/modelLoader.ts';
import { t, localeState } from '../i18n/index.ts';
import * as THREE from 'three';
import type { TranslateParams } from '../types/editor.ts';
import type { LibraryItem } from '../types/catalog.ts';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let overlay: HTMLDivElement | null,
  renderer: THREE.WebGLRenderer | null,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls | null,
  model: THREE.Object3D | null,
  frame: number = 0,
  observer: ResizeObserver | null;
let previewSequence = 0;
const tr = (text: string, params?: TranslateParams): string => t(text, params);
function onEscape(e: KeyboardEvent): void {
  if (e.key === 'Escape') closeFurniturePreview();
}
function cleanupModel(): void {
  if (!model) return;
  model.traverse(releaseBundledInstance);
  scene.remove(model);

  model = null;
}
export function closeFurniturePreview(): void {
  previewSequence++;
  if (!overlay) return;
  cancelAnimationFrame(frame);
  observer?.disconnect();
  observer = null;
  cleanupModel();
  controls?.dispose();
  controls = null;
  renderer?.forceContextLoss();
  renderer?.dispose();
  renderer?.domElement.remove();
  renderer = null;
  overlay.remove();
  overlay = null;
  document.removeEventListener('keydown', onEscape);
}
export async function showFurniturePreview(item: LibraryItem): Promise<void> {
  closeFurniturePreview();
  const requestId = previewSequence;
  overlay = document.createElement('div');
  overlay.className =
    'furniture-preview-overlay fixed inset-0 z-[9999] grid place-items-center bg-zinc-950/45 p-4';
  overlay.innerHTML = `<section class="furniture-preview-dialog flex max-h-[94dvh] w-[min(580px,96vw)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl [&_header]:flex [&_header]:items-center [&_header]:justify-between [&_header]:gap-3 [&_header]:border-b [&_header]:border-zinc-200 [&_header]:p-4 [&_header>div]:flex [&_header>div]:flex-col [&_footer]:border-t [&_footer]:border-zinc-200 [&_footer]:p-3 [&_footer]:text-center [&_footer]:text-xs [&_footer]:text-zinc-500" role="dialog" aria-modal="true" aria-label="${tr('ui.editor.furniture.3d.preview')}"><header><div><strong class="furniture-preview-name text-base font-semibold"></strong><small class="furniture-preview-size mt-1 text-xs text-zinc-500"></small></div><button type="button" class="furniture-preview-close flex size-8 items-center justify-center rounded-lg border-0 bg-zinc-100 text-xl text-zinc-600" aria-label="${tr('ui.editor.close.preview')}">×</button></header><div class="furniture-preview-canvas h-[min(440px,59vh)] min-h-[220px] w-full touch-none bg-linear-to-b from-zinc-100 to-zinc-50 [&_canvas]:block [&_canvas]:size-full"></div><footer>${tr('ui.editor.left.drag.orbits.scroll.zooms.right.drag.pans')}</footer></section>`;
  document.body.appendChild(overlay);
  overlay.querySelector<HTMLElement>('.furniture-preview-name')!.textContent = quoteRowName(
    { name: item[1] },
    t,
  );
  if (item[5]?.sourceUrl) {
    const source = document.createElement('a');
    source.href = item[5].sourceUrl;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    source.className = 'ml-2 text-accent-700 underline';
    source.textContent = 'Poly Haven · CC0';
    overlay.querySelector<HTMLElement>('footer')!.append(source);
  }
  overlay.querySelector<HTMLElement>('.furniture-preview-size')!.textContent =
    `${item[2]} × ${item[3]}${item[5]?.defaults?.h ? ' × ' + item[5].defaults.h : ''} mm`;
  const host = overlay.querySelector<HTMLElement>('.furniture-preview-canvas')!;
  overlay.querySelector<HTMLButtonElement>('.furniture-preview-close')!.onclick =
    closeFurniturePreview;
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay) closeFurniturePreview();
  });
  document.addEventListener('keydown', onEscape);
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#f4f1eb');
  camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  } catch (e) {
    host.textContent = tr('ui.editor.webgl.3d.preview.is.not.supported.in.this.browser');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  host.appendChild(renderer.domElement);
  scene.add(new THREE.HemisphereLight('#ffffff', '#bdb1a3', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2);
  sun.position.set(4, 7, 6);
  scene.add(sun);
  try {
    const { createFurniturePreviewModel } = await import('../scenes/threeScene.ts');
    if (!renderer || !overlay || requestId !== previewSequence) return;
    const loaded = item[5]?.modelKey
      ? await loadBundledFurniture({
          ...placementProperties(describeCatalogItem(item, '')),
          type: item[0],
          w: item[2],
          d: item[3],
          color: item[4],
        })
      : item[0] === 'customglb'
        ? await loadCustomFurniture({
            type: 'customglb',
            w: item[2],
            d: item[3],
            modelAssetId: item[5] as unknown as string,
          })
        : createFurniturePreviewModel(item);
    if (requestId !== previewSequence || !overlay || !renderer) return;
    model = loaded;
  } catch (e) {
    if (requestId !== previewSequence || !overlay) return;
    console.error('3D preview model failed', e);
    host.textContent = tr('ui.editor.cannot.generate.3d.preview.for.this.item');
    renderer.dispose();
    renderer = null;
    return;
  }
  scene.add(model);

  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z)) {
    host.textContent = tr('ui.editor.no.displayable.model.for.this.item');
    return;
  }
  model.position.sub(center);
  const radius = Math.max(size.length() / 2, 0.35),
    distance = (radius / Math.sin(THREE.MathUtils.degToRad(42 / 2))) * 1.35;
  camera.position.set(distance * 0.75, distance * 0.65, distance);
  camera.lookAt(0, 0, 0);
  camera.far = Math.max(100, distance * 5);
  camera.updateProjectionMatrix();
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = true;
  controls.minDistance = Math.max(0.25, radius * 0.6);
  controls.maxDistance = distance * 4;
  function resize() {
    if (!renderer || !overlay) return;
    const w = host.clientWidth,
      h = host.clientHeight;
    if (w < 1 || h < 1) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  function loop() {
    if (!renderer || !overlay) return;
    frame = requestAnimationFrame(loop);
    controls!.update();
    renderer.render(scene, camera);
  }
  loop();
}
