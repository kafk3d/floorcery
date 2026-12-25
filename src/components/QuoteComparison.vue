<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 grid place-items-center bg-ink/40 p-4 backdrop-blur-[2px] max-sm:p-0"
      :class="layer.dialog"
      data-layer="dialog"
      @click.self="close"
    >
      <section
        ref="dialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        class="flex h-[min(900px,calc(100dvh-32px))] w-[min(1240px,100%)] flex-col overflow-hidden rounded-2xl border border-line bg-paper text-ink shadow-float max-sm:h-dvh max-sm:rounded-none"
        data-testid="quote-comparison"
        @keydown.esc.stop="close"
        @keydown.tab="trap"
      >
        <header
          class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-3.5 max-sm:px-4"
        >
          <span
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-sheet text-graphite ring-1 ring-line ring-inset"
          >
            <AppIcon
              name="scale"
              :size="16"
            />
          </span>
          <div class="min-w-0 flex-1">
            <h2
              :id="titleId"
              class="m-0 truncate text-[15px] font-semibold tracking-tight"
            >
              {{ $t('ui.bids.compare.title') }}
            </h2>
            <p class="m-0 truncate text-[12px] text-mute">
              {{
                $t('ui.bids.compare.subtitle', {
                  count: comparison.bids.length,
                  currency: comparison.currency || '—',
                })
              }}
            </p>
          </div>
          <div class="flex items-center gap-1.5 max-sm:order-last max-sm:w-full">
            <ToolButton
              icon="download"
              variant="outline"
              data-testid="comparison-csv"
              class="max-sm:flex-1"
              @click="exportCsv"
            >
              {{ $t('ui.bids.export.csv') }}
            </ToolButton>
            <ToolButton
              icon="printer"
              variant="outline"
              data-testid="comparison-print"
              class="max-sm:flex-1"
              @click="print"
            >
              {{ $t('ui.bids.print') }}
            </ToolButton>
          </div>
          <ToolButton
            icon="x"
            variant="icon"
            @click="close"
          >
            {{ $t('ui.close') }}
          </ToolButton>
        </header>
        <div
          class="grid min-h-0 flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto overscroll-contain px-5 py-4 max-sm:px-4"
          data-testid="comparison-body"
        >
          <p class="m-0 flex items-start gap-2 text-[12.5px] leading-relaxed text-graphite">
            <AppIcon
              name="info"
              :size="14"
              class="mt-0.5 shrink-0 text-mute"
            />
            <span class="min-w-0">{{ $t('ui.bids.compare.neutral') }}</span>
          </p>
          <ul
            v-if="warnings.length"
            class="m-0 grid list-none gap-1 p-0"
            data-testid="comparison-warnings"
          >
            <li
              v-for="warning in warnings"
              :key="warning"
              class="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-snug text-amber-800"
            >
              <AppIcon
                name="warning"
                :size="14"
                class="mt-px shrink-0 text-amber-600"
              />
              <span class="min-w-0">{{ warning }}</span>
            </li>
          </ul>
          <div
            class="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5"
            data-testid="comparison-summary"
          >
            <article
              v-for="bid in comparison.bids"
              :key="bid.id"
              class="grid min-w-0 content-start gap-2 rounded-xl border border-line bg-sheet p-3"
              :data-summary="bid.id"
            >
              <div class="min-w-0">
                <h3 class="m-0 truncate text-[13.5px] font-semibold text-ink">
                  {{ bid.contractor.name }}
                </h3>
                <p class="m-0 truncate text-[11.5px] text-mute">
                  {{
                    [bid.contractor.company, bid.contractor.contact].filter(Boolean).join(' · ') ||
                    day(bid.receivedAt)
                  }}
                </p>
              </div>
              <dl class="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[12px]">
                <dt class="text-mute">{{ $t('ui.bids.total.quoted') }}</dt>
                <dd
                  class="m-0 text-end font-mono text-ink tabular-nums"
                  data-testid="summary-quoted"
                >
                  {{ money(bid.totals.quotedMinor, bid.currency) }}
                </dd>
                <template v-if="bid.totals.removedMinor">
                  <dt class="text-mute">{{ $t('ui.bids.total.removed') }}</dt>
                  <dd class="m-0 text-end font-mono text-graphite tabular-nums">
                    − {{ money(bid.totals.removedMinor, bid.currency) }}
                  </dd>
                </template>
                <template v-if="comparison.fillGaps && bid.totals.estimatedMinor">
                  <dt class="text-mute">{{ $t('ui.bids.total.estimated') }}</dt>
                  <dd class="m-0 text-end font-mono text-amber-700 tabular-nums">
                    + ≈ {{ money(bid.totals.estimatedMinor, bid.currency) }}
                  </dd>
                </template>
                <dt class="border-t border-line pt-1 font-medium text-ink">
                  {{ $t('ui.bids.total.comparable') }}
                </dt>
                <dd
                  class="m-0 border-t border-line pt-1 text-end font-mono text-[13.5px] font-medium text-ink tabular-nums"
                  data-testid="summary-comparable"
                >
                  <template v-if="bid.comparable">
                    {{ bid.totals.estimatedMinor && comparison.fillGaps ? '≈ ' : ''
                    }}{{ money(bid.totals.comparableMinor, bid.currency) }}
                  </template>
                  <template v-else>—</template>
                </dd>
              </dl>
              <p
                v-if="caption(bid)"
                class="m-0 text-[11.5px] leading-snug"
                :class="bid.totals.unknownGaps || !bid.comparable ? 'text-amber-700' : 'text-mute'"
              >
                {{ caption(bid) }}
              </p>
              <div class="flex flex-wrap gap-1">
                <span
                  v-for="chip in chips(bid)"
                  :key="chip.id"
                  class="inline-flex h-5 max-w-full items-center truncate rounded-md px-1.5 text-[11px]"
                  :class="chip.warn ? 'bg-amber-50 text-amber-700' : 'bg-ink/[0.05] text-graphite'"
                >
                  {{ chip.text }}
                </span>
              </div>
            </article>
          </div>
          <label
            class="flex w-fit max-w-full cursor-pointer items-center gap-2.5 text-[12.5px] text-graphite"
          >
            <CheckControl
              v-model="fillGaps"
              data-testid="comparison-fill"
            />
            <span class="min-w-0">{{ $t('ui.bids.estimate.toggle') }}</span>
          </label>
          <div
            class="max-h-[min(680px,72dvh)] max-w-full overflow-auto overscroll-contain rounded-xl border border-line"
            data-testid="comparison-table-wrap"
            data-scroll-x
          >
            <table
              class="w-full min-w-max border-collapse text-[12.5px]"
              data-testid="comparison-table"
            >
              <thead>
                <tr class="bg-sheet">
                  <th
                    scope="col"
                    class="sticky start-0 top-0 z-[3] max-w-[260px] min-w-[180px] border-b border-line bg-sheet px-3 py-2 text-start text-[11px] font-medium tracking-wide text-mute uppercase max-sm:max-w-[160px] max-sm:min-w-[140px]"
                  >
                    {{ $t('ui.package.item') }}
                  </th>
                  <th
                    v-for="bid in comparison.bids"
                    :key="bid.id"
                    scope="col"
                    class="sticky top-0 z-[2] min-w-[132px] border-b border-line bg-sheet px-3 py-2 text-end text-[12px] font-semibold text-ink"
                  >
                    <span class="ms-auto block max-w-[180px] truncate">
                      {{ bid.contractor.name }}
                    </span>
                    <span
                      v-if="!bid.comparable"
                      class="block text-[10.5px] font-normal text-amber-700"
                    >
                      {{ bid.currency }}
                    </span>
                  </th>
                  <th
                    scope="col"
                    class="sticky top-0 z-[2] min-w-[100px] border-b border-line bg-sheet px-3 py-2 text-end text-[11px] font-medium tracking-wide text-mute uppercase"
                  >
                    {{ $t('ui.bids.median') }}
                  </th>
                </tr>
              </thead>
              <tbody
                v-for="group in comparison.groups"
                :key="group.category"
              >
                <tr>
                  <th
                    scope="rowgroup"
                    :colspan="comparison.bids.length + 2"
                    class="border-b border-line bg-paper px-3 pt-3 pb-1.5 text-start text-[11px] font-medium tracking-wide text-mute uppercase"
                  >
                    <span
                      class="sticky start-3 inline-flex max-w-[calc(100vw-64px)] items-center gap-2"
                    >
                      <span class="truncate">{{ groupLabel(group, t) }}</span>
                      <template v-if="group.category === 'unquoted'">
                        <span class="font-mono text-faint">{{ group.rows.length }}</span>
                        <button
                          type="button"
                          class="rounded-md px-1.5 py-0.5 text-[11px] font-medium tracking-normal text-accent-700 normal-case hover:bg-accent-50"
                          :aria-expanded="showUnquoted"
                          data-testid="toggle-unquoted"
                          @click="showUnquoted = !showUnquoted"
                        >
                          {{ showUnquoted ? $t('ui.bids.hide') : $t('ui.insights.show') }}
                        </button>
                      </template>
                    </span>
                    <span
                      v-if="group.category === 'unquoted'"
                      class="sticky start-3 mt-0.5 block max-w-[min(560px,calc(100vw-64px))] text-[11.5px] font-normal tracking-normal text-mute normal-case"
                    >
                      {{ $t('ui.bids.unquoted.help') }}
                    </span>
                  </th>
                </tr>
                <tr
                  v-for="row in group.category === 'unquoted' && !showUnquoted ? [] : group.rows"
                  :key="row.ref"
                  class="group/row"
                  :data-row="row.ref"
                >
                  <th
                    scope="row"
                    class="sticky start-0 z-[1] max-w-[260px] border-b border-line bg-paper px-3 py-2 text-start align-top font-normal group-hover/row:bg-sheet max-sm:max-w-[160px]"
                  >
                    <span class="line-clamp-2 text-[12.5px] text-ink">{{ row.item }}</span>
                    <span class="block truncate text-[11px] text-mute">
                      <span class="font-mono">{{ row.ref }}</span>
                      {{
                        row.quantity === null || row.quantity === undefined
                          ? ''
                          : ` · ${row.quantity} ${row.unitLabel}`
                      }}
                    </span>
                  </th>
                  <td
                    v-for="(cell, index) in row.cells"
                    :key="cell.bidId"
                    class="border-b border-line px-3 py-2 text-end align-top group-hover/row:bg-sheet"
                    :class="gap(cell) && 'bg-amber-50/70'"
                    :data-cell="cell.status"
                    :data-bid="cell.bidId"
                  >
                    <span
                      v-if="cell.amountMinor !== null"
                      class="inline-flex items-center gap-1 rounded px-1 font-mono tabular-nums"
                      :class="cell.lowest ? 'bg-sage-50 text-sage-700' : 'text-ink'"
                      :data-lowest="cell.lowest || undefined"
                    >
                      <AppIcon
                        v-if="cell.outlier"
                        :name="cell.outlier === 'high' ? 'arrow-up' : 'arrow-down'"
                        :size="12"
                        class="text-amber-600"
                      />
                      {{ money(cell.amountMinor, comparison.bids[index].currency) }}
                    </span>
                    <span
                      v-if="cell.status !== 'priced'"
                      class="mt-0.5 block text-[11px] leading-tight"
                      :class="gap(cell) ? 'font-medium text-amber-800' : 'text-mute'"
                    >
                      {{ statusText(cell, t) }}
                    </span>
                    <span
                      v-if="cell.outlier"
                      class="block text-[11px] leading-tight text-amber-700"
                      :data-outlier="cell.outlier"
                    >
                      {{ $t(`ui.bids.outlier.${cell.outlier}`) }}
                    </span>
                    <span
                      v-if="cell.lowest"
                      class="block text-[11px] leading-tight text-sage-700"
                    >
                      {{ $t('ui.bids.lowest') }}
                    </span>
                    <span
                      v-if="cell.quantityChange"
                      class="block text-[11px] leading-tight text-amber-700"
                    >
                      {{
                        $t('ui.bids.quantity.was', {
                          was: cell.quantityChange.was,
                          now: cell.quantityChange.now,
                        })
                      }}
                    </span>
                    <span
                      v-if="comparison.fillGaps && cell.estimateMinor !== null"
                      class="block font-mono text-[11px] leading-tight text-mute tabular-nums"
                    >
                      {{
                        $t('ui.bids.estimate.cell', {
                          amount: money(cell.estimateMinor, comparison.currency),
                        })
                      }}
                    </span>
                    <span
                      v-if="cell.note"
                      class="ms-auto mt-0.5 block max-w-[180px] truncate text-[11px] text-mute"
                      :title="cell.note"
                    >
                      {{ cell.note }}
                    </span>
                  </td>
                  <td
                    class="border-b border-line px-3 py-2 text-end align-top font-mono text-mute tabular-nums group-hover/row:bg-sheet"
                  >
                    {{
                      row.medianMinor === null ? '—' : money(row.medianMinor, comparison.currency)
                    }}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr
                  v-for="total in totals"
                  :key="total.key"
                  :class="total.strong ? 'bg-sheet' : ''"
                >
                  <th
                    scope="row"
                    class="sticky start-0 z-[1] border-b border-line px-3 py-2 text-start text-[12px]"
                    :class="
                      total.strong
                        ? 'bg-sheet font-semibold text-ink'
                        : 'bg-paper font-normal text-graphite'
                    "
                  >
                    {{ $t(total.label) }}
                  </th>
                  <td
                    v-for="bid in comparison.bids"
                    :key="bid.id"
                    class="border-b border-line px-3 py-2 text-end font-mono tabular-nums"
                    :class="total.strong ? 'font-semibold text-ink' : 'text-graphite'"
                    :data-total="total.key"
                  >
                    {{ totalText(bid, total.key) }}
                  </td>
                  <td class="border-b border-line"></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p class="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mute">
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2.5 rounded-sm bg-sage-100"></span>
              {{ $t('ui.bids.legend.lowest') }}
            </span>
            <span class="inline-flex items-center gap-1.5">
              <AppIcon
                name="arrow-up"
                :size="12"
                class="text-amber-600"
              />
              {{ $t('ui.bids.legend.outlier') }}
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2.5 rounded-sm bg-amber-100"></span>
              {{ $t('ui.bids.legend.gap') }}
            </span>
          </p>
          <p class="m-0 text-[12px] leading-relaxed text-mute">
            {{ comparison.fillGaps ? $t('ui.bids.estimate.help') : $t('ui.bids.estimate.off') }}
          </p>
          <section
            class="grid grid-cols-[minmax(0,1fr)] gap-2.5"
            data-testid="comparison-questions"
          >
            <h3 class="m-0 text-[14px] font-semibold text-ink">{{ $t('ui.bids.questions') }}</h3>
            <p class="m-0 text-[12.5px] leading-relaxed text-mute">
              {{ $t('ui.bids.questions.help') }}
            </p>
            <div
              class="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-2.5 max-sm:grid-cols-[minmax(0,1fr)]"
            >
              <article
                v-for="bid in comparison.bids"
                :key="bid.id"
                class="grid min-w-0 content-start gap-2 rounded-xl border border-line bg-paper p-3"
                :data-questions="bid.id"
              >
                <div class="flex min-w-0 items-center gap-2">
                  <h4 class="m-0 min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
                    {{ bid.contractor.name }}
                  </h4>
                  <ToolButton
                    v-if="questionsFor(bid).length"
                    :icon="copied === bid.id ? 'check' : 'copy'"
                    variant="ghost"
                    :class="copied === bid.id && 'text-sage-700!'"
                    :data-copy="bid.id"
                    @click="copy(bid)"
                  >
                    {{ copied === bid.id ? $t('ui.bids.copied') : $t('ui.bids.copy') }}
                  </ToolButton>
                </div>
                <ol
                  v-if="questionsFor(bid).length"
                  class="m-0 grid list-decimal gap-1.5 ps-5 text-[12.5px] leading-relaxed text-graphite marker:text-faint"
                >
                  <li
                    v-for="(question, index) in questionsFor(bid)"
                    :key="index"
                    :data-question="question.kind"
                  >
                    {{
                      questionText(question, {
                        t,
                        locale: localeState.locale,
                        currency: bid.currency,
                      })
                    }}
                  </li>
                </ol>
                <p
                  v-else
                  class="m-0 text-[12.5px] text-mute"
                >
                  {{ $t('ui.bids.questions.none') }}
                </p>
              </article>
            </div>
          </section>
        </div>
      </section>
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import CheckControl from './CheckControl.vue';
import { layer } from './ui.ts';
import { downloadFile, printHtml, trapFocus } from './dialogSupport.ts';
import {
  compareBids,
  comparisonCsv,
  comparisonHtml,
  groupLabel,
  questionLetter,
  questionText,
  statusText,
} from '../estimates/bidComparison.ts';
import { formatMoney } from '../catalog/contracts.ts';
import { authorizeExport } from '../services/exportAccess.ts';
import { localeState, t } from '../i18n/index.ts';
import type { PropType } from 'vue';
import type { Bid } from '../estimates/bids.ts';
import type { BillLine } from '../estimates/contractorBill.ts';
import type {
  BidQuestion,
  BidSummary,
  CompareCell,
  CompareTotals,
} from '../estimates/bidComparison.ts';

