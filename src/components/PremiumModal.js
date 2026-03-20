/**
 * PremiumModal.js
 * Dark overlay modal for upgrading to premium.
 * Uses expo-iap for real Google Play Billing in production.
 * Falls back to dev toggle in __DEV__ / Expo Go.
 */

import React, { memo, useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import * as premiumStore from '../stores/premiumStore';
import { PREMIUM_SKU, isIAPAvailable } from '../services/iap';

let useIAP = null;
try {
  // expo-iap only works in production builds — guard the import
  if (isIAPAvailable()) {
    useIAP = require('expo-iap').useIAP;
  }
} catch {
  // Expo Go or missing native module — use dev fallback
}

const FEATURES = [
  'HSV Color Wheel + Hex Input',
  'Calligraphy Brush',
  'Fine Liner Brush',
  'Highlighter Brush',
  'Airbrush',
  'Vector Export (infinite zoom)',
];

function PremiumModal({ onClose }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [price, setPrice] = useState('$1.99');

  // ── Real IAP (production builds only) ──
  const iap = useIAP
    ? useIAP({
        onPurchaseSuccess: async (purchase) => {
          try {
            // Non-consumable — finish without consuming
            await iap.finishTransaction({ purchase, isConsumable: false });
            await premiumStore.setPremiumUnlocked(true);
            setLoading(false);
            onClose();
          } catch (e) {
            setLoading(false);
            setError('Failed to finalize purchase. Please try restoring.');
            Alert.alert('IAP Debug', 'finishTransaction error: ' + (e?.message || String(e)));
          }
        },
        onPurchaseError: (err) => {
          setLoading(false);
          // User cancelled — not an error
          if (err?.code === 'E_USER_CANCELLED' || err?.message?.includes('cancel')) {
            setError(null);
            return;
          }
          setError(err?.message || 'Purchase failed. Please try again.');
          Alert.alert('IAP Debug', 'onPurchaseError: ' + JSON.stringify(err, null, 2));
        },
      })
    : null;

  // Log connection state for debugging
  useEffect(() => {
    if (iap) {
      Alert.alert('IAP Status', 'Connected: ' + String(iap.connected));
    } else {
      Alert.alert('IAP Status', 'useIAP hook not loaded — iap is null');
    }
  }, [iap?.connected]);

  // Fetch product info for real price
  useEffect(() => {
    if (!iap?.connected) return;

    iap.fetchProducts({ skus: [PREMIUM_SKU], type: 'in-app' })
      .then(() => {
        Alert.alert('IAP Debug', 'Products fetched: ' + JSON.stringify(iap.products?.map(p => p.productId)));
      })
      .catch((err) => {
        Alert.alert('IAP Debug', 'fetchProducts failed: ' + (err?.message || String(err)));
      });
  }, [iap?.connected]);

  // Update price from fetched products
  useEffect(() => {
    if (iap?.products?.length > 0) {
      const product = iap.products.find(p => p.productId === PREMIUM_SKU);
      if (product?.localizedPrice) {
        setPrice(product.localizedPrice);
      }
    }
  }, [iap?.products]);

  const handlePurchase = useCallback(async () => {
    setError(null);
    setLoading(true);

    // ── Dev fallback ──
    if (!iap) {
      if (__DEV__) {
        await premiumStore.setPremiumUnlocked(true);
        setLoading(false);
        onClose();
      } else {
        setLoading(false);
        setError('In-app purchases are not available.');
      }
      return;
    }

    // ── Real purchase ──
    try {
      // Timeout after 15s if Google Play doesn't respond
      const timeout = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Purchase timed out. Google Play may not be responding.')), 15000)
      );
      await Promise.race([
        iap.requestPurchase({
          request: {
            google: { skus: [PREMIUM_SKU] },
          },
          type: 'in-app',
        }),
        timeout,
      ]);
      // Result handled in onPurchaseSuccess / onPurchaseError callbacks
    } catch (err) {
      setLoading(false);
      if (err?.code === 'E_ALREADY_OWNED') {
        // Already purchased — just unlock
        await premiumStore.setPremiumUnlocked(true);
        onClose();
        return;
      }
      setError(err?.message || 'Purchase failed.');
      Alert.alert('IAP Debug', 'requestPurchase error: ' + (err?.message || String(err)));
    }
  }, [iap, onClose]);

  const handleRestore = useCallback(async () => {
    setError(null);
    setLoading(true);

    // ── Dev fallback ──
    if (!iap) {
      if (__DEV__) {
        await premiumStore.setPremiumUnlocked(true);
        setLoading(false);
        onClose();
      } else {
        setLoading(false);
        setError('Restore is not available.');
      }
      return;
    }

    // ── Real restore ──
    try {
      const purchases = await iap.getAvailablePurchases();
      const hasPremium = purchases?.some(p => p.productId === PREMIUM_SKU);
      if (hasPremium) {
        await premiumStore.setPremiumUnlocked(true);
        setLoading(false);
        Alert.alert('Restored!', 'Your premium purchase has been restored.');
        onClose();
      } else {
        setLoading(false);
        Alert.alert('No Purchase Found', 'No previous premium purchase was found for this account.');
      }
    } catch (err) {
      setLoading(false);
      setError(err?.message || 'Restore failed. Please try again.');
    }
  }, [iap, onClose]);

  return (
    <View style={styles.overlay}>
      <View style={styles.modal}>
        <Text style={styles.title}>Unlock Premium</Text>
        <Text style={styles.subtitle}>One-time purchase. No subscriptions.</Text>

        <View style={styles.featureList}>
          {FEATURES.map(f => (
            <View key={f} style={styles.featureRow}>
              <Text style={styles.check}>+</Text>
              <Text style={styles.featureText}>{f}</Text>
            </View>
          ))}
        </View>

        {error && (
          <Text style={styles.errorText}>{error}</Text>
        )}

        <TouchableOpacity
          style={[styles.purchaseBtn, loading && styles.purchaseBtnDisabled]}
          onPress={handlePurchase}
          activeOpacity={0.8}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.purchaseTxt}>Unlock All — {price}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.restoreBtn}
          onPress={handleRestore}
          activeOpacity={0.7}
          disabled={loading}
        >
          <Text style={styles.restoreTxt}>Restore Purchase</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.7}>
          <Text style={styles.closeTxt}>Not Now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default memo(PremiumModal);

const ACCENT = '#4a90d9';
const DARK = '#1a1a2e';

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
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
    marginBottom: 20,
  },
  featureList: {
    marginBottom: 24,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  check: {
    color: ACCENT,
    fontSize: 16,
    fontWeight: '700',
    marginRight: 10,
    width: 18,
    textAlign: 'center',
  },
  featureText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
  },
  errorText: {
    color: '#ff6b6b',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 12,
  },
  purchaseBtn: {
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  purchaseBtnDisabled: {
    opacity: 0.6,
  },
  purchaseTxt: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
  },
  restoreBtn: {
    alignItems: 'center',
    paddingVertical: 8,
    marginBottom: 4,
  },
  restoreTxt: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 13,
  },
  closeBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  closeTxt: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 14,
    fontWeight: '500',
  },
});
