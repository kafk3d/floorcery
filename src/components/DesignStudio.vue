<template>
  <Teleport
    to="#stage"
    defer
  >
    <aside
      v-show="!sunStudy.active"
      class="studio-panel absolute right-3 bottom-3 flex max-h-[calc(100%-24px)] flex-col overflow-hidden rounded-xl border border-line bg-paper/95 text-ink shadow-float backdrop-blur-md max-sm:right-2 max-sm:bottom-2 max-sm:max-h-[calc(100%-16px)] [&.collapsed]:max-w-[calc(100%-24px)] [&:not(.collapsed)]:w-[min(380px,calc(100%-24px))] @max-md/stage:[&:not(.collapsed)]:left-2 @max-md/stage:[&:not(.collapsed)]:w-auto"
      :class="[expanded ? layer.panel : layer.canvas, { collapsed: !expanded }]"
      :data-layer="expanded ? 'panel' : 'canvas'"
      :aria-label="$t('ui.studio.title')"
    >
      <button
        type="button"
        class="studio-toggle flex h-9 w-full min-w-0 shrink-0 items-center gap-2 rounded-xl px-3 text-[13px] font-medium text-ink transition-colors hover:bg-ink/[0.04] pointer-coarse:h-10"
        :class="expanded && 'rounded-b-none border-b border-line'"
        :aria-expanded="expanded"
        :aria-label="$t('ui.studio.title')"
        data-tooltip-disabled
        @click="expanded = !expanded"
      >
        <AppIcon
          name="palette"
          :size="16"
          class="text-accent-700"
        />
        <span
          class="min-w-0 truncate"
          :class="!expanded && '@max-sm/stage:sr-only'"
        >
          {{ expanded ? $t('ui.studio.title') : $t('ui.studio.short') }}
        </span>
        <AppIcon
          :name="expanded ? 'chevron-down' : 'chevron-up'"
          :size="15"
          class="ml-auto text-faint"
          :class="!expanded && '@max-sm/stage:hidden'"
        />
      </button>
      <div
        v-if="expanded"
        class="studio-body grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-x-hidden overflow-y-auto p-3.5 [overflow-wrap:anywhere] [&_button:hover]:border-rule [&_button:not([role=combobox])]:h-8 [&_button:not([role=combobox])]:max-w-full [&_button:not([role=combobox])]:min-w-0 [&_button:not([role=combobox])]:truncate [&_button:not([role=combobox])]:rounded-lg [&_button:not([role=combobox])]:border [&_button:not([role=combobox])]:border-line [&_button:not([role=combobox])]:bg-paper [&_button:not([role=combobox])]:px-3 [&_button:not([role=combobox])]:text-[13px] [&_button:not([role=combobox])]:whitespace-nowrap [&_button:not([role=combobox])]:transition-colors [&_input]:h-8 [&_input]:w-full [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:border-line [&_input]:bg-paper [&_input]:px-2.5 [&_input]:text-[13px] [&_label]:grid [&_label]:gap-1 [&_label]:text-[12px] [&_label]:text-mute [&_select]:h-8 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-line [&_select]:bg-paper [&_select]:ps-2.5 [&_select]:pe-7 [&_select]:text-[13px] [&_select]:text-ink"
      >
        <div
          class="studio-tabs flex gap-0.5 rounded-lg bg-ink/[0.05] p-0.5"
          role="tablist"
          :aria-label="$t('ui.studio.title')"
          @keydown="tabKeydown"
        >
          <button
            v-for="item in tabs"
            :key="item.id"
            type="button"
            role="tab"
            class="h-7! min-w-0 justify-center border-0! bg-transparent! px-2! text-[12px]! whitespace-nowrap text-mute transition-[flex-grow,background-color] hover:text-ink [&.active]:flex-1 [&.active]:bg-paper! [&.active]:text-ink [&.active]:shadow-sm"
            :class="['inline-flex items-center gap-1.5', { active: tab === item.id }]"
            :aria-selected="tab === item.id"
            :tabindex="tab === item.id ? 0 : -1"
            :aria-label="$t(item.label)"
            @click="tab = item.id"
          >
            <AppIcon
              :name="item.icon"
              :size="15"
            />
            <span
              v-if="tab === item.id"
              class="min-w-0 truncate"
            >
              {{ $t(item.label) }}
            </span>
          </button>
        </div>
        <template v-if="tab === '3D / Materials'">
          <label>
            {{ $t('ui.studio.tools') }}
            <SelectMenu
              v-model="tool"
              :options="
                choices(
                  ['translate', 'ui.translate.gizmo'],
                  ['rotate', 'ui.rotate.gizmo'],
                  ['scale', 'ui.scale.gizmo'],
                  ['off', 'ui.disable.gizmo'],
                )
              "
              @change="emit3d"
            />
          </label>
          <p class="studio-hint m-0 text-xs leading-relaxed text-mute">
            {{
              $t(
                'ui.select.furniture.in.three.d.then.use.the.axis.controls.one.undo.step.is.recorded.when.the.ac',
              )
            }}
          </p>
          <label>
            {{ $t('ui.studio.quality') }}
            <SelectMenu
              v-model="quality"
              :options="
                choices(
                  ['low', 'ui.power.saving'],
                  ['medium', 'ui.balanced'],
                  ['high', 'ui.high.quality'],
                )
              "
              @change="emit3d"
            />
          </label>
          <label>
            {{ $t('ui.studio.lighting') }}
            <SelectMenu
              v-model="lighting"
              :options="
                choices(['day', 'ui.day'], ['evening', 'ui.evening'], ['night', 'ui.night'])
              "
              @change="emit3d"
            />
          </label>
          <label>
            {{ $t('ui.studio.wall.color') }}
            <input
              type="color"
              v-model="wallColor"
              @change="applyProjectFinishes({ wallColor })"
            />
          </label>
          <details>
            <summary class="cursor-pointer text-xs text-mute">
              {{ $t('ui.materials.paint.palette') }}
            </summary>
            <PaintPalette
              :model-value="wallColor"
              @update:model-value="(value) => applyProjectFinishes({ wallColor: value })"
            />
          </details>
          <label>
            {{ $t('ui.studio.ceiling.color') }}
            <input
              type="color"
              v-model="ceilingColor"
              @change="applyProjectFinishes({ ceilingColor })"
            />
          </label>
          <label>
            {{ $t('ui.studio.furniture.color') }}
            <input
              type="color"
              v-model="furnitureColor"
            />
          </label>
          <button @click="applyFurnitureColor">
            {{ $t('ui.apply.color.to.selected.furniture') }}
          </button>
          <label>
            {{ tr('ui.editor.furniture.frame.wood.color') }}
            <input
              type="color"
              v-model="frameColor"
            />
          </label>
          <button @click="applyFrameColor">
            {{ tr('ui.editor.apply.frame.color.to.selected') }}
          </button>
          <label>
            {{ $t('ui.studio.floor.finish') }}
            <SelectMenu
              v-model="finish"
              :options="
                Object.entries(FINISHES).map(([k, m]) => ({ value: k, label: $t(m.i18nKey) }))
              "
            />
          </label>
          <button @click="applyFinish">{{ $t('ui.apply.to.selected.room') }}</button>
          <p class="studio-hint m-0 text-xs leading-relaxed text-mute">
            {{
              $t(
                'ui.select.a.room.in.two.d.or.three.d.first.furniture.can.be.dragged.and.edited.using.gizmo.in.t',
              )
            }}
          </p>
        </template>
        <template v-if="tab === 'Plans / Versions'">
          <PhasePanel />
          <label>
            {{ $t('ui.studio.version.name') }}
            <input
              v-model.trim="versionName"
              :placeholder="$t('ui.studio.save.example')"
              maxlength="80"
            />
          </label>
          <button @click="saveVersion">{{ $t('ui.studio.version.save') }}</button>
          <label>
            {{ $t('ui.studio.version.compare') }}
            <SelectMenu
              v-model="baseline"
              :options="[
                { value: '', label: $t('ui.studio.choose') },
                ...versions.map((v) => ({
                  value: v.id,
                  label: `${v.name} · ${v.createdAt.slice(0, 10)}`,
                })),
              ]"
            />
          </label>
          <template v-if="baseline && comparison">
            <p>
              {{ $t('ui.studio.rooms') }} {{ comparison.roomsA }} → {{ comparison.roomsB }};
              {{ $t('ui.studio.furniture') }} {{ comparison.furnitureA }} →
              {{ comparison.furnitureB }}
            </p>
            <p>{{ $t('ui.studio.delta') }} {{ currency(comparison.delta) }}</p>
          </template>
          <button
            :disabled="!baseline"
            @click="restoreVersion"
          >
            {{ $t('ui.studio.version.restore') }}
          </button>
          <button
            :disabled="!baseline"
            @click="deleteVersion"
          >
            {{ $t('ui.studio.version.delete') }}
          </button>
        </template>
        <template v-if="tab === 'Work plan'">
          <WorkPlanPanel />
        </template>
        <template v-if="tab === 'Systems'">
          <SystemsPanel :focus-id="systemFocus" />
        </template>
        <ReplacementFitPanel
          v-if="tab === 'Replacement fit'"
          v-model="fitDraft"
          @download="file('floorcery-fit-check.txt', $event, 'text/plain;charset=utf-8')"
          @show-service="showFitService"
        />
        <template v-if="tab === 'Estimate / Export'">
          <EstimatePanel />
          <section
            class="grid gap-2 rounded-lg border border-line bg-sheet p-3"
            data-testid="contractor-package"
          >
            <h3 class="m-0 text-[13px] font-semibold text-ink">{{ $t('ui.package.action') }}</h3>
            <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.package.help') }}</p>
            <label class="flex! items-center gap-2 text-ink!">
              <input
                v-model="packageProject"
                type="checkbox"
                class="size-4! accent-accent-600"
              />
              {{ $t('ui.package.project') }}
            </label>
            <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.package.labels') }}</p>
            <button
              :class="btnOutlineClass"
              :disabled="packaging"
              @click="exportPackage"
            >
              {{ $t('ui.package.download') }}
            </button>
          </section>
          <button @click="exportEstimate">{{ $t('ui.estimate.export.csv') }}</button>
          <button @click="exportReport">{{ $t('ui.estimate.export.html') }}</button>
          <button @click="exportProject">{{ $t('ui.estimate.export.json') }}</button>
          <button @click="export3dHD">{{ tr('ui.editor.export.3d.4k.hd.render') }}</button>
        </template>
        <p
          v-if="message"
          class="studio-message text-xs text-graphite"
          role="status"
        >
          {{ message }}
        </p>
      </div>
    </aside>
  </Teleport>
