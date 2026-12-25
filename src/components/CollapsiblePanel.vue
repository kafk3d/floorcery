<template>
  <aside
    ref="aside"
    class="relative row-start-2 flex min-h-0 w-full min-w-0 flex-col border-line bg-paper max-[1100px]:z-40"
    data-layer="sidebar"
    :class="[
      side === 'left' ? 'lib col-start-1 border-r' : 'right col-start-3 border-l',
      !collapsed && 'open max-[1100px]:w-[min(320px,calc(100vw-64px))] max-[1100px]:shadow-float',
      side === 'left' ? 'justify-self-start' : 'justify-self-end',
    ]"
    :aria-label="title"
    :data-collapsed="collapsed"
  >
    <div
      v-show="!collapsed"
      class="panel-heading flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line pr-1.5 pl-4"
    >
      <h2 class="m-0 truncate text-[13px] font-semibold tracking-tight">{{ title }}</h2>
      <button
        type="button"
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink"
        :aria-label="collapseLabel"
        aria-expanded="true"
        :aria-controls="contentId"
        @click="collapse"
      >
        <AppIcon
          :name="side === 'left' ? 'chevrons-left' : 'chevrons-right'"
          :size="17"
        />
      </button>
    </div>
    <div
      v-show="collapsed"
      class="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto py-2"
      role="toolbar"
      aria-orientation="vertical"
      :aria-label="title"
    >
      <button
        type="button"
        class="mb-1 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink"
        :aria-label="expandLabel"
        aria-expanded="false"
        :aria-controls="contentId"
        @click="expand"
      >
        <AppIcon
          :name="side === 'left' ? 'chevrons-right' : 'chevrons-left'"
          :size="17"
        />
      </button>
      <div class="mb-1 h-px w-5 shrink-0 bg-line"></div>
      <button
        v-for="(section, index) in sections"
        :key="index"
        type="button"
        data-tooltip-disabled
        class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-mute transition-colors hover:bg-ink/[0.05] hover:text-ink aria-expanded:bg-accent-50 aria-expanded:text-accent-700"
        :aria-label="section.label"
        :aria-expanded="flyoutOpen && activeIndex === index"
        :aria-controls="flyoutId"
        @pointerenter="hover($event, index)"
        @pointerleave="scheduleClose"
        @focus="show($event.currentTarget, index)"
        @blur="scheduleClose"
        @click="show($event.currentTarget, index)"
        @keydown="enterSection($event, index)"
      >
        <BrandLogo
          v-if="section.brand"
          :brand="section.brand"
          class="h-3.5 w-7"
        />
        <AppIcon
          v-else
          :name="section.icon"
          :size="19"
        />
      </button>
    </div>
    <Teleport to="body">
      <div
        v-show="flyoutOpen"
        :id="flyoutId"
        data-panel-flyout
        ref="floating"
        :style="floatingStyles"
        data-layer="popover"
        class="z-[60] flex max-h-[min(640px,calc(100dvh-24px))] w-[min(320px,calc(100vw-64px))] flex-col overflow-hidden rounded-xl border border-line bg-paper shadow-float"
        role="region"
        tabindex="-1"
        :aria-label="activeSection?.label || title"
        @pointerenter="cancelClose"
        @pointerleave="scheduleClose"
        @focusin="cancelClose"
        @focusout="scheduleClose"
      >
        <div class="flex h-11 shrink-0 items-center gap-2 border-b border-line pr-1.5 pl-4">
          <BrandLogo
            v-if="activeSection?.brand"
            :brand="activeSection.brand"
            class="h-3.5 w-10 text-faint"
          />
          <AppIcon
            v-else
            :name="activeSection?.icon || 'box'"
            :size="16"
            class="text-faint"
          />
          <h2 class="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight">
            {{ activeSection?.label }}
          </h2>
          <button
            type="button"
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink"
            :aria-label="expandLabel"
            @click="expand"
          >
            <AppIcon
              :name="side === 'left' ? 'panel-left' : 'panel-right'"
              :size="17"
            />
          </button>
        </div>
        <div
          ref="flyoutHost"
          class="min-h-0 overflow-y-auto overscroll-contain"
        ></div>
      </div>
    </Teleport>
    <Teleport
      :to="flyoutHost || 'body'"
      :disabled="!flyoutOpen"
    >
      <div
        v-show="!collapsed || flyoutOpen"
        :id="contentId"
        ref="content"
        class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        :class="flyoutOpen && flyoutClass"
      >
        <slot :floating="flyoutOpen" />
      </div>
    </Teleport>
    <PanelResize
      v-show="!collapsed"
      :side="side"
    />
  </aside>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, useId, watch } from 'vue';
