<template>
  <Teleport to="body">
    <div
      v-if="tourOpen && currentRect"
      class="fp-tour-highlight pointer-events-none fixed z-[150100] rounded-lg border-2 border-studio-600 ring-4 ring-white/70"
      :style="currentRect"
      aria-hidden="true"
    ></div>
    <section
      v-if="tourOpen"
      class="fp-guide-card fixed right-5 bottom-5 z-[150101] w-[min(410px,calc(100vw-30px))] rounded-2xl border border-zinc-200 bg-white p-5 text-sm leading-relaxed shadow-2xl max-sm:right-3 max-sm:bottom-3 [&_.primary]:border-zinc-900 [&_.primary]:bg-zinc-900 [&_.primary]:text-white [&_button]:rounded-lg [&_button]:border [&_button]:border-zinc-200 [&_button]:px-3 [&_button]:py-2 [&_button:disabled]:opacity-40 [&_h3]:my-2 [&_h3]:text-lg [&_h3]:font-semibold [&_p]:mb-4"
      role="dialog"
      aria-modal="false"
      :aria-label="t('ui.guide.tour.title')"
    >
      <div
        class="fp-guide-head flex items-center justify-between gap-3 [&_button]:border-0 [&_strong]:inline-flex [&_strong]:items-center [&_strong]:gap-2"
      >
        <strong>
          <AppIcon name="hand" />
          {{ t('ui.guide.tour.title') }}
        </strong>
        <button
          type="button"
          @click="closeTour"
          :aria-label="t('ui.guide.close.tour')"
        >
          <AppIcon name="x" />
        </button>
      </div>
      <div class="fp-guide-count mt-3 text-xs text-zinc-500">
        {{ t('ui.guide.step.counter', { current: stepIndex + 1, total: steps.length }) }}
      </div>
      <h3>{{ step.title }}</h3>
      <p>{{ step.description }}</p>
      <div
        class="fp-guide-progress h-1 overflow-hidden rounded-full bg-zinc-100 [&_span]:block [&_span]:h-full [&_span]:bg-studio-600 [&_span]:transition-[width]"
      >
        <span :style="{ width: ((stepIndex + 1) / steps.length) * 100 + '%' }"></span>
      </div>
      <div class="fp-guide-actions mt-4 flex items-center gap-2 [&>span]:flex-1">
        <button
          type="button"
          @click="closeTour"
        >
          {{ t('ui.guide.end') }}
        </button>
        <span></span>
        <button
          type="button"
          :disabled="stepIndex === 0"
          @click="changeStep(-1)"
        >
          {{ t('ui.guide.previous') }}
        </button>
        <button
          type="button"
          class="primary"
          @click="changeStep(1)"
        >
          {{ stepIndex === steps.length - 1 ? t('ui.guide.done') : t('ui.guide.next') }}
        </button>
      </div>
    </section>
    <div
      v-if="helpOpen || settingsOpen"
      class="fp-help-backdrop fixed inset-0 z-[150110] grid place-items-center overflow-auto bg-zinc-950/45 p-4 backdrop-blur-xs"
      @click.self="closeDialogs"
    >
      <section
        class="fp-help-modal m-auto flex max-h-[min(calc(100dvh-32px),850px)] w-[min(760px,100%)] flex-col gap-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-6 text-sm leading-relaxed shadow-2xl max-sm:p-4 [&_.primary]:border-zinc-900 [&_.primary]:bg-zinc-900 [&_.primary]:text-white [&_button]:rounded-lg [&_button]:border [&_button]:border-zinc-200 [&_button]:px-3 [&_button]:py-2 [&_button]:text-sm [&_footer]:flex [&_footer]:items-center [&_footer]:justify-between [&_footer]:gap-3 [&_footer]:border-t [&_footer]:border-zinc-100 [&_footer]:pt-3 [&_h2]:inline-flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:text-lg [&_h2]:font-semibold [&_header]:flex [&_header]:shrink-0 [&_header]:items-center [&_header]:justify-between [&_header]:border-b [&_header]:border-zinc-100 [&_header]:pb-3"
        role="dialog"
        aria-modal="true"
        :aria-label="settingsOpen ? t('ui.tutorial.settings.2') : t('ui.user.guide')"
      >
        <header>
          <h2>
            <AppIcon :name="settingsOpen ? 'settings' : 'book'" />
            {{ settingsOpen ? t('ui.tutorial.settings.2') : t('ui.user.guide') }}
          </h2>
          <button
            type="button"
            @click="closeDialogs"
            :aria-label="t('ui.close')"
          >
            <AppIcon name="x" />
          </button>
        </header>
        <template v-if="settingsOpen">
          <div class="[display:flex] [flex-direction:column] [gap:14px]">
            <div class="fp-settings-card rounded-xl border border-zinc-200 bg-white p-4">
              <div
                class="fp-settings-card-head mb-2 [&_strong]:inline-flex [&_strong]:items-center [&_strong]:gap-2 [&_strong]:text-sm [&_strong]:font-semibold"
              >
                <strong>
                  <AppIcon name="palette" />
                  {{ t('ui.style.title') }}
                </strong>
              </div>
              <p class="fp-help-muted [margin:4px_0_10px_0] text-xs leading-relaxed text-zinc-500">
                {{ t('ui.style.description') }}
              </p>
              <div
                class="fp-style-grid mt-2 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3"
              >
                <button
                  type="button"
                  class="fp-style-card relative flex items-start gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-left hover:bg-zinc-50 [&.selected]:border-studio-600 [&.selected]:bg-studio-50"
                  :class="{ selected: editorPreferences.renderStyle !== 'handDrawn' }"
                  @click="changeRenderStyle('default')"
                >
                  <div class="fp-style-card-badge mt-1 shrink-0 text-zinc-500">
                    <AppIcon
                      name="compass"
                      :size="24"
                    />
                  </div>
                  <div
                    class="fp-style-card-body [&_p]:m-0 [&_p]:text-xs [&_p]:text-zinc-500 [&_strong]:mb-1 [&_strong]:block [&_strong]:text-sm"
                  >
                    <strong>{{ t('ui.style.default.name') }}</strong>
                    <p>{{ t('ui.style.default.desc') }}</p>
                  </div>
                  <div
                    class="fp-style-check ml-auto text-studio-700"
                    aria-hidden="true"
                  >
                    <AppIcon
                      v-if="editorPreferences.renderStyle !== 'handDrawn'"
                      name="check"
                    />
                  </div>
                </button>
                <button
                  type="button"
                  class="fp-style-card relative flex items-start gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-left hover:bg-zinc-50 [&.selected]:border-studio-600 [&.selected]:bg-studio-50"
                  :class="{ selected: editorPreferences.renderStyle === 'handDrawn' }"
                  @click="changeRenderStyle('handDrawn')"
                >
                  <div class="fp-style-card-badge mt-1 shrink-0 text-zinc-500">
                    <AppIcon
                      name="palette"
                      :size="24"
                    />
                  </div>
                  <div
                    class="fp-style-card-body [&_p]:m-0 [&_p]:text-xs [&_p]:text-zinc-500 [&_strong]:mb-1 [&_strong]:block [&_strong]:text-sm"
                  >
                    <strong>{{ t('ui.style.handdrawn.name') }}</strong>
                    <p>{{ t('ui.style.handdrawn.desc') }}</p>
                  </div>
                  <div
                    class="fp-style-check ml-auto text-studio-700"
                    aria-hidden="true"
                  >
                    <AppIcon
                      v-if="editorPreferences.renderStyle === 'handDrawn'"
                      name="check"
                    />
                  </div>
                </button>
              </div>
            </div>
            <div class="fp-settings-card rounded-xl border border-zinc-200 bg-white p-4">
              <label
                class="fp-guide-switch flex items-center gap-3 rounded-xl border border-zinc-200 p-4 text-sm font-medium [&_input]:size-4"
              >
                <input
                  type="checkbox"
                  :checked="editorPreferences.ribbonShowLabels"
                  @change="toggleRibbonLabels($event.target.checked)"
                />
                <span>
                  {{ t('ui.ribbon.show.labels') }}（{{
                    localeState.locale.startsWith('zh')
                      ? 'Icons and labels'
                      : t('ui.ribbon.show.labels')
                  }}）
                </span>
              </label>
              <p class="fp-help-muted [margin:6px_0_0_4px] text-xs leading-relaxed text-zinc-500">
                {{ t('ui.ribbon.show.labels.description') }}
              </p>
            </div>
            <div class="fp-settings-card rounded-xl border border-zinc-200 bg-white p-4">
              <label
                class="fp-guide-switch flex items-center gap-3 rounded-xl border border-zinc-200 p-4 text-sm font-medium [&_input]:size-4"
              >
                <input
                  type="checkbox"
                  v-model="autoGuide"
                  @change="savePreferences"
                />
                <span>{{ t('ui.guide.settings.enable') }}</span>
              </label>
              <p class="fp-help-muted [margin:6px_0_0_4px] text-xs leading-relaxed text-zinc-500">
                {{ t('ui.guide.settings.description') }}
              </p>
              <p class="fp-help-muted [margin:4px_0_0_4px] text-xs leading-relaxed text-zinc-500">
                {{ t('ui.guide.settings.disabled.notice') }}
              </p>
            </div>
          </div>
          <div
            class="fp-help-footer flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3"
          >
            <button
              type="button"
              @click="startTour"
            >
              <AppIcon
                name="play"
                :size="16"
              />
              {{ t('ui.guide.replay') }}
            </button>
            <button
              type="button"
              class="primary"
              @click="closeDialogs"
            >
              {{ t('ui.guide.done') }}
            </button>
          </div>
        </template>
        <template v-else>
          <div
            class="fp-help-tools flex shrink-0 flex-wrap gap-2 [&_input]:min-w-40 [&_input]:flex-1 [&_input]:rounded-lg [&_input]:border [&_input]:border-zinc-200 [&_input]:px-3 [&_input]:py-2"
          >
            <input
              v-model="search"
              :placeholder="t('ui.guide.search.placeholder')"
              :aria-label="t('ui.guide.search.label')"
            />
            <button
              type="button"
              @click="startTour"
            >
              <AppIcon
                name="play"
                :size="16"
              />
              {{ t('ui.guide.start') }}
            </button>
            <button
              type="button"
              @click="openSettings"
            >
              <AppIcon
                name="settings"
                :size="16"
              />
              {{ t('ui.guide.settings.short') }}
            </button>
          </div>
          <div class="fp-help-body min-h-0 flex-1 overflow-auto pr-2 pb-2">
            <article
              v-for="item in filteredHelp"
              :key="item.title"
              class="fp-help-topic border-b border-zinc-100 py-3 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5"
            >
              <h3>{{ item.title }}</h3>
              <ol>
                <li
                  v-for="(line, i) in item.lines"
                  :key="i"
                >
                  {{ line }}
                </li>
              </ol>
            </article>
            <p v-if="!filteredHelp.length">{{ t('ui.guide.no.results') }}</p>
          </div>
          <footer>
            <span>{{ t('ui.guide.shortcuts') }}</span>
            <button
              type="button"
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
<script setup>
import AppIcon from './AppIcon.vue';
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { t, localeState } from '../i18n/index.js';
import {
  editorPreferences,
  setRibbonShowLabels,
  setRenderStyle,
} from '../services/editorPreferences.js';
function toggleRibbonLabels(val) {
  setRibbonShowLabels(val);
}
function changeRenderStyle(style) {
  setRenderStyle(style);
}
const preferenceKey = 'floorplan:guide-enabled:v1';
const completedKey = 'floorplan:guide-seen:v1';
const tourOpen = ref(false),
  helpOpen = ref(false),
  settingsOpen = ref(false),
  autoGuide = ref(true),
  stepIndex = ref(0),
  currentRect = ref(null),
  search = ref('');
