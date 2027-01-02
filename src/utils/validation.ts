import type { AnimationTag, BlendMode, Frame, Layer, Project, ProjectSerialized } from '../types/pixel';
import { bytesToBase64, base64ToBytes } from './base64';
import { normalizeHex } from './color';
import {
  BUILTIN_PALETTES,
  MAX_CANVAS_SIZE,
  MAX_FRAMES,
  MAX_IMAGE_FILE_BYTES,
  MAX_IMAGE_IMPORT_DIM,
  MAX_LAYERS,
  MAX_PALETTE_COLORS,
  MAX_PROJECT_FILE_BYTES,
  MAX_TAGS,
  MIN_CANVAS_SIZE,
} from './constants';
import { createId, sanitizeLabel } from './sanitize';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const ALLOWED_BLEND_MODES = new Set<BlendMode>([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'add',
  'darken',
  'lighten',
]);

export interface ValidationResult<T> {
  ok: true;
  data: T;
}

export interface ValidationError {
  ok: false;
  error: string;
}

export type ParseResult<T> = ValidationResult<T> | ValidationError;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively checks an untrusted parsed JSON value for prototype-pollution keys
 * before any property access is performed.
 */
export function hasDangerousKeys(value: unknown, depth = 0): boolean {
  if (depth > 12) return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasDangerousKeys(item, depth + 1)) return true;
    }
    return false;
  }
  if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        return true;
      }
      if (hasDangerousKeys((value as Record<string, unknown>)[key], depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

function isSafeIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= min && value <= max;
}

function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_RE.test(value) && !FORBIDDEN_KEYS.has(value);
}

/**
 * Safely parses JSON text and rejects prototype-pollution keys immediately via reviver + tree walk.
 */
