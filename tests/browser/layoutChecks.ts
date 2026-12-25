export type LayoutIssue =
  | { kind: 'wrap'; target: string; lines: number }
  | { kind: 'offscreen'; target: string; rect: number[] }
  | { kind: 'sideways'; target: string; by: number }
  | { kind: 'overlap'; target: string; by: number }
  | { kind: 'covered'; target: string; points: number }
  | { kind: 'select-arrow'; target: string }
  | { kind: 'spill'; target: string };
export type LayoutAudit = { scenario: string; issues: LayoutIssue[] };

export function auditLayout(scenario: string): LayoutAudit {
  const issues: LayoutIssue[] = [];
  const vw = innerWidth,
    vh = innerHeight;
  const visible = (element: Element): boolean => {
    if (!element.isConnected || element.closest('[hidden],[inert]')) return false;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)
      return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const describe = (element: Element): string => {
    const text = (element.getAttribute('aria-label') || element.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    const id = element.id ? `#${element.id}` : '';
    const testId = (element as HTMLElement).dataset.testid
      ? `[${(element as HTMLElement).dataset.testid}]`
      : '';
    return `${element.tagName.toLowerCase()}${id}${testId}${text ? ` "${text}"` : ''}`;
  };
  const lines = (element: Element): number => {
    const rects: DOMRect[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (!node.textContent.trim()) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest('.sr-only') || !visible(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) if (rect.width > 1) rects.push(rect);
    }
    rects.sort((a, b) => a.top - b.top);
    let count = 0,
      bottom = -Infinity;
    for (const rect of rects)
      if (rect.top >= bottom - 2) {
        count++;
        bottom = rect.bottom;
      } else bottom = Math.max(bottom, rect.bottom);
    return count;
  };
  const buttons = [
    ...document.querySelectorAll('button, a[href], [role="tab"], summary, label'),
  ].filter(visible);
  for (const button of buttons) {
    if (button.matches('label') && !button.closest('header, [role="toolbar"]')) continue;
    const count = lines(button);
    if (count > 1 && !button.closest('[data-allow-wrap], p, li'))
      issues.push({ kind: 'wrap', target: describe(button), lines: count });
  }
  const chrome = [
    ...document.querySelectorAll(
      'header > *, #tools, #stage > div > div, #scalebar, .studio-panel, #insightsPanel, [data-panel-flyout], [role="dialog"], [role="tooltip"], footer, aside, [data-layer-surface]',
    ),
  ].filter(visible);
  for (const element of chrome) {
    const rect = element.getBoundingClientRect();
    if (rect.left < -1 || rect.top < -1 || rect.right > vw + 1 || rect.bottom > vh + 1)
      issues.push({
        kind: 'offscreen',
        target: describe(element),
        rect: [rect.left, rect.top, rect.right, rect.bottom].map(Math.round),
      });
    if (element.scrollWidth > element.clientWidth + 1) {
      const style = getComputedStyle(element);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll')
        if (!element.matches('[data-scroll-x]'))
          issues.push({
            kind: 'sideways',
            target: describe(element),
            by: element.scrollWidth - element.clientWidth,
          });
    }
  }
  if (document.documentElement.scrollWidth > vw + 1)
    issues.push({
      kind: 'sideways',
      target: 'document',
      by: document.documentElement.scrollWidth - vw,
    });
  const interactive = [
    ...document.querySelectorAll(
      'header[data-layer="header"] button, header[data-layer="header"] a[href], #tools button',
    ),
  ]
    .filter(visible)
    .map((element) => ({ element, rect: element.getBoundingClientRect() }));
  for (let i = 0; i < interactive.length; i++)
    for (let j = i + 1; j < interactive.length; j++) {
      const a = interactive[i],
        b = interactive[j];
      if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
      const x = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const y = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (x > 2 && y > 2)
        issues.push({
          kind: 'overlap',
          target: `${describe(a.element)} × ${describe(b.element)}`,
          by: Math.round(Math.min(x, y)),
        });
    }
  const ranks: Record<string, number> = {
    canvas: 1,
    canvasRaised: 1,
    panel: 2,
    sidebar: 3,
    header: 4,
    popover: 5,
    dialog: 6,
    guide: 6,
    tooltip: 7,
    toast: 8,
  };
  const surfaceSelector =
    'header, #tools, #stage > div > div, #scalebar, #fab, [data-layer], aside, footer';
  const rank = (element: Element): number => {
    const declared = element.closest<HTMLElement>('[data-layer]')?.dataset.layer;
    if (declared) return ranks[declared] ?? 1;
    if (element.closest('footer')) return ranks.header;
    return ranks.canvas;
  };
  const surfaces = [...document.querySelectorAll(surfaceSelector)].filter(
    (element) => visible(element) && getComputedStyle(element).pointerEvents !== 'none',
  );
  for (const surface of surfaces) {
    const rect = surface.getBoundingClientRect();
    const covered = new Map<Element, number>();
    for (let gx = 1; gx < 8; gx++)
      for (let gy = 1; gy < 8; gy++) {
        const x = rect.left + (rect.width * gx) / 8,
          y = rect.top + (rect.height * gy) / 8;
        if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
        const hit = document.elementFromPoint(x, y);
        if (!hit || surface.contains(hit) || hit.closest('[role="tooltip"]')) continue;
        const owner = hit.closest(surfaceSelector) || hit;
        if (owner.contains(surface) || owner.matches('svg, #plan, #stage, main')) continue;
        if (rank(owner) > rank(surface)) continue;
        covered.set(owner, (covered.get(owner) || 0) + 1);
      }
    for (const [owner, count] of covered)
      if (count >= 2)
        issues.push({
          kind: 'covered',
          target: `${describe(surface)} under ${describe(owner)}`,
          points: count,
        });
  }
  for (const select of document.querySelectorAll('select'))
    if (visible(select) && parseFloat(getComputedStyle(select).paddingInlineEnd) < 22)
      issues.push({ kind: 'select-arrow', target: describe(select) });
  const panels = [
    ...document.querySelectorAll(
      '.studio-panel, #insightsPanel, [data-panel-flyout], aside, [role="dialog"]',
    ),
  ].filter(visible);
  for (const panel of panels) {
    const box = panel.getBoundingClientRect();
    for (const element of panel.querySelectorAll(
      'p, span, b, h2, h3, h4, li, td, th, small, strong',
    )) {
      if (!visible(element) || element.closest('[data-scroll-x]')) continue;
      const rect = element.getBoundingClientRect();
      if (
        (rect.right > box.right + 1 && rect.left < box.right) ||
        (rect.left < box.left - 1 && rect.right > box.left)
      ) {
        issues.push({ kind: 'spill', target: `${describe(element)} in ${describe(panel)}` });
        break;
      }
    }
  }
  return { scenario, issues };
}
