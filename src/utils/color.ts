import type { HSV, RGBA } from '../types/pixel';

const HEX_6_RE = /^#?([0-9a-fA-F]{6})$/;
const HEX_3_RE = /^#?([0-9a-fA-F]{3})$/;

export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const m6 = HEX_6_RE.exec(trimmed);
  if (m6) {
    return `#${m6[1].toLowerCase()}`;
  }
  const m3 = HEX_3_RE.exec(trimmed);
  if (m3) {
    const [r, g, b] = m3[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

export function hexToRgba(hex: string, alpha = 255): RGBA {
  const norm = normalizeHex(hex);
  if (!norm) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 0xff,
    g: (num >> 8) & 0xff,
    b: num & 0xff,
    a: clampByte(alpha),
  };
}

export function rgbaToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function clampByte(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function rgbToHsv(r: number, g: number, b: number): HSV {
  const rn = clampByte(r) / 255;
  const gn = clampByte(g) / 255;
  const bn = clampByte(b) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) {
      h = ((gn - bn) / d) % 6;
    } else if (max === gn) {
      h = (bn - rn) / d + 2;
    } else {
      h = (rn - gn) / d + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h: Math.round(h), s: Math.round(s), v: Math.round(v) };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c; gp = x; bp = 0;
  } else if (hn < 120) {
    rp = x; gp = c; bp = 0;
  } else if (hn < 180) {
    rp = 0; gp = c; bp = x;
  } else if (hn < 240) {
    rp = 0; gp = x; bp = c;
  } else if (hn < 300) {
    rp = x; gp = 0; bp = c;
  } else {
    rp = c; gp = 0; bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function colorDistance(a: RGBA, b: RGBA): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  const da = a.a - b.a;
  return Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db), Math.abs(da));
}

export function adjustColorValue(rgba: RGBA, mode: 'lighten' | 'darken', strengthPct: number): RGBA {
  if (rgba.a === 0) return rgba;
  const hsv = rgbToHsv(rgba.r, rgba.g, rgba.b);
  const delta = Math.max(1, Math.min(40, strengthPct));
  if (mode === 'lighten') {
    hsv.v = Math.min(100, hsv.v + delta);
    if (hsv.s > 8) hsv.s = Math.max(0, hsv.s - Math.round(delta * 0.25));
  } else {
    hsv.v = Math.max(0, hsv.v - delta);
    if (hsv.s < 96) hsv.s = Math.min(100, hsv.s + Math.round(delta * 0.2));
  }
  const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  return { r: rgb.r, g: rgb.g, b: rgb.b, a: rgba.a };
}

/** Alpha-composite src RGBA over dst RGBA in straight alpha space. */
export function blendOver(
  dstR: number,
  dstG: number,
  dstB: number,
  dstA: number,
  srcR: number,
  srcG: number,
  srcB: number,
  srcA: number,
): RGBA {
  if (srcA <= 0) {
    return { r: dstR, g: dstG, b: dstB, a: dstA };
  }
  if (srcA >= 255 || dstA <= 0) {
    return { r: srcR, g: srcG, b: srcB, a: srcA };
  }
  const sa = srcA / 255;
  const da = dstA / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  return {
    r: Math.round((srcR * sa + dstR * da * (1 - sa)) / outA),
    g: Math.round((srcG * sa + dstG * da * (1 - sa)) / outA),
    b: Math.round((srcB * sa + dstB * da * (1 - sa)) / outA),
    a: Math.round(outA * 255),
  };
}

export function parseHexPalette(text: string, maxColors = 256): string[] {
  const colors: string[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('//') || line.startsWith('# ')) continue;
    const norm = normalizeHex(line);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      colors.push(norm);
      if (colors.length >= maxColors) break;
    }
  }
  return colors;
}

export function parseGplPalette(text: string, maxColors = 256): string[] {
  const colors: string[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  const rgbRe = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s.*)?$/;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('GIMP Palette') || trimmed.startsWith('Name:') || trimmed.startsWith('Columns:')) {
      continue;
    }
    const match = rgbRe.exec(trimmed);
    if (!match) continue;
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    if (r > 255 || g > 255 || b > 255) continue;
    const hex = rgbaToHex(r, g, b);
    if (!seen.has(hex)) {
      seen.add(hex);
      colors.push(hex);
      if (colors.length >= maxColors) break;
    }
  }
  return colors;
}

export function serializeHexPalette(colors: string[]): string {
  return colors
    .map((c) => normalizeHex(c)?.slice(1) ?? '')
    .filter(Boolean)
    .join('\n') + '\n';
}

export function serializeGplPalette(colors: string[], name = 'PixelForge Palette'): string {
  const safeName = name.replace(/[\r\n]/g, ' ').slice(0, 60).trim() || 'PixelForge Palette';
  const lines = ['GIMP Palette', `Name: ${safeName}`, 'Columns: 8', '#'];
  for (const c of colors) {
    const rgba = hexToRgba(c, 255);
    const pad = (n: number) => String(n).padStart(3, ' ');
    lines.push(`${pad(rgba.r)} ${pad(rgba.g)} ${pad(rgba.b)}\tUntitled`);
  }
  return lines.join('\n') + '\n';
}