export function safeJsonParse(rawText: string, maxBytes = MAX_PROJECT_FILE_BYTES): ParseResult<unknown> {
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'File content is not text.' };
  }
  if (rawText.length > maxBytes) {
    return { ok: false, error: `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB safety limit.` };
  }
  let polluted = false;
  try {
    const parsed: unknown = JSON.parse(rawText, (key, value: unknown) => {
      if (FORBIDDEN_KEYS.has(key)) {
        polluted = true;
        return undefined;
      }
      return value;
    });
    if (polluted || hasDangerousKeys(parsed)) {
      return { ok: false, error: 'Rejected file containing unsafe object keys.' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }
}

/**
 * Validates an untrusted serialized project object and hydrates it into a clean Project.
 */
export function validateAndHydrateProject(raw: unknown): ParseResult<Project> {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Project root must be an object.' };
  }
  if (hasDangerousKeys(raw)) {
    return { ok: false, error: 'Project contains disallowed object keys.' };
  }
  if (raw.format !== 'pixelforge-project' || raw.version !== 1) {
    return { ok: false, error: 'Unsupported project format or version.' };
  }

  const width = raw.width;
  const height = raw.height;
  if (!isSafeIntInRange(width, MIN_CANVAS_SIZE, MAX_CANVAS_SIZE)) {
    return { ok: false, error: `Canvas width must be an integer between ${MIN_CANVAS_SIZE} and ${MAX_CANVAS_SIZE}.` };
  }
  if (!isSafeIntInRange(height, MIN_CANVAS_SIZE, MAX_CANVAS_SIZE)) {
    return { ok: false, error: `Canvas height must be an integer between ${MIN_CANVAS_SIZE} and ${MAX_CANVAS_SIZE}.` };
  }

  const id = isSafeId(raw.id) ? raw.id : createId('proj');
  const name = typeof raw.name === 'string' ? sanitizeLabel(raw.name, 'Untitled Sprite') : 'Untitled Sprite';
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt >= 0
      ? raw.updatedAt
      : Date.now();

  if (!Array.isArray(raw.layers) || raw.layers.length < 1 || raw.layers.length > MAX_LAYERS) {
    return { ok: false, error: `Project must contain between 1 and ${MAX_LAYERS} layers.` };
  }
  const layers: Layer[] = [];
  const layerIds = new Set<string>();
  for (const item of raw.layers) {
    if (!isPlainObject(item) || !isSafeId(item.id) || layerIds.has(item.id)) {
      return { ok: false, error: 'Invalid or duplicate layer entry.' };
    }
    if (typeof item.name !== 'string' || typeof item.visible !== 'boolean' || typeof item.locked !== 'boolean') {
      return { ok: false, error: 'Layer fields have invalid types.' };
    }
    if (!isSafeIntInRange(item.opacity, 0, 255)) {
      return { ok: false, error: 'Layer opacity must be an integer between 0 and 255.' };
    }
    layerIds.add(item.id);
    const blendMode =
      typeof item.blendMode === 'string' && ALLOWED_BLEND_MODES.has(item.blendMode as BlendMode)
        ? (item.blendMode as BlendMode)
        : undefined;
    layers.push({
      id: item.id,
      name: sanitizeLabel(item.name, 'Layer'),
      visible: item.visible,
      locked: item.locked,
      opacity: item.opacity,
      ...(typeof item.linked === 'boolean' ? { linked: item.linked } : {}),
      ...(blendMode && blendMode !== 'normal' ? { blendMode } : {}),
    });
  }

  if (!Array.isArray(raw.frames) || raw.frames.length < 1 || raw.frames.length > MAX_FRAMES) {
    return { ok: false, error: `Project must contain between 1 and ${MAX_FRAMES} frames.` };
  }
  const frames: Frame[] = [];
  const frameIds = new Set<string>();
  for (const item of raw.frames) {
    if (!isPlainObject(item) || !isSafeId(item.id) || frameIds.has(item.id)) {
      return { ok: false, error: 'Invalid or duplicate frame entry.' };
    }
    if (!isSafeIntInRange(item.durationMs, 10, 60000)) {
      return { ok: false, error: 'Frame duration must be an integer between 10 and 60000 ms.' };
    }
    frameIds.add(item.id);
    frames.push({
      id: item.id,
      durationMs: item.durationMs,
    });
  }

  const tags: AnimationTag[] = [];
  if (raw.tags !== undefined) {
    if (!Array.isArray(raw.tags) || raw.tags.length > MAX_TAGS) {
      return { ok: false, error: `Project may contain at most ${MAX_TAGS} animation tags.` };
    }
    const tagIds = new Set<string>();
    for (const item of raw.tags) {
      if (!isPlainObject(item) || !isSafeId(item.id) || tagIds.has(item.id)) {
        return { ok: false, error: 'Invalid animation tag entry.' };
      }
      if (typeof item.name !== 'string' || typeof item.color !== 'string') {
        return { ok: false, error: 'Tag fields have invalid types.' };
      }
      const normColor = normalizeHex(item.color);
      if (!normColor) {
        return { ok: false, error: 'Tag color must be a valid hex string.' };
      }
      if (!isSafeIntInRange(item.from, 0, frames.length - 1) || !isSafeIntInRange(item.to, item.from, frames.length - 1)) {
        return { ok: false, error: 'Tag frame range is out of bounds.' };
      }
      tagIds.add(item.id);
      tags.push({
        id: item.id,
        name: sanitizeLabel(item.name, 'tag'),
        from: item.from,
        to: item.to,
        color: normColor,
      });
    }
  }

  let palette: string[] = [];
  if (Array.isArray(raw.palette) && raw.palette.length <= MAX_PALETTE_COLORS) {
    const seen = new Set<string>();
    for (const c of raw.palette) {
      if (typeof c !== 'string') continue;
      const norm = normalizeHex(c);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        palette.push(norm);
      }
    }
  }
  if (palette.length === 0) {
    palette = [...BUILTIN_PALETTES[0].colors];
  }

  if (!isPlainObject(raw.cels)) {
    return { ok: false, error: 'Project cels must be an object map.' };
  }
  const expectedLen = width * height * 4;
  const cels: Record<string, Uint8ClampedArray> = Object.create(null) as Record<string, Uint8ClampedArray>;
  const maxCels = layers.length * frames.length;
  const celEntries = Object.entries(raw.cels);
  if (celEntries.length > maxCels) {
    return { ok: false, error: 'Project contains more cel entries than layers × frames.' };
  }

  for (const [key, value] of celEntries) {
    const parts = key.split(':');
    if (parts.length !== 2) {
      return { ok: false, error: 'Malformed cel key.' };
    }
    const [layerId, frameId] = parts;
    if (!layerIds.has(layerId) || !frameIds.has(frameId)) {
      continue; // Ignore orphan keys safely.
    }
    if (typeof value !== 'string') {
      return { ok: false, error: 'Cel data must be encoded as a base64 string.' };
    }
    try {
      cels[key] = base64ToBytes(value, expectedLen);
    } catch {
      return { ok: false, error: 'Corrupted pixel data detected in project file.' };
    }
  }

  return {
    ok: true,
    data: {
      id,
      name,
      width,
      height,
      layers,
      frames,
      cels,
      tags,
      palette,
      updatedAt,
    },
  };
}

