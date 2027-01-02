import {
  celKey,
  type BlendMode,
  type Layer,
  type Project,
  type Rect,
  type RGBA,
  type SelectionMask,
} from '../types/pixel';
import { blendOver } from '../utils/color';

function blendChannel(dst: number, src: number, mode: BlendMode): number {
  const d = dst / 255;
  const s = src / 255;
  switch (mode) {
    case 'multiply':
      return Math.round(d * s * 255);
    case 'screen':
      return Math.round((1 - (1 - d) * (1 - s)) * 255);
    case 'overlay':
      return Math.round((d < 0.5 ? 2 * d * s : 1 - 2 * (1 - d) * (1 - s)) * 255);
    case 'add':
      return Math.min(255, dst + src);
    case 'darken':
      return Math.min(dst, src);
    case 'lighten':
      return Math.max(dst, src);
    case 'normal':
    default:
      return src;
  }
}

/**
 * Porter-Duff source-over compositing with optional non-normal layer blend mode.
 */
export function blendPixelWithMode(
  dr: number,
  dg: number,
  db: number,
  da: number,
  sr: number,
  sg: number,
  sb: number,
  sa: number,
  mode: BlendMode = 'normal',
): RGBA {
  if (mode === 'normal' || da === 0) {
    return blendOver(dr, dg, db, da, sr, sg, sb, sa);
  }
  if (sa === 0) {
    return { r: dr, g: dg, b: db, a: da };
  }
  const br = blendChannel(dr, sr, mode);
  const bg = blendChannel(dg, sg, mode);
  const bb = blendChannel(db, sb, mode);

  const fSrc = sa / 255;
  const fDst = da / 255;
  const outA = fSrc + fDst * (1 - fSrc);
  if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };

  // Standard W3C compositing blend formula combining backdrop + blended source.
  const r = ((1 - fSrc) * fDst * dr + (1 - fDst) * fSrc * sr + fSrc * fDst * br) / outA;
  const g = ((1 - fSrc) * fDst * dg + (1 - fDst) * fSrc * sg + fSrc * fDst * bg) / outA;
  const b = ((1 - fSrc) * fDst * db + (1 - fDst) * fSrc * sb + fSrc * fDst * bb) / outA;

  return {
    r: Math.max(0, Math.min(255, Math.round(r))),
    g: Math.max(0, Math.min(255, Math.round(g))),
    b: Math.max(0, Math.min(255, Math.round(b))),
    a: Math.max(0, Math.min(255, Math.round(outA * 255))),
  };
}

/**
 * Returns an empty transparent RGBA buffer of size width * height * 4.
 */
export function createEmptyBuffer(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4);
}

/**
 * Fills an RGBA buffer with a solid color.
 */
export function fillBufferSolid(width: number, height: number, color: RGBA): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = color.r;
    buf[i + 1] = color.g;
    buf[i + 2] = color.b;
    buf[i + 3] = color.a;
  }
  return buf;
}

/**
 * Safely clones a cel buffer (or returns a blank buffer if null/undefined).
 */
export function cloneBuffer(src: Uint8ClampedArray | undefined | null, width: number, height: number): Uint8ClampedArray {
  if (!src) return createEmptyBuffer(width, height);
  return new Uint8ClampedArray(src);
}

/**
 * Composites all visible layers of a frame into a single RGBA buffer.
 * Layer order: index 0 is bottom, last index is top.
 */
export function compositeFrame(
  project: Project,
  frameId: string,
  overrideLayerId?: string,
  overrideBuffer?: Uint8ClampedArray | null,
): Uint8ClampedArray {
  const { width, height, layers, cels } = project;
  const out = createEmptyBuffer(width, height);
  const pixelCount = width * height;

  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    if (!layer.visible || layer.opacity <= 0) continue;

    const buf =
      overrideLayerId === layer.id && overrideBuffer !== undefined
        ? overrideBuffer
        : cels[celKey(layer.id, frameId)];
    if (!buf) continue;

    const mode: BlendMode = layer.blendMode ?? 'normal';
    const layerAlphaFactor = layer.opacity / 255;
    for (let p = 0; p < pixelCount; p++) {
      const o = p * 4;
      const sa = buf[o + 3];
      if (sa === 0) continue;
      const effA = Math.round(sa * layerAlphaFactor);
      if (effA === 0) continue;

      if (out[o + 3] === 0 && effA === 255) {
        out[o] = buf[o];
        out[o + 1] = buf[o + 1];
        out[o + 2] = buf[o + 2];
        out[o + 3] = 255;
      } else {
        const blended = blendPixelWithMode(
          out[o],
          out[o + 1],
          out[o + 2],
          out[o + 3],
          buf[o],
          buf[o + 1],
          buf[o + 2],
          effA,
          mode,
        );
        out[o] = blended.r;
        out[o + 1] = blended.g;
        out[o + 2] = blended.b;
        out[o + 3] = blended.a;
      }
    }
  }
  return out;
}

