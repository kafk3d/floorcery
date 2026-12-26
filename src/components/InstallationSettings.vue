<template>
  <section
    class="grid gap-4 px-5 py-4"
    aria-labelledby="installationTitle"
    data-testid="installation-settings"
  >
    <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div>
        <h3
          id="installationTitle"
          class="text-[13px] font-medium"
        >
          {{ $t('ui.installation.title') }}
        </h3>
        <p class="mt-0.5 text-[12px] leading-relaxed text-mute">
          {{ $t('ui.installation.description') }}
        </p>
      </div>
      <div
        class="flex flex-wrap gap-1.5"
        role="group"
        :aria-label="$t('ui.installation.presets')"
      >
        <button
          v-for="preset in installationPresets"
          :key="preset.country"
          type="button"
          :class="btnOutlineClass"
          :data-preset="preset.country"
          @click="applyPreset(preset)"
        >
          {{ countryName(preset.country) }}
        </button>
      </div>
    </div>
    <div class="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-4">
      <label
        v-for="type in heightTypes"
        :key="type"
        class="flex min-w-0 flex-col justify-end gap-1 text-[12px] text-mute"
      >
        <span>{{ $t(heightLabels[type]) }} (mm)</span>
        <input
          type="number"
          :min="heightLimits.min"
          :max="heightLimits.max"
          step="10"
          :class="inputClass"
          :value="defaultHeight(installation, type)"
          :data-height="type"
          @change="setHeight(type, $event.target as HTMLInputElement)"
        />
      </label>
    </div>
    <div class="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_220px] sm:items-center">
      <label
        for="installationFace"
        class="text-[12px] text-mute"
      >
        {{ $t('ui.installation.face') }}
      </label>
      <SelectMenu
        id="installationFace"
        :model-value="installation?.socketStandard ?? 'eu'"
        :options="
          serviceOptions.standard.map((value) => ({
            value,
            label: $t(`ui.service.standard.${value}`),
          }))
        "
        @update:model-value="setFace"
      />
    </div>
    <p
      role="status"
      class="m-0 text-[12px] leading-relaxed empty:hidden"
      :class="failed ? 'text-red-700' : 'text-mute'"
      data-testid="installation-status"
    >
      {{ message }}
    </p>
    <fieldset class="m-0 grid min-w-0 gap-2 border-0 p-0">
      <legend class="mb-1 p-0 text-[13px] font-medium">{{ $t('ui.standards.title') }}</legend>
      <p class="m-0 text-[12px] leading-relaxed text-mute">
        {{ $t('ui.standards.description') }}
      </p>
      <div
        v-for="standard in standards"
        :key="standard.id"
        class="flex items-start gap-3 rounded-lg border border-line p-3"
        :data-standard="standard.id"
      >
        <CheckControl
          :id="`standard-${standard.id}`"
          class="mt-px"
          :model-value="chosen.includes(standard.id)"
          :aria-describedby="`standard-${standard.id}-scope`"
          @update:model-value="toggleStandard(standard.id, $event)"
        />
        <div class="min-w-0 flex-1">
          <label
            :for="`standard-${standard.id}`"
            class="block cursor-pointer text-[13px] leading-snug font-medium"
          >
            {{ $t(standard.name) }}
            <span class="font-normal text-mute">· {{ countryName(standard.country) }}</span>
          </label>
          <p
            :id="`standard-${standard.id}-scope`"
            class="m-0 mt-0.5 text-[12px] leading-relaxed text-mute"
          >
            {{ $t(standard.scope) }}
          </p>
          <p class="m-0 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
            <span
              v-if="auditOf(standard.id)"
              class="font-medium"
              :class="auditOf(standard.id)!.gaps ? 'text-ink' : 'text-sage-700'"
              data-testid="standard-result"
            >
              {{
                auditOf(standard.id)!.gaps
                  ? $t('ui.standards.gaps', { count: auditOf(standard.id)!.gaps })
                  : $t('ui.standards.none')
              }}
            </span>
            <a
              :href="standard.source"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-6 items-center text-accent-700 underline underline-offset-2"
              :aria-label="`${$t('ui.standards.source')} · ${$t(standard.name)}`"
            >
              {{ $t('ui.standards.source') }}
            </a>
          </p>
        </div>
      </div>
      <button
        v-if="totalGaps"
        type="button"
        :class="btnOutlineClass"
        class="justify-self-start"
        data-testid="show-gaps"
        @click="$emit('review')"
      >
        {{ $t('ui.standards.show') }}
      </button>
    </fieldset>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import CheckControl from './CheckControl.vue';
