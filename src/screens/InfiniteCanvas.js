/**
 * InfiniteCanvas.js — v6
 * Multi-canvas, opacity, unlimited zoom, brushes, premium, eraser modes.
 */

import React, { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import {
  View, StyleSheet, PanResponder, Dimensions, Alert, Text, TouchableOpacity,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import CanvasRenderer from '../components/CanvasRenderer';
import Toolbar from '../components/Toolbar';
import ZoomIndicator from '../components/ZoomIndicator';
import PremiumModal from '../components/PremiumModal';
import WelcomeModal from '../components/WelcomeModal';
import SettingsModal from '../components/SettingsModal';
import useCanvas from '../hooks/useCanvas';
import usePremium from '../hooks/usePremium';
import useTheme from '../hooks/useTheme';
import { exportSVG } from '../utils/exportCanvas';
import { getBrushConfig } from '../config/brushes';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CANVAS_BG, TOOLBAR_THEME } from '../config/theme';
import {
  DEFAULT_VIEWPORT, applyZoom, applyPan, screenToWorld,
  isStrokeVisible, isImageVisible,
} from '../utils/viewport';

const WELCOME_KEY = '@infinitepad_welcomed';

const DEFAULT_PRESSURE = 0.5;
const AIRBRUSH_INTERVAL = 120; // ms between spray injections when held still

function getTouchDist(t1, t2) {
  const dx = t1.pageX - t2.pageX, dy = t1.pageY - t2.pageY;
  return Math.sqrt(dx * dx + dy * dy);
}
function getTouchMid(t1, t2) {
  return { x: (t1.pageX + t2.pageX) / 2, y: (t1.pageY + t2.pageY) / 2 };
}

export default function InfiniteCanvas({ onGoHome }) {
  const {
    strokes, images,
    beginStroke, continueStroke, endStroke,
    eraseAt, addImage,
    undo, redo, clearCanvas,
    canUndo, canRedo,
  } = useCanvas();

  const isPremium = usePremium();
  const { themeMode, resolvedTheme } = useTheme();
  const [showPremium, setShowPremium] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [showToolbar, setShowToolbar] = useState(true);

  // First-launch welcome modal
  useEffect(() => {
    AsyncStorage.getItem(WELCOME_KEY).then(val => {
      if (!val) setShowWelcome(true);
    });
  }, []);

  // Reset to pen if current tool is premium and premium was toggled off
  const [activeTool,  setActiveTool]  = useState('pen');
  useEffect(() => {
    if (!isPremium && getBrushConfig(activeTool).premium) {
      setActiveTool('pen');
    }
  }, [isPremium]);

  // Dimensions
  const [dimensions, setDimensions] = useState(() => Dimensions.get('window'));
  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => setDimensions(window));
    return () => sub?.remove();
  }, []);
  const { width: SW, height: SH } = dimensions;

  // Viewport — no scale limits, just guard against NaN/Infinity
  const vpRef = useRef({ ...DEFAULT_VIEWPORT });
  const [, tick] = useState(0);
  const redraw = useCallback(() => tick(n => n + 1), []);

  // Tool state
  const [activeColor, setActiveColor] = useState('#1a1a2e');
  const [brushSize,   setBrushSize]   = useState(4);
  const [opacity,     setOpacity]     = useState(100); // 10–100
  const [eraserMode,  setEraserMode]  = useState('spot'); // 'spot' | 'stroke' | 'smudge'
  const [nibAngle,    setNibAngle]    = useState(Math.PI / 4); // calligraphy nib angle

  const toolRef    = useRef(activeTool);
  const colorRef   = useRef(activeColor);
  const sizeRef    = useRef(brushSize);
  const opacityRef = useRef(opacity / 100);
  const eraserModeRef = useRef(eraserMode);
  const nibAngleRef   = useRef(nibAngle);
  useEffect(() => { toolRef.current       = activeTool;    }, [activeTool]);
  useEffect(() => { colorRef.current      = activeColor;   }, [activeColor]);
  useEffect(() => { sizeRef.current       = brushSize;     }, [brushSize]);
  useEffect(() => { opacityRef.current    = opacity / 100; }, [opacity]);
  useEffect(() => { eraserModeRef.current = eraserMode;    }, [eraserMode]);
  useEffect(() => { nibAngleRef.current   = nibAngle;      }, [nibAngle]);

  // Touch state
  const isDrawing        = useRef(false);
  const isNavigating     = useRef(false);
  const prevDist         = useRef(0);
  const prevMid          = useRef({ x: 0, y: 0 });
  const drawPendingTimer = useRef(null);
  const pendingDrawEvt   = useRef(null);

  // Airbrush hold-to-darken: continuously injects points while held still
  const airbrushTimer    = useRef(null);
  const lastDrawPos      = useRef(null);

  const cancelAirbrush = useCallback(() => {
    if (airbrushTimer.current) { clearInterval(airbrushTimer.current); airbrushTimer.current = null; }
    lastDrawPos.current = null;
  }, []);

  const startAirbrushTimer = useCallback((wx, wy, pressure) => {
    cancelAirbrush();
    lastDrawPos.current = { x: wx, y: wy, pressure };
    airbrushTimer.current = setInterval(() => {
      const pos = lastDrawPos.current;
      if (!pos || !isDrawing.current) { cancelAirbrush(); return; }
      // Inject a point at same location with slight jitter for natural spray
      const jitter = sizeRef.current * 0.3;
      const jx = pos.x + (Math.random() - 0.5) * jitter;
      const jy = pos.y + (Math.random() - 0.5) * jitter;
      continueStroke(jx, jy, pos.pressure);
      redraw();
    }, AIRBRUSH_INTERVAL);
  }, [continueStroke, redraw, cancelAirbrush]);

  const cancelPendingDraw = useCallback(() => {
    if (drawPendingTimer.current) { clearTimeout(drawPendingTimer.current); drawPendingTimer.current = null; }
    pendingDrawEvt.current = null;
  }, []);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder:  () => true,
    onStartShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponderCapture:  () => false,

    onPanResponderGrant: (evt) => {
      const touches = evt.nativeEvent.touches;
      if (touches.length >= 2) {
        cancelPendingDraw();
        cancelAirbrush();
        if (isDrawing.current) { endStroke(); isDrawing.current = false; }
        isNavigating.current = true;
        prevDist.current = getTouchDist(touches[0], touches[1]);
        prevMid.current  = getTouchMid(touches[0], touches[1]);
        return;
      }
      const touch = touches[0];
      pendingDrawEvt.current = { pageX: touch.pageX, pageY: touch.pageY, force: touch.force };
      drawPendingTimer.current = setTimeout(() => {
        drawPendingTimer.current = null;
        const e = pendingDrawEvt.current;
        pendingDrawEvt.current = null;
        if (!e || isNavigating.current) return;
        const tool = toolRef.current;
        if (tool === 'select') return;
        const vp = vpRef.current;
        const w  = screenToWorld(e.pageX, e.pageY, vp);
        const pressure = e.force > 0 ? e.force : DEFAULT_PRESSURE;
        const maxOp = getBrushConfig(tool).defaultOpacityMax;
        const op = Math.min(opacityRef.current, maxOp);

        if (tool === 'eraser') {
          const mode = eraserModeRef.current;
          if (mode === 'stroke') {
            // Stroke eraser: delete whole strokes within radius
            eraseAt(w.x, w.y, sizeRef.current / vp.scale);
          } else if (mode === 'smudge') {
            // Smudge: semi-transparent bg stroke for soft blending
            isDrawing.current = true;
            beginStroke(w.x, w.y, pressure, 'eraser', CANVAS_BG, sizeRef.current * 1.5, 0.3, vp.scale);
          } else {
            // Spot eraser: draw bg-colored stroke on top
            isDrawing.current = true;
            beginStroke(w.x, w.y, pressure, 'eraser', CANVAS_BG, sizeRef.current, 1.0, vp.scale);
          }
        } else {
          isDrawing.current = true;
          const nib = tool === 'calligraphy' ? nibAngleRef.current : undefined;
          beginStroke(w.x, w.y, pressure, tool, colorRef.current, sizeRef.current, op, vp.scale, nib);
          // Start airbrush spray timer
          if (tool === 'airbrush') {
            startAirbrushTimer(w.x, w.y, pressure);
          }
        }
        redraw();
      }, 60);
    },

    onPanResponderMove: (evt) => {
      const touches = evt.nativeEvent.touches;
      if (touches.length >= 2) {
        if (drawPendingTimer.current) cancelPendingDraw();
        cancelAirbrush();
        if (isDrawing.current) { endStroke(); isDrawing.current = false; }
        isNavigating.current = true;
        const dist = getTouchDist(touches[0], touches[1]);
        const mid  = getTouchMid(touches[0], touches[1]);
        if (prevDist.current > 0) {
          const delta = dist / prevDist.current;
          if (delta > 0.1 && delta < 10) {
            vpRef.current = applyZoom(vpRef.current, delta, mid.x, mid.y);
          }
        }
        if (prevMid.current.x !== 0 || prevMid.current.y !== 0) {
          vpRef.current = applyPan(vpRef.current, mid.x - prevMid.current.x, mid.y - prevMid.current.y);
        }
        prevDist.current = dist;
        prevMid.current  = mid;
        redraw();
        return;
      }
      if (!isDrawing.current) return;
      const touch = touches[0];
      if (!touch) return;
      const tool = toolRef.current;
      const vp   = vpRef.current;
      const w    = screenToWorld(touch.pageX, touch.pageY, vp);
      const pressure = touch.force > 0 ? touch.force : DEFAULT_PRESSURE;

      if (tool === 'eraser' && eraserModeRef.current === 'stroke') {
        eraseAt(w.x, w.y, sizeRef.current / vp.scale);
      } else {
        continueStroke(w.x, w.y, pressure);
        // Update airbrush hold position
        if (tool === 'airbrush') {
          lastDrawPos.current = { x: w.x, y: w.y, pressure };
        }
      }
      redraw();
    },

    onPanResponderRelease: () => {
      cancelPendingDraw();
      cancelAirbrush();
      isNavigating.current = false;
      prevDist.current = 0;
      prevMid.current  = { x: 0, y: 0 };
      if (isDrawing.current) { endStroke(); isDrawing.current = false; redraw(); }
    },

    onPanResponderTerminate: () => {
      cancelPendingDraw();
      cancelAirbrush();
      isNavigating.current = false;
      prevDist.current = 0;
      prevMid.current  = { x: 0, y: 0 };
      if (isDrawing.current) { endStroke(); isDrawing.current = false; redraw(); }
    },
  }), [beginStroke, continueStroke, endStroke, eraseAt, redraw, cancelPendingDraw, cancelAirbrush, startAirbrushTimer]);

  // Canvas ref for screen-grab save
  const canvasRef = useRef(null);
  const exportRef = useRef(null);
  const [exportVP, setExportVP] = useState(null);

  // Save — screen grab of current view
  const handleSave = useCallback(async () => {
    try {
      if (!canvasRef.current) { Alert.alert('Error', 'Canvas not ready.'); return; }
      const uri = await captureRef(canvasRef, { format: 'png', quality: 1.0 });
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) { Alert.alert('Sharing not available'); return; }
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Save current view' });
    } catch (e) {
      Alert.alert('Save failed', e.message || 'Something went wrong.');
    }
  }, []);

  // Export — PNG (high-res raster) for sharing, Vector for infinite zoom
  const doExportPNG = useCallback(async () => {
    try {
      if (strokes.length === 0 && images.length === 0) {
        Alert.alert('Empty', 'Nothing to export.'); return;
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const s of strokes) for (const p of s.points) {
        if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
      }
      for (const img of images) {
        if (img.x < minX) minX = img.x; if (img.y < minY) minY = img.y;
        if (img.x + img.width > maxX) maxX = img.x + img.width;
        if (img.y + img.height > maxY) maxY = img.y + img.height;
      }
      if (!isFinite(minX)) { Alert.alert('Empty', 'Nothing to export.'); return; }

      const pad = 50;
      const contentW = maxX - minX + pad * 2;
      const contentH = maxY - minY + pad * 2;
      const LONG = 2048;
      const aspect = contentW / contentH;
      const expW = aspect >= 1 ? LONG : Math.round(LONG * aspect);
      const expH = aspect >= 1 ? Math.round(LONG / aspect) : LONG;
      const scale = Math.min(expW / contentW, expH / contentH);
      const tx = (expW - contentW * scale) / 2 - (minX - pad) * scale;
      const ty = (expH - contentH * scale) / 2 - (minY - pad) * scale;

      setExportVP({ scale, translateX: tx, translateY: ty, expW, expH });
      setTimeout(async () => {
        try {
          if (!exportRef.current) throw new Error('Export view not ready.');
          const uri = await captureRef(exportRef, { format: 'png', quality: 1.0, pixelRatio: 2 });
          setExportVP(null);
          const canShare = await Sharing.isAvailableAsync();
          if (!canShare) { Alert.alert('Sharing not available'); return; }
          await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Export canvas' });
        } catch (e) { setExportVP(null); Alert.alert('Export failed', e.message); }
      }, 350);
    } catch (e) { Alert.alert('Export failed', e.message); }
  }, [strokes, images]);

  const doExportSVG = useCallback(async () => {
    try {
      await exportSVG(strokes, images);
    } catch (e) {
      Alert.alert('Export failed', e.message || 'Something went wrong.');
    }
  }, [strokes, images]);

  const handleExport = useCallback(() => {
    if (strokes.length === 0 && images.length === 0) {
      Alert.alert('Empty', 'Nothing to export.');
      return;
    }
    const buttons = [
      { text: 'Cancel', style: 'cancel' },
      { text: 'PNG', onPress: doExportPNG },
    ];
    if (isPremium) {
      buttons.push({ text: 'Vector', onPress: doExportSVG });
    } else {
      buttons.push({ text: 'Vector *', onPress: () => setShowPremium(true) });
    }
    Alert.alert('Export format', 'PNG is a flat image. Vector exports as an interactive HTML — open in Chrome to pinch-zoom infinitely and see every micro detail.', buttons);
  }, [strokes, images, doExportPNG, doExportSVG, isPremium]);

  // Image import
  const handleImportImage = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permission needed', 'Please allow photo access.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    const vp = vpRef.current;
    const cx = (SW / 2 - vp.translateX) / vp.scale;
    const cy = (SH / 2 - vp.translateY) / vp.scale;
    const maxW = (SW * 0.6) / vp.scale;
    const maxH = (SH * 0.6) / vp.scale;
    const aspect = (asset.width || 1) / (asset.height || 1);
    let iw = maxW, ih = iw / aspect;
    if (ih > maxH) { ih = maxH; iw = ih * aspect; }
    addImage(asset.uri, cx - iw / 2, cy - ih / 2, iw, ih);
  }, [addImage, SW, SH]);

  const handleClear = useCallback(() => {
    Alert.alert('Clear canvas?', 'This will remove everything. You can undo.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: clearCanvas },
    ]);
  }, [clearCanvas]);

  const handleResetZoom = useCallback(() => {
    vpRef.current = { ...DEFAULT_VIEWPORT };
    redraw();
  }, [redraw]);

  const vp = vpRef.current;
  const visibleStrokes = strokes.filter(s => isStrokeVisible(s, vp, SW, SH));
  const visibleImages  = images.filter(i => isImageVisible(i, vp, SW, SH));

  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers}>
        <View ref={canvasRef} style={StyleSheet.absoluteFill} collapsable={false}>
          <CanvasRenderer
            strokes={visibleStrokes}
            images={visibleImages}
            viewport={vp}
            width={SW}
            height={SH}
          />
        </View>
      </View>

      <ZoomIndicator scale={vp.scale} onResetZoom={handleResetZoom} theme={resolvedTheme} />
      <View style={styles.badge} pointerEvents="none">
        <Text style={styles.badgeTxt}>{strokes.length} strokes</Text>
      </View>

      {/* Toggle toolbar visibility */}
      {(() => {
        const tt = TOOLBAR_THEME[resolvedTheme] || TOOLBAR_THEME.dark;
        return (
          <TouchableOpacity
            style={[styles.toggleBtn, { backgroundColor: tt.bar, borderColor: tt.border }]}
            onPress={() => setShowToolbar(v => !v)}
            activeOpacity={0.6}
          >
            <Text style={[styles.toggleTxt, { color: tt.text }]}>•••</Text>
          </TouchableOpacity>
        );
      })()}

      {showToolbar && (
        <Toolbar
          activeTool={activeTool}   onToolChange={setActiveTool}
          activeColor={activeColor} onColorChange={setActiveColor}
          brushSize={brushSize}     onBrushSizeChange={setBrushSize}
          opacity={opacity}         onOpacityChange={setOpacity}
          eraserMode={eraserMode}   onEraserModeChange={setEraserMode}
          nibAngle={nibAngle}       onNibAngleChange={setNibAngle}
          onUndo={undo}             onRedo={redo}
          canUndo={canUndo()}       canRedo={canRedo()}
          onImportImage={handleImportImage}
          onSave={handleSave}
          onExport={handleExport}
          onClear={handleClear}
          onHome={onGoHome}
          onShowSettings={() => setShowSettings(true)}
          isPremium={isPremium}
          onShowPremium={() => setShowPremium(true)}
          theme={resolvedTheme}
        />
      )}

      {showPremium && <PremiumModal onClose={() => setShowPremium(false)} />}
      {showSettings && <SettingsModal themeMode={themeMode} onClose={() => setShowSettings(false)} />}

      {showWelcome && (
        <WelcomeModal
          onClose={() => {
            setShowWelcome(false);
            AsyncStorage.setItem(WELCOME_KEY, '1');
          }}
          onShowPremium={() => setShowPremium(true)}
        />
      )}

      {/* Hidden off-screen view for full-canvas PNG export */}
      {exportVP && (
        <View style={styles.exportOffscreen}>
          <View ref={exportRef} style={{ width: exportVP.expW, height: exportVP.expH }} collapsable={false}>
            <CanvasRenderer
              strokes={strokes}
              images={images}
              viewport={exportVP}
              width={exportVP.expW}
              height={exportVP.expH}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: CANVAS_BG },
  badge: {
    position: 'absolute', top: 48, left: 14,
    backgroundColor: 'rgba(0,0,0,0.1)',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  badgeTxt: { color: 'rgba(0,0,0,0.35)', fontSize: 11 },
  toggleBtn: {
    position: 'absolute',
    top: 46,
    alignSelf: 'center',
    backgroundColor: 'rgba(18,18,22,0.6)',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  toggleTxt: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 2,
  },
  exportOffscreen: {
    position: 'absolute',
    left: -9999,
    top: 0,
    opacity: 0,
  },
});
