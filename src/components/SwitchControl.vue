<template>
  <span class="relative inline-flex shrink-0">
    <input
      v-model="checked"
      type="checkbox"
      role="switch"
      class="peer absolute inset-0 z-10 m-0 h-full! w-full! cursor-pointer opacity-0 disabled:cursor-default"
      v-bind="$attrs"
    />
    <span
      aria-hidden="true"
      class="pointer-events-none relative rounded-full bg-rule transition-colors peer-checked:bg-accent-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-600 peer-disabled:opacity-40 after:absolute after:start-0.5 after:top-0.5 after:rounded-full after:bg-paper after:shadow-sm after:transition-transform"
      :class="
        small
          ? 'h-4 w-7 after:size-3 peer-checked:after:translate-x-3 rtl:peer-checked:after:-translate-x-3'
          : 'h-5 w-9 after:size-4 peer-checked:after:translate-x-4 rtl:peer-checked:after:-translate-x-4'
      "
    ></span>
  </span>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });
defineProps({ small: Boolean });
const checked = defineModel({ type: Boolean, required: true });
</script>
