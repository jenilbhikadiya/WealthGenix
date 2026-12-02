import { Easing } from 'remotion';

// Design tokens — kept in one place so they can be re-skinned to match the X-Ray website.
export const C = {
  bg: '#060B1A',
  bg2: '#0A1430',
  surface: 'rgba(17, 29, 61, 0.78)',
  surfaceSolid: '#111D3D',
  line: 'rgba(120, 160, 255, 0.16)',
  text: '#EAF1FF',
  muted: '#8FA3C8',
  dim: '#5A6B8F',
  xray: '#5BE3FF', // scan / brand glow
  brand: '#2F6BFF', // NJ-blue primary
  good: '#2EE59D',
  warn: '#FFB547',
  bad: '#FF6B5B',
};

export const FONT = "'Jakarta', 'Plus Jakarta Sans', system-ui, sans-serif";
export const MONO = "'JBMono', 'JetBrains Mono', monospace";

export const FPS = 30;

// "Professional trust" motion preset (fintech): ~21f, no overshoot for fades/pushes.
export const EASE = Easing.bezier(0, 0, 0.2, 1);
export const EASE_IO = Easing.bezier(0.45, 0, 0.2, 1);
// Landing with a tiny settle (only for things that "land").
export const EASE_LAND = Easing.bezier(0.2, 1.25, 0.4, 1);
export const DUR = 21;
