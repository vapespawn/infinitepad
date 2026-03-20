/**
 * viewport.js
 * Utilities for managing the 2D affine transform between
 * "world space" (infinite canvas coords) and "screen space" (device pixels).
 *
 * Transform state = { scale, translateX, translateY }
 *
 * screen = world * scale + translate
 * world  = (screen - translate) / scale
 */

export const DEFAULT_VIEWPORT = {
  scale: 1,
  translateX: 0,
  translateY: 0,
};

// No hard limits on zoom — the canvas is truly infinite.
// We only guard against floating-point degenerate values.
export const MIN_SCALE = 1e-12;
export const MAX_SCALE = 1e15;

/**
 * Convert screen-space point to world-space point.
 */
export function screenToWorld(screenX, screenY, viewport) {
  const { scale, translateX, translateY } = viewport;
  return {
    x: (screenX - translateX) / scale,
    y: (screenY - translateY) / scale,
  };
}

/**
 * Convert world-space point to screen-space point.
 */
export function worldToScreen(worldX, worldY, viewport) {
  const { scale, translateX, translateY } = viewport;
  return {
    x: worldX * scale + translateX,
    y: worldY * scale + translateY,
  };
}

/**
 * Apply a pinch-zoom gesture.
 * @param {object} viewport  Current viewport
 * @param {number} scaleDelta  Multiplicative delta (e.g. 1.05 = 5% zoom in)
 * @param {number} focalX  Screen-space focal point X
 * @param {number} focalY  Screen-space focal point Y
 */
export function applyZoom(viewport, scaleDelta, focalX, focalY) {
  const newScale = clamp(viewport.scale * scaleDelta, MIN_SCALE, MAX_SCALE);
  const actualDelta = newScale / viewport.scale;

  // Keep focal point fixed in world space
  const newTranslateX = focalX - (focalX - viewport.translateX) * actualDelta;
  const newTranslateY = focalY - (focalY - viewport.translateY) * actualDelta;

  return { scale: newScale, translateX: newTranslateX, translateY: newTranslateY };
}

/**
 * Apply a pan gesture.
 */
export function applyPan(viewport, dx, dy) {
  return {
    ...viewport,
    translateX: viewport.translateX + dx,
    translateY: viewport.translateY + dy,
  };
}

/**
 * Check whether a stroke's bounding box is (roughly) visible in the viewport.
 * Used for culling off-screen strokes.
 */
export function isStrokeVisible(stroke, viewport, screenWidth, screenHeight) {
  if (stroke.points.length === 0) return false;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const margin = Math.min(stroke.baseWidth * viewport.scale, 200) + 20;
  const sMin = worldToScreen(minX, minY, viewport);
  const sMax = worldToScreen(maxX, maxY, viewport);

  return (
    sMax.x >= -margin &&
    sMax.y >= -margin &&
    sMin.x <= screenWidth + margin &&
    sMin.y <= screenHeight + margin
  );
}

/**
 * Check whether a canvas image is visible.
 */
export function isImageVisible(image, viewport, screenWidth, screenHeight) {
  const tl = worldToScreen(image.x, image.y, viewport);
  const br = worldToScreen(image.x + image.width, image.y + image.height, viewport);
  const margin = 20;
  return (
    br.x >= -margin &&
    br.y >= -margin &&
    tl.x <= screenWidth + margin &&
    tl.y <= screenHeight + margin
  );
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}
