<template>
  <div
    class="panel-resize absolute inset-y-0 z-20 w-1.5 cursor-col-resize touch-none hover:bg-accent-100 focus-visible:bg-accent-100 max-[1100px]:hidden"
    :class="side === 'left' ? 'right-0' : 'left-0'"
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    :aria-label="
      side === 'left'
        ? $t('ui.editor.resize.furniture.library')
        : $t('ui.editor.resize.properties.inspector')
    "
    :aria-valuenow="width"
    aria-valuemin="220"
    aria-valuemax="440"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="finish"
    @pointercancel="finish"
    @keydown="keydown"
  ></div>
</template>
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import type { PropType } from 'vue';
import type { PanelSide } from '../stores/sidebarState.ts';
const props = defineProps({ side: { type: String as PropType<PanelSide>, required: true } });
const width = ref(props.side === 'left' ? 260 : 300);
let drag: { x: number; width: number } | null = null;
const variable = props.side === 'left' ? '--library-width' : '--inspector-width';
function apply(value: number) {
  width.value = Math.max(220, Math.min(440, Math.round(value)));
  document.documentElement.style.setProperty(variable, `${width.value}px`);
}
function persist() {
  try {
    localStorage.setItem(`floorcery:${props.side}-width`, String(width.value));
  } catch {}
}
function start(event: PointerEvent) {
  if (event.button || innerWidth <= 1100) return;
  drag = { x: event.clientX, width: width.value };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  event.preventDefault();
}
function move(event: PointerEvent) {
  if (drag) apply(drag.width + (event.clientX - drag.x) * (props.side === 'left' ? 1 : -1));
}
function finish() {
  if (drag) {
    drag = null;
    persist();
    window.dispatchEvent(new Event('resize'));
  }
}
function keydown(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  apply(width.value + (event.key === 'ArrowRight' ? 16 : -16) * (props.side === 'left' ? 1 : -1));
  persist();
  window.dispatchEvent(new Event('resize'));
}
onMounted(() => {
  try {
    const saved = Number(localStorage.getItem(`floorcery:${props.side}-width`));
    if (Number.isFinite(saved) && saved >= 220) apply(saved);
  } catch {}
});
</script>
