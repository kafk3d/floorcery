<template>
  <main
    id="stage"
    :data-sun-study="sunStudy.active"
    class="@container/stage relative isolate col-start-2 row-start-2 overflow-hidden bg-canvas"
  >
    <Plan2DView />
    <Scene3DView />
    <div
      class="only2d pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center in-[body.m3d]:hidden! max-sm:left-2"
    >
      <div
        id="tools"
        class="grp pointer-events-auto flex flex-col gap-0.5 p-1"
        :class="floatingClass"
        role="toolbar"
        aria-orientation="vertical"
        :aria-label="$t('ui.edit.tools')"
      >
        <ToolButton
          class="on"
          data-tool="select"
          icon="pointer"
          variant="icon"
          tooltip="right"
          :title="$t('ui.select') + ' (V)'"
        >
          {{ $t('ui.select') }}
        </ToolButton>
        <ToolButton
          data-tool="measure"
          icon="ruler"
          variant="icon"
          tooltip="right"
          :title="$t('ui.measure') + ' (M)'"
        >
          {{ $t('ui.measure') }}
        </ToolButton>
        <ToolButton
          data-tool="measureArea"
          icon="measure-area"
          variant="icon"
          tooltip="right"
          :title="$t('ui.measure.area') + ' (Shift+M)'"
        >
          {{ $t('ui.measure.area') }}
        </ToolButton>
        <span class="mx-auto my-0.5 h-px w-5 bg-line"></span>
        <ToolButton
          data-tool="floorOutline"
          icon="floor-outline"
          variant="icon"
          tooltip="right"
          :title="$t('ui.floor.outline')"
        >
          {{ $t('ui.floor.outline') }}
        </ToolButton>
        <ToolButton
          data-tool="wallDraw"
          icon="wall"
          variant="icon"
          tooltip="right"
          :title="$t('ui.editor.draw.a.wall.between.two.points.shift.locks.axes.endpoints.snap')"
        >
          {{ $t('ui.draw.wall') }}
        </ToolButton>
        <ToolButton
          data-tool="wallMove"
          icon="move"
          variant="icon"
          tooltip="right"
          :title="$t('ui.editor.drag.to.move.a.wall')"
        >
          {{ $t('ui.move.wall') }}
        </ToolButton>
        <ToolButton
          id="splitWall"
          icon="scissors"
          variant="icon"
          tooltip="right"
          :title="$t('ui.editor.split.the.selected.wall.at.its.midpoint')"
        >
          {{ $t('ui.split.wall') }}
        </ToolButton>
        <ToolButton
          data-tool="demolish"
          icon="hammer"
          variant="icon"
          tooltip="right"
          :title="$t('ui.editor.modify.non.bearing.walls.x')"
        >
          {{ $t('ui.modify.walls') }}
        </ToolButton>
      </div>
    </div>
    <div
      class="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start gap-2 max-sm:inset-x-2"
    >
      <div class="only3d flex min-w-0 flex-1 justify-center not-in-[body.m3d]:invisible">
        <div
          class="pointer-events-auto flex max-w-full [scrollbar-width:none] items-center gap-0.5 overflow-x-auto p-1"
          :class="floatingClass"
        >
          <div
            id="modes3d"
            class="grp flex items-center gap-0.5 rounded-lg bg-ink/[0.05] p-0.5 [&_.btn]:h-7 [&_.btn]:px-2.5 [&_.btn.on]:bg-paper [&_.btn.on]:text-ink [&_.btn.on]:shadow-sm max-xl:[&_.ribbon-button-text]:sr-only"
          >
            <ToolButton
              class="on"
              data-mode="orbit"
              icon="orbit"
            >
              {{ $t('ui.orbit') }}
            </ToolButton>
            <ToolButton
              data-mode="walk"
              icon="walk"
            >
              {{ $t('ui.walk') }}
            </ToolButton>
          </div>
          <span :class="dividerClass"></span>
          <ToolButton
            id="vIso"
            icon="box"
            variant="icon"
          >
            {{ $t('ui.isometric') }}
          </ToolButton>
          <ToolButton
            id="vTop"
            icon="top-view"
            variant="icon"
          >
            {{ $t('ui.top') }}
          </ToolButton>
          <span :class="dividerClass"></span>
          <ToolButton
            class="chip on"
            data-cut="2.8"
            icon="building"
            variant="icon"
          >
            {{ $t('ui.full.height.walls') }}
          </ToolButton>
          <ToolButton
            class="chip"
            data-cut="1.2"
            icon="scissors"
            variant="icon"
          >
            {{ $t('ui.cutaway.walls') }}
          </ToolButton>
          <span :class="dividerClass"></span>
          <div
            id="toggles3d"
            class="grp flex items-center gap-0.5"
          >
            <ToolButton
              class="chip on"
              data-t="furn"
              icon="sofa"
              variant="icon"
            >
              {{ $t('ui.furniture') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-t="labels"
              icon="tag"
              variant="icon"
            >
              {{ $t('ui.room.labels') }}
            </ToolButton>
            <ToolButton
              class="chip"
              data-t="night"
              icon="moon"
              variant="icon"
            >
              {{ $t('ui.night') }}
            </ToolButton>
          </div>
          <template v-if="levelState.levels.length > 1">
            <span :class="dividerClass"></span>
            <div
              class="grp flex items-center gap-0.5"
              data-level-visibility
            >
              <ToolButton
                v-for="option in levelViews"
                :key="option.value"
                :icon="option.icon"
                variant="icon"
                :data-levels-view="option.value"
                :class="levelState.visibility3d === option.value && 'on'"
                :aria-pressed="levelState.visibility3d === option.value"
                :title="$t(option.label)"
                @click="levelState.visibility3d = option.value"
              >
                {{ $t(option.label) }}
              </ToolButton>
            </div>
          </template>
          <span :class="dividerClass"></span>
          <ToolButton
            icon="sun"
            :class="sunStudy.active && 'on'"
            :aria-pressed="sunStudy.active"
            @click="sunStudy.active = !sunStudy.active"
          >
            {{ $t('ui.sun.title') }}
          </ToolButton>
        </div>
      </div>
      <div
        class="pointer-events-auto flex shrink-0 items-center gap-0.5 p-1"
        :class="floatingClass"
      >
        <div class="only2d flex items-center gap-0.5 in-[body.m3d]:hidden!">
          <MenuPopover
            name="layers"
            icon="layers"
            :label="$t('ui.view')"
            show-label
            label-class="@max-2xl/stage:hidden"
            panel-class="w-64"
          >
            <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ $t('ui.drawing.layers') }}</p>
            <div
              id="layers"
              class="grp flex flex-col"
            >
              <ToolButton
                class="chip on"
                data-layer="dims"
                icon="align-center-x"
                variant="toggle"
              >
                {{ $t('ui.dimensions') }}
              </ToolButton>
              <ToolButton
                class="chip on"
                data-layer="customDimensions"
                icon="ruler"
                variant="toggle"
                :title="$t('ui.editor.show.or.hide.measurement.annotations')"
              >
                {{ $t('ui.measurement.lines') }}
              </ToolButton>
              <ToolButton
                class="chip on"
                data-layer="labels"
                icon="tag"
                variant="toggle"
              >
                {{ $t('ui.rooms.2') }}
              </ToolButton>
              <ToolButton
                class="chip on"
                data-layer="furn"
                icon="sofa"
                variant="toggle"
              >
                {{ $t('ui.furniture') }}
              </ToolButton>
              <ToolButton
                class="chip on"
                data-layer="levelBelow"
                icon="levels"
                variant="toggle"
                :title="$t('ui.levels.below.layer.help')"
              >
                {{ $t('ui.levels.below.layer') }}
              </ToolButton>
              <ToolButton
                class="chip"
                data-layer="circuitLabels"
                icon="zap"
                variant="toggle"
                :title="$t('ui.systems.labels.help')"
              >
                {{ $t('ui.systems.labels') }}
              </ToolButton>
              <ToolButton
                class="chip"
                data-layer="grid"
                icon="grid"
                variant="toggle"
              >
                {{ $t('ui.grid') }}
              </ToolButton>
              <ToolButton
                class="chip"
                data-layer="bearing"
                icon="wall"
                variant="toggle"
              >
                {{ $t('ui.load.bearing.walls') }}
              </ToolButton>
              <ToolButton
                class="chip"
                id="constructionMode"
                icon="compass"
                variant="toggle"
              >
                {{ $t('ui.construction.drawing') }}
              </ToolButton>
              <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
              <ToolButton
                class="chip on"
                data-layer="smartSnap"
                icon="magnet"
                variant="toggle"
                :title="$t('ui.editor.snap.furniture.centers.and.edges.to.other.furniture')"
              >
                {{ $t('ui.smart.snapping') }}
              </ToolButton>
              <ToolButton
                class="chip on"
                data-layer="wallSnap"
                icon="wall"
                variant="toggle"
                :title="$t('ui.editor.snap.furniture.to.walls')"
              >
                {{ $t('ui.snap.to.walls') }}
              </ToolButton>
              <ToolButton
                class="chip on"
                data-layer="collisionWarnings"
                icon="warning"
                variant="toggle"
                :title="$t('ui.editor.show.overlap.and.600.mm.clearance.warnings')"
              >
                {{ $t('ui.collision.alerts') }}
              </ToolButton>
              <ToolButton
                class="chip"
                data-layer="diagnostics"
                icon="scan"
                variant="toggle"
                :title="$t('ui.editor.check.collisions.clearances.and.narrow.passages')"
              >
                {{ $t('ui.space.check') }}
              </ToolButton>
              <ToolButton
                class="chip"
                data-layer="phases"
                icon="layers"
                variant="toggle"
                :title="$t('ui.phase.layer.help')"
              >
                {{ $t('ui.phase.layer') }}
              </ToolButton>
              <ToolButton
                class="chip"
                data-layer="printView"
                icon="printer"
                variant="toggle"
                :title="$t('ui.print.view.help')"
              >
                {{ $t('ui.print.view') }}
              </ToolButton>
            </div>
            <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
            <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ $t('ui.panels') }}</p>
            <div
              id="paneBtns"
              class="grp flex flex-col"
            >
              <ToolButton
                class="chip"
                id="tgLib"
                icon="sofa"
                variant="toggle"
              >
                {{ $t('ui.ribbon.library') }}
              </ToolButton>
              <ToolButton
                class="chip"
                id="tgPanel"
                icon="panel-right"
                variant="toggle"
              >
                {{ $t('ui.ribbon.properties') }}
              </ToolButton>
            </div>
          </MenuPopover>
          <span :class="dividerClass"></span>
        </div>
        <MenuPopover
          name="arrange"
          icon="align-center-x"
          :label="$t('ui.editor.align')"
          show-label
          label-class="@max-2xl/stage:hidden"
          panel-class="w-72"
        >
          <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ $t('ui.rotate.group') }}</p>
          <div
            id="furnitureTransform"
            class="grp grid grid-cols-2 gap-0.5"
            :aria-label="$t('ui.editor.rotation.and.grouping')"
          >
            <ToolButton
              data-furn-rotate="-15"
              icon="rotate-left"
              variant="row"
              :title="$t('ui.editor.rotate.15.degrees.counterclockwise')"
            >
              −15°
            </ToolButton>
            <ToolButton
              data-furn-rotate="15"
              icon="rotate-right"
              variant="row"
              :title="$t('ui.editor.rotate.15.degrees.clockwise')"
            >
              +15°
            </ToolButton>
            <ToolButton
              data-furn-rotate="45"
              icon="refresh"
              variant="row"
              :title="$t('ui.editor.rotate.45.degrees')"
            >
              +45°
            </ToolButton>
            <ToolButton
              data-furn-rotate="custom"
              icon="crosshair"
              variant="row"
              :title="$t('ui.editor.enter.a.rotation.angle')"
            >
              {{ $t('ui.custom.angle') }}
            </ToolButton>
            <ToolButton
              data-furn-group="create"
              icon="group"
              variant="row"
              :title="$t('ui.editor.group.selected.furniture')"
            >
              {{ $t('ui.create.group') }}
            </ToolButton>
            <ToolButton
              data-furn-group="break"
              icon="ungroup"
              variant="row"
              :title="$t('ui.editor.ungroup.selected.furniture')"
            >
              {{ $t('ui.ungroup') }}
            </ToolButton>
          </div>
          <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
          <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ $t('ui.furniture.alignment') }}</p>
          <div
            id="furnitureArrange"
            class="grp grid grid-cols-4 gap-0.5 px-1 pb-1"
            :aria-label="$t('ui.furniture.alignment')"
          >
            <ToolButton
              v-for="item in arrange"
              :key="item.key"
              :data-furn-arrange="item.key"
              :icon="item.icon"
              variant="icon"
              class="w-full"
              :title="$t(item.title)"
            >
              {{ $t(item.label) }}
            </ToolButton>
          </div>
          <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
          <ToolButton
            id="clearAll"
            class="danger"
            icon="trash"
            variant="row"
            :title="$t('ui.editor.clear.furniture.and.appliances.undo.is.available')"
          >
            {{ $t('ui.clear.layout') }}
          </ToolButton>
        </MenuPopover>
      </div>
    </div>
    <div
      class="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-end gap-2 max-sm:inset-x-2 max-sm:bottom-2 rtl:flex-row-reverse"
    >
      <LevelSwitcher />
      <div
        class="only2d pointer-events-auto flex items-center gap-0.5 p-[3px] in-[body.m3d]:hidden! @max-lg/stage:hidden pointer-coarse:p-px"
        :class="floatingClass"
      >
        <ToolButton
          id="zoomOut"
          icon="minus"
          variant="icon"
          :title="$t('ui.editor.zoom.out')"
          data-en-title="Zoom out"
        >
          {{ $t('ui.editor.zoom.out') }}
        </ToolButton>
        <ToolButton
          id="zoomIn"
          icon="plus"
          variant="icon"
          :title="$t('ui.editor.zoom.in')"
          data-en-title="Zoom in"
        >
          {{ $t('ui.editor.zoom.in') }}
        </ToolButton>
        <ToolButton
          id="fit"
          icon="maximize"
          variant="icon"
          :title="$t('ui.editor.fit.to.window.f')"
        >
          {{ $t('ui.fit') }}
        </ToolButton>
        <span :class="[dividerClass, '@max-2xl/stage:hidden']"></span>
        <button
          type="button"
          id="s60"
          :class="[scaleClass, '@max-2xl/stage:hidden']"
          :title="$t('ui.editor.scale.1.60.original.plan.scale')"
          data-en-title="Show at 1:60 (same scale as the original plan)"
        >
          1:60
        </button>
        <button
          type="button"
          id="s100"
          :class="[scaleClass, '@max-2xl/stage:hidden']"
          :title="$t('ui.editor.scale.1.100.display')"
          data-en-title="Show at 1:100"
        >
          1:100
        </button>
      </div>
      <div
        class="scalebar pointer-events-none flex h-10 flex-col items-start justify-center rounded-xl border border-line bg-paper/95 px-2.5 font-mono text-[11px] text-mute tabular-nums shadow-float backdrop-blur-md in-[.is3d]:opacity-0 pointer-coarse:h-11"
        id="scalebar"
      >
        <span id="sbText">1 m</span>
        <div
          class="bar mt-1 h-1.5 border border-t-0 border-graphite"
          id="sbBar"
        ></div>
      </div>
      <div
        id="canvasDock"
        class="@container/dock flex min-w-0 flex-1 justify-center pr-[var(--studio-dock,0px)] empty:hidden in-[#stage:has(.studio-panel:not(.collapsed))]:invisible"
      ></div>
    </div>
    <div
      class="modehint pointer-events-none absolute top-16 left-1/2 z-10 w-max max-w-[min(440px,calc(100%-96px))] -translate-x-1/2 rounded-lg bg-ink/90 px-3 py-2 text-center text-[12.5px] leading-snug text-balance text-paper opacity-0 shadow-float backdrop-blur-sm transition-opacity empty:hidden [&.show]:opacity-100"
      id="modehint"
    ></div>
    <div
      id="fab"
      class="invisible absolute bottom-16 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 translate-y-3 items-center gap-0.5 p-1 opacity-0 transition-all in-[.drawer-panel]:hidden in-[[data-sun-study=true]]:hidden! [&_.name]:font-medium [&_.name]:text-ink [&.show]:visible [&.show]:translate-y-0 [&.show]:opacity-100"
      :class="floatingClass"
    ></div>
    <div
      id="floorOutlineActions"
      hidden
      class="absolute bottom-16 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-0.5 p-1 [&[hidden]]:hidden"
      :class="floatingClass"
      role="toolbar"
      :aria-label="$t('ui.floor.outline')"
    >
      <ToolButton
        id="floorAddCorner"
        icon="plus"
      >
        {{ $t('ui.floor.corner.add') }}
      </ToolButton>
      <ToolButton
        id="floorRemoveCorner"
        icon="minus"
        hidden
        class="[&[hidden]]:hidden"
      >
        {{ $t('ui.floor.corner.remove') }}
      </ToolButton>
      <ToolButton
        id="floorRemoveEdge"
        icon="minus"
        class="[&[hidden]]:hidden"
      >
        {{ $t('ui.floor.edge.remove') }}
      </ToolButton>
      <ToolButton
        id="floorApply"
        icon="check"
      >
        {{ $t('ui.floor.apply') }}
      </ToolButton>
      <ToolButton
        id="floorCancel"
        icon="x"
        variant="icon"
        :title="$t('ui.cancel')"
      >
        {{ $t('ui.cancel') }}
      </ToolButton>
    </div>
    <div
      id="areaMeasureActions"
      hidden
      class="absolute bottom-16 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-0.5 p-1 [&[hidden]]:hidden"
      :class="floatingClass"
      role="toolbar"
      :aria-label="$t('ui.measure.area')"
    >
      <output
        id="areaMeasureValue"
        class="px-2 text-sm font-medium whitespace-nowrap text-ink"
      ></output>
      <ToolButton
        id="areaMeasureBack"
        icon="undo"
        variant="icon"
        :title="$t('ui.undo')"
      >
        {{ $t('ui.undo') }}
      </ToolButton>
      <ToolButton
        id="areaMeasureDone"
        icon="check"
      >
        {{ $t('ui.guide.done') }}
      </ToolButton>
      <ToolButton
        id="areaMeasureCancel"
        icon="x"
        variant="icon"
        :title="$t('ui.cancel')"
      >
        {{ $t('ui.cancel') }}
      </ToolButton>
    </div>
    <SunStudy />
    <button
      type="button"
      class="only2d group absolute top-3 left-3 z-10 size-9 rounded-full drop-shadow-[0_1px_1px_rgb(255_255_255/0.9)] transition-transform outline-none hover:scale-110 focus-visible:ring-2 focus-visible:ring-accent-600/40 in-[body.m3d]:hidden! max-sm:left-2"
      data-north-arrow
      :aria-pressed="sunStudy.active"
      :aria-label="$t('ui.sun.title')"
      :title="`${$t('ui.sun.title')} · ${$t('ui.sun.north')} ${Math.round(north)}°`"
      @click="sunStudy.active = !sunStudy.active"
    >
      <svg
        viewBox="0 0 44 44"
        class="size-full"
        aria-hidden="true"
      >
        <circle
          v-if="sunStudy.active"
          cx="22"
          cy="22"
          r="19"
          class="fill-none stroke-amber-400/50"
          stroke-width="1"
          stroke-dasharray="2 3"
        />
        <g :transform="`rotate(${north} 22 22)`">
          <path
            d="M22 11.5 25.2 22 18.8 22Z"
            class="fill-accent-600"
          />
          <path
            d="M18.8 22 25.2 22 22 32.5Z"
            class="fill-rule group-hover:fill-mute"
          />
          <circle
            cx="22"
            cy="22"
            r="1.6"
            class="fill-paper"
          />
          <text
            x="22"
            y="8.6"
            text-anchor="middle"
            dominant-baseline="central"
            :transform="`rotate(${-north} 22 8.6)`"
            class="fill-ink font-mono text-[7.5px] font-semibold"
          >
            N
          </text>
        </g>
        <circle
          v-if="sunMark"
          :cx="sunMark.x"
          :cy="sunMark.y"
          r="3.6"
          class="fill-amber-400 stroke-paper"
          stroke-width="1.2"
          data-sun-mark
        />
      </svg>
    </button>
    <aside
      id="diagnosticsList"
      class="diagnostics-list absolute top-16 right-3 z-20 max-h-[calc(100%-80px)] w-[min(310px,calc(100%-24px))] overflow-auto p-3 text-sm"
      :class="floatingClass"
      hidden
      :aria-label="$t('ui.editor.space.diagnostics')"
    ></aside>
  </main>
