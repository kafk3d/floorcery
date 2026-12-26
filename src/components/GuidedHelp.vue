<template>
  <Teleport to="body">
    <svg
      v-if="tourOpen && currentRect"
      class="fp-tour-highlight pointer-events-none fixed inset-0 z-[65] size-full"
      data-layer="guide"
      :viewBox="`0 0 ${currentRect.vw} ${currentRect.vh}`"
      aria-hidden="true"
    >
      <defs>
        <mask :id="maskId">
          <rect
            width="100%"
            height="100%"
            fill="white"
          />
          <rect
            :x="currentRect.x"
            :y="currentRect.y"
            :width="currentRect.width"
            :height="currentRect.height"
            rx="10"
            fill="black"
            class="transition-all duration-200 ease-out motion-reduce:transition-none"
          />
        </mask>
      </defs>
      <rect
        width="100%"
        height="100%"
        fill="rgb(24 24 27 / 0.18)"
        :mask="`url(#${maskId})`"
      />
      <rect
        :x="currentRect.x + 0.75"
        :y="currentRect.y + 0.75"
        :width="currentRect.width - 1.5"
        :height="currentRect.height - 1.5"
        rx="9.25"
        fill="none"
        stroke="#e8492b"
        stroke-width="1.5"
        stroke-dasharray="6 4"
        class="transition-all duration-200 ease-out motion-safe:animate-dash motion-reduce:transition-none"
      />
    </svg>
    <section
      v-if="tourOpen"
      class="fp-guide-card fixed right-4 bottom-10 z-[65] w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line bg-paper text-sm shadow-float max-sm:right-3 max-sm:bottom-3"
      role="dialog"
      aria-modal="false"
      :aria-label="t('ui.guide.tour.title')"
    >
      <div class="h-0.5 bg-line">
        <div
          class="h-full bg-accent-600 transition-[width] duration-300"
          :style="{ width: ((stepIndex + 1) / steps.length) * 100 + '%' }"
        ></div>
      </div>
      <div class="p-4">
        <div class="flex items-center justify-between gap-3">
          <span class="font-mono text-[10.5px] tracking-wide text-faint uppercase">
            {{ t('ui.guide.tour.title') }} ·
            <span class="text-graphite tabular-nums">
              {{ String(stepIndex + 1).padStart(2, '0') }} /
              {{ String(steps.length).padStart(2, '0') }}
            </span>
          </span>
          <button
            type="button"
            :class="btnIconClass"
            class="-mr-1.5 size-7!"
            @click="closeTour"
            :aria-label="t('ui.guide.close.tour')"
          >
            <AppIcon
              name="x"
              :size="15"
            />
          </button>
        </div>
        <p class="sr-only">
          {{ t('ui.guide.step.counter', { current: stepIndex + 1, total: steps.length }) }}
        </p>
        <h3 class="mt-1.5 text-[15px] font-semibold tracking-tight">{{ step.title }}</h3>
        <p class="mt-1.5 text-[13px] leading-relaxed text-mute">{{ step.description }}</p>
        <div class="mt-4 flex items-center gap-1.5">
          <button
            type="button"
            :class="btnClass"
            class="-ml-2 text-mute"
            @click="closeTour"
          >
            {{ t('ui.guide.end') }}
          </button>
          <span class="flex-1"></span>
          <button
            type="button"
            :class="btnOutlineClass"
            :disabled="stepIndex === 0"
            @click="changeStep(-1)"
          >
            {{ t('ui.guide.previous') }}
          </button>
          <button
            type="button"
            :class="btnClass"
            class="primary"
            @click="changeStep(1)"
          >
            {{ stepIndex === steps.length - 1 ? t('ui.guide.done') : t('ui.guide.next') }}
          </button>
        </div>
      </div>
    </section>
    <div
      v-if="helpOpen || settingsOpen"
      class="fp-help-backdrop fixed inset-0 z-[70] grid place-items-center overflow-auto bg-ink/40 p-4 backdrop-blur-[2px] max-sm:p-2"
      @click.self="closeDialogs"
    >
      <section
        class="fp-help-modal m-auto flex max-h-[min(calc(100dvh-32px),820px)] w-[min(680px,100%)] flex-col overflow-hidden rounded-2xl border border-line bg-paper text-sm shadow-float"
        role="dialog"
        aria-modal="true"
        :aria-label="settingsOpen ? t('ui.tutorial.settings.2') : t('ui.user.guide')"
      >
        <header
          class="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line pr-3 pl-5"
        >
          <h2 class="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <AppIcon
              :name="settingsOpen ? 'settings' : 'book'"
              :size="17"
              class="text-mute"
            />
            {{ settingsOpen ? t('ui.tutorial.settings.2') : t('ui.user.guide') }}
          </h2>
          <button
            type="button"
            :class="btnIconClass"
            @click="closeDialogs"
            :aria-label="t('ui.close')"
          >
            <AppIcon name="x" />
          </button>
        </header>
        <template v-if="settingsOpen">
          <div class="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            <div class="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-center">
              <label
                for="settingsLanguage"
                class="block"
              >
                <span class="block text-[13px] font-medium">{{ t('ui.language') }}</span>
                <span class="mt-0.5 block text-[12px] leading-relaxed text-mute">
                  {{ t('ui.settings.language.description') }}
                </span>
              </label>
              <SelectMenu
                id="settingsLanguage"
                :model-value="localeState.locale"
                :options="locales.map((item) => ({ value: item.code, label: item.name }))"
                @update:model-value="setLocale"
              />
            </div>
            <div class="grid gap-3 px-5 py-4">
              <div>
                <p class="text-[13px] font-medium">{{ t('ui.settings.units.title') }}</p>
                <p class="mt-0.5 text-[12px] leading-relaxed text-mute">
                  {{ t('ui.settings.units.description') }}
                </p>
              </div>
              <div
                class="grid grid-cols-2 gap-0.5 rounded-lg bg-ink/[0.05] p-0.5 sm:grid-cols-4"
                role="radiogroup"
                :aria-label="t('ui.settings.units.title')"
              >
                <button
                  v-for="option in areaOptions"
                  :key="option.value"
                  type="button"
                  role="radio"
                  :aria-checked="editorPreferences.areaUnits === option.value"
                  class="h-8 rounded-md px-2 text-[12.5px] text-mute transition-colors hover:text-ink aria-checked:bg-paper aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-sm"
                  :class="option.value !== 'auto' && 'font-mono'"
                  @click="setAreaUnits(option.value)"
                >
                  {{ option.value === 'auto' ? t('ui.settings.units.auto') : option.label }}
                </button>
              </div>
            </div>
            <div class="grid gap-3 px-5 py-4">
              <div>
                <p class="text-[13px] font-medium">{{ t('ui.style.title') }}</p>
                <p class="mt-0.5 text-[12px] leading-relaxed text-mute">
                  {{ t('ui.style.description') }}
                </p>
              </div>
              <div class="grid gap-2 sm:grid-cols-3">
                <button
                  v-for="style in styles"
                  :key="style.value"
                  type="button"
                  :aria-pressed="editorPreferences.renderStyle === style.value"
                  class="fp-style-card group flex items-start gap-3 rounded-xl border border-line bg-paper p-3 text-left transition-colors hover:border-rule aria-pressed:border-accent-600 aria-pressed:bg-accent-50/60"
                  @click="changeRenderStyle(style.value)"
                >
                  <span
                    class="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-sheet text-mute group-aria-pressed:border-accent-100 group-aria-pressed:bg-paper group-aria-pressed:text-accent-700"
                  >
                    <AppIcon
                      :name="style.icon"
                      :size="18"
                    />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block text-[13px] font-medium">{{ t(style.name) }}</span>
                    <span class="mt-0.5 block text-[12px] leading-relaxed text-mute">
                      {{ t(style.description) }}
                    </span>
                  </span>
                  <span
                    class="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-rule text-paper group-aria-pressed:border-accent-600 group-aria-pressed:bg-accent-600"
                    aria-hidden="true"
                  >
                    <AppIcon
                      name="check"
                      :size="11"
                    />
                  </span>
                </button>
              </div>
            </div>
            <InstallationSettings @review="reviewGaps" />
            <div class="px-5 py-4">
              <label class="flex cursor-pointer items-center gap-4">
                <span class="min-w-0 flex-1">
                  <span class="block text-[13px] font-medium">
                    {{ t('ui.guide.settings.enable') }}
                  </span>
                  <span class="mt-0.5 block text-[12px] leading-relaxed text-mute">
                    {{ t('ui.guide.settings.description') }}
                  </span>
                </span>
                <SwitchControl
                  v-model="autoGuide"
                  @change="savePreferences"
                />
              </label>
              <p
                v-if="!autoGuide"
                class="mt-2 text-[12px] leading-relaxed text-mute"
              >
                {{ t('ui.guide.settings.disabled.notice') }}
              </p>
            </div>
          </div>
          <footer
            class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3"
          >
            <button
              type="button"
              :class="btnOutlineClass"
              @click="startTour"
            >
              <AppIcon
                name="play"
                :size="15"
              />
              {{ t('ui.guide.replay') }}
            </button>
            <button
              type="button"
              :class="btnClass"
              class="primary"
              @click="closeDialogs"
            >
              {{ t('ui.guide.done') }}
            </button>
          </footer>
        </template>
        <template v-else>
          <div class="flex shrink-0 flex-wrap gap-2 border-b border-line px-5 py-3">
            <label class="relative flex min-w-48 flex-1 items-center">
              <AppIcon
                name="search"
                :size="15"
                class="pointer-events-none absolute left-2.5 text-faint"
              />
              <input
                v-model="search"
                :class="inputClass"
                class="pl-8"
                :placeholder="t('ui.guide.search.placeholder')"
                :aria-label="t('ui.guide.search.label')"
              />
            </label>
            <button
              type="button"
              :class="btnOutlineClass"
              @click="startTour"
            >
              <AppIcon
                name="play"
                :size="15"
              />
              {{ t('ui.guide.start') }}
            </button>
            <button
              type="button"
              :class="btnOutlineClass"
              @click="openSettings"
            >
              <AppIcon
                name="settings"
                :size="15"
              />
              {{ t('ui.guide.settings.short') }}
            </button>
          </div>
          <div class="fp-help-body min-h-0 flex-1 overflow-y-auto px-5">
            <article
              v-for="(item, index) in filteredHelp"
              :key="item.title"
              class="fp-help-topic grid gap-x-4 border-b border-line py-4 last:border-b-0 sm:grid-cols-[32px_minmax(0,1fr)]"
            >
              <span class="pt-0.5 font-mono text-[11px] text-faint tabular-nums max-sm:hidden">
                {{ String(index + 1).padStart(2, '0') }}
              </span>
              <div>
                <h3 class="text-[14px] font-semibold tracking-tight">{{ item.title }}</h3>
                <ol
                  class="mt-2 list-decimal space-y-1 pl-4 text-[13px] leading-relaxed text-graphite marker:font-mono marker:text-[11px] marker:text-faint"
                >
                  <li
                    v-for="(line, i) in item.lines"
                    :key="i"
                  >
                    {{ line }}
                  </li>
                </ol>
              </div>
            </article>
            <p
              v-if="!filteredHelp.length"
              class="py-8 text-center text-[13px] text-mute"
            >
              {{ t('ui.guide.no.results') }}
            </p>
          </div>
          <footer
            class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3"
          >
            <span class="font-mono text-[11px] text-faint">{{ t('ui.guide.shortcuts') }}</span>
            <button
              type="button"
              :class="btnClass"
              class="primary"
              @click="closeDialogs"
            >
              {{ t('ui.close') }}
            </button>
          </footer>
        </template>
      </section>
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import SelectMenu from './SelectMenu.vue';
import AppIcon from './AppIcon.vue';
import SwitchControl from './SwitchControl.vue';
import InstallationSettings from './InstallationSettings.vue';
import { insightsState } from '../stores/insightsState.ts';
import { computed, nextTick, onMounted, onUnmounted, ref, useId } from 'vue';
import { t, localeState, locales, setLocale } from '../i18n/index.ts';
import { btnClass, btnIconClass, btnOutlineClass, inputClass } from './ui.ts';
import { editorPreferences, setAreaUnits, setRenderStyle } from '../services/editorPreferences.ts';
const areaOptions = [
  { value: 'auto', label: '' },
  { value: 'metric', label: 'm²' },
  { value: 'ping', label: 'm² + ping' },
  { value: 'imperial', label: 'ft²' },
];
const styles = [
  {
    value: 'default',
    icon: 'compass',
    name: 'ui.style.default.name',
    description: 'ui.style.default.desc',
  },
  {
    value: 'furnished',
    icon: 'sofa',
    name: 'ui.style.furnished.name',
    description: 'ui.style.furnished.desc',
  },
  {
    value: 'handDrawn',
    icon: 'palette',
    name: 'ui.style.handdrawn.name',
    description: 'ui.style.handdrawn.desc',
  },
];
function changeRenderStyle(style: string) {
  setRenderStyle(style);
}
const preferenceKey = 'floorplan:guide-enabled:v1';
const completedKey = 'floorplan:guide-seen:v1';
const tourOpen = ref(false),
  helpOpen = ref(false),
  settingsOpen = ref(false),
  autoGuide = ref(true),
  stepIndex = ref(0),
  currentRect = ref<{
    x: number;
    y: number;
    width: number;
    height: number;
    vw: number;
    vh: number;
  } | null>(null),
  maskId = `fc-tour-${useId()}`,
  search = ref('');
