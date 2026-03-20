/**
 * ImageOverlay.js
 * Renders draggable handles over each canvas image.
 * Shown only when activeTool === 'select'.
 *
 * Uses RNGH v2 Gesture API (Gesture.Pan) consistent with InfiniteCanvas.js.
 */

import React, { memo, useRef, useMemo } from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import { worldToScreen } from '../utils/viewport';

function ImageHandle({ image, viewport, onUpdate, onRemove }) {
  const tl = worldToScreen(image.x, image.y, viewport);
  const br = worldToScreen(image.x + image.width, image.y + image.height, viewport);
  const sw = Math.max(br.x - tl.x, 20);
  const sh = Math.max(br.y - tl.y, 20);

  // BUG-12 fix: drag origin must survive re-renders — use refs, not let variables.
  const dragOrigin = useRef({ imgX: 0, imgY: 0, startTx: 0, startTy: 0 });

  const panGesture = useMemo(() => Gesture.Pan()
    .onBegin(() => {
      // Capture world-space image position and gesture start translation.
      dragOrigin.current = {
        imgX:    image.x,
        imgY:    image.y,
        startTx: 0,
        startTy: 0,
      };
    })
    .onUpdate((e) => {
      // e.translationX/Y is cumulative from gesture start — no delta needed.
      const dx = e.translationX / viewport.scale;
      const dy = e.translationY / viewport.scale;
      onUpdate(image.id, {
        x: dragOrigin.current.imgX + dx,
        y: dragOrigin.current.imgY + dy,
      });
    })
    .runOnJS(true),
  // Re-create gesture only when image position or viewport scale changes.
  [image.id, image.x, image.y, viewport.scale, onUpdate]);

  return (
    <GestureDetector gesture={panGesture}>
      <View
        style={[
          styles.handle,
          { left: tl.x, top: tl.y, width: sw, height: sh },
        ]}
      >
        {/* Delete button — sits outside gesture detector's touch area */}
        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={() => onRemove(image.id)}
          hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
        >
          <Text style={styles.deleteTxt}>✕</Text>
        </TouchableOpacity>
        {/* Corner drag indicator */}
        <View style={styles.corner} pointerEvents="none" />
      </View>
    </GestureDetector>
  );
}

const ImageHandleMemo = memo(ImageHandle);

function ImageOverlay({ images, viewport, onUpdateImage, onRemoveImage, visible }) {
  if (!visible) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {images.map(img => (
        <ImageHandleMemo
          key={img.id}
          image={img}
          viewport={viewport}
          onUpdate={onUpdateImage}
          onRemove={onRemoveImage}
        />
      ))}
    </View>
  );
}

export default memo(ImageOverlay);

const styles = StyleSheet.create({
  handle: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: 'rgba(108,99,255,0.8)',
    borderRadius: 4,
  },
  deleteBtn: {
    position: 'absolute',
    top: -14,
    right: -14,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,80,80,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  deleteTxt: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  corner: {
    position: 'absolute',
    bottom: -5,
    right: -5,
    width: 10,
    height: 10,
    backgroundColor: 'rgba(108,99,255,0.9)',
    borderRadius: 2,
  },
});

