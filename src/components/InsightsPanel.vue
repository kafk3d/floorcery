<template>
  <aside
    v-show="insightsState.open"
    id="insightsPanel"
    class="fixed top-[56px] right-[calc(var(--inspector-width,300px)+12px)] z-40 flex max-h-[calc(100dvh-112px)] w-[min(380px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-line bg-paper/95 text-ink shadow-float backdrop-blur-md max-[1100px]:right-3"
    :aria-label="$t('ui.insights.title')"
    data-testid="insights-panel"
    @keydown.esc="insightsState.open = false"
  >
    <header class="flex items-start gap-2 border-b border-line px-3.5 py-3">
      <div class="min-w-0 flex-1">
        <h2 class="m-0 text-[14px] font-semibold tracking-tight">
          {{ $t('ui.insights.title') }}
        </h2>
        <p class="m-0 mt-0.5 text-[11.5px] leading-snug text-mute">
          {{ $t('ui.insights.advisory') }}
        </p>
      </div>
      <ToolButton
        icon="x"
        variant="icon"
        @click="insightsState.open = false"
      >
        {{ $t('ui.insights.close') }}
      </ToolButton>
    </header>
    <div
      class="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-2 overflow-x-hidden overflow-y-auto p-3 [overflow-wrap:anywhere]"
    >
      <InsightsAssistant />
      <section
        v-if="proposals.length"
        class="grid grid-cols-[minmax(0,1fr)] gap-2"
      >
        <h3 class="m-0 text-[11.5px] font-medium tracking-wide text-mute uppercase">
          {{ $t('ui.insights.proposals') }}
        </h3>
        <article
          v-for="proposal in proposals"
          :key="proposal.id"
          class="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-studio-100 bg-studio-50/60 p-3"
          data-testid="insight-proposal"
        >
          <div class="flex items-center gap-2">
            <AppIcon
              :name="proposal.author ? 'wand' : 'plug'"
              :size="14"
              class="text-studio-700"
            />
            <b class="min-w-0 flex-1 truncate text-[13px]">{{ proposal.label }}</b>
            <span
              v-if="proposal.author"
              class="max-w-[45%] shrink-0 truncate text-[11px] text-studio-700"
            >
              {{ proposal.author }}
            </span>
          </div>
          <p class="m-0 text-[12.5px] leading-relaxed text-graphite">{{ proposal.rationale }}</p>
          <ul
            class="m-0 grid list-none gap-0.5 p-0 text-[12px]"
            data-testid="proposal-summary"
          >
            <li
              v-for="line in summarizeOperations(proposal.operations)"
              :key="line.key"
              class="flex items-center gap-1.5 text-graphite [&.destructive]:font-medium [&.destructive]:text-red-700"
              :class="{ destructive: line.destructive }"
            >
              <AppIcon
                :name="line.destructive ? 'warning' : 'check'"
                :size="12"
                class="shrink-0"
              />
              {{ $t(`ui.proposal.${line.key}`, { count: line.count }) }}
            </li>
          </ul>
          <div class="flex flex-wrap gap-1.5">
            <ToolButton
              icon="check"
              class="primary"
              :disabled="pending"
              @click="review(proposal, 'approve')"
            >
              {{ $t('ui.insights.approve') }}
            </ToolButton>
            <ToolButton
              icon="x"
              :disabled="pending"
              @click="review(proposal, 'reject')"
            >
              {{ $t('ui.insights.reject') }}
            </ToolButton>
          </div>
        </article>
      </section>
      <article
        v-for="insight in insights"
        :key="insight.id"
        class="grid grid-cols-[minmax(0,1fr)] gap-1.5 rounded-lg border border-line bg-paper p-3"
        :data-insight="insight.rule"
        data-testid="insight"
      >
        <div class="flex items-start gap-2">
          <span
            class="mt-1.5 size-2 shrink-0 rounded-full"
            :class="severityClass[insight.severity]"
            aria-hidden="true"
          ></span>
          <div class="min-w-0 flex-1">
            <b class="block text-[13px] leading-snug">{{ $t(insight.title) }}</b>
            <p class="m-0 mt-0.5 text-[12.5px] leading-relaxed text-graphite">
              {{ $t(insight.detail, insight.params) }}
            </p>
          </div>
        </div>
        <div class="flex flex-wrap gap-1 pl-4">
          <ToolButton
            v-if="insight.fix"
            icon="wand"
            class="primary max-w-full [&_.ribbon-button-text]:min-w-0 [&_.ribbon-button-text]:truncate"
            :disabled="pending"
            @click="applyFix(insight)"
          >
            {{ $t(insight.fix.label, insight.fix.params) }}
          </ToolButton>
          <ToolButton
            v-if="insight.furnitureIds.length || insight.roomId"
            icon="locate"
            @click="focus(insight)"
          >
            {{ $t('ui.insights.show') }}
          </ToolButton>
          <ToolButton
            icon="x"
            :disabled="pending"
            @click="dismiss(insight)"
          >
            {{ $t('ui.insights.dismiss') }}
          </ToolButton>
        </div>
      </article>
      <p
        v-if="!insights.length && !proposals.length"
        class="m-0 rounded-lg bg-sheet p-3 text-[12.5px] text-mute"
      >
        {{ $t('ui.insights.empty') }}
      </p>
      <p
        v-if="error"
        role="alert"
        class="m-0 text-[12px] text-red-600"
      >
        {{ error }}
      </p>
      <ToolButton
        v-if="summary.dismissed"
        icon="refresh"
        class="max-w-full justify-self-start [&_.ribbon-button-text]:min-w-0 [&_.ribbon-button-text]:truncate"
        :disabled="pending"
        @click="setDismissed([])"
      >
        {{ $t('ui.insights.restore', { value1: summary.dismissed }) }}
      </ToolButton>
    </div>
  </aside>