type TotalRow = {
  key: keyof CompareTotals;
  label: string;
  strong?: boolean;
  optional?: boolean;
};
type BidChip = { id: string; text: string; warn?: boolean };

const open = defineModel('open', { type: Boolean, default: false });
const props = defineProps({
  bill: { type: Array as PropType<BillLine[]>, default: () => [] },
  bids: { type: Array as PropType<Bid[]>, default: () => [] },
  projectCurrency: { type: String as PropType<string | null>, default: null },
  title: { type: String, default: '' },
});
const titleId = useId();
const dialog = ref<HTMLElement | null>(null),
  fillGaps = ref(true),
  copied = ref<string | null>(null),
  showUnquoted = ref(false);
let returnFocus: HTMLElement | null = null,
  copyTimer: ReturnType<typeof setTimeout> | null = null;
const comparison = computed(() =>
  compareBids({
    bill: props.bill,
    bids: props.bids,
    projectCurrency: props.projectCurrency,
    fillGaps: fillGaps.value,
  }),
);
const totals = computed(() =>
  (
    [
      { key: 'linesMinor', label: 'ui.bids.total.lines' },
      { key: 'lumpSumsMinor', label: 'ui.bids.total.lumps' },
      { key: 'extrasMinor', label: 'ui.bids.total.extras' },
      { key: 'quotedMinor', label: 'ui.bids.total.quoted', strong: true },
      { key: 'removedMinor', label: 'ui.bids.total.removed', optional: true },
      { key: 'estimatedMinor', label: 'ui.bids.total.estimated', optional: true },
      { key: 'comparableMinor', label: 'ui.bids.total.comparable', strong: true },
    ] as TotalRow[]
  ).filter(
    (total) => !total.optional || comparison.value.bids.some((bid) => bid.totals[total.key]),
  ),
);
const money = (value: number | null | undefined, currency: string | null) =>
  value === null || value === undefined
    ? '—'
    : formatMoney(value, currency as string, localeState.locale);
