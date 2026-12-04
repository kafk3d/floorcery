<template>
  <div
    class="grp layout-picker flex inline-flex items-center gap-1 gap-2 rounded-lg border border-zinc-200 bg-white p-1 px-2 py-1 [&_label]:hidden [&_select]:min-h-7 [&_select]:max-w-[180px] [&_select]:border-0 [&_select]:bg-transparent [&_select]:text-sm [&_select]:font-medium"
    :class="{ 'home-layout-picker': home }"
    :aria-label="$t('ui.room.layout.2')"
  >
    <label :for="home ? 'homeLayoutType' : 'layoutType'">
      {{ $t(home ? 'Select Layout' : 'Room Layout') }}
    </label>
    <select
      :id="home ? 'homeLayoutType' : 'layoutType'"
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
