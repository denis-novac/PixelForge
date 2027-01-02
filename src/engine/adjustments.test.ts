import { describe, expect, it } from 'vitest';
import {
  adjustBrightnessContrast,
  adjustHsl,
  autoCropProject,
  computeProjectContentBounds,
  grayscaleBuffer,
  invertBuffer,
  remapBufferToPalette,
  rotateBufferArbitrary,
  sliceSpriteSheetFrames,
} from './adjustments';
import { combineMasks, ellipseMask, invertMask, polygonMask } from './algorithms';
import {
  blendPixelWithMode,
  buildOnionSkinBuffer,
  compositeFrame,
  createEmptyBuffer,
  mergeBuffers,
} from './compositor';
import { celKey, type Project } from '../types/pixel';
import { serializeProject, validateProjectJsonText } from '../utils/validation';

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

function getPixel(buf: Uint8ClampedArray, w: number, x: number, y: number) {
  const i = (y * w + x) * 4;
  return { r: buf[i], g: buf[i + 1], b: buf[i + 2], a: buf[i + 3] };
}

function makeTestProject(width = 6, height = 6): Project {
  return {
    id: 'test-proj',
    name: 'Test',
    width,
    height,
    layers: [
      { id: 'l1', name: 'Bottom', visible: true, locked: false, opacity: 255 },
      { id: 'l2', name: 'Top', visible: true, locked: false, opacity: 255, blendMode: 'multiply' },
    ],
    frames: [
      { id: 'f1', durationMs: 100 },
      { id: 'f2', durationMs: 100 },
      { id: 'f3', durationMs: 100 },
    ],
    tags: [],
    cels: Object.create(null) as Record<string, Uint8ClampedArray>,
    palette: ['#000000', '#ffffff', '#ff0000'],
    updatedAt: 1,
  };
}

describe('layer blend modes and onion skinning', () => {
  it('computes W3C blend modes accurately', () => {
    expect(blendPixelWithMode(200, 100, 50, 255, 128, 255, 0, 255, 'multiply')).toEqual({
      r: 100,
      g: 100,
      b: 0,
      a: 255,
    });
    expect(blendPixelWithMode(0, 100, 255, 255, 255, 0, 128, 255, 'screen')).toEqual({
      r: 255,
      g: 100,
      b: 255,
      a: 255,
    });
    expect(blendPixelWithMode(200, 100, 200, 255, 100, 100, 100, 255, 'add')).toEqual({
      r: 255,
      g: 200,
      b: 255,
      a: 255,
    });
    expect(blendPixelWithMode(200, 50, 120, 255, 100, 200, 120, 255, 'darken')).toEqual({
      r: 100,
      g: 50,
      b: 120,
      a: 255,
    });
    expect(blendPixelWithMode(200, 50, 120, 255, 100, 200, 120, 255, 'lighten')).toEqual({
      r: 200,
      g: 200,
      b: 120,
      a: 255,
    });
    const ovDark = blendPixelWithMode(64, 64, 64, 255, 128, 128, 128, 255, 'overlay');
    expect(ovDark.r).toBeLessThan(128);
    const ovLight = blendPixelWithMode(200, 200, 200, 255, 128, 128, 128, 255, 'overlay');
    expect(ovLight.r).toBeGreaterThan(128);
  });

  it('compositeFrame and mergeBuffers respect top layer blendMode', () => {
    const p = makeTestProject(2, 2);
    const bot = createEmptyBuffer(2, 2);
    const top = createEmptyBuffer(2, 2);
    setPixel(bot, 2, 0, 0, 200, 200, 200, 255);
    setPixel(top, 2, 0, 0, 128, 0, 255, 255);
    p.cels[celKey('l1', 'f1')] = bot;
    p.cels[celKey('l2', 'f1')] = top;

    const comp = compositeFrame(p, 'f1');
    const merged = mergeBuffers(bot, top, 2, 2, 255, 255, 'multiply');
    expect(getPixel(comp, 2, 0, 0)).toEqual({ r: 100, g: 0, b: 200, a: 255 });
    expect(getPixel(merged, 2, 0, 0)).toEqual({ r: 100, g: 0, b: 200, a: 255 });
  });

  it('buildOnionSkinBuffer composites multiple prev and next frames with custom opacity', () => {
    const p = makeTestProject(4, 1);
    const b0 = createEmptyBuffer(4, 1);
    const b2 = createEmptyBuffer(4, 1);
    const b3 = createEmptyBuffer(4, 1);
    setPixel(b0, 4, 0, 0, 255, 255, 255, 255);
    setPixel(b2, 4, 2, 0, 255, 255, 255, 255);
    setPixel(b3, 4, 3, 0, 255, 255, 255, 255);
    p.cels[celKey('l1', 'f1')] = b0;
    p.cels[celKey('l1', 'f3')] = b2;
    p.frames.push({ id: 'f4', durationMs: 100 });
    p.cels[celKey('l1', 'f4')] = b3;

    const onion = buildOnionSkinBuffer(p, 1, 2, 2, 50);
    expect(getPixel(onion, 4, 0, 0).a).toBeGreaterThan(0); // prev frame
    expect(getPixel(onion, 4, 2, 0).a).toBeGreaterThan(0); // next +1
    expect(getPixel(onion, 4, 3, 0).a).toBeGreaterThan(0); // next +2
    expect(getPixel(onion, 4, 2, 0).a).toBeGreaterThan(getPixel(onion, 4, 3, 0).a); // falloff
  });
});

