<template>
  <div
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    :aria-label="$t('ui.split.resize')"
    aria-valuemin="25"
    aria-valuemax="75"
    :aria-valuenow="Math.round(ratio * 100)"
    data-split-resize
    class="group absolute inset-y-0 z-30 hidden w-3 -translate-x-1/2 cursor-col-resize touch-none outline-none in-[body.msplit]:block"
    :style="{ left: `${ratio * 100}%` }"
    @pointerdown="start"
    @keydown="key"
    @dblclick="set(0.5, true)"
  >
    <span
      class="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line transition-colors group-hover:bg-accent-600 group-focus-visible:bg-accent-600 group-[.dragging]:bg-accent-600"
    ></span>
    <span
      class="absolute top-1/2 left-1/2 h-9 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-line bg-paper shadow-float transition-colors group-hover:border-accent-600 group-[.dragging]:border-accent-600"
    ></span>
  </div>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue';

const storageKey = 'floorcery:split-ratio';
const ratio = ref(0.5);
const clamp = (value: number): number => Math.min(0.75, Math.max(0.25, value));
function apply(): void {
  document.getElementById('stage')?.style.setProperty('--split', String(ratio.value));
}
function set(value: number, persist: boolean = false): void {
  ratio.value = clamp(value);
  apply();
  if (!persist) return;
  try {
    localStorage.setItem(storageKey, String(ratio.value));
  } catch {}
  window.dispatchEvent(new Event('resize'));
}
function start(event: PointerEvent): void {
  const handle = event.currentTarget as HTMLElement,
    stage = document.getElementById('stage');
  if (!stage) return;
  event.preventDefault();
  handle.setPointerCapture(event.pointerId);
  handle.classList.add('dragging');
  const box = stage.getBoundingClientRect();
  const move = (e: PointerEvent): void => set((e.clientX - box.left) / box.width);
  const end = () => {
    handle.classList.remove('dragging');
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    set(ratio.value, true);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
function key(event: KeyboardEvent): void {
  const step = ({ ArrowLeft: -0.02, ArrowRight: 0.02 } as Record<string, number | undefined>)[
    event.key
  ];
  if (event.key === 'Home') set(0.25, true);
  else if (event.key === 'End') set(0.75, true);
  else if (step) set(ratio.value + step, true);
  else return;
  event.preventDefault();
}
onMounted(() => {
  try {
    const stored = Number(localStorage.getItem(storageKey));
    if (stored) ratio.value = clamp(stored);
  } catch {}
  apply();
});
</script>
