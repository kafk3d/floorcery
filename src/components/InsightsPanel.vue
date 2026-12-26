<template>
  <Teleport
    to="#stage"
    defer
  >
    <aside
      v-show="insightsState.open && !insightsState.focusId"
      id="insightsPanel"
      ref="panel"
      tabindex="-1"
      class="absolute top-3 right-3 flex max-h-[calc(100%-76px)] w-[min(400px,calc(100%-24px))] flex-col overflow-hidden rounded-xl border border-line bg-paper text-ink shadow-float outline-none @max-md/stage:inset-x-0 @max-md/stage:top-auto @max-md/stage:bottom-0 @max-md/stage:max-h-[78%] @max-md/stage:w-auto @max-md/stage:rounded-b-none @max-md/stage:border-x-0 @max-md/stage:border-b-0"
      :class="layer.panel"
      data-layer="panel"
      :aria-label="$t('ui.insights.title')"
      data-testid="insights-panel"
      @keydown.esc.stop="close"
    >
      <span
        aria-hidden="true"
        class="mx-auto mt-2 hidden h-1 w-9 shrink-0 rounded-full bg-rule @max-md/stage:block"
      ></span>
      <header
        class="flex shrink-0 items-center gap-2.5 border-b border-line py-2.5 ps-3.5 pe-2 @max-md/stage:pt-1.5"
      >
        <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-sage-50 text-sage-700">
          <AppIcon
            name="lightbulb"
            :size="16"
          />
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="m-0 truncate text-[14px] leading-tight font-semibold tracking-tight">
            {{ $t('ui.insights.title') }}
          </h2>
          <p
            class="m-0 mt-0.5 flex flex-wrap gap-x-2.5 text-[12px] leading-tight text-mute"
            data-testid="insights-summary"
          >
            <template v-if="summaryParts.length">
              <span class="sr-only">{{ summaryText }}</span>
              <span
                v-for="part in summaryParts"
                :key="part.key"
                aria-hidden="true"
                class="whitespace-nowrap"
              >
                {{ part.label }}
                <span class="font-medium text-graphite tabular-nums">{{ part.count }}</span>
              </span>
            </template>
            <span v-else>{{ $t('ui.insights.all.clear') }}</span>
          </p>
        </div>
        <ToolButton
          icon="x"
          variant="icon"
          @click="close"
        >
          {{ $t('ui.insights.close') }}
        </ToolButton>
      </header>
      <div
        ref="scroller"
        class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-x-hidden overflow-y-auto overscroll-contain p-3 [overflow-wrap:anywhere] @max-md/stage:pb-[max(12px,env(safe-area-inset-bottom))]"
        data-testid="insights-body"
      >
        <InsightsAssistant />
        <section
          v-if="proposals.length"
          class="grid grid-cols-[minmax(0,1fr)] gap-2"
        >
          <h3 :class="sectionClass">
            <span class="min-w-0 truncate">{{ $t('ui.insights.section.approval') }}</span>
            <span :class="sectionCountClass">{{ proposals.length }}</span>
          </h3>
          <article
            v-for="proposal in proposals"
            :key="proposal.id"
            class="relative grid grid-cols-[minmax(0,1fr)] gap-2.5 overflow-hidden rounded-lg border border-line bg-paper p-3 ps-3.5 before:absolute before:inset-y-0 before:start-0 before:w-[3px] before:bg-sage-600"
            data-testid="insight-proposal"
          >
            <div class="grid grid-cols-[minmax(0,1fr)] gap-1">
              <div class="flex min-w-0 items-start gap-2">
                <h4 class="m-0 min-w-0 flex-1 text-[13px] leading-snug font-medium">
                  {{ proposal.label }}
                </h4>
                <span
                  class="inline-flex h-5 max-w-[45%] shrink-0 items-center gap-1 rounded-full bg-sage-50 px-2 text-[11px] font-medium text-sage-700"
                  :title="proposal.author || undefined"
                >
                  <AppIcon
                    :name="proposal.author ? 'sparkles' : 'plug'"
                    :size="11"
                  />
                  <span
                    v-if="proposal.author"
                    class="min-w-0 truncate"
                  >
                    {{ proposal.author }}
                  </span>
                </span>
              </div>
              <p
                v-if="proposal.rationale"
                class="m-0 text-[12.5px] leading-relaxed text-graphite"
              >
                {{ proposal.rationale }}
              </p>
            </div>
            <ul
              class="m-0 grid list-none gap-1 rounded-md bg-sheet px-2.5 py-2 text-[12px] leading-snug"
              data-testid="proposal-summary"
            >
              <li
                v-for="line in summarizeOperations(proposal.operations)"
                :key="line.key"
                class="flex items-start gap-2 text-graphite [&.destructive]:font-medium [&.destructive]:text-red-700"
                :class="{ destructive: line.destructive }"
              >
                <AppIcon
                  :name="line.destructive ? 'warning' : 'check'"
                  :size="12"
                  class="mt-0.5 shrink-0"
                  :class="line.destructive ? 'text-red-600' : 'text-sage-600'"
                />
                <span class="min-w-0">
                  {{ $t(`ui.proposal.${line.key}`, { count: line.count }) }}
                </span>
              </li>
            </ul>
            <div class="flex min-w-0 items-center gap-1.5">
              <ToolButton
                icon="check"
                class="primary min-w-0 shrink!"
                :disabled="pending"
                @click="review(proposal, 'approve')"
              >
                {{ $t('ui.insights.approve') }}
              </ToolButton>
              <ToolButton
                icon="x"
                class="min-w-0 shrink!"
                :disabled="pending"
                @click="review(proposal, 'reject')"
              >
                {{ $t('ui.insights.reject') }}
              </ToolButton>
            </div>
          </article>
        </section>
        <section
          v-if="audits.length"
          class="grid grid-cols-[minmax(0,1fr)] gap-2"
          data-testid="standards-audit"
        >
          <h3 :class="sectionClass">
            <span class="min-w-0 truncate">{{ $t('ui.standards.audit') }}</span>
          </h3>
          <ul class="m-0 grid list-none gap-1.5 rounded-lg border border-line bg-paper p-3">
            <li
              v-for="audit in audits"
              :key="audit.id"
              class="flex min-w-0 items-start gap-2 text-[12.5px] leading-snug"
              :data-audit="audit.id"
            >
              <AppIcon
                :name="audit.gaps ? 'warning' : 'check-circle'"
                :size="14"
                class="mt-px shrink-0"
                :class="audit.gaps ? 'text-amber-600' : 'text-sage-600'"
              />
              <span class="min-w-0 flex-1">
                <span class="font-medium">{{ $t(audit.name) }}</span>
                <span
                  v-if="audit.uncheckedRooms"
                  class="block text-[12px] text-mute"
                >
                  {{ $t('ui.standards.unchecked', { count: audit.uncheckedRooms }) }}
                </span>
              </span>
              <span class="shrink-0 text-graphite tabular-nums">
                {{
                  audit.gaps
                    ? $t('ui.standards.gaps', { count: audit.gaps })
                    : $t('ui.standards.none')
                }}
              </span>
            </li>
          </ul>
          <p class="m-0 px-0.5 text-[12px] leading-snug text-mute">
            {{ $t('ui.standards.limits') }}
          </p>
        </section>
        <section
          v-for="group in groups"
          :key="group.severity"
          class="grid grid-cols-[minmax(0,1fr)] gap-2"
          :data-severity="group.severity"
        >
          <h3 :class="sectionClass">
            <span class="min-w-0 truncate">{{ $t(`ui.insights.section.${group.severity}`) }}</span>
            <span :class="sectionCountClass">{{ group.items.length }}</span>
          </h3>
          <article
            v-for="insight in group.items"
            :key="insight.id"
            class="relative flex min-w-0 gap-2.5 rounded-lg border border-line bg-paper p-3 transition-colors hover:border-rule"
            :data-insight="insight.rule"
            :data-insight-id="insight.id"
            data-testid="insight"
          >
            <span
              class="grid size-7 shrink-0 place-items-center rounded-md"
              :class="tones[insight.severity].tile"
            >
              <AppIcon
                :name="tones[insight.severity].icon"
                :size="15"
              />
            </span>
            <div class="min-w-0 flex-1">
              <div class="min-h-7 pe-7">
                <button
                  v-if="focusable(insight)"
                  type="button"
                  data-tooltip-disabled
                  data-allow-wrap
                  class="m-0 block max-w-full cursor-pointer rounded-sm p-0 text-start text-[13px] leading-snug font-medium text-ink decoration-rule underline-offset-2 hover:underline"
                  @click="enterFocus(insight)"
                >
                  {{ $t(insight.title) }}
                </button>
                <h4
                  v-else
                  class="m-0 text-[13px] leading-snug font-medium"
                >
                  {{ $t(insight.title) }}
                </h4>
                <p
                  v-if="roomName(insight)"
                  class="m-0 mt-0.5 flex min-w-0 items-center gap-1 text-[11.5px] leading-tight text-mute"
                >
                  <AppIcon
                    name="pin"
                    :size="11"
                    class="text-faint"
                  />
                  <span class="min-w-0 truncate">{{ roomName(insight) }}</span>
                </p>
              </div>
              <p
                class="m-0 mt-1.5 line-clamp-3 text-[12.5px] leading-relaxed text-graphite"
                :title="$t(insight.detail, localParams(insight.params))"
              >
                {{ $t(insight.detail, localParams(insight.params)) }}
              </p>
              <div
                v-if="insight.fix || focusable(insight)"
                class="mt-2.5 flex min-w-0 items-center gap-1.5"
              >
                <ToolButton
                  v-if="insight.fix"
                  icon="wand"
                  class="primary max-w-full min-w-0 shrink!"
                  :disabled="pending"
                  @click="applyFix(insight)"
                >
                  {{ $t(insight.fix.label, localParams(insight.fix.params)) }}
                </ToolButton>
                <ToolButton
                  v-if="focusable(insight)"
                  icon="locate"
                  :variant="insight.fix ? 'icon' : 'outline'"
                  :class="insight.fix && 'border-line! bg-paper hover:border-rule'"
                  @click="enterFocus(insight)"
                >
                  {{ $t('ui.insights.show') }}
                </ToolButton>
              </div>
            </div>
            <ToolButton
              icon="x"
              variant="icon"
              class="absolute end-2 top-2 size-7! text-faint! hover:text-ink!"
              :disabled="pending"
              @click="dismiss(insight)"
            >
              {{ $t('ui.insights.dismiss') }}
            </ToolButton>
          </article>
        </section>
        <div
          v-if="!insights.length && !proposals.length"
          class="grid justify-items-center gap-1 px-4 py-6 text-center"
          data-testid="insights-empty"
        >
          <span class="mb-2 grid size-10 place-items-center rounded-xl bg-sage-50 text-sage-700">
            <AppIcon
              name="check-circle"
              :size="20"
            />
          </span>
          <p class="m-0 text-[13.5px] font-medium text-ink">{{ $t('ui.insights.empty.title') }}</p>
          <p class="m-0 max-w-[260px] text-[12.5px] leading-relaxed text-mute">
            {{ $t('ui.insights.empty.hint') }}
          </p>
        </div>
        <p
          v-if="error"
          role="alert"
          class="m-0 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] leading-snug text-red-700"
        >
          <AppIcon
            name="alert-circle"
            :size="14"
            class="mt-0.5"
          />
          <span class="min-w-0">{{ error }}</span>
        </p>
        <footer
          class="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-2 border-t border-line pt-3"
        >
          <ToolButton
            v-if="summary.dismissed"
            icon="refresh"
            variant="ghost"
            class="-ms-2 max-w-[calc(100%+8px)]"
            :disabled="pending"
            @click="setDismissed([])"
          >
            {{ $t('ui.insights.restore', { value1: summary.dismissed }) }}
          </ToolButton>
          <p class="m-0 flex items-start gap-1.5 text-[11.5px] leading-snug text-faint">
            <AppIcon
              name="info"
              :size="12"
              class="mt-px"
            />
            <span class="min-w-0">{{ $t('ui.insights.advisory') }}</span>
          </p>
        </footer>
      </div>
    </aside>
  </Teleport>
  <InsightsFocusBar
    ref="bar"
    :visible="insightsState.open && !!insightsState.focusId"
    :title="focused ? $t(focused.title) : ''"
    :meta="focusResolved ? $t('ui.insights.resolved') : focused ? roomName(focused) : ''"
    :position="focusPosition"
    :tone="tones[focused?.severity as Severity] || tones.info"
    :resolved="focusResolved"
    :fix-label="
      !focusResolved && focused?.fix ? $t(focused.fix.label, localParams(focused.fix.params)) : ''
    "
    :can-navigate="targets.length > (focusResolved ? 0 : 1)"
    :pending="pending"
    @prev="step(-1)"
    @next="step(1)"
    @fix="fixFocused"
    @list="leaveFocus"
    @close="close"
  />
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import InsightsAssistant from './InsightsAssistant.vue';
import InsightsFocusBar from './InsightsFocusBar.vue';
import { layer } from './ui.ts';
import { summarizeOperations } from '../insights/proposalSummary.ts';
import { findStandard } from '../installation/standards.ts';
import { getEditorHost } from '../services/editorHost.ts';
import { insightsState } from '../stores/insightsState.ts';
import { claimSurface, releaseSurface, sidebarState } from '../stores/sidebarState.ts';
import { t, translateName } from '../i18n/index.ts';
import type { Insight, InsightSummary, InsightsResult } from '../insights/insightEngine.ts';
import type { Fix, InsightOperation, InsightParams, Severity } from '../insights/context.ts';
import type { BatchOperation, ProposalView } from '../editor/editorApi.ts';
import type { EditorHost } from '../services/editorHost.ts';
import type { TranslateParams, ViewInset } from '../types/editor.ts';

