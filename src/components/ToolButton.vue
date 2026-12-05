<template>
  <button
    type="button"
    :data-icon="icon"
    :data-tooltip-placement="tooltip"
    :class="classes[variant]"
  >
    <AppIcon
      :name="icon"
      :size="16"
    />
    <span
      class="ribbon-button-text"
      :class="labelClasses[variant]"
    >
      <slot />
    </span>
    <span
      v-if="variant === 'toggle'"
      aria-hidden="true"
      class="relative ml-auto h-4 w-7 shrink-0 rounded-full bg-rule transition-colors in-[.on]:bg-studio-600"
    >
      <span
        class="absolute top-0.5 left-0.5 size-3 rounded-full bg-paper shadow-sm transition-transform in-[.on]:translate-x-3"
      ></span>
    </span>
  </button>
</template>
<script setup>
import AppIcon from './AppIcon.vue';
import { btnClass, btnIconClass, btnRowClass, btnToggleClass } from './ui.js';
defineProps({
  icon: { type: String, required: true },
  variant: { type: String, default: 'label' },
  tooltip: { type: String, default: undefined },
});
const classes = {
  label: btnClass,
  icon: btnIconClass,
  row: btnRowClass,
  toggle: btnToggleClass,
};
const labelClasses = {
  label: 'text-[13px]',
  icon: 'sr-only',
  row: 'min-w-0 flex-1 truncate text-left',
  toggle: 'min-w-0 flex-1 truncate text-left',
};
</script>
