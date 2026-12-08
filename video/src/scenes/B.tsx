import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_IO, HEAD, MONO } from '../theme';
import { Browser, camAt, CamKey, Card, clamp, FadeUp, Kicker, mix, PageShot, Pill, Scene, Spot, useP } from '../ui';
import { SHOTS } from '../timeline';
import { inr } from '../data';
import L from '../../public/screens/layout.json';

const R = L.report;
const box = (k: keyof typeof R) => R[k] as { x: number; y: number; w: number; h: number };

/* Browser frame used for all real-site shots: 1640×820 content area (frame bottom at y≈1022, leaving a strip for disclaimers). */
export const BW = 1640;
export const BH = 820;
export const SiteFrame: React.FC<{ children: React.ReactNode; delay?: number; top?: number }> = ({ children, delay = 0, top = 150 }) => {
  const p = useP(delay, 24, EASE_IO);
  return (
    <div style={{ position: 'absolute', left: (1920 - BW) / 2, top, opacity: p, transform: `translateY(${(1 - p) * 60}px) scale(${mix(p, 0.97, 1)})` }}>
      <Browser style={{ width: BW, height: BH + 52 }}>{children}</Browser>
    </div>
  );
};

export const Disclaimer: React.FC<{ opacity?: number }> = ({ opacity = 1 }) => (
  <div style={{ position: 'absolute', left: 140, right: 140, bottom: 22, textAlign: 'center', fontSize: 19, lineHeight: 1.35, color: C.muted, opacity }}>
    Illustrative demo data. Past performance is not indicative of future returns. Mutual fund investments are subject to market risks; read all scheme-related documents carefully.
  </div>
);

export const Cursor: React.FC<{ x: number; y: number; press?: number; opacity?: number }> = ({ x, y, press = 0, opacity = 1 }) => (
  <div style={{ position: 'absolute', left: x, top: y, zIndex: 50, pointerEvents: 'none', opacity }}>
    {press > 0 && press < 1 ? (
      <div style={{ position: 'absolute', left: -44 * press, top: -44 * press, width: 88 * press, height: 88 * press, borderRadius: '50%', border: `3px solid ${C.xray}`, opacity: 1 - press }} />
    ) : null}
    <svg width="44" height="44" viewBox="0 0 24 24" style={{ transform: `scale(${press > 0 && press < 0.4 ? 0.86 : 1})`, filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.6))' }}>
      <path d="M4 2 L20 12 L12.5 13.5 L9 21 Z" fill="#fff" stroke="#050A16" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  </div>
);

/** Map a page point to screen coords given the same camera PageShot uses (for cursors outside the page layer). */
export const toScreen = (keys: CamKey[], f: number, px: number, py: number, top = 150) => {
  const c = camAt(keys, f);
  const k = (BW / 1920) * c.z;
  return { x: (1920 - BW) / 2 + BW / 2 + (px - c.cx) * k, y: top + 52 + BH / 2 + (py - c.cy) * k };
};