export function serializeProject(project: Project): ProjectSerialized {
  const cels: Record<string, string> = {};
  for (const [key, buf] of Object.entries(project.cels)) {
    // Skip completely empty buffers to keep saved files compact.
    let hasPixel = false;
    for (let i = 3; i < buf.length; i += 4) {
      if (buf[i] > 0) {
        hasPixel = true;
        break;
      }
    }
    if (hasPixel) {
      cels[key] = bytesToBase64(buf);
    }
  }
  return {
    format: 'pixelforge-project',
    version: 1,
    id: project.id,
    name: sanitizeLabel(project.name, 'Untitled Sprite'),
    width: project.width,
    height: project.height,
    layers: project.layers.map((l) => ({ ...l, name: sanitizeLabel(l.name, 'Layer') })),
    frames: project.frames.map((f) => ({ ...f })),
    cels,
    tags: project.tags.map((t) => ({ ...t, name: sanitizeLabel(t.name, 'tag') })),
    palette: [...project.palette],
    updatedAt: project.updatedAt,
  };
}

export function validateProjectJsonText(rawText: string): ParseResult<Project> {
  const jsonResult = safeJsonParse(rawText, MAX_PROJECT_FILE_BYTES);
  if (!jsonResult.ok) return jsonResult;
  return validateAndHydrateProject(jsonResult.data);
}

export function validateImageFile(file: File): ParseResult<File> {
  if (file.size === 0) {
    return { ok: false, error: 'Image file is empty.' };
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return { ok: false, error: `Image exceeds the ${Math.round(MAX_IMAGE_FILE_BYTES / (1024 * 1024))} MB limit.` };
  }
  const mimeOk = file.type ? ALLOWED_IMAGE_MIME.has(file.type.toLowerCase()) : false;
  const extOk = ALLOWED_IMAGE_EXT.test(file.name);
  if (!mimeOk && !extOk) {
    return { ok: false, error: 'Only PNG, JPEG, and WebP images are supported.' };
  }
  return { ok: true, data: file };
}

export function validateImageDimensions(width: number, height: number): ParseResult<{ w: number; h: number }> {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    return { ok: false, error: 'Invalid image dimensions.' };
  }
  if (width > MAX_IMAGE_IMPORT_DIM || height > MAX_IMAGE_IMPORT_DIM) {
    return {
      ok: false,
      error: `Image dimensions (${width}×${height}) exceed the ${MAX_IMAGE_IMPORT_DIM}px safety limit.`,
    };
  }
  return { ok: true, data: { w: Math.round(width), h: Math.round(height) } };
}
