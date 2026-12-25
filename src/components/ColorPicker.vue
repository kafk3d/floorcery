<template>
  <Teleport to="body">
    <div
      v-if="open && sheet"
      class="fixed inset-0 bg-ink/30 backdrop-blur-[1px]"
      :class="layerClass"
      aria-hidden="true"
      @pointerdown="close(true)"
    ></div>
    <section
      v-if="open"
      ref="panel"
      role="dialog"
      :aria-labelledby="titleId"
      data-layer="popover"
      :style="sheet ? undefined : floatingStyles"
      class="grid w-[19rem] gap-3 rounded-2xl border border-line bg-paper p-3 text-ink shadow-float outline-none"
      :class="[
        layerClass,
        sheet &&
          'fixed! inset-x-0! top-auto! bottom-0! w-full! rounded-b-none pb-[max(0.75rem,env(safe-area-inset-bottom))]',
      ]"
      tabindex="-1"
      data-testid="color-picker"
      @keydown.esc.stop.prevent="close(true)"
    >
      <header class="flex min-w-0 items-center gap-2">
        <span
          class="size-5 shrink-0 rounded-md bg-(--swatch) ring-1 ring-ink/15 ring-inset"
          :style="{ '--swatch': color }"
          aria-hidden="true"
        ></span>
        <h2
          :id="titleId"
          class="m-0 min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight"
        >
          {{ label }}
        </h2>
        <ToolButton
          icon="x"
          variant="icon"
          class="size-7!"
          @click="close(true)"
        >
          {{ t('ui.close') }}
        </ToolButton>
      </header>
      <div
        dir="ltr"
        class="relative isolate h-32 overflow-hidden rounded-xl ring-1 ring-ink/15 ring-inset focus-within:ring-2 focus-within:ring-accent-600"
      >
        <div
          aria-hidden="true"
          class="absolute inset-0 cursor-crosshair touch-none bg-(--hue-color) bg-[image:linear-gradient(to_top,#000,transparent),linear-gradient(to_right,#fff,transparent)]"
          :style="{ '--hue-color': `hsl(${spectrum.hue} 100% 50%)` }"
          data-testid="paint-spectrum"
          @pointerdown="start"
          @pointermove="move"
          @pointerup="finish"
          @lostpointercapture="pointer = null"
        >
          <span
            class="pointer-events-none absolute top-(--y) left-(--x) size-4 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#24201b]"
            :style="{
              '--x': `${spectrum.saturation * 100}%`,
              '--y': `${(1 - spectrum.value) * 100}%`,
            }"
          ></span>
        </div>
        <label
          v-for="axis in planeAxes"
          :key="axis.key"
          class="group"
        >
          <input
            type="range"
            min="0"
            max="100"
            :value="Math.round(spectrum[axis.key] * 100)"
            :aria-label="t(axis.label)"
            class="sr-only"
            @input="
              changeChannel(axis.key, Number(($event.target as HTMLInputElement).value) / 100)
            "
          />
          <span
            aria-hidden="true"
            class="pointer-events-none absolute start-2 top-2 hidden rounded bg-paper/95 px-2 py-1 text-[11px] text-ink group-focus-within:block"
          >
            {{ t(axis.label) }} · {{ Math.round(spectrum[axis.key] * 100) }}%
          </span>
        </label>
      </div>
      <input
        type="range"
        dir="ltr"
        min="0"
        max="359"
        step="1"
        :value="Math.floor(spectrum.hue)"
        :aria-label="t('ui.color.hue')"
        class="h-3 w-full cursor-pointer appearance-none rounded-full bg-[linear-gradient(to_right,red,yellow,lime,cyan,blue,magenta,red)] outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2 [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-[0_0_0_1px_#24201b] [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_#24201b]"
        @input="changeChannel('hue', Number(($event.target as HTMLInputElement).value))"
      />
      <PaintPalette
        v-if="palette"
        :model-value="validHex || ''"
        @update:model-value="setHex"
      />
      <form
        class="flex items-center gap-1.5 border-t border-line pt-3"
        @submit.prevent="save"
      >
        <label
          class="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-sheet ps-1 pe-2 focus-within:border-accent-600"
        >
          <span
            class="size-6 shrink-0 rounded-md bg-(--swatch) ring-1 ring-ink/15 ring-inset"
            :style="{ '--swatch': validHex || spectrumToHex(spectrum) }"
            aria-hidden="true"
          ></span>
          <span class="sr-only">HEX</span>
          <input
            ref="hexInput"
            dir="ltr"
            type="text"
            maxlength="7"
            autocomplete="off"
            spellcheck="false"
            :value="hex"
            :aria-invalid="!validHex"
            class="w-0 min-w-0 flex-1 border-0 bg-transparent font-mono text-xs text-ink uppercase shadow-none outline-none pointer-coarse:text-base"
            @input="setHex(($event.target as HTMLInputElement).value)"
          />
        </label>
        <ToolButton
          v-if="eyedropper"
          icon="pipette"
          variant="icon"
          @click="pick"
        >
          {{ t('ui.color.pick') }}
        </ToolButton>
        <button
          type="submit"
          :class="btnClass"
          class="primary"
          :disabled="!validHex"
          data-testid="color-save"
        >
          {{ t('ui.save') }}
        </button>
      </form>
    </section>
  </Teleport>
