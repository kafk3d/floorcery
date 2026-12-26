<template>
  <div
    id="view3d"
    class="pointer-events-auto invisible absolute inset-0 opacity-0 transition-opacity duration-300 in-[.is3d]:visible in-[.is3d]:opacity-100 in-[body.msplit]:visible in-[body.msplit]:opacity-100 [&_canvas]:block [&_canvas]:outline-none"
  >
    <div
      id="walkOverlay"
      class="absolute inset-0 z-10 hidden cursor-pointer items-center justify-center bg-ink/30 backdrop-blur-[2px] [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:tracking-tight [&_p]:my-1 [&_p]:text-[13px] [&_p]:text-mute [&>div]:max-w-[360px] [&>div]:rounded-xl [&>div]:border [&>div]:border-line [&>div]:bg-paper [&>div]:p-6 [&>div]:text-center [&>div]:shadow-float"
    >
      <div>
        <h3 data-en="Walk mode">{{ $t('ui.editor.walk.mode') }}</h3>
        <p id="wo1"></p>
        <p id="wo2"></p>
        <p id="wo3"></p>
      </div>
    </div>
    <div
      id="cross"
      class="pointer-events-none absolute top-1/2 left-1/2 z-10 -mt-2 -ml-2 hidden size-4 before:absolute before:top-1/2 before:h-px before:w-4 before:bg-white after:absolute after:left-1/2 after:h-4 after:w-px after:bg-white"
    ></div>
    <div
      id="joy"
      class="absolute bottom-7 left-7 z-10 hidden size-[130px] touch-none rounded-full border-2 border-white/70 bg-white/25 shadow-lg backdrop-blur-xs [&_i]:pointer-events-none [&_i]:absolute [&_i]:top-1/2 [&_i]:left-1/2 [&_i]:-mt-7 [&_i]:-ml-7 [&_i]:size-14 [&_i]:rounded-full [&_i]:bg-white/90 [&_i]:shadow-md"
    >
      <i></i>
    </div>
    <button
      class="btn primary absolute right-4 bottom-16 z-10 hidden h-9 rounded-lg bg-ink px-4 text-[13px] font-medium text-paper shadow-float transition-colors hover:bg-graphite"
      id="walkExit"
      data-en="Exit walk"
    >
      {{ $t('ui.editor.exit.walk') }}
    </button>
    <div
      id="hint3d"
      class="pointer-events-none absolute top-16 left-1/2 z-10 w-max max-w-[min(520px,calc(100%-24px))] -translate-x-1/2 rounded-lg bg-ink/80 px-3 py-1.5 text-center text-[12px] leading-snug text-balance text-paper shadow-float backdrop-blur-sm transition-opacity empty:hidden in-[.animating]:opacity-0 @max-2xl/stage:hidden"
    ></div>
  </div>
</template>
