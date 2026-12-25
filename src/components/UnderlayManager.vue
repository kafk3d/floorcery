<template>
  <dialog
    ref="dialog"
    class="fixed inset-0 m-auto max-h-[92dvh] w-[min(42rem,calc(100%-1.5rem))] overflow-auto rounded-2xl border border-line bg-paper text-sm text-ink shadow-float backdrop:bg-ink/40"
    :aria-label="tr('ui.trace.title')"
    @cancel.prevent="close"
    @keydown.stop
  >
    <header class="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
      <h2 class="flex items-center gap-2 text-base font-semibold">
        <AppIcon
          name="scan"
          :size="18"
        />
        {{ tr('ui.trace.title') }}
      </h2>
      <button
        type="button"
        class="rounded-lg p-2 text-mute hover:bg-sheet hover:text-ink"
        :aria-label="tr('ui.close')"
        @click="close"
      >
        <AppIcon
          name="x"
          :size="18"
        />
      </button>
    </header>

    <div
      v-if="open"
      class="grid gap-4 p-4 sm:p-5"
    >
      <input
        ref="fileInput"
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
        hidden
        @change="onFile"
      />
      <div
        v-if="!hasImage"
        class="grid justify-items-center gap-3 rounded-xl border border-dashed border-rule bg-sheet px-4 py-8 text-center"
      >
        <AppIcon
          name="upload"
          :size="24"
          class="text-mute"
        />
        <p>{{ tr('ui.trace.intro') }}</p>
        <button
          type="button"
          :class="primary"
          :disabled="busy"
          @click="fileInput!.click()"
        >
          {{ tr('ui.editor.underlay.file.jpg.png.webp.or.pdf') }}
        </button>
      </div>

      <template v-else>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="min-w-0 truncate font-medium">{{ underlay.name }}</span>
          <div
            v-if="!review"
            class="flex flex-wrap gap-2"
          >
            <button
              type="button"
              :class="secondary"
              :disabled="busy"
              @click="fileInput!.click()"
            >
              {{ tr('ui.trace.replace') }}
            </button>
            <button
              type="button"
              :class="[secondary, 'text-accent-ink']"
              :disabled="busy"
              @click="remove"
            >
              {{ tr('ui.editor.remove.underlay') }}
            </button>
          </div>
        </div>

        <div
          v-if="pdfDocument && !review"
          class="flex flex-wrap items-center gap-2"
        >
          <label class="inline-flex items-center gap-2">
            {{ tr('ui.editor.pdf.page') }}
            <input
              v-model.number="pdfPage"
              type="number"
              min="1"
              :max="pdfPages"
              :class="[inputClass, 'w-20']"
              :disabled="busy"
            />
          </label>
          <span class="text-mute">
            {{ tr('ui.editor.value1.pages.total', { value1: pdfPages }) }}
          </span>
          <button
            type="button"
            :class="secondary"
            :disabled="busy"
            @click="showPdfPage"
          >
            {{ tr('ui.editor.load.page') }}
          </button>
        </div>

        <p
          v-if="review"
          class="text-mute"
          role="status"
        >
          {{ tr('ui.trace.review') }}
        </p>
        <p
          v-else-if="calibrating"
          class="text-mute"
          role="status"
        >
          {{
            tr('ui.editor.click.point.value1.on.plan.for.calibration.esc.to.cancel', {
              value1: points.length + 1,
            })
          }}
        </p>
        <p
          v-else
          class="text-mute"
        >
          {{ tr('ui.trace.scale') }}
        </p>

        <div class="grid place-items-center overflow-hidden rounded-xl border border-line bg-sheet">
          <svg
            ref="preview"
            :viewBox="`${underlay.x} ${underlay.y} ${underlay.width} ${underlay.height}`"
            :width="underlay.width"
            :height="underlay.height"
            class="block h-auto max-h-[46dvh] max-w-full"
            :class="{ 'cursor-crosshair touch-none': calibrating }"
            :aria-label="tr('ui.editor.plan.underlay')"
            @click="pickPoint"
          >
            <image
              :href="underlay.image"
              :x="underlay.x"
              :y="underlay.y"
              :width="underlay.width"
              :height="underlay.height"
              preserveAspectRatio="none"
            />
            <g v-if="review">
              <g
                v-for="(wall, index) in review.walls"
                :key="index"
                role="checkbox"
                :tabindex="busy ? -1 : 0"
                :aria-label="tr('ui.trace.wall', { value1: index + 1 })"
                :aria-checked="selected.has(index)"
                class="group cursor-pointer outline-none"
                @click.stop="toggleWall(index)"
                @keydown.enter.prevent="toggleWall(index)"
                @keydown.space.prevent="toggleWall(index)"
              >
                <line
                  v-bind="lineAttributes(wall)"
                  vector-effect="non-scaling-stroke"
                  stroke="white"
                  stroke-width="16"
                  stroke-opacity="0.01"
                  pointer-events="stroke"
                />
                <line
                  v-bind="lineAttributes(wall)"
                  vector-effect="non-scaling-stroke"
                  stroke-linecap="round"
                  pointer-events="none"
                  class="stroke-[2px] group-hover:stroke-[5px] group-focus-visible:stroke-[5px]"
                  :class="
                    selected.has(index) ? 'stroke-accent' : 'stroke-ink/45 [stroke-dasharray:3_4]'
                  "
                />
              </g>
            </g>
            <g
              v-else-if="points.length"
              class="stroke-accent pointer-events-none"
            >
              <line
                v-if="points.length === 2"
                v-bind="lineAttributes({ start: points[0], end: points[1] })"
                vector-effect="non-scaling-stroke"
                stroke-width="2"
              />
              <path
                v-for="({ x, y }, index) in points"
                :key="index"
                :d="pointMark(x, y)"
                vector-effect="non-scaling-stroke"
                stroke-width="2"
              />
            </g>
          </svg>
        </div>

        <template v-if="review">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              :class="secondary"
              :disabled="busy"
              @click="cancelReview"
            >
              {{ tr('ui.back') }}
            </button>
            <button
              type="button"
              :class="primary"
              :disabled="busy || !selected.size"
              @click="addWalls"
            >
              {{ tr('ui.trace.add', { value1: selected.size }) }}
            </button>
          </div>
        </template>

        <template v-else>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              :class="secondary"
              :disabled="busy"
              @click="beginCalibration"
            >
              {{ tr('ui.editor.pick.two.points') }}
            </button>
            <span
              class="text-xs"
              :class="scaleReady ? 'text-sage-ink' : 'text-mute'"
            >
              {{ tr(scaleReady ? 'ui.editor.calibrated' : 'ui.editor.not.calibrated') }}
            </span>
          </div>
          <form
            v-if="points.length === 2"
            class="flex flex-wrap items-center gap-2"
            @submit.prevent="applyCalibration"
          >
            <label class="inline-flex flex-wrap items-center gap-2">
              {{ tr('ui.editor.actual.distance.mm') }}
              <input
                v-model.number="realLength"
                type="number"
                min="1"
                step="1"
                required
                :class="[inputClass, 'w-28']"
              />
            </label>
            <button
              type="submit"
              :class="secondary"
              :disabled="busy"
            >
              {{ tr('ui.editor.apply.scale') }}
            </button>
          </form>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="inline-flex items-center gap-2">
              <CheckControl
                :model-value="underlay.visible"
                @update:model-value="setVisible"
              />
              {{ tr('ui.editor.show.underlay') }}
            </label>
            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                :class="secondary"
                :disabled="busy"
                @click="openCanvas"
              >
                {{ tr('ui.editor.done.start.tracing') }}
              </button>
              <button
                type="button"
                :class="primary"
                :disabled="busy || !scaleReady || points.length > 0"
                @click="detect"
              >
                {{ tr('ui.trace.detect') }}
              </button>
            </div>
          </div>
          <details class="rounded-xl border border-line bg-sheet px-3 py-2">
            <summary class="cursor-pointer text-mute">{{ tr('ui.trace.settings') }}</summary>
            <div class="mt-3 grid grid-cols-3 gap-2 max-sm:grid-cols-1">
              <label
                v-for="axis in positions"
                :key="axis.key"
                class="grid gap-1"
              >
                {{ tr(axis.label) }}
                <input
                  :value="underlay[axis.key]"
                  type="number"
                  :class="[inputClass, 'w-full']"
                  @change="setPosition(axis.key, $event)"
                />
              </label>
              <label class="grid gap-1 sm:col-span-3">
                {{ tr('ui.editor.opacity.value1', { value1: Math.round(underlay.opacity * 100) }) }}
                <input
                  v-model.number="underlay.opacity"
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  class="accent-accent"
                  @change="saveUnderlay"
                />
              </label>
            </div>
          </details>
        </template>
      </template>

      <p
        v-if="busy"
        class="text-xs text-mute"
        role="status"
      >
        {{ tr('ui.editor.processing.underlay.please.wait') }}
      </p>
      <p
        v-if="error"
        class="text-accent-ink text-sm"
        role="alert"
      >
        {{ error }}
      </p>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import CheckControl from './CheckControl.vue';
