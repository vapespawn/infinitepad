/**
 * SettingsModal.js
 * Settings overlay with theme selection (dark / light / system).
 */

import React, { memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Appearance } from 'react-native';
import * as themeStore from '../stores/themeStore';

const THEME_OPTIONS = [
  { key: 'dark',   label: 'Dark' },
  { key: 'light',  label: 'Light' },
  { key: 'system', label: 'System' },
];

function SettingsModal({ themeMode, onClose }) {
  const systemScheme = Appearance.getColorScheme() === 'light' ? 'Light' : 'Dark';

  return (
    <View style={styles.overlay}>
      <View style={styles.modal}>
        <Text style={styles.title}>Settings</Text>

        {/* Theme section */}
        <Text style={styles.sectionTitle}>Toolbar Theme</Text>
        <View style={styles.optionRow}>
          {THEME_OPTIONS.map(opt => {
            const isActive = themeMode === opt.key;
            const label = opt.key === 'system'
              ? `${opt.label} (${systemScheme})`
              : opt.label;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[styles.optionBtn, isActive && styles.optionBtnActive]}
                activeOpacity={0.7}
                onPress={() => themeStore.setThemeMode(opt.key)}
              >
                <Text style={[styles.optionTxt, isActive && styles.optionTxtActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Close */}
        <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.7}>
          <Text style={styles.closeTxt}>Done</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default memo(SettingsModal);

const ACCENT = '#4a90d9';

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  modal: {
    backgroundColor: '#1c1c2e',
    borderRadius: 24,
    padding: 28,
    width: '85%',
    maxWidth: 360,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    elevation: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.5)',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  optionRow: {
    marginBottom: 24,
  },
  optionBtn: {
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginBottom: 8,
  },
  optionBtnActive: {
    backgroundColor: 'rgba(74,144,217,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(74,144,217,0.4)',
  },
  optionTxt: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 15,
    fontWeight: '500',
  },
  optionTxtActive: {
    color: ACCENT,
    fontWeight: '600',
  },
  closeBtn: {
    alignItems: 'center',
    paddingVertical: 13,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
  },
  closeTxt: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});
