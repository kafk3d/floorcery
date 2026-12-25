<template>
  <p
    class="m-0 flex items-start gap-2 rounded-lg bg-sheet px-3 py-2 text-[12px] leading-snug text-mute"
  >
    <AppIcon
      name="plug"
      :size="14"
      class="mt-px shrink-0"
    />
    <span>
      {{ $t('ui.insights.agent.hint') }}
      <a
        href="/agents/"
        target="_blank"
        rel="noopener"
        class="text-accent-700 underline underline-offset-2"
      >
        {{ $t('ui.insights.agent.guide') }}
      </a>
    </span>
  </p>
</template>
<script setup lang="ts">
import AppIcon from './AppIcon.vue';
</script>
