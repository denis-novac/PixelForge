import { useCallback, useEffect, useRef, useState } from 'react';
import {
  bufferToCanvas,
  cloneBuffer,
  cloneLayers,
  compositeFrame,
  computeMaskBounds,
  createEmptyBuffer,
  fillBufferSolid,
  flipBuffer,
  mergeBuffers,
  resizeBuffer,
  rotateBuffer90,
} from '../engine/compositor';
import { createStarterProject } from '../engine/starterSprite';
import {
  celKey,
  type AnimationTag,
  type BackgroundChoice,
  type HistoryEntry,
  type Layer,
  type LegalTab,
  type ModalId,
  type PixelClipboard,
  type PlaybackMode,
  type Project,
  type RecentProjectSummary,
  type SelectionMask,
  type ToolId,
  type ToolOptions,
  type ViewSettings,
} from '../types/pixel';
import { hexToRgba, normalizeHex } from '../utils/color';
import {
  BUILTIN_PALETTES,
  DEFAULT_TOOL_OPTIONS,
  DEFAULT_VIEW_SETTINGS,
  MAX_CANVAS_SIZE,
  MAX_FRAMES,
  MAX_HISTORY_STEPS,
  MAX_LAYERS,
  MAX_PALETTE_COLORS,
  TAG_COLORS,
} from '../utils/constants';
import { createId, sanitizeLabel } from '../utils/sanitize';
import {
  clearAllLocalData,
  deleteProjectFromDb,
  getActiveProjectId,
  listRecentProjects,
  loadProjectFromDb,
  saveProjectToDb,
} from './db';
import { openProjectFileDialog, pickAndDecodeImageFile, pickAndParsePaletteFile, saveProjectToFile } from './fileIO';

function deepCloneProject(p: Project): Project {
  const cels: Record<string, Uint8ClampedArray> = {};
  for (const [k, v] of Object.entries(p.cels)) {
    cels[k] = new Uint8ClampedArray(v);
  }
  return {
    ...p,
    layers: cloneLayers(p.layers),
    frames: p.frames.map((f) => ({ ...f })),
    cels,
    tags: p.tags.map((t) => ({ ...t })),
    palette: [...p.palette],
  };
}

