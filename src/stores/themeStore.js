/**
 * themeStore.js
 * Manages toolbar theme preference with AsyncStorage persistence.
 * Same subscription pattern as premiumStore.js.
 *
 * Modes: 'dark' | 'light' | 'system'
 */

import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'infinitepad_theme';

let _themeMode = 'dark'; // 'dark' | 'light' | 'system'
let _listeners = new Set();

function notify() { _listeners.forEach(fn => fn()); }

export function subscribe(fn) {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

export function getThemeMode() {
  return _themeMode;
}

export function getResolvedTheme() {
  if (_themeMode === 'system') {
    return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
  }
  return _themeMode;
}

export async function setThemeMode(mode) {
  _themeMode = mode;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Silently fail — state is in memory
  }
  notify();
}

export async function loadThemeState() {
  try {
    const val = await AsyncStorage.getItem(STORAGE_KEY);
    if (val === 'dark' || val === 'light' || val === 'system') {
      _themeMode = val;
    }
  } catch {
    _themeMode = 'dark';
  }
  notify();
}

// Re-notify when system appearance changes (matters when mode is 'system')
Appearance.addChangeListener(() => {
  if (_themeMode === 'system') notify();
});
