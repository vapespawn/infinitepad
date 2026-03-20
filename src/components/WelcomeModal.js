/**
 * WelcomeModal.js
 * First-launch onboarding modal with feature tips and premium upsell.
 * Only shown once — tracked via AsyncStorage.
 */

import React, { memo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';

const TIPS = [
  'Pinch to zoom & pan — your canvas is infinite',
  'Double-tap the zoom % to instantly reset your view',
  'Pen pressure controls stroke width & opacity',
  'Tap the eraser again to switch erase modes',
];

const PREMIUM_FEATURES = [
  'HSV Color Wheel + Hex Input',
  'Calligraphy Brush',
  'Fine Liner Brush',
  'Highlighter Brush',
  'Airbrush',
  'Vector Export (infinite zoom)',
];

function WelcomeModal({ onClose, onShowPremium }) {
  return (
    <View style={styles.overlay}>
      <View style={styles.modal}>
        <ScrollView showsVerticalScrollIndicator={false}>
          {/* Header */}
          <Text style={styles.title}>Welcome to InfinitePad</Text>
          <Text style={styles.subtitle}>
            Thank you for downloading! We built this app for artists, note-takers,
            and anyone who needs a canvas without boundaries.
          </Text>

          {/* Tips */}
          <Text style={styles.sectionTitle}>Quick Tips</Text>
          {TIPS.map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <Text style={styles.tipBullet}>{'>'}</Text>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}

          {/* Premium section */}
          <View style={styles.premiumSection}>
            <Text style={styles.sectionTitle}>Go Premium</Text>
            <Text style={styles.premiumSubtitle}>One-time purchase — $1.99, no subscriptions</Text>
            {PREMIUM_FEATURES.map(f => (
              <View key={f} style={styles.featureRow}>
                <Text style={styles.featurePlus}>+</Text>
                <Text style={styles.featureText}>{f}</Text>
              </View>
            ))}
            <TouchableOpacity
              style={styles.premiumBtn}
              activeOpacity={0.8}
              onPress={() => { onClose(); onShowPremium(); }}
            >
              <Text style={styles.premiumBtnTxt}>Unlock Premium</Text>
            </TouchableOpacity>
          </View>

          {/* Close */}
          <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={styles.closeTxt}>Start Drawing</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </View>
  );
}

export default memo(WelcomeModal);

const ACCENT = '#4a90d9';

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 110,
  },
  modal: {
    backgroundColor: '#1c1c2e',
    borderRadius: 24,
    padding: 26,
    width: '88%',
    maxWidth: 380,
    maxHeight: '82%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    elevation: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.55)',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 22,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 10,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
    paddingLeft: 4,
  },
  tipBullet: {
    color: ACCENT,
    fontSize: 13,
    fontWeight: '700',
    marginRight: 8,
    marginTop: 1,
    width: 14,
  },
  tipText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  premiumSection: {
    marginTop: 18,
    backgroundColor: 'rgba(74,144,217,0.08)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(74,144,217,0.15)',
  },
  premiumSubtitle: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.4)',
    marginBottom: 10,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  featurePlus: {
    color: ACCENT,
    fontSize: 14,
    fontWeight: '700',
    marginRight: 8,
    width: 14,
    textAlign: 'center',
  },
  featureText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
  },
  premiumBtn: {
    backgroundColor: ACCENT,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 12,
  },
  premiumBtnTxt: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  closeBtn: {
    marginTop: 18,
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
  },
  closeTxt: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});
