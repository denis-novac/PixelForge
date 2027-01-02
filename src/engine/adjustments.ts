import { celKey, type Project, type Rect } from '../types/pixel';
import { hexToRgba, hsvToRgb, rgbToHsv } from '../utils/color';
import { createEmptyBuffer } from './compositor';

export type AdjustmentOperation =
  | { kind: 'hsl'; hueShift: number; saturationShift: number; valueShift: number }
  | { kind: 'tone'; brightness: number; contrast: number }
  | { kind: 'invert' }
  | { kind: 'grayscale' }
  | { kind: 'remap'; palette: string[] }
  | { kind: 'rotate'; angleDeg: number };

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/**
 * Adjusts Hue (-180..180), Saturation (-100..100), and Value/Brightness (-100..100)
 * on opaque/translucent pixels without affecting transparency.
 */
export function adjustHsl(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  hueShift: number,
  saturationShift: number,
  valueShift: number,
  mask?: Uint8Array | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const pixelCount = width * height;
  for (let p = 0; p < pixelCount; p++) {
    if (mask && mask[p] === 0) continue;
    const o = p * 4;
    if (out[o + 3] === 0) continue;
    const hsv = rgbToHsv(out[o], out[o + 1], out[o + 2]);
    const h = ((hsv.h + hueShift) % 360 + 360) % 360;
    const s = Math.max(0, Math.min(100, hsv.s + saturationShift));
    const v = Math.max(0, Math.min(100, hsv.v + valueShift));
    const rgb = hsvToRgb(h, s, v);
    out[o] = rgb.r;
    out[o + 1] = rgb.g;
    out[o + 2] = rgb.b;
  }
  return out;
}

/**
 * Adjusts Brightness (-100..100) and Contrast (-100..100) while preserving alpha.
 */
export function adjustBrightnessContrast(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  brightness: number,
  contrast: number,
  mask?: Uint8Array | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const bOffset = (brightness / 100) * 255;
  const cVal = Math.max(-100, Math.min(100, contrast)) * 2.55;
  const factor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const pixelCount = width * height;

  for (let p = 0; p < pixelCount; p++) {
    if (mask && mask[p] === 0) continue;
    const o = p * 4;
    if (out[o + 3] === 0) continue;
    out[o] = clampByte(factor * (out[o] + bOffset - 128) + 128);
    out[o + 1] = clampByte(factor * (out[o + 1] + bOffset - 128) + 128);
    out[o + 2] = clampByte(factor * (out[o + 2] + bOffset - 128) + 128);
  }
  return out;
}

/**
 * Inverts RGB channels of all visible pixels while preserving alpha.
 */
export function invertBuffer(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  mask?: Uint8Array | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const pixelCount = width * height;
  for (let p = 0; p < pixelCount; p++) {
    if (mask && mask[p] === 0) continue;
    const o = p * 4;
    if (out[o + 3] === 0) continue;
    out[o] = 255 - out[o];
    out[o + 1] = 255 - out[o + 1];
    out[o + 2] = 255 - out[o + 2];
  }
  return out;
}

/**
 * Converts visible pixels to perceptual grayscale (Rec. 709 luma) while preserving alpha.
 */
export function grayscaleBuffer(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  mask?: Uint8Array | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const pixelCount = width * height;
  for (let p = 0; p < pixelCount; p++) {
    if (mask && mask[p] === 0) continue;
    const o = p * 4;
    if (out[o + 3] === 0) continue;
    const y = clampByte(0.2126 * out[o] + 0.7152 * out[o + 1] + 0.0722 * out[o + 2]);
    out[o] = y;
    out[o + 1] = y;
    out[o + 2] = y;
  }
  return out;
}

/**
 * Remaps every visible pixel to the nearest color in the given hex palette using weighted RGB distance.
 */
export function remapBufferToPalette(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  palette: string[],
  mask?: Uint8Array | null,
): Uint8ClampedArray {
  if (palette.length === 0) return new Uint8ClampedArray(src);
  const swatches = palette.map((hex) => hexToRgba(hex, 255));
  const out = new Uint8ClampedArray(src);
  const pixelCount = width * height;

  for (let p = 0; p < pixelCount; p++) {
    if (mask && mask[p] === 0) continue;
    const o = p * 4;
    if (out[o + 3] === 0) continue;
    const r = out[o];
    const g = out[o + 1];
    const b = out[o + 2];

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < swatches.length; i++) {
      const s = swatches[i];
      const dr = r - s.r;
      const dg = g - s.g;
      const db = b - s.b;
      // Redmean perceptual weighting gives cleaner indie palette quantization.
      const dist = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const chosen = swatches[bestIdx];
    out[o] = chosen.r;
    out[o + 1] = chosen.g;
    out[o + 2] = chosen.b;
  }
  return out;
}

/**
 * Rotates pixel data by an arbitrary angle (degrees) using crisp nearest-neighbor inverse mapping.
 * Zero anti-aliasing or blur.
 */
