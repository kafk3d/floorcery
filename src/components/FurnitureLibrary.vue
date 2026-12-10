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
      'sun',
      'baby',
      'dumbbell',
      'paw',
      'plug',
      'sofa',
      'box',
    ]"
    flyout-class="[&_.lib-accordion:not([data-panel-active])]:hidden [&_.lib-accordion>summary]:hidden [&_.lib-grid]:grid-cols-2 [&_.f5-manager-btn]:hidden [&_.hint]:hidden"
  >
    <template #default="{ floating }">
      <label
        v-show="!floating"
        class="library-search relative mx-3 mt-3 mb-2 flex items-center [&_.app-icon]:pointer-events-none [&_.app-icon]:absolute [&_.app-icon]:left-2.5 [&_.app-icon]:text-faint [&_input]:h-8 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-line [&_input]:bg-sheet [&_input]:pr-3 [&_input]:pl-8 [&_input]:text-[13px] [&_input]:transition-colors [&_input]:outline-none [&_input]:placeholder:text-faint [&_input:focus]:border-studio-600 [&_input:focus]:bg-paper [&_input:focus]:ring-2 [&_input:focus]:ring-studio-600/15"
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
      <div
        v-show="!floating"
        class="mx-3 mb-3 space-y-2"
      >
        <div class="flex min-w-0 items-center gap-1.5">
          <ToolButton
            icon="ruler"
            class="min-w-0 flex-1 justify-start! px-2! [&_.ribbon-button-text]:truncate [&_.ribbon-button-text]:text-[11px]"
            :class="(maxWidth || maxDepth) && 'border-studio-600! bg-studio-50! text-studio-700!'"
            :aria-expanded="fitOpen"
            aria-controls="library-fit"
            @click="fitOpen = !fitOpen"
          >
            {{ $t('ui.catalog.fit') }}
          </ToolButton>
          <select
            v-model="source"
            :aria-label="$t('ui.catalog.source')"
            class="h-8 w-24 min-w-0 rounded-lg border border-line bg-sheet px-1.5 text-[11px] text-graphite outline-none focus:border-studio-600 focus:ring-2 focus:ring-studio-600/15"
          >
            <option value="">{{ $t('ui.catalog.source.all') }}</option>
            <option value="generic">{{ $t('ui.catalog.source.generic') }}</option>
            <option
              v-for="brand in brands"
              :key="brand"
              :value="brand"
            >
              {{ brand }}
            </option>
          </select>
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
              class="mt-1 h-8 w-full min-w-0 rounded-lg border border-line bg-sheet px-2 font-mono text-[12px] text-ink outline-none focus:border-studio-600 focus:ring-2 focus:ring-studio-600/15"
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
              class="mt-1 h-8 w-full min-w-0 rounded-lg border border-line bg-sheet px-2 font-mono text-[12px] text-ink outline-none focus:border-studio-600 focus:ring-2 focus:ring-studio-600/15"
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
        <h4
          class="px-4 pb-2 font-mono text-[10.5px] tracking-wide text-faint uppercase"
          data-en="Rooms · click to fly there"
        >
          {{ $t('ui.editor.rooms.select.to.focus') }}
        </h4>
        <div
          id="roomList"
          class="grid grid-cols-2 gap-1.5 px-3 pb-3 [&_.on]:border-studio-600 [&_.on]:bg-studio-50 [&_button]:flex [&_button]:flex-col [&_button]:rounded-lg [&_button]:border [&_button]:border-line [&_button]:bg-paper [&_button]:p-2 [&_button]:text-left [&_button]:text-[12px] [&_button:hover]:border-rule [&_small]:font-mono [&_small]:text-[10.5px] [&_small]:text-faint"
        ></div>
      </div>
      <div id="lib"></div>
    </template>
  </CollapsiblePanel>
</template>
<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import { LIB } from '../data/catalog.js';
import CollapsiblePanel from './CollapsiblePanel.vue';
import { isPanelCollapsed } from '../stores/sidebarState.js';
const query = ref(''),
  noResults = ref(false),
  maxWidth = ref(''),
  maxDepth = ref(''),
  source = ref(''),
  fitOpen = ref(false);
const brands = [
  ...new Set(
    LIB.flatMap((group) => group.items.map((item) => item[5]?.product?.brand).filter(Boolean)),
  ),
];
function filter() {
  window.dispatchEvent(
    new CustomEvent('floorplan:library-search', {
      detail: {
        query: query.value,
        maxWidth: maxWidth.value,
        maxDepth: maxDepth.value,
        brand: source.value === 'generic' ? '' : source.value,
        identity: source.value === 'generic' ? 'generic' : '',
      },
    }),
  );
}
function searchResult(event) {
  noResults.value = event.detail.active && event.detail.count === 0;
}
watch([query, maxWidth, maxDepth, source], filter);
watch(
  () => isPanelCollapsed('left'),
  () => {
    query.value = '';
    maxWidth.value = '';
    maxDepth.value = '';
    source.value = '';
    fitOpen.value = false;
  },
);
onMounted(() => {
  window.addEventListener('floorplan:catalog-change', filter);
  window.addEventListener('floorplan:library-search-result', searchResult);
});
onUnmounted(() => {
  window.removeEventListener('floorplan:catalog-change', filter);
  window.removeEventListener('floorplan:library-search-result', searchResult);
});
</script>
