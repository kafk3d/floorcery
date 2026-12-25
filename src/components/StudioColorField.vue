<template>
  <button
    ref="trigger"
    type="button"
    class="grid h-auto! min-h-13 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 rounded-xl! px-2! py-1.5 text-start focus-visible:ring-2 focus-visible:ring-accent-600 aria-disabled:cursor-default aria-disabled:opacity-45"
    :aria-label="label"
    aria-haspopup="dialog"
    data-allow-wrap
    :aria-disabled="disabled || undefined"
    :aria-expanded="picking"
    @click="open"
  >
    <span
      class="size-8 rounded-md bg-(--swatch) ring-1 ring-ink/15 ring-inset"
      :style="{ '--swatch': color }"
    ></span>
    <span class="grid min-w-0 gap-0.5">
      <span class="truncate text-[11px] font-medium text-ink">{{ label }}</span>
      <span
        dir="ltr"
        class="text-start font-mono text-[10px] text-mute uppercase"
      >
        {{ color }}
      </span>
    </span>
    <AppIcon
      name="chevron-down"
      :size="13"
      class="text-faint"
    />
  </button>
  <ColorPicker
    v-model:open="picking"
    :anchor="trigger"
    :label="label"
    :color="color"
    @save="$emit('save', $event)"
  />
</template>

<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from './AppIcon.vue';
import ColorPicker from './ColorPicker.vue';

const props = defineProps({
  label: { type: String, required: true },
  color: { type: String, required: true },
  disabled: Boolean,
});
defineEmits(['save']);
const trigger = ref<HTMLButtonElement | null>(null),
  picking = ref(false);
function open() {
  if (!props.disabled) picking.value = !picking.value;
}
</script>