</template>
<script setup>
import { sunStudy } from '../stores/sunStudy.js';
import AppIcon from './AppIcon.vue';
import SelectMenu from './SelectMenu.vue';
import { btnOutlineClass, layer } from './ui.js';
import { claimSurface, sidebarState } from '../stores/sidebarState.js';
import PaintPalette from './PaintPalette.vue';
import { defaultFinishes } from '../materials/projectFinishes.js';
import { getEditorHost } from '../services/editorHost.js';
import { quoteRowName } from '../services/quoteLabels.js';
import EstimatePanel from './EstimatePanel.vue';
import PhasePanel from './PhasePanel.vue';
import WorkPlanPanel from './WorkPlanPanel.vue';
import SystemsPanel from './SystemsPanel.vue';
import ReplacementFitPanel from './ReplacementFitPanel.vue';
import { newFitDraft } from '../homeRecord/replacementFit.js';
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { authorizeExport } from '../services/exportAccess.js';
import {
  FINISHES,
  calculateEstimate,
  compareDesigns,
  serializeCsv,
  plainSnapshot,
  safeTitle,
} from '../services/designStudio.js';
import { createDesignVersions } from '../services/designVersions.js';
import { formatCurrency } from '../i18n/currency.js';
import { localeState, t } from '../i18n/index.js';
let editor = null;
const tabs = [
  { id: '3D / Materials', icon: 'box', label: 'ui.studio.materials' },
  { id: 'Plans / Versions', icon: 'clock', label: 'ui.studio.versions' },
  { id: 'Estimate / Export', icon: 'package', label: 'ui.studio.export' },
  { id: 'Work plan', icon: 'list', label: 'ui.studio.workplan' },
  { id: 'Systems', icon: 'cable', label: 'ui.studio.systems' },
  { id: 'Replacement fit', icon: 'ruler', label: 'ui.fit.title' },
];
const choices = (...items) => items.map(([value, key]) => ({ value, label: t(key) }));
function tabKeydown(event) {
  const index = tabs.findIndex((item) => item.id === tab.value);
  const next = {
    ArrowRight: index + 1,
    ArrowLeft: index - 1,
    Home: 0,
    End: tabs.length - 1,
  }[event.key];
  if (next === undefined) return;
  const list = event.currentTarget;
  event.preventDefault();
  event.stopPropagation();
  const rtl = document.documentElement.dir === 'rtl' && event.key.startsWith('Arrow');
  const target = rtl ? index - (next - index) : next;
  tab.value = tabs[(target + tabs.length) % tabs.length].id;
  nextTick(() => list.querySelector('[aria-selected="true"]')?.focus());
}
const expanded = ref(false),
  tab = ref('3D / Materials'),
  tool = ref('translate'),
  quality = ref('medium'),
  lighting = ref('day'),
  wallColor = ref(defaultFinishes.wallColor),
  ceilingColor = ref(defaultFinishes.ceilingColor),
  furnitureColor = ref('#b8c3ab'),
  frameColor = ref('#c8ab8d'),
  finish = ref('wood'),
  versionName = ref('Design Plan'),
  baseline = ref(''),
  message = ref(''),
  revision = ref(0),
  systemFocus = ref(null),
  fitDraft = ref(newFitDraft()),
  versions = ref([]);
