<template>
  <CollapsiblePanel
    side="left"
    :title="$t('ui.furniture.library')"
    section-selector="#lib > .lib-accordion"
    label-selector=".lib-accordion-title"
    flyout-class="[&_.lib-accordion:not([data-panel-active])]:hidden [&_.lib-accordion>summary]:hidden [&_.lib-grid]:grid-cols-2 [&_.f5-manager-btn]:hidden [&_.hint]:hidden"
  >
    <template #default="{ floating }">
      <div
        v-show="!floating"
        class="mx-3 mt-3 mb-2 flex min-w-0 items-center gap-1.5"
      >
        <label
          class="library-search relative flex min-w-0 flex-1 items-center [&_.app-icon]:pointer-events-none [&_.app-icon]:absolute [&_.app-icon]:left-2.5 [&_.app-icon]:text-faint [&_input]:h-8 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-line [&_input]:bg-sheet [&_input]:pr-3 [&_input]:pl-8 [&_input]:text-[13px] [&_input]:transition-colors [&_input]:outline-none [&_input]:placeholder:text-faint [&_input:focus]:border-accent-600 [&_input:focus]:bg-paper [&_input:focus]:ring-2 [&_input:focus]:ring-accent-600/15"
        >
          <AppIcon
            name="search"
            :size="15"
          />
          <input
            v-model="query"
            type="search"
            :placeholder="$t('ui.editor.search.furniture')"
            :aria-label="$t('ui.editor.search.furniture.hbn0yi')"
          />
        </label>
        <ToolButton
          icon="ruler"
          variant="icon"
          class="shrink-0 border border-line bg-sheet!"
          :class="
            (maxWidth || maxDepth || fitOpen) && 'border-accent-600! bg-accent-50! text-accent-700!'
          "
          :aria-expanded="fitOpen"
          aria-controls="library-fit"
          @click="fitOpen = !fitOpen"
        >
          {{ $t('ui.catalog.fit') }}
        </ToolButton>
      </div>
      <div
        v-show="!floating"
        class="mx-3 mb-3 space-y-2"
      >
        <div class="flex min-w-0 items-center gap-1.5">
          <SelectMenu
            v-model="room"
            variant="compact"
            trigger-class="min-w-0 flex-1 bg-sheet! text-[11.5px]!"
            :class="room && 'border-accent-600! text-accent-700!'"
            :label="$t('ui.catalog.room')"
            :options="[
              { value: '', label: $t('ui.catalog.room.any') },
              ...catalogRooms.map((value) => ({ value, label: $t(`ui.catalog.room.${value}`) })),
            ]"
          />
          <SelectMenu
            v-model="source"
            variant="compact"
            placement="bottom-end"
            trigger-class="min-w-0 flex-1 bg-sheet! text-[11.5px]!"
            :class="source && 'border-accent-600! text-accent-700!'"
            :label="$t('ui.catalog.source')"
            :options="[
              { value: '', label: $t('ui.catalog.source.all') },
              { value: 'generic', label: $t('ui.catalog.source.generic') },
              { value: 'mesh', label: $t('ui.catalog.source.mesh') },
              ...brands.map((brand) => ({
                value: brand,
                label: brand,
                brand: brandLogos[brand] ? brand : undefined,
              })),
            ]"
          />
        </div>
        <div
          v-show="fitOpen"
          id="library-fit"
          class="grid grid-cols-2 gap-1.5"
        >
          <label class="min-w-0 text-[10px] text-mute">
            {{ $t('ui.catalog.fit.width') }}
            <input
              v-model="maxWidth"
              type="number"
              min="1"
              step="any"
              inputmode="decimal"
              :aria-label="$t('ui.catalog.fit.width')"
              class="mt-1 h-8 w-full min-w-0 rounded-lg border border-line bg-sheet px-2 font-mono text-[12px] text-ink outline-none focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15"
            />
          </label>
          <label class="min-w-0 text-[10px] text-mute">
            {{ $t('ui.catalog.fit.depth') }}
            <input
              v-model="maxDepth"
              type="number"
              min="1"
              step="any"
              inputmode="decimal"
              :aria-label="$t('ui.catalog.fit.depth')"
              class="mt-1 h-8 w-full min-w-0 rounded-lg border border-line bg-sheet px-2 font-mono text-[12px] text-ink outline-none focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15"
            />
          </label>
        </div>
      </div>
      <p
        v-if="noResults"
        class="px-4 text-[13px] text-mute"
        role="status"
      >
        {{
          query
            ? $t('ui.editor.no.furniture.matches.query', { query })
            : $t('ui.catalog.filters.empty')
        }}
      </p>
      <div
        id="lib3d"
        v-show="!floating"
        class="only3d not-in-[body.m3d]:hidden!"
      >
        <h4 class="px-4 pb-2 font-mono text-[10.5px] tracking-wide text-faint uppercase">
          {{ $t('ui.editor.rooms.select.to.focus') }}
        </h4>
        <div
          id="roomList"
          class="grid grid-cols-2 gap-1.5 px-3 pb-3 [&_.on]:border-accent-600 [&_.on]:bg-accent-50 [&_button]:flex [&_button]:flex-col [&_button]:rounded-lg [&_button]:border [&_button]:border-line [&_button]:bg-paper [&_button]:p-2 [&_button]:text-left [&_button]:text-[12px] [&_button:hover]:border-rule [&_small]:font-mono [&_small]:text-[10.5px] [&_small]:text-faint"
        ></div>
      </div>
      <div id="lib"></div>
    </template>
  </CollapsiblePanel>
</template>
<script setup lang="ts">
import SelectMenu from './SelectMenu.vue';
import { catalogRooms } from '../catalog/taxonomy.ts';
import { brandLogos } from '../data/brandLogos.ts';
import { ref, watch, onMounted, onUnmounted } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import { LIB } from '../data/catalog.ts';
import CollapsiblePanel from './CollapsiblePanel.vue';
import { isPanelCollapsed } from '../stores/sidebarState.ts';
const query = ref(''),
  noResults = ref(false),
  maxWidth = ref(''),
  maxDepth = ref(''),
  source = ref(''),
  room = ref(''),
  fitOpen = ref(false);
const brands = [
  ...new Set(
    LIB.flatMap(
      (group) => group.items.map((item) => item[5]?.product?.brand).filter(Boolean) as string[],
    ),
  ),
];
function filter(): void {
  window.dispatchEvent(
    new CustomEvent('floorplan:library-search', {
      detail: {
        query: query.value,
        maxWidth: maxWidth.value,
        maxDepth: maxDepth.value,
        brand: ['generic', 'mesh'].includes(source.value) ? '' : source.value,
        identity: source.value === 'generic' ? 'generic' : '',
        representation: source.value === 'mesh' ? 'mesh' : '',
        room: room.value,
      },
    }),
  );
}
function searchResult(event: CustomEvent<{ active: boolean; count: number }>): void {
  noResults.value = event.detail.active && event.detail.count === 0;
}
watch([query, maxWidth, maxDepth, source, room], filter);
watch(
  () => isPanelCollapsed('left'),
  () => {
    query.value = '';
    maxWidth.value = '';
    maxDepth.value = '';
    source.value = '';
    room.value = '';
    fitOpen.value = false;
  },
);
onMounted(() => {
  window.addEventListener('floorplan:catalog-change', filter);
  window.addEventListener('floorplan:library-search-result', searchResult as EventListener);
});
onUnmounted(() => {
  window.removeEventListener('floorplan:catalog-change', filter);
  window.removeEventListener('floorplan:library-search-result', searchResult as EventListener);
});
</script>
