<template>
  <CollapsiblePanel
    side="right"
    :title="$t('ui.furniture.properties')"
    section-selector="#panel > section:has(h3), #panel > .section:has(h3)"
    :section-icons="['sliders', 'palette', 'layers', 'ruler', 'command']"
    flyout-class="[&_section:not([data-panel-active])]:hidden [&_.section:not([data-panel-active])]:hidden [&_[data-panel-active]>h3]:hidden [&_[data-panel-active]]:border-0"
  >
    <div
      id="panel"
      class="[&_.section]:p-4 [&_h3]:mb-3 [&_h3]:text-sm [&_h3]:font-semibold [&_h3_small]:ml-1 [&_h3_small]:font-normal [&_h3_small]:text-zinc-500 [&_kbd]:rounded [&_kbd]:border [&_kbd]:border-zinc-200 [&_kbd]:bg-zinc-50 [&_kbd]:px-1 [&_section]:border-b [&_section]:border-zinc-100 [&_section]:p-4 [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_table]:tabular-nums [&_td]:border-b [&_td]:border-dashed [&_td]:border-zinc-100 [&_td]:py-1.5"
    ></div>
  </CollapsiblePanel>
</template>
<script setup>
import CollapsiblePanel from './CollapsiblePanel.vue';
</script>