export function rotateBufferArbitrary(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  angleDeg: number,
  mask?: Uint8Array | null,
): Uint8ClampedArray {
  const normAngle = ((angleDeg % 360) + 360) % 360;
  if (normAngle === 0) return new Uint8ClampedArray(src);

  const out = createEmptyBuffer(width, height);
  const rad = (-normAngle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;

  // Keep unmasked pixels untouched when a selection is active.
  if (mask) {
    for (let p = 0; p < width * height; p++) {
      if (!mask[p]) {
        const o = p * 4;
        out[o] = src[o];
        out[o + 1] = src[o + 1];
        out[o + 2] = src[o + 2];
        out[o + 3] = src[o + 3];
      }
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const sx = Math.round(dx * cos - dy * sin + cx);
      const sy = Math.round(dx * sin + dy * cos + cy);
      if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;
      const si = sy * width + sx;
      if (mask && !mask[si]) continue;
      const so = si * 4;
      if (src[so + 3] === 0) continue;
      const doff = (y * width + x) * 4;
      out[doff] = src[so];
      out[doff + 1] = src[so + 1];
      out[doff + 2] = src[so + 2];
      out[doff + 3] = src[so + 3];
    }
  }
  return out;
}

/**
 * Applies any AdjustmentOperation to a single RGBA cel buffer.
 */
export function applyAdjustmentOperation(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  op: AdjustmentOperation,
  mask?: Uint8Array | null,
): Uint8ClampedArray {
  switch (op.kind) {
    case 'hsl':
      return adjustHsl(src, width, height, op.hueShift, op.saturationShift, op.valueShift, mask);
    case 'tone':
      return adjustBrightnessContrast(src, width, height, op.brightness, op.contrast, mask);
    case 'invert':
      return invertBuffer(src, width, height, mask);
    case 'grayscale':
      return grayscaleBuffer(src, width, height, mask);
    case 'remap':
      return remapBufferToPalette(src, width, height, op.palette, mask);
    case 'rotate':
      return rotateBufferArbitrary(src, width, height, op.angleDeg, mask);
  }
}

/**
 * Computes the tightest bounding rectangle containing any non-transparent pixel
 * across all layers and frames of the project. Returns null if the project is completely blank.
 */
export function computeProjectContentBounds(project: Project): Rect | null {
  const { width, height, layers, frames, cels } = project;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (const layer of layers) {
    for (const frame of frames) {
      const buf = cels[celKey(layer.id, frame.id)];
      if (!buf) continue;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (buf[(y * width + x) * 4 + 3] > 0) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Crops every cel in a project to the tightest non-transparent bounding box.
 * Returns null if the sprite is completely empty or already tightly cropped.
 */
export function autoCropProject(project: Project): Project | null {
  const bounds = computeProjectContentBounds(project);
  if (!bounds) return null;
  if (bounds.x === 0 && bounds.y === 0 && bounds.w === project.width && bounds.h === project.height) {
    return null;
  }

  const { width: oldW, cels } = project;
  const newW = bounds.w;
  const newH = bounds.h;
  const newCels: Record<string, Uint8ClampedArray> = Object.create(null) as Record<string, Uint8ClampedArray>;

  for (const [key, src] of Object.entries(cels)) {
    const out = createEmptyBuffer(newW, newH);
    let hasPixel = false;
    for (let y = 0; y < newH; y++) {
      const sy = y + bounds.y;
      for (let x = 0; x < newW; x++) {
        const sx = x + bounds.x;
        const si = (sy * oldW + sx) * 4;
        const a = src[si + 3];
        if (a === 0) continue;
        hasPixel = true;
        const di = (y * newW + x) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = a;
      }
    }
    if (hasPixel) {
      newCels[key] = out;
    }
  }

  return {
    ...project,
    width: newW,
    height: newH,
    cels: newCels,
    updatedAt: Date.now(),
  };
}

export interface SliceSheetConfig {
  cellWidth: number;
  cellHeight: number;
  marginX: number;
  marginY: number;
  spacingX: number;
  spacingY: number;
  skipEmpty?: boolean;
}

/**
 * Slices a packed sprite sheet RGBA buffer into an array of crisp frame buffers.
 */
export function sliceSpriteSheetFrames(
  sheetRgba: Uint8ClampedArray,
  sheetW: number,
  sheetH: number,
  config: SliceSheetConfig,
): Uint8ClampedArray[] {
  const cw = Math.max(1, Math.min(512, Math.round(config.cellWidth)));
  const ch = Math.max(1, Math.min(512, Math.round(config.cellHeight)));
  const mx = Math.max(0, Math.round(config.marginX));
  const my = Math.max(0, Math.round(config.marginY));
  const sx = Math.max(0, Math.round(config.spacingX));
  const sy = Math.max(0, Math.round(config.spacingY));
  const skipEmpty = config.skipEmpty ?? false;

  const frames: Uint8ClampedArray[] = [];
  for (let top = my; top + ch <= sheetH; top += ch + sy) {
    for (let left = mx; left + cw <= sheetW; left += cw + sx) {
      const frame = createEmptyBuffer(cw, ch);
      let hasPixel = false;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const si = ((top + y) * sheetW + (left + x)) * 4;
          const di = (y * cw + x) * 4;
          const a = sheetRgba[si + 3];
          if (a > 0) hasPixel = true;
          frame[di] = sheetRgba[si];
          frame[di + 1] = sheetRgba[si + 1];
          frame[di + 2] = sheetRgba[si + 2];
          frame[di + 3] = a;
        }
      }
      if (!skipEmpty || hasPixel) {
        frames.push(frame);
      }
      if (frames.length >= 128) return frames;
    }
  }
  return frames;
}
