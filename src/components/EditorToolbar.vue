<template>
  <header
    ref="header"
    data-tour="topbar"
    data-layer="header"
    class="office-ribbon relative col-span-full flex min-w-0 items-center gap-1 border-b border-line bg-paper px-2 sm:gap-2 sm:px-3"
    :class="layer.header"
  >
    <div
      ref="start"
      class="flex min-w-0 flex-1 basis-0 items-center gap-1 overflow-hidden"
    >
      <a
        :href="homeUrl"
        class="flex shrink-0 items-center gap-2 rounded-lg py-1 pr-1.5 pl-1 transition-colors hover:bg-ink/[0.05]"
        :class="collapse.logo.hide"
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
          class="text-[14px] font-semibold tracking-tight"
          :class="collapse.brand.hide"
        >
          Floorcery
        </b>
      </a>
      <span :class="[dividerClass, collapse.brand.hide]"></span>
      <PlanSwitcher v-if="!viewState.readOnly" />
      <ToolButton
        id="houseSettings"
        icon="compass"
        variant="icon"
        :class="collapse.secondary.hide"
      >
        {{ $t('ui.house.dimensions.blank.layout') }}
      </ToolButton>
      <span
        id="subtitle"
        class="ml-1 shrink-0 font-mono text-[11px] whitespace-nowrap text-faint"
        :class="collapse.subtitle.hide"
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
        :class="collapse.redo.hide"
      >
        {{ $t('ui.redo') }}
      </ToolButton>
      <span :class="dividerClass"></span>
      <div
        id="viewSeg"
        class="grp seg flex items-center gap-0.5 rounded-lg bg-ink/[0.05] p-0.5 in-[body.busy]:pointer-events-none [&_.btn]:h-7 [&_.btn]:px-2.5 [&_.btn]:text-mute pointer-coarse:[&_.btn]:h-9 [&_.pill]:hidden not-in-[body.m3d]:not-in-[body.msplit]:[&_[data-view='2d']]:bg-paper not-in-[body.m3d]:not-in-[body.msplit]:[&_[data-view='2d']]:text-ink not-in-[body.m3d]:not-in-[body.msplit]:[&_[data-view='2d']]:shadow-sm in-[body.m3d]:[&_[data-view='3d']]:bg-paper in-[body.m3d]:[&_[data-view='3d']]:text-ink in-[body.m3d]:[&_[data-view='3d']]:shadow-sm in-[body.msplit]:[&_[data-view='split']]:bg-paper in-[body.msplit]:[&_[data-view='split']]:text-ink in-[body.msplit]:[&_[data-view='split']]:shadow-sm"
        :title="$t('ui.editor.switch.2d.3d.t')"
        data-en-title="Switch 2D / 3D (T)"
      >
        <span class="pill hidden"></span>
        <ToolButton
          data-view="2d"
          icon="map"
          collapse="view"
        >
          {{ $t('ui.two.d.plan') }}
        </ToolButton>
        <ToolButton
          data-view="split"
          icon="split"
          variant="icon"
          class="max-[1100px]:hidden!"
          :title="`${$t('ui.split.view')} (Shift+T)`"
        >
          {{ $t('ui.split.view') }}
        </ToolButton>
        <ToolButton
          data-view="3d"
          icon="box"
          collapse="view"
        >
          {{ $t('ui.three.d.scene') }}
        </ToolButton>
      </div>
    </div>
    <div
      ref="end"
      class="flex min-w-max flex-1 basis-0 items-center justify-end gap-1"
    >
      <span class="relative inline-flex shrink-0">
        <ToolButton
          id="insightsToggle"
          icon="lightbulb"
          variant="icon"
          :class="{ on: insightsState.open }"
          :aria-expanded="insightsState.open"
          aria-controls="insightsPanel"
          @click="toggleInsights"
        >
          {{ $t('ui.insights.title') }}
        </ToolButton>
        <span
          v-if="insightsState.count"
          aria-hidden="true"
          data-testid="insights-count"
          class="pointer-events-none absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 font-mono text-[10px] leading-none text-paper ring-2 ring-paper"
        >
          {{ insightsState.count }}
        </span>
      </span>
      <ToolButton
        id="homeRecordToggle"
        icon="notebook"
        variant="icon"
        :class="[{ on: homeRecordState.open }, collapse.secondary.hide]"
        :aria-expanded="homeRecordState.open"
        aria-controls="homeRecordPanel"
        @click="toggleRecord"
      >
        {{ $t('ui.notes.title') }}
      </ToolButton>
      <AgentConnection v-if="!viewState.readOnly" />
      <ToolButton
        v-if="hostActions.share && !viewState.readOnly"
        id="shareProject"
        icon="share"
        collapse="share"
        class="primary"
        :title="$t('ui.share.hint')"
        data-share-button
        @click="hostActions.share()"
      >
        {{ $t('ui.share') }}
      </ToolButton>
      <MenuPopover
        name="file"
        icon="folder"
        :label="$t('ui.file')"
        show-label
        collapse="file"
        close-on-select
        panel-class="w-64"
      >
        <template v-if="hostActions.share && !viewState.readOnly">
          <ToolButton
            id="shareMenu"
            icon="share"
            variant="row"
            @click="hostActions.share()"
          >
            {{ $t('ui.share.menu') }}
          </ToolButton>
          <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
        </template>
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
        <ToolButton
          id="tracePlan"
          icon="scan"
          variant="row"
          @click="openTrace"
        >
          {{ $t('ui.trace.title') }}
        </ToolButton>
        <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
        <ToolButton
          id="exportHomeArchive"
          icon="archive"
          variant="row"
          @click="exportArchive"
        >
          {{ $t('ui.notes.archive.export') }}
        </ToolButton>
        <ToolButton
          id="importHomeArchive"
          icon="archive-restore"
          variant="row"
          @click="archiveInput?.click()"
        >
          {{ $t('ui.notes.archive.import') }}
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
        class="grp"
        :class="collapse.secondary.hide"
        role="group"
        :aria-label="$t('ui.language')"
      >
        <SelectMenu
          variant="compact"
          placement="bottom-end"
          trigger-class="locale-select max-w-[132px]"
          :label="$t('ui.language')"
          :model-value="localeState.locale"
          :options="languageOptions"
          @update:model-value="setLocale"
        />
      </div>
      <ToolButton
        class="ribbon-help-button"
        :class="collapse.secondary.hide"
        icon="book"
        variant="icon"
        @click="openHelp"
      >
        {{ $t('ui.user.guide') }}
      </ToolButton>
      <ToolButton
        class="ribbon-help-button"
        :class="collapse.secondary.hide"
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
        :class="collapse.secondary.hide"
        :title="$t('ui.view.fullscreen.tooltip')"
      >
        {{ $t('ui.view.fullscreen') }}
      </ToolButton>
      <MenuPopover
        name="more"
        icon="more"
        :label="$t('ui.more')"
        :class="collapse.secondary.show"
        close-on-select
        panel-class="w-64"
      >
        <div class="flex items-center gap-2 px-2.5 py-1.5 text-[13px] text-graphite">
          <AppIcon
            name="globe"
            :size="16"
            class="text-mute"
          />
          <span class="sr-only">{{ $t('ui.language') }}</span>
          <SelectMenu
            trigger-class="flex-1"
            :label="$t('ui.language')"
            :model-value="localeState.locale"
            :options="languageOptions"
            @update:model-value="setLocale"
          />
        </div>
        <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
        <ToolButton
          v-for="item in overflow"
          :key="item.icon"
          :icon="item.icon"
          variant="row"
          :class="item.only"
          @click="item.run"
        >
          {{ $t(item.label) }}
        </ToolButton>
      </MenuPopover>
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
    <input
      ref="archiveInput"
      type="file"
      accept=".zip,application/zip"
      hidden
      data-testid="archive-input"
      @change="importArchive"
    />
  </header>
