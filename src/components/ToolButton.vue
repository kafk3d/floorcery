<template>
  <button
    type="button"
    :data-icon="icon"
    :data-tooltip-placement="tooltip"
    :class="[classes[variant], collapse && collapseClasses[collapse]?.button]"
  >
    <AppIcon
      :name="icon"
      :size="16"
    />
    <span
      class="ribbon-button-text"
      :class="[labelClasses[variant], collapse && collapseClasses[collapse]?.label]"
    >
      <slot />
    </span>
    <span
      v-if="variant === 'toggle'"
      aria-hidden="true"
      class="relative ml-auto h-4 w-7 shrink-0 rounded-full bg-rule transition-colors in-[.on]:bg-accent-600"
    >
      <span
        class="absolute top-0.5 left-0.5 size-3 rounded-full bg-paper shadow-sm transition-transform in-[.on]:translate-x-3"
      ></span>
    </span>
  </button>
</template>
<script setup lang="ts">
import AppIcon from './AppIcon.vue';
import {
  btnClass,
  btnGhostClass,
  btnIconClass,
  btnOutlineClass,
  btnRowClass,
  btnToggleClass,
  collapse as collapseClasses,
} from './ui.ts';
defineProps({
  icon: { type: String, required: true },
  variant: { type: String, default: 'label' },
  tooltip: { type: String, default: undefined },
  collapse: { type: String, default: undefined },
});
const classes: Record<string, string> = {
  label: btnClass,
  outline: btnOutlineClass,
  ghost: btnGhostClass,
  icon: btnIconClass,
  row: btnRowClass,
  toggle: btnToggleClass,
};
const labelClasses: Record<string, string> = {
  label: 'min-w-0 truncate text-[13px]',
  outline: 'min-w-0 truncate text-[13px]',
  ghost: 'min-w-0 truncate',
  icon: 'sr-only',
  row: 'min-w-0 flex-1 truncate text-left',
  toggle: 'min-w-0 flex-1 truncate text-left',
};
</script>
