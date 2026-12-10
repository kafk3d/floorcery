<template>
  <header
    data-tour="topbar"
    class="office-ribbon relative z-40 col-span-full flex min-w-0 items-center gap-1 border-b border-line bg-paper px-2 sm:gap-2 sm:px-3"
  >
    <div class="flex min-w-0 flex-1 items-center gap-1">
      <a
        :href="homeUrl"
        class="flex shrink-0 items-center gap-2 rounded-lg py-1 pr-1.5 pl-1 transition-colors hover:bg-ink/[0.05]"
        :aria-label="`Floorcery · ${$t('ui.home')}`"
      >
        <img
          :src="logo"
          width="22"
          height="22"
          alt=""
          class="size-[22px] shrink-0"
        />
        <b
          id="brandTitle"
          class="text-[14px] font-semibold tracking-tight max-md:hidden"
        >
          Floorcery
        </b>
      </a>
      <span
        :class="dividerClass"
        class="max-md:hidden"
      ></span>
      <RoomLayoutPicker home />
      <ToolButton
        id="houseSettings"
        icon="compass"
        variant="icon"
        class="max-sm:hidden!"
      >
        {{ $t('ui.house.dimensions.blank.layout') }}
      </ToolButton>
      <span
        id="subtitle"
        class="ml-1 min-w-0 truncate font-mono text-[11px] text-faint max-2xl:hidden"
      >
        {{ $t('ui.editor.interior.design.studio') }}
      </span>
    </div>
    <div class="flex shrink-0 items-center gap-1">
      <ToolButton
        id="undo"
        icon="undo"
        variant="icon"
      >
        {{ $t('ui.undo') }}
      </ToolButton>
      <ToolButton
        id="redo"
        icon="redo"
        variant="icon"
        class="max-sm:hidden!"
      >
        {{ $t('ui.redo') }}
      </ToolButton>
      <span
        :class="dividerClass"
        class="max-sm:hidden"
      ></span>
      <div
        id="viewSeg"
        class="grp seg flex items-center gap-0.5 rounded-lg bg-ink/[0.05] p-0.5 in-[body.busy]:pointer-events-none [&_.btn]:h-7 [&_.btn]:px-2.5 [&_.btn]:text-mute [&_.pill]:hidden max-sm:[&_.ribbon-button-text]:hidden not-in-[body.m3d]:[&_[data-view='2d']]:bg-paper not-in-[body.m3d]:[&_[data-view='2d']]:text-ink not-in-[body.m3d]:[&_[data-view='2d']]:shadow-sm in-[body.m3d]:[&_[data-view='3d']]:bg-paper in-[body.m3d]:[&_[data-view='3d']]:text-ink in-[body.m3d]:[&_[data-view='3d']]:shadow-sm"
        :title="$t('ui.editor.switch.2d.3d.t')"
        data-en-title="Switch 2D / 3D (T)"
      >
        <span class="pill hidden"></span>
        <ToolButton
          data-view="2d"
          icon="map"
        >
          {{ $t('ui.two.d.plan') }}
        </ToolButton>
        <ToolButton
          data-view="3d"
          icon="box"
        >
          {{ $t('ui.three.d.scene') }}
        </ToolButton>
      </div>
    </div>
    <div class="flex min-w-0 flex-1 items-center justify-end gap-1">
      <span class="relative inline-flex">
        <ToolButton
          id="insightsToggle"
          icon="lightbulb"
          variant="icon"
          :class="{ on: insightsState.open }"
          :aria-expanded="insightsState.open"
          aria-controls="insightsPanel"
          @click="insightsState.open = !insightsState.open"
        >
          {{ $t('ui.insights.title') }}
        </ToolButton>
        <span
          v-if="insightsState.count"
          aria-hidden="true"
          data-testid="insights-count"
          class="pointer-events-none absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 font-mono text-[10px] leading-none text-paper"
        >
          {{ insightsState.count }}
        </span>
      </span>
      <AgentConnection />
      <MenuPopover
        name="file"
        icon="folder"
        :label="$t('ui.file')"
        show-label
        close-on-select
        panel-class="w-64"
      >
        <ToolButton
          id="exportPng"
          icon="image"
          variant="row"
        >
          {{ $t('ui.export.image') }}
        </ToolButton>
        <ToolButton
          id="printPlan"
          icon="printer"
          variant="row"
          @click="openPrint"
        >
          {{ $t('ui.print.menu') }}
        </ToolButton>
        <ToolButton
          id="contractorPackage"
          icon="folder"
          variant="row"
          @click="contractorPackage"
        >
          {{ $t('ui.package.action') }}
        </ToolButton>
        <ToolButton
          id="exportJson"
          icon="save"
          variant="row"
        >
          {{ $t('ui.export.project.json') }}
        </ToolButton>
        <ToolButton
          id="importJson"
          icon="folder-open"
          variant="row"
        >
          {{ $t('ui.file.import.plan') }}
        </ToolButton>
        <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
        <ToolButton
          id="reset"
          class="danger"
          icon="refresh"
          variant="row"
        >
          {{ $t('ui.file.reset.default') }}
        </ToolButton>
      </MenuPopover>
      <div
        id="langSel"
        class="grp max-md:hidden"
        role="group"
        :aria-label="$t('ui.language')"
      >
        <select
          class="locale-select h-8 max-w-[120px] rounded-lg border border-line bg-paper py-0 pr-7 pl-2.5 text-[12px] text-graphite transition-colors hover:border-rule"
          :value="localeState.locale"
          @change="setLocale($event.target.value)"
          :aria-label="$t('ui.language')"
        >
          <option
            v-for="item in locales"
            :key="item.code"
            :value="item.code"
          >
            {{ item.name }}
          </option>
        </select>
      </div>
      <ToolButton
        class="ribbon-help-button max-sm:hidden!"
        icon="book"
        variant="icon"
        @click="openHelp"
      >
        {{ $t('ui.user.guide') }}
      </ToolButton>
      <ToolButton
        class="ribbon-help-button"
        icon="settings"
        variant="icon"
        @click="openGuideSettings"
      >
        {{ $t('ui.tutorial.settings.2') }}
      </ToolButton>
      <ToolButton
        id="fullscreen"
        icon="maximize"
        variant="icon"
        class="max-sm:hidden!"
        :title="$t('ui.view.fullscreen.tooltip')"
      >
        {{ $t('ui.view.fullscreen') }}
      </ToolButton>
    </div>
    <div class="hidden">
      <RoomLayoutPicker />
    </div>
    <HouseSettings />
    <input
      type="file"
      id="fileIn"
      accept=".json,application/json"
      hidden
    />
  </header>
