<template>
  <div
    class="pointer-events-auto flex items-center gap-0.5 p-[3px] pointer-coarse:p-px"
    :class="[
      floatingClass,
      levelState.levels.length < 2 && (viewState.readOnly ? 'hidden' : '@max-md/stage:hidden'),
    ]"
    data-level-switcher
  >
    <ToolButton
      icon="chevron-down"
      variant="icon"
      class="@max-xl/stage:hidden"
      data-level-step="down"
      :disabled="!lower"
      :title="`${$t('ui.levels.down')} (PgDn)`"
      @click="choose(lower?.id)"
    >
      {{ $t('ui.levels.down') }}
    </ToolButton>
    <MenuPopover
      name="levels"
      icon="levels"
      :label="active ? levelName(active) : $t('ui.levels.title')"
      show-label
      placement="top-start"
      label-class="max-w-36 @max-xl/stage:hidden"
      panel-class="w-72"
    >
      <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ $t('ui.levels.title') }}</p>
      <div data-level-list>
        <button
          v-for="level in ordered"
          :key="level.id"
          type="button"
          :data-level="level.id"
          :aria-current="level.active ? 'true' : undefined"
          :class="[btnRowClass, level.active && 'on']"
          @click="choose(level.id)"
        >
          <AppIcon
            name="levels"
            :size="16"
          />
          <span class="min-w-0 flex-1 truncate text-left">{{ levelName(level) }}</span>
          <span class="font-mono text-[11px] text-faint tabular-nums">
            {{ elevation(level.elevation) }}
          </span>
        </button>
      </div>
      <template v-if="!viewState.readOnly">
        <div class="mx-1 my-1 h-px bg-line"></div>
        <ToolButton
          icon="level-above"
          variant="row"
          data-level-add="above"
          :disabled="full"
          @click="add('above', 'exterior')"
        >
          {{ $t('ui.levels.add.above') }}
        </ToolButton>
        <ToolButton
          icon="level-below"
          variant="row"
          data-level-add="below"
          :disabled="full"
          @click="add('below', 'exterior')"
        >
          {{ $t('ui.levels.add.below') }}
        </ToolButton>
        <ToolButton
          icon="copy-plus"
          variant="row"
          data-level-duplicate
          :disabled="full"
          @click="add('above', 'all')"
        >
          {{ $t('ui.levels.duplicate') }}
        </ToolButton>
        <template v-if="active">
          <div class="mx-1 my-1 h-px bg-line"></div>
          <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ levelName(active) }}</p>
          <div :class="[formClass, 'px-2.5 pb-2']">
            <label class="col-span-full">
              {{ $t('ui.levels.name') }}
              <input
                type="text"
                data-level-name
                maxlength="60"
                :value="active.name || ''"
                :placeholder="defaultName(active)"
                @change="rename"
              />
            </label>
            <label>
              {{ $t('ui.levels.height') }} (mm)
              <input
                type="number"
                data-level-height
                min="1000"
                max="10000"
                step="10"
                :value="active.height"
                @change="setHeight"
              />
            </label>
            <label>
              {{ $t('ui.levels.slab') }} (mm)
              <input
                type="number"
                data-level-slab
                min="0"
                max="1500"
                step="10"
                :value="active.slab"
                @change="setSlab"
              />
            </label>
          </div>
          <ToolButton
            v-if="levelState.levels.length > 1"
            icon="trash"
            variant="row"
            class="danger"
            data-level-delete
            @click="remove"
          >
            {{ $t('ui.levels.delete') }}
          </ToolButton>
        </template>
      </template>
    </MenuPopover>
    <ToolButton
      icon="chevron-up"
      variant="icon"
      class="@max-xl/stage:hidden"
      data-level-step="up"
      :disabled="!upper"
      :title="`${$t('ui.levels.up')} (PgUp)`"
      @click="choose(upper?.id)"
    >
      {{ $t('ui.levels.up') }}
    </ToolButton>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from './AppIcon.vue';
