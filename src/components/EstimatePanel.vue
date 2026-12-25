<template>
  <fieldset
    :disabled="pending"
    class="m-0 grid min-w-0 gap-3 border-0 p-0"
    data-testid="estimate-panel"
  >
    <div class="grid grid-cols-2 gap-2">
      <label>
        {{ $t('ui.quote.currency') }}
        <SelectMenu
          :label="$t('ui.quote.currency')"
          :model-value="quote.currency"
          :options="currencies.map((code) => ({ value: code, label: code }))"
          @update:model-value="setSetting('currency', $event)"
        />
      </label>
      <label>
        {{ $t('ui.quote.market') }}
        <input
          :value="quote.market || ''"
          maxlength="2"
          placeholder="US, DE, JP…"
          @change="
            setSetting(
              'market',
              ($event.target as HTMLInputElement).value.trim().toUpperCase() || null,
            )
          "
        />
      </label>
      <label>
        {{ $t('ui.quote.waste') }}
        <input
          type="number"
          min="0"
          max="100"
          :value="Number((quote.settings.floorWasteRate * 100).toFixed(4))"
          @change="
            setSetting('floorWasteRate', Number(($event.target as HTMLInputElement).value) / 100)
          "
        />
      </label>
      <label>
        {{ $t('ui.estimate.contingency') }}
        <input
          type="number"
          min="0"
          max="100"
          :value="Number((quote.settings.contingencyRate * 100).toFixed(4))"
          @change="
            setSetting('contingencyRate', Number(($event.target as HTMLInputElement).value) / 100)
          "
        />
      </label>
      <label class="col-span-2 flex-row! items-center gap-2 text-ink!">
        <CheckControl
          :model-value="!!quote.settings.renovation"
          data-testid="estimate-renovation"
          @update:model-value="setSetting('renovation', $event)"
        />
        {{ $t('ui.quote.renovation') }}
      </label>
    </div>
    <div class="rounded-lg border border-line bg-sheet p-3">
      <p class="m-0 text-xs text-mute">{{ $t('ui.quote.known') }}</p>
      <p
        class="m-0 font-mono text-lg tabular-nums"
        data-testid="quote-subtotal"
      >
        {{ money(quote.totals.knownSubtotalMinor) }}
      </p>
      <p class="mt-1 mb-0 text-xs text-mute">
        {{ $t('ui.quote.unpriced') }}: {{ quote.coverage.unpricedLines }} /
        {{ quote.coverage.totalLines }}
      </p>
      <p class="mt-1 mb-0 text-xs">
        {{ $t('ui.estimate.total.caption') }} {{ money(quote.totals.totalMinor) }}
      </p>
    </div>
    <label>
      {{ $t('ui.item') }}
      <SelectMenu
        v-model="selected"
        :label="$t('ui.item')"
        :options="
          quote.rows.map((row) => ({
            value: row.id,
            label: `${rowName(row)} · ${row.quantity!.toFixed(2)} ${row.unit} · ${money(row.amountMinor)}`,
          }))
        "
        @change="loadRate"
      />
    </label>
    <p
      v-if="row?.paintLiters"
      class="m-0 text-xs text-mute"
    >
      {{
        $t('ui.quote.paint.liters', {
          value1: Math.ceil(row.paintLiters),
          value2: quote.renovation!.paint.coats,
        })
      }}
    </p>
    <p
      v-if="row?.drywallSheets"
      class="m-0 text-xs text-mute"
    >
      {{ $t('ui.quote.partitions.detail', { sheets: row.drywallSheets, studs: row.studs }) }}
    </p>
    <form
      v-if="row"
      class="grid gap-2"
      @submit.prevent="saveRate"
    >
      <label>
        {{ $t('ui.quote.price') }} ({{ quote.currency }})
        <input
          v-model="price"
          inputmode="decimal"
          placeholder="—"
        />
      </label>
      <div
        v-if="row.quantityUnit !== 'item'"
        class="grid grid-cols-2 gap-2"
      >
        <label>
          {{ $t('ui.quote.unit') }}
          <SelectMenu
            v-model="unit"
            :label="$t('ui.quote.unit')"
            :options="[
              { value: row.quantityUnit, label: row.quantityUnit === 'm2' ? 'm²' : 'm' },
              { value: 'pack', label: $t('ui.quote.pack') },
            ]"
          />
        </label>
        <label v-if="unit === 'pack'">
          {{ $t('ui.quote.coverage') }}
          <input
            v-model="coverage"
            type="number"
            min="0.000001"
            step="any"
          />
        </label>
      </div>
      <ToolButton
        icon="save"
        @click="saveRate"
      >
        {{ $t('ui.save') }}
      </ToolButton>
    </form>
    <ToolButton
      icon="save"
      @click="saveQuote"
    >
      {{ $t('ui.quote.save') }}
    </ToolButton>
    <details
      v-if="snapshots.length"
      class="text-xs"
    >
      <summary class="cursor-pointer text-mute">
        {{ $t('ui.quote.snapshots') }} ({{ snapshots.length }})
      </summary>
      <div
        v-for="snapshot in snapshots"
        :key="snapshot.id"
        class="mt-2 border-t border-line pt-2"
      >
        <p class="m-0">{{ new Date(snapshot.quote.asOf).toLocaleString(localeState.locale) }}</p>
        <p class="m-0">
          {{ $t('ui.quote.known') }}:
          {{
            formatMoney(
              snapshot.quote.totals.knownSubtotalMinor,
              snapshot.quote.currency,
              localeState.locale,
            )
          }}
        </p>
        <p class="m-0">
          {{ $t('ui.quote.unpriced') }}: {{ snapshot.quote.coverage.unpricedLines }}
        </p>
      </div>
    </details>
    <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.quote.exclusions') }}</p>
    <p
      v-if="error"
      class="m-0 text-xs text-red-700"
      role="alert"
    >
      {{ error }}
    </p>
  </fieldset>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { getEditorHost } from '../services/editorHost.ts';
