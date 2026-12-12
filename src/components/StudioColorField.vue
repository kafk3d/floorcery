<template>
  <button
    type="button"
    class="grid h-auto! min-h-13 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 rounded-xl! px-2! py-1.5 text-start focus-visible:ring-2 focus-visible:ring-accent-600 aria-disabled:cursor-default aria-disabled:opacity-45"
    :aria-label="label"
    aria-haspopup="dialog"
    data-allow-wrap
    :aria-disabled="disabled || undefined"
    @click="open"
  >
    <span
      class="size-8 rounded-md bg-(--swatch) ring-1 ring-ink/15 ring-inset"
      :style="{ '--swatch': color }"
    ></span>
    <span class="grid min-w-0 gap-0.5">
      <span class="truncate text-[11px] font-medium text-ink">{{ label }}</span>
      <span
        dir="ltr"
        class="text-start font-mono text-[10px] text-mute uppercase"
      >
        {{ color }}
      </span>
    </span>
    <AppIcon
      name="chevron-down"
      :size="13"
      class="text-faint"
    />
  </button>
  <Teleport to="body">
    <dialog
      ref="dialog"
      :aria-labelledby="titleId"
      class="m-auto max-h-[calc(100dvh-1rem)] w-[min(23rem,calc(100%-1rem))] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-paper p-0 text-ink shadow-float outline-none backdrop:bg-ink/40 max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:m-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
      @keydown.stop
      @close="pointer = null"
    >
      <div class="grid gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <header class="flex items-center justify-between gap-2">
          <h2
            :id="titleId"
            class="m-0 flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight"
          >
            <AppIcon
              name="paint-bucket"
              :size="16"
              class="text-accent-700"
            />
            {{ label }}
          </h2>
          <ToolButton
            icon="x"
            variant="icon"
            autofocus
            @click="dialog.close()"
          >
            {{ $t('ui.close') }}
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
              :aria-label="$t(axis.label)"
              class="sr-only"
              @input="changeChannel(axis.key, Number($event.target.value) / 100)"
            />
            <span
              aria-hidden="true"
              class="pointer-events-none absolute start-2 top-2 hidden rounded bg-paper/95 px-2 py-1 text-[11px] text-ink group-focus-within:block"
            >
              {{ $t(axis.label) }} · {{ Math.round(spectrum[axis.key] * 100) }}%
            </span>
          </label>
        </div>
        <label class="flex items-center gap-3 text-xs font-medium text-mute">
          <span>{{ $t('ui.color.hue') }}</span>
          <input
            type="range"
            dir="ltr"
            min="0"
            max="359"
            step="1"
            :value="Math.floor(spectrum.hue)"
            class="h-5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-[linear-gradient(to_right,red,yellow,lime,cyan,blue,magenta,red)] outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2 [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-[0_0_0_1px_#24201b] [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_#24201b]"
            @input="changeChannel('hue', Number($event.target.value))"
          />
        </label>
        <PaintPalette
          :model-value="validHex || ''"
          @update:model-value="setHex"
        />
        <form
          class="flex flex-wrap items-end gap-2 border-t border-line pt-3"
          @submit.prevent="save"
        >
          <label class="grid min-w-22 flex-1 gap-1 text-[11px] font-medium text-mute">
            HEX
            <span
              class="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-sheet p-1.5 focus-within:border-accent-600"
            >
              <span
                class="size-6 shrink-0 rounded bg-(--swatch) ring-1 ring-ink/15 ring-inset"
                :style="{ '--swatch': validHex || spectrumToHex(spectrum) }"
              ></span>
              <input
                dir="ltr"
                type="text"
                maxlength="7"
                autocomplete="off"
                spellcheck="false"
                :value="hex"
                :aria-invalid="!validHex"
                class="w-0 min-w-0 flex-1 bg-transparent font-mono text-xs text-ink uppercase outline-none pointer-coarse:text-base"
                @input="setHex($event.target.value)"
              />
            </span>
          </label>
          <button
            type="button"
            :class="btnClass"
            @click="dialog.close()"
          >
            {{ $t('ui.cancel') }}
          </button>
          <button
            type="submit"
            :class="btnClass"
            class="primary"
            :disabled="!validHex"
          >
            {{ $t('ui.save') }}
          </button>
        </form>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup>
import { computed, ref, useId } from 'vue';
import { hexToSpectrum, normalizeHex, spectrumToHex } from '../materials/colorSpectrum.js';
import AppIcon from './AppIcon.vue';
import PaintPalette from './PaintPalette.vue';
import ToolButton from './ToolButton.vue';
import { btnClass } from './ui.js';

const props = defineProps({
  label: { type: String, required: true },
  color: { type: String, required: true },
  disabled: Boolean,
});
const emit = defineEmits(['save']);
const dialog = ref(null);
const hex = ref('');
const validHex = computed(() => normalizeHex(hex.value));
const spectrum = ref(hexToSpectrum('#ffffff'));
const titleId = useId();
const planeAxes = [
  { key: 'saturation', label: 'ui.color.saturation' },
  { key: 'value', label: 'ui.color.brightness' },
];
let pointer = null;

function open() {
  if (props.disabled) return;
  spectrum.value = hexToSpectrum(normalizeHex(props.color) || '#ffffff');
  hex.value = spectrumToHex(spectrum.value);
  dialog.value.showModal();
}
function setHex(value) {
  hex.value = value;
  if (validHex.value) spectrum.value = hexToSpectrum(validHex.value, spectrum.value.hue);
}
function changeChannel(key, value) {
  spectrum.value = { ...spectrum.value, [key]: value };
  hex.value = spectrumToHex(spectrum.value);
}
function start(event) {
  if (!event.isPrimary || event.button !== 0) return;
  pointer = { id: event.pointerId, bounds: event.currentTarget.getBoundingClientRect() };
  event.currentTarget.setPointerCapture(event.pointerId);
  move(event);
}
function move(event) {
  if (pointer?.id !== event.pointerId) return;
  const { left, top, width, height } = pointer.bounds;
  const fraction = (value) => Math.min(1, Math.max(0, value));
  spectrum.value = {
    hue: spectrum.value.hue,
    saturation: fraction((event.clientX - left) / width),
    value: 1 - fraction((event.clientY - top) / height),
  };
  hex.value = spectrumToHex(spectrum.value);
}
function finish(event) {
  move(event);
  pointer = null;
}
function save() {
  if (!validHex.value) return;
  if (validHex.value !== props.color.toLowerCase()) emit('save', validHex.value);
  dialog.value.close();
}
</script>
