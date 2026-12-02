import { Easing } from 'remotion';

// Design tokens taken from the X-Ray website (website/css/styles.css) so the video matches the product.
export const C = {
  bg: '#050A16',
  bg2: '#0A1630',
  surface: 'rgba(14, 24, 46, 0.80)',
  surfaceSolid: '#0E182E',
  line: 'rgba(140, 180, 230, 0.14)',
  text: '#E8EEF8',
  muted: '#8B9BB8',
  dim: '#5A6A88',
  xray: '#2DD4BF', // primary teal: scan / brand glow
  brand: '#22B8F0', // secondary sky blue
  gold: '#F5B942',
  good: '#34D399',
  warn: '#FBBF24',
  bad: '#F87171',
  onAccent: '#04121F', // text on teal/sky buttons
};
export const BTN = `linear-gradient(135deg, ${C.xray}, ${C.brand})`;

// System-installed Sora/Inter are used when present (fast, deterministic); *Web faces are bundled fallbacks.
export const HEAD = "'Sora', 'SoraWeb', 'Inter', 'InterWeb', sans-serif";
export const FONT = "'Inter', 'InterWeb', system-ui, sans-serif";
export const MONO = "'JetBrains Mono', 'JBMonoWeb', monospace";

export const FPS = 30;

// "Professional trust" motion preset (fintech): ~21f, no overshoot for fades/pushes.
export const EASE = Easing.bezier(0, 0, 0.2, 1);
export const EASE_IO = Easing.bezier(0.45, 0, 0.2, 1);
// Landing with a tiny settle (only for things that "land").
export const EASE_LAND = Easing.bezier(0.2, 1.25, 0.4, 1);
export const DUR = 21;
