<template>
  <div
    ref="root"
    class="relative"
  >
    <button
      ref="trigger"
      type="button"
      :data-icon="icon"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="panelId"
      :class="[
        showLabel ? btnClass : btnIconClass,
        open && 'bg-ink/[0.05] text-ink',
        collapse && collapseClasses[collapse]?.button,
        triggerClass,
      ]"
      @click="toggle"
    >
      <AppIcon
        :name="icon"
        :size="16"
      />
      <span
        v-if="showLabel"
        class="min-w-0 truncate"
        :class="collapse ? collapseClasses[collapse]?.label : labelClass"
      >
        {{ label }}
      </span>
      <AppIcon
        v-if="showLabel"
        name="chevron-down"
        :size="14"
        class="-mr-1 text-faint"
        :class="collapse ? collapseClasses[collapse]?.label : labelClass"
      />
    </button>
    <Teleport to="body">
      <div
        v-show="open"
        :id="panelId"
        ref="panel"
        role="group"
        data-layer="popover"
        :aria-label="label"
        :style="floatingStyles"
        :class="[
          floatingClass,
          layer.popover,
          'flex max-h-[calc(100dvh-80px)] flex-col overflow-y-auto overscroll-contain p-1.5',
          panelClass,
        ]"
        @click="selected"
        @keydown="panelKeydown"
      >
        <slot />
      </div>
    </Teleport>
  </div>
</template>
<script setup lang="ts">
import type { Placement } from '@floating-ui/vue';
import { nextTick, onMounted, onUnmounted, ref, useId } from 'vue';
import type { PropType } from 'vue';
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/vue';
import AppIcon from './AppIcon.vue';
import { btnClass, btnIconClass, collapse as collapseClasses, floatingClass, layer } from './ui.ts';

const props = defineProps({
  name: { type: String, required: true },
  icon: { type: String, required: true },
  label: { type: String, required: true },
  showLabel: { type: Boolean, default: false },
  placement: { type: String as PropType<Placement>, default: 'bottom-end' },
  closeOnSelect: { type: Boolean, default: false },
  triggerClass: { type: String, default: '' },
  panelClass: { type: String, default: 'w-60' },
  collapse: { type: String, default: undefined },
  labelClass: { type: String, default: 'max-lg:hidden' },
});
const root = ref<HTMLElement | null>(null),
  trigger = ref<HTMLElement | null>(null),
  panel = ref<HTMLElement | null>(null),
  open = ref(false);
const panelId = useId();
const { floatingStyles } = useFloating(trigger, panel, {
  placement: props.placement,
  strategy: 'fixed',
  middleware: [
    offset(6),
    flip({ padding: 8 }),
    shift({ padding: 8 }),
    size({
      padding: 8,
      apply({ availableHeight, availableWidth, elements }) {
        elements.floating.style.maxHeight = `${Math.max(160, availableHeight)}px`;
        elements.floating.style.maxWidth = `${availableWidth}px`;
      },
    }),
  ],
  whileElementsMounted: autoUpdate,
});
const focusable = () =>
  [
    ...(panel.value?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), select, input, a[href]',
    ) || []),
  ].filter((element) => element.getClientRects().length);
function toggle(event: MouseEvent): void {
  open.value = !open.value;
  if (open.value && event?.detail === 0) nextTick(() => focusable()[0]?.focus());
}
function selected(event: MouseEvent): void {
  if (!props.closeOnSelect || !(event.target as Element).closest('.btn:not(:disabled)')) return;
  open.value = false;
  if (event.detail === 0) trigger.value?.focus();
}
function panelKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Tab') return;
  const items = focusable();
  const edge = event.shiftKey ? items[0] : items.at(-1);
  if (document.activeElement !== edge) return;
  event.preventDefault();
  open.value = false;
  trigger.value?.focus();
}
let hiddenObserver: ResizeObserver | undefined;
function outside(event: PointerEvent): void {
  if ((event.target as Element).closest?.('[role="listbox"]')) return;
  if (
    open.value &&
    !root.value?.contains(event.target as Node) &&
    !panel.value?.contains(event.target as Node)
  )
    open.value = false;
}
function keydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !open.value || document.querySelector('[role="listbox"]')) return;
  open.value = false;
  trigger.value?.focus();
}
function tour(event: Event): void {
  open.value = (event as CustomEvent).detail === props.name;
}
onMounted(() => {
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keydown);
  window.addEventListener('floorplan:tour-tab', tour);
  hiddenObserver = new ResizeObserver(() => {
    if (open.value && !trigger.value?.getClientRects().length) open.value = false;
  });
  hiddenObserver.observe(trigger.value as HTMLElement);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', keydown);
  window.removeEventListener('floorplan:tour-tab', tour);
  hiddenObserver?.disconnect();
});
</script>
