import { deleteDocument, readDocument, writeDocument } from '../services/projectStorage.ts';
import { noteLimits } from './notes.ts';
import type { Attachment } from '../types/project.ts';

type StoredAttachment = { version: number; meta: Attachment; bytes: ArrayBuffer };

const key = (id: string): string => `attachment:${id}`;
const maxSide = 2400;
const inputLimit = 60 * 1024 * 1024;
const extensions: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
};
export class AttachmentError extends Error {
  declare key: string;
  declare params?: { size: number };
  constructor(key: string, params?: { size: number }) {
    super(key);
    this.key = key;
    this.params = params;
  }
}
export function attachmentType(file: Pick<File, 'type' | 'name'>): string | null {
  const type = String(file.type || '').toLowerCase();
  if (Object.values(extensions).includes(type)) return type;
  const extension = String(file.name || '')
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/)?.[1];
  return extensions[extension as string] || null;
}
async function sha256(buffer: ArrayBuffer): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}
function encode(bitmap: ImageBitmap, width: number, height: number): Promise<Blob | null> {
  const canvas: OffscreenCanvas | HTMLCanvasElement =
    typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  if ((canvas as OffscreenCanvas).convertToBlob)
    return (canvas as OffscreenCanvas).convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  return new Promise<Blob | null>((resolve) =>
    (canvas as HTMLCanvasElement).toBlob(resolve, 'image/jpeg', 0.86),
  );
}
const renamed = (name: string, extension: string): string =>
  `${String(name || 'photo').replace(/\.[a-z0-9]+$/i, '') || 'photo'}.${extension}`;
export async function prepareAttachment(
  file: File,
  { now = new Date().toISOString() }: { now?: string } = {},
): Promise<{ meta: Attachment; buffer: ArrayBuffer }> {
  const type = attachmentType(file);
  if (!type) throw new AttachmentError('ui.notes.error.type');
  const limit = noteLimits.fileBytes;
  if (type === 'application/pdf' ? file.size > limit : file.size > inputLimit)
    throw new AttachmentError('ui.notes.error.size', { size: Math.round(limit / 1048576) });
  let blob: Blob | null = file,
    name = String(file.name || 'file').slice(-noteLimits.name),
    width: number | undefined,
    height: number | undefined;
  if (type === 'application/pdf') {
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...head) !== '%PDF-') throw new AttachmentError('ui.notes.error.read');
  } else {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new AttachmentError(
        type.startsWith('image/hei') ? 'ui.notes.error.heic' : 'ui.notes.error.read',
      );
    }
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    width = Math.max(1, Math.round(bitmap.width * scale));
    height = Math.max(1, Math.round(bitmap.height * scale));
    if (scale < 1 || type.startsWith('image/hei') || file.size > 4 * 1024 * 1024) {
      blob = await encode(bitmap, width, height);
      name = renamed(name, 'jpg').slice(-noteLimits.name);
    }
    bitmap.close?.();
  }
  if (!blob || blob.size > limit)
    throw new AttachmentError('ui.notes.error.size', { size: Math.round(limit / 1048576) });
  const buffer = await blob.arrayBuffer();
  const meta: Attachment = {
    id: `att-${crypto.randomUUID()}`,
    name,
    type: (blob === file ? type : 'image/jpeg') as Attachment['type'],
    size: buffer.byteLength,
    createdAt: now,
    ...(width ? { width, height } : {}),
  };
  const digest = await sha256(buffer);
  if (digest) meta.sha256 = digest;
  return { meta, buffer };
}
const urls = new Map<string, Promise<string | null>>();
export async function storeAttachment(meta: Attachment, buffer: ArrayBuffer): Promise<void> {
  try {
    await writeDocument(key(meta.id), { version: 1, meta, bytes: buffer });
  } catch {
    throw new AttachmentError('ui.notes.error.storage');
  }
}
export async function loadAttachment(id: string): Promise<Blob | null> {
  try {
    const value = await readDocument<StoredAttachment>(key(id));
    if (!value?.bytes) return null;
    return new Blob([value.bytes], { type: value.meta?.type || 'application/octet-stream' });
  } catch {
    return null;
  }
}
export async function hasAttachment(id: string): Promise<boolean> {
  return !!(await loadAttachment(id));
}
export async function forgetAttachment(id: string): Promise<void> {
  const url = urls.get(id);
  if (url) URL.revokeObjectURL((await url) as string);
  urls.delete(id);
  try {
    await deleteDocument(key(id));
  } catch {}
}
export function attachmentUrl(id: string): Promise<string | null> {
  if (!urls.has(id))
    urls.set(
      id,
      loadAttachment(id).then((blob) => (blob ? URL.createObjectURL(blob) : null)),
    );
  return urls.get(id)!.then((url) => {
    if (!url) urls.delete(id);
    return url;
  });
}
