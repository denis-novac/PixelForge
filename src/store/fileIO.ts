import type { Project } from '../types/pixel';
import { parseGplPalette, parseHexPalette, rgbaToHex } from '../utils/color';
import { MAX_PALETTE_COLORS, MAX_PALETTE_FILE_BYTES, MAX_PROJECT_FILE_BYTES } from '../utils/constants';
import { downloadBlob, sanitizeFilename } from '../utils/sanitize';
import {
  serializeProject,
  validateImageDimensions,
  validateImageFile,
  validateProjectJsonText,
} from '../utils/validation';

interface FilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle>;
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle[]>;
}

/**
 * Saves a project to disk via the File System Access API when supported,
 * overwriting the existing handle directly when provided.
 * Falls back cleanly to a Blob download otherwise.
 */
export async function saveProjectToFile(
  project: Project,
  existingHandle: FileSystemFileHandle | null,
  saveAs = false,
): Promise<{ ok: true; handle: FileSystemFileHandle | null; method: 'fsa' | 'download' } | { ok: false; error: string }> {
  const jsonText = JSON.stringify(serializeProject(project));
  const blob = new Blob([jsonText], { type: 'application/json' });
  const suggestedStem = sanitizeFilename(project.name, 'sprite');
  const win = window as FilePickerWindow;

  if (typeof win.showSaveFilePicker === 'function') {
    try {
      let handle = saveAs ? null : existingHandle;
      if (!handle) {
        handle = await win.showSaveFilePicker({
          suggestedName: `${suggestedStem}.pxproj.json`,
          types: [
            {
              description: 'PixelForge Project',
              accept: { 'application/json': ['.json', '.pxproj.json'] },
            },
          ],
        });
      }
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { ok: true, handle, method: 'fsa' };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, error: 'Save cancelled.' };
      }
      // Fall through to Blob download if FSA write fails in restricted iframe contexts.
    }
  }

  downloadBlob(blob, `${suggestedStem}.pxproj`, 'json');
  return { ok: true, handle: null, method: 'download' };
}

/**
 * Opens a local `.pxproj.json` project file using the File System Access API
 * or a standard file input fallback.
 */
export function openProjectFileDialog(): Promise<
  | { ok: true; project: Project; handle: FileSystemFileHandle | null }
  | { ok: false; error: string; cancelled?: boolean }
> {
  const win = window as FilePickerWindow;

  if (typeof win.showOpenFilePicker === 'function') {
    return win
      .showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'PixelForge Project',
            accept: { 'application/json': ['.json'] },
          },
        ],
      })
      .then(async ([handle]) => {
        const file = await handle.getFile();
        if (file.size > MAX_PROJECT_FILE_BYTES) {
          return { ok: false as const, error: 'Project file exceeds the 20 MB limit.' };
        }
        const text = await file.text();
        const result = validateProjectJsonText(text);
        if (!result.ok) return { ok: false as const, error: result.error };
        return { ok: true as const, project: result.data, handle };
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { ok: false as const, error: 'Cancelled.', cancelled: true };
        }
        return pickProjectViaInput();
      });
  }

  return pickProjectViaInput();
}

function pickProjectViaInput(): Promise<
  | { ok: true; project: Project; handle: FileSystemFileHandle | null }
  | { ok: false; error: string; cancelled?: boolean }
> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ ok: false, error: 'Cancelled.', cancelled: true });
        return;
      }
      if (file.size > MAX_PROJECT_FILE_BYTES) {
        resolve({ ok: false, error: 'Project file exceeds the 20 MB limit.' });
        return;
      }
      try {
        const text = await file.text();
        const result = validateProjectJsonText(text);
        if (!result.ok) {
          resolve({ ok: false, error: result.error });
          return;
        }
        resolve({ ok: true, project: result.data, handle: null });
      } catch {
        resolve({ ok: false, error: 'Could not read project file.' });
      }
    };
    input.click();
  });
}

/**
 * Prompts the user to select a PNG, JPG, or WebP image and decodes its pixel buffer safely.
 */
