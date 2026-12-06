<template>
  <div class="mt-2 grid grid-cols-6 gap-1.5">
    <button
      v-for="preset in paintPresets"
      :key="preset.id"
      type="button"
      class="size-8! rounded-md! border border-line bg-(--swatch)! p-0! ring-offset-2 ring-offset-paper focus-visible:ring-2 focus-visible:ring-studio-600"
      :class="modelValue === preset.color ? 'ring-2 ring-studio-600' : ''"
      :style="{ '--swatch': preset.color }"
      :aria-label="$t(preset.labelKey)"
      :title="$t(preset.labelKey)"
      :aria-pressed="modelValue === preset.color"
      @click="$emit('update:modelValue', preset.color)"
    ></button>
  </div>
</template>
<script setup>
import paintPresets from '../data/paintPresets.json';
defineProps({ modelValue: { type: String, required: true } });
defineEmits(['update:modelValue']);
</script>
