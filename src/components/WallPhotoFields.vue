<template>
  <div class="grid min-w-0 gap-2 rounded-lg border border-line bg-paper p-2.5">
    <SelectMenu
      v-model="reference.face"
      :options="options"
      :label="$t('ui.wall.photo.face')"
      data-testid="wall-photo-face"
    />
    <div
      v-if="geometry"
      class="grid min-w-0 gap-1 overflow-hidden rounded-md bg-sheet px-2 py-1.5 ring-1 ring-line ring-inset"
    >
      <svg
        viewBox="0 0 160 68"
        aria-hidden="true"
        class="mx-auto block h-[60px] w-full max-w-[190px] overflow-visible"
      >
        <g :transform="`translate(80 34) rotate(${angle})`">
          <rect
            v-if="reference.face"
            x="-25"
            :y="reference.face === 'left' ? -14 : 4"
            width="50"
            height="10"
            rx="2"
            class="fill-accent-100"
          />
          <path
            d="M-25 0h50m-6-4 6 4-6 4"
            class="fill-none stroke-graphite"
            stroke-width="2"
          />
          <circle
            cx="-25"
            r="3.5"
            class="fill-accent-600"
          />
          <circle
            v-if="showOffset"
            :cx="-25 + (Number(reference.offset) / length) * 50"
            :cy="reference.face === 'left' ? -9 : 9"
            r="3"
            class="fill-accent-600"
          />
        </g>
      </svg>
      <span class="flex items-center justify-center gap-1.5 text-center text-[11px] text-mute">
        <span class="size-1.5 shrink-0 rounded-full bg-accent-600"></span>
        {{ $t('ui.wall.photo.start') }}
      </span>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <label class="grid min-w-0 gap-1">
        <span class="text-[11.5px] leading-tight text-mute">{{ $t('ui.wall.photo.offset') }}</span>
        <input
          v-model="reference.offset"
          type="number"
          min="0"
          :max="geometry ? Math.floor(length) : undefined"
          step="1"
          :class="inputClass"
          data-testid="wall-photo-offset"
        />
      </label>
      <label class="grid min-w-0 gap-1">
        <span class="text-[11.5px] leading-tight text-mute">{{ $t('ui.wall.photo.height') }}</span>
        <input
          v-model="reference.height"
          type="number"
          min="0"
          :max="geometry?.height"
          step="1"
          :class="inputClass"
          data-testid="wall-photo-height"
        />
      </label>
    </div>
    <p class="m-0 text-[11.5px] leading-snug text-mute">{{ $t('ui.wall.photo.reference.help') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PropType } from 'vue';
import SelectMenu from './SelectMenu.vue';
import { inputClass } from './ui.ts';
import { recordProject } from '../homeRecord/recordStore.ts';
import {
  wallPhotoLength,
  wallPhotoRooms,
  wallPhotoSides,
  type WallPhotoGeometry,
} from '../homeRecord/wallPhotos.ts';
import { t, translateName } from '../i18n/index.ts';

type WallPhotoDraft = { face: string; offset: string; height: string };

const props = defineProps({
  geometry: { type: Object as PropType<WallPhotoGeometry | null>, default: null },
});
const reference = defineModel({ type: Object as PropType<WallPhotoDraft>, required: true });
const length = computed(() => (props.geometry ? wallPhotoLength(props.geometry) : 0));
const angle = computed(() => {
  const { start, end } = props.geometry as WallPhotoGeometry;
  return Math.atan2(end.y - start.y, end.x - start.x) * (180 / Math.PI);
});
const showOffset = computed(
  () =>
    reference.value.face &&
    reference.value.offset !== '' &&
    Number(reference.value.offset) >= 0 &&
    Number(reference.value.offset) <= length.value,
);
const rooms = computed<ReturnType<typeof wallPhotoRooms>>(() =>
  props.geometry && recordProject.value
    ? wallPhotoRooms(
        recordProject.value,
        props.geometry,
        showOffset.value ? Number(reference.value.offset) : undefined,
      )
    : {},
);
const options = computed(() => [
  { value: '', label: t('ui.wall.photo.face') },
  ...wallPhotoSides.map((side) => ({
    value: side,
    label: rooms.value[side]?.name
      ? `${t('ui.wall.photo.face.' + side)} — ${translateName(rooms.value[side].name)}`
      : t('ui.wall.photo.face.' + side),
  })),
]);
</script>
