import { embedPlanIllustrations } from '../furniture/models/planIllustrations.ts';

export async function capturePlan(svg: SVGSVGElement): Promise<string> {
  const clone = svg.cloneNode(true) as SVGSVGElement,
    bounds = svg.getBoundingClientRect();
  const scale = Math.min(1, 1600 / Math.max(bounds.width, bounds.height));
  const width = Math.max(1, Math.round(bounds.width * scale)),
    height = Math.max(1, Math.round(bounds.height * scale));
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', width as unknown as string);
  clone.setAttribute('height', height as unknown as string);
  clone.querySelector('#planReference')?.remove();
  clone
    .querySelectorAll('#gSel, #gFloorOutline, #gAreaDraft')
    .forEach((node) => node.replaceChildren());
  await embedPlanIllustrations(clone);
  const source = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(clone)], {
      type: 'image/svg+xml;charset=utf-8',
    }),
  );
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#f7f7f8';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(source);
  }
}