import type { PropType } from 'vue';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue';
import { t } from '../i18n/index.ts';
import {
  claimSurface,
  isPanelCollapsed,
  setPanelOpen,
  sidebarState,
} from '../stores/sidebarState.ts';
import type { PanelSide } from '../stores/sidebarState.ts';
import AppIcon from './AppIcon.vue';
import BrandLogo from './BrandLogo.vue';
import { brandLogos } from '../data/brandLogos.ts';
import PanelResize from './PanelResize.vue';

type PanelSection = {
  element: HTMLElement & { open?: boolean };
  icon: string;
  brand: string | null;
  label: string;
};

const props = defineProps({
  side: { type: String as PropType<PanelSide>, required: true },
  title: { type: String, required: true },
  sectionSelector: { type: String, required: true },
  labelSelector: { type: String, default: 'h3' },
  sectionIcons: { type: Array as PropType<string[]>, default: () => [] },
  flyoutClass: { type: String, default: '' },
});
const aside = ref<HTMLElement | null>(null),
  content = ref<HTMLElement | null>(null),
  floating = ref<HTMLElement | null>(null),
  flyoutHost = ref<HTMLElement | null>(null);
const reference = shallowRef<HTMLElement | null>(null),
  sections = shallowRef<PanelSection[]>([]),
  activeIndex = ref<number | null>(null);
const collapsed = computed(() => isPanelCollapsed(props.side));
const activeSection = computed(() => sections.value[activeIndex.value as number]);
const flyoutOpen = computed(() => collapsed.value && !!activeSection.value);
const contentId = useId(),
  flyoutId = useId();
const expandLabel = computed(() =>
  t(props.side === 'left' ? 'ui.ribbon.title.library.show' : 'ui.ribbon.title.properties.show'),
);
const collapseLabel = computed(() =>
  t(props.side === 'left' ? 'ui.ribbon.title.library.hide' : 'ui.ribbon.title.properties.hide'),
);
const { floatingStyles, update } = useFloating(reference, floating, {
  placement: props.side === 'left' ? 'right-start' : 'left-start',
  strategy: 'fixed',
  middleware: [offset(8), flip(), shift({ padding: 12 })],
});
const originalStates = new Map<HTMLElement, { open?: boolean; hidden: HTMLElement['hidden'] }>();
let timer: ReturnType<typeof setTimeout> | undefined,
  observer: MutationObserver | undefined,
  cleanup: (() => void) | undefined;

