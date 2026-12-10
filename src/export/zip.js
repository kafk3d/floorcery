const table = (() => {
  const values = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    values[n] = c >>> 0;
  }
  return values;
})();
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function dosDateTime(date) {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}
const encoder = new TextEncoder();
export function createZip(files, now = new Date()) {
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
  const u16 = (value) => {
    view.setUint16(offset, value, true);
    offset += 2;
  };
  const u32 = (value) => {
    view.setUint32(offset, value, true);
    offset += 4;
  };
  const put = (value) => {
    bytes.set(value, offset);
    offset += value.length;
  };
  const offsets = [];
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
