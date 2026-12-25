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
        :aria-label="$t('ui.plans.new')"
        class="flex max-h-[min(780px,calc(100dvh-32px))] w-[min(920px,100%)] flex-col overflow-hidden rounded-2xl border border-line bg-paper text-ink shadow-float max-sm:h-dvh max-sm:max-h-dvh max-sm:rounded-none"
        @keydown.esc.stop="close"
        @keydown.tab="trap"
      >
        <header class="flex items-center gap-3 border-b border-line px-5 py-4">
          <span
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-50 text-accent-700"
          >
            <AppIcon
              name="plus"
              :size="16"
            />
          </span>
          <div class="min-w-0 flex-1">
            <h2 class="m-0 text-[15px] font-semibold tracking-tight">{{ $t('ui.plans.new') }}</h2>
            <p class="m-0 text-[12px] text-mute">{{ $t('ui.plans.new.help') }}</p>
          </div>
          <ToolButton
            icon="x"
            variant="icon"
            @click="close"
          >
            {{ $t('ui.plans.cancel') }}
          </ToolButton>
        </header>
        <div class="grid min-h-0 gap-4 overflow-y-auto px-5 py-4">
          <label class="grid gap-1.5 text-[12px] text-mute">
            {{ $t('ui.plans.name') }}
            <input
              ref="nameInput"
              v-model.trim="name"
              :class="inputClass"
              maxlength="80"
              @input="edited = true"
              @keydown.enter="!$event.isComposing && create()"
            />
          </label>
          <div
            role="radiogroup"
            :aria-label="$t('ui.plans.templates')"
            class="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-2.5 max-sm:grid-cols-2 max-sm:gap-2"
          >
            <button
              v-for="(template, index) in cards"
              :key="template.id"
              type="button"
              role="radio"
              :aria-checked="template.id === selected"
              :tabindex="template.id === selected ? 0 : -1"
              :data-template="template.id"
              class="group grid min-w-0 content-start gap-2 rounded-xl border border-line bg-paper p-2.5 text-start transition-[border-color,box-shadow] hover:border-rule hover:shadow-float aria-checked:border-accent-600 aria-checked:ring-2 aria-checked:ring-accent-100"
              @click="choose(template)"
              @dblclick="create"
              @keydown="move($event, index)"
            >
              <span class="block aspect-[4/3] overflow-hidden rounded-lg bg-sheet p-3">
                <span
                  v-if="template.trace"
                  class="grid size-full place-items-center text-mute"
                >
                  <AppIcon
                    name="scan"
                    :size="30"
                  />
                </span>
                <PlanThumb
                  v-else
                  :project="template.project"
                />
              </span>
              <span class="flex min-w-0 items-baseline gap-2">
                <b class="min-w-0 flex-1 truncate text-[13px] font-medium">
                  {{ $t(template.nameKey) }}
                </b>
                <span
                  v-if="template.area"
                  class="shrink-0 font-mono text-[10.5px] text-faint tabular-nums"
                >
                  {{ areaShort(template.area, 0) }}
                </span>
              </span>
              <span
                v-if="template.descriptionKey"
                class="line-clamp-2 text-[11.5px] leading-snug text-mute"
              >
                {{ $t(template.descriptionKey) }}
              </span>
            </button>
          </div>
        </div>
        <footer class="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            :class="btnOutlineClass"
            @click="close"
          >
            {{ $t('ui.plans.cancel') }}
          </button>
          <button
            type="button"
            :class="btnClass"
            class="primary"
            :disabled="!selected || planState.busy || creating"
            data-testid="create-plan"
            @click="create"
          >
            {{ $t('ui.plans.create') }}
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import PlanThumb from './PlanThumb.vue';
import { btnClass, btnOutlineClass, inputClass, layer } from './ui.ts';
import { planTemplates } from '../templates/index.ts';
import { createPlan, planState, projectArea } from '../services/planSession.ts';
import { getEditorHost } from '../services/editorHost.ts';
import { areaShort } from '../editor/planMetrics.ts';
import { t } from '../i18n/index.ts';
import type { PropType } from 'vue';
import type { Project } from '../types/project.ts';
import type { PlanTemplate } from '../templates/index.ts';