</template>

<script setup>
import Plan2DView from './Plan2DView.vue';
import Scene3DView from './Scene3DView.vue';
import AppIcon from '../components/AppIcon.vue';
import ToolButton from '../components/ToolButton.vue';
import MenuPopover from '../components/MenuPopover.vue';
import SunStudy from '../components/SunStudy.vue';
import LevelSwitcher from '../components/LevelSwitcher.vue';
import { levelState } from '../stores/levelState.js';
import { computed } from 'vue';
import { defaultSite } from '../data/cities.js';
import { isoDateInZone, sunAt } from '../services/solarPosition.js';
import { sunStudy } from '../stores/sunStudy.js';
import { viewState } from '../stores/viewState.js';
import { dividerClass, floatingClass, labelClass } from '../components/ui.js';

const north = computed(() => viewState.site?.north || 0);
const sunMark = computed(() => {
  if (!sunStudy.active) return null;
  const site = viewState.site || defaultSite(),
    position = sunAt(
      sunStudy.date || isoDateInZone(new Date(), site.timeZone),
      sunStudy.minutes,
      site,
    );
  if (position.altitude <= 0) return null;
  const turn = position.azimuth + (north.value * Math.PI) / 180,
    radius = 19 - (12 * position.altitude) / (Math.PI / 2);
  return { x: 22 + Math.sin(turn) * radius, y: 22 - Math.cos(turn) * radius };
});
const levelViews = [
  { value: 'active', icon: 'square', label: 'ui.levels.show.active' },
  { value: 'below', icon: 'level-below', label: 'ui.levels.show.below' },
  { value: 'all', icon: 'levels', label: 'ui.levels.show.all' },
];
const scaleClass =
  'btn inline-flex h-8 shrink-0 items-center rounded-lg px-2 font-mono text-[11.5px] text-mute tabular-nums transition-colors hover:bg-ink/[0.05] hover:text-ink [&.on]:bg-accent-50 [&.on]:text-accent-700';