describe('color and transform adjustments', () => {
  it('adjustHsl shifts hue and saturation without touching transparent pixels', () => {
    const buf = createEmptyBuffer(2, 1);
    setPixel(buf, 2, 0, 0, 255, 0, 0, 255); // red -> +120 deg -> green
    const out = adjustHsl(buf, 2, 1, 120, 0, 0);
    expect(getPixel(out, 2, 0, 0)).toEqual({ r: 0, g: 255, b: 0, a: 255 });
    expect(getPixel(out, 2, 1, 0).a).toBe(0);
  });

  it('adjustBrightnessContrast adjusts visible pixels and clamps values', () => {
    const buf = createEmptyBuffer(2, 1);
    setPixel(buf, 2, 0, 0, 100, 100, 100, 200);
    const brighter = adjustBrightnessContrast(buf, 2, 1, 30, 0);
    expect(getPixel(brighter, 2, 0, 0).r).toBeGreaterThan(150);
    expect(getPixel(brighter, 2, 0, 0).a).toBe(200);

    const contrasted = adjustBrightnessContrast(buf, 2, 1, 0, 50);
    expect(getPixel(contrasted, 2, 0, 0).r).toBeLessThan(100);
  });

  it('invertBuffer, grayscaleBuffer, and remapBufferToPalette respect masks and alpha', () => {
    const buf = createEmptyBuffer(2, 1);
    setPixel(buf, 2, 0, 0, 250, 20, 20, 255);
    setPixel(buf, 2, 1, 0, 10, 200, 10, 255);
    const mask = new Uint8Array([1, 0]);

    const inv = invertBuffer(buf, 2, 1, mask);
    expect(getPixel(inv, 2, 0, 0)).toEqual({ r: 5, g: 235, b: 235, a: 255 });
    expect(getPixel(inv, 2, 1, 0)).toEqual({ r: 10, g: 200, b: 10, a: 255 });

    const gray = grayscaleBuffer(buf, 2, 1);
    const g0 = getPixel(gray, 2, 0, 0);
    expect(g0.r).toBe(g0.g);
    expect(g0.g).toBe(g0.b);

    const remapped = remapBufferToPalette(buf, 2, 1, ['#ff0000', '#00ff00']);
    expect(getPixel(remapped, 2, 0, 0)).toEqual({ r: 255, g: 0, b: 0, a: 255 });
    expect(getPixel(remapped, 2, 1, 0)).toEqual({ r: 0, g: 255, b: 0, a: 255 });
  });

  it('rotateBufferArbitrary keeps crisp nearest-neighbor alpha', () => {
    const buf = createEmptyBuffer(3, 3);
    setPixel(buf, 3, 1, 0, 255, 0, 0, 255);
    expect(rotateBufferArbitrary(buf, 3, 3, 0)).toEqual(buf);

    const rot90 = rotateBufferArbitrary(buf, 3, 3, 90);
    expect(getPixel(rot90, 3, 2, 1)).toEqual({ r: 255, g: 0, b: 0, a: 255 });

    const rot180 = rotateBufferArbitrary(buf, 3, 3, 180);
    expect(getPixel(rot180, 3, 1, 2)).toEqual({ r: 255, g: 0, b: 0, a: 255 });
  });
});

