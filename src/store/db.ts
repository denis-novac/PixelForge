import type { Project, ProjectSerialized, RecentProjectSummary } from '../types/pixel';
import { serializeProject, validateAndHydrateProject } from '../utils/validation';

const DB_NAME = 'pixelforge_local_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_META = 'meta';
const MAX_RECENT = 12;

interface StoredProjectRecord {
  id: string;
  serialized: ProjectSerialized;
  updatedAt: number;
  thumbnailDataUrl?: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser context.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

export async function saveProjectToDb(
  project: Project,
  thumbnailDataUrl?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const record: StoredProjectRecord = {
      id: project.id,
      serialized: serializeProject(project),
      updatedAt: project.updatedAt,
      thumbnailDataUrl,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([STORE_PROJECTS, STORE_META], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted.'));
      tx.objectStore(STORE_PROJECTS).put(record);
      tx.objectStore(STORE_META).put({ key: 'activeProjectId', value: project.id });
    });

    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'QuotaExceededError') {
      return { ok: false, error: 'Browser storage quota exceeded. Export a local backup file.' };
    }
    return { ok: false, error: 'Could not auto-save to browser storage.' };
  } finally {
    db?.close();
  }
}

export async function loadProjectFromDb(id: string): Promise<Project | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const record = await new Promise<StoredProjectRecord | undefined>((resolve, reject) => {
      const tx = db!.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!record || typeof record !== 'object' || !record.serialized) return null;
    // Always treat IndexedDB data as untrusted input.
    const validated = validateAndHydrateProject(record.serialized);
    if (!validated.ok) return null;
    return validated.data;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function getActiveProjectId(): Promise<string | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const result = await new Promise<{ key: string; value: unknown } | undefined>((resolve, reject) => {
      const tx = db!.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('activeProjectId');
      req.onsuccess = () => resolve(req.result as { key: string; value: unknown } | undefined);
      req.onerror = () => reject(req.error);
    });
    return typeof result?.value === 'string' ? result.value : null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function listRecentProjects(): Promise<RecentProjectSummary[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const all = await new Promise<StoredProjectRecord[]>((resolve, reject) => {
      const tx = db!.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as StoredProjectRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });

    const summaries: RecentProjectSummary[] = [];
    for (const rec of all) {
      if (!rec?.serialized || rec.serialized.format !== 'pixelforge-project') continue;
      summaries.push({
        id: rec.id,
        name: typeof rec.serialized.name === 'string' ? rec.serialized.name.slice(0, 80) : 'Untitled',
        width: Number(rec.serialized.width) || 32,
        height: Number(rec.serialized.height) || 32,
        frameCount: Array.isArray(rec.serialized.frames) ? rec.serialized.frames.length : 1,
        layerCount: Array.isArray(rec.serialized.layers) ? rec.serialized.layers.length : 1,
        updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : 0,
        thumbnailDataUrl:
          typeof rec.thumbnailDataUrl === 'string' && rec.thumbnailDataUrl.startsWith('data:image/png;base64,')
            ? rec.thumbnailDataUrl
            : undefined,
      });
    }

    return summaries.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_RECENT);
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_PROJECTS, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE_PROJECTS).delete(id);
    });
  } catch {
    // Ignore storage cleanup errors.
  } finally {
    db?.close();
  }
}

/**
 * Deletes all stored projects and metadata from IndexedDB and clears localStorage keys.
 */
export async function clearAllLocalData(): Promise<boolean> {
  try {
    try {
      window.localStorage.removeItem('pixelforge_prefs');
    } catch {
      // Ignore storage access restrictions.
    }
    if (typeof indexedDB === 'undefined') return true;
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      req.onblocked = () => resolve();
    });
    return true;
  } catch {
    return false;
  }
}