const day = (value: string | null) =>
  value ? new Date(`${value}T12:00:00Z`).toLocaleDateString(localeState.locale) : '';
const gap = (cell: CompareCell) => cell.gap;
const questionsFor = (bid: BidSummary): BidQuestion[] => comparison.value.questions[bid.id] || [];
function totalText(bid: BidSummary, key: keyof CompareTotals): string {
  if (key === 'comparableMinor' && !bid.comparable) return '—';
  const value = bid.totals[key];
  if (key === 'removedMinor' && value) return `− ${money(value, bid.currency)}`;
  if (key === 'estimatedMinor' && value) return `+ ≈ ${money(value, bid.currency)}`;
  if (key === 'comparableMinor' && bid.totals.estimatedMinor)
    return `≈ ${money(value, bid.currency)}`;
  return money(value, bid.currency);
}
function caption(bid: BidSummary): string {
  if (!bid.comparable) return t('ui.bids.caption.currency', { currency: bid.currency });
  const gaps = bid.gaps.length;
  if (!gaps) return t('ui.bids.caption.complete');
  if (!comparison.value.fillGaps) return t('ui.bids.caption.gaps', { count: gaps });
  if (bid.totals.unknownGaps)
    return t('ui.bids.caption.unknown', { count: gaps, unknown: bid.totals.unknownGaps });
  return t('ui.bids.caption.estimated', { count: gaps });
}
function chips(bid: BidSummary): BidChip[] {
  const counts = bid.counts;
  return [
    counts.excluded && {
      id: 'excluded',
      text: t('ui.bids.chip.excluded', { count: counts.excluded }),
      warn: true,
    },
    counts.question && {
      id: 'question',
      text: t('ui.bids.chip.question', { count: counts.question }),
      warn: true,
    },
    counts.missing && {
      id: 'missing',
      text: t('ui.bids.chip.missing', { count: counts.missing }),
      warn: true,
    },
    counts.allowance && {
      id: 'allowance',
      text: t('ui.bids.chip.allowance', { count: counts.allowance }),
    },
    bid.oneTotal && { id: 'total', text: t('ui.bids.chip.total') },
    bid.planChanged && { id: 'changed', text: t('ui.bids.chip.changed'), warn: true },
    bid.expired && { id: 'expired', text: t('ui.bids.chip.expired'), warn: true },
    !bid.expired &&
      bid.validUntil && {
        id: 'valid',
        text: t('ui.bids.chip.valid', { date: day(bid.validUntil) }),
      },
    !bid.validUntil && { id: 'validity', text: t('ui.bids.chip.novalidity') },
  ].filter(Boolean) as BidChip[];
}
const warnings = computed(() => {
  const list: string[] = [];
  const other = comparison.value.bids.filter((bid) => !bid.comparable);
  if (other.length)
    list.push(
      t('ui.bids.warning.currency', {
        names: other.map((bid) => `${bid.contractor.name} (${bid.currency})`).join(', '),
        currency: comparison.value.currency,
      }),
    );
  const expired = comparison.value.bids.filter((bid) => bid.expired);
  if (expired.length)
    list.push(
      t('ui.bids.warning.expired', {
        names: expired.map((bid) => bid.contractor.name).join(', '),
      }),
    );
  const changed = comparison.value.bids.filter((bid) => bid.planChanged);
  if (changed.length)
    list.push(
      t('ui.bids.warning.changed', {
        names: changed.map((bid) => bid.contractor.name).join(', '),
      }),
    );
  if (comparison.value.bids.length < 2) list.push(t('ui.bids.warning.single'));
  return list;
});
async function exportCsv() {
  const name = 'quote-comparison.csv';
  if (!(await authorizeExport(name))) return;
  downloadFile(name, comparisonCsv(comparison.value, { t }), 'text/csv;charset=utf-8');
}
function print() {
  printHtml(
    comparisonHtml(comparison.value, { t, locale: localeState.locale, title: props.title }),
  );
}
async function copy(bid: BidSummary) {
  const text = questionLetter(bid, questionsFor(bid), { t, locale: localeState.locale });
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.className = 'fixed start-0 top-0 opacity-0';
    dialog.value?.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  copied.value = bid.id;
  clearTimeout(copyTimer as ReturnType<typeof setTimeout>);
  copyTimer = setTimeout(() => (copied.value = null), 2000);
}
function trap(event: KeyboardEvent) {
  trapFocus(event, dialog.value);
}
function close() {
  open.value = false;
}
watch(open, async (value) => {
  if (!value) {
    returnFocus?.focus?.();
    return;
  }
  returnFocus = document.activeElement as HTMLElement | null;
  await nextTick();
  dialog.value?.querySelector<HTMLElement>('header button')?.focus();
});
</script>
