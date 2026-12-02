import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, Img, staticFile } from 'remotion';
import { C, DUR, EASE, FONT, HEAD, MONO } from './theme';

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** 0→1 progress starting at `delay` lasting `dur` frames. */
export const useP = (delay: number, dur = DUR, ease = EASE) => {
  const f = useCurrentFrame();
  return interpolate(f, [delay, delay + dur], [0, 1], { ...clamp, easing: ease });
};

export const mix = (p: number, a: number, b: number) => a + (b - a) * p;

/** Scene wrapper: fades in at start, fades/pushes out at the end. */
export const Scene: React.FC<{ children: React.ReactNode; dur: number; out?: number }> = ({ children, dur, out = 12 }) => {
  const f = useCurrentFrame();
  const a = interpolate(f, [0, 12], [0, 1], { ...clamp, easing: EASE });
  const b = interpolate(f, [dur - out, dur], [1, 0], { ...clamp, easing: EASE });
  const s = interpolate(f, [dur - out, dur], [1, 1.03], clamp);
  return (
    <AbsoluteFill style={{ opacity: Math.min(a, b), transform: `scale(${s})`, fontFamily: FONT, color: C.text }}>
      {children}
    </AbsoluteFill>
  );
};

export const FadeUp: React.FC<{ delay?: number; children: React.ReactNode; y?: number; style?: React.CSSProperties; dur?: number }> = ({
  delay = 0,
  children,
  y = 28,
  style,
  dur = DUR,
}) => {
  const p = useP(delay, dur);
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * y}px)`, filter: `blur(${(1 - p) * 6}px)`, ...style }}>{children}</div>;
};

/** Word-by-word reveal for headlines. */
export const Words: React.FC<{ text: string; delay?: number; stagger?: number; style?: React.CSSProperties; color?: (w: string, i: number) => string | undefined }> = ({
  text,
  delay = 0,
  stagger = 3,
  style,
  color,
}) => {
  const f = useCurrentFrame();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 0.28em', fontFamily: HEAD, letterSpacing: '-0.01em', ...style }}>
      {text.split(' ').map((w, i) => {
        const p = interpolate(f, [delay + i * stagger, delay + i * stagger + 18], [0, 1], { ...clamp, easing: EASE });
        return (
          <span key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 0.35}em)`, filter: `blur(${(1 - p) * 8}px)`, display: 'inline-block', color: color?.(w, i) }}>
            {w}
          </span>
        );
      })}
    </div>
  );
};

export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; glow?: string }> = ({ children, style, glow }) => (
  <div
    style={{
      background: C.surface,
      border: `1px solid ${C.line}`,
      borderRadius: 24,
      boxShadow: `0 30px 80px rgba(0,0,0,0.45)${glow ? `, 0 0 60px ${glow}33, inset 0 0 0 1px ${glow}55` : ''}`,
      backdropFilter: 'blur(12px)',
      ...style,
    }}
  >
    {children}
  </div>
);

export const Pill: React.FC<{ children: React.ReactNode; color?: string; style?: React.CSSProperties }> = ({ children, color = C.xray, style }) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 10,
      padding: '10px 22px',
      borderRadius: 999,
      border: `1.5px solid ${color}66`,
      background: `${color}14`,
      color,
      fontWeight: 600,
      fontSize: 26,
      ...style,
    }}
  >
    {children}
  </div>
);

export const Kicker: React.FC<{ children: React.ReactNode; color?: string; delay?: number }> = ({ children, color = C.xray, delay = 0 }) => (
  <FadeUp delay={delay} y={12}>
    <div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: 6, textTransform: 'uppercase', color, display: 'flex', alignItems: 'center', gap: 14 }}>
      <span style={{ width: 36, height: 2, background: color, display: 'inline-block' }} />
      {children}
    </div>
  </FadeUp>
);

/** Persistent backdrop: deep navy, faint grid, drifting glows. */
export const Backdrop: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const gx = Math.sin(f / 240) * 120;
  const gy = Math.cos(f / 300) * 80;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(1400px 900px at 50% 40%, ${C.bg2} 0%, ${C.bg} 70%)` }}>
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${C.line} 1px, transparent 1px), linear-gradient(90deg, ${C.line} 1px, transparent 1px)`,
          backgroundSize: '80px 80px',
          backgroundPosition: `0px ${(f * 0.25) % 80}px`,
          opacity: 0.35,
          maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 75%)',
        }}
      />
      <div style={{ position: 'absolute', left: width * 0.2 + gx, top: height * 0.15 + gy, width: 900, height: 900, borderRadius: '50%', background: `radial-gradient(circle, ${C.brand}2e, transparent 65%)` }} />
      <div style={{ position: 'absolute', right: width * 0.1 - gx, bottom: -200 - gy, width: 800, height: 800, borderRadius: '50%', background: `radial-gradient(circle, ${C.xray}1c, transparent 65%)` }} />
    </AbsoluteFill>
  );
};

