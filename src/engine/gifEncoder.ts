/**
 * Minimal, zero-dependency animated GIF89a encoder with exact frame delays,
 * binary transparency, palette quantization, and infinite looping.
 */

export interface GifFrameInput {
  rgba: Uint8ClampedArray;
  delayMs: number;
}

class ByteWriter {
  private bytes: number[] = [];

  byte(v: number): void {
    this.bytes.push(v & 0xff);
  }

  shortLE(v: number): void {
    this.bytes.push(v & 0xff, (v >> 8) & 0xff);
  }

  ascii(str: string): void {
    for (let i = 0; i < str.length; i++) {
      this.bytes.push(str.charCodeAt(i) & 0x7f);
    }
  }

  raw(arr: Uint8Array | number[]): void {
    for (let i = 0; i < arr.length; i++) {
      this.bytes.push(arr[i] & 0xff);
    }
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

/**
 * Quantizes all opaque pixels across frames into up to 255 colors,
 * reserving index 0 for transparency.
 */
function buildPalette(frames: GifFrameInput[]): {
  palette: number[]; // length = 3 * 256
  colorMap: Map<number, number>;
  palettePow2: number;
} {
  const freq = new Map<number, number>();
  for (const frame of frames) {
    const buf = frame.rgba;
    for (let i = 0; i < buf.length; i += 4) {
      if (buf[i + 3] < 128) continue;
      const key = (buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2];
      freq.set(key, (freq.get(key) ?? 0) + 1);
    }
  }

  const maxColors = 255; // index 0 reserved for transparency
  const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1]);

  const palette: number[] = new Array(256 * 3).fill(0);
  const colorMap = new Map<number, number>();
  const usedColors: Array<{ r: number; g: number; b: number; idx: number }> = [];

  if (sorted.length <= maxColors) {
    for (let i = 0; i < sorted.length; i++) {
      const rgb = sorted[i][0];
      const idx = i + 1;
      const r = (rgb >> 16) & 0xff;
      const g = (rgb >> 8) & 0xff;
      const b = rgb & 0xff;
      palette[idx * 3] = r;
      palette[idx * 3 + 1] = g;
      palette[idx * 3 + 2] = b;
      colorMap.set(rgb, idx);
      usedColors.push({ r, g, b, idx });
    }
  } else {
    // Pick top 255 colors by frequency, map remaining pixels to nearest.
    for (let i = 0; i < maxColors; i++) {
      const rgb = sorted[i][0];
      const idx = i + 1;
      const r = (rgb >> 16) & 0xff;
      const g = (rgb >> 8) & 0xff;
      const b = rgb & 0xff;
      palette[idx * 3] = r;
      palette[idx * 3 + 1] = g;
      palette[idx * 3 + 2] = b;
      colorMap.set(rgb, idx);
      usedColors.push({ r, g, b, idx });
    }
    for (let i = maxColors; i < sorted.length; i++) {
      const rgb = sorted[i][0];
      const r = (rgb >> 16) & 0xff;
      const g = (rgb >> 8) & 0xff;
      const b = rgb & 0xff;
      let bestIdx = 1;
      let bestDist = Infinity;
      for (const c of usedColors) {
        const dr = r - c.r;
        const dg = g - c.g;
        const db = b - c.b;
        const d = dr * dr + dg * dg + db * db;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = c.idx;
        }
      }
      colorMap.set(rgb, bestIdx);
    }
  }

  return { palette, colorMap, palettePow2: 8 };
}

/**
 * Standard GIF LZW encoder for 8-bit indexed pixel streams.
 */
function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const maxCode = 4096;

  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let dict = new Map<number, number>();

  const out: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  const resetDict = () => {
    dict = new Map<number, number>();
    codeSize = minCodeSize + 1;
    nextCode = endCode + 1;
  };

  emitCode(clearCode);
  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
      } else {
        emitCode(prefix);
        if (nextCode < maxCode) {
          dict.set(key, nextCode++);
          if (nextCode > 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
        } else {
          emitCode(clearCode);
          resetDict();
        }
        prefix = k;
      }
    }
    emitCode(prefix);
  }
  emitCode(endCode);
  if (bitCount > 0) {
    out.push(bitBuf & 0xff);
  }

  return new Uint8Array(out);
}

/**
 * Encodes an array of RGBA frames into an animated GIF Blob.
 */
export function encodeAnimatedGif(
  width: number,
  height: number,
  frames: GifFrameInput[],
  loop = true,
): Uint8Array {
  const writer = new ByteWriter();
  const { palette, colorMap } = buildPalette(frames);

  // Header
  writer.ascii('GIF89a');
  // Logical Screen Descriptor
  writer.shortLE(width);
  writer.shortLE(height);
  // Global Color Table Flag (1) | Color Resolution (7) | Sort (0) | Size of GCT (7 -> 256 colors)
  writer.byte(0xf7);
  writer.byte(0); // Background color index (transparent)
  writer.byte(0); // Pixel aspect ratio

  // Global Color Table (256 * 3 bytes)
  writer.raw(palette);

  // NETSCAPE2.0 looping extension
  if (loop && frames.length > 1) {
    writer.byte(0x21); // Extension Introducer
    writer.byte(0xff); // Application Extension Label
    writer.byte(11);   // Block Size
    writer.ascii('NETSCAPE2.0');
    writer.byte(3);    // Sub-block size
    writer.byte(1);    // Loop sub-block ID
    writer.shortLE(0); // Infinite loop
    writer.byte(0);    // Terminator
  }

  const pixelCount = width * height;
  const indexed = new Uint8Array(pixelCount);

  for (const frame of frames) {
    const delayCs = Math.max(2, Math.round(frame.delayMs / 10)); // hundredths of a second

    // Graphic Control Extension (Disposal 2 = restore to background, transparency enabled at index 0)
    writer.byte(0x21);
    writer.byte(0xf9);
    writer.byte(4);
    writer.byte(0x09); // disposal=2 (bits 4-2 = 010) | transparent flag (bit 0 = 1)
    writer.shortLE(delayCs);
    writer.byte(0);    // transparent color index
    writer.byte(0);    // block terminator

    // Image Descriptor
    writer.byte(0x2c);
    writer.shortLE(0);
    writer.shortLE(0);
    writer.shortLE(width);
    writer.shortLE(height);
    writer.byte(0); // no local color table, not interlaced

    // Map RGBA to palette indices
    const buf = frame.rgba;
    for (let p = 0; p < pixelCount; p++) {
      const o = p * 4;
      if (buf[o + 3] < 128) {
        indexed[p] = 0;
      } else {
        const key = (buf[o] << 16) | (buf[o + 1] << 8) | buf[o + 2];
        indexed[p] = colorMap.get(key) ?? 1;
      }
    }

    const minCodeSize = 8;
    const compressed = lzwEncode(indexed, minCodeSize);
    writer.byte(minCodeSize);

    // Emit in sub-blocks of up to 255 bytes
    for (let pos = 0; pos < compressed.length; pos += 255) {
      const end = Math.min(compressed.length, pos + 255);
      const len = end - pos;
      writer.byte(len);
      writer.raw(compressed.subarray(pos, end));
    }
    writer.byte(0); // end of image data
  }

  // Trailer
  writer.byte(0x3b);
  return writer.toUint8Array();
}
