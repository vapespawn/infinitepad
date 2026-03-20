/**
 * iap.js
 * Thin wrapper around expo-iap for Google Play Billing.
 * Handles connection, product fetching, purchase, restore, and cleanup.
 *
 * Product ID must match what's configured in Google Play Console.
 */

import { Platform } from 'react-native';

export const PREMIUM_SKU = 'premium_unlock';

/**
 * Returns true if IAP is available (Android only for now).
 * In Expo Go / dev builds, IAP won't work — we fall back gracefully.
 */
export function isIAPAvailable() {
  return Platform.OS === 'android' && !__DEV__;
}