</template>
<script setup>
import logo from '../assets/floorcery-mark.svg';
import ToolButton from './ToolButton.vue';
import MenuPopover from './MenuPopover.vue';
import AgentConnection from './AgentConnection.vue';
import RoomLayoutPicker from './RoomLayoutPicker.vue';
import HouseSettings from './HouseSettings.vue';
import { nextTick, onMounted, watch } from 'vue';
import { locales, localeState, setLocale } from '../i18n/index.js';
import { dividerClass } from './ui.js';
import { insightsState } from '../stores/insightsState.js';

const homeUrl = import.meta.env.VITE_FLOORCERY_HOME || 'https://floorcery.app/';

function contractorPackage() {
  window.dispatchEvent(new Event('floorcery:contractor-package'));
}
function openPrint() {
  window.dispatchEvent(new Event('floorplan:print'));
}
function openHelp() {
  window.dispatchEvent(new CustomEvent('floorplan:help'));
}
function openGuideSettings() {
  window.dispatchEvent(new CustomEvent('floorplan:guide-settings'));
}
function syncTooltipLabels() {
  document
    .querySelectorAll('.office-ribbon button[data-icon], #stage button[data-icon]')
    .forEach((button) => {
      const label = button.textContent.replace(/\s+/g, ' ').trim();
      if (label) button.setAttribute('aria-label', label);
    });
}
watch(
  () => localeState.locale,
  () => nextTick(syncTooltipLabels),
);
onMounted(syncTooltipLabels);
</script>
