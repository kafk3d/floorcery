<template>
  <div
    id="view3d"
    class="invisible absolute inset-0 opacity-0 transition-opacity duration-300 in-[.is3d]:visible in-[.is3d]:opacity-100 [&_canvas]:block [&_canvas]:outline-none"
  >
    <div
      id="walkOverlay"
      class="absolute inset-0 z-10 hidden cursor-pointer items-center justify-center bg-zinc-900/35 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_p]:my-1 [&_p]:text-sm [&_p]:text-zinc-500 [&>div]:max-w-[360px] [&>div]:rounded-xl [&>div]:bg-white [&>div]:p-6 [&>div]:text-center"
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
      class="btn primary absolute right-4 bottom-7 z-10 hidden inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-transparent bg-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 max-xl:px-2 pointer-coarse:min-h-11 [&.danger]:text-red-600 [&.is-active]:bg-studio-50 [&.is-active]:text-studio-700 [&.on]:border-studio-100 [&.on]:bg-studio-50 [&.on]:text-studio-700 [&.primary]:border-zinc-900 [&.primary]:bg-zinc-900 [&.primary]:text-white [&.primary]:hover:bg-zinc-700"
      id="walkExit"
      data-en="Exit walk"
    >
      {{ $t('ui.editor.exit.walk') }}
    </button>
    <div
      id="hint3d"
      class="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-zinc-900/80 px-4 py-1.5 text-xs whitespace-nowrap text-white in-[.animating]:opacity-0"
    ></div>
  </div>
</template>
