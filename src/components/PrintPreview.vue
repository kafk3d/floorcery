<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[70] flex bg-ink/40 p-3 backdrop-blur-[2px] max-sm:p-0"
      @click.self="close"
    >
      <section
        role="dialog"
        aria-modal="true"
        :aria-label="t('ui.print.title')"
        class="m-auto flex h-full max-h-[min(880px,calc(100dvh-24px))] w-full max-w-[1320px] overflow-hidden rounded-2xl border border-line bg-paper shadow-float max-md:flex-col max-sm:max-h-dvh max-sm:rounded-none"
      >
        <div
          class="relative flex min-h-0 min-w-0 flex-1 items-center justify-center bg-canvas bg-[radial-gradient(#d6d3cc_0.9px,transparent_0.9px)] bg-size-[18px_18px] p-6 max-md:min-h-[46dvh] max-sm:p-3"
        >
          <div
            v-if="sheet"
            data-print-sheet
            :data-page="currentPage + 1"
            class="size-full [&>svg]:size-full [&>svg]:drop-shadow-[0_10px_28px_rgb(24_24_27/0.18)]"
            v-html="sheet.pages[currentPage] || sheet.svg"
          ></div>
          <div
            v-if="sheet && sheet.pages.length > 1"
            class="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 p-1"
            :class="floatingClass"
            data-testid="print-pages"
          >
            <ToolButton
              icon="chevron-left"
              variant="icon"
              class="size-7! rtl:rotate-180"
              :disabled="currentPage === 0"
              @click="page = currentPage - 1"
            >
              {{ t('ui.print.previous') }}
            </ToolButton>
            <span
              class="min-w-16 px-1 text-center font-mono text-[11.5px] text-graphite tabular-nums"
              role="status"
            >
              {{ t('ui.print.page', { page: currentPage + 1, pages: sheet.pages.length }) }}
            </span>
            <ToolButton
              icon="chevron-right"
              variant="icon"
              class="size-7! rtl:rotate-180"
              :disabled="currentPage >= sheet.pages.length - 1"
              @click="page = currentPage + 1"
            >
              {{ t('ui.print.next') }}
            </ToolButton>
          </div>
        </div>
        <aside
          class="flex w-[320px] shrink-0 flex-col border-l border-line max-md:max-h-[54dvh] max-md:w-full max-md:border-t max-md:border-l-0"
        >
          <header
            class="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line pr-3 pl-5"
          >
            <h2 class="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
              <AppIcon
                name="printer"
                :size="17"
                class="text-mute"
              />
              {{ t('ui.print.title') }}
            </h2>
            <button
              type="button"
              :class="btnIconClass"
              :aria-label="t('ui.close')"
              @click="close"
            >
              <AppIcon name="x" />
            </button>
          </header>
          <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <label
              v-if="levelOptions.length"
              class="flex flex-col gap-1.5 text-[12px] text-mute"
            >
              {{ t('ui.print.field.level') }}
              <SelectMenu
                v-model="options.level"
                data-testid="print-level"
                :options="levelOptions"
              />
            </label>
            <label
              v-if="source?.phase || source?.services"
              class="flex flex-col gap-1.5 text-[12px] text-mute"
            >
              {{ t('ui.print.phase') }}
              <SelectMenu
                v-model="options.phase"
                data-testid="print-phase"
                :options="[
                  { value: 'proposed', label: t('ui.print.phase.proposed') },
                  ...(source?.phase
                    ? [
                        { value: 'demolition', label: t('ui.print.phase.demolition') },
                        { value: 'construction', label: t('ui.print.phase.construction') },
                      ]
                    : []),
                  ...(source?.services
                    ? [{ value: 'services', label: t('ui.print.phase.services') }]
                    : []),
                ]"
              />
            </label>
            <div class="grid grid-cols-2 gap-3">
              <label class="flex flex-col gap-1.5 text-[12px] text-mute">
                {{ t('ui.print.paper') }}
                <SelectMenu
                  v-model="options.paper"
                  :options="Object.keys(papers).map((name) => ({ value: name, label: name }))"
                />
              </label>
              <label class="flex flex-col gap-1.5 text-[12px] text-mute">
                {{ t('ui.print.scale') }}
                <SelectMenu
                  v-model="options.scale"
                  trigger-class="font-mono"
                  :options="[
                    { value: 'auto', label: t('ui.print.auto') },
                    ...scales.map((value) => ({ value, label: `1:${value}` })),
                  ]"
                />
              </label>
            </div>
            <div>
              <p class="mb-1.5 text-[12px] text-mute">{{ t('ui.print.orientation') }}</p>
              <div
                class="grid grid-cols-3 gap-0.5 rounded-lg bg-ink/[0.05] p-0.5"
                role="radiogroup"
                :aria-label="t('ui.print.orientation')"
              >
                <button
                  v-for="value in ['auto', 'landscape', 'portrait']"
                  :key="value"
                  type="button"
                  role="radio"
                  :aria-checked="options.orientation === value"
                  class="h-7 truncate rounded-md px-1.5 text-[12px] text-mute transition-colors hover:text-ink aria-checked:bg-paper aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-sm"
                  @click="options.orientation = value"
                >
                  {{ t(`ui.print.${value}`) }}
                </button>
              </div>
            </div>
            <p
              v-if="sheet"
              class="flex items-center gap-2 rounded-lg border px-3 py-2 text-[12px]"
              :class="
                sheet.fits
                  ? 'border-line bg-sheet text-graphite'
                  : 'border-red-200 bg-red-50 text-red-700'
              "
              role="status"
            >
              <span class="font-mono tabular-nums">1:{{ sheet.scale }}</span>
              <span class="h-3 w-px bg-current opacity-30"></span>
              {{ sheet.fits ? t('ui.print.fits') : t('ui.print.too.large') }}
            </p>
            <div>
              <p :class="labelClass">{{ t('ui.print.content') }}</p>
              <div class="mt-2 divide-y divide-line rounded-lg border border-line">
                <label
                  v-for="item in toggles"
                  :key="item.key"
                  class="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-[13px]"
                >
                  <span class="min-w-0 flex-1">{{ t(item.label) }}</span>
                  <SwitchControl v-model="options[item.key]" />
                </label>
              </div>
            </div>
            <div class="grid gap-3">
              <label class="flex flex-col gap-1.5 text-[12px] text-mute">
                {{ t('ui.print.sheet.title') }}
                <input
                  v-model="options.title"
                  :class="inputClass"
                  maxlength="80"
                />
              </label>
              <label class="flex flex-col gap-1.5 text-[12px] text-mute">
                {{ t('ui.print.sheet.subtitle') }}
                <input
                  v-model="options.subtitle"
                  :class="inputClass"
                  maxlength="120"
                />
              </label>
            </div>
          </div>
          <footer class="shrink-0 space-y-3 border-t border-line px-5 py-4">
            <p class="text-[11.5px] leading-relaxed text-mute">{{ t('ui.print.actual.size') }}</p>
            <div class="flex gap-2">
              <button
                type="button"
                :class="btnOutlineClass"
                class="flex-1"
                @click="downloadSvg"
              >
                <AppIcon
                  name="save"
                  :size="15"
                />
                SVG
              </button>
              <button
                type="button"
                :class="btnClass"
                class="primary flex-[2]"
                @click="print"
              >
                <AppIcon
                  name="printer"
                  :size="15"
                />
                {{ t('ui.print.action') }}
              </button>
            </div>
          </footer>
        </aside>
      </section>
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import SwitchControl from './SwitchControl.vue';
import SelectMenu from './SelectMenu.vue';
import { getEditorHost } from '../services/editorHost.ts';
import ToolButton from './ToolButton.vue';
import { t, localeState } from '../i18n/index.ts';
import type { PropType } from 'vue';
import {
  buildPrintSheet,
  papers,
  printDocument,
  printLabels,
  scales,
} from '../print/printSheet.ts';
import type {
  Orientation,
  PaperName,
  PrintOptions,
  PrintPhase,
  PrintSheet,
} from '../print/printSheet.ts';
import {
  btnClass,
  btnIconClass,
  btnOutlineClass,
  floatingClass,
  inputClass,
  labelClass,
} from './ui.ts';

