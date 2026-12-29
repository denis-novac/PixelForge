import type { Project, RGBA, SelectionMask } from '../types/pixel';
import { blendOver, colorDistance, rgbaToHex } from '../utils/color';
import { MAX_PALETTE_COLORS } from '../utils/constants';
import { cloneBuffer, createEmptyBuffer } from './compositor';

const OFFSETS_4 = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

const OFFSETS_8 = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

/**
 * Generates a crisp 4-way or 8-way pixel outline around non-transparent pixels.
 */
export function applyOutline(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  color: RGBA,
  connectivity: 4 | 8 = 4,
  selection?: SelectionMask | null,
): Uint8ClampedArray {
  const out = cloneBuffer(src, width, height);
  const offsets = connectivity === 8 ? OFFSETS_8 : OFFSETS_4;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (selection && !selection.mask[idx]) continue;
      const o = idx * 4;
      if (src[o + 3] > 0) continue; // Only paint empty pixels bordering opaque pixels.

      let touchesOpaque = false;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        if (src[(ny * width + nx) * 4 + 3] > 0) {
          touchesOpaque = true;
          break;
        }
      }

      if (touchesOpaque) {
        out[o] = color.r;
        out[o + 1] = color.g;
        out[o + 2] = color.b;
        out[o + 3] = color.a;
      }
    }
  }
  return out;
}

/**
 * Places a crisp integer-offset drop shadow behind non-transparent pixels.
 */
export function applyDropShadow(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  color: RGBA,
  offsetX = 1,
  offsetY = 1,
): Uint8ClampedArray {
  const out = createEmptyBuffer(width, height);
  const ox = Math.round(offsetX);
  const oy = Math.round(offsetY);

  // Paint shadow pass first
  for (let y = 0; y < height; y++) {
    const sy = y + oy;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < width; x++) {
      const sx = x + ox;
      if (sx < 0 || sx >= width) continue;
      if (src[(y * width + x) * 4 + 3] === 0) continue;
      const di = (sy * width + sx) * 4;
      out[di] = color.r;
      out[di + 1] = color.g;
      out[di + 2] = color.b;
      out[di + 3] = color.a;
    }
  }

  // Composite original pixels cleanly over the shadow
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (src[o + 3] === 0) continue;
    const blended = blendOver(out[o], out[o + 1], out[o + 2], out[o + 3], src[o], src[o + 1], src[o + 2], src[o + 3]);
    out[o] = blended.r;
    out[o + 1] = blended.g;
    out[o + 2] = blended.b;
    out[o + 3] = blended.a;
  }

  return out;
}

/**
 * Replaces all pixels matching `target` within `tolerance` with `replacement`.
 */
export function replaceColorGlobal(
  src: Uint8ClampedArray,
  target: RGBA,
  replacement: RGBA,
  tolerance = 0,
): { buffer: Uint8ClampedArray; replacedCount: number } {
  const out = new Uint8ClampedArray(src);
  let replacedCount = 0;
  const tol = Math.max(0, Math.min(255, Math.round(tolerance)));

  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    if (target.a === 0 && a === 0) continue;
    const matches =
      tol === 0
        ? out[i] === target.r && out[i + 1] === target.g && out[i + 2] === target.b && a === target.a
        : colorDistance({ r: out[i], g: out[i + 1], b: out[i + 2], a }, target) <= tol;
    if (matches) {
      out[i] = replacement.r;
      out[i + 1] = replacement.g;
      out[i + 2] = replacement.b;
      out[i + 3] = replacement.a;
      replacedCount++;
    }
  }

  return { buffer: out, replacedCount };
}

/**
 * Extracts unique opaque hex colors used across all layers and frames, sorted by frequency.
 */
export function extractUsedColors(project: Project, maxColors = MAX_PALETTE_COLORS): string[] {
  const counts = new Map<string, number>();
  for (const buf of Object.values(project.cels)) {
    for (let i = 0; i < buf.length; i += 4) {
      if (buf[i + 3] < 128) continue;
      const hex = rgbaToHex(buf[i], buf[i + 1], buf[i + 2]);
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxColors)
    .map(([hex]) => hex);
}
