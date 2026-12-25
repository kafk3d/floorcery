<template>
  <div class="grid grid-cols-6 gap-1.5">
    <button
      v-for="preset in paintPresets"
      :key="preset.id"
      type="button"
      class="h-7 w-full rounded-md border border-ink/15 bg-(--swatch) ring-offset-1 ring-offset-paper focus-visible:ring-2 focus-visible:ring-accent-600"
      :class="modelValue === preset.color ? 'ring-2 ring-accent-600' : ''"
      :style="{ '--swatch': preset.color }"
      :aria-label="t(preset.labelKey)"
      :title="t(preset.labelKey)"
      :aria-pressed="modelValue === preset.color"
      @click="$emit('update:modelValue', preset.color)"
    ></button>
  </div>
</template>
<script setup lang="ts">
import { t } from '../i18n/index.ts';
import paintPresets from '../data/paintPresets.json';
defineProps({ modelValue: { type: String, required: true } });
defineEmits(['update:modelValue']);
</script>