describe('auto-crop and sprite sheet slicer', () => {
  it('autoCropProject trims transparent borders and returns null when empty or tight', () => {
    const empty = makeTestProject(6, 6);
    expect(computeProjectContentBounds(empty)).toBeNull();
    expect(autoCropProject(empty)).toBeNull();

    const buf = createEmptyBuffer(6, 6);
    setPixel(buf, 6, 2, 1, 255, 0, 0, 255);
    setPixel(buf, 6, 4, 3, 0, 255, 0, 255);
    empty.cels[celKey('l1', 'f1')] = buf;

    const cropped = autoCropProject(empty);
    expect(cropped).not.toBeNull();
    expect(cropped!.width).toBe(3);
    expect(cropped!.height).toBe(3);
    expect(getPixel(cropped!.cels[celKey('l1', 'f1')], 3, 0, 0)).toEqual({ r: 255, g: 0, b: 0, a: 255 });
    expect(getPixel(cropped!.cels[celKey('l1', 'f1')], 3, 2, 2)).toEqual({ r: 0, g: 255, b: 0, a: 255 });
    expect(autoCropProject(cropped!)).toBeNull();
  });

  it('sliceSpriteSheetFrames slices with margins, spacing, and skipEmpty', () => {
    // Sheet 11x4: margin 1, spacing 1, three 2x2 cells at x=1, 4, 7; cell 2 empty
    const sheet = createEmptyBuffer(11, 4);
    setPixel(sheet, 11, 1, 1, 255, 0, 0, 255);
    setPixel(sheet, 11, 7, 1, 0, 0, 255, 255);

    const all = sliceSpriteSheetFrames(sheet, 11, 4, {
      cellWidth: 2,
      cellHeight: 2,
      marginX: 1,
      marginY: 1,
      spacingX: 1,
      spacingY: 0,
      skipEmpty: false,
    });
    expect(all).toHaveLength(3);
    expect(getPixel(all[0], 2, 0, 0)).toEqual({ r: 255, g: 0, b: 0, a: 255 });
    expect(getPixel(all[2], 2, 0, 0)).toEqual({ r: 0, g: 0, b: 255, a: 255 });

    const nonEmpty = sliceSpriteSheetFrames(sheet, 11, 4, {
      cellWidth: 2,
      cellHeight: 2,
      marginX: 1,
      marginY: 1,
      spacingX: 1,
      spacingY: 0,
      skipEmpty: true,
    });
    expect(nonEmpty).toHaveLength(2);
  });
});

describe('selection masks and blendMode persistence', () => {
  it('supports ellipseMask, polygonMask, combineMasks, and invertMask', () => {
    const ell = ellipseMask(1, 1, 5, 5, 7, 7);
    expect(ell[3 * 7 + 3]).toBe(1); // center inside
    expect(ell[1 * 7 + 1]).toBe(0); // corner outside

    const diamond = polygonMask(
      [
        { x: 3, y: 1 },
        { x: 5, y: 3 },
        { x: 3, y: 5 },
        { x: 1, y: 3 },
      ],
      7,
      7,
    );
    expect(diamond[3 * 7 + 3]).toBe(1);
    expect(diamond[0]).toBe(0);

    const a = new Uint8Array([1, 1, 0, 0]);
    const b = new Uint8Array([0, 1, 1, 0]);
    expect([...combineMasks(a, b, 'replace', 2, 2)]).toEqual([0, 1, 1, 0]);
    expect([...combineMasks(a, b, 'add', 2, 2)]).toEqual([1, 1, 1, 0]);
    expect([...combineMasks(a, b, 'subtract', 2, 2)]).toEqual([1, 0, 0, 0]);
    expect([...invertMask(a, 2, 2)]).toEqual([0, 0, 1, 1]);
  });

  it('round-trips valid layer blendMode and ignores invalid values', () => {
    const p = makeTestProject(2, 2);
    const json = JSON.stringify(serializeProject(p));
    const hydrated = validateProjectJsonText(json);
    expect(hydrated.ok).toBe(true);
    if (!hydrated.ok) return;
    expect(hydrated.data.layers[1].blendMode).toBe('multiply');
    expect(hydrated.data.layers[0].blendMode).toBeUndefined();

    const tampered = json.replace('"multiply"', '"invalid-mode"');
    const safe = validateProjectJsonText(tampered);
    expect(safe.ok).toBe(true);
    if (!safe.ok) return;
    expect(safe.data.layers[1].blendMode).toBeUndefined();
  });
});
