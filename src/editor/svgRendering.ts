export function setSvgLayerMarkup(
  target: string | Element | null,
  markup: string | null | undefined,
  root: ParentNode | null = globalThis.document,
): boolean {
  const element = typeof target === 'string' ? root?.querySelector(target) : target;
  if (!element) return false;
  const next = String(markup ?? '');
  if (element.innerHTML !== next) element.innerHTML = next;
  return true;
}

export type SvgRenderer = {
  invalidate: (items?: Iterable<number> | null) => void;
  render: () => void;
  renderDirty: () => void;
  renderLayers: (items: Iterable<number>) => void;
  readonly dirtyCount: number;
  readonly layerCount: number;
};

export function createSvgRenderer({
  layers = [],
  afterRender = () => {},
}: {
  layers?: (() => void)[];
  afterRender?: () => void;
} = {}): SvgRenderer {
  const stages = [...layers];
  if (stages.some((stage) => typeof stage !== 'function'))
    throw new TypeError('Every SVG stage must be a function');
  const dirty = new Set<number>(stages.map((_, i) => i));
  const indices = (): number[] => [...dirty].sort((a, b) => a - b);
  const run = (items: Iterable<number>, after: boolean = true): void => {
    for (const index of items)
      if (stages[index]) {
        stages[index]();
        dirty.delete(index);
      }
    if (after) afterRender();
  };
  return {
    invalidate(items?: Iterable<number> | null): void {
      if (items == null) stages.forEach((_, i) => dirty.add(i));
      else
        for (const index of items)
          if (Number.isInteger(index) && index >= 0 && index < stages.length) dirty.add(index);
    },
    render(): void {
      this.invalidate();
      run(indices());
    },
    renderDirty(): void {
      if (dirty.size) run(indices());
    },
    renderLayers(items: Iterable<number>): void {
      run(items, false);
    },
    get dirtyCount() {
      return dirty.size;
    },
    get layerCount() {
      return stages.length;
    },
  };
}
