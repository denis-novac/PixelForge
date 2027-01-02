import type { BrushShape, DitherPattern, Point, RGBA, ShapeMode, TileMode } from '../types/pixel';
import { colorDistance } from '../utils/color';

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * Computes integer pixel coordinates along a line using Bresenham's algorithm.
 */
export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): Point[] {
  let cx = Math.round(x0);
  let cy = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);

  const points: Point[] = [];
  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;

  for (;;) {
    points.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return points;
}

/**
 * Snaps a line endpoint to the nearest 0°, 45°, or 90° increment from the start point.
 */
export function snapLineEndpoint(start: Point, end: Point): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (adx === 0 && ady === 0) return end;

  if (adx >= ady * 2) {
    return { x: end.x, y: start.y };
  }
  if (ady >= adx * 2) {
    return { x: start.x, y: end.y };
  }
  const dist = Math.max(adx, ady);
  return {
    x: start.x + (dx >= 0 ? dist : -dist),
    y: start.y + (dy >= 0 ? dist : -dist),
  };
}

/**
 * Constrains a rectangle/ellipse bounding box to a square/circle.
 */
export function constrainShapeEndpoint(start: Point, end: Point): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const size = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: start.x + (dx >= 0 ? size : -size),
    y: start.y + (dy >= 0 ? size : -size),
  };
}

/**
 * Returns integer pixel coordinates for a rectangle (outline or filled).
 */
export function rectPoints(x0: number, y0: number, x1: number, y1: number, mode: ShapeMode): Point[] {
  const minX = Math.min(Math.round(x0), Math.round(x1));
  const maxX = Math.max(Math.round(x0), Math.round(x1));
  const minY = Math.min(Math.round(y0), Math.round(y1));
  const maxY = Math.max(Math.round(y0), Math.round(y1));

  const points: Point[] = [];
  if (mode === 'filled') {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        points.push({ x, y });
      }
    }
    return points;
  }

  for (let x = minX; x <= maxX; x++) {
    points.push({ x, y: minY });
    if (maxY !== minY) {
      points.push({ x, y: maxY });
    }
  }
  for (let y = minY + 1; y < maxY; y++) {
    points.push({ x: minX, y });
    if (maxX !== minX) {
      points.push({ x: maxX, y });
    }
  }
  return points;
}

/**
 * Computes integer pixel coordinates for an axis-aligned ellipse inside [x0,y0]..[x1,y1]
 * using the midpoint/Zingl integer ellipse algorithm (zero anti-aliasing).
 */
export function ellipsePoints(x0: number, y0: number, x1: number, y1: number, mode: ShapeMode): Point[] {
  let xa = Math.round(x0);
  let ya = Math.round(y0);
  let xb = Math.round(x1);
  let yb = Math.round(y1);

  if (xa === xb || ya === yb) {
    return bresenhamLine(xa, ya, xb, yb);
  }

  const seen = new Set<number>();
  const points: Point[] = [];
  const push = (x: number, y: number) => {
    const key = ((y + 2048) << 13) | (x + 2048);
    if (!seen.has(key)) {
      seen.add(key);
      points.push({ x, y });
    }
  };
  const hspan = (left: number, right: number, y: number) => {
    const lo = Math.min(left, right);
    const hi = Math.max(left, right);
    for (let x = lo; x <= hi; x++) push(x, y);
  };

  let a = Math.abs(xb - xa);
  const b = Math.abs(yb - ya);
  let b1 = b & 1;
  let dx = 4 * (1 - a) * b * b;
  let dy = 4 * (b1 + 1) * a * a;
  let err = dx + dy + b1 * a * a;

  if (xa > xb) {
    xa = xb;
    xb += a;
  }
  if (ya > yb) ya = yb;
  ya += Math.floor((b + 1) / 2);
  yb = ya - b1;
  a = 8 * a * a;
  b1 = 8 * b * b;

  do {
    if (mode === 'filled') {
      hspan(xa, xb, ya);
      hspan(xa, xb, yb);
    } else {
      push(xb, ya);
      push(xa, ya);
      push(xa, yb);
      push(xb, yb);
    }
    const e2 = 2 * err;
    if (e2 <= dy) {
      ya++;
      yb--;
      err += dy += a;
    }
    if (e2 >= dx || 2 * err > dy) {
      xa++;
      xb--;
      err += dx += b1;
    }
  } while (xa <= xb);

  while (ya - yb < b) {
    push(xa - 1, ya);
    push(xb + 1, ya++);
    push(xa - 1, yb);
    push(xb + 1, yb--);
  }

  return points;
}

/**
 * Computes relative integer offsets for a square or round brush stamp.
 */
