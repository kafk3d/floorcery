<template>
  <CollapsiblePanel
    side="right"
    :title="$t('ui.properties')"
    section-selector="#panel > section:has(h3), #panel > .section:has(h3), [data-notes-section]:has(h3)"
    :section-icons="['sliders', 'palette', 'layers', 'ruler', 'command']"
    flyout-class="[&_section:not([data-panel-active])]:hidden [&_.section:not([data-panel-active])]:hidden [&_[data-panel-active]>h3]:hidden [&_[data-panel-active]]:border-0"
  >
    <div
      id="panel"
      class="[&_.section]:border-b [&_.section]:border-line [&_.section]:p-4 [&_h3]:mb-3 [&_h3]:flex [&_h3]:flex-wrap [&_h3]:items-baseline [&_h3]:gap-x-2 [&_h3]:font-mono [&_h3]:text-[10.5px] [&_h3]:font-normal [&_h3]:tracking-wide [&_h3]:text-faint [&_h3]:uppercase [&_h3_small]:font-sans [&_h3_small]:text-[11px] [&_h3_small]:tracking-normal [&_h3_small]:text-faint [&_h3_small]:normal-case [&_kbd]:rounded [&_kbd]:border [&_kbd]:border-line [&_kbd]:bg-sheet [&_kbd]:px-1 [&_kbd]:font-mono [&_kbd]:text-[11px] [&_kbd]:text-graphite [&_section]:border-b [&_section]:border-line [&_section]:p-4 [&_table]:w-full [&_table]:border-collapse [&_table]:text-[12.5px] [&_table]:text-graphite [&_td]:border-b [&_td]:border-line/70 [&_td]:py-1.5 [&_td.r]:pl-2 [&_td.r]:text-right [&_td.r]:font-mono [&_td.r]:text-[12px] [&_td.r]:whitespace-nowrap [&_td.r]:text-ink [&_td.r]:tabular-nums [&_tr.click:hover]:bg-sheet [&_tr:last-child_td]:border-b-0"
    ></div>
    <NotesSection />
  </CollapsiblePanel>
</template>
<script setup lang="ts">
import CollapsiblePanel from './CollapsiblePanel.vue';
import NotesSection from './NotesSection.vue';
</script>