import { createProjectQuote } from '../estimates/quoteEngine.ts';
import {
  formatMoney,
  localizedPriceToMinor,
  minorToDecimal,
  currencies,
} from '../catalog/contracts.ts';
import { quoteRowName } from '../services/quoteLabels.ts';
import ToolButton from './ToolButton.vue';
import SelectMenu from './SelectMenu.vue';
import { localeState, t } from '../i18n/index.ts';
import CheckControl from './CheckControl.vue';
import type { EditorHost } from '../services/editorHost.ts';
import type { ProjectQuoteRow } from '../estimates/quoteEngine.ts';
import type { EstimateSettings, Project } from '../types/project.ts';
let host: EditorHost | undefined;
let mounted = false;
const project = ref({ furniture: [], rooms: {} } as Project),
  revision = ref(0),
  selected = ref(''),
  price = ref(''),
  unit = ref<'item' | 'm2' | 'm' | 'pack'>('item'),
  coverage = ref<string | number>(''),
  error = ref('');
const pending = ref(false);
const quote = computed(() => createProjectQuote(project.value, { revision: revision.value }));
const snapshots = computed(() => project.value.quoteSnapshots || []);
const row = computed(() => quote.value.rows.find((value) => value.id === selected.value));
const money = (value: number | null | undefined) =>
  formatMoney(value, quote.value.currency, localeState.locale);
const rowName = (value: ProjectQuoteRow) => quoteRowName(value, t);
function refresh() {
  if (!host) return;
  project.value = host.getProject();
  revision.value = host.getRevision();
  loadRate();
}
function loadRate() {
  const rate =
    quote.value.settings.rates.find((value) => value.targetId === selected.value) ||
    quote.value.settings.rates.find((value) => value.targetId === row.value?.catalogItemId);
  price.value =
    row.value?.unitPriceMinor != null
      ? minorToDecimal(row.value.unitPriceMinor, quote.value.currency)
      : '';
  const own = row.value?.quantityUnit || 'item';
  unit.value =
    rate && (rate.unit === own || (own !== 'item' && rate.unit === 'pack')) ? rate.unit : own;
  coverage.value = rate?.coveragePerPack || '';
}
watch(
  () => quote.value.rows.map((value) => value.id).join('|'),
  () => {
    if (!row.value) selected.value = quote.value.rows[0]?.id || '';
    loadRate();
  },
);
onMounted(async () => {
  mounted = true;
  host = await getEditorHost();
  if (!mounted) return;
  refresh();
  window.addEventListener('floorplan:project-change', refresh);
});
onUnmounted(() => {
  mounted = false;
  window.removeEventListener('floorplan:project-change', refresh);
});
async function apply(operations: unknown[]) {
  if (pending.value) return;
  pending.value = true;
  error.value = '';
  try {
    if (!host) return;
    const result = await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: revision.value,
      label: 'Update project quote',
      operations,
    });
    if (result.persistence === 'failed') error.value = t('ui.quote.error');
  } catch {
    error.value = t('ui.quote.error');
    refresh();
  } finally {
    pending.value = false;
  }
}
async function setSetting(key: keyof EstimateSettings, value: unknown) {
  await apply([
    { type: 'setEstimateSettings', settings: { ...quote.value.settings, [key]: value } },
  ]);
}
async function saveRate() {
  try {
    const rates = quote.value.settings.rates.filter(
      (value) =>
        value.targetId !== selected.value ||
        (price.value.trim() === '' && value.money.currency !== quote.value.currency),
    );
    if (price.value.trim() !== '')
      rates.push({
        targetId: selected.value,
        money: {
          amountMinor: localizedPriceToMinor(price.value, quote.value.currency, localeState.locale),
          currency: quote.value.currency,
        },
        unit: unit.value,
        ...(unit.value === 'pack' ? { coveragePerPack: Number(coverage.value) } : {}),
        source: {
          kind: 'manual',
          label: 'User-entered price',
          observedAt: new Date().toISOString(),
        },
      });
    await apply([{ type: 'setEstimateSettings', settings: { ...quote.value.settings, rates } }]);
  } catch {
    error.value = t('ui.quote.error');
  }
}
async function saveQuote() {
  await apply([{ type: 'saveQuote', id: crypto.randomUUID(), label: 'Project quote' }]);
}
</script>
