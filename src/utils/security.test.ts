import { describe, expect, it } from 'vitest';
import { bytesToBase64 } from './base64';
import { parseGplPalette, parseHexPalette } from './color';
import { sanitizeFilename, sanitizeLabel } from './sanitize';
import { hasDangerousKeys, validateProjectJsonText } from './validation';

function makeValidProjectJson(overrides: Record<string, unknown> = {}) {
  const buf = new Uint8ClampedArray(2 * 2 * 4);
  buf[0] = 255;
  buf[3] = 255;
  return JSON.stringify({
    format: 'pixelforge-project',
    version: 1,
    id: 'proj_test123',
    name: 'Test Sprite',
    width: 2,
    height: 2,
    layers: [{ id: 'layer_1', name: 'Base', visible: true, locked: false, opacity: 255 }],
    frames: [{ id: 'frame_1', durationMs: 120 }],
    cels: { 'layer_1:frame_1': bytesToBase64(buf) },
    tags: [{ id: 'tag_1', name: 'idle', from: 0, to: 0, color: '#f59e0b' }],
    palette: ['#f59e0b', '#10b981'],
    updatedAt: 1700000000000,
    ...overrides,
  });
}

describe('validation and prototype-pollution defense', () => {
  it('accepts a valid .pxproj.json payload', () => {
    const res = validateProjectJsonText(makeValidProjectJson());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.width).toBe(2);
      expect(res.data.layers[0].name).toBe('Base');
      expect(res.data.cels['layer_1:frame_1'][0]).toBe(255);
    }
  });

  it('rejects __proto__, constructor, and prototype pollution keys', () => {
    const badProto = '{"format":"pixelforge-project","version":1,"__proto__":{"polluted":true}}';
    expect(validateProjectJsonText(badProto).ok).toBe(false);

    const badCtor = '{"format":"pixelforge-project","version":1,"constructor":{"prototype":{"x":1}}}';
    expect(validateProjectJsonText(badCtor).ok).toBe(false);

    expect(hasDangerousKeys(JSON.parse('{"nested":{"__proto__":{}}}'))).toBe(true);
    expect(hasDangerousKeys({ safe: [1, 2, { ok: true }] })).toBe(false);
  });

  it('rejects out-of-range canvas dimensions', () => {
    expect(validateProjectJsonText(makeValidProjectJson({ width: 9999 })).ok).toBe(false);
    expect(validateProjectJsonText(makeValidProjectJson({ height: 0 })).ok).toBe(false);
    expect(validateProjectJsonText(makeValidProjectJson({ width: 12.5 })).ok).toBe(false);
  });

  it('rejects corrupted cel base64 length mismatch', () => {
    const res = validateProjectJsonText(makeValidProjectJson({ cels: { 'layer_1:frame_1': 'AAAA' } }));
    expect(res.ok).toBe(false);
  });
});

describe('sanitizeFilename and sanitizeLabel', () => {
  it('strips path traversal, quotes, and reserved symbols', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('etc_passwd');
    expect(sanitizeFilename('hero"<>:|?*.png')).toBe('hero_.png');
    expect(sanitizeFilename('   CON   ')).toBe('sprite');
  });

  it('caps filename length safely', () => {
    const long = 'a'.repeat(200);
    expect(sanitizeFilename(long).length).toBeLessThanOrEqual(64);
  });

  it('removes control characters from labels', () => {
    expect(sanitizeLabel('My\u0000Hero\n  Name')).toBe('MyHero Name');
    expect(sanitizeLabel('   ', 'Fallback')).toBe('Fallback');
  });
});

describe('palette parsers', () => {
  it('parses .hex palettes cleanly', () => {
    const colors = parseHexPalette('; comment\n#ff0044\n10b981\nfff\n');
    expect(colors).toEqual(['#ff0044', '#10b981', '#ffffff']);
  });

  it('parses GIMP .gpl palettes cleanly', () => {
    const gpl = 'GIMP Palette\nName: Demo\nColumns: 4\n#\n255   0 128\tRose\n 16 185 129\tEmerald\n';
    expect(parseGplPalette(gpl)).toEqual(['#ff0080', '#10b981']);
  });
});