const tr = (text, params) => t(text, params);
const manager = createDesignVersions();
const current = () => (editor ? plainSnapshot(editor.state) : null);
const estimate = computed(() => {
  revision.value;
  return calculateEstimate(editor?.state || { rooms: {}, furniture: [] });
});
const comparison = computed(() => {
  revision.value;
  const old = manager.get(baseline.value);
  return old ? compareDesigns(old, current()) : null;
});
const currency = (v) => formatCurrency(v, localeState.locale, estimate.value.currency);
const update = (event) => {
  if (event?.detail?.type === 'open' && !fitDraft.value.example) fitDraft.value = newFitDraft();
  revision.value++;
  versions.value = manager.list();
  wallColor.value = editor?.state.finishes?.wallColor || defaultFinishes.wallColor;
  ceilingColor.value = editor?.state.finishes?.ceilingColor || defaultFinishes.ceilingColor;
};
onMounted(async () => {
  await nextTick();
  editor = await import('../editor/planEditor.js');
  update();
  window.addEventListener('floorplan:project-change', update);
  window.addEventListener('floorcery:contractor-package', showPackage);
  window.addEventListener('floorplan:systems', showSystems);
});
watch(expanded, (open) => open && claimSurface('studio'));
onMounted(() => {
  if (new URLSearchParams(location.search).get('fit') === 'example') {
    fitDraft.value = newFitDraft(true);
    tab.value = 'Replacement fit';
    expanded.value = true;
  }
});
watch(
  () => sidebarState.surface,
  (surface) => {
    if (surface && surface !== 'studio') expanded.value = false;
  },
);
onUnmounted(() => {
  window.removeEventListener('floorplan:project-change', update);
  window.removeEventListener('floorcery:contractor-package', showPackage);
  window.removeEventListener('floorplan:systems', showSystems);
});
function showSystems(event) {
  expanded.value = true;
  tab.value = 'Systems';
  systemFocus.value = null;
  nextTick(() => (systemFocus.value = event.detail?.id || null));
}
async function showFitService(furnitureIds) {
  expanded.value = false;
  await nextTick();
  const host = await getEditorHost();
  await host.focus({ furnitureIds, select: false, rings: true, duration: 4000 });
}
async function showPackage() {
  expanded.value = true;
  tab.value = 'Estimate / Export';
  await nextTick();
  document
    .querySelector('[data-testid="contractor-package"]')
    ?.scrollIntoView({ block: 'nearest' });
  document.querySelector('[data-testid="contractor-package"] button')?.focus();
}
function emit3d() {
  window.dispatchEvent(
    new CustomEvent('floorplan:studio-3d', {
      detail: {
        tool: tool.value,
        quality: quality.value,
        lighting: lighting.value,
        wallColor: wallColor.value,
      },
    }),
  );
}
async function applyProjectFinishes(patch) {
  try {
    const host = await getEditorHost();
    await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host.getRevision(),
      label: 'Update paint finishes',
      operations: [
        {
          type: 'setProjectFinishes',
          finishes: { ...defaultFinishes, ...host.getProject().finishes, ...patch },
        },
      ],
    });
  } catch {
    message.value = tr('ui.quote.error');
  }
}
function applyFinish() {
  const id = editor?.ui.sel?.kind === 'room' ? editor.ui.sel.id : null;
  if (!editor || !id || !editor.state.rooms[id]) {
    message.value = tr('ui.select.a.room.first');
    return;
  }
  const before = editor.snap();
  editor.state.rooms[id].mat = finish.value;
  editor.commit(before, 'room-finish');
  editor.renderAll();
  message.value = tr('ui.floor.material.applied.to.selected.room');
}
function applyFurnitureColor() {
  const f = editor?.ui.sel?.kind === 'furn' && editor.getF(editor.ui.sel.id);
  if (!f) {
    message.value = tr('ui.select.furniture.in.two.d.three.d.first');
    return;
  }
  const before = editor.snap();
  f.color = furnitureColor.value;
  editor.commit(before, 'furniture-finish');
  editor.renderAll();
  message.value = tr('ui.furniture.color.updated');
}
function applyFrameColor() {
  const f = editor?.ui.sel?.kind === 'furn' && editor.getF(editor.ui.sel.id);
  if (!f) {
    message.value = tr('ui.select.furniture.in.two.d.three.d.first');
    return;
  }
  const before = editor.snap();
  f.frameColor = frameColor.value;
  editor.commit(before, 'furniture-frame-finish');
  editor.renderAll();
  message.value = tr('ui.editor.furniture.frame.accent.color.updated');
}
async function export3dHD() {
  const sc = await import('../services/sceneController.js');
  if (sc.sceneController?.shotHD) {
    sc.sceneController.shotHD();
    message.value = tr('ui.editor.exported.3d.4k.hd.render');
  } else if (sc.sceneController?.shot) {
    sc.sceneController.shot();
    message.value = tr('ui.editor.exported.3d.image');
  } else {
    message.value = tr('ui.editor.3d.scene.is.not.loaded');
  }
}
function saveVersion() {
  try {
    if (!editor) throw Error(tr('ui.editor.is.not.ready'));
    manager.save(versionName.value, current());
    update();
    message.value = tr('ui.version.saved');
  } catch (e) {
    message.value = tr('ui.save.failed') + e.message;
  }
}
function restoreVersion() {
  const old = manager.get(baseline.value);
  if (!old) return;
  if (!confirm(tr('ui.replace.current.design.with.selected.version.you.can.undo.this.action')))
    return;
  window.dispatchEvent(new CustomEvent('floorplan:studio-restore', { detail: { project: old } }));
  message.value = tr('ui.version.restore.requested');
}
function deleteVersion() {
  manager.remove(baseline.value);
  baseline.value = '';
  update();
  message.value = tr('ui.version.deleted');
}
async function file(name, blob, type) {
  if (!(await authorizeExport(name))) return;
  const url = URL.createObjectURL(new Blob([blob], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const packageProject = ref(false),
  packaging = ref(false);
async function exportPackage() {
  packaging.value = true;
  try {
    const { downloadContractorPackage } = await import('../export/contractorDownload.js');
    await downloadContractorPackage({ includeProject: packageProject.value });
  } finally {
    packaging.value = false;
  }
}
function exportEstimate() {
  file(
    'interior-estimate.csv',
    serializeCsv(estimate.value.rows, estimate.value.currency),
    'text/csv;charset=utf-8',
  );
}
function exportProject() {
  file(
    safeTitle(versionName.value) + '.json',
    JSON.stringify(current(), null, 2),
    'application/json',
  );
}
async function exportReport() {
  const e = estimate.value,
    profile = { locale: localeState.locale };
  const escape = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const styles = [...document.querySelectorAll('style')].map((element) => element.textContent);
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    try {
      const response = await fetch(link.href);
      if (response.ok) styles.push(await response.text());
    } catch {}
  }
  const rows = e.rows
    .map(
      (row) =>
        `<tr><td>${escape(tr(row.materialId ? 'ui.editor.flooring' : 'ui.furniture'))}</td><td>${escape(quoteRowName(row, tr))}</td><td>${row.quantity.toFixed?.(2) ?? row.quantity}</td><td>${escape(row.unit)}</td><td>${currency(row.total)}</td></tr>`,
    )
    .join('');
  const html = `<!doctype html><html lang="${profile.locale}"><meta charset="utf-8"><title>Floorcery · ${escape(tr('ui.estimate'))}</title><style>${styles.join('\n')}</style><body class="mx-auto max-w-4xl overflow-auto bg-white p-8 text-base text-zinc-800"><h1 class="mb-4 text-2xl font-semibold">${escape(versionName.value)} · Floorcery</h1><p class="mb-6 text-zinc-500">${new Date().toLocaleDateString(profile.locale)} · ${e.area.toFixed(2)} m²</p><table class="w-full border-collapse text-left [&_td]:border-b [&_td]:border-zinc-200 [&_td]:p-2 [&_th]:p-2"><thead><tr><th>${escape(tr('ui.category'))}</th><th>${escape(tr('ui.item'))}</th><th>${escape(tr('ui.quantity'))}</th><th></th><th>${escape(tr('ui.quote.known'))}</th></tr></thead><tbody>${rows}</tbody></table><h2 class="mt-6 text-xl font-semibold">${escape(tr('ui.quote.known'))}: ${currency(e.subtotal)}</h2><p>${escape(tr('ui.quote.unpriced'))}: ${e.coverage.unpricedLines}</p><p class="my-4 text-sm text-zinc-500">${escape(tr('ui.quote.exclusions'))}</p><button class="rounded-lg border border-zinc-200 px-4 py-2 print:hidden" onclick="print()">${escape(tr('ui.print.save.pdf'))}</button></body></html>`;
  file('floorcery-estimate.html', html, 'text/html;charset=utf-8');
}
</script>