/**
 * Composites a tinted silhouette buffer for Onion Skinning with configurable
 * previous/next frame counts and base opacity percentage (10..80).
 */
export function buildOnionSkinBuffer(
  project: Project,
  frameIndex: number,
  prevCount = 1,
  nextCount = 1,
  opacityPct = 28,
): Uint8ClampedArray {
  const { width, height, frames } = project;
  const out = createEmptyBuffer(width, height);
  const pixelCount = width * height;
  const baseFactor = Math.max(0.05, Math.min(0.85, opacityPct / 100));

  const safePrev = Math.max(0, Math.min(5, Math.round(prevCount)));
  for (let d = safePrev; d >= 1; d--) {
    const idx = frameIndex - d;
    if (idx < 0 || idx >= frames.length) continue;
    const falloff = baseFactor / d;
    const prev = compositeFrame(project, frames[idx].id);
    for (let p = 0; p < pixelCount; p++) {
      const o = p * 4;
      const a = prev[o + 3];
      if (a === 0) continue;
      const blended = blendOver(out[o], out[o + 1], out[o + 2], out[o + 3], 239, 100, 90, Math.round(a * falloff));
      out[o] = blended.r;
      out[o + 1] = blended.g;
      out[o + 2] = blended.b;
      out[o + 3] = blended.a;
    }
  }

  const safeNext = Math.max(0, Math.min(5, Math.round(nextCount)));
  for (let d = safeNext; d >= 1; d--) {
    const idx = frameIndex + d;
    if (idx < 0 || idx >= frames.length) continue;
    const falloff = (baseFactor * 0.9) / d;
    const next = compositeFrame(project, frames[idx].id);
    for (let p = 0; p < pixelCount; p++) {
      const o = p * 4;
      const a = next[o + 3];
      if (a === 0) continue;
      const blended = blendOver(out[o], out[o + 1], out[o + 2], out[o + 3], 56, 189, 248, Math.round(a * falloff));
      out[o] = blended.r;
      out[o + 1] = blended.g;
      out[o + 2] = blended.b;
      out[o + 3] = blended.a;
    }
  }

  return out;
}

/**
 * Merges two RGBA buffers (top over bottom) with topOpacity 0..255 and optional blend mode.
 */
export function mergeBuffers(
  bottom: Uint8ClampedArray | undefined,
  top: Uint8ClampedArray | undefined,
  width: number,
  height: number,
  topOpacity = 255,
  bottomOpacity = 255,
  topBlendMode: BlendMode = 'normal',
): Uint8ClampedArray {
  const out = createEmptyBuffer(width, height);
  const pixelCount = width * height;
  const bf = bottomOpacity / 255;
  const tf = topOpacity / 255;

  for (let p = 0; p < pixelCount; p++) {
    const o = p * 4;
    const br = bottom ? bottom[o] : 0;
    const bg = bottom ? bottom[o + 1] : 0;
    const bb = bottom ? bottom[o + 2] : 0;
    const ba = bottom ? Math.round(bottom[o + 3] * bf) : 0;

    const tr = top ? top[o] : 0;
    const tg = top ? top[o + 1] : 0;
    const tb = top ? top[o + 2] : 0;
    const ta = top ? Math.round(top[o + 3] * tf) : 0;

    const blended = blendPixelWithMode(br, bg, bb, ba, tr, tg, tb, ta, topBlendMode);
    out[o] = blended.r;
    out[o + 1] = blended.g;
    out[o + 2] = blended.b;
    out[o + 3] = blended.a;
  }
  return out;
}

/**
 * Computes the tight bounding rectangle for a binary selection mask.
 */
export function computeMaskBounds(mask: Uint8Array, width: number, height: number): Rect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Flips a buffer (or the masked selection region within it) horizontally or vertically.
 */
