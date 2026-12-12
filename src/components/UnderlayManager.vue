<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="ul-overlay fixed inset-0 z-[70] grid place-items-center overflow-auto bg-ink/40 p-4"
      @click.self="close"
    >
      <section
        class="ul-dialog flex max-h-[92dvh] w-[min(760px,100%)] flex-col gap-4 overflow-auto rounded-2xl border border-line bg-paper p-6 text-sm shadow-float [&_button]:rounded-lg [&_button]:border [&_button]:border-line [&_button]:px-3 [&_button]:py-2 [&_footer]:flex [&_footer]:items-center [&_footer]:gap-2 [&_footer>span]:flex-1 [&_h2]:text-lg [&_h2]:font-semibold [&_header]:flex [&_header]:items-center [&_header]:justify-between [&_input]:rounded-lg [&_input]:border [&_input]:border-line [&_input]:p-2"
        role="dialog"
        aria-modal="true"
        :aria-label="tr('ui.editor.underlay.import.scale.calibration')"
      >
        <header>
          <h2>
            <AppIcon name="compass" />
            {{ tr('ui.editor.2d.underlay.tracing') }}
          </h2>
          <button
            type="button"
            @click="close"
            :aria-label="tr('ui.close')"
          >
            <AppIcon name="x" />
          </button>
        </header>
        <div class="ul-scroll min-h-0 flex-1 overflow-auto">
          <p class="ul-muted my-2 text-xs leading-relaxed text-mute">
            {{
              tr(
                'ui.editor.import.a.floor.plan.as.reference.automatic.dimension.recognition.aids.scale.calibration.walls.are.drawn.m',
              )
            }}
          </p>
          <label
            class="ul-upload flex flex-col items-center gap-3 rounded-xl border border-dashed border-rule bg-sheet p-8 text-center"
          >
            {{ tr('ui.editor.underlay.file.jpg.png.webp.or.pdf') }}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
              @change="onFile"
            />
          </label>
          <div
            v-if="pdfBuffer"
            class="ul-line my-3 flex flex-wrap items-center justify-between gap-3"
          >
            <label>
              {{ tr('ui.editor.pdf.page') }}
              <input
                type="number"
                min="1"
                :max="pdfPages"
                v-model.number="pdfPage"
              />
            </label>
            <span>{{ tr('ui.editor.value1.pages.total', { value1: pdfPages }) }}</span>
            <button
              type="button"
              @click="renderPage"
              :disabled="busy"
            >
              {{ tr('ui.editor.load.page') }}
            </button>
          </div>
          <p
            v-if="busy"
            class="ul-muted my-2 text-xs leading-relaxed text-mute"
            role="status"
          >
            {{ progressMessage || tr('ui.editor.processing.underlay.please.wait') }}
          </p>
          <p
            v-if="error"
            class="ul-error text-sm text-red-600"
            role="alert"
          >
            {{ error }}
          </p>
          <template v-if="underlay.image">
            <div
              class="ul-preview my-3 flex max-h-80 justify-center overflow-hidden rounded-xl border border-line bg-sheet [&_img]:max-h-80 [&_img]:max-w-full [&_img]:object-contain"
            >
              <img
                :src="underlay.image"
                :alt="underlay.name || tr('ui.editor.plan.underlay')"
              />
            </div>
            <div class="ul-line my-3 flex flex-wrap items-center justify-between gap-3">
              <strong>{{ underlay.name }}</strong>
              <label class="inline-flex cursor-pointer items-center gap-2">
                <CheckControl
                  :model-value="underlay.visible"
                  @update:model-value="setVisible"
                />
                {{ tr('ui.editor.show.underlay') }}
              </label>
            </div>
            <div class="ul-line my-3 flex flex-wrap items-center justify-between gap-3">
              <label>
                {{ tr('ui.editor.opacity.value1', { value1: Math.round(underlay.opacity * 100) }) }}
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  v-model.number="underlay.opacity"
                  @change="persist"
                />
              </label>
            </div>
            <div
              class="ul-fields my-3 grid grid-cols-3 gap-3 max-sm:grid-cols-1 [&_input]:w-full [&_label]:flex [&_label]:flex-col [&_label]:gap-1"
            >
              <label>
                {{ tr('ui.editor.x.mm') }}
                <input
                  type="number"
                  v-model.number="underlay.x"
                  @change="persist"
                />
              </label>
              <label>
                {{ tr('ui.editor.y.mm') }}
                <input
                  type="number"
                  v-model.number="underlay.y"
                  @change="persist"
                />
              </label>
              <label>
                {{ tr('ui.editor.underlay.width.mm') }}
                <input
                  type="number"
                  min="1"
                  v-model.number="underlay.width"
                  @change="fixRatio"
                />
              </label>
            </div>
            <div class="ul-calibration my-3 grid gap-3 rounded-xl border border-line bg-sheet p-4">
              <div class="ul-line my-3 flex flex-wrap items-center justify-between gap-3">
                <strong>{{ tr('ui.editor.scale.calibration') }}</strong>
                <button
                  type="button"
                  class="ul-primary border-ink! bg-ink! text-paper!"
                  :disabled="busy"
                  @click="runAutomatic"
                >
                  {{
                    busy ? tr('ui.editor.processing') : tr('ui.editor.auto.recognize.dimensions')
                  }}
                </button>
              </div>
              <p class="ul-muted my-2 text-xs leading-relaxed text-mute">
                {{
                  tr(
                    'ui.editor.analyzes.dimension.lines.first.falls.back.to.room.areas.estimates.cannot.be.used.as.construction.dimensio',
                  )
                }}
              </p>
              <p
                v-if="scaleMessage"
                :class="scaleConfirmed ? 'ul-success' : 'ul-warning'"
              >
                {{ scaleMessage }}
              </p>
              <details>
                <summary>
                  {{
                    tr('ui.editor.advanced.manual.scale.calibration.for.plans.without.dimensions')
                  }}
                </summary>
                <b>
                  {{ tr('ui.editor.calibration') }}
                  {{
                    underlay.calibrated
                      ? tr('ui.editor.calibrated')
                      : tr('ui.editor.not.calibrated')
                  }}
                </b>
                <p>
                  {{
                    tr(
                      'ui.editor.click.pick.two.points.tap.both.ends.of.a.known.dimension.line.on.the.2d.plan.then.enter.actual.length.mm',
                    )
                  }}
                </p>
                <div class="ul-line my-3 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    class="ul-primary border-ink! bg-ink! text-paper!"
                    @click="beginCalibration"
                  >
                    {{
                      points.length === 1
                        ? tr('ui.editor.pick.second.point')
                        : tr('ui.editor.pick.two.points')
                    }}
                  </button>
                  <span v-if="points.length">
                    {{ tr('ui.editor.value1.2.points.picked', { value1: points.length }) }}
                  </span>
                </div>
                <div class="ul-line my-3 flex flex-wrap items-center justify-between gap-3">
                  <label>
                    {{ tr('ui.editor.actual.distance.mm') }}
                    <input
                      type="number"
                      v-model.number="realLength"
                      min="1"
                      step="1"
                    />
                  </label>
                  <button
                    type="button"
                    :disabled="points.length !== 2"
                    @click="applyCalibration"
                  >
                    {{ tr('ui.editor.apply.scale') }}
                  </button>
                </div>
              </details>
            </div>
          </template>
        </div>
        <footer>
          <button
            type="button"
            v-if="underlay.image"
            @click="remove"
          >
            {{ tr('ui.editor.remove.underlay') }}
          </button>
          <span></span>
          <button
            type="button"
            @click="close"
            class="ul-primary border-ink! bg-ink! text-paper!"
          >
            {{ tr('ui.editor.done.start.tracing') }}
          </button>
        </footer>
      </section>
    </div>
    <div
      v-if="calibrating"
      class="ul-calibration-banner fixed top-3 left-1/2 z-[60] -translate-x-1/2 rounded-xl border border-line bg-paper p-4 text-sm shadow-lg"
    >
      {{
        tr('ui.editor.click.point.value1.on.plan.for.calibration.esc.to.cancel', {
          value1: points.length === 0 ? '1' : '2',
        })
      }}
      <button @click="stopCalibration">{{ tr('ui.cancel') }}</button>
    </div>
  </Teleport>
