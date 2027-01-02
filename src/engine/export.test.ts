import { describe, expect, it } from 'vitest';
import { packSpriteSheetLayout } from './exporters';
import { encodeAnimatedGif } from './gifEncoder';
import { buildZipBlob } from './zipWriter';

describe('export pipeline helpers', () => {
  it('packSpriteSheetLayout computes exact dimensions without scaling padding or margin', () => {
    const horiz = packSpriteSheetLayout(4, 128, 128, 'horizontal', 4, 2, 4);
    expect(horiz.sheetW).toBe(4 * 2 + 4 * 128 + 3 * 2); // 526
    expect(horiz.sheetH).toBe(4 * 2 + 128); // 136
    expect(horiz.positions).toEqual([
      { x: 4, y: 4 },
      { x: 134, y: 4 },
      { x: 264, y: 4 },
      { x: 394, y: 4 },
    ]);

    const vert = packSpriteSheetLayout(3, 32, 16, 'vertical', 2, 1, 2);
    expect(vert.sheetW).toBe(36);
    expect(vert.sheetH).toBe(54);
    expect(vert.positions).toEqual([
      { x: 2, y: 2 },
      { x: 2, y: 19 },
      { x: 2, y: 36 },
    ]);

    const grid = packSpriteSheetLayout(5, 16, 16, 'grid', 2, 4, 2);
    expect(grid.sheetW).toBe(2 * 2 + 2 * 16 + 4); // 40
    expect(grid.sheetH).toBe(2 * 2 + 3 * 16 + 8); // 60
    expect(grid.positions).toHaveLength(5);
    expect(grid.positions[4]).toEqual({ x: 2, y: 42 });
  });

  it('encodeAnimatedGif emits valid GIF89a header, loop block, and trailer', () => {
    const f1 = new Uint8ClampedArray(2 * 2 * 4);
    f1[0] = 255; f1[1] = 0; f1[2] = 0; f1[3] = 255;
    const f2 = new Uint8ClampedArray(2 * 2 * 4);
    f2[12] = 0; f2[13] = 255; f2[14] = 0; f2[15] = 255;

    const bytes = encodeAnimatedGif(2, 2, [
      { rgba: f1, delayMs: 120 },
      { rgba: f2, delayMs: 120 },
    ]);

    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe('GIF89a');
    expect(bytes[6] | (bytes[7] << 8)).toBe(2); // width
    expect(bytes[8] | (bytes[9] << 8)).toBe(2); // height
    expect(bytes[bytes.length - 1]).toBe(0x3b); // trailer

    const ascii = String.fromCharCode(...bytes.slice(0, Math.min(bytes.length, 820)));
    expect(ascii).toContain('NETSCAPE2.0');
  });

  it('buildZipBlob produces valid local header, central directory, and EOCD signatures', async () => {
    const blob = buildZipBlob([
      { name: 'sprite_001.bin', data: new Uint8Array([1, 2, 3, 4]) },
      { name: 'sprite_002.bin', data: new Uint8Array([5, 6, 7]) },
    ]);
    const buf = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(buf.buffer);

    expect(view.getUint32(0, true)).toBe(0x04034b50); // Local file header signature
    const eocdOffset = buf.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50); // EOCD signature
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2); // entries on disk
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2); // total entries
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    expect(view.getUint32(cdOffset, true)).toBe(0x02014b50); // Central directory signature
  });
});
