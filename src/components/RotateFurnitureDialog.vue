<template>
  <Teleport to="body">
    <dialog
      id="rotateFurnitureDialog"
      aria-labelledby="rotateFurnitureTitle"
      class="w-[min(420px,calc(100%-32px))] rounded-2xl border border-line bg-paper p-6 text-sm text-ink shadow-float backdrop:bg-ink/40 backdrop:backdrop-blur-[2px] [&_h3]:mb-3 [&_h3]:text-lg [&_h3]:font-semibold"
    >
      <form id="rotateFurnitureForm">
        <h3
          id="rotateFurnitureTitle"
          class="mb-1 text-[15px] font-semibold tracking-tight"
        >
          {{ tr('ui.editor.custom.furniture.rotation') }}
        </h3>
        <p class="muted text-xs leading-relaxed text-mute">
          {{
            tr(
              'ui.editor.enter.rotation.angle.positive.is.clockwise.negative.is.counter.clockwise.multi.selection.or.groups.rotate',
            )
          }}
        </p>
        <div :class="formClass">
          <label for="rotateFurnitureAngle">
            {{ tr('ui.editor.rotation.angle') }}
            <input
              id="rotateFurnitureAngle"
              name="degrees"
              type="number"
              value="45"
              step="any"
              required
              autofocus
              inputmode="decimal"
            />
          </label>
        </div>
        <p
          id="rotateFurnitureError"
          class="rotate-furniture-error mt-2 text-sm text-red-600"
          role="alert"
          hidden
        >
          {{ tr('ui.editor.please.enter.a.valid.rotation.angle') }}
        </p>
        <div class="actions mt-4 flex flex-wrap items-center justify-end gap-1.5">
          <button
            :class="[btnClass, 'primary']"
            type="submit"
          >
            {{ tr('ui.prop.rotate') }}
          </button>
          <button
            :class="btnOutlineClass"
            type="button"
            id="cancelFurnitureRotation"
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