</template>

<script setup lang="ts">
import { t } from '../i18n/index.ts';
import { computed, nextTick, onUnmounted, ref, useId, watch } from 'vue';
import type { PropType } from 'vue';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue';
import { hexToSpectrum, normalizeHex, spectrumToHex } from '../materials/colorSpectrum.ts';
import type { Spectrum } from '../materials/colorSpectrum.ts';
import PaintPalette from './PaintPalette.vue';
import ToolButton from './ToolButton.vue';
import { btnClass, layer } from './ui.ts';

type EyeDropperWindow = Window &
  typeof globalThis & { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } };
type Pointer = { id: number; bounds: DOMRect };

const props = defineProps({
  anchor: { type: Object as PropType<HTMLElement | null>, default: null },
  label: { type: String, required: true },
  color: { type: String, required: true },
  palette: { type: Boolean, default: true },
});
const emit = defineEmits(['save']);
const open = defineModel('open', { type: Boolean, default: false });
const panel = ref<HTMLElement | null>(null),
  hexInput = ref<HTMLInputElement | null>(null),
  hex = ref(''),
  sheet = ref(false),
  spectrum = ref<Spectrum>(hexToSpectrum('#ffffff'));
const validHex = computed(() => normalizeHex(hex.value));
const titleId = useId();
const eyedropper = typeof window !== 'undefined' && 'EyeDropper' in window;
const layerClass = computed(() =>
  props.anchor?.closest?.('[aria-modal="true"], dialog[open]')
    ? layer.dialogPopover
    : layer.popover,
);
const planeAxes: { key: keyof Spectrum; label: string }[] = [
  { key: 'saturation', label: 'ui.color.saturation' },
  { key: 'value', label: 'ui.color.brightness' },
];
const reference = computed<HTMLElement | null>(() => props.anchor);
const { floatingStyles } = useFloating(reference, panel, {
  placement: 'bottom-start',
  strategy: 'fixed',
  middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  whileElementsMounted: autoUpdate,
});
let pointer: Pointer | null = null;

function close(focus = false): void {
  open.value = false;
  if (focus) props.anchor?.focus?.();
}
function outside(event: PointerEvent): void {
  if (sheet.value) return;
  if (panel.value?.contains(event.target as Node) || props.anchor?.contains?.(event.target as Node))
    return;
  if ((event.target as Element).closest?.('[role="listbox"]')) return;
  close();
}
watch(open, async (value) => {
  document.removeEventListener('pointerdown', outside, true);
  if (!value) return;
  sheet.value = window.matchMedia('(max-width: 639px)').matches;
  spectrum.value = hexToSpectrum(normalizeHex(props.color) || '#ffffff');
  hex.value = spectrumToHex(spectrum.value);
  document.addEventListener('pointerdown', outside, true);
  await nextTick();
  hexInput.value?.focus();
  hexInput.value?.select();
});
onUnmounted(() => document.removeEventListener('pointerdown', outside, true));
function setHex(value: string): void {
  hex.value = value;
  if (validHex.value) spectrum.value = hexToSpectrum(validHex.value, spectrum.value.hue);
}
function changeChannel(key: keyof Spectrum, value: number): void {
  spectrum.value = { ...spectrum.value, [key]: value };
  hex.value = spectrumToHex(spectrum.value);
}
function start(event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0) return;
  pointer = {
    id: event.pointerId,
    bounds: (event.currentTarget as HTMLElement).getBoundingClientRect(),
  };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  move(event);
}
function move(event: PointerEvent): void {
  if (pointer?.id !== event.pointerId) return;
  const { left, top, width, height } = pointer.bounds;
  const fraction = (value: number): number => Math.min(1, Math.max(0, value));
  spectrum.value = {
    hue: spectrum.value.hue,
    saturation: fraction((event.clientX - left) / width),
    value: 1 - fraction((event.clientY - top) / height),
  };
  hex.value = spectrumToHex(spectrum.value);
}
function finish(event: PointerEvent): void {
  move(event);
  pointer = null;
}
async function pick(): Promise<void> {
  try {
    const { sRGBHex } = await new (window as EyeDropperWindow).EyeDropper().open();
    setHex(sRGBHex);
  } catch {}
}
function save(): void {
  if (!validHex.value) return;
  if (validHex.value !== String(props.color).toLowerCase()) emit('save', validHex.value);
  close(true);
}
</script>
