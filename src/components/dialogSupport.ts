const focusable =
  'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';
export function trapFocus(event: KeyboardEvent, container: HTMLElement | null | undefined): void {
  if (!container) return;
  const items = [...container.querySelectorAll<HTMLElement>(focusable)].filter(
    (item) => item.tabIndex >= 0 && item.offsetParent !== null,
  );
  if (!items.length) return;
  const first = items[0],
    last = items.at(-1) as HTMLElement;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
export function downloadFile(name: string, content: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function printHtml(html: string): HTMLIFrameElement {
  const frame = document.createElement('iframe');
  frame.className = 'pointer-events-none fixed start-0 top-0 size-px border-0 opacity-0';
  frame.setAttribute('aria-hidden', 'true');
  frame.srcdoc = html;
  frame.onload = () => {
    try {
      (frame.contentWindow as Window).focus();
      (frame.contentWindow as Window).print();
    } finally {
      setTimeout(() => frame.remove(), 60000);
    }
  };
  document.body.append(frame);
  return frame;
}