export function brushOffsets(size: number, shape: BrushShape): Point[] {
  const s = Math.max(1, Math.min(16, Math.round(size)));
  if (s === 1) return [{ x: 0, y: 0 }];

  const half = Math.floor(s / 2);
  const start = -half;
  const end = start + s - 1;
  const offsets: Point[] = [];

  if (shape === 'square' || s <= 2) {
    for (let y = start; y <= end; y++) {
      for (let x = start; x <= end; x++) {
        offsets.push({ x, y });
      }
    }
    return offsets;
  }

  const cx = (start + end) / 2;
  const cy = (start + end) / 2;
  const r = s / 2 - 0.15;
  const r2 = r * r;
  for (let y = start; y <= end; y++) {
    for (let x = start; x <= end; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        offsets.push({ x, y });
      }
    }
  }
  return offsets;
}

/**
 * Aseprite-style pixel-perfect filter: removes L-shaped corner doubles from a 1px freehand path.
 */
export function filterPixelPerfect(points: Point[]): Point[] {
  if (points.length < 3) return points.slice();

  // First deduplicate consecutive identical points.
  const deduped: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = points[i];
    if (prev.x !== curr.x || prev.y !== curr.y) {
      deduped.push(curr);
    }
  }

  if (deduped.length < 3) return deduped;

  const out: Point[] = [deduped[0]];
  let i = 1;
  while (i < deduped.length - 1) {
    const prev = out[out.length - 1];
    const curr = deduped[i];
    const next = deduped[i + 1];

    const prevAdj =
      (prev.x === curr.x && Math.abs(prev.y - curr.y) === 1) ||
      (prev.y === curr.y && Math.abs(prev.x - curr.x) === 1);
    const nextAdj =
      (next.x === curr.x && Math.abs(next.y - curr.y) === 1) ||
      (next.y === curr.y && Math.abs(next.x - curr.x) === 1);
    const isLCorner = prevAdj && nextAdj && prev.x !== next.x && prev.y !== next.y;

    if (isLCorner) {
      i++;
      continue;
    }
    out.push(curr);
    i++;
  }
  out.push(deduped[deduped.length - 1]);
  return out;
}

/**
 * Checks whether a pixel coordinate passes the selected dithering matrix pattern.
 */
export function passesDither(x: number, y: number, pattern: DitherPattern): boolean {
  if (pattern === 'none') return true;
  const mx = ((x % 4) + 4) % 4;
  const my = ((y % 4) + 4) % 4;
  if (pattern === 'checker2x2') {
    return ((x + y) & 1) === 0;
  }
  // Bayer 4x4 50% threshold
  return BAYER_4X4[my][mx] < 8;
}

/**
 * Expands a single pixel coordinate according to symmetry mirrors and seamless tile wrapping.
 */
export function expandTargetCoords(
  x: number,
  y: number,
  width: number,
  height: number,
  mirrorX: boolean,
  mirrorY: boolean,
  tileMode: TileMode,
): Point[] {
  const wrapX = tileMode === 'x' || tileMode === 'xy';
  const wrapY = tileMode === 'y' || tileMode === 'xy';

  const basePts: Point[] = [{ x, y }];
  if (mirrorX) {
    basePts.push({ x: width - 1 - x, y });
  }
  if (mirrorY) {
    const count = basePts.length;
    for (let i = 0; i < count; i++) {
      basePts.push({ x: basePts[i].x, y: height - 1 - basePts[i].y });
    }
  }

  const out: Point[] = [];
  const seen = new Set<number>();
  for (const pt of basePts) {
    const px = wrapX ? ((pt.x % width) + width) % width : pt.x;
    const py = wrapY ? ((pt.y % height) + height) % height : pt.y;
    if (px < 0 || px >= width || py < 0 || py >= height) continue;
    const idx = py * width + px;
    if (!seen.has(idx)) {
      seen.add(idx);
      out.push({ x: px, y: py });
    }
  }
  return out;
}

/**
 * Iterative stack-based flood fill (safe against call-stack overflow on 512x512 canvases).
 * Returns pixel indices that should be filled.
 */
