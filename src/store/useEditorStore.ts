import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyAdjustmentOperation,
  autoCropProject,
  type AdjustmentOperation,
} from '../engine/adjustments';
import { invertMask } from '../engine/algorithms';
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
  translateBuffer,
} from '../engine/compositor';
import {
  applyDropShadow,
  applyOutline,
  extractUsedColors,
  replaceColorGlobal,
} from '../engine/effects';
import { createStarterProject } from '../engine/starterSprite';
import { STARTER_TEMPLATES } from '../engine/templates';
import {
  celKey,
  type AnimationTag,
  type BackgroundChoice,
  type EffectsTab,
  type HistoryEntry,
  type Layer,
  type LegalTab,
  type ModalId,
  type PixelClipboard,
  type PlaybackMode,
  type Project,
  type RecentProjectSummary,
  type ReferenceOverlay,
  type SelectionMask,
  type ToolId,
  type ToolOptions,
  type ViewSettings,
} from '../types/pixel';
import { hexToRgba, normalizeHex, parseGplPalette, parseHexPalette } from '../utils/color';
import {
  BUILTIN_PALETTES,
  MAX_CANVAS_SIZE,
  MAX_FRAMES,
  MAX_HISTORY_STEPS,
  MAX_LAYERS,
  MAX_PALETTE_COLORS,
  MAX_PALETTE_FILE_BYTES,
  MAX_PROJECT_FILE_BYTES,
  TAG_COLORS,
} from '../utils/constants';
import { loadPreferences, savePreferences } from '../utils/prefs';
import { createId, sanitizeLabel } from '../utils/sanitize';
import { validateImageDimensions, validateImageFile, validateProjectJsonText } from '../utils/validation';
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
  canUndo?: boolean;
}

