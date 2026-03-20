/**
 * ZoomIndicator.js
 * Top-right HUD showing current zoom level.
 * Always visible. Double-tap to reset zoom to 100%.
 */

import React, { memo, useRef, useCallback } from 'react';
import { Text, StyleSheet, TouchableOpacity } from 'react-native';
import { TOOLBAR_THEME } from '../config/theme';

function ZoomIndicator({ scale, onResetZoom, theme = 'dark' }) {
  const t = TOOLBAR_THEME[theme] || TOOLBAR_THEME.dark;
  const lastTapRef = useRef(0);

  const handlePress = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < 350) {
      // Double-tap → reset zoom
      if (onResetZoom) onResetZoom();
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  }, [onResetZoom]);

  const pct = scale * 100;
  let label;
  if (pct >= 1e9)       label = `${(pct / 1e9).toFixed(1)}B%`;
  else if (pct >= 1e6)  label = `${(pct / 1e6).toFixed(1)}M%`;
  else if (pct >= 1e4)  label = `${(pct / 1e3).toFixed(1)}k%`;
  else if (pct >= 10)   label = `${Math.round(pct)}%`;
  else                  label = `${pct.toFixed(1)}%`;

  return (
    <TouchableOpacity
      style={[styles.container, { backgroundColor: t.bar, borderColor: t.border }]}
      onPress={handlePress}
      activeOpacity={0.7}
    >
      <Text style={[styles.text, { color: t.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export default memo(ZoomIndicator);

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 52,
    right: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  text: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.5,
  },
});