type EditorPrintSource = ReturnType<typeof import('../editor/planEditor.ts').printSource>;
type PrintForm = {
  paper: PaperName;
  orientation: Orientation | 'auto';
  scale: string;
  furniture: boolean;
  dimensions: boolean;
  roomLabels: boolean;
  schedule: boolean;
  north: boolean;
  phase: PrintPhase;
  level: string;
  title: string;
  subtitle: string;
};
type PrintToggle = {
  key: 'furniture' | 'dimensions' | 'roomLabels' | 'schedule' | 'north';
  label: string;
};

const open = ref(false),
  page = ref(0),
  source = shallowRef<EditorPrintSource | null>(null),
  sources = shallowRef<{ id: string; source: EditorPrintSource }[]>([]);
const letterRegions = ['US', 'CA', 'MX', 'PH'];
const region = () => (navigator.language || 'en-GB').split('-')[1]?.toUpperCase();
const options = reactive<PrintForm>({
  paper: letterRegions.includes(region() as string) ? 'Letter' : 'A4',
  orientation: 'auto',
  scale: 'auto',
  furniture: true,
  dimensions: true,
  roomLabels: true,
  schedule: true,
  north: true,
  phase: 'proposed',
  level: '',
  title: '',
  subtitle: '',
});
const toggles = computed(
  () =>
    (
      [
        { key: 'furniture', label: 'ui.print.furniture' },
        { key: 'dimensions', label: 'ui.print.dimensions' },
        { key: 'roomLabels', label: 'ui.print.room.labels' },
        { key: 'schedule', label: 'ui.print.schedule' },
        source.value?.site && { key: 'north', label: 'ui.print.north' },
      ] as const
    ).filter(Boolean) as PrintToggle[],
);
const labels = computed(() => {
  void localeState.locale;
  return printLabels(t);
});
const levelOptions = computed(() =>
  sources.value.length > 1
    ? [
        ...sources.value.map((entry) => ({ value: entry.id, label: entry.source.level!.name })),
        { value: 'all', label: t('ui.levels.show.all') },
      ]
    : [],
);
const sheet = computed(() => {
  if (!source.value) return null;
  const settings: PrintOptions = {
    ...options,
    scale: options.scale === 'auto' ? 'auto' : Number(options.scale),
    date: new Date().toLocaleDateString(localeState.locale),
    labels: labels.value,
  };
  if (options.level !== 'all' || sources.value.length < 2)
    return buildPrintSheet(source.value, settings);
  const built = sources.value.map((entry) => buildPrintSheet(entry.source, settings));
  return { ...built[0], pages: built.flatMap((value) => value.pages) };
});
watch(
  () => options.level,
  (id) => {
    const entry = sources.value.find((value) => value.id === id);
    if (entry) source.value = entry.source;
    page.value = 0;
  },
);
const currentPage = computed(() =>
  Math.min(page.value, Math.max(0, (sheet.value?.pages.length || 1) - 1)),
);
const fileName = () =>
  `${(options.title || 'floor-plan').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'floor-plan'}`;