const arrange = [
  {
    key: 'left',
    icon: 'align-left',
    label: 'ui.align.left',
    title: 'ui.editor.align.left',
  },
  {
    key: 'centerX',
    icon: 'align-center-x',
    label: 'ui.center.horizontally',
    title: 'ui.center.horizontally',
  },
  {
    key: 'right',
    icon: 'align-right',
    label: 'ui.align.right',
    title: 'ui.editor.align.right',
  },
  {
    key: 'distributeX',
    icon: 'distribute-x',
    label: 'ui.distribute.horizontally',
    title: 'ui.editor.distribute.horizontally.select.at.least.three.items',
  },
  {
    key: 'top',
    icon: 'align-top',
    label: 'ui.align.top',
    title: 'ui.editor.align.top',
  },
  {
    key: 'centerY',
    icon: 'align-center-y',
    label: 'ui.center.vertically',
    title: 'ui.center.vertically',
  },
  {
    key: 'bottom',
    icon: 'align-bottom',
    label: 'ui.align.bottom',
    title: 'ui.editor.align.bottom',
  },
  {
    key: 'distributeY',
    icon: 'distribute-y',
    label: 'ui.distribute.vertically',
    title: 'ui.editor.distribute.vertically.select.at.least.three.items',
  },
];
</script>
