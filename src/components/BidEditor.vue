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
        class="flex max-h-[min(860px,calc(100dvh-32px))] w-[min(880px,100%)] flex-col overflow-hidden rounded-2xl border border-line bg-paper text-ink shadow-float max-sm:h-dvh max-sm:max-h-dvh max-sm:rounded-none"
        data-testid="bid-editor"
        @keydown.esc.stop="close"
        @keydown.tab="trap"
      >
        <header
          class="flex shrink-0 items-center gap-3 border-b border-line px-5 py-3.5 max-sm:px-4"
        >
          <span
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-sheet text-graphite ring-1 ring-line ring-inset"
          >
            <AppIcon
              :name="imported ? 'upload' : 'receipt'"
              :size="16"
            />
          </span>
          <div class="min-w-0 flex-1">
            <h2
              :id="titleId"
              class="m-0 truncate text-[15px] font-semibold tracking-tight"
            >
              {{ heading }}
            </h2>
            <p class="m-0 truncate text-[12px] text-mute">{{ subtitle }}</p>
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
          v-if="step === 'match'"
          class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-y-auto px-5 py-4 max-sm:px-4"
          data-testid="bid-match"
        >
          <p class="m-0 text-[13px] leading-relaxed text-graphite">
            {{
              $t('ui.bids.match.intro', {
                matched: (imported as ImportedQuote).counts.matched,
                rows: (imported as ImportedQuote).unmatched.length,
              })
            }}
          </p>
          <ul class="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0">
            <li
              v-for="row in imported?.unmatched"
              :key="row.index"
              class="grid grid-cols-[minmax(0,1fr)_minmax(0,240px)] items-center gap-3 rounded-lg border border-line bg-paper p-2.5 max-sm:grid-cols-[minmax(0,1fr)]"
              :data-unmatched="row.index"
            >
              <div class="min-w-0">
                <p class="m-0 truncate text-[13px] text-ink">
                  <span
                    v-if="row.ref"
                    class="me-1.5 font-mono text-[11.5px] text-mute"
                  >
                    {{ row.ref }}
                  </span>
                  {{ row.item || row.note }}
                </p>
                <p class="m-0 truncate text-[11.5px] text-mute">
                  {{ $t('ui.bids.match.line', { line: row.line }) }} ·
                  {{
                    row.amountMinor !== null
                      ? money(row.amountMinor, (imported as ImportedQuote).currency)
                      : statusLabel(row.status || 'question')
                  }}
                  <template v-if="row.note && row.item">· {{ row.note }}</template>
                </p>
              </div>
              <SelectMenu
                v-model="mapping[row.index]"
                :label="`${$t('ui.bids.match.use')}: ${row.item || row.ref}`"
                :options="matchOptions(row)"
              />
            </li>
          </ul>
        </div>
        <form
          v-else
          class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto px-5 py-4 max-sm:px-4"
          novalidate
          @submit.prevent="submit"
        >
          <fieldset :class="sectionClass">
            <legend :class="legendClass">{{ $t('ui.bids.contractor') }}</legend>
            <div class="grid grid-cols-3 gap-x-3 gap-y-2.5 max-md:grid-cols-2 max-sm:grid-cols-1">
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.name') }}</span>
                <input
                  ref="nameInput"
                  v-model="draft.name"
                  :class="inputClass"
                  maxlength="120"
                  required
                  autocomplete="off"
                  :aria-invalid="problems.name ? 'true' : undefined"
                  data-testid="bid-name"
                />
              </label>
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.company') }}</span>
                <input
                  v-model="draft.company"
                  :class="inputClass"
                  maxlength="160"
                  autocomplete="off"
                />
              </label>
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.contact') }}</span>
                <input
                  v-model="draft.contact"
                  :class="inputClass"
                  maxlength="200"
                  autocomplete="off"
                />
              </label>
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.received') }}</span>
                <input
                  v-model="draft.receivedAt"
                  type="date"
                  :class="inputClass"
                  required
                />
              </label>
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.valid') }}</span>
                <input
                  v-model="draft.validUntil"
                  type="date"
                  :class="inputClass"
                  data-testid="bid-valid"
                />
              </label>
              <label :class="fieldClass">
                <span>{{ $t('ui.quote.currency') }}</span>
                <SelectMenu
                  v-model="draft.currency"
                  :label="$t('ui.quote.currency')"
                  :options="currencies.map((code) => ({ value: code, label: code }))"
                />
              </label>
            </div>
            <p
              v-if="currencyNote"
              class="m-0 mt-2 flex items-start gap-1.5 text-[12px] text-amber-700"
            >
              <AppIcon
                name="warning"
                :size="13"
                class="mt-px shrink-0"
              />
              {{ currencyNote }}
            </p>
          </fieldset>
          <fieldset :class="sectionClass">
            <legend :class="legendClass">{{ $t('ui.bids.prices') }}</legend>
            <div
              class="mb-3 flex w-fit max-w-full gap-0.5 rounded-lg bg-ink/[0.05] p-0.5"
              role="radiogroup"
              :aria-label="$t('ui.bids.prices')"
            >
              <button
                v-for="choice in modes"
                :key="choice.id"
                type="button"
                role="radio"
                class="h-7 min-w-0 truncate rounded-md px-3 text-[12.5px] text-mute transition-colors hover:text-ink aria-checked:bg-paper aria-checked:text-ink aria-checked:shadow-sm"
                :aria-checked="draft.mode === choice.id"
                :data-mode="choice.id"
                @click="draft.mode = choice.id"
              >
                {{ $t(choice.label) }}
              </button>
            </div>
            <div
              v-if="draft.mode === 'total'"
              class="grid grid-cols-[minmax(0,1fr)_minmax(0,200px)] gap-3 max-sm:grid-cols-1"
            >
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.total.label') }}</span>
                <input
                  v-model="draft.oneLabel"
                  :class="inputClass"
                  maxlength="160"
                />
              </label>
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.total.only') }} ({{ draft.currency }})</span>
                <input
                  v-model="draft.oneAmount"
                  :class="[inputClass, 'text-end font-mono']"
                  inputmode="decimal"
                  autocomplete="off"
                  :aria-invalid="problems.one ? 'true' : undefined"
                  data-testid="bid-one-total"
                />
              </label>
              <p class="col-span-full m-0 text-[12px] leading-relaxed text-mute">
                {{ $t('ui.bids.total.only.help', { count: bill.length }) }}
              </p>
            </div>
            <template v-else>
              <div
                v-for="group in groups"
                :key="group.id"
                class="mb-3 grid grid-cols-[minmax(0,1fr)] gap-1"
              >
                <h3
                  class="m-0 px-0.5 text-[11px] leading-none font-medium tracking-wide text-mute uppercase"
                >
                  {{ group.label }}
                </h3>
                <div
                  v-for="line in group.lines"
                  :key="line.key"
                  class="grid grid-cols-[minmax(0,1fr)_120px_minmax(0,170px)] items-center gap-2 rounded-lg px-1 py-1 hover:bg-sheet max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-sm:border-b max-sm:border-line max-sm:pb-2"
                  :data-line="line.ref"
                >
                  <div class="min-w-0 max-sm:col-span-2">
                    <p class="m-0 truncate text-[13px] text-ink">{{ line.item }}</p>
                    <p class="m-0 truncate text-[11.5px] text-mute">
                      <span class="font-mono">{{ line.ref }}</span>
                      {{
                        [
                          '',
                          line.quantity !== null && `${line.quantity} ${line.unitLabel}`.trim(),
                          line.note,
                        ]
                          .filter((part, index) => index === 0 || part)
                          .join(' · ')
                      }}
                    </p>
                  </div>
                  <input
                    v-model="line.amount"
                    :class="[inputClass, 'text-end font-mono']"
                    inputmode="decimal"
                    autocomplete="off"
                    :placeholder="amountPlaceholder(line)"
                    :disabled="!hasAmount(line.status) && line.status !== 'missing'"
                    :aria-label="`${$t('ui.bids.amount')}: ${line.item}`"
                    :aria-invalid="problems.lines.has(line.key) ? 'true' : undefined"
                    @input="typed(line)"
                  />
                  <SelectMenu
                    v-model="line.status"
                    variant="compact"
                    trigger-class="w-full"
                    placement="bottom-end"
                    :label="`${$t('ui.bids.status')}: ${line.item}`"
                    :options="statusOptions"
                  />
                </div>
              </div>
              <div class="grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-line pt-3">
                <h3 class="m-0 text-[12.5px] font-semibold text-ink">{{ $t('ui.bids.lumps') }}</h3>
                <p class="m-0 text-[12px] leading-relaxed text-mute">
                  {{ $t('ui.bids.lumps.help') }}
                </p>
                <div
                  v-for="(lump, index) in draft.lumpSums"
                  :key="lump.key"
                  class="grid grid-cols-[minmax(0,1fr)_140px_auto] items-center gap-2"
                  data-testid="bid-lump"
                >
                  <input
                    v-model="lump.label"
                    :class="inputClass"
                    maxlength="160"
                    :placeholder="$t('ui.bids.lump.placeholder')"
                    :aria-label="$t('ui.bids.lump.name')"
                  />
                  <input
                    v-model="lump.amount"
                    :class="[inputClass, 'text-end font-mono']"
                    inputmode="decimal"
                    :aria-label="`${$t('ui.bids.amount')}: ${lump.label}`"
                    :aria-invalid="problems.lumps.has(index) ? 'true' : undefined"
                  />
                  <ToolButton
                    icon="trash"
                    variant="icon"
                    @click="removeLump(index)"
                  >
                    {{ $t('ui.bids.remove') }}
                  </ToolButton>
                </div>
                <ToolButton
                  icon="plus"
                  variant="ghost"
                  class="justify-self-start"
                  @click="addRow('lumpSums')"
                >
                  {{ $t('ui.bids.lump.add') }}
                </ToolButton>
              </div>
              <div class="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-line pt-3">
                <h3 class="m-0 text-[12.5px] font-semibold text-ink">{{ $t('ui.bids.extras') }}</h3>
                <p class="m-0 text-[12px] leading-relaxed text-mute">
                  {{ $t('ui.bids.extras.help') }}
                </p>
                <div
                  v-for="(extra, index) in draft.extras"
                  :key="extra.key"
                  class="grid grid-cols-[minmax(0,1fr)_140px_auto] items-center gap-2"
                >
                  <input
                    v-model="extra.label"
                    :class="inputClass"
                    maxlength="160"
                    :placeholder="$t('ui.bids.extra.placeholder')"
                    :aria-label="$t('ui.bids.extra.name')"
                  />
                  <input
                    v-model="extra.amount"
                    :class="[inputClass, 'text-end font-mono']"
                    inputmode="decimal"
                    :aria-label="`${$t('ui.bids.amount')}: ${extra.label}`"
                    :aria-invalid="problems.extras.has(index) ? 'true' : undefined"
                  />
                  <ToolButton
                    icon="trash"
                    variant="icon"
                    @click="draft.extras.splice(index, 1)"
                  >
                    {{ $t('ui.bids.remove') }}
                  </ToolButton>
                </div>
                <ToolButton
                  icon="plus"
                  variant="ghost"
                  class="justify-self-start"
                  @click="addRow('extras')"
                >
                  {{ $t('ui.bids.extra.add') }}
                </ToolButton>
              </div>
            </template>
          </fieldset>
          <fieldset :class="sectionClass">
            <legend :class="legendClass">{{ $t('ui.bids.total.quoted') }}</legend>
            <div
              class="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)] items-end gap-3 max-sm:grid-cols-1"
            >
              <label :class="fieldClass">
                <span>{{ $t('ui.bids.total.as.quoted') }} ({{ draft.currency }})</span>
                <input
                  v-model="draft.total"
                  :class="[inputClass, 'text-end font-mono']"
                  inputmode="decimal"
                  autocomplete="off"
                  :placeholder="sum === null ? '' : decimal(sum)"
                  :aria-invalid="problems.total ? 'true' : undefined"
                  data-testid="bid-total"
                />
              </label>
              <p
                class="m-0 pb-1.5 text-[12px] leading-relaxed"
                :class="difference ? 'text-amber-700' : 'text-mute'"
              >
                {{
                  difference
                    ? $t('ui.bids.total.differs', {
                        sum: money(sum, draft.currency),
                        difference: money(Math.abs(difference), draft.currency),
                      })
                    : $t('ui.bids.total.sum', { sum: money(sum ?? 0, draft.currency) })
                }}
              </p>
            </div>
            <label :class="[fieldClass, 'mt-3']">
              <span>{{ $t('ui.bids.notes') }}</span>
              <textarea
                v-model="draft.notes"
                rows="2"
                maxlength="4000"
                :placeholder="$t('ui.bids.notes.placeholder')"
                class="min-h-16 w-full resize-y rounded-lg border border-line bg-paper px-2.5 py-1.5 text-[13px] text-ink outline-none placeholder:text-faint hover:border-rule focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15 pointer-coarse:text-base"
              ></textarea>
            </label>
          </fieldset>
        </form>
        <footer
          class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 max-sm:px-4 max-sm:pb-[max(12px,env(safe-area-inset-bottom))]"
        >
          <p
            v-if="message"
            class="m-0 me-auto min-w-0 text-[12px] text-red-700"
            role="alert"
          >
            {{ message }}
          </p>
          <ToolButton
            icon="x"
            variant="outline"
            @click="close"
          >
            {{ $t('ui.plans.cancel') }}
          </ToolButton>
          <button
            v-if="step === 'match'"
            type="button"
            :class="[btnClass, 'primary']"
            data-testid="bid-continue"
            @click="continueImport"
          >
            {{ $t('ui.bids.match.continue') }}
            <AppIcon
              name="arrow-right"
              :size="15"
              class="rtl:rotate-180"
            />
          </button>
          <button
            v-else
            type="button"
            :class="[btnClass, 'primary']"
            :disabled="saving"
            data-testid="bid-save"
            @click="submit"
          >
            <AppIcon
              name="check"
              :size="15"
            />
            {{ $t('ui.bids.save') }}
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, nextTick, reactive, ref, useId, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import SelectMenu from './SelectMenu.vue';
import { btnClass, inputClass, layer } from './ui.ts';
import { trapFocus } from './dialogSupport.ts';
import { currencies, formatMoney, minorToDecimal } from '../catalog/contracts.ts';
import { billCategoryOrder } from '../estimates/contractorBill.ts';
import { defaultMapping, draftFromImport, parseMoney } from '../estimates/bidImport.ts';
import { statusText } from '../estimates/bidComparison.ts';
import { localeState, t } from '../i18n/index.ts';
import type { PropType } from 'vue';
import type { Bid, BidExtra, BidLine, BidLumpSum } from '../estimates/bids.ts';
import type { BillLine } from '../estimates/contractorBill.ts';
import type { Decimal, QuoteImport, UnmatchedRow } from '../estimates/bidImport.ts';

