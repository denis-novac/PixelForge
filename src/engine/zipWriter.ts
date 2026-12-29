/**
 * Minimal, zero-dependency ZIP archive writer (STORE method, CRC-32)
 * for exporting PNG frame sequences cleanly in the browser.
 */

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeU16LE(view: DataView, offset: number, val: number): void {
  view.setUint16(offset, val & 0xffff, true);
}

function writeU32LE(view: DataView, offset: number, val: number): void {
  view.setUint32(offset, val >>> 0, true);
}

export function buildZipBlob(entries: ZipEntry[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    writeU32LE(lv, 0, 0x04034b50); // signature
    writeU16LE(lv, 4, 20);         // version needed
    writeU16LE(lv, 6, 0x0800);     // UTF-8 flag
    writeU16LE(lv, 8, 0);          // compression: STORE
    writeU16LE(lv, 10, 0);         // mod time
    writeU16LE(lv, 12, 0x5421);    // mod date
    writeU32LE(lv, 14, crc);
    writeU32LE(lv, 18, data.length);
    writeU32LE(lv, 22, data.length);
    writeU16LE(lv, 26, nameBytes.length);
    writeU16LE(lv, 28, 0);
    lh.set(nameBytes, 30);

    localParts.push(lh, data);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    writeU32LE(cv, 0, 0x02014b50); // signature
    writeU16LE(cv, 4, 20);         // version made by
    writeU16LE(cv, 6, 20);         // version needed
    writeU16LE(cv, 8, 0x0800);     // UTF-8 flag
    writeU16LE(cv, 10, 0);         // STORE
    writeU16LE(cv, 12, 0);
    writeU16LE(cv, 14, 0x5421);
    writeU32LE(cv, 16, crc);
    writeU32LE(cv, 20, data.length);
    writeU32LE(cv, 24, data.length);
    writeU16LE(cv, 28, nameBytes.length);
    writeU16LE(cv, 30, 0);
    writeU16LE(cv, 32, 0);
    writeU16LE(cv, 34, 0);
    writeU16LE(cv, 36, 0);
    writeU32LE(cv, 38, 0);
    writeU32LE(cv, 42, localOffset);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    localOffset += lh.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeU32LE(ev, 0, 0x06054b50);
  writeU16LE(ev, 4, 0);
  writeU16LE(ev, 6, 0);
  writeU16LE(ev, 8, entries.length);
  writeU16LE(ev, 10, entries.length);
  writeU32LE(ev, 12, centralSize);
  writeU32LE(ev, 16, localOffset);
  writeU16LE(ev, 20, 0);

  const blobParts: BlobPart[] = [...localParts, ...centralParts, eocd].map(
    (part) => new Uint8Array(part),
  );
  return new Blob(blobParts, { type: 'application/zip' });
}
