<template>
  <div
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
<script setup lang="ts">
import { layouts } from '../layouts/index.ts';
import { viewState } from '../stores/viewState.ts';
const options = Object.entries(layouts).map(([id, layout]) => ({ id, name: layout.guide.name }));
</script>
