<template>
  <section
    class="grid min-w-0 gap-3"
    data-testid="replacement-fit"
  >
    <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.fit.intro') }}</p>
    <div class="flex flex-wrap gap-2">
      <ToolButton
        v-if="draft.example || !hasInput"
        :icon="draft.example ? 'ruler' : 'play'"
        variant="outline"
        @click="draft = newFitDraft(!draft.example)"
      >
        {{ $t(draft.example ? 'ui.fit.own' : 'ui.fit.example') }}
      </ToolButton>
    </div>
    <p
      v-if="draft.example"
      class="m-0 rounded-lg bg-sheet px-3 py-2 text-xs text-graphite"
    >
      {{ $t('ui.fit.example.hint') }}
    </p>
    <label v-else-if="roomOptions.length > 1">
      {{ $t('ui.rooms.2') }}
      <SelectMenu
        v-model="draft.roomId"
        :options="roomOptions"
        data-testid="fit-room"
      />
    </label>
    <div class="grid grid-cols-2 gap-2">
      <label
        v-for="(option, index) in draft.options"
        :key="index"
      >
        {{ optionTitle(index) }}
        <input
          v-model.trim="option.name"
          :placeholder="$t('ui.item')"
          maxlength="80"
          :data-testid="'fit-model-' + index"
        />
      </label>
      <label
        v-for="(option, index) in draft.options"
        v-show="!draft.example"
        :key="'manual-' + index"
      >
        {{ $t('ui.notes.kind.manual') }}
        <input
          v-model.trim="option.manual"
          :aria-label="`${optionTitle(index)} · ${$t('ui.notes.kind.manual')}`"
          maxlength="200"
          :data-testid="'fit-manual-' + index"
        />
      </label>
    </div>
    <table class="w-full table-fixed border-separate border-spacing-x-1 text-[11px]">
      <thead>
        <tr class="text-start text-mute">
          <th class="w-[30%]" />
          <th scope="col">{{ $t('ui.fit.opening') }}</th>
          <th
            v-for="(_, index) in draft.options"
            :key="index"
            scope="col"
            class="py-1"
          >
            {{ optionTitle(index) }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(dimension, index) in fitDimensions"
          :key="dimension.id"
        >
          <th
            scope="row"
            class="py-1 text-start font-medium text-graphite"
          >
            {{ $t(dimension.label) }}
          </th>
          <td class="py-1 align-top">
            <input
              v-model.number="draft.opening[dimension.id]"
              type="number"
              min="1"
              max="30000"
              inputmode="numeric"
              class="px-1! font-mono tabular-nums"
              :aria-label="`${$t('ui.fit.opening')} · ${$t(dimension.label)}`"
              :data-testid="'fit-opening-' + dimension.id"
            />
          </td>
          <td
            v-for="(option, optionIndex) in draft.options"
            :key="optionIndex"
            class="py-1 align-top"
          >
            <input
              v-model.number="option[dimension.id]"
              type="number"
              min="1"
              max="30000"
              inputmode="numeric"
              class="px-1! font-mono tabular-nums"
              :aria-label="`${optionTitle(optionIndex)} · ${$t(dimension.label)}`"
              :data-testid="`fit-option-${optionIndex}-${dimension.id}`"
            />
            <span
              v-if="results[optionIndex].rows[index].margin !== undefined"
              class="block pt-0.5 text-center font-mono tabular-nums"
              :class="tones[results[optionIndex].rows[index].status]"
            >
              {{ marginText(results[optionIndex].rows[index]) }}
            </span>
          </td>
        </tr>
      </tbody>
    </table>
    <div
      v-if="hasInput"
      class="grid grid-cols-2 gap-2"
      aria-live="polite"
    >
      <div
        v-for="(result, index) in results"
        :key="index"
        class="grid gap-1 rounded-lg border border-line bg-sheet p-2 text-xs"
        :data-testid="'fit-result-' + index"
      >
        <span class="font-medium">{{ modelName(index) }}</span>
        <span :class="tones[result.status]">{{ $t(`ui.fit.status.${result.status}`) }}</span>
        <span
          v-if="result.status !== 'within'"
          class="text-mute"
        >
          {{
            result.rows
              .filter((row) => row.status === result.status)
              .map((row) => $t(fitDimensions.find((dimension) => dimension.id === row.id)!.label))
              .join(' · ')
          }}
        </span>
      </div>
    </div>
    <div
      v-if="room && recordedServices.length"
      class="grid gap-1 rounded-lg border border-line p-2 text-xs text-mute"
    >
      <strong class="font-medium text-ink">{{ $t('ui.fit.services') }}</strong>
      <ul class="m-0 list-none space-y-0.5 p-0">
        <li
          v-for="service in recordedServices"
          :key="service.id"
        >
          <button
            type="button"
            class="h-auto! w-full border-0! bg-transparent! px-0! text-start text-xs! whitespace-normal! text-accent-700"
            @click="
              $emit(
                'show-service',
                service.points.map((point) => point.id),
              )
            "
          >
            {{ service.label }}
          </button>
        </li>
      </ul>
    </div>
    <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.fit.scope') }}</p>
    <div class="flex flex-wrap gap-2">
      <ToolButton
        icon="download"
        variant="outline"
        :disabled="!canReport"
        @click="$emit('download', report)"
      >
        {{ $t('ui.fit.download') }}
      </ToolButton>
      <ToolButton
        v-if="!draft.example"
        icon="plus"
        variant="outline"
        :disabled="!canReport || saving || alreadySaved"
        data-testid="fit-save"
        @click="saveNote"
      >
        {{ $t('ui.notes.save') }}
      </ToolButton>
    </div>
    <p
      v-if="message"
      class="m-0 text-xs text-graphite"
      role="status"
    >
      {{ $t(message) }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import type { ModelRef } from 'vue';
import {
  checkReplacementFit,
  fitDimensions,
  newFitDraft,
  replacementServices,
} from '../homeRecord/replacementFit.ts';
import type { FitDraft } from '../homeRecord/replacementFit.ts';
import type { EditorHost } from '../services/editorHost.ts';
import type { Project } from '../types/project.ts';
import { projectRooms } from '../insights/geometry.ts';
import { localeState, t, translateName } from '../i18n/index.ts';
import { getEditorHost } from '../services/editorHost.ts';
import SelectMenu from './SelectMenu.vue';
import ToolButton from './ToolButton.vue';

type FitRowView = ReturnType<typeof checkReplacementFit>['rows'][number];
const draft = defineModel({ required: true }) as ModelRef<FitDraft>;
defineEmits(['download', 'show-service']);
const project = shallowRef<Project | null>(null);
const saving = ref(false);
const message = ref('');
let host: EditorHost | undefined;
const tones: Record<'within' | 'short' | 'check', string> = {
  within: 'text-sage-700',
  short: 'text-red-700',
  check: 'text-mute',
};
const number = computed(
  () => new Intl.NumberFormat(localeState.locale, { signDisplay: 'exceptZero' }),
);
const marginText = (row: FitRowView): string =>
  row.margin === undefined ? t('ui.fit.status.check') : `${number.value.format(row.margin)} mm`;
const optionTitle = (index: number): string =>
  t('ui.fit.option', { letter: index === 0 ? 'A' : 'B' });
const modelName = (index: number): string => draft.value.options[index].name || optionTitle(index);
const hasInput = computed(
  () =>
    Object.keys(draft.value.opening).some(
      (key) => draft.value.opening[key as keyof FitDraft['opening']],
    ) || draft.value.options.some((option) => Object.values(option).some(Boolean)),
);
const results = computed(() =>
  draft.value.options.map((option) =>
    checkReplacementFit(draft.value.opening as Parameters<typeof checkReplacementFit>[0], option),
  ),
);
const canReport = computed(() =>
  results.value.some((result) => result.rows.some((row) => row.margin !== undefined)),
);
const rooms = computed(() => (project.value ? projectRooms(project.value) : []));
const room = computed(() => rooms.value.find((item) => item.id === draft.value.roomId));
const roomOptions = computed(() => [
  { value: '', label: t('ui.notes.target.project') },
  ...rooms.value.map((item) => ({ value: item.id, label: translateName(item.name) })),
]);
const recordedServices = computed(() => {
  if (!project.value || !room.value || draft.value.example) return [];
  const { systems, unconnected } = replacementServices(project.value, room.value.id);
  return [
    ...systems.map((system) => ({
      id: `system-${system.id}`,
      label: `${t(`ui.systems.kind.${system.kind}`)} · ${[system.label, system.name].filter(Boolean).join(' · ')}`,
      points: system.points,
    })),
    ...Object.entries(unconnected).map(([kind, points]) => ({
      id: `unconnected-${kind}`,
      label: `${t(`ui.systems.kind.${kind}`)} · ${t('ui.systems.unconnected')}`,
      points,
    })),
  ];
});
const report = computed(() =>
  [
    t('ui.fit.title'),
    ...(draft.value.example ? [t('ui.fit.example')] : []),
    ...(room.value ? [translateName(room.value.name)] : []),
    ...results.value.flatMap((result, index) => [
      '',
      `${modelName(index)} · ${t(`ui.fit.status.${result.status}`)}`,
      ...(draft.value.options[index].manual
        ? [`${t('ui.notes.kind.manual')} · ${draft.value.options[index].manual}`]
        : []),
      ...fitDimensions.map(({ id, label }, offset) => {
        const available = draft.value.opening[id] || '—';
        const required = draft.value.options[index][id] || '—';
        return `${t(label)} · ${t('ui.fit.opening')} ${available} mm / ${optionTitle(index)} ${required} mm · ${marginText(result.rows[offset])}`;
      }),
    ]),
    ...(recordedServices.value.length
      ? ['', t('ui.fit.services'), ...recordedServices.value.map((service) => service.label)]
      : []),
    '',
    t('ui.fit.scope'),
  ].join('\n'),
);
const saveableReport = computed(() => report.value.slice(0, 4000));
const target = computed(() =>
  room.value ? { kind: 'room', id: room.value.id } : { kind: 'project' },
);
const alreadySaved = computed(() =>
  project.value?.notes?.some(
    (note) =>
      note.status === 'proposed' &&
      note.text === saveableReport.value &&
      note.target.kind === target.value.kind &&
      (note.target as { id?: string }).id === target.value.id,
  ),
);

function refresh(): void {
  if (!host) return;
  project.value = host.getProject();
  if (draft.value.roomId && !room.value) draft.value.roomId = '';
}
onMounted(async () => {
  window.addEventListener('floorplan:project-change', refresh);
  host = await getEditorHost();
  refresh();
});
onUnmounted(() => window.removeEventListener('floorplan:project-change', refresh));

async function saveNote(): Promise<void> {
  if (!host || draft.value.example || !canReport.value || alreadySaved.value || saving.value)
    return;
  saving.value = true;
  message.value = '';
  const text = saveableReport.value;
  try {
    const result = await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host.getRevision(),
      label: 'Save replacement fit check',
      operations: [
        {
          type: 'addNote',
          target: target.value,
          kind: 'measurement',
          text,
          source: 'inferred',
          status: 'proposed',
        },
      ],
    });
    refresh();
    message.value = result.persistence === 'failed' ? 'ui.notes.error.save' : 'ui.fit.saved';
  } catch {
    message.value = 'ui.notes.error.save';
  } finally {
    saving.value = false;
  }
}
</script>