function cancelClose(): void {
  clearTimeout(timer);
}
function close(): void {
  cancelClose();
  activeIndex.value = null;
}
function scheduleClose(event?: Event & { pointerType?: string }): void {
  if (event?.pointerType === 'touch') return;
  cancelClose();
  timer = setTimeout(() => {
    if (
      floating.value?.contains(document.activeElement) ||
      floating.value?.matches(':hover') ||
      reference.value?.matches(':hover')
    )
      return;
    close();
  }, 180);
}
function show(button: EventTarget | null, index: number): void {
  cancelClose();
  reference.value = button as HTMLElement | null;
  activeIndex.value = index;
  if (sidebarState.narrow || matchMedia('(pointer: coarse)').matches)
    claimSurface(`${props.side}-flyout`);
}
watch(
  () => sidebarState.surface,
  (surface) => {
    if (surface !== `${props.side}-flyout` && activeIndex.value !== null) close();
  },
);
function hover(event: PointerEvent, index: number): void {
  if (event.pointerType !== 'touch') show(event.currentTarget as HTMLElement, index);
}
async function enterSection(event: KeyboardEvent, index: number): Promise<void> {
  if (!['Enter', ' ', props.side === 'left' ? 'ArrowRight' : 'ArrowLeft'].includes(event.key))
    return;
  event.preventDefault();
  show(event.currentTarget as HTMLElement, index);
  await nextTick();
  const firstControl = activeSection.value?.element.querySelector(
    'input,select,button,[tabindex="0"]',
  );
  ((firstControl as HTMLElement | null) || floating.value)?.focus();
}
async function expand(): Promise<void> {
  close();
  setPanelOpen(props.side, true);
  await nextTick();
  (aside.value?.querySelector('.panel-heading button') as HTMLElement | null | undefined)?.focus();
}
async function collapse(): Promise<void> {
  setPanelOpen(props.side, false);
  await nextTick();
  (
    aside.value?.querySelector('[role="toolbar"] > button') as HTMLElement | null | undefined
  )?.focus();
}
function refreshSections(): void {
  const previousActive = activeSection.value;
  const activeElement = previousActive?.element;
  const found: PanelSection[] = [
    ...(content.value as HTMLElement).querySelectorAll<PanelSection['element']>(
      props.sectionSelector,
    ),
  ]
    .filter((element) => !element.hidden)
    .map((element, index) => {
      const heading = element.querySelector<HTMLElement>(props.labelSelector)?.cloneNode(true) as
        | HTMLElement
        | undefined;
      heading?.querySelectorAll('small, [data-copy-id]').forEach((node) => node.remove());
      return {
        element,
        icon:
          element.dataset.icon ||
          props.sectionIcons[(element.dataset.sectionIndex ?? index) as number] ||
          'box',
        brand: brandLogos[element.dataset.brand as string]
          ? (element.dataset.brand as string)
          : null,
        label: heading?.textContent!.replace(/\s+/g, ' ').trim() || props.title,
      };
    });
  if (
    found.length === sections.value.length &&
    found.every(
      (section, index) =>
        section.element === sections.value[index].element &&
        section.label === sections.value[index].label &&
        section.brand === sections.value[index].brand &&
        section.icon === sections.value[index].icon,
    )
  )
    return;
  sections.value = found;
  if (activeElement) {
    const index = found.findIndex(
      (section) =>
        section.element === activeElement ||
        (!activeElement.isConnected && section.label === previousActive!.label),
    );
    if (index < 0) close();
    else activeIndex.value = index;
  }
}
function focusSection(): void {
  for (const { element } of sections.value) {
    if (!originalStates.has(element))
      originalStates.set(element, { open: element.open, hidden: element.hidden });
    element.toggleAttribute('data-panel-active', element === activeSection.value?.element);
    if (element === activeSection.value?.element) {
      element.hidden = false;
      if (element instanceof HTMLDetailsElement) element.open = true;
      element.dispatchEvent(
        new CustomEvent('floorplan:panel-section-activated', { bubbles: true }),
      );
    }
  }
  if (content.value) content.value.scrollTop = 0;
}
function restoreSections(): void {
  for (const [element, state] of originalStates) {
    element.removeAttribute('data-panel-active');
    element.hidden = state.hidden;
    if (element instanceof HTMLDetailsElement) element.open = state.open as boolean;
  }
  originalStates.clear();
}
function outside(event: PointerEvent): void {
  if (
    !aside.value?.contains(event.target as Node) &&
    !floating.value?.contains(event.target as Node)
  )
    close();
}
function keydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !flyoutOpen.value || document.querySelector('[role="listbox"]'))
    return;
  event.preventDefault();
  event.stopPropagation();
  if (floating.value?.contains(document.activeElement)) reference.value?.focus();
  close();
}
watch(collapsed, close);
watch([activeSection, flyoutOpen], async () => {
  cleanup?.();
  if (flyoutOpen.value) {
    focusSection();
    await nextTick();
    if (flyoutOpen.value && reference.value && floating.value)
      cleanup = autoUpdate(reference.value, floating.value, update);
  } else restoreSections();
});
onMounted(() => {
  observer = new MutationObserver(refreshSections);
  observer.observe(content.value as HTMLElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  refreshSections();
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keydown, true);
});
onUnmounted(() => {
  cancelClose();
  cleanup?.();
  observer?.disconnect();
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', keydown, true);
});
</script>
