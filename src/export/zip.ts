const table = (() => {
  const values = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    values[n] = c >>> 0;
  }
  return values;
})();
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}
const encoder = new TextEncoder();
export type ZipFile = { name: string; content: string | Uint8Array };
export function createZip(files: ZipFile[], now: Date = new Date()): Uint8Array {
  if (files.length > 0xffff) throw new Error('The package has too many files.');
  const { time, date } = dosDateTime(now);
  const entries = files.map(({ name, content }) => {
    const nameBytes = encoder.encode(name),
      data = typeof content === 'string' ? encoder.encode(content) : content;
    if (nameBytes.length > 0xffff || data.length > 0xffffffff)
      throw new Error('A file is too large for the package.');
    return { nameBytes, data, crc: crc32(data) };
  });
  const size =
    entries.reduce((sum, entry) => sum + 30 + entry.nameBytes.length + entry.data.length, 0) +
    entries.reduce((sum, entry) => sum + 46 + entry.nameBytes.length, 0) +
    22;
  const bytes = new Uint8Array(size),
    view = new DataView(bytes.buffer);
  let offset = 0;
  const u16 = (value: number) => {
    view.setUint16(offset, value, true);
    offset += 2;
  };
  const u32 = (value: number) => {
    view.setUint32(offset, value, true);
    offset += 4;
  };
  const put = (value: Uint8Array) => {
    bytes.set(value, offset);
    offset += value.length;
  };
  const offsets: number[] = [];
  for (const entry of entries) {
    offsets.push(offset);
    u32(0x04034b50);
    u16(20);
    u16(0x0800);
    u16(0);
    u16(time);
    u16(date);
    u32(entry.crc);
    u32(entry.data.length);
    u32(entry.data.length);
    u16(entry.nameBytes.length);
    u16(0);
    put(entry.nameBytes);
    put(entry.data);
  }
  const directory = offset;
  entries.forEach((entry, index) => {
    u32(0x02014b50);
    u16(20);
    u16(20);
    u16(0x0800);
    u16(0);
    u16(time);
    u16(date);
    u32(entry.crc);
    u32(entry.data.length);
    u32(entry.data.length);
    u16(entry.nameBytes.length);
    u16(0);
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(offsets[index]);
    put(entry.nameBytes);
  });
  const directorySize = offset - directory;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(entries.length);
  u16(entries.length);
  u32(directorySize);
  u32(directory);
  u16(0);
  return bytes;
}
const decoder = new TextDecoder();
async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const reader = new Blob([data as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error('A file in the archive is too large.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
export type ZipEntry = { name: string; size: number; read: () => Promise<Uint8Array> };
export type ZipLimits = { maxEntries?: number; maxEntryBytes?: number };
export function readZip(
  input: ArrayBuffer | Uint8Array,
  { maxEntries = 10000, maxEntryBytes = 64 * 1024 * 1024 }: ZipLimits = {},
): ZipEntry[] {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = (message: string = 'This is not a valid zip archive.'): never => {
    throw new Error(message);
  };
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) fail();
  const count = view.getUint16(end + 10, true),
    directory = view.getUint32(end + 16, true);
  if (count === 0xffff || directory === 0xffffffff) fail('ZIP64 archives are not supported.');
  if (count > maxEntries) fail('The archive has too many files.');
  const entries: ZipEntry[] = [];
  let p = directory;
  for (let index = 0; index < count; index++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) fail();
    const flags = view.getUint16(p + 8, true),
      method = view.getUint16(p + 10, true),
      crc = view.getUint32(p + 16, true),
      compressed = view.getUint32(p + 20, true),
      size = view.getUint32(p + 24, true),
      nameLength = view.getUint16(p + 28, true),
      extraLength = view.getUint16(p + 30, true),
      commentLength = view.getUint16(p + 32, true),
      local = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith('/')) continue;
    if (flags & 1) fail('Encrypted archives are not supported.');
    if (![0, 8].includes(method)) fail('The archive uses an unsupported compression method.');
    if (size > maxEntryBytes) fail('A file in the archive is too large.');
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) fail();
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + compressed > bytes.length) fail();
    const data = bytes.subarray(start, start + compressed);
    entries.push({
      name,
      size,
      async read() {
        const content = method === 0 ? data : await inflate(data, maxEntryBytes);
        if (content.length !== size || crc32(content) !== crc)
          fail(`The archive entry ${name} is damaged.`);
        return content;
      },
    });
  }
  return entries;
}