type PlanCard = PlanTemplate & { project: Project | null; area: number; trace?: boolean };
type PlanSubmit = (plan: { name: string; project: Project; template: string }) => Promise<unknown>;

const open = defineModel('open', { type: Boolean, default: false });
const props = defineProps({
  submit: { type: Function as PropType<PlanSubmit | null>, default: null },
});
const dialog = ref<HTMLElement | null>(null),
  nameInput = ref<HTMLInputElement | null>(null),
  name = ref(''),
  edited = ref(false),
  selected = ref('layout:empty'),
  projects = shallowRef<Record<string, Project>>({}),
  creating = ref(false);
let returnFocus: HTMLElement | null = null;
const cards = computed(() => {
  const templates: PlanCard[] = planTemplates.map((template) => {
    const project = template.project || projects.value[template.id] || null;
    return { ...template, project, area: project ? projectArea(project) : 0 };
  });
  const blank = templates.find((template) => template.id === 'layout:empty');
  templates.splice(1, 0, {
    ...(blank as PlanCard),
    id: 'trace',
    trace: true,
    nameKey: 'ui.trace.title',
    descriptionKey: 'ui.trace.intro',
  });
  return templates;
});
async function prepare() {
  const host = await getEditorHost();
  const built: Record<string, Project> = {};
  for (const template of planTemplates)
    if (!template.project) built[template.id] = host.newProjectFromLayout(template.layoutType!);
  projects.value = built;
}
function choose(template: PlanCard) {
  selected.value = template.id;
  if (!edited.value) name.value = t(template.nameKey);
}
function close() {
  open.value = false;
}
function move(event: KeyboardEvent, index: number) {
  const step = (
    { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
  )[event.key];
  if (!step) return;
  event.preventDefault();
  const rtl = getComputedStyle(event.currentTarget as Element).direction === 'rtl';
  const delta = rtl && /Left|Right/.test(event.key) ? -step : step;
  const next = cards.value[(index + delta + cards.value.length) % cards.value.length];
  choose(next);
  dialog.value?.querySelector<HTMLElement>(`[data-template="${CSS.escape(next.id)}"]`)?.focus();
}
function trap(event: KeyboardEvent) {
  const items = [
    ...dialog.value!.querySelectorAll<HTMLElement>(
      'button:not([disabled]),input:not([disabled]),[tabindex="0"]',
    ),
  ].filter((item) => item.tabIndex >= 0 && item.offsetParent !== null);
  if (!items.length) return;
  const first = items[0],
    last = items.at(-1)!;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
async function create() {
  const template = cards.value.find((item) => item.id === selected.value);
  if (!template?.project || planState.busy || creating.value) return;
  try {
    const plan = {
      name: name.value || t(template.nameKey),
      project: JSON.parse(JSON.stringify(template.project)) as Project,
      template: template.trace ? 'layout:empty' : template.id,
    };
    if (props.submit) {
      creating.value = true;
      try {
        await props.submit(plan);
      } finally {
        creating.value = false;
      }
    } else await createPlan(plan);
    close();
    if (template.trace) window.dispatchEvent(new CustomEvent('floorplan:underlay'));
  } catch (error) {
    console.error(error);
    window.dispatchEvent(
      new CustomEvent('floorplan:toast', {
        detail: (error as Error | undefined)?.message || t('ui.plans.unavailable'),
      }),
    );
  }
}
watch(open, async (value) => {
  if (value) {
    returnFocus = document.activeElement as HTMLElement | null;
    edited.value = false;
    selected.value = 'layout:empty';
    name.value = t('ui.layout.name.empty');
    await prepare();
    await nextTick();
    nameInput.value?.focus();
    nameInput.value?.select();
  } else returnFocus?.focus?.();
});
</script>
