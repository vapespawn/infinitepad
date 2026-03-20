/**
 * canvasStore.js — v2
 *
 * Supports multiple named canvases. Each canvas has its own
 * strokes, images, undo/redo stack, and viewport state.
 *
 * Storage layout:
 *   infinitepad_index        → string[]  (canvas IDs in order)
 *   infinitepad_meta_{id}    → { id, name, createdAt, updatedAt }
 *   infinitepad_data_{id}    → { strokes, images }
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/id';

const KEY_INDEX    = 'infinitepad_index';
const KEY_META     = id => `infinitepad_meta_${id}`;
const KEY_DATA     = id => `infinitepad_data_${id}`;
const AUTOSAVE_MS  = 1500;
const MAX_UNDO     = 50;

// ─── In-memory state ─────────────────────────────────────────────────────────

let _listeners   = new Set();
let _saveTimer   = null;
let _activeId    = null;

// canvasList: Array<{ id, name, createdAt, updatedAt }>
let _canvasList  = [];

// Per-canvas runtime state (loaded on demand)
const _canvases = {}; // id → { strokes, images, undoStack, redoStack }

function _ensureCanvas(id) {
  if (!_canvases[id]) {
    _canvases[id] = { strokes: [], images: [], undoStack: [], redoStack: [] };
  }
  return _canvases[id];
}

function _active() {
  return _ensureCanvas(_activeId);
}

// ─── Notifications ────────────────────────────────────────────────────────────

function notify() { _listeners.forEach(fn => fn()); }

function scheduleAutosave() {
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveActiveCanvas, AUTOSAVE_MS);
}

// ─── Subscriptions ────────────────────────────────────────────────────────────

export function subscribe(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

// ─── Snapshots ────────────────────────────────────────────────────────────────

export function getSnapshot() {
  const c = _active();
  return { strokes: c.strokes, images: c.images };
}

export function getCanvasList() { return _canvasList; }
export function getActiveId()   { return _activeId; }

// ─── Canvas management ────────────────────────────────────────────────────────

export async function createCanvas(name = 'Untitled') {
  const id  = generateId();
  const now = Date.now();
  const meta = { id, name, createdAt: now, updatedAt: now };
  _canvasList = [..._canvasList, meta];
  _ensureCanvas(id);
  await AsyncStorage.setItem(KEY_META(id), JSON.stringify(meta));
  await _saveIndex();
  return id;
}

export async function renameCanvas(id, name) {
  _canvasList = _canvasList.map(c => c.id === id ? { ...c, name, updatedAt: Date.now() } : c);
  const meta = _canvasList.find(c => c.id === id);
  if (meta) await AsyncStorage.setItem(KEY_META(id), JSON.stringify(meta));
  notify();
}

export async function deleteCanvas(id) {
  _canvasList = _canvasList.filter(c => c.id !== id);
  delete _canvases[id];
  await AsyncStorage.removeItem(KEY_META(id));
  await AsyncStorage.removeItem(KEY_DATA(id));
  await _saveIndex();
  // If we deleted the active canvas, switch to first available
  if (_activeId === id) {
    if (_canvasList.length === 0) {
      const newId = await createCanvas('Canvas 1');
      await switchCanvas(newId);
    } else {
      await switchCanvas(_canvasList[0].id);
    }
  }
  notify();
}

export async function switchCanvas(id) {
  // Save current before switching
  if (_activeId && _activeId !== id) {
    await saveActiveCanvas();
  }
  // Load target if not in memory
  if (!_canvases[id]) {
    await _loadCanvasData(id);
  }
  _activeId = id;
  notify();
}

// ─── Drawing actions ──────────────────────────────────────────────────────────

export function addStroke(stroke) {
  const c = _active();
  _pushUndo(c);
  c.redoStack = [];
  const idx = c.strokes.findIndex(s => s.id === stroke.id);
  if (idx !== -1) {
    c.strokes = c.strokes.map(s => s.id === stroke.id ? stroke : s);
  } else {
    c.strokes = [...c.strokes, stroke];
  }
  _touchMeta();
  notify();
  scheduleAutosave();
}

export function updateLiveStroke(stroke) {
  const c = _active();
  const idx = c.strokes.findIndex(s => s.id === stroke.id);
  if (idx === -1) {
    c.strokes = [...c.strokes, stroke];
  } else {
    c.strokes = c.strokes.map(s => s.id === stroke.id ? stroke : s);
  }
  notify();
}

export function eraseAt(worldX, worldY, radius) {
  const c = _active();
  const before = c.strokes.length;
  const filtered = c.strokes.filter(s => !_strokeHitsCircle(s, worldX, worldY, radius));
  if (filtered.length !== before) {
    _pushUndo(c);
    c.redoStack = [];
    c.strokes = filtered;
    _touchMeta();
    notify();
    scheduleAutosave();
  }
}

export function addImage(image) {
  const c = _active();
  _pushUndo(c);
  c.redoStack = [];
  c.images = [...c.images, image];
  _touchMeta();
  notify();
  scheduleAutosave();
}

export function updateImage(id, updates) {
  const c = _active();
  c.images = c.images.map(img => img.id === id ? { ...img, ...updates } : img);
  notify();
  scheduleAutosave();
}

export function removeImage(id) {
  const c = _active();
  _pushUndo(c);
  c.images = c.images.filter(img => img.id !== id);
  _touchMeta();
  notify();
  scheduleAutosave();
}

export function undo() {
  const c = _active();
  if (c.undoStack.length === 0) return;
  c.redoStack.push({ strokes: c.strokes, images: c.images });
  const prev = c.undoStack.pop();
  c.strokes = prev.strokes;
  c.images  = prev.images;
  notify();
  scheduleAutosave();
}

export function redo() {
  const c = _active();
  if (c.redoStack.length === 0) return;
  c.undoStack.push({ strokes: c.strokes, images: c.images });
  const next = c.redoStack.pop();
  c.strokes = next.strokes;
  c.images  = next.images;
  notify();
  scheduleAutosave();
}

export function clearCanvas() {
  const c = _active();
  _pushUndo(c);
  c.redoStack = [];
  c.strokes = [];
  c.images  = [];
  _touchMeta();
  notify();
  scheduleAutosave();
}

export function canUndo() { return _active().undoStack.length > 0; }
export function canRedo() { return _active().redoStack.length > 0; }

// ─── Persistence ──────────────────────────────────────────────────────────────

export async function saveActiveCanvas() {
  if (!_activeId) return;
  try {
    const c = _canvases[_activeId];
    if (!c) return;
    const data = JSON.stringify({ strokes: c.strokes, images: c.images });
    await AsyncStorage.setItem(KEY_DATA(_activeId), data);
  } catch (e) {
    console.warn('InfinitePad: save failed', e);
  }
}

export async function loadFromStorage() {
  try {
    // Load canvas index
    const rawIndex = await AsyncStorage.getItem(KEY_INDEX);
    let ids = rawIndex ? JSON.parse(rawIndex) : [];

    if (ids.length === 0) {
      // First launch — create default canvas
      const id = await createCanvas('Canvas 1');
      await switchCanvas(id);
      return;
    }

    // Load metadata for all canvases
    const metas = await Promise.all(
      ids.map(async id => {
        const raw = await AsyncStorage.getItem(KEY_META(id));
        return raw ? JSON.parse(raw) : null;
      })
    );
    _canvasList = metas.filter(Boolean);

    // Activate first canvas
    const firstId = _canvasList[0]?.id;
    if (firstId) {
      await _loadCanvasData(firstId);
      _activeId = firstId;
    }
    notify();
  } catch (e) {
    console.warn('InfinitePad: load failed', e);
  }
}

// ─── Private helpers ──────────────────────────────────────────────────────────

async function _saveIndex() {
  const ids = _canvasList.map(c => c.id);
  await AsyncStorage.setItem(KEY_INDEX, JSON.stringify(ids));
}

async function _loadCanvasData(id) {
  try {
    const raw = await AsyncStorage.getItem(KEY_DATA(id));
    const c   = _ensureCanvas(id);
    if (raw) {
      const { strokes, images } = JSON.parse(raw);
      c.strokes = strokes || [];
      c.images  = images  || [];
    }
  } catch (e) {
    console.warn('InfinitePad: load canvas failed', id, e);
  }
}

function _touchMeta() {
  _canvasList = _canvasList.map(c =>
    c.id === _activeId ? { ...c, updatedAt: Date.now() } : c
  );
}

function _pushUndo(c) {
  const strokesCopy = c.strokes.map(s => ({ ...s, points: [...s.points] }));
  const imagesCopy  = c.images.map(i => ({ ...i }));
  c.undoStack.push({ strokes: strokesCopy, images: imagesCopy });
  if (c.undoStack.length > MAX_UNDO) c.undoStack.shift();
}

function _strokeHitsCircle(stroke, cx, cy, r) {
  for (const pt of stroke.points) {
    const dx = pt.x - cx, dy = pt.y - cy;
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return false;
}