type InsightsData = InsightsResult & {
  revision: number;
  summary: InsightSummary;
  proposals: ProposalView[];
};
const localParams = (params: InsightParams = {}) =>
  Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      typeof value === 'string' ? translateName(value) : value,
    ]),
  ) as TranslateParams;
const tones = {
  warning: { icon: 'warning', tile: 'bg-amber-50 text-amber-600 ring-1 ring-amber-100 ring-inset' },
  advice: {
    icon: 'lightbulb',
    tile: 'bg-sage-50 text-sage-700 ring-1 ring-sage-100 ring-inset',
  },
  info: { icon: 'info', tile: 'bg-sheet text-mute ring-1 ring-line ring-inset' },
};
const severities: Severity[] = ['warning', 'advice', 'info'];
const sectionClass =
  'm-0 flex min-w-0 items-center gap-1.5 px-0.5 text-[11px] leading-none font-medium tracking-wide text-mute uppercase';
const sectionCountClass = 'font-mono text-[10.5px] text-faint tabular-nums';
let host: EditorHost | undefined;
let mounted = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let scrollTop = 0;
const panel = ref<HTMLElement | null>(null),
  scroller = ref<HTMLElement | null>(null),
  bar = ref<InstanceType<typeof InsightsFocusBar> | null>(null),
  data = ref<InsightsData | null>(null),
  pending = ref(false),
  error = ref(''),
  snapshot = ref<Insight | null>(null),
  focusIndex = ref(0);
