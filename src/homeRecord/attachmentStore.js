import { deleteDocument, readDocument, writeDocument } from '../services/projectStorage.js';
import { noteLimits } from './notes.js';

const key = (id) => `attachment:${id}`;
const maxSide = 2400;
const inputLimit = 60 * 1024 * 1024;
const extensions = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
};
export class AttachmentError extends Error {
  constructor(key, params) {
    super(key);
    this.key = key;
    this.params = params;
  }
}
export function attachmentType(file) {
  const type = String(file.type || '').toLowerCase();
  if (Object.values(extensions).includes(type)) return type;
  const extension = String(file.name || '')
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/)?.[1];
  return extensions[extension] || null;
}
async function sha256(buffer) {
  if (!globalThis.crypto?.subtle) return undefined;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}
function encode(bitmap, width, height) {
  const canvas =
    typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  if (canvas.convertToBlob) return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
}
const renamed = (name, extension) =>
  `${String(name || 'photo').replace(/\.[a-z0-9]+$/i, '') || 'photo'}.${extension}`;
export async function prepareAttachment(file, { now = new Date().toISOString() } = {}) {
  const type = attachmentType(file);
  if (!type) throw new AttachmentError('ui.notes.error.type');
  const limit = noteLimits.fileBytes;
  if (type === 'application/pdf' ? file.size > limit : file.size > inputLimit)
    throw new AttachmentError('ui.notes.error.size', { size: Math.round(limit / 1048576) });
  let blob = file,
    name = String(file.name || 'file').slice(-noteLimits.name),
    width,
    height;
  if (type === 'application/pdf') {
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...head) !== '%PDF-') throw new AttachmentError('ui.notes.error.read');
  } else {
    let bitmap;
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
  const meta = {
    id: `att-${crypto.randomUUID()}`,
    name,
    type: blob === file ? type : 'image/jpeg',
    size: buffer.byteLength,
    createdAt: now,
    ...(width ? { width, height } : {}),
  };
  const digest = await sha256(buffer);
  if (digest) meta.sha256 = digest;
  return { meta, buffer };
}
const urls = new Map();
export async function storeAttachment(meta, buffer) {
  try {
    await writeDocument(key(meta.id), { version: 1, meta, bytes: buffer });
  } catch {
    throw new AttachmentError('ui.notes.error.storage');
  }
}
export async function loadAttachment(id) {
  try {
    const value = await readDocument(key(id));
    if (!value?.bytes) return null;
    return new Blob([value.bytes], { type: value.meta?.type || 'application/octet-stream' });
  } catch {
    return null;
  }
}
export async function hasAttachment(id) {
  return !!(await loadAttachment(id));
}
export async function forgetAttachment(id) {
  const url = urls.get(id);
  if (url) URL.revokeObjectURL(await url);
  urls.delete(id);
  try {
    await deleteDocument(key(id));
  } catch {}
}
export function attachmentUrl(id) {
  if (!urls.has(id))
    urls.set(
      id,
      loadAttachment(id).then((blob) => (blob ? URL.createObjectURL(blob) : null)),
    );
  return urls.get(id).then((url) => {
    if (!url) urls.delete(id);
    return url;
  });
}
