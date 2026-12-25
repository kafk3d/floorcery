<template>
  <Teleport
    to="#stage"
    defer
  >
    <div
      v-if="visible"
      ref="root"
      role="toolbar"
      tabindex="-1"
      :aria-label="$t('ui.insights.title')"
      data-testid="insights-focus"
      data-layer="panel"
      class="absolute top-16 left-1/2 flex w-[min(600px,calc(100%-24px))] -translate-x-1/2 items-center gap-1 rounded-xl border border-line bg-paper p-1.5 ps-2 text-ink shadow-float outline-none @max-xl/stage:flex-wrap @max-xl/stage:gap-y-1 @7xl/stage:top-3"
      :class="layer.panel"
      @keydown="keydown"
    >
      <div
        class="flex min-w-[150px] flex-1 items-center gap-2.5 @max-xl/stage:order-1 @max-xl/stage:min-w-0 @max-xl/stage:basis-[calc(100%-96px)]"
      >
        <span
          class="grid size-7 shrink-0 place-items-center rounded-md"
          :class="resolved ? 'bg-sage-50 text-sage-700' : tone.tile"
        >
          <AppIcon
            :name="resolved ? 'check-circle' : tone.icon"
            :size="15"
          />
        </span>
        <div class="min-w-0 flex-1 py-0.5">
          <p
            class="m-0 truncate text-[13px] leading-tight font-medium"
            :class="resolved && 'text-mute line-through decoration-faint'"
            :title="title"
            data-testid="insights-focus-title"
          >
            {{ title }}
          </p>
          <p
            v-if="meta"
            class="m-0 mt-0.5 truncate text-[11.5px] leading-tight"
            :class="resolved ? 'font-medium text-sage-700' : 'text-mute'"
          >
            {{ meta }}
          </p>
        </div>
      </div>
      <span
        class="shrink-0 px-1 text-center text-[12px] whitespace-nowrap text-mute tabular-nums empty:hidden @max-xl/stage:order-4 @max-xl/stage:min-w-12"
        data-testid="insights-focus-position"
      >
        {{ position }}
      </span>
      <span
        aria-hidden="true"
        :class="dividerClass"
      ></span>
      <ToolButton
        icon="chevron-left"
        variant="icon"
        tooltip="top"
        class="@max-xl/stage:order-3 rtl:[&_.app-icon]:-scale-x-100"
        :disabled="!canNavigate"
        @click="$emit('prev')"
      >
        {{ $t('ui.insights.previous') }}
      </ToolButton>
      <ToolButton
        icon="chevron-right"
        variant="icon"
        tooltip="top"
        class="@max-xl/stage:order-5 rtl:[&_.app-icon]:-scale-x-100"
        :disabled="!canNavigate"
        @click="$emit('next')"
      >
        {{ $t('ui.insights.next') }}
      </ToolButton>
      <ToolButton
        v-if="fixLabel"
        icon="wand"
        class="primary ms-1 max-w-[180px] min-w-0 shrink! @max-xl/stage:order-6 @max-xl/stage:ms-auto @max-xl/stage:max-w-none"
        :disabled="pending"
        @click="$emit('fix')"
      >
        {{ fixLabel }}
      </ToolButton>
      <span
        aria-hidden="true"
        :class="dividerClass"
      ></span>
      <ToolButton
        icon="list"
        variant="icon"
        tooltip="top"
        class="@max-xl/stage:order-2"
        @click="$emit('list')"
      >
        {{ $t('ui.insights.list') }}
      </ToolButton>
      <ToolButton
        icon="x"
        variant="icon"
        tooltip="top"
        class="@max-xl/stage:order-2"
        @click="$emit('close')"
      >
        {{ $t('ui.insights.close') }}
      </ToolButton>
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import type { PropType } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import { layer } from './ui.ts';

const dividerClass = 'mx-0.5 h-5 w-px shrink-0 bg-line @max-xl/stage:hidden';

defineProps({
  visible: { type: Boolean, default: false },
  title: { type: String, default: '' },
  meta: { type: String, default: '' },
  position: { type: String, default: '' },
  tone: { type: Object as PropType<{ icon: string; tile: string }>, required: true },
  resolved: { type: Boolean, default: false },
  fixLabel: { type: String, default: '' },
  canNavigate: { type: Boolean, default: false },
  pending: { type: Boolean, default: false },
});
const emit = defineEmits(['prev', 'next', 'fix', 'list', 'close']);
const root = ref<HTMLElement | null>(null);
const rtl = () => document.documentElement.dir === 'rtl';
function keydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    emit('list');
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    emit((event.key === 'ArrowRight') !== rtl() ? 'next' : 'prev');
  }
}
defineExpose({ root });
</script>
