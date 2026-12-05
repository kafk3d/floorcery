<template>
  <aside
    v-show="!sunStudy.active"
    class="studio-panel fixed right-[calc(var(--inspector-width,300px)+12px)] bottom-10 z-30 max-h-[calc(100dvh-200px)] w-[min(340px,calc(100vw-28px))] overflow-auto rounded-xl border border-line bg-paper/95 text-ink shadow-float backdrop-blur-md max-[1100px]:right-[56px] [&.collapsed]:w-auto"
    :class="{ collapsed: !expanded }"
  >
    <button
      class="studio-toggle inline-flex h-9 w-full items-center justify-between gap-3 border-0 bg-transparent px-3.5 text-[13px] font-medium text-ink"
      @click="expanded = !expanded"
      :aria-expanded="expanded"
    >
      {{ $t('ui.studio.title') }}
      <AppIcon
        :name="expanded ? 'chevron-down' : 'chevron-up'"
        :size="16"
      />
    </button>
    <div
      v-if="expanded"
      class="studio-body grid gap-3 border-t border-line p-3.5 [&_button]:h-8 [&_button]:rounded-lg [&_button]:border [&_button]:border-line [&_button]:bg-paper [&_button]:px-3 [&_button]:text-[13px] [&_button]:transition-colors [&_button:hover]:border-rule [&_input]:h-8 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-line [&_input]:bg-paper [&_input]:px-2.5 [&_input]:text-[13px] [&_label]:grid [&_label]:gap-1 [&_label]:text-[12px] [&_label]:text-mute [&_select]:h-8 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-line [&_select]:bg-paper [&_select]:px-2.5 [&_select]:text-[13px] [&_select]:text-ink"
    >
      <div
        class="studio-tabs flex gap-0.5 rounded-lg bg-ink/[0.05] p-0.5 [&_.active]:bg-paper! [&_.active]:text-ink! [&_.active]:shadow-sm [&_button]:h-7! [&_button]:flex-1 [&_button]:border-0! [&_button]:bg-transparent [&_button]:px-2! [&_button]:text-[12px]! [&_button]:text-mute"
      >
        <button
          v-for="item in ['3D / Materials', 'Plans / Versions', 'Estimate / Export']"
          :key="item"
          :class="{ active: tab === item }"
          @click="tab = item"
        >
          {{
            $t(
              item === '3D / Materials'
                ? 'ui.studio.materials'
                : item === 'Plans / Versions'
                  ? 'ui.studio.versions'
                  : 'ui.studio.export',
            )
          }}
        </button>
      </div>
      <template v-if="tab === '3D / Materials'">
        <label>
          {{ $t('ui.studio.tools') }}
          <select
            v-model="tool"
            @change="emit3d"
          >
            <option value="translate">{{ $t('ui.translate.gizmo') }}</option>
            <option value="rotate">{{ $t('ui.rotate.gizmo') }}</option>
            <option value="scale">{{ $t('ui.scale.gizmo') }}</option>
            <option value="off">{{ $t('ui.disable.gizmo') }}</option>
          </select>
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
          <select
            v-model="quality"
            @change="emit3d"
          >
            <option value="low">{{ $t('ui.power.saving') }}</option>
            <option value="medium">{{ $t('ui.balanced') }}</option>
            <option value="high">{{ $t('ui.high.quality') }}</option>
          </select>
        </label>
        <label>
          {{ $t('ui.studio.lighting') }}
          <select
            v-model="lighting"
            @change="emit3d"
          >
            <option value="day">{{ $t('ui.day') }}</option>
            <option value="evening">{{ $t('ui.evening') }}</option>
            <option value="night">{{ $t('ui.night') }}</option>
          </select>
        </label>
        <label>
          {{ $t('ui.studio.wall.color') }}
          <input
            type="color"
            v-model="wallColor"
            @input="emit3d"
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
          <select v-model="finish">
            <option
              v-for="(m, k) in FINISHES"
              :key="k"
              :value="k"
            >
              {{ $t(m.i18nKey) }}
            </option>
          </select>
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
          <select v-model="baseline">
            <option value="">{{ $t('ui.studio.choose') }}</option>
            <option
              v-for="v in versions"
              :key="v.id"
              :value="v.id"
            >
              {{ v.name }} · {{ v.createdAt.slice(0, 10) }}
            </option>
          </select>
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
      <template v-if="tab === 'Estimate / Export'">
        <p>
          {{ $t('ui.estimate.area.caption') }} {{ estimate.area.toFixed(2) }} m² ·
          {{ $t('ui.estimate.area.note') }}
        </p>
        <label>
          {{ $t('ui.estimate.contingency') }}
          <select v-model.number="reserve">
            <option :value="0">0%</option>
            <option :value="0.1">10%</option>
            <option :value="0.15">15%</option>
            <option :value="0.2">20%</option>
          </select>
        </label>
        <div class="studio-total font-mono text-lg font-medium tabular-nums">
          {{ $t('ui.estimate.total.caption') }} {{ currency(estimate.total) }}
        </div>
        <p class="studio-hint m-0 text-xs leading-relaxed text-mute">
          {{ $t('ui.estimate.assumptions') }}
        </p>
        <button @click="exportEstimate">{{ $t('ui.estimate.export.csv') }}</button>
        <button @click="exportReport">{{ $t('ui.estimate.export.html') }}</button>
        <button @click="exportProject">{{ $t('ui.estimate.export.json') }}</button>
        <button @click="export3dHD">{{ tr('ui.editor.export.3d.4k.hd.render') }}</button>
      </template>
      <p
        v-if="message"
        class="studio-message text-xs text-studio-700"
        role="status"
      >
        {{ message }}
      </p>
    </div>
  </aside>
