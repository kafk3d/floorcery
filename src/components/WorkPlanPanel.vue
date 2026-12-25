<template>
  <div
    class="grid grid-cols-[minmax(0,1fr)] gap-3"
    data-testid="work-plan"
  >
    <label>
      {{ $t('ui.work.start') }}
      <input
        type="date"
        class="min-w-0"
        :value="plan.settings.startDate || ''"
        :disabled="pending"
        data-testid="work-start"
        @change="update({ startDate: ($event.target as HTMLInputElement).value || null })"
      />
    </label>
    <div
      v-if="plan.packages.length"
      class="rounded-lg border border-line bg-sheet p-3"
    >
      <p
        class="m-0 font-mono text-lg tabular-nums"
        data-testid="work-total"
      >
        {{ $t('ui.work.duration', { days: plan.totalDays }) }}
      </p>
      <p
        v-if="plan.finishDate"
        class="mt-1 mb-0 text-xs text-mute"
        data-testid="work-finish"
      >
        {{ $t('ui.work.finish', { date: day(plan.finishDate) }) }}
      </p>
      <p
        v-if="plan.cost.knownMinor"
        class="mt-1 mb-0 text-xs text-mute"
      >
        {{ $t('ui.quote.known') }}: {{ money(plan.cost.knownMinor) }}
      </p>
    </div>
    <p
      v-else
      class="m-0 text-xs leading-relaxed text-mute"
    >
      {{ $t('ui.work.empty') }}
    </p>
    <article
      v-for="item in plan.packages"
      :key="item.id"
      class="grid grid-cols-[minmax(0,1fr)] gap-1 rounded-lg border border-line bg-paper p-2.5 [&.excluded]:opacity-55"
      :class="{ excluded: !item.included }"
      :data-package="item.id"
    >
      <div class="flex items-center gap-2">
        <CheckControl
          :model-value="item.included"
          :disabled="pending"
          :aria-label="`${$t('ui.work.include')}: ${$t(`ui.work.package.${item.id}`)}`"
          @update:model-value="toggle(item.id, $event)"
        />
        <b class="min-w-0 flex-1 truncate text-[13px] text-ink">
          {{ $t(`ui.work.package.${item.id}`) }}
        </b>
        <span
          v-if="item.included"
          class="shrink-0 font-mono text-[11px] text-mute"
        >
          {{ $t('ui.work.duration', { days: item.durationDays }) }}
        </span>
      </div>
      <p class="m-0 text-xs text-graphite">
        {{ quantity(item.quantity) }}
        <template v-if="item.included">
          ·
          {{
            item.startDate
              ? `${day(item.startDate)} – ${day(item.endDate)}`
              : $t('ui.work.range', { from: item.startDay, to: item.endDay })
          }}
        </template>
      </p>
      <p
        v-if="item.materials"
        class="m-0 text-xs text-mute"
      >
        {{
          $t('ui.quote.partitions.detail', {
            sheets: item.materials.drywallSheets,
            studs: item.materials.studs,
          })
        }}
      </p>
      <p class="m-0 truncate text-xs text-mute">{{ roomNames(item.rooms) }}</p>
      <div
        v-if="item.included"
        class="flex items-center justify-between gap-2"
      >
        <span class="text-xs text-mute">
          {{
            item.cost.knownMinor
              ? money(item.cost.knownMinor) + (item.cost.complete ? '' : ' +')
              : ''
          }}
        </span>
        <SelectMenu
          variant="compact"
          trigger-class="h-7! w-auto max-w-40 pointer-coarse:h-10!"
          placement="bottom-end"
          :model-value="item.status"
          :disabled="pending"
          :label="`${$t('ui.work.status')}: ${$t(`ui.work.package.${item.id}`)}`"
          :options="
            ['todo', 'doing', 'done'].map((status) => ({
              value: status,
              label: $t(`ui.work.status.${status}`),
            }))
          "
          @update:model-value="update({ status: { [item.id]: $event } })"
        />
      </div>
    </article>
    <section
      v-if="plan.packages.length"
      class="grid gap-1"
    >
      <h3 class="m-0 text-[12px] font-medium text-mute">{{ $t('ui.work.rooms') }}</h3>
      <p
        v-for="room in plan.rooms.filter((value) => value.fromDay)"
        :key="room.id"
        class="m-0 text-xs text-graphite"
      >
        {{ $t('ui.work.room.range', { room: room.name, from: room.fromDay, to: room.toDay }) }}
      </p>
      <p
        v-if="usable.length"
        class="m-0 text-xs text-sage-700"
      >
        {{ $t('ui.work.usable', { rooms: usable.join(', ') }) }}
      </p>
    </section>
    <p class="m-0 text-[11px] leading-relaxed text-mute">{{ $t('ui.work.note') }}</p>
  </div>
</template>
<script setup lang="ts">
import SelectMenu from './SelectMenu.vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { getEditorHost } from '../services/editorHost.ts';
import { createWorkPlan } from '../estimates/workPlan.ts';
import { formatMoney } from '../catalog/contracts.ts';
import { localeState, t } from '../i18n/index.ts';
import CheckControl from './CheckControl.vue';
import type { EditorHost } from '../services/editorHost.ts';
import type { WorkPackage, WorkPackageId } from '../estimates/workPlan.ts';
import type { Project, WorkPlanSettings } from '../types/project.ts';

let host: EditorHost | undefined;
let mounted = false;
const project = ref({ furniture: [], rooms: {} } as Project),
  pending = ref(false);
const plan = computed(() => createWorkPlan(project.value));
const usable = computed(() =>
  plan.value.rooms.filter((room) => !room.fromDay).map((room) => room.name),
);
const money = (minor: number) => formatMoney(minor, plan.value.cost.currency, localeState.locale);
const day = (date: string | undefined) =>
  new Date(`${date}T00:00:00`).toLocaleDateString(localeState.locale, {
    day: 'numeric',
    month: 'short',
  });
function quantity({ value, unit }: WorkPackage['quantity']): string {
  if (unit === 'rooms') return t('ui.work.unit.rooms', { value });
  if (unit === 'items') return t('ui.work.unit.items', { value });
  if (unit === 'points') return t('ui.work.unit.points', { value });
  return `${Number(value.toFixed(1)).toLocaleString(localeState.locale)} ${unit === 'm2' ? 'm²' : unit}`;
}
function roomNames(ids: string[]): string {
  return (
    ids
      .map((id) => plan.value.rooms.find((room) => room.id === id)?.name)
      .filter(Boolean) as string[]
  ).join(', ');
}
function refresh() {
  if (host) project.value = host.getProject();
}
async function update(patch: Partial<WorkPlanSettings>): Promise<void> {
  if (!host || pending.value) return;
  pending.value = true;
  try {
    await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host.getRevision(),
      label: 'Update work plan',
      operations: [{ type: 'updateWorkPlan', patch }],
    });
  } finally {
    pending.value = false;
    refresh();
  }
}
function toggle(id: WorkPackageId, included: boolean): Promise<void> {
  const excluded = new Set(plan.value.settings.excluded || []);
  if (included) excluded.delete(id);
  else excluded.add(id);
  return update({ excluded: [...excluded] });
}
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