export function floodFillIndices(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  tolerance: number,
  contiguous: boolean,
  selectionMask?: Uint8Array | null,
): number[] {
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) return [];
  const startIdx = startY * width + startX;
  if (selectionMask && selectionMask[startIdx] === 0) return [];

  const o = startIdx * 4;
  const target: RGBA = {
    r: pixels[o],
    g: pixels[o + 1],
    b: pixels[o + 2],
    a: pixels[o + 3],
  };

  const matches = (idx: number): boolean => {
    if (selectionMask && selectionMask[idx] === 0) return false;
    const p = idx * 4;
    if (tolerance <= 0) {
      return (
        pixels[p] === target.r &&
        pixels[p + 1] === target.g &&
        pixels[p + 2] === target.b &&
        pixels[p + 3] === target.a
      );
    }
    return (
      colorDistance(
        { r: pixels[p], g: pixels[p + 1], b: pixels[p + 2], a: pixels[p + 3] },
        target,
      ) <= tolerance
    );
  };

  if (!contiguous) {
    const out: number[] = [];
    const total = width * height;
    for (let idx = 0; idx < total; idx++) {
      if (matches(idx)) out.push(idx);
    }
    return out;
  }

  const visited = new Uint8Array(width * height);
  const stack: number[] = [startX, startY];
  const out: number[] = [];

  while (stack.length > 0) {
    const cy = stack.pop()!;
    const cx = stack.pop()!;
    const idx = cy * width + cx;
    if (visited[idx]) continue;
    visited[idx] = 1;
    if (!matches(idx)) continue;

    out.push(idx);
    if (cx > 0 && !visited[idx - 1]) stack.push(cx - 1, cy);
    if (cx + 1 < width && !visited[idx + 1]) stack.push(cx + 1, cy);
    if (cy > 0 && !visited[idx - width]) stack.push(cx, cy - 1);
    if (cy + 1 < height && !visited[idx + width]) stack.push(cx, cy + 1);
  }
  return out;
}

/**
 * Creates a selection mask using contiguous flood fill (Magic Wand).
 */
export function buildWandSelection(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  tolerance: number,
  contiguous: boolean,
): Uint8Array {
  const mask = new Uint8Array(width * height);
  const indices = floodFillIndices(pixels, width, height, startX, startY, tolerance, contiguous);
  for (const idx of indices) {
    mask[idx] = 1;
  }
  return mask;
}

/**
 * Generates a crisp binary ellipse selection mask bounded by [x0,y0]..[x1,y1].
 */
export function ellipseMask(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  height: number,
): Uint8Array {
  const mask = new Uint8Array(width * height);
  const minX = Math.min(Math.round(x0), Math.round(x1));
  const maxX = Math.max(Math.round(x0), Math.round(x1));
  const minY = Math.min(Math.round(y0), Math.round(y1));
  const maxY = Math.max(Math.round(y0), Math.round(y1));

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(0.5, (maxX - minX + 1) / 2);
  const ry = Math.max(0.5, (maxY - minY + 1) / 2);

  for (let y = Math.max(0, minY); y <= Math.min(height - 1, maxY); y++) {
    for (let x = Math.max(0, minX); x <= Math.min(width - 1, maxX); x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1.0) {
        mask[y * width + x] = 1;
      }
    }
  }
  return mask;
}

/**
 * Rasterizes a polygon (lasso) into a binary selection mask using even-odd scanline fill.
 */
export function polygonMask(points: Point[], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  if (points.length < 3) {
    for (const p of points) {
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      if (x >= 0 && x < width && y >= 0 && y < height) {
        mask[y * width + x] = 1;
      }
    }
    return mask;
  }

  let minY = height;
  let maxY = -1;
  for (const p of points) {
    const py = Math.floor(p.y);
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  minY = Math.max(0, minY);
  maxY = Math.min(height - 1, maxY);

  const n = points.length;
  for (let y = minY; y <= maxY; y++) {
    const sy = y + 0.5;
    const intersections: number[] = [];
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const pi = points[i];
      const pj = points[j];
      const yi = pi.y + 0.5;
      const yj = pj.y + 0.5;
      if ((yi > sy) !== (yj > sy)) {
        const ix = pi.x + 0.5 + ((sy - yi) * (pj.x - pi.x)) / (yj - yi);
        intersections.push(ix);
      }
    }
    intersections.sort((a, b) => a - b);
    for (let k = 0; k + 1 < intersections.length; k += 2) {
      const xStart = Math.max(0, Math.floor(intersections[k]));
      const xEnd = Math.min(width - 1, Math.floor(intersections[k + 1]));
      for (let x = xStart; x <= xEnd; x++) {
        mask[y * width + x] = 1;
      }
    }
  }
  return mask;
}

/**
 * Combines an incoming selection mask with an existing mask using Replace, Add, or Subtract.
 */
export function combineMasks(
  existing: Uint8Array | null,
  incoming: Uint8Array,
  mode: 'replace' | 'add' | 'subtract',
  width: number,
  height: number,
): Uint8Array {
  const len = width * height;
  const out = new Uint8Array(len);
  if (!existing || mode === 'replace') {
    for (let i = 0; i < len; i++) out[i] = incoming[i] ? 1 : 0;
    return out;
  }
  if (mode === 'add') {
    for (let i = 0; i < len; i++) out[i] = existing[i] || incoming[i] ? 1 : 0;
    return out;
  }
  // subtract
  for (let i = 0; i < len; i++) out[i] = existing[i] && !incoming[i] ? 1 : 0;
  return out;
}

/**
 * Inverts a binary selection mask across width × height.
 */
export function invertMask(mask: Uint8Array, width: number, height: number): Uint8Array {
  const len = width * height;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = mask[i] ? 0 : 1;
  }
  return out;
}