type ImportedQuote = QuoteImport & { fileName: string };

type BidDraftLine = {
  key: string;
  ref: string;
  item: string;
  category: string;
  quantity: number | null | undefined;
  unitLabel: string;
  status: string;
  amount: string;
  note: string;
  priced: BidLine | null;
};
type BidDraftAmount = { key: number; label: string; amount: string };
type BidDraftLump = BidDraftAmount & { covers: string[] };
type BidDraft = {
  name: string;
  company: string;
  contact: string;
  receivedAt: string;
  validUntil: string;
  currency: string;
  notes: string;
  mode: 'lines' | 'total';
  oneLabel: string;
  oneAmount: string;
  lines: BidDraftLine[];
  lumpSums: BidDraftLump[];
  extras: BidDraftAmount[];
  total: string;
  carry: Partial<Pick<Bid, 'packageId' | 'packageRevision' | 'packageGeneratedAt'>>;
};
type DraftGroup = { id: string; label: string | undefined; lines: BidDraftLine[] };

const open = defineModel('open', { type: Boolean, default: false });
const props = defineProps({
  bid: { type: Object as PropType<Bid | null>, default: null },
  imported: {
    type: Object as PropType<ImportedQuote | null>,
    default: null,
  },
  bill: { type: Array as PropType<BillLine[]>, default: () => [] },
  bids: { type: Array as PropType<Bid[]>, default: () => [] },
  projectCurrency: { type: String as PropType<string | null>, default: null },
});
const emit = defineEmits(['save']);
const titleId = useId();
const sectionClass = 'm-0 min-w-0 border-0 p-0';
const legendClass = 'mb-2.5 p-0 text-[13px] font-semibold text-ink';
const fieldClass = 'grid min-w-0 gap-1 text-[12px] text-mute';
const modes = [
  { id: 'lines', label: 'ui.bids.mode.lines' },
  { id: 'total', label: 'ui.bids.mode.total' },
] as const;
const dialog = ref<HTMLElement | null>(null),
  nameInput = ref<HTMLInputElement | null>(null),
  step = ref<string>('edit'),
  saving = ref(false),
  message = ref(''),
  attempted = ref(false),
  mapping = reactive<Record<string, string>>({});