</template>
<script setup lang="ts">
import logo from '../assets/floorcery-mark.svg';
import ToolButton from './ToolButton.vue';
import MenuPopover from './MenuPopover.vue';
import AgentConnection from './AgentConnection.vue';
import RoomLayoutPicker from './RoomLayoutPicker.vue';
import { viewState } from '../stores/viewState.ts';
import { hostActions } from '../stores/hostActions.ts';
import PlanSwitcher from './PlanSwitcher.vue';
import HouseSettings from './HouseSettings.vue';
import AppIcon from './AppIcon.vue';
import SelectMenu from './SelectMenu.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { locales, localeState, setLocale } from '../i18n/index.ts';
import { collapse, dividerClass, layer } from './ui.ts';
import { agentConnection } from '../services/agentConnection.ts';
import { insightsState } from '../stores/insightsState.ts';
import { homeRecordState } from '../stores/homeRecordState.ts';

const homeUrl: string = import.meta.env.VITE_FLOORCERY_HOME || 'https://floorcery.app/';

type OverflowItem = {
  icon: string;
  label: string;
  run: (event?: MouseEvent) => void;
  only?: string;
};
const header = ref<HTMLElement | null>(null),
  start = ref<HTMLElement | null>(null),
  end = ref<HTMLElement | null>(null),
  archiveInput = ref<HTMLInputElement | null>(null),
  collapsed = ref<string[]>([]);