const steps = [
  ['[data-tour="topbar"]', 1],
  ['#planSwitcher', 2],
  ['#houseSettings', 3],
  ['[data-tool="wallDraw"]', 4],
  ['.lib', 5],
  ['#furnitureArrange', 6, 'arrange'],
  ['#furnitureTransform', 7, 'arrange'],
  ['[data-layer="smartSnap"]', 8, 'layers'],
  ['#viewSeg', 9],
  ['#exportJson', 10, 'file'],
  ['.ribbon-help-button', 11],
].map(([selector, index, menu]) => ({
  selector,
  menu,
  titleKey: `ui.guide.tour.${index}.title`,
  descriptionKey: `ui.guide.tour.${index}.description`,
}));
const topics = [
  {
    titleKey: 'ui.guide.topic.1.title',
    lineKeys: [
      'ui.guide.topic.1.line.1',
      'ui.guide.topic.1.line.2',
      'ui.guide.topic.1.line.3',
      'ui.guide.topic.1.line.4',
    ],
  },
  {
    titleKey: 'ui.guide.topic.2.title',
    lineKeys: ['ui.guide.topic.2.line.1', 'ui.guide.topic.2.line.2', 'ui.guide.topic.2.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.3.title',
    lineKeys: ['ui.guide.topic.3.line.1', 'ui.guide.topic.3.line.2', 'ui.guide.topic.3.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.4.title',
    lineKeys: ['ui.guide.topic.4.line.1', 'ui.guide.topic.4.line.2', 'ui.guide.topic.4.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.5.title',
    lineKeys: ['ui.guide.topic.5.line.1', 'ui.guide.topic.5.line.2', 'ui.guide.topic.5.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.6.title',
    lineKeys: [
      'ui.guide.topic.6.line.1',
      'ui.guide.topic.6.line.2',
      'ui.guide.topic.6.line.3',
      'ui.guide.topic.6.line.4',
    ],
  },
  {
    titleKey: 'ui.guide.topic.7.title',
    lineKeys: ['ui.guide.topic.7.line.1', 'ui.guide.topic.7.line.2', 'ui.guide.topic.7.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.8.title',
    lineKeys: ['ui.guide.topic.8.line.1', 'ui.guide.topic.8.line.2'],
  },
  {
    titleKey: 'ui.guide.topic.9.title',
    lineKeys: ['ui.guide.topic.9.line.1', 'ui.guide.topic.9.line.2', 'ui.guide.topic.9.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.10.title',
    lineKeys: ['ui.guide.topic.10.line.1', 'ui.guide.topic.10.line.2', 'ui.guide.topic.10.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.11.title',
    lineKeys: ['ui.guide.topic.11.line.1', 'ui.guide.topic.11.line.2', 'ui.guide.topic.11.line.3'],
  },
  {
    titleKey: 'ui.guide.topic.12.title',
    lineKeys: ['ui.guide.topic.12.line.1', 'ui.guide.topic.12.line.2'],
  },
  {
    titleKey: 'ui.guide.topic.14.title',
    lineKeys: ['ui.guide.topic.14.line.1', 'ui.guide.topic.14.line.2', 'ui.guide.topic.14.line.3'],
  },
];
const step = computed(() => {
  void localeState.locale;
  const s = steps[stepIndex.value];
  return { ...s, title: t(s.titleKey), description: t(s.descriptionKey) };
});
const filteredHelp = computed(() => {
  void localeState.locale;
  const localized = topics.map((item) => ({
    title: t(item.titleKey),
    lines: item.lineKeys.map(t as (key: string) => string),
  }));
  return localized.filter((item) =>
    (item.title + ' ' + item.lines.join(' '))
      .toLowerCase()
      .includes(search.value.trim().toLowerCase()),
  );
});
let resizeObserver: ResizeObserver | undefined;
function savePreferences() {
  try {
    localStorage.setItem(preferenceKey, autoGuide.value ? '1' : '0');
  } catch {}
}
function closeDialogs() {
  helpOpen.value = false;
  settingsOpen.value = false;
}
function reviewGaps(): void {
  closeDialogs();
  insightsState.open = true;
}
function openSettings() {
  closeDialogs();
  settingsOpen.value = true;
}
function openHelp() {
  closeTour();
  closeDialogs();
  search.value = '';
  helpOpen.value = true;
}
let targetObserver: ResizeObserver | undefined, observedTarget: Element | null | undefined;
function observeTarget(target: Element) {
  if (observedTarget === target) return;
  targetObserver?.disconnect();
  observedTarget = target;
  targetObserver = new ResizeObserver(() => syncHighlight());
  targetObserver.observe(target);
}
function syncHighlight() {
  if (!tourOpen.value) return;
  const target = document.querySelector(step.value.selector as string);
  if (!target) {
    currentRect.value = null;
    return;
  }
  observeTarget(target);
  let r = target.getBoundingClientRect();
  for (let node = target.parentElement; node && node !== document.body; node = node.parentElement) {
    if (getComputedStyle(node).overflow === 'visible') continue;
    const box = node.getBoundingClientRect();
    r = {
      left: Math.max(r.left, box.left),
      top: Math.max(r.top, box.top),
      right: Math.min(r.right, box.right),
      bottom: Math.min(r.bottom, box.bottom),
    } as DOMRect;
    r.width = r.right - r.left;
    r.height = r.bottom - r.top;
  }
  const vw = window.innerWidth,
    vh = window.innerHeight,
    pad = 6,
    edge = 3;
  const left = Math.max(edge, r.left - pad),
    top = Math.max(edge, r.top - pad),
    right = Math.min(vw - edge, r.right + pad),
    bottom = Math.min(vh - edge, r.bottom + pad);
  currentRect.value =
    r.width > 0 && r.height > 0 && right > left && bottom > top
      ? { x: left, y: top, width: right - left, height: bottom - top, vw, vh }
      : null;
}
async function jumpToStep() {
  window.dispatchEvent(new CustomEvent('floorplan:tour-tab', { detail: step.value.menu || null }));
  await nextTick();
  requestAnimationFrame(syncHighlight);
  setTimeout(syncHighlight, 120);
}
function startTour() {
  closeDialogs();
  stepIndex.value = 0;
  tourOpen.value = true;
  jumpToStep();
}
function closeTour() {
  if (tourOpen.value) window.dispatchEvent(new CustomEvent('floorplan:tour-tab', { detail: null }));
  tourOpen.value = false;
  currentRect.value = null;
  targetObserver?.disconnect();
  observedTarget = null;
  try {
    localStorage.setItem(completedKey, '1');
  } catch {}
}
function changeStep(delta: number) {
  if (delta > 0 && stepIndex.value === steps.length - 1) {
    closeTour();
    return;
  }
  stepIndex.value = Math.max(0, Math.min(steps.length - 1, stepIndex.value + delta));
  jumpToStep();
}
function keydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && !document.querySelector('[role="listbox"]')) {
    if (helpOpen.value || settingsOpen.value) closeDialogs();
    else if (tourOpen.value) closeTour();
  }
}
onMounted(() => {
  try {
    autoGuide.value = localStorage.getItem(preferenceKey) !== '0';
  } catch {}
  window.addEventListener('floorplan:help', openHelp);
  window.addEventListener('floorplan:guide-settings', openSettings);
  window.addEventListener('resize', syncHighlight);
  window.addEventListener('scroll', syncHighlight, true);
  window.addEventListener('keydown', keydown);
  if (autoGuide.value) {
    let seen = false;
    try {
      seen = localStorage.getItem(completedKey) === '1';
    } catch {}
    if (!seen)
      setTimeout(() => {
        if (!helpOpen.value && !settingsOpen.value) startTour();
      }, 750);
  }
});
onUnmounted(() => {
  window.removeEventListener('floorplan:help', openHelp);
  window.removeEventListener('floorplan:guide-settings', openSettings);
  window.removeEventListener('resize', syncHighlight);
  window.removeEventListener('scroll', syncHighlight, true);
  window.removeEventListener('keydown', keydown);
});
</script>
