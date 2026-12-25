<template>
  <Teleport to="body">
    <dialog
      id="houseDialog"
      aria-labelledby="houseDialogTitle"
      class="w-[min(520px,calc(100%-32px))] rounded-2xl border border-line bg-paper p-6 text-sm text-ink shadow-float backdrop:bg-ink/40 backdrop:backdrop-blur-[2px] [&_h3]:mb-3 [&_h3]:text-lg [&_h3]:font-semibold [&_p]:my-3"
    >
      <form method="dialog">
        <h3
          id="houseDialogTitle"
          class="mb-1 text-[15px] font-semibold tracking-tight"
        >
          {{ tr('ui.editor.house.dimensions.blank.layout') }}
        </h3>
        <p>
          {{
            tr(
              'ui.editor.set.length.and.width.based.on.floor.area.excluding.exterior.wall.thickness.units.meters',
            )
          }}
        </p>
        <div :class="formClass">
          <label>
            {{ tr('ui.editor.house.width.m') }}
            <input
              id="houseWidth"
              type="number"
              min="1"
              max="50"
              step="0.01"
              required
            />
          </label>
          <label>
            {{ tr('ui.editor.house.depth.m') }}
            <input
              id="houseDepth"
              type="number"
              min="1"
              max="50"
              step="0.01"
              required
            />
          </label>
        </div>
        <p id="houseArea"></p>
        <p class="muted text-xs leading-relaxed text-mute">
          {{
            tr(
              'ui.editor.applying.dimensions.scales.walls.floors.and.openings.and.adjusts.furniture.positions.furniture.sizes.rema',
            )
          }}
        </p>
        <p class="muted text-xs leading-relaxed text-mute">
          {{
            tr(
              'ui.editor.creating.a.blank.layout.replaces.the.current.design.retaining.four.exterior.walls.and.empty.floor.undo.is',
            )
          }}
        </p>
        <div class="actions mt-4 flex flex-wrap items-center justify-end gap-1.5">
          <button
            :class="[btnClass, 'primary']"
            type="button"
            id="resizeHouse"
          >
            {{ tr('ui.editor.apply.dimensions') }}
          </button>
          <button
            :class="btnOutlineClass"
            type="button"
            id="newEmptyHouse"
          >
            {{ tr('ui.editor.new.blank.layout') }}
          </button>
          <button
            :class="btnOutlineClass"
            value="cancel"
          >
            {{ tr('ui.cancel') }}
          </button>
        </div>
      </form>
    </dialog>
  </Teleport>
</template>
<script setup lang="ts">
import { btnClass, btnOutlineClass, formClass } from './ui.ts';
import { computed } from 'vue';
import { localeState, t } from '../i18n/index.ts';
import type { TranslateParams } from '../types/editor.ts';
const isEn = computed(() => localeState.locale === 'en');
const isZh = computed(() => (localeState.locale || '').startsWith('zh'));
const tr = (text: string, params?: TranslateParams): string => t(text, params);
</script>
