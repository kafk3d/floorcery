<template>
  <fieldset class="m-0 min-w-0 border-0 p-0">
    <legend class="mb-1.5 px-0 text-[11px] font-medium text-mute">{{ label }}</legend>
    <div
      class="grid min-w-0 gap-1 rounded-xl bg-ink/[0.045] p-1"
      :class="items.length === 4 ? 'grid-cols-2' : 'grid-cols-3'"
    >
      <label
        v-for="item in items"
        :key="item.value"
        :title="$t(item.label)"
        class="relative flex! min-h-9 min-w-0 cursor-pointer flex-row! items-center justify-center gap-1.5! rounded-[8px] border border-transparent px-1.5 py-1 text-center text-[11px]! leading-tight transition-colors hover:text-ink has-checked:border-line has-checked:bg-paper has-checked:text-accent-700! has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-accent-600 @max-[250px]/materials:flex-col! @max-[250px]/materials:gap-0.5! @max-[250px]/materials:px-0.5 pointer-coarse:min-h-10"
      >
        <input
          v-model="value"
          type="radio"
          :name="name"
          :value="item.value"
          class="sr-only"
        />
        <AppIcon
          :name="item.icon"
          :size="14"
        />
        <span class="max-w-full truncate">{{ $t(item.label) }}</span>
      </label>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import { useId } from 'vue';
import type { PropType } from 'vue';
import AppIcon from './AppIcon.vue';
type ChoiceItem = { value: string; label: string; icon: string };
defineProps({
  label: { type: String, required: true },
  items: { type: Array as PropType<ChoiceItem[]>, required: true },
});
const value = defineModel({ type: String, required: true });
const name = useId();
</script>