const insights = computed(() => data.value?.insights || []);
const audits = computed(() =>
  (data.value?.standards || []).map((audit) => ({
    ...audit,
    name: findStandard(audit.id)?.name || audit.id,
  })),
);
const proposals = computed(() =>
  (data.value?.proposals || []).filter((proposal) => proposal.status === 'pending'),
);
const summary = computed(
  () => data.value?.summary || { warning: 0, advice: 0, info: 0, dismissed: 0 },
);
const groups = computed(() =>
  severities
    .map((severity) => ({
      severity,
      items: insights.value.filter((insight) => insight.severity === severity),
    }))
    .filter((group) => group.items.length),
);
const summaryParts = computed(() => [
  ...groups.value.map((group) => ({
    key: group.severity,
    label: t(`ui.insights.section.${group.severity}`),
    count: group.items.length,
  })),
  ...(proposals.value.length
    ? [
        {
          key: 'approval',
          label: t('ui.insights.summary.approval'),
          count: proposals.value.length,
        },
      ]
    : []),
]);
const summaryText = computed(
  () =>
    summaryParts.value.map((part) => `${part.label} ${part.count}`).join(' · ') ||
    t('ui.insights.all.clear'),
);
const roomNames = computed(
  () => new Map((data.value?.rooms || []).map((room): [string, string] => [room.id, room.name])),
);
const focusable = (insight: Insight): boolean => !!(insight.furnitureIds?.length || insight.roomId);
const targets = computed(() => insights.value.filter(focusable));
const live = computed(() => targets.value.find((insight) => insight.id === insightsState.focusId));
const focused = computed(() => live.value || snapshot.value);
const focusResolved = computed(() => !!insightsState.focusId && !live.value);
const focusPosition = computed(() =>
  live.value ? `${targets.value.indexOf(live.value) + 1} / ${targets.value.length}` : '',
);
watch([summary, proposals], () => {
  insightsState.count = summary.value.warning + proposals.value.length;
});
watch(live, (insight) => {
  if (!insight) return;
  snapshot.value = insight;
  focusIndex.value = targets.value.indexOf(insight);
});
function roomName(insight: Insight): string {
  const name = insight.roomId && roomNames.value.get(insight.roomId);
  return name ? translateName(name) : '';
}
function refresh(): void {
  if (!host) return;
  try {
    data.value = host.getInsights() as InsightsData;
  } catch {
    data.value = null;
  }
}
function schedule(): void {
  clearTimeout(timer);
  timer = setTimeout(refresh, 200);
}
async function run(task: () => Promise<unknown>): Promise<boolean> {
  if (pending.value || !host) return false;
  pending.value = true;
  error.value = '';
  try {
    await task();
    return true;
  } catch {
    error.value = t('ui.insights.error');
    return false;
  } finally {
    pending.value = false;
    refresh();
  }
}
const batch = (
  label: string,
  operations: BatchOperation[] | InsightOperation[],
  expectedRevision: number = host!.getRevision(),
) =>
  host!.applyBatch({
    requestId: crypto.randomUUID(),
    expectedRevision,
    label,
    operations,
  });
