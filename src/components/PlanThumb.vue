<template>
  <svg
    v-if="box"
    :viewBox="box"
    class="block size-full"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
  >
    <polygon
      v-for="(room, index) in rooms"
      :key="`room-${index}`"
      :points="room"
      fill="#f4efe8"
    />
    <line
      v-for="(wall, index) in walls"
      :key="`wall-${index}`"
      :x1="wall.start.x"
      :y1="wall.start.y"
      :x2="wall.end.x"
      :y2="wall.end.y"
      stroke="#3f3a34"
      :stroke-width="wall.thickness || 120"
      stroke-linecap="square"
    />
  </svg>
  <span
    v-else
    class="block size-full rounded-md border border-dashed border-rule"
    aria-hidden="true"
  ></span>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { PropType } from 'vue';
import type { Project } from '../types/project.ts';

const props = defineProps({
  project: { type: Object as PropType<Pick<Project, 'architecture'> | null>, default: null },
});
const rooms = computed(() =>
  (props.project?.architecture?.rooms || [])
    .filter((room) => Array.isArray(room.poly) && room.poly.length > 2)
    .map((room) => room.poly.map((point) => point.join(',')).join(' ')),
);
const walls = computed(() =>
  (props.project?.architecture?.wallSegments || []).filter((wall) => wall.start && wall.end),
);
const box = computed(() => {
  const xs: number[] = [],
    ys: number[] = [];
  for (const room of props.project?.architecture?.rooms || [])
    for (const [x, y] of room.poly || []) {
      xs.push(x);
      ys.push(y);
    }
  for (const wall of walls.value) {
    xs.push(wall.start.x, wall.end.x);
    ys.push(wall.start.y, wall.end.y);
  }
  if (!xs.length) return null;
  const pad = 400,
    x = Math.min(...xs) - pad,
    y = Math.min(...ys) - pad;
  return `${x} ${y} ${Math.max(...xs) - x + pad} ${Math.max(...ys) - y + pad}`;
});
</script>