export function pickAndDecodeImageFile(): Promise<
  | { ok: true; width: number; height: number; pixels: Uint8ClampedArray; name: string }
  | { ok: false; error: string; cancelled?: boolean }
> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ ok: false, error: 'Cancelled.', cancelled: true });
        return;
      }
      const validFile = validateImageFile(file);
      if (!validFile.ok) {
        resolve({ ok: false, error: validFile.error });
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const el = new Image();
          el.onload = () => res(el);
          el.onerror = () => rej(new Error('Invalid or corrupted image file.'));
          el.src = objectUrl;
        });

        const dimCheck = validateImageDimensions(img.naturalWidth, img.naturalHeight);
        if (!dimCheck.ok) {
          resolve({ ok: false, error: dimCheck.error });
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = dimCheck.data.w;
        canvas.height = dimCheck.data.h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ ok: false, error: 'Could not create canvas context.' });
          return;
        }
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, dimCheck.data.w, dimCheck.data.h);
        const stem = file.name.replace(/\.[^.]+$/, '');
        resolve({
          ok: true,
          width: dimCheck.data.w,
          height: dimCheck.data.h,
          pixels: new Uint8ClampedArray(imageData.data),
          name: stem || 'Imported Sprite',
        });
      } catch (err) {
        resolve({ ok: false, error: err instanceof Error ? err.message : 'Failed to decode image.' });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    input.click();
  });
}

/**
 * Prompts the user to import a palette file (.hex, .gpl, or .png swatch image).
 */
export function pickAndParsePaletteFile(): Promise<
  | { ok: true; colors: string[]; name: string }
  | { ok: false; error: string; cancelled?: boolean }
> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.hex,.gpl,.png,image/png,text/plain';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ ok: false, error: 'Cancelled.', cancelled: true });
        return;
      }
      if (file.size === 0 || file.size > MAX_PALETTE_FILE_BYTES) {
        resolve({ ok: false, error: 'Palette file must be non-empty and under 2 MB.' });
        return;
      }
      const lower = file.name.toLowerCase();

      if (lower.endsWith('.png') || file.type === 'image/png') {
        const objectUrl = URL.createObjectURL(file);
        try {
          const img = await new Promise<HTMLImageElement>((res, rej) => {
            const el = new Image();
            el.onload = () => res(el);
            el.onerror = () => rej(new Error('Could not read PNG palette.'));
            el.src = objectUrl;
          });
          const dimCheck = validateImageDimensions(img.naturalWidth, img.naturalHeight);
          if (!dimCheck.ok) {
            resolve({ ok: false, error: dimCheck.error });
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = dimCheck.data.w;
          canvas.height = dimCheck.data.h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ ok: false, error: 'Could not read image data.' });
            return;
          }
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, dimCheck.data.w, dimCheck.data.h).data;
          const seen = new Set<string>();
          const colors: string[] = [];
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 128) continue;
            const hex = rgbaToHex(data[i], data[i + 1], data[i + 2]);
            if (!seen.has(hex)) {
              seen.add(hex);
              colors.push(hex);
              if (colors.length >= MAX_PALETTE_COLORS) break;
            }
          }
          if (colors.length === 0) {
            resolve({ ok: false, error: 'No opaque colors found in PNG.' });
            return;
          }
          resolve({ ok: true, colors, name: file.name });
        } catch (err) {
          resolve({ ok: false, error: err instanceof Error ? err.message : 'Failed to import PNG palette.' });
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
        return;
      }

      try {
        const text = await file.text();
        const colors = lower.endsWith('.gpl') || text.startsWith('GIMP Palette')
          ? parseGplPalette(text, MAX_PALETTE_COLORS)
          : parseHexPalette(text, MAX_PALETTE_COLORS);
        if (colors.length === 0) {
          resolve({ ok: false, error: 'No valid colors found in palette file.' });
          return;
        }
        resolve({ ok: true, colors, name: file.name });
      } catch {
        resolve({ ok: false, error: 'Failed to read palette file.' });
      }
    };
    input.click();
  });
}
