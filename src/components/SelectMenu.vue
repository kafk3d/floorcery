<template>
  <button
    :id="id"
    ref="trigger"
    type="button"
    role="combobox"
    aria-haspopup="listbox"
    :aria-expanded="open"
    :aria-controls="listId"
    :aria-activedescendant="open && active >= 0 ? optionId(active) : undefined"
    :aria-label="label || undefined"
    :disabled="disabled"
    data-tooltip-disabled
    data-vue-ui
    v-bind="$attrs"
    :class="[variants[variant], triggerClass]"
    @click="toggle"
    @keydown="keydown"
  >
    <span
      v-if="current?.brand"
      class="flex min-w-0 flex-1 items-center gap-2"
    >
      <BrandLogo
        :brand="current.brand"
        :class="brandLogos[current.brand]?.needsLabel ? 'size-3.5' : 'h-3.5 w-12'"
      />
      <span :class="brandLogos[current.brand]?.needsLabel ? 'truncate text-start' : 'sr-only'">
        {{ current.label }}
      </span>
    </span>
    <span
      v-else
      class="min-w-0 flex-1 truncate text-start"
    >
      {{ current?.label ?? placeholder }}
    </span>
    <AppIcon
      name="chevron-down"
      :size="14"
      class="shrink-0 text-faint transition-transform"
      :class="open && 'rotate-180'"
    />
  </button>
  <Teleport :to="teleportTo">
    <ul
      v-if="open"
      :id="listId"
      ref="list"
      role="listbox"
      data-layer="popover"
      data-vue-ui
      :aria-label="label || undefined"
      :style="floatingStyles"
      :class="[
        floatingClass,
        inDialog ? layer.dialogPopover : layer.popover,
        'm-0 flex list-none flex-col gap-px overflow-y-auto overscroll-contain p-1',
      ]"
      @mousedown.prevent
    >
      <li
        v-for="(option, index) in options"
        :id="optionId(index)"
        :key="String(option.value)"
        role="option"
        :data-value="String(option.value)"
        :aria-selected="option.value === modelValue"
        :aria-disabled="option.disabled || undefined"
        class="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] leading-snug text-graphite select-none aria-disabled:cursor-default aria-disabled:opacity-40 aria-selected:font-medium aria-selected:text-ink pointer-coarse:min-h-10"
        :class="index === active && !option.disabled && 'bg-ink/[0.05] text-ink'"
        @pointermove="option.disabled || (active = index)"
        @click="choose(index)"
      >
        <span
          v-if="option.brand"
          class="flex min-w-0 flex-1 items-center gap-2"
        >
          <BrandLogo
            :brand="option.brand"
            :class="brandLogos[option.brand]?.needsLabel ? 'size-4' : 'h-4 w-14'"
          />
          <span :class="brandLogos[option.brand]?.needsLabel ? 'min-w-0' : 'sr-only'">
            {{ option.label }}
          </span>
        </span>
        <span
          v-else
          class="min-w-0 flex-1"
        >
          {{ option.label }}
        </span>
        <AppIcon
          v-if="option.value === modelValue"
          name="check"
          :size="14"
          class="shrink-0 text-accent-600"
        />
      </li>
    </ul>
  </Teleport>
</template>
<script lang="ts">
let sequence = 0;
</script>
<script setup lang="ts">
import type { Placement } from '@floating-ui/vue';
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/vue';
import AppIcon from './AppIcon.vue';
import BrandLogo from './BrandLogo.vue';
import { brandLogos } from '../data/brandLogos.ts';
import { floatingClass, layer } from './ui.ts';

type SelectValue = string | number | boolean | null;
type SelectOption = {
  value: SelectValue;
  label: string;
  brand?: string;
  disabled?: boolean;
};

defineOptions({ inheritAttrs: false });
const props = defineProps({
  modelValue: { type: [String, Number, Boolean, null] as PropType<SelectValue>, default: null },
  options: { type: Array as PropType<SelectOption[]>, required: true },
  label: { type: String, default: '' },
  id: { type: String, default: undefined },
  placeholder: { type: String, default: '' },
  variant: { type: String, default: 'field' },
  triggerClass: { type: [String, Array, Object], default: '' },
  disabled: { type: Boolean, default: false },
  placement: { type: String as PropType<Placement>, default: 'bottom-start' },
});
const emit = defineEmits(['update:modelValue', 'change']);
const variants: Record<string, string> = {
  field:
    'inline-flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-line bg-paper ps-2.5 pe-2 text-[13px] text-ink transition-colors hover:border-rule disabled:opacity-50 aria-expanded:border-accent-600 pointer-coarse:h-10',
  quiet:
    'inline-flex h-8 min-w-0 items-center gap-1.5 rounded-lg ps-2 pe-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-ink/[0.05] aria-expanded:bg-ink/[0.05] pointer-coarse:h-10',
  compact:
    'inline-flex h-8 min-w-0 items-center gap-1.5 rounded-lg border border-line bg-paper ps-2.5 pe-1.5 text-[12px] text-graphite transition-colors hover:border-rule aria-expanded:border-accent-600 pointer-coarse:h-10',
};
const uid = `fc-select-${++sequence}`;
const listId = `${uid}-list`;
const optionId = (index: number): string => `${uid}-option-${index}`;
const trigger = ref<HTMLElement | null>(null),
  list = ref<HTMLElement | null>(null),
  open = ref(false),
  active = ref(-1),
  inDialog = ref(false),
  teleportTo = ref<string | HTMLElement>('body');