export function flipBuffer(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  axis: 'h' | 'v',
  selection?: SelectionMask | null,
): Uint8ClampedArray {
  const out = cloneBuffer(src, width, height);

  if (!selection) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const sx = axis === 'h' ? width - 1 - x : x;
        const sy = axis === 'v' ? height - 1 - y : y;
        const di = (y * width + x) * 4;
        const si = (sy * width + sx) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
    return out;
  }

  const { x: bx, y: by, w: bw, h: bh } = selection.bounds;
  // Clear source masked pixels first.
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      if (selection.mask[y * width + x]) {
        const i = (y * width + x) * 4;
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
        out[i + 3] = 0;
      }
    }
  }
  // Write flipped masked pixels.
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      if (!selection.mask[y * width + x]) continue;
      const dx = axis === 'h' ? bx + bw - 1 - (x - bx) : x;
      const dy = axis === 'v' ? by + bh - 1 - (y - by) : y;
      if (dx < 0 || dx >= width || dy < 0 || dy >= height) continue;
      const si = (y * width + x) * 4;
      const di = (dy * width + dx) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}

/**
 * Rotates a buffer 90 degrees clockwise or counter-clockwise.
 */
export function rotateBuffer90(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  dir: 'cw' | 'ccw',
): { buffer: Uint8ClampedArray; width: number; height: number } {
  const newW = height;
  const newH = width;
  const out = createEmptyBuffer(newW, newH);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = dir === 'cw' ? height - 1 - y : y;
      const dy = dir === 'cw' ? x : width - 1 - x;
      const si = (y * width + x) * 4;
      const di = (dy * newW + dx) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return { buffer: out, width: newW, height: newH };
}

/**
 * Translates a buffer by (dx, dy) integer pixels. Optionally wraps or moves only the selection mask.
 */
export function translateBuffer(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  dx: number,
  dy: number,
  selection?: SelectionMask | null,
): Uint8ClampedArray {
  const out = createEmptyBuffer(width, height);

  if (!selection) {
    for (let y = 0; y < height; y++) {
      const ny = y + dy;
      if (ny < 0 || ny >= height) continue;
      for (let x = 0; x < width; x++) {
        const nx = x + dx;
        if (nx < 0 || nx >= width) continue;
        const si = (y * width + x) * 4;
        const di = (ny * width + nx) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
    return out;
  }

  // Copy unselected pixels in place.
  for (let p = 0; p < width * height; p++) {
    if (!selection.mask[p]) {
      const i = p * 4;
      out[i] = src[i];
      out[i + 1] = src[i + 1];
      out[i + 2] = src[i + 2];
      out[i + 3] = src[i + 3];
    }
  }
  // Draw selected pixels at offset.
  for (let y = 0; y < height; y++) {
    const ny = y + dy;
    if (ny < 0 || ny >= height) continue;
    for (let x = 0; x < width; x++) {
      if (!selection.mask[y * width + x]) continue;
      const nx = x + dx;
      if (nx < 0 || nx >= width) continue;
      const si = (y * width + x) * 4;
      const di = (ny * width + nx) * 4;
      if (src[si + 3] > 0) {
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
  }
  return out;
}

/**
 * Resizes a buffer by cropping or anchoring content (top-left or center).
 */
export function resizeBuffer(
  src: Uint8ClampedArray,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  anchor: 'center' | 'topleft' = 'center',
  scaleNearest = false,
): Uint8ClampedArray {
  const out = createEmptyBuffer(newW, newH);
  if (scaleNearest) {
    for (let y = 0; y < newH; y++) {
      const sy = Math.min(oldH - 1, Math.floor((y * oldH) / newH));
      for (let x = 0; x < newW; x++) {
        const sx = Math.min(oldW - 1, Math.floor((x * oldW) / newW));
        const si = (sy * oldW + sx) * 4;
        const di = (y * newW + x) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
    return out;
  }

  const ox = anchor === 'center' ? Math.floor((newW - oldW) / 2) : 0;
  const oy = anchor === 'center' ? Math.floor((newH - oldH) / 2) : 0;

  for (let y = 0; y < oldH; y++) {
    const dy = y + oy;
    if (dy < 0 || dy >= newH) continue;
    for (let x = 0; x < oldW; x++) {
      const dx = x + ox;
      if (dx < 0 || dx >= newW) continue;
      const si = (y * oldW + x) * 4;
      const di = (dy * newW + dx) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}

/**
 * Helper to create a clean RGBA ImageData from a buffer (for drawing on canvas).
 */
export function bufferToCanvas(buf: Uint8ClampedArray, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const data = new ImageData(new Uint8ClampedArray(buf), width, height);
    ctx.putImageData(data, 0, 0);
  }
  return canvas;
}

/**
 * Checks whether a layer has any non-transparent pixels in a frame.
 */
export function bufferHasPixels(buf: Uint8ClampedArray | undefined): boolean {
  if (!buf) return false;
  for (let i = 3; i < buf.length; i += 4) {
    if (buf[i] > 0) return true;
  }
  return false;
}

export function cloneLayers(layers: Layer[]): Layer[] {
  return layers.map((l) => ({ ...l }));
}
