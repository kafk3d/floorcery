<template>
  <section
    v-show="sunStudy.active"
    class="absolute bottom-3 left-1/2 z-20 w-[min(780px,calc(100%-24px))] -translate-x-1/2 p-3 not-in-[body.m3d]:bottom-16 max-sm:bottom-2 max-sm:p-2.5 max-sm:not-in-[body.m3d]:bottom-14"
    :class="floatingClass"
    :aria-label="t('ui.sun.title')"
  >
    <div class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        :class="[btnIconClass, sunStudy.playing && 'on']"
        :aria-label="sunStudy.playing ? t('ui.sun.pause') : t('ui.sun.play')"
        :aria-pressed="sunStudy.playing"
        data-icon="play"
        @click="togglePlay"
      >
        <AppIcon
          :name="sunStudy.playing ? 'pause' : 'play'"
          :size="16"
        />
      </button>
      <div class="flex items-center rounded-lg border border-line bg-paper">
        <button
          type="button"
          :class="btnIconClass"
          class="size-7!"
          :aria-label="t('ui.sun.previous.day')"
          data-icon="chevron-left"
          @click="shiftDay(-1)"
        >
          <AppIcon
            name="chevron-left"
            :size="15"
          />
        </button>
        <input
          type="date"
          :value="sunStudy.date"
          :aria-label="t('ui.sun.date')"
          class="h-7 w-[8.6rem] border-0 bg-transparent px-1 font-mono text-[12px] text-ink tabular-nums outline-none"
          @change="setDate(($event.target as HTMLInputElement).value)"
        />
        <button
          type="button"
          :class="btnIconClass"
          class="size-7!"
          :aria-label="t('ui.sun.next.day')"
          data-icon="chevron-right"
          @click="shiftDay(1)"
        >
          <AppIcon
            name="chevron-right"
            :size="15"
          />
        </button>
      </div>
      <button
        type="button"
        :class="btnClass"
        class="h-7! px-2.5! text-mute"
        :disabled="sunStudy.date === today"
        @click="setDate(today)"
      >
        {{ t('ui.sun.today') }}
      </button>
      <span class="flex-1"></span>
      <MenuPopover
        name="sun-location"
        icon="pin"
        :label="site.label || t('ui.sun.location')"
        show-label
        placement="top-end"
        panel-class="w-72"
        trigger-class="max-w-[200px] [&_span]:truncate"
      >
        <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ t('ui.sun.location') }}</p>
        <label class="relative mx-1 mb-1 flex items-center">
          <AppIcon
            name="search"
            :size="14"
            class="pointer-events-none absolute left-2.5 text-faint"
          />
          <input
            v-model="query"
            type="search"
            :class="inputClass"
            class="pl-8"
            :placeholder="t('ui.sun.search')"
            :aria-label="t('ui.sun.search')"
          />
        </label>
        <div class="flex max-h-56 flex-col overflow-y-auto">
          <button
            v-for="city in matches"
            :key="city.name + city.country"
            type="button"
            :class="btnRowClass"
            @click="chooseCity(city)"
          >
            <span class="min-w-0 flex-1 truncate text-left">{{ city.name }}</span>
            <span class="font-mono text-[10.5px] text-faint">{{ city.country }}</span>
          </button>
          <p
            v-if="!matches.length"
            class="px-2.5 py-2 text-[12px] text-mute"
          >
            {{ t('ui.sun.no.results') }}
          </p>
        </div>
        <span class="mx-1 my-1 h-px shrink-0 bg-line"></span>
        <button
          type="button"
          :class="btnRowClass"
          :disabled="locating"
          @click="useMyLocation"
        >
          <AppIcon
            name="locate"
            :size="16"
          />
          <span class="min-w-0 flex-1 truncate text-left">{{ t('ui.sun.my.location') }}</span>
        </button>
        <div class="grid grid-cols-2 gap-1.5 px-1 pt-1.5 pb-1">
          <label class="flex flex-col gap-1 text-[11px] text-mute">
            {{ t('ui.sun.latitude') }}
            <input
              type="number"
              min="-90"
              max="90"
              step="0.0001"
              :value="site.latitude.toFixed(4)"
              :class="inputClass"
              class="font-mono text-[12px]"
              @change="setCoordinate('latitude', ($event.target as HTMLInputElement).value)"
            />
          </label>
          <label class="flex flex-col gap-1 text-[11px] text-mute">
            {{ t('ui.sun.longitude') }}
            <input
              type="number"
              min="-180"
              max="180"
              step="0.0001"
              :value="site.longitude.toFixed(4)"
              :class="inputClass"
              class="font-mono text-[12px]"
              @change="setCoordinate('longitude', ($event.target as HTMLInputElement).value)"
            />
          </label>
        </div>
      </MenuPopover>
      <MenuPopover
        name="sun-north"
        icon="north"
        :label="`${t('ui.sun.north')} ${Math.round(northPreview)}°`"
        show-label
        placement="top-end"
        panel-class="w-64"
        trigger-class="[&_.app-icon:first-child]:transition-transform"
      >
        <p :class="[labelClass, 'px-2.5 pt-1.5 pb-1']">{{ t('ui.sun.north') }}</p>
        <div class="flex items-center gap-3 px-2.5 py-2">
          <span
            class="relative flex size-14 shrink-0 items-center justify-center rounded-full border border-line bg-sheet"
            aria-hidden="true"
          >
            <span
              class="absolute inset-1.5 flex justify-center transition-transform"
              :style="{ transform: `rotate(${northPreview}deg)` }"
            >
              <span class="h-1/2 w-0.5 rounded-full bg-ink"></span>
            </span>
            <span class="absolute top-0.5 font-mono text-[9px] text-faint">N</span>
          </span>
          <p class="text-[12px] leading-relaxed text-mute">{{ t('ui.sun.north.help') }}</p>
        </div>
        <div class="flex items-center gap-1 px-1 pb-1">
          <button
            type="button"
            :class="btnIconClass"
            :aria-label="`−15°`"
            data-icon="rotate-left"
            @click="commitNorth(northPreview - 15)"
          >
            <AppIcon
              name="rotate-left"
              :size="15"
            />
          </button>
          <input
            type="range"
            min="0"
            max="359"
            step="1"
            :value="northPreview"
            :aria-label="t('ui.sun.north')"
            class="h-8 min-w-0 flex-1 accent-ink"
            @input="northDraft = +($event.target as HTMLInputElement).value"
            @change="commitNorth(+($event.target as HTMLInputElement).value)"
          />
          <button
            type="button"
            :class="btnIconClass"
            :aria-label="`+15°`"
            data-icon="rotate-right"
            @click="commitNorth(northPreview + 15)"
          >
            <AppIcon
              name="rotate-right"
              :size="15"
            />
          </button>
        </div>
      </MenuPopover>
      <button
        type="button"
        :class="btnIconClass"
        :aria-label="t('ui.sun.close')"
        data-icon="x"
        @click="close"
      >
        <AppIcon
          name="x"
          :size="16"
        />
      </button>
    </div>
    <div class="relative mt-2 h-14 select-none">
      <div
        class="absolute inset-x-0 top-6 h-2 rounded-full ring-1 ring-ink/5"
        :style="{ background: gradient }"
      ></div>
      <template v-if="times.sunrise !== null">
        <span
          v-for="mark in marks"
          :key="mark.key"
          class="pointer-events-none absolute top-5 h-4 w-px bg-ink/40"
          :style="{ left: `${((mark.minutes as number) / 1440) * 100}%` }"
        ></span>
      </template>
      <span
        class="pointer-events-none absolute top-0 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 font-mono text-[11px] text-paper tabular-nums shadow-float"
        :style="{ left: `${(sunStudy.minutes / 1440) * 100}%` }"
      >
        {{ clock(sunStudy.minutes) }}
      </span>
      <input
        type="range"
        min="0"
        max="1435"
        step="5"
        :value="sunStudy.minutes"
        :aria-label="t('ui.sun.time')"
        :aria-valuetext="clock(sunStudy.minutes)"
        class="absolute inset-x-0 top-4 h-6 w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-paper [&::-moz-range-thumb]:bg-ink [&::-moz-range-track]:bg-transparent [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-paper [&::-webkit-slider-thumb]:bg-ink [&::-webkit-slider-thumb]:shadow-[0_1px_4px_rgb(24_24_27/0.35)]"
        @input="setMinutes(+($event.target as HTMLInputElement).value)"
      />
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 flex justify-between font-mono text-[10px] text-faint tabular-nums"
        aria-hidden="true"
      >
        <span
          v-for="hour in [0, 3, 6, 9, 12, 15, 18, 21, 24]"
          :key="hour"
          class="w-0 text-center"
        >
          <span class="-ml-2 inline-block w-4">{{ String(hour).padStart(2, '0') }}</span>
        </span>
      </div>
    </div>
    <dl
      class="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-2 font-mono text-[11px] text-faint tabular-nums"
    >
      <template v-if="times.polar">
        <div class="flex gap-1.5">
          <dt>{{ t(times.polar === 'day' ? 'ui.sun.polar.day' : 'ui.sun.polar.night') }}</dt>
        </div>
      </template>
      <template v-else>
        <div class="flex gap-1.5">
          <dt>{{ t('ui.sun.sunrise') }}</dt>
          <dd class="text-graphite">{{ clock(times.sunrise) }}</dd>
        </div>
        <div class="flex gap-1.5">
          <dt>{{ t('ui.sun.sunset') }}</dt>
          <dd class="text-graphite">{{ clock(times.sunset) }}</dd>
        </div>
        <div class="flex gap-1.5">
          <dt>{{ t('ui.sun.daylight') }}</dt>
          <dd class="text-graphite">
            {{ duration((times.sunset as number) - (times.sunrise as number)) }}
          </dd>
        </div>
      </template>
      <span class="flex-1"></span>
      <div class="flex gap-1.5">
        <dt>{{ t('ui.sun.altitude') }}</dt>
        <dd class="text-graphite">{{ Math.round(degrees(position.altitude)) }}°</dd>
      </div>
      <div class="flex gap-1.5">
        <dt>{{ t('ui.sun.azimuth') }}</dt>
        <dd class="text-graphite">{{ Math.round(degrees(position.azimuth)) }}°</dd>
      </div>
    </dl>
  </section>
