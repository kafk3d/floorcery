<template>
  <span
    v-if="markup"
    class="inline-flex shrink-0 items-center"
    v-html="markup"
  ></span>
</template>
<script setup>
import { computed } from 'vue';
import { brandLogoMarkup } from '../data/brandLogos.js';
const props = defineProps({ brand: { type: String, required: true } });
const markup = computed(() => brandLogoMarkup(props.brand, 'block h-full w-full', 'xMidYMid'));
</script>