</template>
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import InsightsAssistant from './InsightsAssistant.vue';
import { summarizeOperations } from '../insights/proposalSummary.js';
import { getEditorHost } from '../services/editorHost.js';
import { insightsState } from '../stores/insightsState.js';
import { t } from '../i18n/index.js';

const severityClass = {
  warning: 'bg-[#dd8b23]',
  advice: 'bg-studio-600',
  info: 'bg-faint',
};
let host;
let mounted = false;
let timer;
const data = ref(null),
  pending = ref(false),
  error = ref('');
const insights = computed(() => data.value?.insights || []);
const proposals = computed(() =>
  (data.value?.proposals || []).filter((proposal) => proposal.status === 'pending'),
);
const summary = computed(
  () => data.value?.summary || { warning: 0, advice: 0, info: 0, dismissed: 0 },
);
watch([summary, proposals], () => {
  insightsState.count = summary.value.warning + proposals.value.length;
});
function refresh() {
  if (!host) return;
  try {
    data.value = host.getInsights();
  } catch {
    data.value = null;
  }
}
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(refresh, 200);
}
async function run(task) {
  if (pending.value || !host) return;
  pending.value = true;
  error.value = '';
  try {
    await task();
  } catch {
    error.value = t('ui.insights.error');
  } finally {
    pending.value = false;
    refresh();
  }
}
const batch = (label, operations, expectedRevision = host.getRevision()) =>
  host.applyBatch({
    requestId: crypto.randomUUID(),
    expectedRevision,
    label,
    operations,
  });
function applyFix(insight) {
  return run(() => batch('Apply suggestion', insight.fix.operations, data.value.revision));
}
function setDismissed(ids) {
  return run(() => batch('Update dismissed suggestions', [{ type: 'setDismissedInsights', ids }]));
}
function dismiss(insight) {
  const current = host?.getProject().insights?.dismissed || [];
  return setDismissed([...current, insight.id].slice(-500));
}
function review(proposal, decision) {
  return run(() => host.reviewProposal({ id: proposal.id, decision }));
}
function focus(insight) {
  host?.focus({ furnitureIds: insight.furnitureIds, roomId: insight.roomId, at: insight.at });
}
watch(
  () => insightsState.open,
  (open) => open && refresh(),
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
