<template>
  <svg
    v-if="logo"
    :viewBox="logo.viewBox"
    preserveAspectRatio="xMidYMid meet"
    fill="currentColor"
    aria-hidden="true"
    class="shrink-0"
  >
    <path :d="logo.path" />
  </svg>
</template>
<script setup>
import { computed } from 'vue';
import { brandLogos } from '../data/brandLogos.js';
const props = defineProps({ brand: { type: String, required: true } });
const logo = computed(() => brandLogos[props.brand]);
</script>