import SelectMenu from './SelectMenu.vue';
import { btnOutlineClass, inputClass } from './ui.ts';
import { localeState, t } from '../i18n/index.ts';
import { getEditorHost } from '../services/editorHost.ts';
import { allFurniture } from '../architecture/core/levels.ts';
import { serviceOptions } from '../furniture/models/serviceTypes.ts';
import {
  defaultHeight,
  heightLimits,
  installationPresets,
} from '../installation/installationSettings.ts';
import { heightTypes, standardIds, standards } from '../installation/standards.ts';
import type { EditorHost } from '../services/editorHost.ts';
import type { ServiceStandard } from '../furniture/models/serviceTypes.ts';
import type {
  Installation,
  InstallationPatch,
  InstallationPreset,
} from '../installation/installationSettings.ts';
import type { HeightType, StandardId } from '../installation/standards.ts';
import type { InsightsResult } from '../insights/insightEngine.ts';

defineEmits<{ review: [] }>();
const heightLabels: Record<HeightType, string> = {
  socket: 'ui.catalog.services.socket',
  dataoutlet: 'ui.catalog.services.data.outlet',
  switch: 'ui.catalog.services.switch',
  sconce: 'ui.catalog.services.wall.light',
};
let host: EditorHost | undefined;
let mounted = false;
const installation = ref<Installation | undefined>(),
  audits = ref<InsightsResult['standards']>([]),
  failed = ref(false),
  message = ref('');
const chosen = computed(() => installation.value?.standards || []);
const totalGaps = computed(() => audits.value.reduce((sum, audit) => sum + audit.gaps, 0));
const auditOf = (id: string) => audits.value.find((audit) => audit.id === id);
const countryName = (code: string): string =>
  new Intl.DisplayNames([localeState.locale], { type: 'region' }).of(code) || code;
function refresh(): void {
  if (!host) return;
  installation.value = host.getProject().installation;
  audits.value = (host.getInsights() as unknown as InsightsResult).standards;
}
const placedPoints = (): string[] =>
  allFurniture(host!.getProject()).map((item) =>
    JSON.stringify([item.id, item.elev, item.standard]),
  );
let queue: Promise<void> = Promise.resolve();
const save = (patch: () => InstallationPatch): Promise<void> =>
  (queue = queue.then(() => commit(patch())));
async function commit(patch: InstallationPatch): Promise<void> {
  if (!host) return;
  failed.value = false;
  message.value = '';
  const before = new Set(placedPoints());
  try {
    await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host.getRevision(),
      label: 'Update sockets and switches',
      operations: [{ type: 'setInstallation', patch, moveExisting: true }],
    });
    const count = placedPoints().filter((point) => !before.has(point)).length;
    if (count) message.value = t('ui.installation.moved', { count });
  } catch {
    failed.value = true;
    message.value = t('ui.installation.error');
  } finally {
    refresh();
  }
}
function setHeight(type: HeightType, input: HTMLInputElement): void {
  const value = Math.round(Number(input.value));
  if (!input.value || value < heightLimits.min || value > heightLimits.max) {
    input.value = String(defaultHeight(installation.value, type));
    failed.value = true;
    message.value = t('ui.installation.limits', { min: heightLimits.min, max: heightLimits.max });
    return;
  }
  save(() => ({ heights: { [type]: value } }));
}
const setFace = (value: string): Promise<void> =>
  save(() => ({ socketStandard: value as ServiceStandard }));
const applyPreset = ({ heights, socketStandard, standards }: InstallationPreset): Promise<void> =>
  save(() => ({ heights, socketStandard, standards }));
const toggleStandard = (id: StandardId, on: boolean): Promise<void> =>
  save(() => ({
    standards: standardIds.filter((value) => (value === id ? on : chosen.value.includes(value))),
  }));
onMounted(async () => {
  mounted = true;
  host = await getEditorHost();
  if (!mounted) return;
  refresh();
  window.addEventListener('floorplan:project-change', refresh);
});
onUnmounted(() => {
  mounted = false;
  window.removeEventListener('floorplan:project-change', refresh);
});
</script>