const current = computed(() => props.options.find((option) => option.value === props.modelValue));
const { floatingStyles } = useFloating(trigger, list, {
  placement: props.placement,
  strategy: 'fixed',
  middleware: [
    offset(4),
    flip({ padding: 8 }),
    shift({ padding: 8 }),
    size({
      padding: 8,
      apply({ availableHeight, availableWidth, rects, elements }) {
        Object.assign(elements.floating.style, {
          minWidth: `${Math.min(rects.reference.width, availableWidth)}px`,
          maxWidth: `${Math.max(200, Math.min(360, availableWidth))}px`,
          maxHeight: `${Math.max(140, Math.min(360, availableHeight))}px`,
        });
      },
    }),
  ],
  whileElementsMounted: autoUpdate,
});
const enabled = (index: number): boolean =>
  index >= 0 && index < props.options.length && !props.options[index].disabled;
function move(from: number, step: number): number {
  for (let i = 1; i <= props.options.length; i++) {
    const index = (from + step * i + props.options.length * 2) % props.options.length;
    if (enabled(index)) return index;
  }
  return from;
}
function reveal(): void {
  nextTick(() =>
    document.getElementById(optionId(active.value))?.scrollIntoView({ block: 'nearest' }),
  );
}
function show(): void {
  if (props.disabled || open.value) return;
  const dialog = trigger.value?.closest<HTMLElement>('[role="dialog"], [aria-modal="true"]');
  inDialog.value = !!dialog;
  teleportTo.value = dialog || 'body';
  trigger.value?.focus({ preventScroll: true });
  open.value = true;
  const selected = props.options.findIndex((option) => option.value === props.modelValue);
  active.value = enabled(selected) ? selected : move(-1, 1);
  reveal();
}
function hide(focus = true): void {
  open.value = false;
  if (focus) trigger.value?.focus({ preventScroll: true });
}
function toggle(): void {
  if (open.value) hide();
  else show();
}
function choose(index: number, focus = true): void {
  if (!enabled(index)) {
    hide(focus);
    return;
  }
  const value = props.options[index].value;
  hide(focus);
  if (value === props.modelValue) return;
  emit('update:modelValue', value);
  nextTick(() => emit('change', value));
}
let typed = '',
  typedTimer: ReturnType<typeof setTimeout> | undefined;
function typeahead(key: string): void {
  clearTimeout(typedTimer);
  typed += key.toLowerCase();
  typedTimer = setTimeout(() => (typed = ''), 600);
  const start = typed.length === 1 ? active.value + 1 : active.value;
  for (let i = 0; i < props.options.length; i++) {
    const index = (start + i) % props.options.length;
    if (enabled(index) && String(props.options[index].label).toLowerCase().startsWith(typed)) {
      active.value = index;
      reveal();
      return;
    }
  }
}
function keydown(event: KeyboardEvent): void {
  const { key } = event;
  if (!open.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      show();
    } else if (key.length === 1 && /\S/.test(key)) {
      show();
      typeahead(key);
    }
    return;
  }
  if (key === 'Tab') {
    choose(active.value, false);
    return;
  }
  const handled = ['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(key);
  if (handled || (key.length === 1 && /\S/.test(key))) event.stopPropagation();
  if (key === 'Escape') {
    event.preventDefault();
    hide();
  } else if (key === 'ArrowDown' || key === 'ArrowUp') {
    event.preventDefault();
    active.value = move(active.value, key === 'ArrowDown' ? 1 : -1);
    reveal();
  } else if (key === 'Home' || key === 'End') {
    event.preventDefault();
    active.value = key === 'Home' ? move(-1, 1) : move(props.options.length, -1);
    reveal();
  } else if (key === 'Enter' || key === ' ') {
    event.preventDefault();
    choose(active.value);
  } else if (key.length === 1 && /\S/.test(key)) typeahead(key);
}
function outside(event: PointerEvent): void {
  if (!trigger.value?.contains(event.target as Node) && !list.value?.contains(event.target as Node))
    hide(false);
}
watch(open, (value) => {
  if (value) document.addEventListener('pointerdown', outside, true);
  else document.removeEventListener('pointerdown', outside, true);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside, true);
  clearTimeout(typedTimer);
});
</script>
