/**
 * brushes.js
 * Centralized brush configuration registry.
 * Single source of truth for tool metadata, pressure curves, and premium gating.
 */

// Icon assets — require() must be static
const ICONS = {
  pen:         require('../../assets/paintbrush.png'),
  pencil:      require('../../assets/pencil.png'),
  marker:      require('../../assets/marker.png'),
  eraser:      require('../../assets/eraser.png'),
  calligraphy: require('../../assets/caligraphy.png'),
  fineliner:   require('../../assets/fineliner.png'),
  highlighter: require('../../assets/highlighter.png'),
  airbrush:    require('../../assets/airbrush.png'),
};

export const BRUSH_TYPES = {
  pen: {
    label: 'Pen',
    tool: 'pen',
    icon: ICONS.pen,
    premium: false,
    defaultOpacityMax: 1.0,
    linecap: 'round',
    linejoin: 'round',
  },
  pencil: {
    label: 'Pencil',
    tool: 'pencil',
    icon: ICONS.pencil,
    premium: false,
    defaultOpacityMax: 1.0,
    linecap: 'round',
    linejoin: 'round',
  },
  marker: {
    label: 'Marker',
    tool: 'marker',
    icon: ICONS.marker,
    premium: false,
    defaultOpacityMax: 0.6,
    linecap: 'round',
    linejoin: 'round',
  },
  eraser: {
    label: 'Erase',
    tool: 'eraser',
    icon: ICONS.eraser,
    premium: false,
    defaultOpacityMax: 1.0,
    linecap: 'round',
    linejoin: 'round',
  },
  calligraphy: {
    label: 'Calligraphy',
    tool: 'calligraphy',
    icon: ICONS.calligraphy,
    premium: true,
    defaultOpacityMax: 1.0,
    linecap: 'round',
    linejoin: 'round',
  },
  fineliner: {
    label: 'Fine Liner',
    tool: 'fineliner',
    icon: ICONS.fineliner,
    premium: true,
    defaultOpacityMax: 1.0,
    linecap: 'round',
    linejoin: 'round',
  },
  highlighter: {
    label: 'Highlighter',
    tool: 'highlighter',
    icon: ICONS.highlighter,
    premium: true,
    defaultOpacityMax: 0.4,
    linecap: 'butt',
    linejoin: 'bevel',
  },
  airbrush: {
    label: 'Airbrush',
    tool: 'airbrush',
    icon: ICONS.airbrush,
    premium: true,
    defaultOpacityMax: 0.7,
    linecap: 'round',
    linejoin: 'round',
  },
};

// Display order in toolbar
export const BRUSH_ORDER = [
  'pen', 'pencil', 'marker', 'eraser',
  'calligraphy', 'fineliner', 'highlighter', 'airbrush',
];

export function getBrushConfig(tool) {
  return BRUSH_TYPES[tool] || BRUSH_TYPES.pen;
}

export function isPremiumBrush(tool) {
  return BRUSH_TYPES[tool]?.premium ?? false;
}
