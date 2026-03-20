import React, { memo } from 'react';
import Svg, { Path, G, Image as SvgImage, Rect } from 'react-native-svg';
import { buildStrokePath, buildCalligraphyPath, buildPaintbrushPath, pressureWidth, pressureOpacity } from '../utils/strokePath';
import { worldToScreen } from '../utils/viewport';
import { getBrushConfig } from '../config/brushes';
import { CANVAS_BG } from '../config/theme';

const BACKGROUND_COLOR = CANVAS_BG;

const StrokePath = memo(function StrokePath({ stroke, viewport }) {
  if (stroke.points.length === 0) return null;

  const screenPoints = stroke.points.map(p => ({
    ...worldToScreen(p.x, p.y, viewport),
    pressure: p.pressure,
  }));

  const isEraser = stroke.tool === 'eraser';
  const color = isEraser ? BACKGROUND_COLOR : stroke.color;
  const brushCfg = getBrushConfig(stroke.tool);
  const avgPressure = stroke.points.reduce((s, p) => s + (p.pressure ?? 0.5), 0) / stroke.points.length;

  // Scale baseWidth so strokes maintain correct proportions at any zoom.
  // Filled-outline tools (pen, calligraphy) are inherently zoom-proof — no cap needed.
  const zoomRatio = viewport.scale / (stroke.drawingScale || 1);
  const scaledWidth = stroke.baseWidth * zoomRatio;

  // ── Calligraphy: filled outline with direction-dependent width ──
  if (stroke.tool === 'calligraphy') {
    const d = buildCalligraphyPath(screenPoints, scaledWidth, stroke.nibAngle);
    if (!d) return null;
    const opacity = pressureOpacity(avgPressure, stroke.opacity, stroke.tool);
    return <Path d={d} fill={color} stroke="none" opacity={opacity} fillRule="nonzero" />;
  }

  // ── Airbrush: overlapping wide path segments for smooth spray + buildup ──
  if (stroke.tool === 'airbrush') {
    const SEG = 12;
    const segments = [];
    for (let i = 0; i < screenPoints.length; i += SEG) {
      const start = Math.max(0, i - 1);
      segments.push(screenPoints.slice(start, Math.min(screenPoints.length, i + SEG)));
    }
    // Cap stroke width — GPU chokes on 20k+ px wide anti-aliased strokes at extreme zoom
    const sw = Math.min(scaledWidth * 2.5, 600);
    return (
      <G>
        {segments.map((seg, i) => {
          const d = buildStrokePath(seg, scaledWidth, stroke.tool);
          if (!d) return null;
          const segAvgP = seg.reduce((s, p) => s + (p.pressure ?? 0.5), 0) / seg.length;
          return (
            <Path
              key={i}
              d={d}
              stroke={color}
              fill={seg.length === 1 ? color : 'none'}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={stroke.opacity * (0.08 + segAvgP * 0.12)}
            />
          );
        })}
      </G>
    );
  }

  // ── Pen (paintbrush): single filled outline — clean, solid, no banding ──
  // Smooth Catmull-Rom filled polygon with pressure-responsive width and
  // taper. One Path element — zero banding, zoom-proof, performant.
  if (stroke.tool === 'pen' && screenPoints.length >= 2) {
    const d = buildPaintbrushPath(screenPoints, scaledWidth, 1.0, 0, 0);
    if (!d) return null;
    return <Path d={d} fill={color} stroke="none" opacity={stroke.opacity} />;
  }

  // ── Standard stroked path (pencil, marker, fineliner, highlighter, eraser) ──
  // Cap strokeWidth at 2000px — these tools use SVG stroke rendering which
  // is expensive for the GPU at extreme widths. At 2000px the stroke already
  // fills the viewport so no visual detail is lost.
  const d = buildStrokePath(screenPoints, scaledWidth, stroke.tool);
  if (!d) return null;

  const strokeWidth = Math.min(pressureWidth(avgPressure, scaledWidth, stroke.tool), 2000);
  const isSinglePoint = stroke.points.length === 1;
  const opacity = pressureOpacity(avgPressure, stroke.opacity, stroke.tool);

  // Pencil gets a grainy dash pattern
  const dashArray = stroke.tool === 'pencil' ? `${Math.max(1, strokeWidth * 0.6)},${Math.max(0.5, strokeWidth * 0.25)}` : undefined;

  return (
    <Path
      d={d}
      stroke={isSinglePoint ? 'none' : color}
      fill={isSinglePoint ? color : 'none'}
      strokeWidth={strokeWidth}
      strokeLinecap={brushCfg.linecap}
      strokeLinejoin={brushCfg.linejoin}
      opacity={opacity}
      strokeDasharray={dashArray}
    />
  );
});

const CanvasImage = memo(function CanvasImage({ image, viewport }) {
  const tl = worldToScreen(image.x, image.y, viewport);
  const br = worldToScreen(image.x + image.width, image.y + image.height, viewport);
  const sw = br.x - tl.x;
  const sh = br.y - tl.y;

  return (
    <SvgImage
      href={{ uri: image.uri }}
      x={tl.x}
      y={tl.y}
      width={sw}
      height={sh}
      preserveAspectRatio="xMidYMid meet"
    />
  );
});

function CanvasRenderer({ strokes, images, viewport, width, height }) {
  return (
    <Svg
      width={width}
      height={height}
      style={{ position: 'absolute', top: 0, left: 0 }}
      pointerEvents="none"
    >
      {/* Explicit background — prevents transparent/inverted capture when saving */}
      <Rect x={0} y={0} width={width} height={height} fill={BACKGROUND_COLOR} />

      {/* Images render below strokes */}
      {images.map(img => (
        <CanvasImage key={img.id} image={img} viewport={viewport} />
      ))}

      {/* Strokes */}
      {strokes.map(stroke => (
        <StrokePath key={stroke.id} stroke={stroke} viewport={viewport} />
      ))}
    </Svg>
  );
}

export default memo(CanvasRenderer);
