<template>
  <div
    class="grp layout-picker flex min-w-0 items-center [&_label]:hidden"
    :class="{ 'home-layout-picker': home }"
    :aria-label="$t('ui.room.layout.2')"
  >
    <label :for="home ? 'homeLayoutType' : 'layoutType'">
      {{ $t(home ? 'Select Layout' : 'Room Layout') }}
    </label>
    <select
      :id="home ? 'homeLayoutType' : 'layoutType'"
      class="h-8 max-w-[168px] min-w-[4.5rem] truncate rounded-lg border-0 bg-transparent py-0 ps-2 pe-7 text-[13px] font-medium text-ink transition-colors hover:bg-ink/[0.05] max-sm:max-w-[112px]"
      :aria-label="$t('ui.room.layout.2')"
      :value="viewState.layoutType"
      @change="handleChange"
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
import { nextTick } from 'vue';
import { layouts } from '../layouts/index.js';
import { viewState } from '../stores/viewState.js';
const props = defineProps({ home: { type: Boolean, default: false } });
const options = Object.entries(layouts).map(([id, layout]) => ({ id, name: layout.guide.name }));
async function handleChange(event) {
  if (!props.home) return;
  const source = document.getElementById('layoutType');
  if (!source) {
    event.target.value = viewState.layoutType;
    return;
  }
  source.value = event.target.value;

  source.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
  event.target.value = viewState.layoutType;
}
</script>
