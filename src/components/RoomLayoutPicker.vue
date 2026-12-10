<template>
  <SelectMenu
    v-if="home"
    id="homeLayoutType"
    variant="quiet"
    class="home-layout-picker"
    trigger-class="max-w-[168px] min-w-14 max-sm:max-w-[112px]"
    :label="$t('ui.room.layout.2')"
    :model-value="viewState.layoutType"
    :options="options.map((option) => ({ value: option.id, label: $t(option.name) }))"
    @update:model-value="choose"
  />
  <div
    v-else
    class="grp layout-picker flex min-w-0 items-center [&_label]:hidden"
    :aria-label="$t('ui.room.layout.2')"
  >
    <label for="layoutType">
      {{ $t('ui.room.layout.2') }}
    </label>
    <select
      id="layoutType"
      class="h-8 max-w-[168px] min-w-[4.5rem] truncate rounded-lg border-0 bg-transparent py-0 ps-2 pe-7 text-[13px] font-medium text-ink"
      :aria-label="$t('ui.room.layout.2')"
      :value="viewState.layoutType"
    >
      <option
        v-for="option in options"
        :key="option.id"
        :value="option.id"
        :data-en="option.name"
      >
        {{ $t(option.name) }}
      </option>
    </select>
  </div>
</template>
<script setup>
import SelectMenu from './SelectMenu.vue';
import { layouts } from '../layouts/index.js';
import { viewState } from '../stores/viewState.js';
defineProps({ home: { type: Boolean, default: false } });
const options = Object.entries(layouts).map(([id, layout]) => ({ id, name: layout.guide.name }));
function choose(value) {
  const source = document.getElementById('layoutType');
  if (!source) return;
  source.value = value;
  source.dispatchEvent(new Event('change', { bubbles: true }));
}
</script>
