<template>
  <div
    class="@container/materials grid min-w-0 gap-3"
    data-testid="studio-materials"
  >
    <section class="grid gap-3 rounded-xl border border-line bg-paper p-3">
      <header class="flex items-center justify-between gap-2">
        <h3 class="m-0 flex items-center gap-2 text-[13px] font-semibold tracking-tight">
          <AppIcon
            name="box"
            :size="16"
            class="text-accent-700"
          />
          {{ $t('ui.three.d.scene') }}
        </h3>
        <ToolButton
          v-if="viewState.mode === '2d'"
          icon="orbit"
          variant="outline"
          class="h-7! gap-1! px-2! text-[11px]!"
          @click="openScene"
        >
          3D
        </ToolButton>
      </header>
      <ChoiceTiles
        v-model="lighting"
        :label="$t('ui.studio.lighting')"
        :items="lightOptions"
      />
      <ChoiceTiles
        v-model="tool"
        :label="$t('ui.studio.tools')"
        :items="toolOptions"
      />
      <label
        class="grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2! @max-[240px]/materials:grid-cols-1"
      >
        {{ $t('ui.studio.quality') }}
        <SelectMenu
          v-model="quality"
          :label="$t('ui.studio.quality')"
          :options="qualityOptions"
        />
      </label>
    </section>
    <section class="grid gap-2 rounded-xl border border-line bg-sheet p-3">
      <h3 class="m-0 flex items-center gap-2 text-[13px] font-semibold tracking-tight">
        <AppIcon
          name="paint-bucket"
          :size="16"
          class="text-accent-700"
        />
        {{ $t('ui.materials.paint.palette') }}
      </h3>
      <div class="grid grid-cols-2 gap-1.5 @max-[250px]/materials:grid-cols-1">
        <StudioColorField
          v-for="surface in paintSurfaces"
          :key="surface.key"
          :label="$t(surface.label)"
          :color="paints[surface.key]"
          :disabled="pending"
          @save="paint(surface.key, $event)"
        />
      </div>
      <div class="grid min-w-0 gap-1.5 border-t border-line pt-2.5">
        <div class="flex min-w-0 items-center justify-between gap-2">
          <h4 class="m-0 text-[11px] font-medium text-ink">{{ $t('ui.studio.floor.finish') }}</h4>
          <span
            v-if="room"
            class="truncate text-[11px] text-mute"
          >
            {{ translateName(room.name || target!.id) }}
          </span>
        </div>
        <div
          v-if="room"
          class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
        >
          <SelectMenu
            v-model="finish"
            :label="$t('ui.studio.floor.finish')"
            :options="finishOptions"
          />
          <ToolButton
            icon="check"
            variant="icon"
            class="size-8! border-line! bg-paper!"
            :disabled="pending || finish === room.mat"
            @click="setFloor"
          >
            {{ $t('ui.apply.to.selected.room') }}
          </ToolButton>
        </div>
        <p
          v-else
          class="m-0 text-xs text-mute"
        >
          {{ $t('ui.select.a.room.first') }}
        </p>
      </div>
    </section>
    <section class="grid gap-2 rounded-xl border border-line bg-paper p-3">
      <div class="flex min-w-0 items-center justify-between gap-2">
        <h3 class="m-0 flex items-center gap-2 text-[13px] font-semibold tracking-tight">
          <AppIcon
            name="armchair"
            :size="16"
            class="text-accent-700"
          />
          {{ $t('ui.furniture') }}
        </h3>
        <span
          v-if="furniture"
          class="truncate text-[11px] text-mute"
        >
          {{ translateName(furniture.name || furniture.type) }}
        </span>
      </div>
      <div
        v-if="furniture"
        :key="furniture.id"
        class="grid grid-cols-2 gap-1.5 @max-[250px]/materials:grid-cols-1"
      >
        <StudioColorField
          :label="$t('ui.studio.furniture.color')"
          :color="
            normalizeHex(furniture.color) || normalizeHex(typeColor(furniture.type)) || '#eeeeee'
          "
          :disabled="pending"
          @save="setFurniture('color', $event)"
        />
        <StudioColorField
          :label="$t('ui.editor.furniture.frame.wood.color')"
          :color="normalizeHex(furniture.frameColor) || '#c8ab8d'"
          :disabled="pending"
          @save="setFurniture('frameColor', $event)"
        />
      </div>
      <p
        v-else
        class="m-0 text-xs text-mute"
      >
        {{ $t('ui.select.furniture.in.two.d.three.d.first') }}
      </p>
    </section>
    <p
      v-if="error"
      class="m-0 text-xs text-red-700"
      role="alert"
    >
      {{ $t('ui.studio.finish.error') }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import ChoiceTiles from './ChoiceTiles.vue';
import SelectMenu from './SelectMenu.vue';
import StudioColorField from './StudioColorField.vue';
import ToolButton from './ToolButton.vue';
import { t, translateName } from '../i18n/index.ts';
import { typeColor } from '../data/catalog.ts';
import { normalizeHex } from '../materials/colorSpectrum.ts';
import { defaultFinishes } from '../materials/projectFinishes.ts';
import { FINISHES } from '../services/designStudio.ts';
import { getEditorHost } from '../services/editorHost.ts';
import { homeRecordState } from '../stores/homeRecordState.ts';
import { viewState } from '../stores/viewState.ts';
import type { PropType } from 'vue';
import type { NoteTarget, Project } from '../types/project.ts';

const props = defineProps({
  project: { type: Object as PropType<Partial<Project>>, required: true },
});
const tool = defineModel('tool', { type: String, required: true });
const lighting = defineModel('lighting', { type: String, required: true });
const quality = defineModel('quality', { type: String, required: true });
const lightOptions = [
  { value: 'day', label: 'ui.day', icon: 'sun' },
  { value: 'evening', label: 'ui.evening', icon: 'lightbulb' },
  { value: 'night', label: 'ui.night', icon: 'moon' },
];
const toolOptions = [
  { value: 'translate', label: 'ui.translate.gizmo', icon: 'move' },
  { value: 'rotate', label: 'ui.rotate.gizmo', icon: 'rotate-right' },
  { value: 'scale', label: 'ui.scale.gizmo', icon: 'maximize' },
  { value: 'off', label: 'ui.disable.gizmo', icon: 'pointer' },
];
const qualityOptions = computed(() => [
  { value: 'low', label: t('ui.power.saving') },
  { value: 'medium', label: t('ui.balanced') },
  { value: 'high', label: t('ui.high.quality') },
]);
const paintSurfaces = [
  { key: 'wallColor', label: 'ui.studio.wall.color' },
  { key: 'ceilingColor', label: 'ui.studio.ceiling.color' },
] as const;
const target = computed(
  () => homeRecordState.target as Exclude<NoteTarget, { kind: 'project' }> | null,
);
const room = computed(() => {
  const item = target.value?.kind === 'room' && props.project.rooms?.[target.value.id];
  return item ? { ...item } : null;
});
const furniture = computed(() => {
  const item =
    target.value?.kind === 'furniture'
      ? props.project.furniture?.find((item) => item.id === target.value!.id)
      : null;
  return item ? { ...item } : null;
});
const paints = computed(() => ({ ...defaultFinishes, ...props.project.finishes }));
const finishOptions = computed(() =>
  Object.entries(FINISHES).map(([value, material]) => ({ value, label: t(material.i18nKey) })),
);
const finish = ref<string | undefined>('wood');
const error = ref(false);
const pending = ref(false);
watch(
  () => [target.value?.id, room.value?.mat],
  ([, material]) => {
    finish.value = FINISHES[material as string] ? material : 'wood';
  },
  { immediate: true },
);

async function openScene() {
  const host = await getEditorHost();
  await host.setView('3d');
}
async function apply(label: string, operation: (project: Project) => unknown) {
  if (pending.value) return;
  pending.value = true;
  error.value = false;
  try {
    const host = await getEditorHost();
    const result = await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host.getRevision(),
      label,
      operations: [operation(host.getProject())],
    });
    error.value = result.persistence === 'failed';
  } catch {
    error.value = true;
  } finally {
    pending.value = false;
  }
}
function paint(property: string, value: string) {
  return apply('Update paint finishes', (project) => ({
    type: 'setProjectFinishes',
    finishes: { ...defaultFinishes, ...project.finishes, [property]: value },
  }));
}
function setFloor() {
  const id = target.value?.id;
  const mat = finish.value;
  if (room.value)
    return apply('Update room finish', () => ({ type: 'updateRoom', id, patch: { mat } }));
}
function setFurniture(property: string, value: string) {
  const id = furniture.value?.id;
  if (id)
    return apply('Update furniture finish', () => ({
      type: 'updateFurniture',
      id,
      patch: { [property]: value },
    }));
}
</script>