</template>
<script setup>
import { sunStudy } from '../stores/sunStudy.js';
import AppIcon from './AppIcon.vue';
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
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
import { convertFromTwd, currencyCode, currencyProfile, formatCurrency } from '../i18n/currency.js';
import { localeState, t } from '../i18n/index.js';
let editor = null;
const expanded = ref(false),
  tab = ref('3D / Materials'),
  tool = ref('translate'),
  quality = ref('medium'),
  lighting = ref('day'),
  wallColor = ref('#f4f1eb'),
  furnitureColor = ref('#b8c3ab'),
  frameColor = ref('#c8ab8d'),
  finish = ref('wood'),
  versionName = ref('Design Plan'),
  reserve = ref(0.1),
  baseline = ref(''),
  message = ref(''),
  revision = ref(0),
  versions = ref([]);
const isZh = computed(() => (localeState.locale || '').startsWith('zh'));
const tr = (text, params) => t(text, params);
const manager = createDesignVersions();
const current = () => (editor ? plainSnapshot(editor.state) : null);
const estimate = computed(() => {
  revision.value;
  return calculateEstimate(editor?.state || { rooms: {}, furniture: [] }, {
    contingencyRate: reserve.value,
  });
});
const comparison = computed(() => {
  revision.value;
  const old = manager.get(baseline.value);
  return old ? compareDesigns(old, current()) : null;
});
const currency = (v) => formatCurrency(v, localeState.locale);
const update = () => {
  revision.value++;
  versions.value = manager.list();
};
onMounted(async () => {
  await nextTick();
  editor = await import('../editor/planEditor.js');
  update();
  window.addEventListener('floorplan:project-change', update);
});
onUnmounted(() => window.removeEventListener('floorplan:project-change', update));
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
function exportEstimate() {
  const locale = localeState.locale,
    rows = estimate.value.rows.map((row) => ({
      ...row,
      unitPrice: convertFromTwd(row.unitPrice, locale),
      total: convertFromTwd(row.total, locale),
    }));
  file('interior-estimate.csv', serializeCsv(rows, currencyCode(locale)), 'text/csv;charset=utf-8');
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
    profile = currencyProfile(localeState.locale);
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
        `<tr><td>${escape(row.category)}</td><td>${escape(row.name)}</td><td>${row.quantity.toFixed?.(2) ?? row.quantity}</td><td>${escape(row.unit)}</td><td>${currency(row.total)}</td></tr>`,
    )
    .join('');
  const html = `<!doctype html><html lang="${profile.locale}"><meta charset="utf-8"><title>Floorcery design estimate</title><style>${styles.join('\n')}</style><body class="mx-auto max-w-4xl overflow-auto bg-white p-8 text-base text-zinc-800"><h1 class="mb-4 text-2xl font-semibold">${escape(versionName.value)} · Floorcery</h1><p class="mb-6 text-zinc-500">${new Date().toLocaleDateString(profile.locale)} · ${e.area.toFixed(2)} m²</p><table class="w-full border-collapse text-left [&_td]:border-b [&_td]:border-zinc-200 [&_td]:p-2 [&_th]:p-2"><thead><tr><th>Category</th><th>Item</th><th>Quantity</th><th>Unit</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><h2 class="mt-6 text-xl font-semibold">${currency(e.total)}</h2><p class="my-4 text-sm text-zinc-500">${escape(e.assumptions)}</p><button class="rounded-lg border border-zinc-200 px-4 py-2 print:hidden" onclick="print()">Print / Save PDF</button></body></html>`;
  file('floorcery-estimate.html', html, 'text/html;charset=utf-8');
}
</script>
