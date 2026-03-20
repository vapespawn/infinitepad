/**
 * Toolbar.js — v7
 * Dynamic brushes, eraser mode picker, premium gating, dev toggle, theming.
 */

import React, { useState, useMemo, memo } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Image,
} from 'react-native';
import ColorPicker from './ColorPicker';
import { BRUSH_ORDER, BRUSH_TYPES } from '../config/brushes';
import { TOOLBAR_THEME } from '../config/theme';
import * as premiumStore from '../stores/premiumStore';

const SIZES = [2, 4, 8, 14, 22, 36];

function isLightColor(hex) {
  if (!hex || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5;
}
const ERASER_MODES = [
  { key: 'spot',    label: 'Spot' },
  { key: 'stroke',  label: 'Stroke' },
  { key: 'smudge',  label: 'Smudge' },
];

const NIB_ANGLES = [
  { deg: 0,  angle: 0,              label: '0°'  },
  { deg: 30, angle: Math.PI / 6,    label: '30°' },
  { deg: 45, angle: Math.PI / 4,    label: '45°' },
  { deg: 60, angle: Math.PI / 3,    label: '60°' },
  { deg: 90, angle: Math.PI / 2,    label: '90°' },
];

function Btn({ label, active, onPress, disabled, t }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.65}
      style={[styles.btn, active && { backgroundColor: t.active }, disabled && { opacity: t.disabled }]}
    >
      <Text style={[{ color: t.text, fontSize: 13, fontWeight: '500' }, active && { color: t.textActive }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Divider({ t }) {
  return <View style={[styles.divider, { backgroundColor: t.divider }]} />;
}

function Toolbar({
  activeTool, onToolChange,
  activeColor, onColorChange,
  brushSize, onBrushSizeChange,
  opacity, onOpacityChange,
  eraserMode, onEraserModeChange,
  nibAngle, onNibAngleChange,
  onUndo, onRedo, canUndo, canRedo,
  onImportImage, onSave, onExport, onClear, onHome, onShowSettings,
  isPremium, onShowPremium,
  theme = 'dark',
}) {
  const t = TOOLBAR_THEME[theme] || TOOLBAR_THEME.dark;

  const [showColors, setShowColors] = useState(false);
  const [showSizes,  setShowSizes]  = useState(false);
  const [showEraserModes, setShowEraserModes] = useState(false);
  const [showNibAngles,   setShowNibAngles]   = useState(false);

  const anyOpen = showColors || showSizes || showEraserModes || showNibAngles;
  const closeAll = () => { setShowColors(false); setShowSizes(false); setShowEraserModes(false); setShowNibAngles(false); };

  const barStyle = useMemo(() => ({
    backgroundColor: t.bar,
    borderColor: t.border,
    shadowColor: t.shadow,
  }), [t]);

  const popoverStyle = useMemo(() => ({
    backgroundColor: t.popover,
    borderColor: t.border,
  }), [t]);

  return (
    <View style={styles.outer} pointerEvents="box-none">

      {/* ── Fullscreen backdrop to dismiss popovers ── */}
      {anyOpen && (
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={closeAll}
        />
      )}

      {/* ── Color picker ── */}
      {showColors && (
        <View style={[styles.popover, popoverStyle]}>
          <ColorPicker color={activeColor} onChange={onColorChange} opacity={opacity} onOpacityChange={onOpacityChange} premium={isPremium} onShowPremium={onShowPremium} />
        </View>
      )}

      {/* ── Size picker ── */}
      {showSizes && (
        <View style={[styles.popover, popoverStyle]}>
          <View style={styles.sizeRow}>
            {SIZES.map(sz => (
              <TouchableOpacity
                key={sz}
                onPress={() => onBrushSizeChange(sz)}
                style={[styles.sizeBtn, sz === brushSize && { backgroundColor: t.active }]}
              >
                <View style={{
                  width:  Math.min(sz * 2 + 2, 32),
                  height: Math.min(sz * 2 + 2, 32),
                  borderRadius: 99,
                  backgroundColor: activeColor,
                  borderWidth: 1.5,
                  borderColor: isLightColor(activeColor) ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.5)',
                }} />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* ── Eraser mode picker ── */}
      {showEraserModes && (
        <View style={[styles.popover, popoverStyle]}>
          <View style={styles.eraserModeRow}>
            {ERASER_MODES.map(m => (
              <TouchableOpacity
                key={m.key}
                onPress={() => { onEraserModeChange(m.key); setShowEraserModes(false); }}
                style={[styles.eraserModeBtn, { backgroundColor: eraserMode === m.key ? t.eraserBtnActive : t.eraserBtn }]}
              >
                <Text style={{ color: eraserMode === m.key ? t.eraserTxtActive : t.eraserTxt, fontSize: 12, fontWeight: '500' }}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* ── Nib angle picker (calligraphy — premium) ── */}
      {showNibAngles && (
        <View style={[styles.popover, popoverStyle]}>
          <View style={styles.eraserModeRow}>
            {NIB_ANGLES.map(n => {
              const isActive = Math.abs((nibAngle ?? Math.PI / 4) - n.angle) < 0.01;
              return (
                <TouchableOpacity
                  key={n.deg}
                  onPress={() => { onNibAngleChange(n.angle); setShowNibAngles(false); }}
                  style={[styles.nibBtn, { backgroundColor: isActive ? t.eraserBtnActive : t.eraserBtn }]}
                >
                  {/* Visual nib line */}
                  <View style={[styles.nibLine, {
                    backgroundColor: isActive ? t.eraserTxtActive : t.eraserTxt,
                    transform: [{ rotate: `${-n.deg}deg` }],
                  }]} />
                  <Text style={{ color: isActive ? t.eraserTxtActive : t.eraserTxt, fontSize: 10, fontWeight: '500', marginTop: 3 }}>{n.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* ── Main bar ── */}
      <View style={[styles.bar, barStyle]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="always"
        >
          <Btn label="≡" onPress={onHome} t={t} />
          {onShowSettings && <Btn label="⚙" onPress={onShowSettings} t={t} />}
          <Divider t={t} />
          {BRUSH_ORDER.map(key => {
            const cfg = BRUSH_TYPES[key];
            const locked = cfg.premium && !isPremium;
            const isActive = activeTool === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => {
                  if (locked) return onShowPremium();
                  if (key === 'eraser' && activeTool === 'eraser') {
                    setShowEraserModes(v => !v);
                    setShowColors(false);
                    setShowSizes(false);
                    setShowNibAngles(false);
                    return;
                  }
                  if (key === 'calligraphy' && activeTool === 'calligraphy') {
                    setShowNibAngles(v => !v);
                    setShowColors(false);
                    setShowSizes(false);
                    setShowEraserModes(false);
                    return;
                  }
                  setShowEraserModes(false);
                  setShowNibAngles(false);
                  onToolChange(key);
                }}
                activeOpacity={0.65}
                style={[styles.brushBtn, isActive && { backgroundColor: t.active }]}
              >
                {cfg.icon ? (
                  <Image
                    source={cfg.icon}
                    style={[styles.brushIcon, locked && { opacity: t.iconLocked }]}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={[{ color: t.text, fontSize: 13, fontWeight: '500' }, isActive && { color: t.textActive }]}>
                    {cfg.label}
                  </Text>
                )}
                {locked && <Text style={[styles.lockBadge, { color: t.lockBadge }]}>*</Text>}
              </TouchableOpacity>
            );
          })}
          <Divider t={t} />
          <TouchableOpacity
            onPress={() => { setShowColors(v => !v); setShowSizes(false); setShowEraserModes(false); setShowNibAngles(false); }}
            style={[styles.swatch, { backgroundColor: activeColor, borderColor: showColors ? t.swatchActive : t.swatchBorder }]}
          />
          <Btn label="Size" active={showSizes} onPress={() => { setShowSizes(v => !v); setShowColors(false); setShowEraserModes(false); setShowNibAngles(false); }} t={t} />
          <Divider t={t} />
          <Btn label="Undo" onPress={onUndo} disabled={!canUndo} t={t} />
          <Btn label="Redo" onPress={onRedo} disabled={!canRedo} t={t} />
          <Divider t={t} />
          <Btn label="Image"  onPress={onImportImage} t={t} />
          <Btn label="Save"   onPress={onSave} t={t} />
          <Btn label="Export" onPress={onExport} t={t} />
          <Btn label="Clear"  onPress={onClear} t={t} />
          {/* Dev toggle for premium testing */}
          {__DEV__ && (
            <>
              <Divider t={t} />
              <Btn
                label={isPremium ? 'DEV:PRO' : 'DEV:FREE'}
                active={isPremium}
                onPress={() => premiumStore.togglePremiumDev()}
                t={t}
              />
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

export default memo(Toolbar);

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingBottom: 20,
  },
  backdrop: {
    position: 'absolute',
    top: -2000,
    bottom: 0,
    left: -500,
    right: -500,
  },
  bar: {
    borderRadius: 18,
    borderWidth: 1,
    elevation: 14,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    maxWidth: '96%',
  },
  scroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  btn: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    marginHorizontal: 2,
  },
  divider: {
    width: 1, height: 22,
    marginHorizontal: 6,
  },
  brushBtn: {
    padding: 6,
    borderRadius: 10,
    marginHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brushIcon: {
    width: 28,
    height: 28,
    borderRadius: 6,
  },
  lockBadge: {
    position: 'absolute',
    top: 1,
    right: 1,
    fontSize: 10,
    fontWeight: '700',
  },
  swatch: {
    width: 28, height: 28, borderRadius: 99,
    marginHorizontal: 6,
    borderWidth: 2,
  },

  // Popovers
  popover: {
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    elevation: 16,
    maxWidth: '96%',
  },
  sizeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  sizeBtn: {
    padding: 8, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    marginHorizontal: 3, minWidth: 40,
  },

  // Eraser mode
  eraserModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  eraserModeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginHorizontal: 3,
  },

  // Nib angle picker
  nibBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginHorizontal: 3,
    alignItems: 'center',
    minWidth: 40,
  },
  nibLine: {
    width: 18,
    height: 3,
    borderRadius: 1.5,
  },
});
