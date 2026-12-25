<template>
  <button
    ref="trigger"
    type="button"
    class="flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-line bg-paper ps-1 pe-2 text-start transition-colors hover:border-rule disabled:opacity-45 aria-expanded:border-accent-600 pointer-coarse:h-10"
    :aria-label="`${label}: ${color}`"
    aria-haspopup="dialog"
    :aria-expanded="picking"
    :disabled="disabled"
    data-vue-ui
    @click="picking = !picking"
  >
    <span
      class="size-6 shrink-0 rounded-md bg-(--swatch) ring-1 ring-ink/15 ring-inset"
      :style="{ '--swatch': color }"
      aria-hidden="true"
    ></span>
    <span
      dir="ltr"
      class="min-w-0 flex-1 truncate text-start font-mono text-[12px] text-ink uppercase"
    >
      {{ color }}
    </span>
    <AppIcon
      name="chevron-down"
      :size="13"
      class="shrink-0 text-faint"
    />
  </button>
  <ColorPicker
    v-model:open="picking"
    :anchor="trigger"
    :label="label"
    :color="color"
    :palette="palette"
    @save="$emit('save', $event)"
  />
</template>
<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from './AppIcon.vue';
import ColorPicker from './ColorPicker.vue';

defineProps({
  label: { type: String, required: true },
  color: { type: String, required: true },
  palette: Boolean,
  disabled: Boolean,
});
defineEmits(['save']);
const trigger = ref<HTMLButtonElement | null>(null),
  picking = ref(false);
</script>
