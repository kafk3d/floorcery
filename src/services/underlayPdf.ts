import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export async function readUnderlayPdf(file: Blob): Promise<PDFDocumentProxy> {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

export async function rasterizeUnderlayPage(
  pdf: PDFDocumentProxy,
  number: number,
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(number);
  const initial = page.getViewport({ scale: 1 });
  const scale = Math.min(2.5, 1800 / Math.max(initial.width, initial.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}