export function useEditorStore() {
  const [project, setProject] = useState<Project>(() => createStarterProject());
  const projectRef = useRef<Project>(project);
  projectRef.current = project;

  const initialPrefsRef = useRef(loadPreferences());
  const [activeLayerId, setActiveLayerId] = useState<string>('layer_knight');
  const [activeFrameId, setActiveFrameId] = useState<string>('frame_1');
  const [activeTool, setActiveTool] = useState<ToolId>('pencil');
  const [toolOptions, setToolOptions] = useState<ToolOptions>(initialPrefsRef.current.toolOptions);
  const [view, setView] = useState<ViewSettings>(initialPrefsRef.current.view);
  const [recentColors, setRecentColors] = useState<string[]>(initialPrefsRef.current.recentColors);
  const [primaryColor, setPrimaryColor] = useState<string>('#feae34');
  const [secondaryColor, setSecondaryColor] = useState<string>('transparent');
  const [selection, setSelection] = useState<SelectionMask | null>(null);
  const [clipboard, setClipboard] = useState<PixelClipboard | null>(null);
  const [referenceOverlay, setReferenceOverlay] = useState<ReferenceOverlay | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('loop');
  const [activeTagLoopId, setActiveTagLoopId] = useState<string | null>(null);
  const pingPongDirRef = useRef<1 | -1>(1);

  const [dirty, setDirty] = useState<boolean>(false);
  const [autoSaveState, setAutoSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [recentProjects, setRecentProjects] = useState<RecentProjectSummary[]>([]);
  const [activeModal, setActiveModal] = useState<ModalId>(null);
  const [effectsTab, setEffectsTab] = useState<EffectsTab>('outline');
  const [legalTab, setLegalTab] = useState<LegalTab>('terms');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [canvasRevision, setCanvasRevision] = useState<number>(0);

  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const undoStackRef = useRef<HistoryEntry[]>([]);
  const redoStackRef = useRef<HistoryEntry[]>([]);
  const [historyMeta, setHistoryMeta] = useState<{
    canUndo: boolean;
    canRedo: boolean;
    undoLabel: string | null;
    redoLabel: string | null;
    undoLabels: string[];
  }>({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null, undoLabels: [] });
  const toastTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info', canUndo = false) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone, canUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, canUndo ? 4800 : 3200);
  }, []);

  const syncHistoryMeta = useCallback(() => {
    const undo = undoStackRef.current;
    const redo = redoStackRef.current;
    setHistoryMeta({
      canUndo: undo.length > 0,
      canRedo: redo.length > 0,
      undoLabel: undo.length > 0 ? undo[undo.length - 1].label : null,
      redoLabel: redo.length > 0 ? redo[redo.length - 1].label : null,
      undoLabels: undo.slice(-15).reverse().map((e) => e.label),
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
      const starter = projectRef.current;
      await saveProjectToDb(starter, generateThumbnail(starter));
      const updatedRecent = await listRecentProjects();
      if (!cancelled) setRecentProjects(updatedRecent);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Clear tag loop if referenced tag was deleted.
  useEffect(() => {
    if (activeTagLoopId && !project.tags.some((t) => t.id === activeTagLoopId)) {
      setActiveTagLoopId(null);
    }
  }, [activeTagLoopId, project.tags]);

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

  // Debounced UI preferences persistence (localStorage under 'pixelforge_prefs').
  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePreferences({ view, toolOptions, recentColors });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [view, toolOptions, recentColors]);

  // Warn before closing/reloading if there are unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const pushRecentColor = useCallback((hex: string) => {
    const norm = normalizeHex(hex);
    if (!norm) return;
    setRecentColors((prev) => [norm, ...prev.filter((c) => c !== norm)].slice(0, 12));
  }, []);

  // Resolve playback frame range (full timeline or active tag loop).
  const getPlaybackBounds = useCallback(() => {
    const frames = projectRef.current.frames;
    if (activeTagLoopId) {
      const tag = projectRef.current.tags.find((t) => t.id === activeTagLoopId);
      if (tag) {
        const from = Math.max(0, Math.min(frames.length - 1, tag.from));
        const to = Math.max(from, Math.min(frames.length - 1, tag.to));
        return { from, to };
      }
    }
    return { from: 0, to: Math.max(0, frames.length - 1) };
  }, [activeTagLoopId]);

  // Animation playback loop using exact per-frame durations and optional tag scope.
  useEffect(() => {
    if (!isPlaying) return;
    const { from, to } = getPlaybackBounds();
    if (to <= from) return;

    const currentIdx = Math.max(
      from,
      Math.min(to, project.frames.findIndex((f) => f.id === activeFrameId)),
    );
    const delay = Math.max(20, project.frames[currentIdx]?.durationMs ?? 150);

    const timer = window.setTimeout(() => {
      const frames = projectRef.current.frames;
      if (frames.length <= 1) return;
      let nextIdx = currentIdx;
      if (playbackMode === 'pingpong') {
        nextIdx = currentIdx + pingPongDirRef.current;
        if (nextIdx > to) {
          pingPongDirRef.current = -1;
          nextIdx = Math.max(from, to - 1);
        } else if (nextIdx < from) {
          pingPongDirRef.current = 1;
          nextIdx = Math.min(to, from + 1);
        }
      } else {
        nextIdx = currentIdx + 1 > to ? from : currentIdx + 1;
      }
      if (frames[nextIdx]) setActiveFrameId(frames[nextIdx].id);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isPlaying, activeFrameId, project.frames, playbackMode, getPlaybackBounds]);

  const activeLayerIndex = project.layers.findIndex((l) => l.id === activeLayerId);
  const activeFrameIndex = project.frames.findIndex((f) => f.id === activeFrameId);
  const activeLayer = project.layers[activeLayerIndex] ?? project.layers[0];
  const activeFrame = project.frames[activeFrameIndex] ?? project.frames[0];

  /** Commits a completed pixel edit to the active (or all frames if layer is linked) with undo diff. */
  const commitCelEdit = useCallback(
    (label: string, layerId: string, frameId: string, before: Uint8ClampedArray | null, after: Uint8ClampedArray) => {
      const current = projectRef.current;
      const layer = current.layers.find((l) => l.id === layerId);
      const next = { ...current, cels: { ...current.cels }, updatedAt: Date.now() };
      const celDiffs: NonNullable<HistoryEntry['celDiffs']> = [];

      if (layer?.linked) {
        for (const f of current.frames) {
          const key = celKey(layerId, f.id);
          const prev = current.cels[key];
          next.cels[key] = new Uint8ClampedArray(after);
          celDiffs.push({
            key,
            before: prev ? new Uint8ClampedArray(prev) : null,
            after: new Uint8ClampedArray(after),
          });
        }
      } else {
        const key = celKey(layerId, frameId);
        next.cels[key] = after;
        celDiffs.push({
          key,
          before: before ? new Uint8ClampedArray(before) : null,
          after: new Uint8ClampedArray(after),
        });
      }

      projectRef.current = next;
      setProject(next);
      pushHistory({ label, kind: 'cels', celDiffs });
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

  const jumpUndo = useCallback(
    (stepsBack: number) => {
      for (let i = 0; i < stepsBack; i++) {
        if (undoStackRef.current.length === 0) break;
        undo();
      }
    },
    [undo],
  );

  // Project lifecycle
  const replaceProject = useCallback(
    (next: Project, clearHandle = true) => {
      if (clearHandle) fileHandleRef.current = null;
      undoStackRef.current = [];
      redoStackRef.current = [];
      syncHistoryMeta();
      setIsPlaying(false);
      setActiveTagLoopId(null);
      setSelection(null);
      projectRef.current = next;
      setProject(next);
      setActiveLayerId(next.layers[next.layers.length - 1].id);
      setActiveFrameId(next.frames[0].id);
      setDirty(false);
      setCanvasRevision((r) => r + 1);
      const suggestedZoom = Math.max(2, Math.min(24, Math.floor(420 / Math.max(next.width, next.height))));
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

  const loadTemplate = useCallback(
    (templateId: string) => {
      const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      const fresh = tpl.build();
      replaceProject(fresh, true);
      setDirty(true);
      setView((v) => ({ ...v, tilePreview3x3: templateId === 'mossy-tile' }));
      setActiveModal(null);
      showToast(`Loaded template "${tpl.name}"`, 'success');
    },
    [replaceProject, showToast],
  );

  const renameProject = useCallback((rawName: string) => {
    const clean = sanitizeLabel(rawName, 'Untitled Sprite');
    setProject((p) => {
      const next = { ...p, name: clean, updatedAt: Date.now() };
      projectRef.current = next;
      return next;
    });
    setDirty(true);
  }, []);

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

  // Reference image overlay (strictly non-exported visual guide)
  const loadReferenceImage = useCallback(async () => {
    const res = await pickAndDecodeImageFile();
    if (!res.ok) {
      if (!res.cancelled) showToast(res.error, 'error');
      return;
    }
    const c = bufferToCanvas(res.pixels, res.width, res.height);
    const dataUrl = c.toDataURL('image/png');
    setReferenceOverlay({
      dataUrl,
      name: sanitizeLabel(res.name, 'Reference'),
      width: res.width,
      height: res.height,
      visible: true,
      opacity: 35,
    });
    showToast(`Loaded reference "${res.name}" (non-exported)`, 'success');
  }, [showToast]);

  // Unified drag-and-drop file handler for canvas viewport
  const handleDroppedFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();

      if (lower.endsWith('.json')) {
        if (file.size > MAX_PROJECT_FILE_BYTES) {
          showToast('Project file exceeds the 20 MB limit.', 'error');
          return;
        }
        try {
          const text = await file.text();
          const parsed = validateProjectJsonText(text);
          if (!parsed.ok) {
            showToast(parsed.error, 'error');
            return;
          }
          replaceProject(parsed.data, true);
          setDirty(true);
          showToast(`Opened "${parsed.data.name}"`, 'success');
        } catch {
          showToast('Could not read dropped project file.', 'error');
        }
        return;
      }

      if (lower.endsWith('.hex') || lower.endsWith('.gpl')) {
        if (file.size === 0 || file.size > MAX_PALETTE_FILE_BYTES) {
          showToast('Palette file must be non-empty and under 2 MB.', 'error');
          return;
        }
        try {
          const text = await file.text();
          const colors =
            lower.endsWith('.gpl') || text.startsWith('GIMP Palette')
              ? parseGplPalette(text, MAX_PALETTE_COLORS)
              : parseHexPalette(text, MAX_PALETTE_COLORS);
          if (colors.length === 0) {
            showToast('No valid colors found in dropped palette.', 'error');
            return;
          }
          setProject((p) => {
            const next = { ...p, palette: colors, updatedAt: Date.now() };
            projectRef.current = next;
            return next;
          });
          bumpRevision();
          showToast(`Imported ${colors.length} palette colors`, 'success');
        } catch {
          showToast('Failed to read dropped palette.', 'error');
        }
        return;
      }

      const validImg = validateImageFile(file);
      if (!validImg.ok) {
        showToast('Drop a .pxproj.json project, PNG/JPG/WebP image, or .hex/.gpl palette.', 'error');
        return;
      }

      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const el = new Image();
          el.onload = () => res(el);
          el.onerror = () => rej(new Error('Invalid image.'));
          el.src = url;
        });
        const dims = validateImageDimensions(img.naturalWidth, img.naturalHeight);
        if (!dims.ok) {
          showToast(dims.error, 'error');
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = dims.data.w;
        canvas.height = dims.data.h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0);
        const data = new Uint8ClampedArray(ctx.getImageData(0, 0, dims.data.w, dims.data.h).data);
        const p = projectRef.current;
        if (p.layers.length < MAX_LAYERS) {
          const fit = resizeBuffer(data, dims.data.w, dims.data.h, p.width, p.height, 'center', false);
          const layerId = createId('layer');
          commitStructural('Drop Image Layer', (draft) => {
            draft.layers.push({
              id: layerId,
              name: sanitizeLabel(file.name.replace(/\.[^.]+$/, ''), 'Dropped Image'),
              visible: true,
              locked: false,
              opacity: 255,
            });
            draft.cels[celKey(layerId, activeFrameId)] = fit;
            return { activeLayerId: layerId };
          });
          showToast('Image added as new layer', 'success');
        }
      } catch {
        showToast('Could not decode dropped image.', 'error');
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    [activeFrameId, bumpRevision, commitStructural, replaceProject, showToast],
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
      const targetName = projectRef.current.layers.find((l) => l.id === layerId)?.name ?? 'Layer';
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
      showToast(`Deleted "${targetName}"`, 'info', true);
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

  const reorderLayer = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      commitStructural('Reorder Layer', (draft) => {
        const fromIdx = draft.layers.findIndex((l) => l.id === fromId);
        const toIdx = draft.layers.findIndex((l) => l.id === toId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [item] = draft.layers.splice(fromIdx, 1);
        draft.layers.splice(toIdx, 0, item);
      });
    },
    [commitStructural],
  );

  const toggleLayerLinked = useCallback(
    (layerId: string) => {
      const current = projectRef.current;
      const layer = current.layers.find((l) => l.id === layerId);
      if (!layer) return;
      const willLink = !layer.linked;
      commitStructural(willLink ? 'Link Layer Cels' : 'Unlink Layer Cels', (draft) => {
        const target = draft.layers.find((l) => l.id === layerId);
        if (!target) return;
        target.linked = willLink;
        if (willLink) {
          // Sync active frame's cel across all frames immediately.
          const sourceBuf = draft.cels[celKey(layerId, activeFrameId)];
          for (const f of draft.frames) {
            if (sourceBuf) {
              draft.cels[celKey(layerId, f.id)] = new Uint8ClampedArray(sourceBuf);
            } else {
              delete draft.cels[celKey(layerId, f.id)];
            }
          }
        }
      });
      showToast(
        willLink
          ? `Linked "${layer.name}" across all frames`
          : `Unlinked "${layer.name}" cels`,
        'info',
      );
    },
    [activeFrameId, commitStructural, showToast],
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
            top.blendMode ?? 'normal',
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
    (
      layerId: string,
      patch: Partial<Pick<Layer, 'name' | 'visible' | 'locked' | 'opacity' | 'linked' | 'blendMode'>>,
    ) => {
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
        if (srcFrame) {
          for (const l of draft.layers) {
            if (duplicate || l.linked) {
              const buf = draft.cels[celKey(l.id, srcFrame.id)];
              if (buf) draft.cels[celKey(l.id, newId)] = new Uint8ClampedArray(buf);
            }
          }
        }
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
      showToast('Frame deleted', 'info', true);
    },
    [commitStructural, showToast],
  );

  const reorderFrame = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      commitStructural('Reorder Frame', (draft) => {
        const fromIdx = draft.frames.findIndex((f) => f.id === fromId);
        const toIdx = draft.frames.findIndex((f) => f.id === toId);
        if (fromIdx === -1 || toIdx === -1) return;
        const [item] = draft.frames.splice(fromIdx, 1);
        draft.frames.splice(toIdx, 0, item);
      });
    },
    [commitStructural],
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

  const setMultipleFrameDurations = useCallback(
    (frameIds: string[], durationMs: number) => {
      const idSet = new Set(frameIds);
      const clamped = Math.max(10, Math.min(60000, Math.round(durationMs)));
      setProject((p) => {
        const frames = p.frames.map((f) => (idSet.has(f.id) ? { ...f, durationMs: clamped } : f));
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
      if (activeTagLoopId === tagId) setActiveTagLoopId(null);
      commitStructural('Delete Tag', (draft) => {
        draft.tags = draft.tags.filter((t) => t.id !== tagId);
      });
    },
    [activeTagLoopId, commitStructural],
  );

  const updateTag = useCallback(
    (tagId: string, patch: Partial<Pick<AnimationTag, 'name' | 'from' | 'to' | 'color'>>) => {
      commitStructural('Edit Tag', (draft) => {
        const idx = draft.tags.findIndex((t) => t.id === tagId);
        if (idx === -1) return;
        const curr = draft.tags[idx];
        const maxFrame = Math.max(0, draft.frames.length - 1);
        const nextFrom = patch.from !== undefined ? Math.max(0, Math.min(maxFrame, Math.round(patch.from))) : curr.from;
        const rawTo = patch.to !== undefined ? Math.round(patch.to) : curr.to;
        const nextTo = Math.max(nextFrom, Math.min(maxFrame, rawTo));
        draft.tags[idx] = {
          ...curr,
          name: patch.name !== undefined ? sanitizeLabel(patch.name, curr.name) : curr.name,
          from: nextFrom,
          to: nextTo,
          color: patch.color ? normalizeHex(patch.color) ?? curr.color : curr.color,
        };
      });
    },
    [commitStructural],
  );

  // Effects
  const runOutlineEffect = useCallback(
    (hexColor: string, connectivity: 4 | 8, allFrames = false) => {
      const p = projectRef.current;
      const layer = p.layers.find((l) => l.id === activeLayerId);
      if (!layer || layer.locked) {
        showToast('Active layer is locked.', 'error');
        return;
      }
      const rgba = hexToRgba(hexColor, 255);
      if (allFrames) {
        commitStructural('Auto-Outline', (draft) => {
          for (const f of draft.frames) {
            const key = celKey(activeLayerId, f.id);
            const buf = draft.cels[key];
            if (!buf) continue;
            draft.cels[key] = applyOutline(buf, draft.width, draft.height, rgba, connectivity, null);
          }
        });
      } else {
        const before = p.cels[celKey(activeLayerId, activeFrameId)];
        if (!before) {
          showToast('Active cel is empty.', 'info');
          return;
        }
        const after = applyOutline(before, p.width, p.height, rgba, connectivity, selection);
        commitCelEdit('Auto-Outline', activeLayerId, activeFrameId, before, after);
      }
      showToast(`Applied ${connectivity}-way outline`, 'success', true);
    },
    [activeLayerId, activeFrameId, selection, commitCelEdit, commitStructural, showToast],
  );

  const runDropShadowEffect = useCallback(
    (hexColor: string, offsetX: number, offsetY: number, opacityPct: number, allFrames = false) => {
      const p = projectRef.current;
      const layer = p.layers.find((l) => l.id === activeLayerId);
      if (!layer || layer.locked) {
        showToast('Active layer is locked.', 'error');
        return;
      }
      const alpha = Math.max(10, Math.min(255, Math.round((opacityPct / 100) * 255)));
      const rgba = hexToRgba(hexColor, alpha);
      if (allFrames) {
        commitStructural('Drop Shadow', (draft) => {
          for (const f of draft.frames) {
            const key = celKey(activeLayerId, f.id);
            const buf = draft.cels[key];
            if (!buf) continue;
            draft.cels[key] = applyDropShadow(buf, draft.width, draft.height, rgba, offsetX, offsetY);
          }
        });
      } else {
        const before = p.cels[celKey(activeLayerId, activeFrameId)];
        if (!before) {
          showToast('Active cel is empty.', 'info');
          return;
        }
        const after = applyDropShadow(before, p.width, p.height, rgba, offsetX, offsetY);
        commitCelEdit('Drop Shadow', activeLayerId, activeFrameId, before, after);
      }
      showToast('Applied drop shadow', 'success', true);
    },
    [activeLayerId, activeFrameId, commitCelEdit, commitStructural, showToast],
  );

  const runGlobalColorReplace = useCallback(
    (fromHex: string, toHex: string, tolerance: number, scope: 'cel' | 'layer' | 'sprite') => {
      const p = projectRef.current;
      const target = hexToRgba(fromHex, 255);
      const replacement = toHex === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : hexToRgba(toHex, 255);
      let totalReplaced = 0;

      if (scope === 'cel') {
        const layer = p.layers.find((l) => l.id === activeLayerId);
        if (!layer || layer.locked) {
          showToast('Active layer is locked.', 'error');
          return;
        }
        const before = p.cels[celKey(activeLayerId, activeFrameId)];
        if (!before) {
          showToast('Active cel is empty.', 'info');
          return;
        }
        const res = replaceColorGlobal(before, target, replacement, tolerance);
        totalReplaced = res.replacedCount;
        if (totalReplaced > 0) {
          commitCelEdit('Replace Color', activeLayerId, activeFrameId, before, res.buffer);
        }
      } else {
        const updates = new Map<string, Uint8ClampedArray>();
        for (const l of p.layers) {
          if (scope === 'layer' && l.id !== activeLayerId) continue;
          if (l.locked) continue;
          for (const f of p.frames) {
            const key = celKey(l.id, f.id);
            const buf = p.cels[key];
            if (!buf) continue;
            const res = replaceColorGlobal(buf, target, replacement, tolerance);
            if (res.replacedCount > 0) {
              updates.set(key, res.buffer);
              totalReplaced += res.replacedCount;
            }
          }
        }
        if (totalReplaced > 0) {
          commitStructural('Replace Color', (draft) => {
            for (const [key, buf] of updates) {
              draft.cels[key] = buf;
            }
          });
        }
      }

      if (totalReplaced > 0) {
        showToast(`Replaced ${totalReplaced} pixel${totalReplaced === 1 ? '' : 's'}`, 'success', true);
      } else {
        showToast('No matching pixels found.', 'info');
      }
    },
    [activeLayerId, activeFrameId, commitCelEdit, commitStructural, showToast],
  );

  const extractPaletteFromSprite = useCallback(() => {
    const colors = extractUsedColors(projectRef.current, MAX_PALETTE_COLORS);
    if (colors.length === 0) {
      showToast('Sprite has no opaque pixels yet.', 'info');
      return;
    }
    setProject((p) => {
      const next = { ...p, palette: colors, updatedAt: Date.now() };
      projectRef.current = next;
      return next;
    });
    bumpRevision();
    showToast(`Extracted ${colors.length} colors from sprite`, 'success');
  }, [bumpRevision, showToast]);

  // Nudge active layer or selection by integer (dx, dy)
  const nudgeActive = useCallback(
    (dx: number, dy: number) => {
      const p = projectRef.current;
      const layer = p.layers.find((l) => l.id === activeLayerId);
      if (!layer || layer.locked) return;
      const before = p.cels[celKey(activeLayerId, activeFrameId)];
      if (!before) return;
      const after = translateBuffer(before, p.width, p.height, dx, dy, selection);
      commitCelEdit('Nudge', activeLayerId, activeFrameId, before, after);

      if (selection) {
        const newMask = new Uint8Array(p.width * p.height);
        for (let y = 0; y < p.height; y++) {
          const ny = y + dy;
          if (ny < 0 || ny >= p.height) continue;
          for (let x = 0; x < p.width; x++) {
            if (!selection.mask[y * p.width + x]) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= p.width) continue;
            newMask[ny * p.width + nx] = 1;
          }
        }
        const bounds = computeMaskBounds(newMask, p.width, p.height);
        setSelection(bounds ? { width: p.width, height: p.height, mask: newMask, bounds } : null);
      }
    },
    [activeLayerId, activeFrameId, selection, commitCelEdit],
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

  const invertSelection = useCallback(() => {
    const p = projectRef.current;
    if (!selection) {
      selectAll();
      showToast('Selected all pixels', 'info');
      return;
    }
    const inverted = invertMask(selection.mask, p.width, p.height);
    const bounds = computeMaskBounds(inverted, p.width, p.height);
    setSelection(bounds ? { width: p.width, height: p.height, mask: inverted, bounds } : null);
    showToast(bounds ? 'Inverted selection' : 'Selection cleared', 'info');
  }, [selection, selectAll, showToast]);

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
        showToast('Cut to clipboard', 'info', true);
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
    showToast('Cleared pixels', 'info', true);
  }, [activeLayerId, activeFrameId, selection, commitCelEdit, showToast]);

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

  const applyAdjustment = useCallback(
    (label: string, op: AdjustmentOperation, scope: 'cel' | 'layer' | 'sprite') => {
      const p = projectRef.current;
      if (scope === 'cel') {
        const layer = p.layers.find((l) => l.id === activeLayerId);
        if (!layer || layer.locked) {
          showToast('Active layer is locked.', 'error');
          return;
        }
        const before = p.cels[celKey(activeLayerId, activeFrameId)];
        if (!before) {
          showToast('Active cel is empty.', 'info');
          return;
        }
        const after = applyAdjustmentOperation(before, p.width, p.height, op, selection?.mask ?? null);
        let changed = false;
        for (let i = 0; i < before.length; i++) {
          if (before[i] !== after[i]) {
            changed = true;
            break;
          }
        }
        if (!changed) {
          showToast('No pixels changed.', 'info');
          return;
        }
        commitCelEdit(label, activeLayerId, activeFrameId, before, after);
      } else {
        const updates = new Map<string, Uint8ClampedArray>();
        for (const l of p.layers) {
          if (scope === 'layer' && l.id !== activeLayerId) continue;
          if (l.locked) continue;
          for (const f of p.frames) {
            const key = celKey(l.id, f.id);
            const buf = p.cels[key];
            if (!buf) continue;
            const nextBuf = applyAdjustmentOperation(buf, p.width, p.height, op, null);
            for (let i = 0; i < buf.length; i++) {
              if (buf[i] !== nextBuf[i]) {
                updates.set(key, nextBuf);
                break;
              }
            }
          }
        }
        if (updates.size === 0) {
          showToast('No unlocked pixels changed.', 'info');
          return;
        }
        commitStructural(label, (draft) => {
          for (const [key, buf] of updates) {
            draft.cels[key] = buf;
          }
        });
      }
      showToast(`Applied ${label}`, 'success', true);
    },
    [activeLayerId, activeFrameId, selection, commitCelEdit, commitStructural, showToast],
  );

  const autoCropCanvas = useCallback(() => {
    const cropped = autoCropProject(projectRef.current);
    if (!cropped) {
      showToast('Canvas is already tightly cropped.', 'info');
      return;
    }
    commitStructural('Auto-Crop', (draft) => {
      draft.width = cropped.width;
      draft.height = cropped.height;
      draft.cels = cropped.cels;
    });
    setSelection(null);
    showToast(`Cropped to ${cropped.width}×${cropped.height}`, 'success', true);
  }, [commitStructural, showToast]);

  const importSpriteSheetProject = useCallback(
    (name: string, cellW: number, cellH: number, frameBuffers: Uint8ClampedArray[], durationMs: number) => {
      if (frameBuffers.length === 0) {
        showToast('No frames matched the slice grid.', 'error');
        return;
      }
      const w = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(cellW)));
      const h = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(cellH)));
      const layerId = createId('layer');
      const dur = Math.max(10, Math.min(60000, Math.round(durationMs)));
      const frames = frameBuffers.map(() => ({ id: createId('frame'), durationMs: dur }));
      const cels: Record<string, Uint8ClampedArray> = {};
      frames.forEach((f, idx) => {
        cels[celKey(layerId, f.id)] =
          frameBuffers[idx].length === w * h * 4
            ? frameBuffers[idx]
            : resizeBuffer(frameBuffers[idx], cellW, cellH, w, h, 'topleft', true);
      });
      const fresh: Project = {
        id: createId('proj'),
        name: sanitizeLabel(name, 'Sliced Sprite'),
        width: w,
        height: h,
        layers: [{ id: layerId, name: 'Sheet Layer', visible: true, locked: false, opacity: 255 }],
        frames,
        cels,
        tags: [],
        palette: [...projectRef.current.palette],
        updatedAt: Date.now(),
      };
      replaceProject(fresh, true);
      setDirty(true);
      setActiveModal(null);
      showToast(`Imported ${frames.length} frame${frames.length === 1 ? '' : 's'} (${w}×${h})`, 'success');
    },
    [replaceProject, showToast],
  );

  // Palette ops
  const addPaletteColor = useCallback(
    (hex: string) => {
      const norm = normalizeHex(hex);
      if (!norm) return;
      const cur = projectRef.current;
      if (cur.palette.includes(norm) || cur.palette.length >= MAX_PALETTE_COLORS) return;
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
      const cur = projectRef.current;
      if (index < 0 || index >= cur.palette.length || cur.palette[index] === norm) return;
      setProject((p) => {
        if (index < 0 || index >= p.palette.length || p.palette[index] === norm) return p;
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

  const reorderPaletteColor = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx) return;
      const cur = projectRef.current;
      if (fromIdx < 0 || fromIdx >= cur.palette.length || toIdx < 0 || toIdx >= cur.palette.length) return;
      setProject((p) => {
        if (fromIdx < 0 || fromIdx >= p.palette.length || toIdx < 0 || toIdx >= p.palette.length) return p;
        const palette = [...p.palette];
        const [item] = palette.splice(fromIdx, 1);
        palette.splice(toIdx, 0, item);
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
      const cur = projectRef.current;
      if (cur.palette.length <= 1 || index < 0 || index >= cur.palette.length) return;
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
      setRecentColors([]);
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
    recentColors,
    pushRecentColor,
    selection,
    setSelection,
    clipboard,
    referenceOverlay,
    setReferenceOverlay,
    loadReferenceImage,
    isPlaying,
    setIsPlaying,
    playbackMode,
    setPlaybackMode,
    activeTagLoopId,
    setActiveTagLoopId,
    dirty,
    autoSaveState,
    recentProjects,
    activeModal,
    setActiveModal,
    effectsTab,
    setEffectsTab,
    legalTab,
    setLegalTab,
    toast,
    showToast,
    canvasRevision,
    canUndo: historyMeta.canUndo,
    canRedo: historyMeta.canRedo,
    undoLabel: historyMeta.undoLabel,
    redoLabel: historyMeta.redoLabel,
    undoLabels: historyMeta.undoLabels,
    undo,
    redo,
    jumpUndo,
    commitCelEdit,
    createNewSprite,
    loadTemplate,
    renameProject,
    saveLocalFile,
    openLocalFile,
    openRecentProject,
    deleteRecentProject,
    importImage,
    handleDroppedFile,
    addLayer,
    duplicateLayer,
    deleteLayer,
    moveLayer,
    reorderLayer,
    toggleLayerLinked,
    mergeLayerDown,
    updateLayer,
    addFrame,
    deleteFrame,
    moveFrame,
    reorderFrame,
    setFrameDuration,
    setMultipleFrameDurations,
    addTag,
    updateTag,
    deleteTag,
    runOutlineEffect,
    runDropShadowEffect,
    runGlobalColorReplace,
    applyAdjustment,
    autoCropCanvas,
    importSpriteSheetProject,
    extractPaletteFromSprite,
    nudgeActive,
    clearSelection,
    selectAll,
    invertSelection,
    copySelection,
    pasteClipboard,
    deleteSelectionPixels,
    flipSpriteOrLayer,
    rotateSprite90,
    resizeSprite,
    addPaletteColor,
    updatePaletteColor,
    reorderPaletteColor,
    removePaletteColor,
    loadPalettePreset,
    importPaletteFile,
    wipeAllLocalData,
    getPrimaryRgba,
    getSecondaryRgba,
  };
}

export type EditorStore = ReturnType<typeof useEditorStore>;