/* ---------- S05 Connect (real site: AA + manual tabs) ---------- */
export const S05: React.FC = () => {
  const s = SHOTS.s05_connect;
  const f = useCurrentFrame();
  const toManual = interpolate(f, [s.cue(1) - 6, s.cue(1) + 10], [0, 1], { ...clamp, easing: EASE });
  // scan-aa.png is a viewport shot with #scan scrolled to the top (scrollY ≈ 2261)
  const keysAA = [
    { f: 0, cx: 960, cy: 600, z: 1.15 },
    { f: s.cue(0) + 30, cx: 960, cy: 610, z: 1.45 },
    { f: s.dur, cx: 1000, cy: 640, z: 1.6 },
  ];
  const keysMan = [
    { f: 0, cx: 960, cy: 720, z: 1.3 },
    { f: s.dur, cx: 960, cy: 760, z: 1.4 },
  ];
  const press = interpolate(f, [s.cue(0) + 74, s.cue(0) + 92], [0, 1], clamp);
  const timer = useP(s.cue(2), 18);
  // cursor travels to "Give consent & fetch" (#aaBtn ≈ x1146, y2978 page → 717 in viewport)
  const btn = toScreen(keysAA, f, 1146, 2978 - 2261);
  const cx = interpolate(f, [s.cue(0) + 30, s.cue(0) + 70], [1500, btn.x], { ...clamp, easing: EASE_IO });
  const cy = interpolate(f, [s.cue(0) + 30, s.cue(0) + 70], [1000, btn.y], { ...clamp, easing: EASE_IO });
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Step 1 · Connect</Kicker>
      </div>
      <SiteFrame delay={0}>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <div style={{ position: 'absolute', inset: 0, opacity: 1 - toManual }}>
            <PageShot src="screens/scan-aa.png" w={BW} h={BH} keys={keysAA} />
          </div>
          <div style={{ position: 'absolute', inset: 0, opacity: toManual }}>
            <PageShot src="screens/scan-manual.png" w={BW} h={BH} keys={keysMan} />
          </div>
        </div>
      </SiteFrame>
      {toManual < 0.5 ? <Cursor x={cx} y={cy} press={press} opacity={interpolate(f, [s.cue(0) + 26, s.cue(0) + 34], [0, 1], clamp)} /> : null}
      <div style={{ position: 'absolute', right: 140, top: 62, display: 'flex', gap: 14 }}>
        <FadeUp delay={s.cue(0) + 10}>
          <Pill color={C.xray} style={{ fontSize: 24 }}>Consent first</Pill>
        </FadeUp>
        <div style={{ opacity: timer, transform: `scale(${mix(timer, 0.85, 1)})` }}>
          <Pill color={C.good} style={{ fontSize: 24 }}>Under 1 minute</Pill>
        </div>
      </div>
    </Scene>
  );
};

