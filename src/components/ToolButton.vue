<template>
  <button
    type="button"
    :data-icon="icon"
    class="btn inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-transparent bg-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 max-xl:px-2 pointer-coarse:min-h-11 [&.danger]:text-red-600 [&.is-active]:bg-studio-50 [&.is-active]:text-studio-700 [&.on]:border-studio-100 [&.on]:bg-studio-50 [&.on]:text-studio-700"
  >
    <AppIcon :name="icon" />
    <span class="ribbon-button-text text-[13px] max-xl:hidden"><slot /></span>
  </button>
</template>
<script setup>
import AppIcon from './AppIcon.vue';
defineProps({ icon: { type: String, required: true } });
</script>
