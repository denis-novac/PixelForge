import { describe, expect, it } from 'vitest';
import { createEmptyBuffer } from './compositor';
import { applyDropShadow, applyOutline, extractUsedColors, replaceColorGlobal } from './effects';
import { STARTER_TEMPLATES } from './templates';
import { celKey } from '../types/pixel';

function getAlpha(buf: Uint8ClampedArray, w: number, x: number, y: number): number {
  return buf[(y * w + x) * 4 + 3];
}

function setPixel(
  buf: Uint8ClampedArray,
  w: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255,
) {
  const i = (y * w + x) * 4;
  buf[i] = r;
  buf[i + 1] = g;
  buf[i + 2] = b;
  buf[i + 3] = a;
}

describe('pixel effects', () => {
  it('applyOutline paints 4-way neighbors only when connectivity is 4', () => {
    const src = createEmptyBuffer(5, 5);
    setPixel(src, 5, 2, 2, 255, 0, 0, 255);
    const out = applyOutline(src, 5, 5, { r: 10, g: 20, b: 30, a: 255 }, 4);

    expect(getAlpha(out, 5, 2, 2)).toBe(255);
    expect(out[(2 * 5 + 2) * 4]).toBe(255); // original pixel untouched

    // Cardinal neighbors painted
    expect(getAlpha(out, 5, 1, 2)).toBe(255);
    expect(getAlpha(out, 5, 3, 2)).toBe(255);
    expect(getAlpha(out, 5, 2, 1)).toBe(255);
    expect(getAlpha(out, 5, 2, 3)).toBe(255);

    // Diagonals remain transparent
    expect(getAlpha(out, 5, 1, 1)).toBe(0);
    expect(getAlpha(out, 5, 3, 3)).toBe(0);
  });

  it('applyOutline paints 8-way neighbors including diagonals', () => {
    const src = createEmptyBuffer(5, 5);
    setPixel(src, 5, 2, 2, 255, 255, 255, 255);
    const out = applyOutline(src, 5, 5, { r: 0, g: 0, b: 0, a: 255 }, 8);

    expect(getAlpha(out, 5, 1, 1)).toBe(255);
    expect(getAlpha(out, 5, 3, 1)).toBe(255);
    expect(getAlpha(out, 5, 1, 3)).toBe(255);
    expect(getAlpha(out, 5, 3, 3)).toBe(255);
  });

  it('applyDropShadow places translucent offset shadow behind source pixel', () => {
    const src = createEmptyBuffer(6, 6);
    setPixel(src, 6, 2, 2, 250, 200, 50, 255);
    const out = applyDropShadow(src, 6, 6, { r: 0, g: 0, b: 0, a: 120 }, 1, 2);

    // Original stays opaque on top
    expect(out[(2 * 6 + 2) * 4]).toBe(250);
    expect(getAlpha(out, 6, 2, 2)).toBe(255);

    // Shadow lands at (3, 4) with alpha 120
    expect(getAlpha(out, 6, 3, 4)).toBe(120);
    expect(out[(4 * 6 + 3) * 4]).toBe(0);
  });

  it('replaceColorGlobal handles exact and tolerant matching', () => {
    const src = createEmptyBuffer(4, 1);
    setPixel(src, 4, 0, 0, 255, 0, 0, 255);
    setPixel(src, 4, 1, 0, 248, 4, 4, 255); // close shade
    setPixel(src, 4, 2, 0, 0, 255, 0, 255); // unrelated green

    const exact = replaceColorGlobal(src, { r: 255, g: 0, b: 0, a: 255 }, { r: 0, g: 0, b: 255, a: 255 }, 0);
    expect(exact.replacedCount).toBe(1);
    expect(exact.buffer[2]).toBe(255);
    expect(exact.buffer[4]).toBe(248);

    const tolerant = replaceColorGlobal(src, { r: 255, g: 0, b: 0, a: 255 }, { r: 0, g: 0, b: 255, a: 255 }, 20);
    expect(tolerant.replacedCount).toBe(2);
    expect(tolerant.buffer[6]).toBe(255);
    expect(tolerant.buffer[9]).toBe(255); // green untouched
  });

  it('extractUsedColors deduplicates and sorts by frequency', () => {
    const tpl = STARTER_TEMPLATES[1].build(); // Ruby Potion
    const colors = extractUsedColors(tpl, 32);
    expect(colors.length).toBeGreaterThan(2);
    expect(new Set(colors).size).toBe(colors.length);
  });
});

describe('starter templates', () => {
  it('all templates build valid projects with non-empty cel buffers', () => {
    expect(STARTER_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    for (const tpl of STARTER_TEMPLATES) {
      const p = tpl.build();
      expect(p.width).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThan(0);
      expect(p.layers.length).toBeGreaterThan(0);
      expect(p.frames.length).toBeGreaterThan(0);
      const expectedLen = p.width * p.height * 4;
      let hasOpaque = false;
      for (const l of p.layers) {
        for (const f of p.frames) {
          const buf = p.cels[celKey(l.id, f.id)];
          if (!buf) continue;
          expect(buf.length).toBe(expectedLen);
          for (let i = 3; i < buf.length; i += 4) {
            if (buf[i] > 0) {
              hasOpaque = true;
              break;
            }
          }
        }
      }
      expect(hasOpaque).toBe(true);
      for (const t of p.tags) {
        expect(t.from).toBeGreaterThanOrEqual(0);
        expect(t.to).toBeLessThan(p.frames.length);
        expect(t.from).toBeLessThanOrEqual(t.to);
      }
    }
  });
});