/* ---------- S06 Scan (real overlay) ---------- */
export const S06: React.FC = () => {
  const s = SHOTS.s06_scan;
  const f = useCurrentFrame();
  const swap = interpolate(f, [s.cue(4), s.cue(4) + 14], [0, 1], clamp);
  const keys = [
    { f: 0, cx: 960, cy: 540, z: 1.0 },
    { f: s.cue(1), cx: 960, cy: 600, z: 1.75 },
    { f: s.dur, cx: 960, cy: 620, z: 1.95 },
  ];
  const ai = useP(s.cue(7), 24);
  const sentence = 'Riya, your portfolio scores 54/100, and we found 3 money leaks.';
  const typed = Math.floor(interpolate(f, [s.cue(7) + 26, s.cue(7) + 100], [0, sentence.length], clamp));
  const checks = ['Cost', 'Overlap', 'Performance', 'Allocation', 'Goal gap'];
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Step 2 · The scan</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <PageShot src="screens/overlay-3.png" w={BW} h={BH} keys={keys} />
          <div style={{ position: 'absolute', inset: 0, opacity: swap }}>
            <PageShot src="screens/overlay-4.png" w={BW} h={BH} keys={keys} />
          </div>
        </div>
      </SiteFrame>
      {/* rule chips synced with the VO list */}
      <div style={{ position: 'absolute', right: 140, top: 62, display: 'flex', gap: 10 }}>
        {checks.map((c, i) => {
          const p = interpolate(f, [s.cue(2 + i), s.cue(2 + i) + 12], [0, 1], { ...clamp, easing: EASE });
          return (
            <div key={c} style={{ opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}>
              <Pill color={C.xray} style={{ fontSize: 22, padding: '8px 18px' }}>✓ {c}</Pill>
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 240, right: 240, bottom: 80, opacity: ai, transform: `translateY(${(1 - ai) * 40}px)` }}>
        <Card glow={C.xray} style={{ padding: '24px 32px', display: 'flex', alignItems: 'center', gap: 26, background: 'rgba(6,12,26,0.94)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
            <div style={{ padding: '10px 16px', borderRadius: 12, background: `${C.brand}22`, border: `1px solid ${C.brand}`, fontFamily: MONO, fontSize: 19, color: C.brand }}>Rules engine</div>
            <span style={{ color: C.xray, fontSize: 28 }}>→</span>
            <div style={{ padding: '10px 16px', borderRadius: 12, background: `${C.xray}22`, border: `1px solid ${C.xray}`, fontFamily: MONO, fontSize: 19, color: C.xray }}>Self-hosted Qwen</div>
            <span style={{ color: C.xray, fontSize: 28 }}>→</span>
          </div>
          <div style={{ fontSize: 29, fontWeight: 600, fontFamily: HEAD }}>
            “{sentence.slice(0, typed)}
            {typed < sentence.length ? <span style={{ color: C.xray }}>▍</span> : '”'}
          </div>
        </Card>
      </div>
    </Scene>
  );
};

/* ---------- S07 Score (real report) ---------- */
export const S07: React.FC = () => {
  const s = SHOTS.s07_score;
  const f = useCurrentFrame();
  const g = box('#scoreVal');
  const h = box('#aiHeadline');
  const keys = [
    { f: 0, cx: g.x + g.w / 2 + 10, cy: g.y + 30, z: 3.2 },
    { f: s.cue(1) + 30, cx: g.x + g.w / 2 + 10, cy: g.y + 30, z: 2.9 },
    { f: s.cue(2) + 6, cx: 960, cy: 3685, z: 1.35 },
    { f: s.cue(3) + 4, cx: h.x + h.w / 2, cy: h.y + 40, z: 1.95 },
    { f: s.dur, cx: h.x + h.w / 2, cy: h.y + 40, z: 2.05 },
  ];
  const spot = interpolate(f, [s.cue(3) + 10, s.cue(3) + 26], [0, 1], clamp);
  const label = useP(s.cue(0) + 4, 20);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>The result</Kicker>
      </div>
      <SiteFrame>
        <PageShot src="screens/report-full.png" w={BW} h={BH} keys={keys}>
          <Spot x={h.x} y={h.y} w={h.w} h={h.h} p={spot} color={C.bad} />
        </PageShot>
      </SiteFrame>
      <div style={{ position: 'absolute', right: 140, top: 62, display: 'flex', gap: 14, opacity: label }}>
        <Pill color={C.warn} style={{ fontSize: 24 }}>Wealth Health Score · 54 / 100</Pill>
        <div style={{ opacity: spot }}>
          <Pill color={C.bad} style={{ fontSize: 24 }}>3 money leaks found</Pill>
        </div>
      </div>
    </Scene>
  );
};

/* ---------- S08 Leaks: big animated number + the real finding card ---------- */
const Stage: React.FC<{ from: number; to: number; children: React.ReactNode }> = ({ from, to, children }) => {
  const f = useCurrentFrame();
  const a = interpolate(f, [from, from + 18], [0, 1], { ...clamp, easing: EASE });
  const b = to < 0 ? 1 : interpolate(f, [to - 10, to + 6], [1, 0], { ...clamp, easing: EASE });
  if (f < from - 1 || (to >= 0 && f > to + 8)) return null;
  return <AbsoluteFill style={{ opacity: Math.min(a, b), transform: `translateY(${(1 - a) * 40 - (1 - b) * 40}px)` }}>{children}</AbsoluteFill>;
};

const LeakHead: React.FC<{ n: number; title: string; color?: string }> = ({ n, title, color = C.bad }) => (
  <div style={{ position: 'absolute', left: 140, top: 190 }}>
    <div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: 6, color }}>{n ? `LEAK ${n} OF 3` : 'AND THE GOAL'}</div>
    <div style={{ fontSize: 62, fontWeight: 800, fontFamily: HEAD, marginTop: 14, maxWidth: 820, lineHeight: 1.12, letterSpacing: '-0.01em' }}>{title}</div>
  </div>
);

/** A real finding card cropped from the report, floating on the right with a slow push-in. */
const RealCard: React.FC<{ sel: string[]; from: number; w?: number }> = ({ sel, from, w = 700 }) => {
  const f = useCurrentFrame();
  const bs = sel.map((k) => box(k as keyof typeof R));
  const x0 = Math.min(...bs.map((b) => b.x)) - 14;
  const y0 = Math.min(...bs.map((b) => b.y)) - 14;
  const x1 = Math.max(...bs.map((b) => b.x + b.w)) + 14;
  const y1 = Math.max(...bs.map((b) => b.y + b.h)) + 14;
  const bw = x1 - x0;
  const bh = y1 - y0;
  const h = (w * bh) / bw;
  const t = interpolate(f, [from, from + 300], [0, 1], clamp);
  const keys = [{ f: 0, cx: x0 + bw / 2, cy: y0 + bh / 2, z: (1920 / bw) * (1 + 0.04 * t) }];
  const p = useP(from + 6, 26, EASE_IO);
  return (
    <div style={{ position: 'absolute', right: 140, top: 540 - h / 2 + 40, opacity: p, transform: `translateX(${(1 - p) * 80}px) perspective(1800px) rotateY(${mix(p, -12, -4)}deg)` }}>
      <div style={{ borderRadius: 22, overflow: 'hidden', border: `1px solid ${C.line}`, boxShadow: `0 40px 120px rgba(0,0,0,.6), 0 0 60px ${C.xray}22` }}>
        <PageShot src="screens/report-full.png" w={w} h={h} keys={keys} />
      </div>
      <div style={{ marginTop: 14, fontFamily: MONO, fontSize: 17, color: C.dim, letterSpacing: 2, textAlign: 'right' }}>LIVE X-RAY REPORT</div>
    </div>
  );
};

export const S08: React.FC = () => {
  const s = SHOTS.s08_leaks;
  const f = useCurrentFrame();
  const k = (i: number) => s.cue(i);
  const found = [k(0), k(2), k(4)].filter((x) => f >= x + 10).length;
  const cost = interpolate(f, [k(1), k(1) + 50], [0, 13845], { ...clamp, easing: EASE });
  const ov = interpolate(f, [k(3) - 6, k(3) + 40], [0, 90], { ...clamp, easing: EASE });
  const bars = interpolate(f, [k(5) + 6, k(5) + 50], [0, 1], { ...clamp, easing: EASE });
  const goal = interpolate(f, [k(6) + 40, k(6) + 110], [0, 64], { ...clamp, easing: EASE });
  const eq = interpolate(f, [k(6) + 10, k(6) + 50], [0, 96], { ...clamp, easing: EASE });
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, right: 140, top: 74, display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ fontFamily: MONO, color: C.muted, fontSize: 22, letterSpacing: 3 }}>RIYA'S X-RAY · 54 / 100</div>
        <div style={{ flex: 1 }} />
        {['Cost', 'Overlap', 'Performance'].map((t, i) => (
          <Pill key={t} color={i < found ? C.bad : C.dim} style={{ fontSize: 20, padding: '8px 18px', opacity: i < found ? 1 : 0.5 }}>
            {i < found ? '●' : '○'} {t}
          </Pill>
        ))}
      </div>

      <Disclaimer />
      <Stage from={k(0)} to={k(2)}>
        <LeakHead n={1} title="Paying more than she needs to" />
        <div style={{ position: 'absolute', left: 140, top: 500 }}>
          <div style={{ fontSize: 150, fontWeight: 800, fontFamily: HEAD, color: C.bad, fontVariantNumeric: 'tabular-nums', lineHeight: 1, letterSpacing: '-0.02em' }}>{inr(cost)}</div>
          <div style={{ fontSize: 34, color: C.muted, marginTop: 14 }}>extra cost a year, vs. similar funds</div>
        </div>
        <RealCard sel={['#findings > *:nth-child(1)']} from={k(0)} w={620} />
      </Stage>

      <Stage from={k(2)} to={k(4)}>
        <LeakHead n={2} title="Paying for diversification she doesn't have" color={C.warn} />
        <div style={{ position: 'absolute', left: 140, top: 520 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 26 }}>
            <span style={{ color: C.warn, fontWeight: 800, fontFamily: HEAD, fontSize: 150, lineHeight: 1 }}>{Math.round(ov)}%</span>
            <span style={{ fontSize: 34, color: C.muted }}>overlap</span>
          </div>
          <div style={{ fontSize: 34, color: C.muted, marginTop: 14, maxWidth: 760 }}>3 of her 5 funds hold mostly the same stocks</div>
        </div>
        <RealCard sel={['#findings > *:nth-child(2)']} from={k(2)} w={620} />
      </Stage>

      <Stage from={k(4)} to={k(6)}>
        <LeakHead n={3} title="One fund is far behind the market" />
        <div style={{ position: 'absolute', left: 140, top: 430, display: 'flex', alignItems: 'flex-end', gap: 70, height: 500 }}>
          {[
            { l: 'Zenith Value Fund', v: 2.1, c: C.bad },
            { l: 'Nifty 50', v: 12, c: C.xray },
          ].map((b) => (
            <div key={b.l} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, width: 260 }}>
              <div style={{ fontSize: 56, fontWeight: 800, fontFamily: HEAD, color: b.c }}>{(b.v * bars).toFixed(1)}%</div>
              <div style={{ width: 150, height: 27 * b.v * bars, borderRadius: '16px 16px 0 0', background: `linear-gradient(180deg, ${b.c}, ${b.c}44)`, boxShadow: `0 0 40px ${b.c}44` }} />
              <div style={{ fontSize: 24, fontWeight: 700, textAlign: 'center' }}>{b.l}</div>
            </div>
          ))}
        </div>
        <div style={{ position: 'absolute', left: 140, top: 950, fontFamily: MONO, fontSize: 18, color: C.dim }}>3-YEAR RETURN, PER YEAR (NIFTY 50 TRI)</div>
        <RealCard sel={['#findings > *:nth-child(3)']} from={k(4)} w={620} />
      </Stage>

      <Stage from={k(6)} to={-1}>
        <LeakHead n={0} title="Her home down payment is at risk" color={C.warn} />
        <div style={{ position: 'absolute', left: 140, top: 450, width: 820 }}>
          <div style={{ display: 'flex', gap: 60 }}>
            <div>
              <div style={{ fontSize: 96, fontWeight: 800, fontFamily: HEAD, color: C.warn, lineHeight: 1 }}>{Math.round(eq)}%</div>
              <div style={{ fontSize: 26, color: C.muted, marginTop: 8 }}>in equity</div>
            </div>
            <div>
              <div style={{ fontSize: 96, fontWeight: 800, fontFamily: HEAD, lineHeight: 1 }}>3 yrs</div>
              <div style={{ fontSize: 26, color: C.muted, marginTop: 8 }}>to her goal</div>
            </div>
          </div>
          <div style={{ marginTop: 50, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 28, color: C.muted }}>On track for</div>
            <div style={{ fontSize: 72, fontWeight: 800, fontFamily: HEAD, color: C.warn, lineHeight: 1 }}>{Math.round(goal)}%</div>
          </div>
          <div style={{ height: 34, borderRadius: 17, background: 'rgba(255,255,255,0.07)', marginTop: 18, overflow: 'hidden' }}>
            <div style={{ width: `${goal}%`, height: '100%', borderRadius: 17, background: `linear-gradient(90deg, ${C.xray}, ${C.warn})` }} />
          </div>
        </div>
        <RealCard sel={['#findings > *:nth-child(4)', '#findings > *:nth-child(5)']} from={k(6)} w={760} />
      </Stage>
    </Scene>
  );
};