const draft = reactive(blank());
let returnFocus: HTMLElement | null = null,
  sequence = 0;
const localeDecimal = computed(
  () =>
    (new Intl.NumberFormat(localeState.locale).formatToParts(1.1).find((p) => p.type === 'decimal')
      ?.value || '.') as Decimal,
);
const heading = computed(() =>
  props.imported
    ? t('ui.bids.import.title')
    : props.bid
      ? t('ui.bids.edit.title')
      : t('ui.bids.new.title'),
);
const subtitle = computed(() => {
  if (props.imported)
    return [
      props.imported.fileName,
      t('ui.bids.import.matched', {
        matched: props.imported.counts.matched,
        lines: props.bill.length,
      }),
      props.imported.packageId && t('ui.package.id', { id: props.imported.packageId }),
    ]
      .filter(Boolean)
      .join(' · ');
  return t('ui.bids.editor.help');
});
const money = (value: number | null | undefined, currency: string) =>
  value === null || value === undefined ? '—' : formatMoney(value, currency, localeState.locale);
const decimal = (value: number | null | undefined) => {
  const text = minorToDecimal(value as number, draft.currency);
  return localeDecimal.value === '.' ? text : text.replace('.', localeDecimal.value);
};
function parse(text: string | null | undefined) {
  const value = String(text ?? '').trim();
  if (!value) return null;
  const guess = /\d,\d{1,2}$/.test(value)
    ? ','
    : /\d\.\d{1,2}$/.test(value)
      ? '.'
      : localeDecimal.value;
  const minor = parseMoney(value, draft.currency, guess);
  return minor === null ? undefined : minor;
}
const hasAmount = (status: string) => status === 'priced' || status === 'allowance';
const statusLabel = (status: string) => statusText({ status }, t);
const statusOptions = computed(() => [
  { value: 'priced', label: t('ui.bids.status.priced') },
  { value: 'allowance', label: t('ui.bids.status.allowance') },
  ...draft.lumpSums.map((lump, index) => ({
    value: `lump:${lump.key}`,
    label: t('ui.bids.status.in', {
      label: lump.label.trim() || t('ui.bids.lump.unnamed', { number: index + 1 }),
    }),
  })),
  { value: 'included-elsewhere', label: t('ui.bids.status.included') },
  { value: 'excluded', label: t('ui.bids.status.excluded') },
  { value: 'question', label: t('ui.bids.status.question') },
  { value: 'missing', label: t('ui.bids.status.missing') },
]);
function matchOptions(row: UnmatchedRow) {
  return [
    { value: 'ignore', label: t('ui.bids.match.ignore') },
    ...(row.amountMinor !== null
      ? [
          { value: 'extra', label: t('ui.bids.match.extra') },
          { value: 'lump', label: t('ui.bids.match.lump') },
          { value: 'total', label: t('ui.bids.match.total') },
        ]
      : []),
    ...props.bill.map((line) => ({ value: line.ref, label: `${line.ref} · ${line.item}` })),
  ];
}
const groups = computed(() => {
  const result: DraftGroup[] = billCategoryOrder
    .map((category) => ({
      id: category,
      label: props.bill.find((line) => line.category === category)?.categoryLabel,
      lines: draft.lines.filter((line) => line.category === category),
    }))
    .filter((group) => group.lines.length);
  const removed = draft.lines.filter((line) => line.category === 'removed');
  if (removed.length)
    result.push({ id: 'removed', label: t('ui.bids.removed.group'), lines: removed });
  return result;
});
const currencyNote = computed(() => {
  const others = props.bids.filter((bid) => bid.id !== props.bid?.id).map((bid) => bid.currency);
  const reference = others.includes(props.projectCurrency as string)
    ? props.projectCurrency
    : others[0];
  return reference && reference !== draft.currency
    ? t('ui.bids.currency.differs', { currency: reference })
    : '';
});
function blank(): BidDraft {
  return {
    name: '',
    company: '',
    contact: '',
    receivedAt: new Date().toISOString().slice(0, 10),
    validUntil: '',
    currency: 'USD',
    notes: '',
    mode: 'lines',
    oneLabel: '',
    oneAmount: '',
    lines: [],
    lumpSums: [],
    extras: [],
    total: '',
    carry: {},
  };
}
function lineRows(source: BidLine[] = []): BidDraftLine[] {
  const byRef = new Map<string, BidLine>(
    source.map((line): [string, BidLine] => [line.ref.toUpperCase(), line]),
  );
  const rows: BidDraftLine[] = props.bill.map((line): BidDraftLine => ({
    key: line.ref.toUpperCase(),
    ref: line.ref,
    item: line.item,
    category: line.category,
    quantity: line.quantity,
    unitLabel: line.unitLabel,
    status: 'missing',
    amount: '',
    note: '',
    priced: null,
  }));
  for (const line of source)
    if (!props.bill.some((item) => item.ref.toUpperCase() === line.ref.toUpperCase()))
      rows.push({
        key: line.ref.toUpperCase(),
        ref: line.ref,
        item: line.item || line.ref,
        category: 'removed',
        quantity: line.quantity ?? null,
        unitLabel: '',
        status: 'missing',
        amount: '',
        note: '',
        priced: null,
      });
  for (const row of rows) {
    const line = byRef.get(row.key);
    if (!line) continue;
    row.status = line.status;
    row.note = line.note || '';
    row.priced = line;
    if (Number.isInteger(line.amountMinor)) row.amount = decimal(line.amountMinor);
  }
  return rows;
}
function load(bid: Partial<Bid> | null): void {
  Object.assign(draft, blank());
  draft.currency = props.bids[0]?.currency || props.projectCurrency || 'USD';
  if (!bid) {
    draft.lines = lineRows();
    return;
  }
  draft.name = bid.contractor?.name || '';
  draft.company = bid.contractor?.company || '';
  draft.contact = bid.contractor?.contact || '';
  draft.receivedAt = bid.receivedAt || draft.receivedAt;
  draft.validUntil = bid.validUntil || '';
  draft.currency = bid.currency || draft.currency;
  draft.notes = bid.notes || '';
  draft.carry = Object.fromEntries(
    ['packageId', 'packageRevision', 'packageGeneratedAt']
      .filter((key) => bid[key as keyof Bid] !== undefined && bid[key as keyof Bid] !== null)
      .map((key) => [key, bid[key as keyof Bid]]),
  ) as BidDraft['carry'];
  const lumps = (bid.lumpSums || []).map((lump) => ({
    key: ++sequence,
    label: lump.label,
    amount: decimal(lump.amountMinor),
    covers: (lump.covers || []).map((ref) => ref.toUpperCase()),
  }));
  draft.lumpSums = lumps;
  draft.extras = (bid.extras || []).map((extra) => ({
    key: ++sequence,
    label: extra.label,
    amount: decimal(extra.amountMinor),
  }));
  draft.lines = lineRows(bid.lines || []);
  for (const line of draft.lines)
    if (line.status === 'included-elsewhere') {
      const lump = lumps.find((item) => item.covers.includes(line.key));
      if (lump) line.status = `lump:${lump.key}`;
    }
  const priced = (bid.lines || []).some((line) => hasAmount(line.status));
  if (lumps.length === 1 && !priced && !draft.extras.length) {
    draft.mode = 'total';
    draft.oneLabel = lumps[0].label;
    draft.oneAmount = lumps[0].amount;
  }
  if (Number.isInteger(bid.totalMinor) && bid.totalMinor !== sumOf(bid))
    draft.total = decimal(bid.totalMinor);
}
const sumOf = (bid: Partial<Bid>): number =>
  [...(bid.lines || []), ...(bid.lumpSums || []), ...(bid.extras || [])].reduce(
    (total, item) =>
      total + (Number.isInteger(item.amountMinor) ? (item.amountMinor as number) : 0),
    0,
  );