async function show() {
  const { printSource } = await import('../editor/planEditor.ts');
  const levels = (await getEditorHost()).getLevels?.() || [];
  const active = levels.find((level) => level.active);
  sources.value =
    levels.length > 1
      ? levels.map((level) => ({ id: level.id, source: printSource({ levelId: level.id }) }))
      : [];
  options.level = active?.id || '';
  source.value = sources.value.find((entry) => entry.id === options.level)?.source || printSource();
  page.value = 0;
  options.title = source.value.title || '';
  options.subtitle = source.value.site?.label || '';
  if (
    (['demolition', 'construction'].includes(options.phase) && !source.value.phase) ||
    (options.phase === 'services' && !source.value.services)
  )
    options.phase = 'proposed';
  open.value = true;
}
function close() {
  open.value = false;
}
function print() {
  if (!sheet.value) return;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(frame);
  const remove = () => setTimeout(() => frame.remove(), 1000);
  frame.onload = () => {
    const view = frame.contentWindow!;
    view.addEventListener('afterprint', remove, { once: true });
    view.focus();
    view.print();
    setTimeout(() => frame.isConnected && frame.remove(), 120000);
  };
  frame.srcdoc = printDocument(sheet.value, options.title || 'Floorcery');
}
function downloadSvg() {
  if (!sheet.value) return;
  const index = currentPage.value;
  const blob = new Blob(
    [`<?xml version="1.0" encoding="UTF-8"?>\n${sheet.value.pages[index] || sheet.value.svg}`],
    { type: 'image/svg+xml' },
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${fileName()}${index ? `-${index + 1}` : ''}.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
function keydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'p' && !event.altKey) {
    event.preventDefault();
    if (open.value) print();
    else if (
      ![...document.querySelectorAll('[aria-modal="true"]')].some(
        (element) => element.getClientRects().length,
      )
    )
      show();
    return;
  }
  if (event.key === 'Escape' && open.value && !document.querySelector('[role="listbox"]')) {
    event.stopPropagation();
    close();
  }
}
onMounted(() => {
  window.addEventListener('floorplan:print', show);
  window.addEventListener('keydown', keydown, true);
});
onUnmounted(() => {
  window.removeEventListener('floorplan:print', show);
  window.removeEventListener('keydown', keydown, true);
});
</script>