const steps = [
  {
    tab: 'home',
    selector: '.ribbon-tabs',
    titleKey: 'ui.guide.tour.1.title',
    descriptionKey: 'ui.guide.tour.1.description',
  },
  {
    tab: 'home',
    selector: '#homeLayoutType',
    titleKey: 'ui.guide.tour.2.title',
    descriptionKey: 'ui.guide.tour.2.description',
  },
  {
    tab: 'building',
    selector: '#houseSettings',
    titleKey: 'ui.guide.tour.3.title',
    descriptionKey: 'ui.guide.tour.3.description',
  },
  {
    tab: 'edit',
    selector: '[data-tool="wallDraw"]',
    titleKey: 'ui.guide.tour.4.title',
    descriptionKey: 'ui.guide.tour.4.description',
  },
  {
    tab: 'furniture',
    selector: '.lib',
    titleKey: 'ui.guide.tour.5.title',
    descriptionKey: 'ui.guide.tour.5.description',
  },
  {
    tab: 'furniture',
    selector: '#furnitureArrange',
    titleKey: 'ui.guide.tour.6.title',
    descriptionKey: 'ui.guide.tour.6.description',
  },
  {
    tab: 'furniture',
    selector: '#furnitureTransform',
    titleKey: 'ui.guide.tour.7.title',
    descriptionKey: 'ui.guide.tour.7.description',
  },
  {
    tab: 'building',
    selector: '[data-layer="smartSnap"]',
    titleKey: 'ui.guide.tour.8.title',
    descriptionKey: 'ui.guide.tour.8.description',
  },
  {
    tab: 'view',
    selector: '#viewSeg',
    titleKey: 'ui.guide.tour.9.title',
    descriptionKey: 'ui.guide.tour.9.description',
  },
  {
    tab: 'file',
    selector: '#exportJson',
    titleKey: 'ui.guide.tour.10.title',
    descriptionKey: 'ui.guide.tour.10.description',
  },
  {
    tab: 'home',
    selector: '.ribbon-help-button',
    titleKey: 'ui.guide.tour.11.title',
    descriptionKey: 'ui.guide.tour.11.description',
  },
];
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
    lines: item.lineKeys.map(t),
  }));
  return localized.filter((item) =>
    (item.title + ' ' + item.lines.join(' '))
      .toLowerCase()
      .includes(search.value.trim().toLowerCase()),
  );
});
let resizeObserver;
function savePreferences() {
  try {
    localStorage.setItem(preferenceKey, autoGuide.value ? '1' : '0');
  } catch {}
}
function closeDialogs() {
  helpOpen.value = false;
  settingsOpen.value = false;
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
function syncHighlight() {
  if (!tourOpen.value) return;
  const target = document.querySelector(step.value.selector);
  if (!target) {
    currentRect.value = null;
    return;
  }
  const r = target.getBoundingClientRect();
  currentRect.value =
    r.width > 0 && r.height > 0
      ? {
          left: Math.max(0, r.left - 5) + 'px',
          top: Math.max(0, r.top - 5) + 'px',
          width: r.width + 10 + 'px',
          height: r.height + 10 + 'px',
        }
      : null;
}
async function jumpToStep() {
  window.dispatchEvent(new CustomEvent('floorplan:tour-tab', { detail: step.value.tab }));
  await nextTick();
  requestAnimationFrame(syncHighlight);
}
function startTour() {
  closeDialogs();
  stepIndex.value = 0;
  tourOpen.value = true;
  jumpToStep();
}
function closeTour() {
  tourOpen.value = false;
  currentRect.value = null;
  try {
    localStorage.setItem(completedKey, '1');
  } catch {}
}
function changeStep(delta) {
  if (delta > 0 && stepIndex.value === steps.length - 1) {
    closeTour();
    return;
  }
  stepIndex.value = Math.max(0, Math.min(steps.length - 1, stepIndex.value + delta));
  jumpToStep();
}
function keydown(e) {
  if (e.key === 'Escape') {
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