import MenuPopover from './MenuPopover.vue';
import ToolButton from './ToolButton.vue';
import { btnRowClass, floatingClass, formClass, labelClass } from './ui.ts';
import { viewState } from '../stores/viewState.ts';
import { levelState } from '../stores/levelState.ts';
import { getEditorHost } from '../services/editorHost.ts';
import { localeState, t } from '../i18n/index.ts';
import { maxLevels } from '../architecture/core/levels.ts';

import type { LevelRow } from '../architecture/core/levels.ts';
const ordered = computed<LevelRow[]>(() => [...levelState.levels].reverse());
const index = computed(() => levelState.levels.findIndex((level: LevelRow) => level.active));
const active = computed<LevelRow | null>(() => levelState.levels[index.value] || null);
const upper = computed<LevelRow | null>(() => levelState.levels[index.value + 1] || null);
const lower = computed<LevelRow | null>(() =>
  index.value > 0 ? levelState.levels[index.value - 1] : null,
);
const full = computed(() => levelState.levels.length >= maxLevels);
const defaultName = (level: LevelRow): string => t('ui.levels.default', { n: level.index + 1 });
const levelName = (level: LevelRow): string => level.name || defaultName(level);
const metres = computed(
  () =>
    new Intl.NumberFormat(localeState.locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: 'exceptZero',
    }),
);
const elevation = (mm: number): string => `${metres.value.format(mm / 1000)} m`;
const report = (error: unknown) =>
  window.dispatchEvent(
    new CustomEvent('floorplan:toast', {
      detail: (error as Error | undefined)?.message || String(error),
    }),
  );
async function apply(operations: Record<string, unknown>[], label: string) {
  const host = await getEditorHost();
  try {
    return await host.applyBatch(
      {
        requestId: `levels-${globalThis.crypto.randomUUID()}`,
        expectedRevision: host.getRevision(),
        label,
        operations,
      },
      { origin: 'user' },
    );
  } catch (error) {
    report(error);
    return null;
  }
}
async function choose(id: string | null | undefined): Promise<void> {
  if (!id || id === levelState.activeId) return;
  (await getEditorHost()).setActiveLevel(id);
}
function freshId(): string {
  const used = new Set(levelState.levels.map((level: LevelRow) => level.id));
  let n = levelState.levels.length + 1;
  while (used.has(`level-${n}`)) n++;
  return `level-${n}`;
}
async function add(position: 'above' | 'below', copy: 'exterior' | 'all'): Promise<void> {
  const id = freshId();
  const result = await apply(
    [{ type: 'addLevel', level: { id }, position, relativeTo: levelState.activeId, copy }],
    copy === 'all' ? 'Duplicate level' : 'Add level',
  );
  if (result) await choose(id);
}
function rename(event: Event): void {
  const name = (event.target as HTMLInputElement).value.trim();
  apply(
    [{ type: 'updateLevel', id: levelState.activeId, patch: { name: name || null } }],
    'Rename level',
  );
}
function setHeight(event: Event): void {
  const value = Math.round(Number((event.target as HTMLInputElement).value));
  if (!Number.isFinite(value)) return;
  apply(
    [
      {
        type: 'updateArchitecture',
        levelId: levelState.activeId,
        patch: { ceilingHeight: Math.min(10000, Math.max(1000, value)) },
      },
    ],
    'Level height',
  );
}
function setSlab(event: Event): void {
  const value = Math.round(Number((event.target as HTMLInputElement).value));
  if (!Number.isFinite(value)) return;
  apply(
    [
      {
        type: 'updateLevel',
        id: levelState.activeId,
        patch: { slab: Math.min(1500, Math.max(0, value)) },
      },
    ],
    'Level slab',
  );
}
function remove(): void {
  if (!active.value || !confirm(t('ui.levels.delete.confirm', { name: levelName(active.value) })))
    return;
  apply([{ type: 'removeLevel', id: active.value.id, removeContent: true }], 'Delete level');
}
</script>