import { t as tr } from '../i18n/index.ts';
import { detectWallLines, convertDetectedWalls } from '../services/autoTraceEngine.ts';
import { getEditorHost } from '../services/editorHost.ts';
import { projectWalls } from '../editor/projectGeometry.ts';
import { readableId, usedIds } from '../models/readableIds.ts';
import { levelState } from '../stores/levelState.ts';
import {
  calibrateUnderlay,
  clearUnderlay,
  restoreUnderlay,
  saveUnderlay,
  underlay,
  underlayScope,
} from '../services/underlayState.ts';
import type { DetectedWall } from '../services/autoTraceEngine.ts';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Point, Project } from '../types/project.ts';

const secondary =
  'rounded-lg border border-line px-3 py-2 text-sm font-medium hover:bg-sheet disabled:cursor-not-allowed disabled:opacity-45';
const primary =
  'rounded-lg border border-ink bg-ink px-3 py-2 text-sm font-medium text-paper hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45';
const inputClass = 'rounded-lg border border-line bg-paper px-2 py-1.5';
const positions = [
  { key: 'x', label: 'ui.editor.x.mm' },
  { key: 'y', label: 'ui.editor.y.mm' },
  { key: 'width', label: 'ui.editor.underlay.width.mm' },
] as const;
type TraceReview = {
  walls: DetectedWall[];
  project: Project;
  revision: number;
  levelId: string;
};
const dialog = ref<HTMLDialogElement | null>(null);
const preview = ref<SVGGraphicsElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const open = ref(false);
const busy = ref(false);
const error = ref('');
const calibrating = ref(false);
const points = ref<Point[]>([]);
const realLength = ref<number | null>(null);
const hasImage = computed(() => underlay.scope === underlayScope.value && !!underlay.image);
const scaleReady = computed(() => underlay.calibrated && underlay.scaleSource !== 'area-estimate');
const review = shallowRef<TraceReview | null>(null);
const selected = ref(new Set<number>());
const pdfDocument = shallowRef<PDFDocumentProxy | null>(null);
const pdfPage = ref(1);
const pdfPages = ref(0);

