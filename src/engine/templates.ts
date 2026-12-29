import { celKey, type Project } from '../types/pixel';
import { hexToRgba } from '../utils/color';
import { BUILTIN_PALETTES } from '../utils/constants';
import { createId } from '../utils/sanitize';
import { createEmptyBuffer } from './compositor';
import { createStarterProject } from './starterSprite';

export interface SpriteTemplate {
  id: string;
  name: string;
  sizeLabel: string;
  description: string;
  build: () => Project;
}

function px(buf: Uint8ClampedArray, w: number, h: number, x: number, y: number, hex: string, alpha = 255) {
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  const c = hexToRgba(hex, alpha);
  const i = (y * w + x) * 4;
  buf[i] = c.r;
  buf[i + 1] = c.g;
  buf[i + 2] = c.b;
  buf[i + 3] = c.a;
}

function box(buf: Uint8ClampedArray, w: number, h: number, x0: number, y0: number, rw: number, rh: number, hex: string, alpha = 255) {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      px(buf, w, h, x, y, hex, alpha);
    }
  }
}

function buildRubyPotion(): Project {
  const w = 16;
  const h = 16;
  const lId = createId('layer');
  const f1 = createId('frame');
  const f2 = createId('frame');
  const f3 = createId('frame');
  const frames = [
    { id: f1, durationMs: 220 },
    { id: f2, durationMs: 220 },
    { id: f3, durationMs: 220 },
  ];
  const cels: Record<string, Uint8ClampedArray> = {};

  frames.forEach((f, idx) => {
    const b = createEmptyBuffer(w, h);
    // Cork & rim
    box(b, w, h, 6, 1, 4, 2, '#733e39');
    box(b, w, h, 7, 1, 2, 1, '#b86f50');
    box(b, w, h, 5, 3, 6, 2, '#3a4466');
    box(b, w, h, 6, 3, 4, 1, '#c0cbdc');
    // Glass neck & bottle outline
    box(b, w, h, 6, 5, 4, 2, '#181425');
    box(b, w, h, 7, 5, 2, 2, '#8b9bb4');
    box(b, w, h, 4, 7, 8, 6, '#181425');
    box(b, w, h, 3, 8, 10, 4, '#181425');
    box(b, w, h, 5, 13, 6, 1, '#181425');
    // Liquid inside
    box(b, w, h, 4, 8, 8, 4, '#a22633');
    box(b, w, h, 5, 7, 6, 5, '#e43b44');
    box(b, w, h, 5, 12, 6, 1, '#733e39');
    box(b, w, h, 5, 8, 4, 2, '#ff0044');
    // Animated bubbles
    px(b, w, h, 6 + (idx % 2), 10 - idx, '#f6757a');
    px(b, w, h, 9, 11 - ((idx + 1) % 3), '#ffffff');
    // Specular glass highlight
    px(b, w, h, 5, 8, '#ffffff');
    px(b, w, h, 5, 9, '#fee761', 180);
    cels[celKey(lId, f.id)] = b;
  });

  return {
    id: createId('proj'),
    name: 'Ruby Potion',
    width: w,
    height: h,
    layers: [{ id: lId, name: 'Potion', visible: true, locked: false, opacity: 255 }],
    frames,
    cels,
    tags: [{ id: createId('tag'), name: 'bubble', from: 0, to: 2, color: '#ef4444' }],
    palette: [...BUILTIN_PALETTES[0].colors],
    updatedAt: Date.now(),
  };
}

function buildSeamlessTile(): Project {
  const w = 16;
  const h = 16;
  const lId = createId('layer');
  const fId = createId('frame');
  const b = createEmptyBuffer(w, h);

  // Seamless mossy stone block (16x16)
  box(b, w, h, 0, 0, 16, 16, '#3a4466');
  const stones = [
    [0, 0, 7, 7],
    [8, 0, 8, 7],
    [0, 8, 10, 8],
    [11, 8, 5, 8],
  ];
  for (const [x, y, rw, rh] of stones) {
    box(b, w, h, x + 1, y + 1, rw - 2, rh - 2, '#5a6988');
    box(b, w, h, x + 1, y + 1, rw - 2, 1, '#8b9bb4');
    box(b, w, h, x + 1, y + rh - 2, rw - 2, 1, '#262b44');
  }
  // Subtle moss tufts wrapping edges
  px(b, w, h, 1, 0, '#3e8948');
  px(b, w, h, 2, 0, '#63c74d');
  px(b, w, h, 3, 1, '#265c42');
  px(b, w, h, 14, 15, '#3e8948');
  px(b, w, h, 15, 0, '#63c74d');
  px(b, w, h, 8, 7, '#3e8948');
  px(b, w, h, 9, 8, '#63c74d');
  px(b, w, h, 10, 8, '#265c42');

  return {
    id: createId('proj'),
    name: 'Mossy Cobble Tile',
    width: w,
    height: h,
    layers: [{ id: lId, name: 'Tile', visible: true, locked: false, opacity: 255 }],
    frames: [{ id: fId, durationMs: 120 }],
    cels: { [celKey(lId, fId)]: b },
    tags: [],
    palette: [...BUILTIN_PALETTES[0].colors],
    updatedAt: Date.now(),
  };
}