</template>
<script setup>
import AppIcon from './AppIcon.vue';
import { onMounted, onUnmounted, ref, computed } from 'vue';
import { localeState, t } from '../i18n/index.js';
import CheckControl from './CheckControl.vue';
import { recognizeDimensions, extractDimensionScales } from '../services/autoScaleEngine.js';
import { findAreaLabels, estimateScaleFromRoomAreas } from '../services/areaScaleEngine.js';
import {
  underlay,
  restoreUnderlay,
  saveUnderlay,
  clearUnderlay,
  calibrateUnderlay,
  calibrateUnderlayFromPixels,
} from '../services/underlayState.js';
const isEn = computed(() => localeState.locale === 'en');
const isZh = computed(() => (localeState.locale || '').startsWith('zh'));
const tr = (text, params) => t(text, params);
const open = ref(false),
  busy = ref(false),
  error = ref(''),
  calibrating = ref(false),
  points = ref([]),
  realLength = ref(3000),
  pdfBuffer = ref(null),
  pdfPages = ref(0),
  pdfPage = ref(1);
let pdfDocument = null,
  pdfLib = null;
const progressMessage = ref(''),
  scaleMessage = ref(''),
  scaleConfirmed = ref(false);
async function makeImageData(maxEdge = 1100) {
  const img = new Image();
  img.src = underlay.image;
  await img.decode();
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
async function runAutomatic() {
  if (!underlay.image) return;
  busy.value = true;
  error.value = '';
  scaleMessage.value = '';
  scaleConfirmed.value = false;
  try {
    progressMessage.value = tr('ui.editor.recognizing.dimensions.and.scale');
    const image = await makeImageData(1600);
    const recognition = await recognizeDimensions(image);
    const result = extractDimensionScales(image, recognition.words);
    const labels = findAreaLabels(recognition.words, recognition.rawText);
    const estimate = !result?.confident ? estimateScaleFromRoomAreas(image, labels) : null;
    const chosen = result?.confident ? result : estimate;
    if (chosen) {
      calibrateUnderlayFromPixels(chosen.mmPerPixel, image.width, image.height);
      underlay.scaleSource = estimate ? 'area-estimate' : 'dimensions';
      persist();
      scaleConfirmed.value = !!result?.confident;
      scaleMessage.value = estimate
        ? tr(
            'ui.editor.estimated.value1.mm.px.based.on.value2.room.areas.not.for.construction.please.calibrate.manually',
            { value1: estimate.mmPerPixel.toFixed(2), value2: estimate.areas },
          )
        : tr(
            'ui.editor.calibrated.value1.mm.px.based.on.value2.dimension.annotations.please.verify.known.dimensions',
            { value1: result.mmPerPixel.toFixed(2), value2: result.matched },
          );
    } else
      scaleMessage.value = tr(
        'ui.editor.no.reliable.dimension.data.found.please.use.two.point.manual.calibration.below',
      );
  } catch (e) {
    error.value = tr('ui.editor.auto.recognition.failed') + e.message;
  } finally {
    busy.value = false;
    progressMessage.value = '';
  }
}
function persist() {
  if (!saveUnderlay())
    error.value = tr(
      'ui.editor.storage.quota.exceeded.underlay.works.for.current.session.but.may.need.re.import.after.reload',
    );
}
function setVisible(visible) {
  underlay.visible = visible;
  persist();
}
function fixRatio() {
  underlay.width = Math.max(1, Number(underlay.width) || 1);
  underlay.height = underlay.width / originalAspect;
  persist();
}
let originalAspect = 4 / 3;
function close() {
  stopCalibration();
  open.value = false;
}
function start() {
  open.value = true;
  error.value = '';
}
function stopCalibration() {
  calibrating.value = false;
  points.value = [];
}
function beginCalibration() {
  open.value = false;
  points.value = [];
  calibrating.value = true;
}
function capturePoint(event) {
  if (!calibrating.value || event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  const svg = document.getElementById('plan'),
    matrix = svg?.getScreenCTM();
  if (!matrix) return;
  const pt = svg.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;
  const m = pt.matrixTransform(matrix.inverse());
  points.value = [...points.value, { x: m.x, y: m.y }];
  if (points.value.length === 2) {
    calibrating.value = false;
    open.value = true;
  }
}
function applyCalibration() {
  try {
    calibrateUnderlay(points.value[0], points.value[1], Number(realLength.value));
    persist();
    points.value = [];
    error.value = '';
  } catch (e) {
    error.value = e.message;
  }
}
function previewImage(src, name, w, h) {
  scaleMessage.value = '';
  scaleConfirmed.value = false;
  const svg = document.getElementById('plan'),
    vb = svg?.viewBox?.baseVal;
  originalAspect = w / h;
  underlay.image = src;
  underlay.name = name;
  underlay.width = vb?.width ? vb.width * 0.75 : 8000;
  underlay.height = underlay.width / originalAspect;
  underlay.x = vb ? vb.x + (vb.width - underlay.width) / 2 : 0;
  underlay.y = vb ? vb.y + (vb.height - underlay.height) / 2 : 0;
  underlay.calibrated = false;
  underlay.visible = true;
  persist();
}
function canvasData(canvas) {
  const out = document.createElement('canvas'),
    factor = Math.min(1, 1800 / Math.max(canvas.width, canvas.height));
  out.width = Math.max(1, Math.round(canvas.width * factor));
  out.height = Math.max(1, Math.round(canvas.height * factor));
  out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height);
  return { src: out.toDataURL('image/jpeg', 0.78), width: out.width, height: out.height };
}
async function renderPage() {
  if (!pdfDocument) return;
  busy.value = true;
  error.value = '';
  try {
    const num = Math.max(1, Math.min(pdfPages.value, Math.floor(Number(pdfPage.value) || 1)));
    pdfPage.value = num;
    const page = await pdfDocument.getPage(num),
      viewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, 2000 / Math.max(viewport.width, viewport.height));
    const v = page.getViewport({ scale }),
      canvas = document.createElement('canvas');
    canvas.width = Math.ceil(v.width);
    canvas.height = Math.ceil(v.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise;
    const image = canvasData(canvas);
    previewImage(image.src, `PDF Page  ${num} pages`, image.width, image.height);
  } catch (e) {
    error.value = `PDF Conversion failed: ${e.message}`;
  } finally {
    busy.value = false;
  }
}
async function onFile(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  ev.target.value = '';
  if (file.size > 25 * 1024 * 1024) {
    error.value = 'Use an underlay file smaller than 25 MB.';
    return;
  }
  busy.value = true;
  error.value = '';
  try {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      pdfLib ??= await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');
      pdfLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
      pdfBuffer.value = await file.arrayBuffer();
      pdfDocument = await pdfLib.getDocument({ data: new Uint8Array(pdfBuffer.value) }).promise;
      pdfPages.value = pdfDocument.numPages;
      pdfPage.value = 1;
      busy.value = false;
      await renderPage();
      return;
    }
    if (!/^image\/(png|jpeg|webp)$/.test(file.type))
      throw new Error('Only JPG, PNG, WEBP and PDF files are supported');
    pdfBuffer.value = null;
    pdfDocument = null;
    const bitmap = await createImageBitmap(file),
      canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    const image = canvasData(canvas);
    previewImage(image.src, file.name, image.width, image.height);
  } catch (e) {
    error.value = 'Could not read underlay: ' + e.message;
  } finally {
    busy.value = false;
  }
}
function remove() {
  if (confirm('Remove the underlay? Traced walls and furniture will remain.')) {
    clearUnderlay();
    stopCalibration();
  }
}
function keydown(e) {
  if (e.key === 'Escape' && calibrating.value) {
    stopCalibration();
    e.preventDefault();
  } else if (e.key === 'Escape' && open.value) close();
}
onMounted(() => {
  restoreUnderlay();
  window.addEventListener('floorplan:underlay', start);
  document.getElementById('plan')?.addEventListener('pointerdown', capturePoint, true);
  window.addEventListener('keydown', keydown);
});
onUnmounted(() => {
  window.removeEventListener('floorplan:underlay', start);
  document.getElementById('plan')?.removeEventListener('pointerdown', capturePoint, true);
  window.removeEventListener('keydown', keydown);
});
</script>
