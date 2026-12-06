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
      :class="[showLabel ? btnClass : btnIconClass, open && 'bg-ink/[0.05] text-ink', triggerClass]"
      @click="toggle"
    >
      <AppIcon
        :name="icon"
        :size="16"
      />
      <span
        v-if="showLabel"
        class="max-lg:hidden"
      >
        {{ label }}
      </span>
      <AppIcon
        v-if="showLabel"
        name="chevron-down"
        :size="14"
        class="-mr-1 text-faint max-lg:hidden"
      />
    </button>
    <Teleport to="body">
      <div
        v-show="open"
        :id="panelId"
        ref="panel"
        role="group"
        :aria-label="label"
        :style="floatingStyles"
        :class="[
          floatingClass,
          'z-50 flex max-h-[calc(100dvh-80px)] flex-col overflow-y-auto p-1.5',
          panelClass,
        ]"
        @click="selected"
      >
        <slot />
      </div>
    </Teleport>
  </div>
</template>
<script setup>
import { onMounted, onUnmounted, ref, useId } from 'vue';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue';
import AppIcon from './AppIcon.vue';
import { btnClass, btnIconClass, floatingClass } from './ui.js';

const props = defineProps({
  name: { type: String, required: true },
  icon: { type: String, required: true },
  label: { type: String, required: true },
  showLabel: { type: Boolean, default: false },
  placement: { type: String, default: 'bottom-end' },
  closeOnSelect: { type: Boolean, default: false },
  triggerClass: { type: String, default: '' },
  panelClass: { type: String, default: 'w-60' },
});
const root = ref(null),
  trigger = ref(null),
  panel = ref(null),
  open = ref(false);
const panelId = useId();
const { floatingStyles } = useFloating(trigger, panel, {
  placement: props.placement,
  strategy: 'fixed',
  middleware: [offset(6), flip(), shift({ padding: 8 })],
  whileElementsMounted: autoUpdate,
});
function toggle() {
  open.value = !open.value;
}
function selected(event) {
  if (props.closeOnSelect && event.target.closest('.btn:not(:disabled)')) open.value = false;
}
function outside(event) {
  if (open.value && !root.value?.contains(event.target) && !panel.value?.contains(event.target))
    open.value = false;
}
function keydown(event) {
  if (event.key !== 'Escape' || !open.value) return;
  open.value = false;
  trigger.value?.focus();
}
function tour(event) {
  open.value = event.detail === props.name;
}
onMounted(() => {
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keydown);
  window.addEventListener('floorplan:tour-tab', tour);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', keydown);
  window.removeEventListener('floorplan:tour-tab', tour);
});
</script>
