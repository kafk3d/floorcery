<template>
  <CollapsiblePanel
    side="left"
    :title="$t('ui.furniture.library')"
    section-selector="#lib > .lib-accordion"
    label-selector=".lib-accordion-title"
    :section-icons="[
      'bed',
      'sofa',
      'kitchen',
      'bath',
      'fridge',
      'book',
      'wall',
      'window',
      'door',
      'fence',
      'house',
      'box',
    ]"
    flyout-class="[&_.lib-accordion:not([data-panel-active])]:hidden [&_.lib-accordion>summary]:hidden [&_.lib-grid]:grid-cols-2 [&_.f5-manager-btn]:hidden [&_.hint]:hidden"
  >
    <template #default="{ floating }">
      <label
        v-show="!floating"
        class="library-search relative mx-3 my-3 flex items-center [&_.app-icon]:absolute [&_.app-icon]:left-3 [&_.app-icon]:text-zinc-400 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-zinc-200 [&_input]:bg-zinc-50 [&_input]:py-2 [&_input]:pr-3 [&_input]:pl-9 [&_input]:text-sm"
      >
        <AppIcon
          name="search"
          :size="16"
        />
        <input
          v-model="query"
          type="search"
          :placeholder="$t('ui.editor.search.furniture')"
          :aria-label="$t('ui.editor.search.furniture.hbn0yi')"
        />
      </label>
      <p
        v-if="noResults"
        class="px-4 text-sm text-zinc-500"
        role="status"
      >
        {{ $t('ui.editor.no.furniture.matches.query', { query }) }}
      </p>
      <div
        id="lib3d"
        v-show="!floating"
        class="only3d not-in-[body.m3d]:hidden!"
      >
        <h4 data-en="Rooms · click to fly there">{{ $t('ui.editor.rooms.select.to.focus') }}</h4>
        <div
          id="roomList"
          class="grid grid-cols-2 gap-1 px-3 pb-3 [&_.on]:border-studio-600 [&_.on]:bg-studio-50 [&_button]:flex [&_button]:flex-col [&_button]:rounded-lg [&_button]:border [&_button]:border-zinc-200 [&_button]:bg-white [&_button]:p-2 [&_button]:text-left [&_button]:text-xs [&_button:hover]:bg-zinc-50 [&_small]:text-zinc-500"
        ></div>
      </div>
      <div id="lib"></div>
    </template>
  </CollapsiblePanel>
</template>
<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue';
import AppIcon from './AppIcon.vue';
import CollapsiblePanel from './CollapsiblePanel.vue';
import { isPanelCollapsed } from '../stores/sidebarState.js';
const query = ref(''),
  noResults = ref(false),
  previousGroups = new Map();
function filter() {
  const search = query.value.trim().toLowerCase();
  let count = 0;
  for (const group of document.querySelectorAll('#lib .lib-accordion')) {
    if (search && !previousGroups.has(group.dataset.group))
      previousGroups.set(group.dataset.group, group.open);
    let matches = 0;
    for (const item of group.querySelectorAll('.item')) {
      const show =
        !search || `${item.dataset.search} ${item.textContent}`.toLowerCase().includes(search);
      item.hidden = !show;
      if (show) matches++;
    }
    group.hidden = matches === 0;
    if (search && matches) group.open = true;
    else if (!search && previousGroups.has(group.dataset.group))
      group.open = previousGroups.get(group.dataset.group);
    count += matches;
  }
  if (!search) previousGroups.clear();
  noResults.value = !!search && !count;
}
watch(query, filter);
watch(
  () => isPanelCollapsed('left'),
  () => {
    query.value = '';
  },
);
onMounted(() => window.addEventListener('floorplan:catalog-change', filter));
onUnmounted(() => window.removeEventListener('floorplan:catalog-change', filter));
</script>