function buildSwordIcon(): Project {
  const w = 16;
  const h = 16;
  const lId = createId('layer');
  const fId = createId('frame');
  const b = createEmptyBuffer(w, h);

  // Diagonal iron sword blade
  for (let i = 0; i < 9; i++) {
    const x = 5 + i;
    const y = 10 - i;
    px(b, w, h, x, y, '#c0cbdc');
    px(b, w, h, x - 1, y, '#8b9bb4');
    px(b, w, h, x, y + 1, '#5a6988');
    if (i >= 5) px(b, w, h, x, y, '#ffffff');
  }
  px(b, w, h, 13, 2, '#ffffff');
  // Crossguard
  px(b, w, h, 4, 9, '#feae34');
  px(b, w, h, 5, 10, '#fee761');
  px(b, w, h, 6, 11, '#be4a2f');
  px(b, w, h, 7, 12, '#733e39');
  // Grip & pommel
  px(b, w, h, 4, 11, '#733e39');
  px(b, w, h, 3, 12, '#b86f50');
  px(b, w, h, 2, 13, '#feae34');

  return {
    id: createId('proj'),
    name: 'Iron Sword',
    width: w,
    height: h,
    layers: [{ id: lId, name: 'Blade', visible: true, locked: false, opacity: 255 }],
    frames: [{ id: fId, durationMs: 120 }],
    cels: { [celKey(lId, fId)]: b },
    tags: [],
    palette: [...BUILTIN_PALETTES[0].colors],
    updatedAt: Date.now(),
  };
}

function buildWalkCycleBase(): Project {
  const w = 24;
  const h = 24;
  const lId = createId('layer');
  const frames = [0, 1, 2, 3].map(() => ({ id: createId('frame'), durationMs: 130 }));
  const cels: Record<string, Uint8ClampedArray> = {};
  const legSpread = [
    [-2, 2],
    [0, 0],
    [2, -2],
    [0, 0],
  ];
  const bob = [0, 1, 0, 1];

  frames.forEach((f, idx) => {
    const b = createEmptyBuffer(w, h);
    const [ll, rl] = legSpread[idx];
    const by = bob[idx];
    // Head
    box(b, w, h, 9, 3 + by, 6, 6, '#c0cbdc');
    box(b, w, h, 10, 4 + by, 4, 4, '#e5e9f0');
    // Torso
    box(b, w, h, 9, 9 + by, 6, 7, '#5a6988');
    // Arms swinging
    box(b, w, h, 7, 10 + by + (ll > 0 ? 1 : 0), 2, 5, '#8b9bb4');
    box(b, w, h, 15, 10 + by + (rl > 0 ? 1 : 0), 2, 5, '#8b9bb4');
    // Legs
    box(b, w, h, 9 + ll, 16, 2, 5, '#3a4466');
    box(b, w, h, 13 + rl, 16, 2, 5, '#262b44');
    cels[celKey(lId, f.id)] = b;
  });

  return {
    id: createId('proj'),
    name: 'Walk Cycle Base',
    width: w,
    height: h,
    layers: [{ id: lId, name: 'Mannequin', visible: true, locked: false, opacity: 255 }],
    frames,
    cels,
    tags: [{ id: createId('tag'), name: 'walk', from: 0, to: 3, color: '#10b981' }],
    palette: [...BUILTIN_PALETTES[2].colors],
    updatedAt: Date.now(),
  };
}

export const STARTER_TEMPLATES: SpriteTemplate[] = [
  {
    id: 'lantern-knight',
    name: 'Lantern Knight',
    sizeLabel: '32×32 · 4f',
    description: 'Animated RPG hero with layers & glow',
    build: () => {
      const p = createStarterProject();
      return { ...p, id: createId('proj'), updatedAt: Date.now() };
    },
  },
  {
    id: 'ruby-potion',
    name: 'Ruby Potion',
    sizeLabel: '16×16 · 3f',
    description: 'Bubbling glass vial icon',
    build: buildRubyPotion,
  },
  {
    id: 'mossy-tile',
    name: 'Mossy Cobble',
    sizeLabel: '16×16 · Tile',
    description: 'Seamless wrap dungeon stone',
    build: buildSeamlessTile,
  },
  {
    id: 'walk-base',
    name: 'Walk Cycle Base',
    sizeLabel: '24×24 · 4f',
    description: 'Clean character animation guide',
    build: buildWalkCycleBase,
  },
  {
    id: 'iron-sword',
    name: 'Iron Sword',
    sizeLabel: '16×16 · Icon',
    description: 'Classic diagonal weapon sprite',
    build: buildSwordIcon,
  },
];
