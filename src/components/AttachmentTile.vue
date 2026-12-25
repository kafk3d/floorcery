<template>
  <div
    class="group/file relative min-w-0"
    :class="wide ? 'aspect-video' : 'aspect-square'"
    :data-attachment="meta.id"
  >
    <a
      v-if="url"
      :href="url"
      target="_blank"
      rel="noopener"
      class="block size-full overflow-hidden rounded-md border border-line bg-sheet transition-colors outline-none hover:border-rule focus-visible:border-accent-600 focus-visible:ring-2 focus-visible:ring-accent-600/15"
      :title="`${meta.name} · ${$t('ui.notes.file.open')}`"
      :aria-label="`${meta.name} · ${$t('ui.notes.file.open')}`"
      data-tooltip-disabled
    >
      <img
        v-if="image"
        :src="url"
        alt=""
        loading="lazy"
        class="size-full"
        :class="wide ? 'object-contain' : 'object-cover'"
      />
      <span
        v-else
        class="grid size-full content-center justify-items-center gap-1 p-1 text-mute"
      >
        <AppIcon
          name="file-text"
          :size="18"
        />
        <span
          class="max-w-full truncate font-mono text-[9.5px] leading-none text-faint uppercase"
          dir="ltr"
        >
          {{ extension }}
        </span>
      </span>
    </a>
    <span
      v-else
      class="grid size-full content-center justify-items-center gap-1 rounded-md border border-dashed border-rule bg-sheet p-1 text-faint"
      :title="`${meta.name || meta.id} · ${loading ? '' : $t('ui.notes.file.missing')}`"
      :aria-label="`${meta.name || meta.id} · ${loading ? '' : $t('ui.notes.file.missing')}`"
      role="img"
    >
      <AppIcon
        :name="loading ? 'loader' : 'unlinked'"
        :size="16"
        :class="loading && 'animate-spin'"
      />
    </span>
    <button
      v-if="removable"
      type="button"
      class="absolute -end-1.5 -top-1.5 grid size-5 place-items-center rounded-full border border-line bg-paper text-mute shadow-sm transition-colors hover:text-red-600 pointer-coarse:size-7"
      :aria-label="`${$t('ui.notes.file.remove')}: ${meta.name}`"
      data-tooltip-disabled
      @click="$emit('remove', meta)"
    >
      <AppIcon
        name="x"
        :size="11"
      />
    </button>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { PropType } from 'vue';
import AppIcon from './AppIcon.vue';
import { attachmentUrl } from '../homeRecord/attachmentStore.ts';
import type { Attachment } from '../types/project.ts';

type TileMeta = Attachment | { id: string; name: string; missing: true; type?: undefined };

const props = defineProps({
  meta: { type: Object as PropType<TileMeta>, required: true },
  removable: { type: Boolean, default: false },
  wide: { type: Boolean, default: false },
});
defineEmits(['remove']);
const url = ref<string | null>(null),
  loading = ref(true);
const image = computed(() => String(props.meta.type || '').startsWith('image/'));
const extension = computed(
  () => String(props.meta.name || '').match(/\.([a-z0-9]{1,5})$/i)?.[1] || 'pdf',
);
watch(
  () => props.meta.id,
  async (id: string) => {
    loading.value = true;
    url.value = null;
    const value = props.meta.missing ? null : await attachmentUrl(id);
    if (id !== props.meta.id) return;
    url.value = value;
    loading.value = false;
  },
  { immediate: true },
);
</script>
