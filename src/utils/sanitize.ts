import { MAX_FILENAME_LENGTH, MAX_LABEL_LENGTH } from './constants';

const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const INVALID_FILENAME_RE = /[<>:"/\\|?*`'"$;&!(){}[\]]+/g;

/**
 * Sanitizes a user-supplied filename stem for safe downloads across operating systems.
 * Strips path traversal sequences, quotes, reserved symbols, and control characters.
 */
export function sanitizeFilename(raw: string, fallback = 'sprite'): string {
  const stripped = raw
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\.{2,}/g, '_')
    .replace(/[/\\]+/g, '_')
    .replace(INVALID_FILENAME_RE, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._\-\s]+|[._\-\s]+$/g, '');

  const capped = stripped.slice(0, MAX_FILENAME_LENGTH).replace(/[._\-\s]+$/g, '');
  if (!capped || RESERVED_WIN_NAMES.test(capped)) {
    return fallback;
  }
  return capped;
}

/**
 * Sanitizes plain-text project, layer, or tag labels before storing or displaying.
 */
export function sanitizeLabel(raw: string, fallback = 'Untitled', maxLen = MAX_LABEL_LENGTH): string {
  const cleaned = raw
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

/**
 * Triggers a client-side file download from a Blob and immediately schedules URL revocation.
 */
export function downloadBlob(blob: Blob, filenameStem: string, extension: string): void {
  const safeStem = sanitizeFilename(filenameStem, 'pixelforge-export');
  const safeExt = extension.replace(/[^a-zA-Z0-9.]/g, '').replace(/^\.+/, '');
  const fullName = safeExt ? `${safeStem}.${safeExt}` : safeStem;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fullName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Defer revocation slightly so slow browsers finish starting the download stream.
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Generates a collision-resistant local ID without external dependencies.
 */
export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
