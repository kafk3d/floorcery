<template>
  <header
    class="office-ribbon relative z-20 col-span-full flex min-w-0 flex-col border-b border-zinc-200 bg-white"
    :class="{ 'show-ribbon-labels': editorPreferences.ribbonShowLabels }"
  >
    <div
      class="ribbon-topline flex min-h-16 w-full items-center gap-6 border-b border-zinc-100 bg-linear-to-b from-white to-zinc-50/60 px-5 max-xl:gap-3 max-xl:px-3 max-md:flex-wrap max-md:gap-0 max-md:pt-2"
    >
      <div
        class="ribbon-brand flex min-w-[210px] shrink-0 items-center gap-3 max-xl:min-w-[180px] max-md:flex-1"
      >
        <img
          :src="logo"
          width="64"
          height="64"
          alt=""
          class="size-10 shrink-0 object-contain"
        />
        <div
          class="brand flex min-w-0 flex-col leading-tight [&_b]:text-base [&_b]:font-semibold [&_b]:tracking-tight [&_span]:mt-1 [&_span]:max-w-[200px] [&_span]:truncate [&_span]:text-xs [&_span]:text-zinc-500"
        >
          <b id="brandTitle">Floorcery</b>
          <span id="subtitle">{{ $t('ui.editor.interior.design.studio') }}</span>
        </div>
      </div>
      <nav
        class="ribbon-tabs flex min-w-0 [scrollbar-width:none] items-stretch gap-1 self-stretch overflow-x-auto max-md:order-3 max-md:h-11 max-md:w-full"
        :aria-label="$t('ui.editor.editor.tools')"
        role="tablist"
      >
        <button
          type="button"
          v-for="tab in tabs"
          :key="tab.id"
          class="ribbon-tab inline-flex shrink-0 items-center justify-center gap-2 border-b-2 border-transparent bg-transparent px-3 text-sm font-medium whitespace-nowrap text-zinc-500 hover:bg-zinc-100/60 hover:text-zinc-900 max-md:flex-1 max-md:px-2 [&.active]:border-zinc-800 [&.active]:text-zinc-900"
          role="tab"
          :aria-label="$t(tab.name)"
          :aria-selected="activeTab === tab.id"
          :tabindex="activeTab === tab.id ? 0 : -1"
          @keydown="navigateTab($event, tab.id)"
          :class="{ active: activeTab === tab.id }"
          @click="activeTab = tab.id"
        >
          <AppIcon
            :name="tab.icon"
            class="ribbon-tab-icon"
          />
          <span class="ribbon-button-text text-[13px] max-xl:hidden in-[.ribbon-tab]:max-xl:inline">
            {{ $t(tab.name) }}
          </span>
        </button>
      </nav>
      <div
        class="ribbon-top-actions ml-auto flex shrink-0 items-center gap-1.5 [&_.grp]:border-0 [&_.grp]:p-0 [&_.ribbon-button-text]:hidden"
      >
        <AgentConnection />
        <div
          class="grp inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1"
          id="langSel"
          role="group"
          :aria-label="$t('ui.language')"
        >
          <select
            class="locale-select max-w-[130px] min-w-[100px] rounded-lg border border-zinc-200 bg-white py-1.5 pr-7 pl-2.5 text-xs text-zinc-600 max-md:max-w-[100px] max-md:min-w-[90px]"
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
          class="ribbon-help-button"
          icon="book"
          :aria-label="$t('ui.user.guide')"
          @click="openHelp"
        >
          {{ $t('ui.user.guide') }}
        </ToolButton>
        <ToolButton
          class="ribbon-help-button"
          icon="settings"
          :aria-label="$t('ui.tutorial.settings.2')"
          @click="openGuideSettings"
        >
          {{ $t('ui.tutorial.settings.2') }}
        </ToolButton>
      </div>
    </div>
    <div
      class="ribbon-content min-h-[68px] w-full [scrollbar-width:thin] overflow-x-auto bg-white"
      :aria-label="$t('ui.editor.tool.options')"
    >
      <div
        v-show="activeTab === 'home'"
        class="ribbon-page ribbon-home flex min-h-[68px] w-max min-w-full items-center gap-0 px-3 py-2"
      >
        <section
          class="ribbon-section ribbon-home-section ribbon-layout-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.room.layout')"
        >
          <RoomLayoutPicker home />
          <span class="ribbon-section-label hidden">{{ $t('ui.room.layout.2') }}</span>
        </section>
        <section
          v-for="group in homeGroups"
          :key="group.name"
          class="ribbon-section ribbon-home-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t(group.name)"
        >
          <div class="ribbon-home-actions flex items-center gap-1">
            <ToolButton
              v-for="item in group.actions"
              :key="item.label"
              class="ribbon-quick-action"
              :id="
                item.selector === '#undo' ? 'undo' : item.selector === '#redo' ? 'redo' : undefined
              "
              :class="{ danger: item.danger, 'is-active': quickActive(item) }"
              :icon="item.icon"
              :title="item.title ? $t(item.title) : $t(item.label)"
              :aria-label="$t(item.label)"
              :disabled="quickDisabled(item)"
              @click="runQuickAction(item)"
            >
              {{ $t(item.label) }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t(group.name) }}</span>
        </section>
      </div>
      <div
        v-show="activeTab === 'edit'"
        class="ribbon-page flex min-h-[68px] w-max min-w-full items-center gap-0 px-3 py-2"
      >
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.edit.tools')"
        >
          <div
            class="grp only2d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 in-[body.m3d]:hidden!"
            id="tools"
          >
            <ToolButton
              class="on"
              data-tool="select"
              :title="$t('ui.select') + ' (V)'"
              icon="pointer"
            >
              {{ $t('ui.select') }}
            </ToolButton>
            <ToolButton
              data-tool="measure"
              :title="$t('ui.measure') + ' (M)'"
              icon="ruler"
            >
              {{ $t('ui.measure') }}
            </ToolButton>
            <ToolButton
              data-tool="wallDraw"
              :title="
                $t('ui.editor.draw.a.wall.between.two.points.shift.locks.axes.endpoints.snap')
              "
              icon="wall"
            >
              {{ $t('ui.draw.wall') }}
            </ToolButton>
            <ToolButton
              data-tool="wallMove"
              :title="$t('ui.editor.drag.to.move.a.wall')"
              icon="move"
            >
              {{ $t('ui.move.wall') }}
            </ToolButton>
            <ToolButton
              id="splitWall"
              :title="$t('ui.editor.split.the.selected.wall.at.its.midpoint')"
              icon="scissors"
            >
              {{ $t('ui.split.wall') }}
            </ToolButton>
            <ToolButton
              data-tool="demolish"
              :title="$t('ui.editor.modify.non.bearing.walls.x')"
              icon="hammer"
            >
              {{ $t('ui.modify.walls') }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.edit.tools') }}</span>
        </section>
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.layout.management')"
        >
          <div
            class="grp inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1"
          >
            <ToolButton
              class="danger"
              id="clearAll"
              :title="$t('ui.editor.clear.furniture.and.appliances.undo.is.available')"
              icon="trash"
            >
              {{ $t('ui.clear.layout') }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.layout.management') }}</span>
        </section>
      </div>
      <div
        v-show="activeTab === 'building'"
        class="ribbon-page flex min-h-[68px] w-max min-w-full items-center gap-0 px-3 py-2"
      >
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.layouts.dimensions')"
        >
          <RoomLayoutPicker />
          <ToolButton
            id="houseSettings"
            icon="compass"
          >
            {{ $t('ui.house.dimensions.blank.layout') }}
          </ToolButton>
          <HouseSettings />
          <span class="ribbon-section-label hidden">{{ $t('ui.layouts.dimensions') }}</span>
        </section>
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.drawing.layers')"
        >
          <div
            class="grp only2d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 in-[body.m3d]:hidden!"
            id="layers"
          >
            <ToolButton
              class="chip on"
              data-layer="dims"
              icon="align-center-x"
            >
              {{ $t('ui.dimensions') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-layer="customDimensions"
              :title="$t('ui.editor.show.or.hide.measurement.annotations')"
              icon="ruler"
            >
              {{ $t('ui.measurement.lines') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-layer="labels"
              icon="tag"
            >
              {{ $t('ui.rooms.2') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-layer="furn"
              icon="sofa"
            >
              {{ $t('ui.furniture') }}
            </ToolButton>
            <ToolButton
              class="chip"
              data-layer="grid"
              icon="grid"
            >
              {{ $t('ui.grid') }}
            </ToolButton>
            <ToolButton
              class="chip"
              data-layer="bearing"
              icon="wall"
            >
              {{ $t('ui.load.bearing.walls') }}
            </ToolButton>
            <ToolButton
              class="chip"
              id="constructionMode"
              icon="compass"
            >
              {{ $t('ui.construction.drawing') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-layer="smartSnap"
              :title="$t('ui.editor.snap.furniture.centers.and.edges.to.other.furniture')"
              icon="magnet"
            >
              {{ $t('ui.smart.snapping') }}
            </ToolButton>
            <ToolButton
              class="chip"
              data-layer="diagnostics"
              :title="$t('ui.editor.check.collisions.clearances.and.narrow.passages')"
              icon="scan"
            >
              {{ $t('ui.space.check') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-layer="collisionWarnings"
              :title="$t('ui.editor.show.overlap.and.600.mm.clearance.warnings')"
              icon="warning"
            >
              {{ $t('ui.collision.alerts') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-layer="wallSnap"
              :title="$t('ui.editor.snap.furniture.to.walls')"
              icon="wall"
            >
              {{ $t('ui.snap.to.walls') }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.drawing.layers') }}</span>
        </section>
      </div>
      <div
        v-show="activeTab === 'furniture'"
        class="ribbon-page flex min-h-[68px] w-max min-w-full items-center gap-0 px-3 py-2"
      >
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.panels')"
        >
          <div
            class="grp inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1"
            id="furnitureTransform"
            :aria-label="$t('ui.editor.rotation.and.grouping')"
          >
            <ToolButton
              data-furn-rotate="-15"
              :title="$t('ui.editor.rotate.15.degrees.counterclockwise')"
              icon="rotate-left"
            >
              -15°
            </ToolButton>
            <ToolButton
              data-furn-rotate="15"
              :title="$t('ui.editor.rotate.15.degrees.clockwise')"
              icon="rotate-right"
            >
              +15°
            </ToolButton>
            <ToolButton
              data-furn-rotate="45"
              :title="$t('ui.editor.rotate.45.degrees')"
              icon="refresh"
            >
              +45°
            </ToolButton>
            <ToolButton
              data-furn-rotate="custom"
              :title="$t('ui.editor.enter.a.rotation.angle')"
              icon="crosshair"
            >
              {{ $t('ui.custom.angle') }}
            </ToolButton>
            <ToolButton
              data-furn-group="create"
              :title="$t('ui.editor.group.selected.furniture')"
              icon="group"
            >
              {{ $t('ui.create.group') }}
            </ToolButton>
            <ToolButton
              data-furn-group="break"
              :title="$t('ui.editor.ungroup.selected.furniture')"
              icon="ungroup"
            >
              {{ $t('ui.ungroup') }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.rotate.group') }}</span>
        </section>
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.furniture.alignment')"
        >
          <div
            class="grp inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1"
            id="furnitureArrange"
            :aria-label="$t('ui.furniture.alignment')"
          >
            <ToolButton
              data-furn-arrange="left"
              :title="$t('ui.editor.align.left')"
              icon="align-left"
            >
              {{ $t('ui.align.left') }}
            </ToolButton>
            <ToolButton
              data-furn-arrange="centerX"
              :title="$t('ui.center.horizontally')"
              icon="align-center-x"
            >
              {{ $t('ui.center.horizontally') }}
            </ToolButton>
            <ToolButton
              data-furn-arrange="right"
              :title="$t('ui.editor.align.right')"
              icon="align-right"
            >
              {{ $t('ui.align.right') }}
            </ToolButton>
            <ToolButton
              data-furn-arrange="top"
              :title="$t('ui.editor.align.top')"
              icon="align-top"
            >
              {{ $t('ui.align.top') }}
            </ToolButton>
            <ToolButton
              data-furn-arrange="centerY"
              :title="$t('ui.center.vertically')"
              icon="align-center-y"
            >
              {{ $t('ui.center.vertically') }}
            </ToolButton>
            <ToolButton
              data-furn-arrange="bottom"
              :title="$t('ui.editor.align.bottom')"
              icon="align-bottom"
            >
              {{ $t('ui.align.bottom') }}
            </ToolButton>
            <ToolButton
              data-furn-arrange="distributeX"
              :title="$t('ui.editor.distribute.horizontally.select.at.least.three.items')"
              icon="distribute-x"
            >
              {{ $t('ui.distribute.horizontally') }}
            </ToolButton>
            <ToolButton
              data-furn-arrange="distributeY"
              :title="$t('ui.editor.distribute.vertically.select.at.least.three.items')"
              icon="distribute-y"
            >
              {{ $t('ui.distribute.vertically') }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.arrange.shift.multi.select') }}</span>
        </section>
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.panels')"
        >
          <div
            class="grp inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1"
            id="paneBtns"
          >
            <ToolButton
              class="chip"
              id="tgLib"
              icon="sofa"
            >
              {{ $t('ui.ribbon.library') }}
            </ToolButton>
            <ToolButton
              class="chip"
              id="tgPanel"
              icon="panel-right"
            >
              {{ $t('ui.ribbon.properties') }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.panels') }}</span>
        </section>
      </div>
      <div
        v-show="activeTab === 'view'"
        class="ribbon-page flex min-h-[68px] w-max min-w-full items-center gap-0 px-3 py-2"
      >
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.view')"
        >
          <div
            class="grp seg inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white bg-zinc-100 p-1 in-[body.busy]:pointer-events-none [&_.pill]:hidden [&_[data-view='2d']]:bg-white [&_[data-view='2d']]:text-zinc-900 [&_[data-view='2d']]:shadow-sm in-[body.m3d]:[&_[data-view='2d']]:bg-transparent in-[body.m3d]:[&_[data-view='2d']]:shadow-none in-[body.m3d]:[&_[data-view='3d']]:bg-white in-[body.m3d]:[&_[data-view='3d']]:text-zinc-900 in-[body.m3d]:[&_[data-view='3d']]:shadow-sm"
            id="viewSeg"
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
          <span class="ribbon-section-label hidden">{{ $t('ui.view') }}</span>
        </section>
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.quick.view')"
        >
          <div
            class="grp only2d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 in-[body.m3d]:hidden!"
          >
            <ToolButton
              id="zoomOut"
              :title="$t('ui.editor.zoom.out')"
              data-en-title="Zoom out"
              icon="minus"
            >
              −
            </ToolButton>
            <ToolButton
              id="zoomIn"
              :title="$t('ui.editor.zoom.in')"
              data-en-title="Zoom in"
              icon="plus"
            >
              ＋
            </ToolButton>
            <ToolButton
              id="fit"
              :title="$t('ui.editor.fit.to.window.f')"
              icon="maximize"
            >
              {{ $t('ui.fit') }}
            </ToolButton>
            <ToolButton
              id="s60"
              :title="$t('ui.editor.scale.1.60.original.plan.scale')"
              data-en-title="Show at 1:60 (same scale as the original plan)"
              icon="compass"
            >
              1:60
            </ToolButton>
            <ToolButton
              id="s100"
              :title="$t('ui.editor.scale.1.100.display')"
              data-en-title="Show at 1:100"
              icon="compass"
            >
              1:100
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.quick.view') }}</span>
        </section>
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.view.three.d.controls')"
        >
          <div
            class="grp only3d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 not-in-[body.m3d]:hidden!"
            id="modes3d"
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
          <div
            class="grp only3d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 not-in-[body.m3d]:hidden!"
          >
            <ToolButton
              id="vIso"
              icon="box"
            >
              {{ $t('ui.isometric') }}
            </ToolButton>
            <ToolButton
              id="vTop"
              icon="top-view"
            >
              {{ $t('ui.top') }}
            </ToolButton>
          </div>
          <div
            class="grp only3d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 not-in-[body.m3d]:hidden!"
          >
            <ToolButton
              class="chip on"
              data-cut="2.8"
              icon="building"
            >
              {{ $t('ui.full.height.walls') }}
            </ToolButton>
            <ToolButton
              class="chip"
              data-cut="1.2"
              icon="scissors"
            >
              {{ $t('ui.cutaway.walls') }}
            </ToolButton>
          </div>
          <div
            class="grp only3d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 not-in-[body.m3d]:hidden!"
            id="toggles3d"
          >
            <ToolButton
              class="chip on"
              data-t="furn"
              icon="sofa"
            >
              {{ $t('ui.furniture') }}
            </ToolButton>
            <ToolButton
              class="chip on"
              data-t="labels"
              icon="tag"
            >
              {{ $t('ui.room.labels') }}
            </ToolButton>
            <ToolButton
              class="chip"
              data-t="night"
              icon="moon"
            >
              {{ $t('ui.night') }}
            </ToolButton>
          </div>
          <div
            class="grp only3d inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 not-in-[body.m3d]:hidden!"
          >
            <label
              class="range inline-flex items-center gap-2 px-2 text-xs text-zinc-500 [&_input]:w-24 [&_span]:tabular-nums"
            >
              <span>{{ $t('ui.view.sunlight') }}</span>
              <input
                type="range"
                id="sun"
                min="7"
                max="18"
                step=".25"
                value="10"
                class="[width:84px]"
              />
              <span id="sunT">10:00</span>
            </label>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.view.three.d.controls') }}</span>
        </section>
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.view.window')"
        >
          <button
            class="btn inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-transparent bg-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap text-zinc-600 transition-colors [background:#fff] [border:1px_solid_var(--line)] hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 max-xl:px-2 pointer-coarse:min-h-11 [&.danger]:text-red-600 [&.is-active]:bg-studio-50 [&.is-active]:text-studio-700 [&.on]:border-studio-100 [&.on]:bg-studio-50 [&.on]:text-studio-700 [&.primary]:border-zinc-900 [&.primary]:bg-zinc-900 [&.primary]:text-white [&.primary]:hover:bg-zinc-700"
            id="fullscreen"
            :title="$t('ui.view.fullscreen.tooltip')"
            data-icon="maximize"
          >
            <AppIcon name="maximize" />
            <span
              class="ribbon-button-text text-[13px] max-xl:hidden in-[.ribbon-tab]:max-xl:inline"
            >
              {{ $t('ui.view.fullscreen') }}
            </span>
          </button>
          <span class="ribbon-section-label hidden">{{ $t('ui.view.window') }}</span>
        </section>
      </div>
      <div
        v-show="activeTab === 'file'"
        class="ribbon-page flex min-h-[68px] w-max min-w-full items-center gap-0 px-3 py-2"
      >
        <section
          class="ribbon-section relative flex min-h-10 shrink-0 items-center gap-1 border-r border-zinc-200 px-3 last:border-r-0 [&_.grp]:gap-1 [&_.grp]:border-0 [&_.grp]:p-0"
          :aria-label="$t('ui.file.import.export')"
        >
          <div class="ribbon-file-actions flex items-center gap-1">
            <ToolButton
              id="exportPng"
              icon="image"
            >
              {{ $t('ui.export.image') }}
            </ToolButton>
            <ToolButton
              id="exportConstruction"
              icon="compass"
            >
              {{ $t('ui.file.export.construction') }}
            </ToolButton>
            <ToolButton
              id="exportJson"
              icon="save"
            >
              {{ $t('ui.export.project.json') }}
            </ToolButton>
            <ToolButton
              id="importJson"
              icon="folder-open"
            >
              {{ $t('ui.file.import.plan') }}
            </ToolButton>
            <ToolButton
              class="danger"
              id="reset"
              icon="refresh"
            >
              {{ $t('ui.file.reset.default') }}
            </ToolButton>
          </div>
          <span class="ribbon-section-label hidden">{{ $t('ui.file.import.export') }}</span>
        </section>
      </div>
    </div>
    <input
      type="file"
      id="fileIn"
      accept=".json,application/json"
      hidden
    />
  </header>
</template>
<script setup>
import AppIcon from './AppIcon.vue';
import logo from '../assets/floorcery-mark.svg';
import ToolButton from './ToolButton.vue';
import AgentConnection from './AgentConnection.vue';
import { ref, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { editorPreferences } from '../services/editorPreferences.js';
import { locales, localeState, setLocale } from '../i18n/index.js';
import RoomLayoutPicker from './RoomLayoutPicker.vue';
import HouseSettings from './HouseSettings.vue';
const tabs = [
  { id: 'home', name: 'ui.home', icon: 'house' },
  { id: 'edit', name: 'ui.edit', icon: 'pencil' },
  { id: 'building', name: 'ui.building', icon: 'building' },
  { id: 'furniture', name: 'ui.furniture', icon: 'sofa' },
  { id: 'view', name: 'ui.view', icon: 'eye' },
  { id: 'file', name: 'ui.file', icon: 'folder' },
];
const activeTab = ref('home');
function navigateTab(event, id) {
  const index = tabs.findIndex((tab) => tab.id === id);
  const keys = {
    ArrowRight: (index + 1) % tabs.length,
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  };
  if (!(event.key in keys)) return;
  event.preventDefault();
  activeTab.value = tabs[keys[event.key]].id;
  nextTick(() => document.querySelectorAll('.ribbon-tab')[keys[event.key]]?.focus());
}
function openHelp() {
  window.dispatchEvent(new CustomEvent('floorplan:help'));
}
function openGuideSettings() {
  window.dispatchEvent(new CustomEvent('floorplan:guide-settings'));
}
function chooseTab(event) {
  if (tabs.some((tab) => tab.id === event.detail)) activeTab.value = event.detail;
}

const homeGroups = [
  {
    name: 'ui.ribbon.common.editing',
    actions: [
      { label: 'ui.select', icon: 'pointer', selector: '[data-tool="select"]' },
      { label: 'ui.undo', icon: 'undo', selector: '#undo' },
      { label: 'ui.redo', icon: 'redo', selector: '#redo' },
      { label: 'ui.measure', icon: 'ruler', selector: '[data-tool="measure"]' },
    ],
  },
  {
    name: 'ui.ribbon.layouts.furniture',
    actions: [
      { label: 'ui.house.dimensions', icon: 'compass', selector: '#houseSettings' },
      { label: 'ui.furniture.library', icon: 'sofa', selector: '#tgLib' },
      { label: 'ui.furniture.properties', icon: 'panel-right', selector: '#tgPanel' },
    ],
  },
  {
    name: 'ui.ribbon.view.modes',
    actions: [
      { label: 'ui.two.d.plan', icon: 'map', selector: '[data-view="2d"]' },
      { label: 'ui.three.d.scene', icon: 'box', selector: '[data-view="3d"]' },
      { label: 'ui.fit', icon: 'maximize', selector: '#fit' },
    ],
  },
  {
    name: 'ui.ribbon.common.files',
    actions: [
      { label: 'ui.export.image', icon: 'image', selector: '#exportPng' },
      { label: 'ui.save.plan', icon: 'save', selector: '#exportJson' },
    ],
  },
];
const version = ref(0);
let observer;
function targetFor(item) {
  return document.querySelector(item.selector);
}
function runQuickAction(item) {
  if (item.selector === '#undo' || item.selector === '#redo') return;
  const target = targetFor(item);
  if (target && !target.disabled) target.click();
  version.value++;
}
function quickDisabled(item) {
  version.value;
  const target = targetFor(item);
  return !target || target.disabled;
}
function quickActive(item) {
  version.value;
  const target = targetFor(item);
  if (!target) return false;
  if (item.selector === '[data-view="2d"]') return !document.body.classList.contains('m3d');
  if (item.selector === '[data-view="3d"]') return document.body.classList.contains('m3d');
  return target.classList.contains('on');
}
function syncRibbonTooltipLabels() {
  document.querySelectorAll('.office-ribbon button[data-icon]').forEach((button) => {
    const label = button.textContent.replace(/\s+/g, ' ').trim();
    if (label) button.setAttribute('aria-label', label);
  });
}
watch(
  () => localeState.locale,
  () => nextTick(syncRibbonTooltipLabels),
);
onMounted(() => {
  syncRibbonTooltipLabels();
  window.addEventListener('floorplan:tour-tab', chooseTab);
  observer = new MutationObserver(() => {
    version.value++;
  });
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  for (const group of homeGroups)
    for (const item of group.actions) {
      const target = targetFor(item);
      if (target)
        observer.observe(target, { attributes: true, attributeFilter: ['class', 'disabled'] });
    }
});
onUnmounted(() => {
  observer?.disconnect();
  window.removeEventListener('floorplan:tour-tab', chooseTab);
});
</script>