const languageOptions = locales.map((item) => ({ value: item.code, label: item.name }));
const steps = [
  'subtitle',
  'secondary',
  'brand',
  'agents',
  'file',
  'share',
  'view',
  'redo',
  'agentsMenu',
  'logo',
];
const press = (id: string) => () => document.getElementById(id)?.click();
const overflow = computed(
  () =>
    [
      { icon: 'compass', label: 'ui.house.dimensions.blank.layout', run: press('houseSettings') },
      { icon: 'notebook', label: 'ui.notes.title', run: toggleRecord },
      collapsed.value.includes('redo') && { icon: 'redo', label: 'ui.redo', run: press('redo') },
      collapsed.value.includes('agentsMenu') && {
        icon: 'plug',
        label:
          agentConnection.status === 'connected'
            ? 'ui.editor.agents.connected'
            : 'ui.editor.connect.agents',
        run: () =>
          document
            .querySelector<HTMLElement>('.agent-control button, [data-agent-button]')
            ?.click(),
      },
      { icon: 'book', label: 'ui.user.guide', run: openHelp },
      { icon: 'settings', label: 'ui.tutorial.settings.2', run: openGuideSettings },
      { icon: 'maximize', label: 'ui.view.fullscreen', run: press('fullscreen') },
    ].filter(Boolean) as OverflowItem[],
);
function overflowing(): boolean {
  return (
    header.value!.scrollWidth > header.value!.clientWidth + 1 ||
    start.value!.scrollWidth > start.value!.clientWidth + 1
  );
}
let measured = '';
function fit(force: boolean = false): void {
  const element = header.value;
  if (!element?.isConnected) return;
  const key = `${element.clientWidth}:${localeState.locale}`;
  if (!force && key === measured) return;
  measured = key;
  let level = 0;
  element.dataset.collapse = '';
  while (overflowing() && level < steps.length)
    element.dataset.collapse = steps.slice(0, ++level).join(' ');
  const next = steps.slice(0, level);
  if (next.join() !== collapsed.value.join()) collapsed.value = next;
}
let observer: ResizeObserver | undefined;
function toggleInsights(event?: MouseEvent): void {
  if (insightsState.focusId) {
    insightsState.focusId = null;
    insightsState.open = true;
  } else insightsState.open = !insightsState.open;
  if (insightsState.open && event?.detail === 0)
    setTimeout(() => document.getElementById('insightsPanel')?.focus(), 50);
}
function toggleRecord(event?: MouseEvent): void {
  homeRecordState.open = !homeRecordState.open;
  if (homeRecordState.open) homeRecordState.filter = '';
  if (homeRecordState.open && event?.detail === 0)
    setTimeout(() => document.getElementById('homeRecordPanel')?.focus(), 50);
}
async function exportArchive() {
  const { exportHomeArchive } = await import('../homeRecord/homeArchive.ts');
  await exportHomeArchive();
}
async function importArchive(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0];
  (event.target as HTMLInputElement).value = '';
  if (!file) return;
  const { importHomeArchive } = await import('../homeRecord/homeArchive.ts');
  await importHomeArchive(file);
}
function contractorPackage() {
  window.dispatchEvent(new Event('floorcery:contractor-package'));
}
function openTrace() {
  window.dispatchEvent(new CustomEvent('floorplan:underlay'));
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
      const label = button.textContent!.replace(/\s+/g, ' ').trim();
      if (label) button.setAttribute('aria-label', label);
    });
}
watch(
  () => localeState.locale,
  () =>
    nextTick(() => {
      syncTooltipLabels();
      fit(true);
    }),
);
watch(
  () => [agentConnection.status, insightsState.count],
  () =>
    nextTick(() => {
      syncTooltipLabels();
      fit(true);
    }),
);
onMounted(() => {
  syncTooltipLabels();
  fit(true);
  observer = new ResizeObserver(() => fit());
  observer.observe(header.value!);
  document.fonts?.ready.then(() => fit(true));
});
onUnmounted(() => observer?.disconnect());
</script>
