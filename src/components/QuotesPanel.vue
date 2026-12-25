<template>
  <div
    class="grid grid-cols-[minmax(0,1fr)] gap-3"
    data-testid="quotes-panel"
  >
    <div
      v-if="!bids.length"
      class="grid justify-items-center gap-1 rounded-lg border border-dashed border-rule bg-sheet px-4 py-5 text-center"
      data-testid="quotes-empty"
    >
      <span
        class="mb-1.5 grid size-10 place-items-center rounded-xl bg-paper text-mute ring-1 ring-line ring-inset"
      >
        <AppIcon
          name="scale"
          :size="20"
        />
      </span>
      <p class="m-0 text-[13.5px] font-medium text-ink">{{ $t('ui.bids.empty.title') }}</p>
      <p class="m-0 max-w-[290px] text-[12.5px] leading-relaxed text-mute">
        {{ $t('ui.bids.empty.hint') }}
      </p>
    </div>
    <template v-else>
      <ul class="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0">
        <li
          v-for="bid in summaries"
          :key="bid.id"
          class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5 rounded-lg border border-line bg-paper p-2.5"
          :data-bid="bid.id"
        >
          <div class="min-w-0">
            <p class="m-0 truncate text-[13px] font-semibold text-ink">
              {{ bid.contractor.name }}
            </p>
            <p class="m-0 truncate text-[11.5px] text-mute">
              {{ [bid.contractor.company, day(bid.receivedAt)].filter(Boolean).join(' · ') }}
            </p>
          </div>
          <div class="text-end">
            <p
              class="m-0 font-mono text-[13px] text-ink tabular-nums"
              data-testid="bid-quoted"
            >
              {{ money(bid.totals.quotedMinor, bid.currency) }}
            </p>
            <p class="m-0 text-[11px] text-faint">{{ $t('ui.bids.total.quoted') }}</p>
          </div>
          <div class="col-span-2 flex min-w-0 flex-wrap items-center gap-1">
            <span
              v-for="chip in chips(bid)"
              :key="chip.id"
              class="inline-flex h-5 max-w-full items-center truncate rounded-md px-1.5 text-[11px]"
              :class="chip.warn ? 'bg-amber-50 text-amber-700' : 'bg-ink/[0.05] text-graphite'"
            >
              {{ chip.text }}
            </span>
            <span class="ms-auto flex shrink-0 gap-0.5">
              <button
                type="button"
                class="grid size-7! place-items-center border-0! bg-transparent! px-0! text-mute hover:bg-ink/[0.05]! hover:text-ink"
                :aria-label="`${$t('ui.bids.edit')}: ${bid.contractor.name}`"
                data-tooltip-disabled
                @click="edit(bid.id)"
              >
                <AppIcon
                  name="pencil"
                  :size="14"
                />
              </button>
              <button
                type="button"
                class="grid size-7! place-items-center border-0! bg-transparent! px-0! text-mute hover:bg-red-50! hover:text-red-600"
                :aria-label="`${$t('ui.bids.remove')}: ${bid.contractor.name}`"
                data-tooltip-disabled
                @click="remove(bid.id)"
              >
                <AppIcon
                  name="trash"
                  :size="14"
                />
              </button>
            </span>
          </div>
        </li>
      </ul>
      <button
        type="button"
        class="inline-flex items-center justify-center gap-2 border-ink! bg-ink! font-medium text-paper hover:bg-graphite!"
        data-testid="compare-quotes"
        @click="comparing = true"
      >
        <AppIcon
          name="scale"
          :size="16"
        />
        <span class="min-w-0 truncate">{{ $t('ui.bids.compare') }}</span>
      </button>
    </template>
    <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-2">
      <button
        type="button"
        class="inline-flex items-center justify-center gap-2"
        data-testid="import-quote"
        :disabled="bids.length >= bidLimits.bids"
        @click="(fileInput as HTMLInputElement).click()"
      >
        <AppIcon
          name="upload"
          :size="15"
        />
        <span class="min-w-0 truncate">{{ $t('ui.bids.import') }}</span>
      </button>
      <button
        type="button"
        class="inline-flex items-center justify-center gap-2"
        data-testid="enter-quote"
        :disabled="bids.length >= bidLimits.bids"
        @click="create"
      >
        <AppIcon
          name="plus"
          :size="15"
        />
        <span class="min-w-0 truncate">{{ $t('ui.bids.enter') }}</span>
      </button>
    </div>
    <input
      ref="fileInput"
      type="file"
      accept=".csv,.txt,text/csv,text/plain"
      class="hidden!"
      data-testid="quote-file"
      @change="importFile"
    />
    <p class="m-0 flex items-start gap-1.5 text-[11.5px] leading-snug text-mute">
      <AppIcon
        name="info"
        :size="12"
        class="mt-px shrink-0"
      />
      <span class="min-w-0">
        {{ $t('ui.bids.help') }}
        <a
          href="#contractor-package"
          class="text-accent-700 underline-offset-2 hover:underline"
          @click.prevent="openPackage"
        >
          {{ $t('ui.package.download') }}
        </a>
      </span>
    </p>
    <p
      v-if="error"
      class="m-0 text-xs text-red-700"
      role="alert"
    >
      {{ error }}
    </p>
    <BidEditor
      v-model:open="editing"
      :bid="current"
      :imported="imported"
      :bill="bill"
      :bids="bids"
      :project-currency="projectCurrency"
      @save="save"
    />
    <QuoteComparison
      v-model:open="comparing"
      :bill="bill"
      :bids="bids"
      :project-currency="projectCurrency"
      :title="title"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import AppIcon from './AppIcon.vue';
