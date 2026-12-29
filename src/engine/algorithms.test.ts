import { describe, expect, it } from 'vitest';
import {
  bresenhamLine,
  ellipsePoints,
  expandTargetCoords,
  filterPixelPerfect,
  floodFillIndices,
  passesDither,
  rectPoints,
} from './algorithms';
import { packSpriteSheetLayout } from './exporters';
import { encodeAnimatedGif } from './gifEncoder';

describe('bresenhamLine', () => {
  it('draws a horizontal line accurately', () => {
    const pts = bresenhamLine(0, 2, 4, 2);
    expect(pts).toEqual([
      { x: 0, y: 2 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ]);
  });

  it('draws a 45-degree diagonal line without gaps', () => {
    const pts = bresenhamLine(0, 0, 3, 3);
    expect(pts).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ]);
  });

  it('handles reversed endpoints identically in count', () => {
    const a = bresenhamLine(1, 5, 7, 2);
    const b = bresenhamLine(7, 2, 1, 5);
    expect(a.length).toBe(b.length);
  });
});

describe('filterPixelPerfect', () => {
  it('removes L-shaped corner doubles during freehand strokes', () => {
    const raw = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ];
    const clean = filterPixelPerfect(raw);
    expect(clean).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
  });

  it('deduplicates consecutive identical points', () => {
    const clean = filterPixelPerfect([
      { x: 2, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 2 },
    ]);
    expect(clean).toEqual([
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ]);
  });
});

describe('floodFillIndices', () => {
  it('fills only contiguous pixels bounded by a barrier', () => {
    // 4x4 grid with a vertical wall at x=2
    const w = 4;
    const h = 4;
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const i = (y * w + 2) * 4;
      buf[i] = 255;
      buf[i + 3] = 255;
    }
    const filled = floodFillIndices(buf, w, h, 0, 0, 0, true);
    // Only columns 0 and 1 (8 pixels) should be filled
    expect(filled.length).toBe(8);
    expect(filled.every((idx) => idx % w < 2)).toBe(true);
  });

  it('replaces all matching pixels when contiguous is false', () => {
    const w = 4;
    const h = 4;
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const i = (y * w + 2) * 4;
      buf[i] = 255;
      buf[i + 3] = 255;
    }
    const filled = floodFillIndices(buf, w, h, 0, 0, 0, false);
    // Columns 0, 1, and 3 (12 pixels)
    expect(filled.length).toBe(12);
  });

  it('respects selection mask bounds', () => {
    const w = 4;
    const h = 4;
    const buf = new Uint8ClampedArray(w * h * 4);
    const mask = new Uint8Array(w * h);
    mask[0] = 1;
    mask[1] = 1;
    const filled = floodFillIndices(buf, w, h, 0, 0, 0, true, mask);
    expect(filled.sort()).toEqual([0, 1]);
  });
});

describe('shapes, symmetry, tiling, and dithering', () => {
  it('generates exact rectangle outline and filled pixel counts', () => {
    expect(rectPoints(0, 0, 2, 2, 'filled').length).toBe(9);
    expect(rectPoints(0, 0, 2, 2, 'outline').length).toBe(8);
  });

  it('generates integer midpoint ellipse points within bounding box', () => {
    const pts = ellipsePoints(0, 0, 6, 4, 'outline');
    expect(pts.length).toBeGreaterThan(8);
    for (const p of pts) {
      expect(Number.isInteger(p.x)).toBe(true);
      expect(Number.isInteger(p.y)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(6);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(4);
    }
  });

  it('expands coordinates with mirror X/Y and wraps seamlessly in tile mode', () => {
    const mirrored = expandTargetCoords(1, 2, 8, 8, true, true, 'none');
    expect(mirrored).toEqual([
      { x: 1, y: 2 },
      { x: 6, y: 2 },
      { x: 1, y: 5 },
      { x: 6, y: 5 },
    ]);

    const wrapped = expandTargetCoords(-1, 8, 8, 8, false, false, 'xy');
    expect(wrapped).toEqual([{ x: 7, y: 0 }]);
  });

  it('applies 2x2 checkerboard dithering mask', () => {
    expect(passesDither(0, 0, 'checker2x2')).toBe(true);
    expect(passesDither(1, 0, 'checker2x2')).toBe(false);
    expect(passesDither(1, 1, 'checker2x2')).toBe(true);
  });
});

describe('exporters and GIF encoder', () => {
  it('packs sprite sheet grids with padding and margin accurately', () => {
    const res = packSpriteSheetLayout(5, 16, 16, 'grid', 3, 2, 4);
    // cols=3, rows=2 -> W = 4*2 + 3*16 + 2*2 = 60, H = 4*2 + 2*16 + 1*2 = 42
    expect(res.sheetW).toBe(60);
    expect(res.sheetH).toBe(42);
    expect(res.positions[0]).toEqual({ x: 4, y: 4 });
    expect(res.positions[3]).toEqual({ x: 4, y: 22 });
  });

  it('encodes a valid GIF89a header and trailer', () => {
    const frame = new Uint8ClampedArray(2 * 2 * 4);
    frame[0] = 245;
    frame[1] = 158;
    frame[2] = 11;
    frame[3] = 255;
    const bytes = encodeAnimatedGif(2, 2, [{ rgba: frame, delayMs: 100 }], true);
    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe('GIF89a');
    expect(bytes[bytes.length - 1]).toBe(0x3b);
  });
});
