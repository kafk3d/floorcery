<template>
  <button
    id="planSwitcher"
    ref="trigger"
    type="button"
    :class="[
      'inline-flex h-8 max-w-[220px] min-w-14 items-center gap-1.5 rounded-lg ps-2 pe-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-ink/[0.05] aria-expanded:bg-ink/[0.05] max-[380px]:max-w-[84px] max-[380px]:min-w-0 max-sm:max-w-[112px] sm:min-w-24 pointer-coarse:h-10',
    ]"
    :aria-expanded="open"
    :aria-controls="panelId"
    aria-haspopup="dialog"
    :aria-label="`${$t('ui.plans.title')}: ${current?.name || ''}`"
    data-tooltip-disabled
    data-vue-ui
    @click="toggle"
    @keydown.esc="close(true)"
  >
    <span class="min-w-0 truncate">{{ current?.name || $t('ui.plans.title') }}</span>
    <AppIcon
      name="chevron-down"
      :size="14"
      class="shrink-0 text-faint transition-transform max-[380px]:hidden"
      :class="open && 'rotate-180'"
    />
  </button>
  <Teleport to="body">
    <section
      v-if="open"
      :id="panelId"
      ref="panel"
      data-layer="popover"
      data-vue-ui
      :style="floatingStyles"
      :class="[floatingClass, layer.popover, 'flex w-[min(360px,calc(100vw-16px))] flex-col']"
      :aria-label="$t('ui.plans.title')"
      @keydown.esc.stop="close(true)"
    >
      <header class="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <h2 class="m-0 min-w-0 flex-1 text-[13px] font-semibold tracking-tight">
          {{ $t('ui.plans.title') }}
          <span class="ms-1 font-mono text-[11px] font-normal text-faint tabular-nums">
            {{ planState.plans.length }}
          </span>
        </h2>
        <button
          type="button"
          :class="btnClass"
          class="primary h-7!"
          :disabled="!planState.ready"
          data-testid="new-plan"
          @click="startNew"
        >
          <AppIcon
            name="plus"
            :size="14"
          />
          {{ $t('ui.plans.new') }}
        </button>
      </header>
      <p
        v-if="planState.error"
        class="m-0 px-3 py-3 text-[12px] leading-snug text-graphite"
        role="status"
      >
        {{ $t('ui.plans.unavailable') }}
      </p>
      <ul
        v-else
        class="m-0 grid max-h-[min(420px,calc(100dvh-180px))] list-none gap-px overflow-y-auto overscroll-contain p-1"
        :aria-label="$t('ui.plans.title')"
      >
        <li
          v-for="plan in planState.plans"
          :key="plan.id"
          class="group/plan relative flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-ink/[0.04]"
          :class="plan.id === planState.currentId && 'bg-accent-50/70 hover:bg-accent-50'"
          :data-plan="plan.id"
        >
          <template v-if="confirming === plan.id">
            <p class="m-0 min-w-0 flex-1 text-[12px] leading-snug text-graphite">
              {{ $t('ui.plans.delete.confirm', { name: plan.name }) }}
            </p>
            <button
              type="button"
              :class="btnClass"
              class="danger h-7! shrink-0"
              @click="remove(plan)"
            >
              {{ $t('ui.plans.delete') }}
            </button>
            <ToolButton
              icon="x"
              variant="icon"
              class="size-7!"
              @click="confirming = null"
            >
              {{ $t('ui.plans.cancel') }}
            </ToolButton>
          </template>
          <template v-else-if="renaming === plan.id">
            <input
              ref="renameInput"
              v-model="draft"
              :class="inputClass"
              class="h-7! flex-1"
              maxlength="80"
              :aria-label="$t('ui.plans.rename')"
              @keydown.enter="!$event.isComposing && ($event.preventDefault(), commitRename(plan))"
              @keydown.esc.stop="renaming = null"
              @blur="commitRename(plan)"
            />
          </template>
          <template v-else>
            <button
              type="button"
              class="flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md text-start"
              :aria-current="plan.id === planState.currentId ? 'true' : undefined"
              :data-plan-open="plan.id"
              @click="choose(plan)"
            >
              <span class="flex w-full min-w-0 items-center gap-1.5">
                <span class="min-w-0 truncate text-[13px] font-medium text-ink">
                  {{ plan.name }}
                </span>
                <AppIcon
                  v-if="plan.id === planState.currentId"
                  name="check"
                  :size="13"
                  class="shrink-0 text-accent-600"
                />
              </span>
              <span class="font-mono text-[10.5px] text-faint tabular-nums">
                {{ plan.area ? areaShort(plan.area, 1) : '—' }} · {{ relative(plan.updatedAt) }}
              </span>
            </button>
            <span
              class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within/plan:opacity-100 group-hover/plan:opacity-100 pointer-coarse:opacity-100"
            >
              <ToolButton
                icon="pencil"
                variant="icon"
                class="size-7!"
                @click="startRename(plan)"
              >
                {{ $t('ui.plans.rename') }}
              </ToolButton>
              <ToolButton
                icon="copy"
                variant="icon"
                class="size-7!"
                @click="duplicate(plan)"
              >
                {{ $t('ui.plans.duplicate') }}
              </ToolButton>
              <ToolButton
                icon="trash"
                variant="icon"
                class="danger size-7!"
                @click="confirming = plan.id"
              >
                {{ $t('ui.plans.delete') }}
              </ToolButton>
            </span>
          </template>
        </li>
      </ul>
      <footer class="flex items-center gap-1 border-t border-line p-1">
        <ToolButton
          icon="folder-open"
          variant="row"
          :disabled="!planState.ready"
          @click="importFile"
        >
          {{ $t('ui.plans.import') }}
        </ToolButton>
      </footer>
      <input
        ref="fileInput"
        type="file"
        accept=".json,application/json,.zip,application/zip"
        hidden
        @change="imported"
      />
    </section>
  </Teleport>
  <NewPlanDialog v-model:open="creating" />
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import NewPlanDialog from './NewPlanDialog.vue';
import { btnClass, floatingClass, inputClass, layer } from './ui.ts';
import {
  createPlan,
  currentPlan,
  deletePlan,
  duplicatePlan,
  openPlan,
  planState,
  renamePlan,
  startPlans,
} from '../services/planSession.ts';
import { getEditorHost } from '../services/editorHost.ts';
import { sanitizeProjectStrings, validateProject } from '../services/projectValidation.ts';
import { areaShort } from '../editor/planMetrics.ts';
import { localeState, t } from '../i18n/index.ts';