</template>
<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import MenuPopover from './MenuPopover.vue';
import { t } from '../i18n/index.ts';
import type { Site } from '../types/project.ts';
import { sunStudy } from '../stores/sunStudy.ts';
import { viewState } from '../stores/viewState.ts';
import { sceneController } from '../services/sceneController.ts';
import { cities, browserTimeZone, defaultSite, siteFromCity } from '../data/cities.ts';
import { dayTimes, isoDateInZone, minutesInZone, sunAt } from '../services/solarPosition.ts';
import {
  btnClass,
  btnIconClass,
  btnRowClass,
  floatingClass,
  inputClass,
  labelClass,
} from './ui.ts';

const fallback = defaultSite();
const query = ref(''),
  locating = ref(false),
  northDraft = ref<number | null>(null);
const savedSite = computed(() => viewState.site || fallback);
const site = computed(() =>
  northDraft.value === null ? savedSite.value : { ...savedSite.value, north: northDraft.value },
);
const northPreview = computed(() => site.value.north || 0);
const today = computed(() => isoDateInZone(new Date(), site.value.timeZone));
const times = computed(() => dayTimes(sunStudy.date || today.value, site.value));
const position = computed(() => sunAt(sunStudy.date || today.value, sunStudy.minutes, site.value));
const marks = computed(() => [
  { key: 'rise', minutes: times.value.sunrise },
  { key: 'set', minutes: times.value.sunset },
]);
const matches = computed(() => {
  const search = query.value.trim().toLowerCase();
  return cities
    .filter((city) => !search || `${city.name} ${city.country}`.toLowerCase().includes(search))
    .slice(0, 40);
});
const gradient = computed(() => {
  const stops: string[] = [];
  for (let minute = 0; minute <= 1440; minute += 30) {
    const altitude = degrees(sunAt(sunStudy.date || today.value, minute, site.value).altitude);
    const color =
      altitude < -6
        ? '#2a3042'
        : altitude < 0
          ? '#8c6f8f'
          : altitude < 8
            ? '#f0a76b'
            : altitude < 20
              ? '#f6cf86'
              : '#fbe7a8';
    stops.push(`${color} ${((minute / 1440) * 100).toFixed(2)}%`);
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
});

function degrees(radians: number): number {
  return (radians * 180) / Math.PI;
}
function clock(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  const total = Math.round(minutes) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
function duration(minutes: number): string {
  const total = Math.round(minutes);
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`;
}
function setMinutes(value: number): void {
  sunStudy.minutes = Math.max(0, Math.min(1435, value));
}
function setDate(value: string): void {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) sunStudy.date = value;
}
function shiftDay(delta: number): void {
  const [year, month, day] = (sunStudy.date || today.value).split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + delta));
  setDate(next.toISOString().slice(0, 10));
}
function saveSite(next: Site): void {
  window.dispatchEvent(new CustomEvent('floorplan:set-site', { detail: next }));
}
function chooseCity(city: (typeof cities)[number]): void {
  saveSite({ ...siteFromCity(city), north: savedSite.value.north || 0 });
  query.value = '';
}
function setCoordinate(key: 'latitude' | 'longitude', value: string): void {
  const number = Number(value);
  const limit = key === 'latitude' ? 90 : 180;
  if (!Number.isFinite(number) || Math.abs(number) > limit) return;
  saveSite({ ...savedSite.value, [key]: number, label: savedSite.value.label });
}
function commitNorth(value: number): void {
  northDraft.value = null;
  saveSite({ ...savedSite.value, north: ((Math.round(value) % 360) + 360) % 360 });
}
function useMyLocation(): void {
  if (!navigator.geolocation) return;
  locating.value = true;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      locating.value = false;
      saveSite({
        latitude: Number(coords.latitude.toFixed(4)),
        longitude: Number(coords.longitude.toFixed(4)),
        timeZone: browserTimeZone(),
        label: t('ui.sun.current.location'),
        north: savedSite.value.north || 0,
      });
    },
    () => (locating.value = false),
    { maximumAge: 600000, timeout: 10000 },
  );
}
let frame = 0,
  last = 0;
function step(now: number): void {
  if (!sunStudy.playing) return;
  const elapsed = last ? Math.min(100, now - last) : 16;
  last = now;
  const next = sunStudy.minutes + elapsed * 0.09;
  if (next >= 1435) {
    setMinutes(1435);
    sunStudy.playing = false;
    return;
  }
  sunStudy.minutes = next;
  frame = requestAnimationFrame(step);
}
function togglePlay(): void {
  sunStudy.playing = !sunStudy.playing;
  cancelAnimationFrame(frame);
  last = 0;
  if (sunStudy.playing) {
    if (sunStudy.minutes >= 1430 || (times.value.sunset && sunStudy.minutes >= times.value.sunset))
      sunStudy.minutes = Math.max(0, Math.floor((times.value.sunrise ?? 360) / 5) * 5 - 30);
    frame = requestAnimationFrame(step);
  }
}
function close(): void {
  sunStudy.playing = false;
  sunStudy.active = false;
}
watch(
  () => sunStudy.active,
  (active) => {
    if (active && !sunStudy.date) {
      sunStudy.date = today.value;
      sunStudy.minutes = Math.round(minutesInZone(new Date(), site.value.timeZone) / 5) * 5;
    }
    if (!active) sunStudy.playing = false;
  },
);
watch(
  () => [sunStudy.active, sunStudy.date, sunStudy.minutes, site.value],
  () =>
    sceneController?.setSunStudy?.({
      active: sunStudy.active,
      date: sunStudy.date || today.value,
      minutes: sunStudy.minutes,
      site: site.value,
    }),
  { deep: true },
);
onUnmounted(() => cancelAnimationFrame(frame));
</script>