function applyFix(insight: Insight): Promise<boolean> {
  return run(() =>
    batch('Apply suggestion', (insight.fix as Fix).operations, data.value!.revision),
  );
}
function setDismissed(ids: string[]): Promise<boolean> {
  return run(() => batch('Update dismissed suggestions', [{ type: 'setDismissedInsights', ids }]));
}
function dismiss(insight: Insight): Promise<boolean> {
  const current = host?.getProject().insights?.dismissed || [];
  return setDismissed([...current, insight.id].slice(-500));
}
function review(proposal: ProposalView, decision: 'approve' | 'reject'): Promise<boolean> {
  return run(() => host!.reviewProposal({ id: proposal.id, decision }));
}
function coveredInset(): ViewInset | undefined {
  const stage = document.getElementById('stage');
  const node = bar.value?.root;
  if (!stage || !node) return undefined;
  const area = stage.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  return rect.top + rect.height / 2 < area.top + area.height / 2
    ? { top: Math.max(0, rect.bottom - area.top + 8), right: 0, bottom: 0, left: 0 }
    : { top: 0, right: 0, bottom: Math.max(0, area.bottom - rect.top + 8), left: 0 };
}
async function show(insight: Insight): Promise<void> {
  insightsState.focusId = insight.id;
  snapshot.value = insight;
  focusIndex.value = Math.max(0, targets.value.indexOf(insight));
  await nextTick();
  const inset = coveredInset();
  await host?.focus({
    levelId: insight.levelId,
    furnitureIds: insight.furnitureIds,
    roomId: insight.roomId,
    at: insight.at,
    inset,
  });
  const root = bar.value?.root;
  if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
}
function enterFocus(insight: Insight): Promise<void> {
  scrollTop = scroller.value?.scrollTop || 0;
  return show(insight);
}
function step(direction: number): void {
  const list = targets.value;
  if (!list.length) return;
  const index = live.value
    ? (list.indexOf(live.value) + direction + list.length) % list.length
    : (focusIndex.value + (direction > 0 ? 0 : -1) + list.length) % list.length;
  show(list[index]);
}
async function fixFocused(): Promise<void> {
  const insight = live.value;
  if (!insight?.fix) return;
  const index = focusIndex.value;
  if (!(await applyFix(insight))) {
    if (insightsState.focusId) leaveFocus();
    return;
  }
  if (insightsState.focusId !== insight.id) return;
  if (targets.value.some((item) => item.id === insight.id)) return;
  const list = targets.value;
  if (list.length) show(list[index % list.length]);
  else leaveFocus();
}
async function leaveFocus(): Promise<void> {
  const id = insightsState.focusId;
  insightsState.focusId = null;
  snapshot.value = null;
  if (!insightsState.open) return;
  await nextTick();
  if (scroller.value) scroller.value.scrollTop = scrollTop;
  const card = (id &&
    panel.value?.querySelector(`[data-insight-id="${CSS.escape(id)}"]`)) as HTMLElement | null;
  card?.scrollIntoView({ block: 'nearest' });
  (card?.querySelector<HTMLElement>('button') || panel.value)?.focus({ preventScroll: true });
}
function close(): void {
  const inside =
    panel.value?.contains(document.activeElement) ||
    bar.value?.root?.contains(document.activeElement);
  insightsState.open = false;
  if (inside) document.getElementById('insightsToggle')?.focus();
}
watch(
  () => targets.value.length,
  (count) => {
    if (!count && insightsState.focusId) leaveFocus();
  },
);
watch(
  () => insightsState.open,
  (open) => {
    if (open) {
      refresh();
      claimSurface('insights');
    } else {
      insightsState.focusId = null;
      snapshot.value = null;
      releaseSurface('insights');
    }
  },
);
watch(
  () => sidebarState.surface,
  (surface) => {
    if (surface && surface !== 'insights') close();
  },
);
onMounted(async () => {
  mounted = true;
  host = await getEditorHost();
  if (!mounted) return;
  refresh();
  window.addEventListener('floorplan:project-change', schedule);
  window.addEventListener('floorplan:proposals-change', refresh);
});
onUnmounted(() => {
  mounted = false;
  clearTimeout(timer);
  window.removeEventListener('floorplan:project-change', schedule);
  window.removeEventListener('floorplan:proposals-change', refresh);
});
</script>