import BidEditor from './BidEditor.vue';
import QuoteComparison from './QuoteComparison.vue';
import { getEditorHost } from '../services/editorHost.ts';
import { catalog } from '../services/catalogIndex.ts';
import { contractorBill } from '../estimates/contractorBill.ts';
import { compareBids } from '../estimates/bidComparison.ts';
import { importQuoteCsv } from '../estimates/bidImport.ts';
import { bidLimits } from '../estimates/bids.ts';
import { formatMoney } from '../catalog/contracts.ts';
import { localeState, t } from '../i18n/index.ts';
import type { EditorHost } from '../services/editorHost.ts';
import type { Bid } from '../estimates/bids.ts';
import type { BidSummary } from '../estimates/bidComparison.ts';
import type { QuoteImport } from '../estimates/bidImport.ts';
import type { Project } from '../types/project.ts';

let host: EditorHost | undefined,
  mounted = false;
const project = shallowRef({ furniture: [], rooms: {} } as Project),
  roomLabel = shallowRef<(id: string) => string>((name) => name),
  title = ref<string>(''),
  fileInput = ref<HTMLInputElement | null>(null),
  editing = ref(false),
  comparing = ref(false),
  currentId = ref<string | null>(null),
  imported = shallowRef<(QuoteImport & { fileName: string }) | null>(null),
  error = ref<string>('');
const bids = computed(() => project.value.bids || []);
const projectCurrency = computed(() => project.value.estimateSettings?.currency || null);
const bill = computed(() => {
  localeState.locale;
  return contractorBill(project.value, { catalog, t, roomLabel: roomLabel.value }).lines;
});
const comparison = computed(() =>
  compareBids({ bill: bill.value, bids: bids.value, projectCurrency: projectCurrency.value }),
);
const summaries = computed(() => comparison.value.bids);
const current = computed(() => bids.value.find((bid) => bid.id === currentId.value) || null);
const money = (value: number | null | undefined, currency: string) =>
  formatMoney(value, currency, localeState.locale);
const day = (value: string | null | undefined) =>
  value ? new Date(`${value}T12:00:00Z`).toLocaleDateString(localeState.locale) : '';
type BidChip = { id: string; text: string; warn?: boolean };
function chips(bid: BidSummary): BidChip[] {
  const gaps = bid.counts.excluded + bid.counts.question + bid.counts.missing;
  return [
    gaps && { id: 'gaps', text: t('ui.bids.chip.gaps', { count: gaps }), warn: true },
    bid.oneTotal && { id: 'total', text: t('ui.bids.chip.total') },
    !bid.comparable && { id: 'currency', text: t('ui.bids.chip.currency'), warn: true },
    bid.planChanged && { id: 'changed', text: t('ui.bids.chip.changed'), warn: true },
    bid.expired && { id: 'expired', text: t('ui.bids.chip.expired'), warn: true },
    !bid.expired &&
      bid.validUntil && {
        id: 'valid',
        text: t('ui.bids.chip.valid', { date: day(bid.validUntil) }),
      },
  ].filter(Boolean) as BidChip[];
}
function refresh() {
  if (!host) return;
  project.value = host.getProject();
}
onMounted(async () => {
  mounted = true;
  host = await getEditorHost();
  if (!mounted) return;
  const editor = await import('../editor/planEditor.ts');
  roomLabel.value = editor.roomLabel;
  title.value = editor.printSource?.().title || '';
  refresh();
  window.addEventListener('floorplan:project-change', refresh);
});
onUnmounted(() => {
  mounted = false;
  window.removeEventListener('floorplan:project-change', refresh);
});
function create() {
  currentId.value = null;
  imported.value = null;
  editing.value = true;
}
function edit(id: string) {
  currentId.value = id;
  imported.value = null;
  editing.value = true;
}
async function importFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  (event.target as HTMLInputElement).value = '';
  if (!file) return;
  error.value = '';
  if (file.size > 2 * 1024 * 1024) {
    error.value = t('ui.bids.import.large');
    return;
  }
  const result = importQuoteCsv(await file.text(), {
    bill: bill.value,
    currency: bids.value[0]?.currency || projectCurrency.value || 'USD',
  });
  if (!result.ok || (!result.counts.matched && !result.unmatched.length)) {
    error.value = t('ui.bids.import.none');
    return;
  }
  currentId.value = null;
  imported.value = { ...result, fileName: file.name };
  editing.value = true;
}
async function run(label: string, operations: unknown[]) {
  error.value = '';
  try {
    const result = await host!.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host!.getRevision(),
      label,
      operations,
    });
    if (result.persistence === 'failed') error.value = t('ui.quote.error');
    return result;
  } catch (failure) {
    error.value = t('ui.bids.save.error', { message: (failure as Error).message });
    refresh();
    throw failure;
  }
}
async function save(
  bid: Pick<Bid, 'contractor' | 'receivedAt' | 'currency' | 'lines' | 'lumpSums' | 'extras'> &
    Partial<Pick<Bid, 'packageId' | 'packageRevision' | 'packageGeneratedAt'>> & {
      validUntil?: string | null;
      notes?: string | null;
      totalMinor?: number | null;
    },
  done: (ok: boolean, message?: string) => void,
) {
  try {
    if (currentId.value)
      await run('Update contractor quote', [
        { type: 'updateBid', id: currentId.value, patch: bid },
      ]);
    else await run('Add contractor quote', [{ type: 'addBid', bid }]);
    done(true);
  } catch (failure) {
    done(false, (failure as Error).message);
  }
}
function remove(id: string) {
  run('Remove contractor quote', [{ type: 'removeBid', id }]).catch(() => {});
}
function openPackage() {
  window.dispatchEvent(new Event('floorcery:contractor-package'));
}
</script>