function generateThumbnail(project: Project): string | undefined {
  try {
    const firstFrame = project.frames[0];
    if (!firstFrame) return undefined;
    const buf = compositeFrame(project, firstFrame.id);
    const src = bufferToCanvas(buf, project.width, project.height);
    const out = document.createElement('canvas');
    out.width = 48;
    out.height = 48;
    const ctx = out.getContext('2d');
    if (!ctx) return undefined;
    ctx.imageSmoothingEnabled = false;
    const scale = Math.min(48 / project.width, 48 / project.height);
    const dw = Math.max(1, Math.round(project.width * scale));
    const dh = Math.max(1, Math.round(project.height * scale));
    ctx.drawImage(src, Math.round((48 - dw) / 2), Math.round((48 - dh) / 2), dw, dh);
    return out.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export function useEditorStore() {
  const [project, setProject] = useState<Project>(() => createStarterProject());
  const projectRef = useRef<Project>(project);
  projectRef.current = project;

  const [activeLayerId, setActiveLayerId] = useState<string>('layer_knight');
  const [activeFrameId, setActiveFrameId] = useState<string>('frame_1');
  const [activeTool, setActiveTool] = useState<ToolId>('pencil');
  const [toolOptions, setToolOptions] = useState<ToolOptions>(DEFAULT_TOOL_OPTIONS);
  const [view, setView] = useState<ViewSettings>(DEFAULT_VIEW_SETTINGS);
  const [primaryColor, setPrimaryColor] = useState<string>('#feae34');
  const [secondaryColor, setSecondaryColor] = useState<string>('transparent');
  const [selection, setSelection] = useState<SelectionMask | null>(null);
  const [clipboard, setClipboard] = useState<PixelClipboard | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('loop');
  const pingPongDirRef = useRef<1 | -1>(1);

  const [dirty, setDirty] = useState<boolean>(false);
  const [autoSaveState, setAutoSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [recentProjects, setRecentProjects] = useState<RecentProjectSummary[]>([]);
  const [activeModal, setActiveModal] = useState<ModalId>(null);
  const [legalTab, setLegalTab] = useState<LegalTab>('terms');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [canvasRevision, setCanvasRevision] = useState<number>(0);

  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const undoStackRef = useRef<HistoryEntry[]>([]);
  const redoStackRef = useRef<HistoryEntry[]>([]);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });
  const toastTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
  }, []);

  const pushHistory = useCallback(
    (entry: HistoryEntry) => {
      undoStackRef.current.push(entry);
      if (undoStackRef.current.length > MAX_HISTORY_STEPS) {
        undoStackRef.current.shift();
      }
      redoStackRef.current = [];
      syncHistoryMeta();
    },
    [syncHistoryMeta],
  );

  const bumpRevision = useCallback(() => {
    setCanvasRevision((r) => r + 1);
    setDirty(true);
  }, []);

  // Load last active project from IndexedDB on boot.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const recent = await listRecentProjects();
      if (cancelled) return;
      setRecentProjects(recent);

      const lastId = await getActiveProjectId();
      if (lastId) {
        const loaded = await loadProjectFromDb(lastId);
        if (!cancelled && loaded) {
          setProject(loaded);
          setActiveLayerId(loaded.layers[Math.min(loaded.layers.length - 1, loaded.layers.length > 1 ? 1 : 0)].id);
          setActiveFrameId(loaded.frames[0].id);
          setDirty(false);
          setCanvasRevision((r) => r + 1);
          hydratedRef.current = true;
          return;
        }
      }
      hydratedRef.current = true;
      // Save initial starter project silently so it appears in Recents.
      const starter = projectRef.current;
      await saveProjectToDb(starter, generateThumbnail(starter));
      const updatedRecent = await listRecentProjects();
      if (!cancelled) setRecentProjects(updatedRecent);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced IndexedDB auto-save whenever project mutates.
  useEffect(() => {
    if (!hydratedRef.current || !dirty) return;
    setAutoSaveState('saving');
    const timer = window.setTimeout(async () => {
      const current = projectRef.current;
      current.updatedAt = Date.now();
      const res = await saveProjectToDb(current, generateThumbnail(current));
      if (res.ok) {
        setAutoSaveState('saved');
        setRecentProjects(await listRecentProjects());
      } else {
        setAutoSaveState('error');
        showToast(res.error, 'error');
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [canvasRevision, dirty, showToast]);

  // Animation playback loop using exact per-frame durations.
  useEffect(() => {
    if (!isPlaying || project.frames.length <= 1) return;
    const currentIdx = Math.max(
      0,
      project.frames.findIndex((f) => f.id === activeFrameId),
    );
    const delay = Math.max(20, project.frames[currentIdx]?.durationMs ?? 150);

    const timer = window.setTimeout(() => {
      const frames = projectRef.current.frames;
      if (frames.length <= 1) return;
      let nextIdx = currentIdx;
      if (playbackMode === 'pingpong') {
        nextIdx = currentIdx + pingPongDirRef.current;
        if (nextIdx >= frames.length) {
          pingPongDirRef.current = -1;
          nextIdx = Math.max(0, frames.length - 2);
        } else if (nextIdx < 0) {
          pingPongDirRef.current = 1;
          nextIdx = Math.min(frames.length - 1, 1);
        }
      } else {
        nextIdx = (currentIdx + 1) % frames.length;
      }
      setActiveFrameId(frames[nextIdx].id);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isPlaying, activeFrameId, project.frames, playbackMode]);

  const activeLayerIndex = project.layers.findIndex((l) => l.id === activeLayerId);
  const activeFrameIndex = project.frames.findIndex((f) => f.id === activeFrameId);
  const activeLayer = project.layers[activeLayerIndex] ?? project.layers[0];
  const activeFrame = project.frames[activeFrameIndex] ?? project.frames[0];

  /** Commits a completed pixel edit to the active (or specified) cel with undo diff. */
  const commitCelEdit = useCallback(
    (label: string, layerId: string, frameId: string, before: Uint8ClampedArray | null, after: Uint8ClampedArray) => {
      const key = celKey(layerId, frameId);
      const next = { ...projectRef.current };
      next.cels = { ...next.cels, [key]: after };
      next.updatedAt = Date.now();
      projectRef.current = next;
      setProject(next);
      pushHistory({
        label,
        kind: 'cels',
        celDiffs: [
          {
            key,
            before: before ? new Uint8ClampedArray(before) : null,
            after: new Uint8ClampedArray(after),
          },
        ],
      });
      bumpRevision();
    },
    [pushHistory, bumpRevision],
  );

  const commitStructural = useCallback(
    (label: string, mutator: (draft: Project) => { activeLayerId?: string; activeFrameId?: string } | void) => {
      const beforeProject = deepCloneProject(projectRef.current);
      const draft = deepCloneProject(projectRef.current);
      const patch = mutator(draft);
      draft.updatedAt = Date.now();

      const nextLayerId = patch?.activeLayerId ?? activeLayerId;
      const nextFrameId = patch?.activeFrameId ?? activeFrameId;

      pushHistory({
        label,
        kind: 'snapshot',
        beforeProject,
        afterProject: deepCloneProject(draft),
        beforeActiveLayerId: activeLayerId,
        afterActiveLayerId: nextLayerId,
        beforeActiveFrameId: activeFrameId,
        afterActiveFrameId: nextFrameId,
      });

      projectRef.current = draft;
      setProject(draft);
      setActiveLayerId(nextLayerId);
      setActiveFrameId(nextFrameId);
      bumpRevision();
    },
    [activeLayerId, activeFrameId, pushHistory, bumpRevision],
  );

  const undo = useCallback(() => {
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    redoStackRef.current.push(entry);
    syncHistoryMeta();

    if (entry.kind === 'cels' && entry.celDiffs) {
      const next = { ...projectRef.current, cels: { ...projectRef.current.cels } };
      for (const diff of entry.celDiffs) {
        if (diff.before) {
          next.cels[diff.key] = new Uint8ClampedArray(diff.before);
        } else {
          delete next.cels[diff.key];
        }
      }
      next.updatedAt = Date.now();
      projectRef.current = next;
      setProject(next);
      bumpRevision();
    } else if (entry.kind === 'snapshot' && entry.beforeProject) {
      const restored = deepCloneProject(entry.beforeProject);
      projectRef.current = restored;
      setProject(restored);
      if (entry.beforeActiveLayerId) setActiveLayerId(entry.beforeActiveLayerId);
      if (entry.beforeActiveFrameId) setActiveFrameId(entry.beforeActiveFrameId);
      setSelection(null);
      bumpRevision();
    }
  }, [syncHistoryMeta, bumpRevision]);

  const redo = useCallback(() => {
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    undoStackRef.current.push(entry);
    syncHistoryMeta();

    if (entry.kind === 'cels' && entry.celDiffs) {
      const next = { ...projectRef.current, cels: { ...projectRef.current.cels } };
      for (const diff of entry.celDiffs) {
        if (diff.after) {
          next.cels[diff.key] = new Uint8ClampedArray(diff.after);
        } else {
          delete next.cels[diff.key];
        }
      }
      next.updatedAt = Date.now();
      projectRef.current = next;
      setProject(next);
      bumpRevision();
    } else if (entry.kind === 'snapshot' && entry.afterProject) {
      const restored = deepCloneProject(entry.afterProject);
      projectRef.current = restored;
      setProject(restored);
      if (entry.afterActiveLayerId) setActiveLayerId(entry.afterActiveLayerId);
      if (entry.afterActiveFrameId) setActiveFrameId(entry.afterActiveFrameId);
      setSelection(null);
      bumpRevision();
    }
  }, [syncHistoryMeta, bumpRevision]);

  // Project lifecycle
  const replaceProject = useCallback(
    (next: Project, clearHandle = true) => {
      if (clearHandle) fileHandleRef.current = null;
      undoStackRef.current = [];
      redoStackRef.current = [];
      syncHistoryMeta();
      setIsPlaying(false);
      setSelection(null);
      projectRef.current = next;
      setProject(next);
      setActiveLayerId(next.layers[next.layers.length - 1].id);
      setActiveFrameId(next.frames[0].id);
      setDirty(false);
      setCanvasRevision((r) => r + 1);
      // Adjust initial zoom nicely for the canvas size.
      const suggestedZoom = Math.max(2, Math.min(20, Math.floor(420 / Math.max(next.width, next.height))));
      setView((v) => ({ ...v, zoom: suggestedZoom, panX: 0, panY: 0 }));
    },
    [syncHistoryMeta],
  );

  const createNewSprite = useCallback(
    (name: string, width: number, height: number, bg: BackgroundChoice) => {
      const w = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(width)));
      const h = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(height)));
      const layerId = createId('layer');
      const frameId = createId('frame');
      const cels: Record<string, Uint8ClampedArray> = {};
      if (bg === 'white') {
        cels[celKey(layerId, frameId)] = fillBufferSolid(w, h, { r: 255, g: 255, b: 255, a: 255 });
      } else if (bg === 'dark') {
        cels[celKey(layerId, frameId)] = fillBufferSolid(w, h, { r: 24, g: 20, b: 37, a: 255 });
      }
      const fresh: Project = {
        id: createId('proj'),
        name: sanitizeLabel(name, 'Untitled Sprite'),
        width: w,
        height: h,
        layers: [{ id: layerId, name: 'Layer 1', visible: true, locked: false, opacity: 255 }],
        frames: [{ id: frameId, durationMs: 120 }],
        cels,
        tags: [],
        palette: [...BUILTIN_PALETTES[0].colors],
        updatedAt: Date.now(),
      };
      replaceProject(fresh, true);
      setDirty(true);
      setActiveModal(null);
      showToast(`Created ${w}×${h} sprite`, 'success');
    },
    [replaceProject, showToast],
  );

  const renameProject = useCallback(
    (rawName: string) => {
      const clean = sanitizeLabel(rawName, 'Untitled Sprite');
      setProject((p) => {
        const next = { ...p, name: clean, updatedAt: Date.now() };
        projectRef.current = next;
        return next;
      });
      setDirty(true);
    },
    [],
  );

  const saveLocalFile = useCallback(
    async (saveAs = false) => {
      const res = await saveProjectToFile(projectRef.current, fileHandleRef.current, saveAs);
      if (res.ok) {
        fileHandleRef.current = res.handle;
        setDirty(false);
        showToast(res.method === 'fsa' ? 'Saved directly to local file' : 'Project backup downloaded', 'success');
      } else if (res.error !== 'Save cancelled.') {
        showToast(res.error, 'error');
      }
    },
    [showToast],
  );

  const openLocalFile = useCallback(async () => {
    const res = await openProjectFileDialog();
    if (res.ok) {
      replaceProject(res.project, false);
      fileHandleRef.current = res.handle;
      setDirty(true);
      setActiveModal(null);
      showToast(`Opened "${res.project.name}"`, 'success');
    } else if (!res.cancelled) {
      showToast(res.error, 'error');
    }
  }, [replaceProject, showToast]);

  const openRecentProject = useCallback(
    async (id: string) => {
      const loaded = await loadProjectFromDb(id);
      if (!loaded) {
        showToast('Could not load recent project.', 'error');
        return;
      }
      replaceProject(loaded, true);
      setActiveModal(null);
      showToast(`Loaded "${loaded.name}"`, 'success');
    },
    [replaceProject, showToast],
  );

  const deleteRecentProject = useCallback(
    async (id: string) => {
      await deleteProjectFromDb(id);
      setRecentProjects(await listRecentProjects());
      showToast('Removed from recent files', 'info');
    },
    [showToast],
  );

  const importImage = useCallback(
    async (asNewSprite: boolean) => {
      const res = await pickAndDecodeImageFile();
      if (!res.ok) {
        if (!res.cancelled) showToast(res.error, 'error');
        return;
      }

      if (asNewSprite) {
        const w = Math.min(MAX_CANVAS_SIZE, res.width);
        const h = Math.min(MAX_CANVAS_SIZE, res.height);
        const pixels =
          res.width !== w || res.height !== h
            ? resizeBuffer(res.pixels, res.width, res.height, w, h, 'center', true)
            : res.pixels;
        const layerId = createId('layer');
        const frameId = createId('frame');
        const imported: Project = {
          id: createId('proj'),
          name: sanitizeLabel(res.name, 'Imported Sprite'),
          width: w,
          height: h,
          layers: [{ id: layerId, name: 'Imported', visible: true, locked: false, opacity: 255 }],
          frames: [{ id: frameId, durationMs: 120 }],
          cels: { [celKey(layerId, frameId)]: pixels },
          tags: [],
          palette: [...projectRef.current.palette],
          updatedAt: Date.now(),
        };
        replaceProject(imported, true);
        setDirty(true);
        setActiveModal(null);
        showToast(`Imported ${w}×${h} image`, 'success');
      } else {
        const p = projectRef.current;
        if (p.layers.length >= MAX_LAYERS) {
          showToast(`Maximum ${MAX_LAYERS} layers reached.`, 'error');
          return;
        }
        const fit = resizeBuffer(res.pixels, res.width, res.height, p.width, p.height, 'center', false);
        const layerId = createId('layer');
        commitStructural('Import Image Layer', (draft) => {
          draft.layers.push({
            id: layerId,
            name: sanitizeLabel(res.name, 'Image'),
            visible: true,
            locked: false,
            opacity: 255,
          });
          draft.cels[celKey(layerId, activeFrameId)] = fit;
          return { activeLayerId: layerId };
        });
        showToast('Image imported as new layer', 'success');
      }
    },
    [activeFrameId, commitStructural, replaceProject, showToast],
  );

  // Layer operations
  const addLayer = useCallback(() => {
    if (projectRef.current.layers.length >= MAX_LAYERS) {
      showToast(`Maximum ${MAX_LAYERS} layers reached.`, 'error');
      return;
    }
    const id = createId('layer');
    commitStructural('Add Layer', (draft) => {
      draft.layers.push({
        id,
        name: `Layer ${draft.layers.length + 1}`,
        visible: true,
        locked: false,
        opacity: 255,
      });
      return { activeLayerId: id };
    });
  }, [commitStructural, showToast]);

  const duplicateLayer = useCallback(
    (layerId: string) => {
      if (projectRef.current.layers.length >= MAX_LAYERS) {
        showToast(`Maximum ${MAX_LAYERS} layers reached.`, 'error');
        return;
      }
      const newId = createId('layer');
      commitStructural('Duplicate Layer', (draft) => {
        const idx = draft.layers.findIndex((l) => l.id === layerId);
        if (idx === -1) return;
        const src = draft.layers[idx];
        const copy: Layer = { ...src, id: newId, name: sanitizeLabel(`${src.name} Copy`) };
        draft.layers.splice(idx + 1, 0, copy);
        for (const f of draft.frames) {
          const buf = draft.cels[celKey(src.id, f.id)];
          if (buf) draft.cels[celKey(newId, f.id)] = new Uint8ClampedArray(buf);
        }
        return { activeLayerId: newId };
      });
    },
    [commitStructural, showToast],
  );

  const deleteLayer = useCallback(
    (layerId: string) => {
      if (projectRef.current.layers.length <= 1) {
        showToast('A sprite must have at least one layer.', 'error');
        return;
      }
      commitStructural('Delete Layer', (draft) => {
        const idx = draft.layers.findIndex((l) => l.id === layerId);
        if (idx === -1) return;
        draft.layers.splice(idx, 1);
        for (const f of draft.frames) {
          delete draft.cels[celKey(layerId, f.id)];
        }
        const fallback = draft.layers[Math.max(0, idx - 1)].id;
        return { activeLayerId: fallback };
      });
    },
    [commitStructural, showToast],
  );

  const moveLayer = useCallback(
    (layerId: string, direction: 'up' | 'down') => {
      commitStructural('Reorder Layer', (draft) => {
        const idx = draft.layers.findIndex((l) => l.id === layerId);
        if (idx === -1) return;
        const target = direction === 'up' ? idx + 1 : idx - 1;
        if (target < 0 || target >= draft.layers.length) return;
        const [item] = draft.layers.splice(idx, 1);
        draft.layers.splice(target, 0, item);
      });
    },
    [commitStructural],
  );

  const mergeLayerDown = useCallback(
    (layerId: string) => {
      const idx = projectRef.current.layers.findIndex((l) => l.id === layerId);
      if (idx <= 0) {
        showToast('No layer below to merge into.', 'info');
        return;
      }
      commitStructural('Merge Down', (draft) => {
        const i = draft.layers.findIndex((l) => l.id === layerId);
        if (i <= 0) return;
        const top = draft.layers[i];
        const bottom = draft.layers[i - 1];
        for (const f of draft.frames) {
          const merged = mergeBuffers(
            draft.cels[celKey(bottom.id, f.id)],
            draft.cels[celKey(top.id, f.id)],
            draft.width,
            draft.height,
            top.opacity,
            bottom.opacity,
          );
          draft.cels[celKey(bottom.id, f.id)] = merged;
          delete draft.cels[celKey(top.id, f.id)];
        }
        bottom.opacity = 255;
        draft.layers.splice(i, 1);
        return { activeLayerId: bottom.id };
      });
    },
    [commitStructural, showToast],
  );

  const updateLayer = useCallback(
    (layerId: string, patch: Partial<Pick<Layer, 'name' | 'visible' | 'locked' | 'opacity'>>) => {
      setProject((p) => {
        const layers = p.layers.map((l) =>
          l.id === layerId
            ? {
                ...l,
                ...patch,
                name: patch.name !== undefined ? sanitizeLabel(patch.name, l.name) : l.name,
              }
            : l,
        );
        const next = { ...p, layers, updatedAt: Date.now() };
        projectRef.current = next;
        return next;
      });
      bumpRevision();
    },
    [bumpRevision],
  );

  // Frame operations
  const addFrame = useCallback(
    (duplicate = false) => {
      if (projectRef.current.frames.length >= MAX_FRAMES) {
        showToast(`Maximum ${MAX_FRAMES} frames reached.`, 'error');
        return;
      }
      const newId = createId('frame');
      commitStructural(duplicate ? 'Duplicate Frame' : 'Add Frame', (draft) => {
        const idx = Math.max(0, draft.frames.findIndex((f) => f.id === activeFrameId));
        const srcFrame = draft.frames[idx];
        draft.frames.splice(idx + 1, 0, { id: newId, durationMs: srcFrame?.durationMs ?? 120 });
        if (duplicate && srcFrame) {
          for (const l of draft.layers) {
            const buf = draft.cels[celKey(l.id, srcFrame.id)];
            if (buf) draft.cels[celKey(l.id, newId)] = new Uint8ClampedArray(buf);
          }
        }
        // Extend tags that cover the insertion point cleanly.
        for (const t of draft.tags) {
          if (t.from > idx) t.from += 1;
          if (t.to >= idx) t.to += 1;
        }
        return { activeFrameId: newId };
      });
    },
    [activeFrameId, commitStructural, showToast],
  );

  const deleteFrame = useCallback(
    (frameId: string) => {
      if (projectRef.current.frames.length <= 1) {
        showToast('A sprite must have at least one frame.', 'error');
        return;
      }
      commitStructural('Delete Frame', (draft) => {
        const idx = draft.frames.findIndex((f) => f.id === frameId);
        if (idx === -1) return;
        draft.frames.splice(idx, 1);
        for (const l of draft.layers) {
          delete draft.cels[celKey(l.id, frameId)];
        }
        // Adjust tags
        draft.tags = draft.tags
          .map((t) => {
            let from = t.from;
            let to = t.to;
            if (idx < from) {
              from -= 1;
              to -= 1;
            } else if (idx <= to) {
              to -= 1;
            }
            return { ...t, from, to };
          })
          .filter((t) => t.from <= t.to && t.from >= 0 && t.to < draft.frames.length);
        const fallback = draft.frames[Math.max(0, idx - 1)].id;
        return { activeFrameId: fallback };
      });
    },
    [commitStructural, showToast],
  );

  const moveFrame = useCallback(
    (frameId: string, direction: 'left' | 'right') => {
      commitStructural('Reorder Frame', (draft) => {
        const idx = draft.frames.findIndex((f) => f.id === frameId);
        if (idx === -1) return;
        const target = direction === 'left' ? idx - 1 : idx + 1;
        if (target < 0 || target >= draft.frames.length) return;
        const [item] = draft.frames.splice(idx, 1);
        draft.frames.splice(target, 0, item);
      });
    },
    [commitStructural],
  );

  const setFrameDuration = useCallback(
    (frameId: string, durationMs: number) => {
      const clamped = Math.max(10, Math.min(60000, Math.round(durationMs)));
      setProject((p) => {
        const frames = p.frames.map((f) => (f.id === frameId ? { ...f, durationMs: clamped } : f));
        const next = { ...p, frames, updatedAt: Date.now() };
        projectRef.current = next;
        return next;
      });
      bumpRevision();
    },
    [bumpRevision],
  );

  // Tags
  const addTag = useCallback(
    (name: string, from: number, to: number, color?: string) => {
      commitStructural('Add Tag', (draft) => {
        const safeFrom = Math.max(0, Math.min(draft.frames.length - 1, Math.round(from)));
        const safeTo = Math.max(safeFrom, Math.min(draft.frames.length - 1, Math.round(to)));
        const tag: AnimationTag = {
          id: createId('tag'),
          name: sanitizeLabel(name, 'anim'),
          from: safeFrom,
          to: safeTo,
          color: normalizeHex(color ?? TAG_COLORS[draft.tags.length % TAG_COLORS.length]) ?? '#f59e0b',
        };
        draft.tags.push(tag);
      });
    },
    [commitStructural],
  );

  const deleteTag = useCallback(
    (tagId: string) => {
      commitStructural('Delete Tag', (draft) => {
        draft.tags = draft.tags.filter((t) => t.id !== tagId);
      });
    },
    [commitStructural],
  );

  // Selection & Clipboard operations
  const clearSelection = useCallback(() => setSelection(null), []);

  const selectAll = useCallback(() => {
    const p = projectRef.current;
    const mask = new Uint8Array(p.width * p.height);
    mask.fill(1);
    setSelection({
      width: p.width,
      height: p.height,
      mask,
      bounds: { x: 0, y: 0, w: p.width, h: p.height },
    });
  }, []);

  const copySelection = useCallback(
    (cut = false) => {
      const p = projectRef.current;
      const layer = p.layers.find((l) => l.id === activeLayerId);
      if (!layer) return;
      const buf = p.cels[celKey(activeLayerId, activeFrameId)];
      if (!buf) {
        showToast('Active layer is empty.', 'info');
        return;
      }
      const mask = selection ? selection.mask : new Uint8Array(p.width * p.height).fill(1);
      const pixels = createEmptyBuffer(p.width, p.height);
      for (let i = 0; i < p.width * p.height; i++) {
        if (mask[i]) {
          const o = i * 4;
          pixels[o] = buf[o];
          pixels[o + 1] = buf[o + 1];
          pixels[o + 2] = buf[o + 2];
          pixels[o + 3] = buf[o + 3];
        }
      }
      setClipboard({ width: p.width, height: p.height, pixels, mask: new Uint8Array(mask) });

      if (cut && !layer.locked) {
        const after = cloneBuffer(buf, p.width, p.height);
        for (let i = 0; i < p.width * p.height; i++) {
          if (mask[i]) {
            const o = i * 4;
            after[o] = 0;
            after[o + 1] = 0;
            after[o + 2] = 0;
            after[o + 3] = 0;
          }
        }
        commitCelEdit('Cut Selection', activeLayerId, activeFrameId, buf, after);
        showToast('Cut to clipboard', 'info');
      } else {
        showToast('Copied to clipboard', 'info');
      }
    },
    [activeLayerId, activeFrameId, selection, commitCelEdit, showToast],
  );

  const pasteClipboard = useCallback(() => {
    if (!clipboard) {
      showToast('Clipboard is empty.', 'info');
      return;
    }
    const p = projectRef.current;
    const layer = p.layers.find((l) => l.id === activeLayerId);
    if (!layer || layer.locked) {
      showToast('Active layer is locked.', 'error');
      return;
    }
    const key = celKey(activeLayerId, activeFrameId);
    const before = p.cels[key] ? cloneBuffer(p.cels[key], p.width, p.height) : null;
    const after = cloneBuffer(before, p.width, p.height);
    const w = Math.min(p.width, clipboard.width);
    const h = Math.min(p.height, clipboard.height);
    const newMask = new Uint8Array(p.width * p.height);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const si = y * clipboard.width + x;
        if (!clipboard.mask[si]) continue;
        const di = y * p.width + x;
        const so = si * 4;
        const dO = di * 4;
        if (clipboard.pixels[so + 3] > 0) {
          after[dO] = clipboard.pixels[so];
          after[dO + 1] = clipboard.pixels[so + 1];
          after[dO + 2] = clipboard.pixels[so + 2];
          after[dO + 3] = clipboard.pixels[so + 3];
          newMask[di] = 1;
        }
      }
    }

    commitCelEdit('Paste', activeLayerId, activeFrameId, before, after);
    const bounds = computeMaskBounds(newMask, p.width, p.height);
    if (bounds) {
      setSelection({ width: p.width, height: p.height, mask: newMask, bounds });
    }
    showToast('Pasted from clipboard', 'success');
  }, [clipboard, activeLayerId, activeFrameId, commitCelEdit, showToast]);

  const deleteSelectionPixels = useCallback(() => {
    const p = projectRef.current;
    const layer = p.layers.find((l) => l.id === activeLayerId);
    if (!layer || layer.locked) return;
    const key = celKey(activeLayerId, activeFrameId);
    const before = p.cels[key];
    if (!before) return;
    const after = cloneBuffer(before, p.width, p.height);
    if (selection) {
      for (let i = 0; i < p.width * p.height; i++) {
        if (selection.mask[i]) {
          const o = i * 4;
          after[o] = 0;
          after[o + 1] = 0;
          after[o + 2] = 0;
          after[o + 3] = 0;
        }
      }
    } else {
      after.fill(0);
    }
    commitCelEdit('Clear Pixels', activeLayerId, activeFrameId, before, after);
  }, [activeLayerId, activeFrameId, selection, commitCelEdit]);

  // Transforms
  const flipSpriteOrLayer = useCallback(
    (axis: 'h' | 'v', scope: 'layer' | 'sprite') => {
      if (scope === 'layer') {
        const p = projectRef.current;
        const layer = p.layers.find((l) => l.id === activeLayerId);
        if (!layer || layer.locked) return;
        const before = p.cels[celKey(activeLayerId, activeFrameId)];
        if (!before) return;
        const after = flipBuffer(before, p.width, p.height, axis, selection);
        commitCelEdit(axis === 'h' ? 'Flip Horizontal' : 'Flip Vertical', activeLayerId, activeFrameId, before, after);
      } else {
        commitStructural(axis === 'h' ? 'Flip Sprite H' : 'Flip Sprite V', (draft) => {
          for (const [k, buf] of Object.entries(draft.cels)) {
            draft.cels[k] = flipBuffer(buf, draft.width, draft.height, axis, null);
          }
        });
      }
    },
    [activeLayerId, activeFrameId, selection, commitCelEdit, commitStructural],
  );

  const rotateSprite90 = useCallback(
    (dir: 'cw' | 'ccw') => {
      commitStructural(dir === 'cw' ? 'Rotate 90° CW' : 'Rotate 90° CCW', (draft) => {
        const oldW = draft.width;
        const oldH = draft.height;
        const nextCels: Record<string, Uint8ClampedArray> = {};
        for (const [k, buf] of Object.entries(draft.cels)) {
          nextCels[k] = rotateBuffer90(buf, oldW, oldH, dir).buffer;
        }
        draft.width = oldH;
        draft.height = oldW;
        draft.cels = nextCels;
      });
      setSelection(null);
    },
    [commitStructural],
  );

  const resizeSprite = useCallback(
    (newW: number, newH: number, mode: 'canvas' | 'scale', anchor: 'center' | 'topleft') => {
      const w = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(newW)));
      const h = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(newH)));
      commitStructural(mode === 'scale' ? 'Scale Sprite' : 'Resize Canvas', (draft) => {
        const nextCels: Record<string, Uint8ClampedArray> = {};
        for (const [k, buf] of Object.entries(draft.cels)) {
          nextCels[k] = resizeBuffer(buf, draft.width, draft.height, w, h, anchor, mode === 'scale');
        }
        draft.width = w;
        draft.height = h;
        draft.cels = nextCels;
      });
      setSelection(null);
      setActiveModal(null);
      showToast(`Sprite resized to ${w}×${h}`, 'success');
    },
    [commitStructural, showToast],
  );

  // Palette ops
  const addPaletteColor = useCallback(
    (hex: string) => {
      const norm = normalizeHex(hex);
      if (!norm) return;
      setProject((p) => {
        if (p.palette.includes(norm) || p.palette.length >= MAX_PALETTE_COLORS) return p;
        const next = { ...p, palette: [...p.palette, norm], updatedAt: Date.now() };
        projectRef.current = next;
        return next;
      });
      bumpRevision();
    },
    [bumpRevision],
  );

  const updatePaletteColor = useCallback(
    (index: number, hex: string) => {
      const norm = normalizeHex(hex);
      if (!norm) return;
      setProject((p) => {
        if (index < 0 || index >= p.palette.length) return p;
        const palette = [...p.palette];
        palette[index] = norm;
        const next = { ...p, palette, updatedAt: Date.now() };
        projectRef.current = next;
        return next;
      });
      bumpRevision();
    },
    [bumpRevision],
  );

  const removePaletteColor = useCallback(
    (index: number) => {
      setProject((p) => {
        if (p.palette.length <= 1 || index < 0 || index >= p.palette.length) return p;
        const palette = p.palette.filter((_, i) => i !== index);
        const next = { ...p, palette, updatedAt: Date.now() };
        projectRef.current = next;
        return next;
      });
      bumpRevision();
    },
    [bumpRevision],
  );

  const loadPalettePreset = useCallback(
    (presetId: string) => {
      const preset = BUILTIN_PALETTES.find((pl) => pl.id === presetId);
      if (!preset) return;
      setProject((p) => {
        const next = { ...p, palette: [...preset.colors], updatedAt: Date.now() };
        projectRef.current = next;
        return next;
      });
      bumpRevision();
      showToast(`Loaded ${preset.name} palette`, 'info');
    },
    [bumpRevision, showToast],
  );

  const importPaletteFile = useCallback(async () => {
    const res = await pickAndParsePaletteFile();
    if (!res.ok) {
      if (!res.cancelled) showToast(res.error, 'error');
      return;
    }
    setProject((p) => {
      const next = { ...p, palette: res.colors, updatedAt: Date.now() };
      projectRef.current = next;
      return next;
    });
    bumpRevision();
    showToast(`Imported ${res.colors.length} colors`, 'success');
  }, [bumpRevision, showToast]);

  const wipeAllLocalData = useCallback(async () => {
    const ok = await clearAllLocalData();
    if (ok) {
      setRecentProjects([]);
      const fresh = createStarterProject();
      replaceProject(fresh, true);
      setAutoSaveState('saved');
      showToast('All local browser data cleared.', 'success');
    } else {
      showToast('Failed to clear browser storage.', 'error');
    }
  }, [replaceProject, showToast]);

  const getPrimaryRgba = useCallback(
    () => (primaryColor === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : hexToRgba(primaryColor, toolOptions.opacity)),
    [primaryColor, toolOptions.opacity],
  );

  const getSecondaryRgba = useCallback(
    () =>
      secondaryColor === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : hexToRgba(secondaryColor, toolOptions.opacity),
    [secondaryColor, toolOptions.opacity],
  );

  return {
    project,
    projectRef,
    activeLayerId,
    setActiveLayerId,
    activeFrameId,
    setActiveFrameId,
    activeLayer,
    activeFrame,
    activeLayerIndex,
    activeFrameIndex,
    activeTool,
    setActiveTool,
    toolOptions,
    setToolOptions,
    view,
    setView,
    primaryColor,
    setPrimaryColor,
    secondaryColor,
    setSecondaryColor,
    selection,
    setSelection,
    clipboard,
    isPlaying,
    setIsPlaying,
    playbackMode,
    setPlaybackMode,
    dirty,
    autoSaveState,
    recentProjects,
    activeModal,
    setActiveModal,
    legalTab,
    setLegalTab,
    toast,
    showToast,
    canvasRevision,
    canUndo: historyMeta.canUndo,
    canRedo: historyMeta.canRedo,
    undo,
    redo,
    commitCelEdit,
    createNewSprite,
    renameProject,
    saveLocalFile,
    openLocalFile,
    openRecentProject,
    deleteRecentProject,
    importImage,
    addLayer,
    duplicateLayer,
    deleteLayer,
    moveLayer,
    mergeLayerDown,
    updateLayer,
    addFrame,
    deleteFrame,
    moveFrame,
    setFrameDuration,
    addTag,
    deleteTag,
    clearSelection,
    selectAll,
    copySelection,
    pasteClipboard,
    deleteSelectionPixels,
    flipSpriteOrLayer,
    rotateSprite90,
    resizeSprite,
    addPaletteColor,
    updatePaletteColor,
    removePaletteColor,
    loadPalettePreset,
    importPaletteFile,
    wipeAllLocalData,
    getPrimaryRgba,
    getSecondaryRgba,
  };
}

export type EditorStore = ReturnType<typeof useEditorStore>;
