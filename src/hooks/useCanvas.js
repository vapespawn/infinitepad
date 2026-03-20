/**
 * useCanvas.js
 * React hook that subscribes to the canvas store and exposes
 * all drawing actions to components.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import * as canvasStore from '../stores/canvasStore';
import { generateId } from '../utils/id';

export default function useCanvas() {
  const [{ strokes, images }, setState] = useState(canvasStore.getSnapshot);

  useEffect(() => {
    // Subscribe to store changes. loadFromStorage() is called once in App.js
    // — NOT here, to avoid resetting the active canvas on remount.
    const unsub = canvasStore.subscribe(() => {
      setState(canvasStore.getSnapshot());
    });
    // Sync initial state in case store was already loaded
    setState(canvasStore.getSnapshot());
    return unsub;
  }, []);

  // ── Live stroke tracking ─────────────────────────────────────────
  // Keep a local ref to the in-progress stroke to avoid an O(n) store
  // scan on every pointer-move event (BUG-05 fix).
  const liveStrokeRef = useRef(null);
  const liveStrokeId  = useRef(null);

  const beginStroke = useCallback((x, y, pressure, tool, color, width, opacity, drawingScale, nibAngle) => {
    const id = generateId();
    const stroke = {
      id,
      points: [{ x, y, pressure }],
      color,
      baseWidth: width,
      opacity,
      tool,
      drawingScale: drawingScale || 1,
    };
    if (nibAngle != null) stroke.nibAngle = nibAngle;
    liveStrokeId.current  = id;
    liveStrokeRef.current = stroke;
    canvasStore.updateLiveStroke(stroke);
    return id;
  }, []);

  const continueStroke = useCallback((x, y, pressure) => {
    const stroke = liveStrokeRef.current;
    if (!stroke) return;
    // Mutate the points array in the local ref, then push updated object to store.
    // We create a new points array (not push) so React detects the change.
    const updated = { ...stroke, points: [...stroke.points, { x, y, pressure }] };
    liveStrokeRef.current = updated;
    canvasStore.updateLiveStroke(updated);
  }, []);

  const endStroke = useCallback(() => {
    const stroke = liveStrokeRef.current;
    liveStrokeRef.current = null;
    liveStrokeId.current  = null;
    if (!stroke || stroke.points.length === 0) return;
    // Commit: replaces the live entry in the store and pushes undo snapshot.
    canvasStore.addStroke(stroke);
  }, []);

  const eraseAt = useCallback((x, y, radius) => {
    canvasStore.eraseAt(x, y, radius);
  }, []);

  const addImage = useCallback((uri, x, y, width, height) => {
    canvasStore.addImage({ id: generateId(), uri, x, y, width, height });
  }, []);

  const updateImage = useCallback((id, updates) => {
    canvasStore.updateImage(id, updates);
  }, []);

  const removeImage = useCallback((id) => {
    canvasStore.removeImage(id);
  }, []);

  return {
    strokes,
    images,
    beginStroke,
    continueStroke,
    endStroke,
    eraseAt,
    addImage,
    updateImage,
    removeImage,
    undo: canvasStore.undo,
    redo: canvasStore.redo,
    clearCanvas: canvasStore.clearCanvas,
    canUndo: canvasStore.canUndo,
    canRedo: canvasStore.canRedo,
  };
}
