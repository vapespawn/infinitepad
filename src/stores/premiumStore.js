/**
 * premiumStore.js
 * Manages premium unlock state with AsyncStorage persistence.
 * Same subscription pattern as canvasStore.js.
 *
 * The actual IAP flow lives in PremiumModal.js (useIAP hook).
 * This store is the source of truth for premium state — components
 * subscribe here, and PremiumModal calls setPremiumUnlocked() on
 * successful purchase or restore.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'infinitepad_premium';

let _isPremium = false;
let _listeners = new Set();

function notify() { _listeners.forEach(fn => fn()); }

export function subscribe(fn) {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

export function isPremium() {
  return _isPremium;
}

export async function loadPremiumState() {
  try {
    const val = await AsyncStorage.getItem(STORAGE_KEY);
    _isPremium = val === 'true';
  } catch {
    _isPremium = false;
  }
  notify();
}

export async function setPremiumUnlocked(unlocked) {
  _isPremium = !!unlocked;
  try {
    await AsyncStorage.setItem(STORAGE_KEY, _isPremium ? 'true' : 'false');
  } catch {
    // Silently fail — state is in memory
  }
  notify();
}

/**
 * Dev-only toggle for testing premium features.
 * In production, this is a no-op.
 */
export async function togglePremiumDev() {
  if (!__DEV__) return;
  await setPremiumUnlocked(!_isPremium);
}
