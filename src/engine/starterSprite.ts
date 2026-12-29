import { celKey, type Project } from '../types/pixel';
import { BUILTIN_PALETTES } from '../utils/constants';
import { hexToRgba } from '../utils/color';
import { createEmptyBuffer } from './compositor';

function plot(buf: Uint8ClampedArray, w: number, h: number, x: number, y: number, hex: string, alpha = 255) {
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  const c = hexToRgba(hex, alpha);
  const i = (y * w + x) * 4;
  buf[i] = c.r;
  buf[i + 1] = c.g;
  buf[i + 2] = c.b;
  buf[i + 3] = c.a;
}

function rect(buf: Uint8ClampedArray, w: number, h: number, x0: number, y0: number, rw: number, rh: number, hex: string, alpha = 255) {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      plot(buf, w, h, x, y, hex, alpha);
    }
  }
}

/**
 * Generates the default portfolio starter project: a 32x32 animated "Lantern Knight"
 * with 4 breathing idle frames across 3 organized layers.
 */
export function createStarterProject(): Project {
  const width = 32;
  const height = 32;

  const layers = [
    { id: 'layer_shadow', name: 'Shadow', visible: true, locked: false, opacity: 140 },
    { id: 'layer_knight', name: 'Knight', visible: true, locked: false, opacity: 255 },
    { id: 'layer_glow', name: 'Lantern Glow', visible: true, locked: false, opacity: 210 },
  ];

  const frames = [
    { id: 'frame_1', durationMs: 180 },
    { id: 'frame_2', durationMs: 180 },
    { id: 'frame_3', durationMs: 180 },
    { id: 'frame_4', durationMs: 180 },
  ];

  const cels: Record<string, Uint8ClampedArray> = {};

  // Bob offsets per frame for crisp idle animation
  const bobY = [0, 1, 1, 0];
  const flameShift = [0, -1, 0, 1];
  const plumeShift = [0, 1, 2, 1];

  const outline = '#181425';
  const capeDark = '#733e39';
  const capeMid = '#a22633';
  const capeLight = '#e43b44';
  const armorDark = '#3a4466';
  const armorMid = '#5a6988';
  const armorLight = '#8b9bb4';
  const armorShine = '#c0cbdc';
  const visor = '#181425';
  const eyeGlow = '#feae34';
  const goldDark = '#be4a2f';
  const goldLight = '#fee761';
  const goldMid = '#feae34';
  const wood = '#b86f50';

  for (let fi = 0; fi < frames.length; fi++) {
    const fId = frames[fi].id;
    const by = bobY[fi];
    const fs = flameShift[fi];
    const ps = plumeShift[fi];

    // Layer 1: Shadow ellipse
    const sh = createEmptyBuffer(width, height);
    rect(sh, width, height, 9, 27, 13, 3, '#181425', 220);
    rect(sh, width, height, 11, 26, 9, 5, '#181425', 180);
    rect(sh, width, height, 7, 28, 17, 1, '#181425', 150);
    cels[celKey('layer_shadow', fId)] = sh;

    // Layer 2: Knight
    const kn = createEmptyBuffer(width, height);

    // Boots (anchored on ground)
    rect(kn, width, height, 11, 25, 4, 3, outline);
    rect(kn, width, height, 16, 25, 4, 3, outline);
    rect(kn, width, height, 12, 25, 2, 2, armorDark);
    rect(kn, width, height, 17, 25, 2, 2, armorDark);
    plot(kn, width, height, 12, 25, armorMid);
    plot(kn, width, height, 17, 25, armorMid);

    // Flowing Cape behind body
    rect(kn, width, height, 7, 16 + by, 6, 8 - by, outline);
    rect(kn, width, height, 6, 19 + by, 4, 6 - by, outline);
    rect(kn, width, height, 8, 17 + by, 4, 6 - by, capeDark);
    rect(kn, width, height, 7, 20 + by, 3, 4 - by, capeDark);
    rect(kn, width, height, 8, 17 + by, 2, 5 - by, capeMid);
    plot(kn, width, height, 7, 21 + by, capeMid);
    plot(kn, width, height, 8, 18 + by, capeLight);

    // Torso Armor
    rect(kn, width, height, 11, 15 + by, 9, 10, outline);
    rect(kn, width, height, 12, 16 + by, 7, 8, armorDark);
    rect(kn, width, height, 12, 16 + by, 6, 5, armorMid);
    rect(kn, width, height, 13, 16 + by, 4, 3, armorLight);
    plot(kn, width, height, 14, 16 + by, armorShine);
    // Belt & gold buckle
    rect(kn, width, height, 12, 21 + by, 7, 2, wood);
    rect(kn, width, height, 14, 21 + by, 3, 2, goldDark);
    plot(kn, width, height, 15, 21 + by, goldLight);

    // Shoulders / Pauldrons
    rect(kn, width, height, 9, 15 + by, 3, 4, outline);
    rect(kn, width, height, 10, 16 + by, 2, 2, armorMid);
    plot(kn, width, height, 10, 16 + by, armorLight);

    rect(kn, width, height, 19, 15 + by, 4, 4, outline);
    rect(kn, width, height, 20, 16 + by, 2, 2, armorMid);
    plot(kn, width, height, 20, 16 + by, armorShine);

    // Red Scarf collar
    rect(kn, width, height, 10, 14 + by, 11, 3, outline);
    rect(kn, width, height, 11, 15 + by, 9, 2, capeMid);
    rect(kn, width, height, 12, 15 + by, 6, 1, capeLight);

    // Helmet
    rect(kn, width, height, 10, 6 + by, 11, 9, outline);
    rect(kn, width, height, 11, 5 + by, 9, 10, outline);
    rect(kn, width, height, 12, 6 + by, 7, 8, armorDark);
    rect(kn, width, height, 11, 7 + by, 9, 6, armorMid);
    rect(kn, width, height, 12, 6 + by, 7, 4, armorLight);
    rect(kn, width, height, 13, 6 + by, 4, 2, armorShine);
    plot(kn, width, height, 14, 6 + by, '#ffffff');

    // Visor slit & warm glowing eyes
    rect(kn, width, height, 12, 10 + by, 7, 3, visor);
    rect(kn, width, height, 13, 11 + by, 1, 1, eyeGlow);
    rect(kn, width, height, 17, 11 + by, 1, 1, eyeGlow);
    plot(kn, width, height, 13, 11 + by, goldLight);
    plot(kn, width, height, 17, 11 + by, goldLight);

    // Helmet Plume (sways slightly each frame)
    plot(kn, width, height, 14, 4 + by, outline);
    plot(kn, width, height, 13, 3 + by, outline);
    plot(kn, width, height, 12, 3 + by, capeDark);
    plot(kn, width, height, 13, 4 + by, capeMid);
    plot(kn, width, height, 14, 4 + by, capeLight);
    plot(kn, width, height, 10 + (ps > 1 ? 0 : 1), 4 + by, capeMid);
    plot(kn, width, height, 9 + (ps > 1 ? 0 : 1), 5 + by, capeDark);
    plot(kn, width, height, 11, 3 + by, capeLight);

    // Right Arm holding Lantern Staff (solidly connected)
    rect(kn, width, height, 21, 16 + by, 3, 2, outline);
    rect(kn, width, height, 21, 16 + by, 2, 1, armorLight);
    // Wooden staff hook connected to hand
    rect(kn, width, height, 23, 14 + by, 2, 4, outline);
    plot(kn, width, height, 24, 14 + by, wood);
    plot(kn, width, height, 25, 14 + by, outline);

    // Lantern Body
    const lx = 24;
    const ly = 15 + by;
    rect(kn, width, height, lx - 1, ly, 5, 6, outline);
    rect(kn, width, height, lx, ly + 1, 3, 4, goldDark);
    rect(kn, width, height, lx, ly + 1, 3, 3, goldMid);
    plot(kn, width, height, lx + 1, ly + 2 + (fs === -1 ? 0 : 0), goldLight);
    plot(kn, width, height, lx + 1, ly + 1, '#ffffff');

    // Sword pommel tucked neatly at left hip
    plot(kn, width, height, 10, 21 + by, armorShine);
    plot(kn, width, height, 10, 22 + by, armorMid);

    cels[celKey('layer_knight', fId)] = kn;

    // Layer 3: Soft warm lantern aura & floating embers
    const gl = createEmptyBuffer(width, height);
    const gx = 25;
    const gy = 17 + by;
    const radius = fi % 2 === 0 ? 5 : 6;
    for (let y = gy - radius; y <= gy + radius; y++) {
      for (let x = gx - radius; x <= gx + radius; x++) {
        const dist = Math.hypot(x - gx, y - gy);
        if (dist <= radius && dist >= 1.5) {
          const alpha = Math.max(18, Math.round((1 - dist / (radius + 0.5)) * 120));
          plot(gl, width, height, x, y, dist < 3 ? '#fee761' : '#f77622', alpha);
        }
      }
    }
    // Floating pixel ember particles
    plot(gl, width, height, 27, 11 - fi, '#fee761', 220);
    plot(gl, width, height, 23, 9 - ((fi + 2) % 4), '#f77622', 180);
    if (fi % 2 === 0) {
      plot(gl, width, height, 29, 14 - Math.floor(fi / 2), '#feae34', 190);
    } else {
      plot(gl, width, height, 28, 12, '#ffffff', 170);
    }
    cels[celKey('layer_glow', fId)] = gl;
  }

  return {
    id: 'starter_lantern_knight',
    name: 'Lantern Knight',
    width,
    height,
    layers,
    frames,
    cels,
    tags: [{ id: 'tag_idle', name: 'idle', from: 0, to: 3, color: '#f59e0b' }],
    palette: [...BUILTIN_PALETTES[0].colors],
    updatedAt: Date.now(),
  };
}