const lineAttributes = ({ start, end }: Pick<DetectedWall, 'start' | 'end'>) => ({
  x1: start.x,
  y1: start.y,
  x2: end.x,
  y2: end.y,
});
function pointMark(x: number, y: number): string {
  const size = underlay.width * 0.008;
  return `M${x - size},${y}h${size * 2}M${x},${y - size}v${size * 2}`;
}

function close(): void {
  open.value = false;
  calibrating.value = false;
  points.value = [];
  cancelReview();
  dialog.value?.close();
}
async function start(): Promise<void> {
  const scope = underlayScope.value;
  await restoreUnderlay(scope);
  if (scope !== underlayScope.value) return;
  error.value = '';
  open.value = true;
  if (!dialog.value!.open) dialog.value!.showModal();
}
async function openCanvas(): Promise<void> {
  close();
  await (await getEditorHost()).setView('2d');
}
function beginCalibration(): void {
  points.value = [];
  realLength.value = null;
  calibrating.value = true;
  error.value = '';
}
function pickPoint(event: MouseEvent): void {
  const matrix = preview.value?.getScreenCTM();
  if (!calibrating.value || !matrix) return;
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  if (
    x < underlay.x ||
    x > underlay.x + underlay.width ||
    y < underlay.y ||
    y > underlay.y + underlay.height
  )
    return;
  points.value.push({ x, y });
  calibrating.value = points.value.length < 2;
}
function applyCalibration(): void {
  try {
    calibrateUnderlay(points.value[0], points.value[1], realLength.value);
    points.value = [];
    error.value = '';
    saveUnderlay();
  } catch (e) {
    error.value = (e as Error).message;
  }
}
function setVisible(visible: boolean): void {
  underlay.visible = visible;
  saveUnderlay();
}
function setPosition(key: 'x' | 'y' | 'width', event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  if (
    !(event.target as HTMLInputElement).value ||
    !Number.isFinite(value) ||
    (key === 'width' && value <= 0)
  ) {
    (event.target as HTMLInputElement).value = String(underlay[key]);
    return;
  }
  if (key === 'width') {
    underlay.height *= value / underlay.width;
    underlay.calibrated = true;
    underlay.scaleSource = 'manual';
  }
  points.value = [];
  calibrating.value = false;
  underlay[key] = value;
  saveUnderlay();
}
function previewImage(canvas: HTMLCanvasElement, name: string, scope: string): void {
  if (scope !== underlayScope.value) return;
  const factor = Math.min(1, 1800 / Math.max(canvas.width, canvas.height));
  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(canvas.width * factor));
  output.height = Math.max(1, Math.round(canvas.height * factor));
  const context = output.getContext('2d', { alpha: false })!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, output.width, output.height);
  context.drawImage(canvas, 0, 0, output.width, output.height);
  const vb = (document.getElementById('plan') as unknown as SVGSVGElement | null)?.viewBox?.baseVal;
  const width = vb?.width ? vb.width * 0.75 : 8000;
  const height = width * (output.height / output.width);
  Object.assign(underlay, {
    image: output.toDataURL('image/jpeg', 0.86),
    name,
    scope,
    width,
    height,
    x: vb?.width ? vb.x + (vb.width - width) / 2 : 0,
    y: vb?.height ? vb.y + (vb.height - height) / 2 : 0,
    calibrated: false,
    scaleSource: null,
    visible: true,
  });
  points.value = [];
  calibrating.value = false;
  saveUnderlay();
}
async function renderPdfPage(pdf: PDFDocumentProxy, number: number, scope: string): Promise<void> {
  const { rasterizeUnderlayPage } = await import('../services/underlayPdf.ts');
  previewImage(await rasterizeUnderlayPage(pdf, number), `PDF · ${number}`, scope);
}
async function showPdfPage(): Promise<void> {
  const scope = underlayScope.value;
  pdfPage.value = Math.max(1, Math.min(pdfPages.value, Math.floor(Number(pdfPage.value) || 1)));
  busy.value = true;
  error.value = '';
  try {
    await renderPdfPage(pdfDocument.value!, pdfPage.value, scope);
  } catch {
    error.value = tr('ui.trace.file.error');
  } finally {
    busy.value = false;
  }
}
async function onFile(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0];
  (event.target as HTMLInputElement).value = '';
  if (!file || busy.value) return;
  if (file.size > 25 * 1024 * 1024) {
    error.value = tr('ui.trace.file.error');
    return;
  }
  const scope = underlayScope.value;
  busy.value = true;
  error.value = '';
  try {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const { readUnderlayPdf } = await import('../services/underlayPdf.ts');
      const pdf = await readUnderlayPdf(file);
      try {
        await renderPdfPage(pdf, 1, scope);
        if (scope !== underlayScope.value) return;
        releasePdf();
        pdfDocument.value = pdf;
        pdfPages.value = pdf.numPages;
        pdfPage.value = 1;
      } finally {
        if (pdfDocument.value !== pdf) await pdf.loadingTask.destroy();
      }
    } else {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Unsupported underlay file');
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      previewImage(canvas, file.name, scope);
      if (scope === underlayScope.value) releasePdf();
    }
  } catch {
    error.value = tr('ui.trace.file.error');
  } finally {
    busy.value = false;
  }
}
function releasePdf(): void {
  pdfDocument.value?.loadingTask.destroy().catch(() => {});
  pdfDocument.value = null;
}
async function detect(): Promise<void> {
  const scope = underlayScope.value;
  busy.value = true;
  error.value = '';
  try {
    const host = await getEditorHost();
    const revision = host.getRevision();
    const project = host.getProject();
    const source = { ...underlay };
    const image = new Image();
    image.src = source.image;
    await image.decode();
    if (!open.value || scope !== underlayScope.value) return;
    const scale = Math.min(1, 850 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const existing = projectWalls(project);
    const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;
    const walls = convertDetectedWalls(detectWallLines(pixels), source, canvas.width, canvas.height)
      .filter(
        ({ start, end }) =>
          !existing.some(
            (wall) =>
              (samePoint(start, wall.start) && samePoint(end, wall.end)) ||
              (samePoint(end, wall.start) && samePoint(start, wall.end)),
          ),
      )
      .slice(0, 100);
    if (!walls.length) {
      error.value = tr('ui.trace.empty');
      return;
    }
    selected.value = new Set(walls.map((_, index) => index));
    review.value = { walls, project, revision, levelId: levelState.activeId };
  } catch {
    error.value = tr('ui.trace.empty');
  } finally {
    busy.value = false;
  }
}
function toggleWall(index: number): void {
  if (busy.value) return;
  if (selected.value.has(index)) selected.value.delete(index);
  else selected.value.add(index);
}
function cancelReview(): void {
  review.value = null;
  selected.value = new Set();
}
async function addWalls(): Promise<void> {
  if (busy.value || !review.value || !selected.value.size) return;
  const { project, revision, levelId, walls } = review.value;
  const scope = underlayScope.value;
  busy.value = true;
  error.value = '';
  try {
    const ids = usedIds(project);
    const height = levelState.levels.find((level) => level.active)?.height || 2800;
    const operations = walls.flatMap((wall, index) => {
      if (!selected.value.has(index)) return [];
      const id = readableId('wall', ids);
      ids.add(id);
      return [{ type: 'addWall', wall: { ...wall, id, height } }];
    });
    const host = await getEditorHost();
    if (!open.value || scope !== underlayScope.value) return;
    const result = await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: revision,
      levelId,
      label: 'Trace walls',
      operations,
    });
    if (scope !== underlayScope.value) return;
    await openCanvas();
    const message =
      result.persistence === 'failed'
        ? tr('ui.notes.error.storage')
        : tr('ui.trace.added', { value1: operations.length });
    window.dispatchEvent(new CustomEvent('floorplan:toast', { detail: message }));
  } catch {
    cancelReview();
    error.value = tr('ui.trace.apply.error');
  } finally {
    busy.value = false;
  }
}
async function remove(): Promise<void> {
  const scope = underlayScope.value;
  busy.value = true;
  error.value = '';
  try {
    await clearUnderlay();
    if (scope !== underlayScope.value) return;
    releasePdf();
    points.value = [];
    calibrating.value = false;
  } catch {
    error.value = tr('ui.trace.remove.error');
  } finally {
    busy.value = false;
  }
}
watch(
  underlayScope,
  (scope) => {
    close();
    releasePdf();
    restoreUnderlay(scope);
  },
  { immediate: true },
);
onMounted(() => window.addEventListener('floorplan:underlay', start));
onUnmounted(() => {
  window.removeEventListener('floorplan:underlay', start);
  releasePdf();
});
</script>