const trigger = ref(null),
  panel = ref(null),
  fileInput = ref(null),
  renameInput = ref(null),
  open = ref(false),
  creating = ref(false),
  renaming = ref(null),
  confirming = ref(null),
  draft = ref('');
const panelId = useId();
const current = computed(() => currentPlan());
const { floatingStyles } = useFloating(trigger, panel, {
  placement: 'bottom-start',
  strategy: 'fixed',
  middleware: [
    offset(6),
    flip({ padding: 8 }),
    shift({ padding: 8 }),
    size({
      padding: 8,
      apply({ availableHeight, elements }) {
        elements.floating.style.maxHeight = `${Math.max(200, availableHeight)}px`;
      },
    }),
  ],
  whileElementsMounted: autoUpdate,
});
function relative(stamp) {
  const seconds = (Date.parse(stamp) - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat(localeState.locale, { numeric: 'auto' });
  for (const [unit, size] of [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ])
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  return format.format(0, 'minute');
}
async function toggle() {
  open.value = !open.value;
  if (!open.value) return;
  await nextTick();
  const target =
    panel.value?.querySelector(`[data-plan-open="${planState.currentId}"]`) ||
    panel.value?.querySelector('button:not([disabled])');
  target?.focus();
}
function report(error) {
  console.error(error);
  window.dispatchEvent(
    new CustomEvent('floorplan:toast', { detail: error?.message || t('ui.plans.unavailable') }),
  );
}
async function attempt(task) {
  try {
    return await task();
  } catch (error) {
    if (!planState.busy) report(error);
    return null;
  }
}
function close(focus = false) {
  open.value = false;
  renaming.value = null;
  confirming.value = null;
  if (focus) trigger.value?.focus();
}
async function choose(plan) {
  close(true);
  await attempt(() => openPlan(plan.id));
}
function startNew() {
  close(true);
  creating.value = true;
}
async function startRename(plan) {
  renaming.value = plan.id;
  draft.value = plan.name;
  await nextTick();
  const input = [renameInput.value].flat()[0];
  input?.focus();
  input?.select();
}
function commitRename(plan) {
  if (renaming.value !== plan.id) return;
  renaming.value = null;
  if (draft.value.trim() && draft.value.trim() !== plan.name)
    attempt(() => renamePlan(plan.id, draft.value));
}
function duplicate(plan) {
  return attempt(() => duplicatePlan(plan.id, t('ui.plans.copy', { name: plan.name })));
}
async function remove(plan) {
  confirming.value = null;
  const host = await getEditorHost();
  await attempt(() => deletePlan(plan.id, () => host.newProjectFromLayout('empty')));
}
function importFile() {
  fileInput.value?.click();
}
async function imported(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (/\.zip$/i.test(file.name)) {
    const { importHomeArchive } = await import('../homeRecord/homeArchive.ts');
    if (await importHomeArchive(file)) close(true);
    return;
  }
  let project;
  try {
    project = validateProject(sanitizeProjectStrings(JSON.parse(await file.text())));
  } catch {
    window.dispatchEvent(
      new CustomEvent('floorplan:toast', { detail: t('ui.editor.invalid.file.format') }),
    );
    return;
  }
  const plan = await attempt(() =>
    createPlan({
      name: file.name.replace(/\.json$/i, '').replace(/\.floorcery$/i, ''),
      project,
      template: 'import',
    }),
  );
  if (plan) close(true);
}
function outside(event) {
  if (!open.value) return;
  if (trigger.value?.contains(event.target) || panel.value?.contains(event.target)) return;
  close();
}
watch(
  () => current.value?.name,
  (name) => {
    if (name) document.title = `${name} — Floorcery`;
  },
);
onMounted(() => {
  startPlans();
  document.addEventListener('pointerdown', outside, true);
});
onUnmounted(() => document.removeEventListener('pointerdown', outside, true));
</script>