/** Horizontal X-ray scan beam at position y (px). */
export const ScanBeam: React.FC<{ y: number; width?: number | string; left?: number; opacity?: number }> = ({ y, width = '100%', left = 0, opacity = 1 }) => (
  <div style={{ position: 'absolute', left, top: y - 60, width, height: 120, opacity, pointerEvents: 'none' }}>
    <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, transparent, ${C.xray}22 45%, ${C.xray}33 50%, ${C.xray}22 55%, transparent)` }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 59, height: 2, background: C.xray, boxShadow: `0 0 24px 4px ${C.xray}aa` }} />
  </div>
);

/** NJ Wealth X-Ray wordmark. */
export const Logo: React.FC<{ size?: number }> = ({ size = 1 }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 22 * size }}>
    <div
      style={{
        width: 84 * size,
        height: 84 * size,
        borderRadius: 22 * size,
        background: `linear-gradient(145deg, ${C.xray}, ${C.brand})`,
        display: 'grid',
        placeItems: 'center',
        boxShadow: `0 0 40px ${C.xray}44`,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <svg width={54 * size} height={54 * size} viewBox="0 0 54 54">
        <circle cx="27" cy="27" r="19" fill="none" stroke={C.onAccent} strokeWidth="3" opacity="0.35" />
        <path d="M10 30 L19 30 L23 20 L29 38 L33 27 L44 27" fill="none" stroke={C.onAccent} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
    <div style={{ lineHeight: 1 }}>
      <div style={{ fontSize: 26 * size, fontWeight: 600, fontFamily: HEAD, color: C.muted, letterSpacing: 4 * size }}>NJ WEALTH</div>
      <div style={{ fontSize: 64 * size, fontWeight: 800, fontFamily: HEAD, letterSpacing: -1 * size, marginTop: 6 * size }}>
        X<span style={{ color: C.xray }}>-</span>Ray
      </div>
    </div>
  </div>
);

/** A browser frame that shows a real website screenshot (if supplied) or children. */
export const Browser: React.FC<{ children?: React.ReactNode; src?: string; url?: string; style?: React.CSSProperties; scrollY?: number }> = ({
  children,
  src,
  url = 'localhost:8080 · NJ Wealth X-Ray',
  style,
  scrollY = 0,
}) => (
  <div style={{ borderRadius: 22, overflow: 'hidden', border: `1px solid ${C.line}`, boxShadow: '0 40px 120px rgba(0,0,0,0.55)', background: '#0B1226', ...style }}>
    <div style={{ height: 52, display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px', background: '#0B1428', borderBottom: `1px solid ${C.line}` }}>
      {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => (
        <span key={c} style={{ width: 14, height: 14, borderRadius: 7, background: c, opacity: 0.85 }} />
      ))}
      <div style={{ marginLeft: 24, flex: 1, maxWidth: 560, height: 32, borderRadius: 10, background: '#060C1A', color: C.muted, fontSize: 18, display: 'flex', alignItems: 'center', padding: '0 16px', fontFamily: MONO }}>
        🔒 {url}
      </div>
    </div>
    <div style={{ position: 'relative', overflow: 'hidden', height: 'calc(100% - 52px)' }}>
      {src ? <Img src={staticFile(src)} style={{ width: '100%', display: 'block', transform: `translateY(${-scrollY}px)` }} /> : children}
    </div>
  </div>
);

export const Phone: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; w?: number; h?: number }> = ({ children, style, w = 430, h = 880 }) => (
  <div style={{ width: w, height: h, borderRadius: 64, padding: 14, background: 'linear-gradient(160deg,#2A3554,#0C1326)', boxShadow: '0 50px 120px rgba(0,0,0,0.6), inset 0 0 0 2px #3A4770', ...style }}>
    <div style={{ width: '100%', height: '100%', borderRadius: 52, overflow: 'hidden', background: '#0A1124', position: 'relative' }}>
      <div style={{ position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)', width: 120, height: 34, borderRadius: 20, background: '#000', zIndex: 5 }} />
      {children}
    </div>
  </div>
);

/** Lower-third caption that mirrors key VO phrases (for sound-off viewing). */
export const Footnote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, textAlign: 'center', fontSize: 18, color: C.dim, fontFamily: MONO, letterSpacing: 1 }}>{children}</div>
);

/* ---------- Real-page camera ----------
 * Shows a website screenshot (captured at 2x, CSS width `pageW`) inside a viewport of size w×h,
 * with a keyframed 2.5D-free camera: each key gives the page point (cx, cy) to centre and a zoom z
 * (z = 1 means the page's full CSS width fits the viewport width).
 */
export type CamKey = { f: number; cx: number; cy: number; z: number };
export const camAt = (keys: CamKey[], f: number) => {
  if (f <= keys[0].f) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (f <= b.f) {
      const t = EASE_IO_LOCAL((f - a.f) / Math.max(1, b.f - a.f));
      return { f, cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, z: a.z * Math.pow(b.z / a.z, t) };
    }
  }
  return keys[keys.length - 1];
};
const EASE_IO_LOCAL = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const PageShot: React.FC<{ src: string; w: number; h: number; keys: CamKey[]; pageW?: number; children?: React.ReactNode }> = ({ src, w, h, keys, pageW = 1920, children }) => {
  const f = useCurrentFrame();
  const c = camAt(keys, f);
  const k = (w / pageW) * c.z;
  return (
    <div style={{ width: w, height: h, overflow: 'hidden', position: 'relative', background: C.bg }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: pageW, transformOrigin: '0 0', transform: `translate(${w / 2 - c.cx * k}px, ${h / 2 - c.cy * k}px) scale(${k})` }}>
        <Img src={staticFile(src)} style={{ width: pageW, display: 'block' }} />
        {children /* overlays in page CSS px */}
      </div>
    </div>
  );
};

/** Soft highlight ring around a page-space box (use inside PageShot children). */
export const Spot: React.FC<{ x: number; y: number; w: number; h: number; p: number; color?: string; r?: number }> = ({ x, y, w, h, p, color = C.xray, r = 18 }) => (
  <div style={{ position: 'absolute', left: x - 8, top: y - 8, width: w + 16, height: h + 16, borderRadius: r, border: `3px solid ${color}`, boxShadow: `0 0 0 9999px rgba(3,7,16,${0.55 * p}), 0 0 40px ${color}88`, opacity: p, pointerEvents: 'none' }} />
);