const sum = computed(() => {
  if (draft.mode === 'total') return parse(draft.oneAmount) ?? null;
  let total = 0;
  for (const line of draft.lines) if (hasAmount(line.status)) total += parse(line.amount) || 0;
  for (const item of [...draft.lumpSums, ...draft.extras]) total += parse(item.amount) || 0;
  return total;
});
const difference = computed(() => {
  const total = parse(draft.total);
  return Number.isInteger(total) && sum.value !== null ? (total as number) - sum.value : 0;
});
const problems = computed(() => {
  const result: {
    name: boolean;
    one: boolean;
    total: boolean;
    lines: Set<string>;
    lumps: Set<number>;
    extras: Set<number>;
  } = {
    name: false,
    one: false,
    total: false,
    lines: new Set(),
    lumps: new Set(),
    extras: new Set(),
  };
  if (!attempted.value) return result;
  result.name = !draft.name.trim();
  if (draft.mode === 'total') result.one = !Number.isInteger(parse(draft.oneAmount));
  else {
    for (const line of draft.lines)
      if (hasAmount(line.status) && !Number.isInteger(parse(line.amount)))
        result.lines.add(line.key);
    draft.lumpSums.forEach((item, index) => {
      if (!Number.isInteger(parse(item.amount))) result.lumps.add(index);
    });
    draft.extras.forEach((item, index) => {
      if (!Number.isInteger(parse(item.amount)) || !item.label.trim()) result.extras.add(index);
    });
  }
  result.total = parse(draft.total) === undefined;
  return result;
});
function typed(line: BidDraftLine): void {
  if (line.amount.trim() && !hasAmount(line.status)) line.status = 'priced';
}
function amountPlaceholder(line: BidDraftLine): string {
  if (line.status.startsWith('lump:') || line.status === 'included-elsewhere')
    return t('ui.bids.status.included.short');
  if (line.status === 'excluded') return t('ui.bids.status.excluded');
  return '';
}
function addRow(list: 'lumpSums' | 'extras'): void {
  draft[list].push({ key: ++sequence, label: '', amount: '', covers: [] });
}
function removeLump(index: number): void {
  const [lump] = draft.lumpSums.splice(index, 1);
  for (const line of draft.lines)
    if (line.status === `lump:${lump.key}`) line.status = 'included-elsewhere';
}
function build() {
  const lines: BidLine[] = [],
    lumpSums: { label: string; amountMinor: number; covers?: string[] }[] = [],
    extras: BidExtra[] = [];
  if (draft.mode === 'total') {
    for (const line of props.bill)
      lines.push({
        ref: line.ref,
        status: 'included-elsewhere',
        item: line.item.slice(0, 240),
        quantity: line.quantity,
      });
    lumpSums.push({
      label: draft.oneLabel.trim() || t('ui.bids.total.only.default'),
      amountMinor: parse(draft.oneAmount) as number,
      covers: props.bill.map((line) => line.ref),
    });
  } else {
    const lumpIndex = new Map(draft.lumpSums.map((lump, index) => [`lump:${lump.key}`, index]));
    draft.lumpSums.forEach((lump, index) =>
      lumpSums.push({
        label: lump.label.trim() || t('ui.bids.lump.unnamed', { number: index + 1 }),
        amountMinor: parse(lump.amount) as number,
        covers: [],
      }),
    );
    for (const line of draft.lines) {
      if (line.status === 'missing') continue;
      const lump = lumpIndex.get(line.status);
      const value: BidLine = {
        ref: line.ref,
        status: (lump === undefined ? line.status : 'included-elsewhere') as BidLine['status'],
        item: String(line.item).slice(0, 240),
      };
      if (lump !== undefined) lumpSums[lump]!.covers!.push(line.ref);
      if (hasAmount(value.status)) value.amountMinor = parse(line.amount);
      if (line.note) value.note = line.note.slice(0, 500);
      const quantity = line.priced?.quantity ?? line.quantity;
      if (Number.isFinite(quantity)) value.quantity = quantity as number;
      lines.push(value);
    }
    for (const lump of lumpSums) if (!lump.covers!.length) delete lump.covers;
    for (const extra of draft.extras)
      extras.push({ label: extra.label.trim(), amountMinor: parse(extra.amount) as number });
  }
  const contractor: { name: string; company?: string; contact?: string } = {
    name: draft.name.trim(),
  };
  if (draft.company.trim()) contractor.company = draft.company.trim();
  if (draft.contact.trim()) contractor.contact = draft.contact.trim();
  const bid: Pick<Bid, 'contractor' | 'receivedAt' | 'currency' | 'lines' | 'lumpSums' | 'extras'> &
    Partial<Pick<Bid, 'packageId' | 'packageRevision' | 'packageGeneratedAt'>> & {
      validUntil?: string | null;
      notes?: string | null;
      totalMinor?: number | null;
    } = {
    contractor,
    receivedAt: draft.receivedAt,
    currency: draft.currency,
    lines,
    lumpSums,
    extras,
    ...draft.carry,
  };
  if (draft.validUntil) bid.validUntil = draft.validUntil;
  else if (props.bid) bid.validUntil = null;
  if (draft.notes.trim()) bid.notes = draft.notes.trim();
  else if (props.bid) bid.notes = null;
  const total = parse(draft.total);
  if (Number.isInteger(total)) bid.totalMinor = total;
  else if (props.bid) bid.totalMinor = sum.value;
  return bid;
}
const valid = () => {
  const found = problems.value;
  return (
    !found.name &&
    !found.one &&
    !found.total &&
    !found.lines.size &&
    !found.lumps.size &&
    !found.extras.size &&
    /^\d{4}-\d{2}-\d{2}$/.test(draft.receivedAt)
  );
};
async function submit() {
  attempted.value = true;
  message.value = '';
  if (!valid()) {
    message.value = t('ui.bids.invalid');
    await nextTick();
    dialog.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return;
  }
  saving.value = true;
  emit('save', build(), (ok: boolean, error?: string) => {
    saving.value = false;
    if (ok) close();
    else message.value = t('ui.bids.save.error', { message: error || '' });
  });
}
function continueImport() {
  const result = draftFromImport(props.imported!, mapping, {
    bill: props.bill,
    totalLabel: t('ui.bids.total.only.default'),
  });
  load({ ...result, contractor: { name: draft.name } });
  step.value = 'edit';
  nextTick(() => nameInput.value?.focus());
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
  attempted.value = false;
  saving.value = false;
  message.value = '';
  for (const key of Object.keys(mapping)) delete mapping[key];
  if (props.imported) {
    Object.assign(mapping, defaultMapping(props.imported));
    load(null);
    draft.currency = props.imported.currency;
    if (props.imported.unmatched.length) {
      step.value = 'match';
      await nextTick();
      dialog.value?.querySelector<HTMLElement>('[data-unmatched] [role="combobox"]')?.focus();
      return;
    }
    continueImport();
    return;
  }
  load(props.bid);
  step.value = 'edit';
  await nextTick();
  nameInput.value?.focus();
});
</script>
