/**
 * strokePath.js
 * Converts an array of {x, y, pressure} world-space points into a smooth
 * SVG path string using Catmull-Rom → cubic Bézier conversion.
 *
 * Also provides specialized path builders for calligraphy (filled outline
 * with direction-dependent width) and data for airbrush (spray dots).
 */

/**
 * Build an SVG path `d` string for a stroke, already transformed to screen space.
 */
export function buildStrokePath(screenPoints, baseWidth, tool) {
  if (screenPoints.length === 0) return '';

  if (screenPoints.length === 1) {
    const p = screenPoints[0];
    const r = Math.max(0.5, pressureWidth(p.pressure, baseWidth, tool) / 2);
    return `M ${p.x} ${p.y - r} a ${r} ${r} 0 1 0 0.001 0 Z`;
  }

  if (screenPoints.length < 4) {
    const pts = screenPoints;
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${pts[i].x} ${pts[i].y}`;
    }
    return d;
  }

  return catmullRomPath(screenPoints);
}

/**
 * Build a FILLED path for calligraphy strokes using quad-stamp rendering.
 *
 * Instead of one big self-intersecting polygon (which breaks when the stroke
 * doubles back due to fill-rule cancellation), this builds MANY SMALL QUADS —
 * one per consecutive point pair. Each quad connects the nib position at
 * point[i] to point[i+1], simulating a flat nib dragged across paper.
 *
 * All quads are wound clockwise so overlapping quads (from backtracking)
 * always ADD area with fillRule="nonzero" — never cancel out.
 *
 * Width variation is automatic: when the stroke moves perpendicular to the
 * nib, quads are wide; when parallel, quads are narrow. No direction
 * computation needed for the offset — the nib direction is fixed.
 *
 * Must be rendered with fillRule="nonzero" on the SVG Path element.
 */
export function buildCalligraphyPath(screenPoints, baseWidth, nibAngle) {
  if (screenPoints.length === 0) return '';

  if (screenPoints.length === 1) {
    const p = screenPoints[0];
    const r = Math.max(1, baseWidth * (p.pressure ?? 0.5) * 0.7);
    return `M ${p.x} ${p.y - r} a ${r} ${r} 0 1 0 0.001 0 Z`;
  }

  const NIB_ANGLE = nibAngle ?? Math.PI / 4; // default 45° nib
  const total = screenPoints.length;

  // Fixed nib direction — constant for the entire stroke
  const nc = Math.cos(NIB_ANGLE);
  const ns = Math.sin(NIB_ANGLE);

  // Pre-compute smoothed pressures and half-widths at each point
  const hw = new Array(total);
  for (let i = 0; i < total; i++) {
    const p0 = screenPoints[Math.max(0, i - 1)].pressure ?? 0.5;
    const p1 = screenPoints[i].pressure ?? 0.5;
    const p2 = screenPoints[Math.min(total - 1, i + 1)].pressure ?? 0.5;
    hw[i] = baseWidth * ((p0 + p1 * 2 + p2) / 4) * 0.75;
  }

  let d = '';

  // Build connecting quads between consecutive nib positions.
  // Each quad is a separate closed sub-path to avoid self-intersection.
  // All quads are forced to clockwise winding for correct nonzero fill.
  for (let i = 0; i < total - 1; i++) {
    const p1 = screenPoints[i], p2 = screenPoints[i + 1];
    const w1 = hw[i], w2 = hw[i + 1];

    // Nib corners at point i
    const ax = p1.x + nc * w1, ay = p1.y + ns * w1;
    const bx = p1.x - nc * w1, by = p1.y - ns * w1;
    // Nib corners at point i+1
    const cx = p2.x + nc * w2, cy = p2.y + ns * w2;
    const ex = p2.x - nc * w2, ey = p2.y - ns * w2;

    // Signed area of quad A-C-E-B (shoelace formula)
    // Positive → CCW, Negative → CW
    const area = (ax * cy - cx * ay) + (cx * ey - ex * cy)
               + (ex * by - bx * ey) + (bx * ay - ax * by);

    if (area > 0) {
      // CCW → reverse to CW: A→B→E→C
      d += `M${ax.toFixed(1)},${ay.toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}L${ex.toFixed(1)},${ey.toFixed(1)}L${cx.toFixed(1)},${cy.toFixed(1)}Z`;
    } else {
      // Already CW: A→C→E→B
      d += `M${ax.toFixed(1)},${ay.toFixed(1)}L${cx.toFixed(1)},${cy.toFixed(1)}L${ex.toFixed(1)},${ey.toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}Z`;
    }
  }

  return d;
}

/**
 * Build a FILLED outline path for paintbrush strokes.
 *
 * Uses smooth Catmull-Rom edges with per-point pressure width, start/end
 * taper, subtle edge waviness, and per-layer center drift. Rendered as
 * multiple layered filled polygons (no strokeWidth) — zoom-proof.
 *
 * The waviness and center drift are decorrelated per layer via layerIndex,
 * so adjacent layers' edges don't align — reducing perceived banding.
 *
 * @param {Array} screenPoints  Screen-space points with .x, .y, .pressure
 * @param {number} baseWidth    Scaled brush width in screen pixels
 * @param {number} widthScale   0–1 fraction of full width (for layering)
 * @param {number} waveSeed     Seed for deterministic edge waviness
 * @param {number} layerIndex   Layer index for waviness/drift decorrelation
 */
export function buildPaintbrushPath(screenPoints, baseWidth, widthScale, waveSeed, layerIndex) {
  if (screenPoints.length === 0) return '';

  if (screenPoints.length === 1) {
    const p = screenPoints[0];
    const pr = p.pressure ?? 0.5;
    const r = Math.max(0.5, baseWidth * (0.3 + pr * 0.9) * widthScale / 2);
    return `M ${p.x} ${p.y - r} a ${r} ${r} 0 1 0 0.001 0 Z`;
  }

  const total = screenPoints.length;
  const left = [];
  const right = [];
  const li = layerIndex || 0;

  for (let i = 0; i < total; i++) {
    const pt = screenPoints[i];

    // ── Smoothed pressure (3-point weighted average) ──
    const p0 = (screenPoints[Math.max(0, i - 1)].pressure ?? 0.5);
    const p1 = (pt.pressure ?? 0.5);
    const p2 = (screenPoints[Math.min(total - 1, i + 1)].pressure ?? 0.5);
    const smoothP = (p0 + p1 * 2 + p2) / 4;

    // ── Per-point width ──
    const rawHalfW = baseWidth * (0.3 + smoothP * 0.9) * widthScale / 2;

    // ── Taper: smooth fade-in at start, fade-out at end ──
    const taper = paintbrushTaper(i, total);

    // ── Edge waviness decorrelated per layer (single sin, fast) ──
    const wave = 1 + Math.sin(i * 2.3 + li * 8.7) * 0.12 * taper;

    const halfW = Math.max(0.3, rawHalfW * taper * wave);

    // ── Stroke direction (central difference) ──
    let dx, dy;
    if (i === 0) {
      dx = screenPoints[1].x - pt.x;
      dy = screenPoints[1].y - pt.y;
    } else if (i === total - 1) {
      dx = pt.x - screenPoints[i - 1].x;
      dy = pt.y - screenPoints[i - 1].y;
    } else {
      dx = screenPoints[i + 1].x - screenPoints[i - 1].x;
      dy = screenPoints[i + 1].y - screenPoints[i - 1].y;
    }

    // ── Perpendicular offset ──
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // ── Per-layer center drift (breaks concentric ring pattern) ──
    const drift = Math.sin(i * 1.1 + li * 5.9) * baseWidth * 0.03 * taper;
    const cx = pt.x + nx * drift;
    const cy = pt.y + ny * drift;

    left.push({ x: cx + nx * halfW, y: cy + ny * halfW });
    right.push({ x: cx - nx * halfW, y: cy - ny * halfW });
  }

  // ── Build closed path: forward along right, backward along left ──
  let d = `M ${right[0].x.toFixed(2)} ${right[0].y.toFixed(2)}`;

  if (right.length >= 4) {
    for (let i = 0; i < right.length - 1; i++) {
      const r0 = right[Math.max(0, i - 1)];
      const r1 = right[i];
      const r2 = right[i + 1];
      const r3 = right[Math.min(right.length - 1, i + 2)];
      const cp1x = r1.x + (r2.x - r0.x) / 6;
      const cp1y = r1.y + (r2.y - r0.y) / 6;
      const cp2x = r2.x - (r3.x - r1.x) / 6;
      const cp2y = r2.y - (r3.y - r1.y) / 6;
      d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${r2.x.toFixed(2)} ${r2.y.toFixed(2)}`;
    }
  } else {
    for (let i = 1; i < right.length; i++) {
      d += ` L ${right[i].x.toFixed(2)} ${right[i].y.toFixed(2)}`;
    }
  }

  // Connect to left side (reversed)
  const lastLeft = left[left.length - 1];
  d += ` L ${lastLeft.x.toFixed(2)} ${lastLeft.y.toFixed(2)}`;

  if (left.length >= 4) {
    for (let i = left.length - 1; i > 0; i--) {
      const l0 = left[Math.min(left.length - 1, i + 1)];
      const l1 = left[i];
      const l2 = left[i - 1];
      const l3 = left[Math.max(0, i - 2)];
      const cp1x = l1.x + (l2.x - l0.x) / 6;
      const cp1y = l1.y + (l2.y - l0.y) / 6;
      const cp2x = l2.x - (l3.x - l1.x) / 6;
      const cp2y = l2.y - (l3.y - l1.y) / 6;
      d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${l2.x.toFixed(2)} ${l2.y.toFixed(2)}`;
    }
  } else {
    for (let i = left.length - 2; i >= 0; i--) {
      d += ` L ${left[i].x.toFixed(2)} ${left[i].y.toFixed(2)}`;
    }
  }

  d += ' Z';
  return d;
}

/** Smooth taper for paintbrush start/end. */
function paintbrushTaper(i, total) {
  if (total <= 2) return 1;
  const t = i / (total - 1);
  const fadeIn = smoothstep(0, 0.1, t);
  const fadeOut = smoothstep(0, 0.12, 1 - t);
  return (0.15 + 0.85 * fadeIn) * (0.15 + 0.85 * fadeOut);
}

/** Hermite smoothstep interpolation. */
function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Returns the stroke width in screen pixels for a given pressure value.
 */
export function pressureWidth(pressure, baseWidth, tool) {
  const p = pressure ?? 0.5;
  switch (tool) {
    case 'marker':
      return baseWidth * (0.9 + p * 0.2);
    case 'eraser':
      return baseWidth;
    case 'pencil':
      return Math.max(1, baseWidth * (0.2 + p * 0.6));
    case 'calligraphy':
      return Math.max(0.5, baseWidth * (0.1 + p * 1.4));
    case 'fineliner':
      return Math.max(0.5, baseWidth * 0.15);
    case 'highlighter':
      return baseWidth * (2.5 + p * 0.5);
    case 'airbrush':
      return baseWidth * (1.2 + p * 0.8);
    case 'pen':
    default:
      return Math.max(1, baseWidth * (0.3 + p * 0.9));
  }
}

/**
 * Returns pressure-modulated opacity for tools that vary opacity with pressure.
 */
export function pressureOpacity(pressure, baseOpacity, tool) {
  const p = pressure ?? 0.5;
  switch (tool) {
    case 'pencil':
      return baseOpacity * (0.3 + p * 0.7);
    case 'airbrush':
      return baseOpacity * (0.15 + p * 0.85);
    default:
      return baseOpacity;
  }
}

/**
 * Catmull-Rom spline → cubic Bézier path string.
 */
function catmullRomPath(pts) {
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
}
