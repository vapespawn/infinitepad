/**
 * ColorPicker.js
 * HSV color wheel with saturation-brightness square, hex input, and preset swatches.
 */

import React, { useState, useCallback, useRef, useMemo, memo } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, PanResponder,
} from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop, Rect, Circle } from 'react-native-svg';

/* ── Color conversion helpers ── */

function hsvToRgb(h, s, v) {
  const i = Math.floor(h / 60) % 6;
  const f = h / 60 - Math.floor(h / 60);
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r, g, b;
  switch (i) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q; break;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

function hexToRgb(hex) {
  const clean = hex.replace(/^#/, '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.substring(0, 2), 16),
      parseInt(clean.substring(2, 4), 16),
      parseInt(clean.substring(4, 6), 16),
    ];
  }
  return null;
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (d !== 0) {
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
      case g: h = ((b - r) / d + 2) * 60; break;
      case b: h = ((r - g) / d + 4) * 60; break;
    }
  }
  return [h, s, v];
}

function hsvToHex(h, s, v) {
  const [r, g, b] = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

function hexToHsv(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return [0, 1, 0.1];
  return rgbToHsv(...rgb);
}

/* ── Wheel geometry constants ── */

const WHEEL_SIZE = 260;
const CX = WHEEL_SIZE / 2;
const CY = WHEEL_SIZE / 2;
const OUTER_R = 118;
const INNER_R = 85;
const SQ_HALF = Math.floor(INNER_R / Math.sqrt(2)) - 2;
const SQ_SIZE = SQ_HALF * 2;
const SQ_LEFT = CX - SQ_HALF;
const SQ_TOP = CY - SQ_HALF;

const SEG_COUNT = 72;

// Pre-computed wheel arc segments (static, never changes)
const WHEEL_SEGMENTS = (() => {
  const segs = [];
  for (let i = 0; i < SEG_COUNT; i++) {
    const a1 = (i / SEG_COUNT) * 2 * Math.PI - Math.PI / 2;
    const a2 = ((i + 1) / SEG_COUNT) * 2 * Math.PI - Math.PI / 2;
    const x1o = CX + OUTER_R * Math.cos(a1);
    const y1o = CY + OUTER_R * Math.sin(a1);
    const x2o = CX + OUTER_R * Math.cos(a2);
    const y2o = CY + OUTER_R * Math.sin(a2);
    const x1i = CX + INNER_R * Math.cos(a2);
    const y1i = CY + INNER_R * Math.sin(a2);
    const x2i = CX + INNER_R * Math.cos(a1);
    const y2i = CY + INNER_R * Math.sin(a1);
    const d = [
      `M${x1o},${y1o}`,
      `A${OUTER_R},${OUTER_R} 0 0,1 ${x2o},${y2o}`,
      `L${x1i},${y1i}`,
      `A${INNER_R},${INNER_R} 0 0,0 ${x2i},${y2i}`,
      'Z',
    ].join(' ');
    const hue = (i / SEG_COUNT) * 360;
    const [r, g, b] = hsvToRgb(hue, 1, 1);
    segs.push({ key: i, d, fill: rgbToHex(r, g, b) });
  }
  return segs;
})();

const PRESETS = [
  '#1a1a2e', '#16213e', '#0f3460',
  '#c0392b', '#e67e22', '#f1c40f',
  '#27ae60', '#1abc9c', '#2980b9',
  '#8e44ad', '#e91e63', '#795548',
  '#ffffff', '#bdc3c7', '#2c3e50',
];

/* ── Component ── */

function OpacitySlider({ value, onChange }) {
  const TRACK_W = 220;
  const trackRef = useRef(null);
  const trackXRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pct = (value - 10) / 90; // 10–100 range

  const handleLayout = useCallback(() => {
    if (trackRef.current) {
      trackRef.current.measureInWindow((x) => { trackXRef.current = x; });
    }
  }, []);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (evt) => {
      const rel = evt.nativeEvent.pageX - trackXRef.current;
      const p = Math.max(0, Math.min(1, rel / TRACK_W));
      onChangeRef.current(Math.round(10 + p * 90));
    },
    onPanResponderMove: (evt) => {
      const rel = evt.nativeEvent.pageX - trackXRef.current;
      const p = Math.max(0, Math.min(1, rel / TRACK_W));
      onChangeRef.current(Math.round(10 + p * 90));
    },
  }), []); // stable — uses refs

  return (
    <View style={opStyles.row}>
      <Text style={opStyles.label}>Opacity</Text>
      <View
        ref={trackRef}
        onLayout={handleLayout}
        style={[opStyles.track, { width: TRACK_W }]}
        {...panResponder.panHandlers}
      >
        <View style={[opStyles.fill, { width: pct * TRACK_W }]} />
        <View style={[opStyles.thumb, { left: pct * TRACK_W - 10 }]} />
      </View>
      <Text style={opStyles.value}>{value}%</Text>
    </View>
  );
}

const opStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 4,
  },
  label: { color: 'rgba(255,255,255,0.6)', fontSize: 12, width: 52 },
  track: {
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 12,
    position: 'relative',
    marginHorizontal: 8,
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    height: 24,
    backgroundColor: 'rgba(74,144,217,0.5)',
    borderRadius: 12,
  },
  thumb: {
    position: 'absolute',
    top: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#fff',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  value: { color: 'rgba(255,255,255,0.6)', fontSize: 12, width: 36, textAlign: 'right' },
});

function ColorPicker({ color, onChange, opacity, onOpacityChange, premium = true, onShowPremium }) {
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [hexInput, setHexInput] = useState(color);
  const dragging = useRef(null); // 'wheel' | 'square' | null
  const hsvRef = useRef(hsv);

  const hue = hsv[0], sat = hsv[1], val = hsv[2];
  const currentHex = hsvToHex(hue, sat, val);
  const pureHueHex = hsvToHex(hue, 1, 1);

  const updateFromTouch = useCallback((px, py) => {
    const dx = px - CX;
    const dy = py - CY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Determine which region: wheel ring or SV square
    if (dragging.current === 'wheel' ||
        (!dragging.current && dist >= INNER_R - 8 && dist <= OUTER_R + 8)) {
      dragging.current = 'wheel';
      let angle = Math.atan2(dy, dx) + Math.PI / 2;
      if (angle < 0) angle += 2 * Math.PI;
      const newHue = (angle / (2 * Math.PI)) * 360;
      const prev = hsvRef.current;
      const next = [newHue, prev[1], prev[2]];
      const hex = hsvToHex(...next);
      hsvRef.current = next;
      setHsv(next);
      setHexInput(hex);
      onChange(hex);
    } else if (dragging.current === 'square' ||
        (!dragging.current && px >= SQ_LEFT - 4 && px <= SQ_LEFT + SQ_SIZE + 4 &&
         py >= SQ_TOP - 4 && py <= SQ_TOP + SQ_SIZE + 4)) {
      dragging.current = 'square';
      const newSat = Math.max(0, Math.min(1, (px - SQ_LEFT) / SQ_SIZE));
      const newVal = Math.max(0, Math.min(1, 1 - (py - SQ_TOP) / SQ_SIZE));
      const prev = hsvRef.current;
      const next = [prev[0], newSat, newVal];
      const hex = hsvToHex(...next);
      hsvRef.current = next;
      setHsv(next);
      setHexInput(hex);
      onChange(hex);
    }
  }, [onChange]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (evt) => {
      dragging.current = null;
      updateFromTouch(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
    },
    onPanResponderMove: (evt) => {
      updateFromTouch(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
    },
    onPanResponderRelease: () => { dragging.current = null; },
    onPanResponderTerminate: () => { dragging.current = null; },
  }), [updateFromTouch]);

  // Hue indicator on wheel ring
  const hueAngle = (hue / 360) * 2 * Math.PI - Math.PI / 2;
  const hueMidR = (OUTER_R + INNER_R) / 2;
  const hueIX = CX + hueMidR * Math.cos(hueAngle);
  const hueIY = CY + hueMidR * Math.sin(hueAngle);

  // SV indicator in square
  const svIX = SQ_LEFT + sat * SQ_SIZE;
  const svIY = SQ_TOP + (1 - val) * SQ_SIZE;

  const handleHexSubmit = useCallback(() => {
    let hex = hexInput.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    const rgb = hexToRgb(hex);
    if (rgb) {
      const newHsv = rgbToHsv(...rgb);
      hsvRef.current = newHsv;
      setHsv(newHsv);
      const normalized = rgbToHex(...rgb);
      setHexInput(normalized);
      onChange(normalized);
    }
  }, [hexInput, onChange]);

  const handlePreset = useCallback((c) => {
    const newHsv = hexToHsv(c);
    hsvRef.current = newHsv;
    setHsv(newHsv);
    setHexInput(c);
    onChange(c);
  }, [onChange]);

  return (
    <View style={styles.container}>
      {premium ? (
        <>
          {/* ── HSV Wheel + SV Square ── */}
          <View style={styles.wheelWrap} {...panResponder.panHandlers}>
            <Svg width={WHEEL_SIZE} height={WHEEL_SIZE}>
              <Defs>
                <LinearGradient id="satGrad" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#ffffff" />
                  <Stop offset="1" stopColor={pureHueHex} />
                </LinearGradient>
                <LinearGradient id="valGrad" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                  <Stop offset="1" stopColor="#000000" stopOpacity="1" />
                </LinearGradient>
              </Defs>

              {/* Hue ring */}
              {WHEEL_SEGMENTS.map(seg => (
                <Path key={seg.key} d={seg.d} fill={seg.fill} />
              ))}

              {/* SV square: saturation then value overlay */}
              <Rect x={SQ_LEFT} y={SQ_TOP} width={SQ_SIZE} height={SQ_SIZE}
                    fill="url(#satGrad)" rx={4} />
              <Rect x={SQ_LEFT} y={SQ_TOP} width={SQ_SIZE} height={SQ_SIZE}
                    fill="url(#valGrad)" rx={4} />

              {/* SV indicator */}
              <Circle cx={svIX} cy={svIY} r={9}
                      fill="none" stroke="#fff" strokeWidth={2.5} />
              <Circle cx={svIX} cy={svIY} r={7}
                      fill="none" stroke="rgba(0,0,0,0.4)" strokeWidth={1} />

              {/* Hue indicator */}
              <Circle cx={hueIX} cy={hueIY} r={11}
                      fill="none" stroke="#fff" strokeWidth={3} />
              <Circle cx={hueIX} cy={hueIY} r={8.5}
                      fill={pureHueHex} stroke="rgba(0,0,0,0.3)" strokeWidth={1} />
            </Svg>
          </View>

          {/* ── Hex input + color preview ── */}
          <View style={styles.hexRow}>
            <View style={[styles.preview, { backgroundColor: currentHex }]}>
              {/* Checkered bg for contrast when color is dark */}
            </View>
            <TextInput
              style={styles.hexInput}
              value={hexInput}
              onChangeText={setHexInput}
              onSubmitEditing={handleHexSubmit}
              onBlur={handleHexSubmit}
              placeholder="#000000"
              placeholderTextColor="rgba(255,255,255,0.25)"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={7}
            />
          </View>
        </>
      ) : (
        <TouchableOpacity style={styles.unlockBtn} onPress={onShowPremium} activeOpacity={0.7}>
          <Text style={styles.unlockTxt}>Unlock Color Wheel *</Text>
        </TouchableOpacity>
      )}

      {/* ── Preset swatches (always visible) ── */}
      <View style={styles.presetRow}>
        {PRESETS.map(c => (
          <TouchableOpacity
            key={c}
            onPress={() => handlePreset(c)}
            style={[
              styles.presetDot,
              { backgroundColor: c },
              c === currentHex && styles.presetActive,
            ]}
          />
        ))}
      </View>

      {/* ── Opacity slider ── */}
      {onOpacityChange && (
        <OpacitySlider value={opacity} onChange={onOpacityChange} />
      )}
    </View>
  );
}

export default memo(ColorPicker);

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: 4 },
  wheelWrap: { marginBottom: 10 },
  hexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 8,
    width: '100%',
  },
  preview: {
    width: 34, height: 34, borderRadius: 8,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    marginRight: 10,
  },
  hexInput: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    color: '#fff',
    fontSize: 15,
    fontFamily: 'monospace',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  presetDot: {
    width: 28, height: 28, borderRadius: 14,
    margin: 3,
    borderWidth: 2, borderColor: 'transparent',
  },
  presetActive: { borderColor: '#fff' },
  unlockBtn: {
    backgroundColor: 'rgba(74,144,217,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(74,144,217,0.4)',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 24,
    marginBottom: 10,
    alignItems: 'center',
  },
  unlockTxt: {
    color: '#4a90d9',
    fontSize: 14,
    fontWeight: '600',
  },
});
