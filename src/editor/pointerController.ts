type PointerHandlers = {
  onDown?: (event: PointerEvent) => void;
  onMove?: (event: PointerEvent) => void;
  onUp?: (event: PointerEvent) => void;
  onCancel?: (event: PointerEvent) => void;
  onWheel?: (event: WheelEvent) => void;
  onDoubleClick?: (event: MouseEvent) => void;
};
type PointerHandler = PointerHandlers[keyof PointerHandlers];
export type PointerController = {
  capture: (id: number) => void;
  release: (id: number) => void;
  attach: () => void;
  detach: () => void;
  readonly attached: boolean;
};

export function createPointerController(
  target: Element,
  { onDown, onMove, onUp, onCancel, onWheel, onDoubleClick }: PointerHandlers = {},
): PointerController {
  if (!target?.addEventListener) throw new TypeError('Pointer target required');
  const bindings: [string, PointerHandler][] = (
    [
      ['pointerdown', onDown],
      ['pointermove', onMove],
      ['pointerup', onUp],
      ['pointercancel', onCancel ?? onUp],
      ['wheel', onWheel],
      ['dblclick', onDoubleClick],
    ] as [string, PointerHandler][]
  ).filter(([, fn]) => typeof fn === 'function');
  const capture = (id: number): void => {
    if (target.setPointerCapture) target.setPointerCapture(id);
  };
  const release = (id: number): void => {
    if (target.hasPointerCapture?.(id)) target.releasePointerCapture(id);
  };
  let attached = false;
  return {
    capture,
    release,
    attach(): void {
      if (attached) return;
      for (const [event, fn] of bindings)
        (target as EventTarget).addEventListener(
          event,
          fn as EventListener,
          event === 'wheel' ? { passive: false } : undefined,
        );
      attached = true;
    },
    detach(): void {
      if (!attached) return;
      for (const [event, fn] of bindings)
        (target as EventTarget).removeEventListener(
          event,
          fn as EventListener,
          event === 'wheel' ? ({ passive: false } as AddEventListenerOptions) : undefined,
        );
      attached = false;
    },
    get attached() {
      return attached;
    },
  };
}
