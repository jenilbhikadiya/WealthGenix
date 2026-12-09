import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_IO, EASE_LAND, HEAD, MONO } from '../theme';
import { Card, clamp, FadeUp, Kicker, Logo, mix, PageShot, Pill, Scene, Spot, useP, Words } from '../ui';
import { SHOTS } from '../timeline';
import { BH, BW, Cursor, Disclaimer, SiteFrame, toScreen } from './B';

/* ---------- S09 Actions: NJ switch cards → Invest → E-Wealth app; NJ client celebrates ---------- */
export const S09: React.FC = () => {
  const s = SHOTS.s09_actions;
  const f = useCurrentFrame();
  const pressAt = s.cue(2) + 6;
  const keys = [
    { f: 0, cx: 960, cy: 6031, z: 1.45 },
    { f: s.cue(1) + 50, cx: 960, cy: 6041, z: 1.5 },
    { f: pressAt - 4, cx: 960, cy: 6031, z: 1.5 },
    { f: pressAt + 40, cx: 1232, cy: 6616, z: 2.25 },
    { f: s.dur, cx: 1232, cy: 6616, z: 2.35 },
  ];
  const btn = toScreen(keys, Math.min(f, pressAt), 491, 5263, 150);
  const press = interpolate(f, [pressAt, pressAt + 18], [0, 1], clamp);
  const curIn = interpolate(f, [s.cue(2) - 30, s.cue(2) - 20], [0, 1], clamp);
  const cx = interpolate(f, [s.cue(2) - 30, pressAt - 2], [1500, btn.x], { ...clamp, easing: EASE_IO });
  const cy = interpolate(f, [s.cue(2) - 30, pressAt - 2], [1010, btn.y], { ...clamp, easing: EASE_IO });
  const storeSpot = interpolate(f, [pressAt + 40, pressAt + 56], [0, 1], clamp);
  const nj = interpolate(f, [s.cue(3) - 8, s.cue(3) + 14], [0, 1], { ...clamp, easing: EASE });
  const keysA = [
    { f: 0, cx: 960, cy: 440, z: 1.4 },
    { f: s.cue(4) - 4, cx: 960, cy: 460, z: 1.5 },
    { f: s.dur, cx: 960, cy: 470, z: 1.55 },
  ];
  const cele = interpolate(f, [s.cue(4), s.cue(4) + 16], [0, 1], clamp);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Step 3 · From finding to action</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <PageShot src="screens/report-full.png" w={BW} h={BH} keys={keys}>
            <Spot x={1120} y={6656} w={318} h={48} p={storeSpot} r={12} />
          </PageShot>
          <div style={{ position: 'absolute', inset: 0, opacity: nj }}>
            <PageShot src="screens/report-arjun.png" w={BW} h={BH} keys={keysA}>
              <Spot x={370} y={617} w={1180} h={92} p={cele} color={C.good} />
            </PageShot>
          </div>
        </div>
      </SiteFrame>
      {nj < 0.5 ? <Cursor x={cx} y={cy} press={press} opacity={curIn * (1 - interpolate(f, [pressAt + 12, pressAt + 20], [0, 1], clamp))} /> : null}
      <div style={{ position: 'absolute', right: 140, top: 62, display: 'flex', gap: 14 }}>
        <div style={{ opacity: 1 - nj }}>
          <FadeUp delay={s.cue(1)}>
            <Pill color={C.xray} style={{ fontSize: 24 }}>NJ Flexi Cap · 17.6% a year (3Y)</Pill>
          </FadeUp>
        </div>
        <div style={{ position: 'absolute', right: 0, opacity: nj, whiteSpace: 'nowrap' }}>
          <Pill color={C.good} style={{ fontSize: 24 }}>Already with NJ · 95 / 100</Pill>
        </div>
      </div>
      <Disclaimer opacity={1 - nj} />
    </Scene>
  );
};

/* ---------- S10 Fix with an NJ partner → call booked → lead in partner app ---------- */
export const S10: React.FC = () => {
  const s = SHOTS.s10_lead;
  const f = useCurrentFrame();
  const press1 = s.cue(1) + 30;
  const keys = [
    { f: 0, cx: 634, cy: 6616, z: 2.45 },
    { f: s.cue(1), cx: 634, cy: 6631, z: 2.6 },
    { f: s.cue(2) + 10, cx: 640, cy: 6541, z: 2.8 },
    { f: s.dur, cx: 640, cy: 6541, z: 2.9 },
  ];
  const btn = toScreen(keys, Math.min(f, press1), 530, 5942, 150);
  const p1 = interpolate(f, [press1, press1 + 18], [0, 1], clamp);
  const c1In = interpolate(f, [s.cue(1) - 10, s.cue(1)], [0, 1], clamp);
  const c1x = interpolate(f, [s.cue(1) - 10, press1 - 2], [1400, btn.x], { ...clamp, easing: EASE_IO });
  const c1y = interpolate(f, [s.cue(1) - 10, press1 - 2], [1000, btn.y], { ...clamp, easing: EASE_IO });
  const nameSpot = interpolate(f, [s.cue(2) + 6, s.cue(2) + 20], [0, 1], clamp);
  // booked state (1440-wide shot from the site): "Call booked" first, then the partner-app lead card
  const done = interpolate(f, [s.cue(3) - 6, s.cue(3) + 10], [0, 1], clamp);
  const keysD = [
    { f: 0, cx: 720, cy: 300, z: 1.75 },
    { f: s.cue(4) - 6, cx: 720, cy: 320, z: 1.8 },
    { f: s.cue(4) + 30, cx: 720, cy: 530, z: 2.05 },
    { f: s.dur, cx: 720, cy: 540, z: 2.12 },
  ];
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Step 4 · Fix with an NJ partner</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <PageShot src="screens/report-full.png" w={BW} h={BH} keys={keys}>
            <Spot x={370} y={6401} w={529} h={210} p={nameSpot} r={20} />
          </PageShot>
          <div style={{ position: 'absolute', inset: 0, opacity: done }}>
            <PageShot src="screens/lead-booked.png" w={BW} h={BH} keys={keysD} pageW={1440} />
          </div>
        </div>
      </SiteFrame>
      {done < 0.5 ? <Cursor x={c1x} y={c1y} press={p1} opacity={c1In * (1 - nameSpot)} /> : null}
      <div style={{ position: 'absolute', right: 140, top: 62, display: 'flex', gap: 14 }}>
        <div style={{ opacity: nameSpot * (1 - done) }}>
          <Pill color={C.xray} style={{ fontSize: 24 }}>Priya Shah · NJ partner · Surat</Pill>
        </div>
      </div>
      <div style={{ position: 'absolute', right: 140, top: 62, opacity: done }}>
        <Pill color={C.good} style={{ fontSize: 24 }}>Warm lead in the NJ Partner app</Pill>
      </div>
    </Scene>
  );
};

/* ---------- S11 Trust ---------- */
const Icon: React.FC<{ kind: 'consent' | 'server' | 'shield'; color: string }> = ({ kind, color }) => (
  <svg width="84" height="84" viewBox="0 0 84 84" fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'consent' && (
      <>
        <rect x="18" y="12" width="48" height="60" rx="8" />
        <path d="M30 30 H54 M30 42 H48" />
        <path d="M32 58 L38 64 L52 50" stroke={C.good} />
      </>
    )}
    {kind === 'server' && (
      <>
        <rect x="14" y="14" width="56" height="20" rx="5" />
        <rect x="14" y="40" width="56" height="20" rx="5" />
        <circle cx="24" cy="24" r="2.5" fill={color} />
        <circle cx="24" cy="50" r="2.5" fill={color} />
        <path d="M34 72 H50 M42 60 V72" />
      </>
    )}
    {kind === 'shield' && (
      <>
        <path d="M42 10 L68 20 V40 C68 56 56 68 42 74 C28 68 16 56 16 40 V20 Z" />
        <path d="M30 42 L39 51 L55 34" />
      </>
    )}
  </svg>
);

export const S11: React.FC = () => {
  const s = SHOTS.s11_trust;
  const f = useCurrentFrame();
  const pillars = [
    { kind: 'consent' as const, t: 'Consent first', d: 'Data only via a licensed Account Aggregator, with the investor’s consent. Manual entry as an alternative.', c: C.good },
    { kind: 'server' as const, t: 'On-prem AI', d: 'Runs on NJ’s self-hosted Qwen model. Portfolio data never leaves NJ.', c: C.xray },
    { kind: 'shield' as const, t: 'Insights, not advice', d: 'Every report carries SEBI / AMFI disclaimers. Specific advice only from a registered NJ partner.', c: C.warn },
  ];
  const partner = useP(s.cue(4), 20);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, top: 110 }}>
        <Kicker>Compliance & trust</Kicker>
        <Words text="Trust is built in." delay={s.cue(0)} style={{ fontSize: 72, fontWeight: 800, fontFamily: HEAD, marginTop: 18 }} />
      </div>
      <div style={{ position: 'absolute', left: 150, right: 150, top: 380, display: 'flex', gap: 36 }}>
        {pillars.map((p, i) => {
          const a = interpolate(f, [s.cue(1 + i), s.cue(1 + i) + 22], [0, 1], { ...clamp, easing: EASE });
          const active = f >= s.cue(1 + i) && (i === 2 || f < s.cue(2 + i));
          return (
            <div key={p.t} style={{ flex: 1, opacity: a, transform: `translateY(${(1 - a) * 60}px)` }}>
              <Card glow={active ? p.c : undefined} style={{ padding: 40, height: 440, opacity: active ? 1 : 0.7 }}>
                <Icon kind={p.kind} color={p.c} />
                <div style={{ fontSize: 40, fontWeight: 800, fontFamily: HEAD, marginTop: 26 }}>{p.t}</div>
                <div style={{ fontSize: 26, color: C.muted, marginTop: 16, lineHeight: 1.45 }}>{p.d}</div>
                {p.kind === 'server' ? (
                  <div style={{ marginTop: 22, display: 'inline-flex', gap: 10, alignItems: 'center', padding: '8px 16px', borderRadius: 10, border: `1.5px dashed ${C.xray}`, fontFamily: MONO, fontSize: 18, color: C.xray }}>🔒 NJ DATA CENTRE</div>
                ) : null}
              </Card>
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 70, display: 'flex', justifyContent: 'center', opacity: partner, transform: `translateY(${(1 - partner) * 20}px)` }}>
        <Pill color={C.warn} style={{ fontSize: 28, padding: '14px 30px' }}>
          Recommendations only from a registered NJ partner
        </Pill>
      </div>
    </Scene>
  );
};

/* ---------- S12 Impact: an acquisition engine (real "NJ business view" panel + illustrative funnel) ---------- */
export const S12: React.FC = () => {
  const s = SHOTS.s12_impact;
  const f = useCurrentFrame();
  const stages = [
    { t: 'X-Rays completed', n: '10,000', d: '' },
    { t: 'Partner calls booked', n: '1,500', d: '15% of X-Rays' },
    { t: 'New NJ clients', n: '300', d: '20% of calls' },
    { t: 'AUM moved to NJ', n: '₹24 Cr', d: '₹8 L per client' },
  ];
  const head = useP(s.cue(6), 22);
  const lens = useP(s.cue(1), 24, EASE_IO);
  const spot = interpolate(f, [s.cue(1) + 60, s.cue(1) + 76], [0, 1], clamp);
  const LW = 1640;
  const LH = (LW * 286) / 2360;
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 90 }}>
        <Kicker>Business impact for NJ</Kicker>
        <Words text="WealthGenix is a client acquisition engine." delay={s.cue(0)} style={{ fontSize: 64, fontWeight: 800, marginTop: 18 }} />
      </div>
      <div style={{ position: 'absolute', left: 140, top: 290, opacity: lens, transform: `translateY(${(1 - lens) * 40}px)` }}>
        <div style={{ position: 'relative', width: LW, height: LH, borderRadius: 18, overflow: 'hidden', boxShadow: `0 30px 90px rgba(0,0,0,.55), 0 0 50px ${C.gold}22` }}>
          <Img src={staticFile('screens/bizlens.png')} style={{ width: LW, height: LH, display: 'block' }} />
          {/* AUM OPPORTUNITY tile: ~x 260-480 of 1200 preview → scale to LW */}
          <div style={{ position: 'absolute', left: (258 / 1200) * LW, top: (56 / 145) * LH, width: (222 / 1200) * LW, height: (67 / 145) * LH, borderRadius: 12, border: `3px solid ${C.gold}`, boxShadow: `0 0 30px ${C.gold}aa`, opacity: spot }} />
        </div>
        <div style={{ marginTop: 10, fontFamily: MONO, fontSize: 17, color: C.dim, letterSpacing: 2 }}>LIVE X-RAY REPORT · NJ BUSINESS VIEW (FOR NJ ONLY, HIDDEN FROM INVESTORS IN PRODUCTION)</div>
      </div>
      <div style={{ position: 'absolute', left: 140, right: 140, top: 560, display: 'flex', alignItems: 'center' }}>
        {stages.map((st, i) => {
          const a = interpolate(f, [s.cue(2 + i), s.cue(2 + i) + 18], [0, 1], { ...clamp, easing: EASE_LAND });
          return (
            <div key={st.t} style={{ flex: 1, marginLeft: i ? -30 : 0 }}>
              <div
                style={{
                  height: 170 - i * 18,
                  clipPath: i === 0 ? 'polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%)' : 'polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%, 12% 50%)',
                  background: `linear-gradient(135deg, ${C.brand}${a > 0.5 ? 'ee' : '33'}, ${i === 3 ? C.gold : C.xray}${a > 0.5 ? 'ee' : '22'})`,
                  opacity: mix(a, 0.25, 1),
                  transform: `scale(${mix(a, 0.94, 1)})`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0 60px',
                  textAlign: 'center',
                  fontSize: 30,
                  fontWeight: 800,
                  fontFamily: HEAD,
                  color: a > 0.5 ? C.onAccent : C.text,
                }}
              >
                {st.t}
              </div>
              <div style={{ textAlign: 'center', marginTop: 18, opacity: a, paddingRight: 30 }}>
                <div style={{ fontSize: 44, fontWeight: 800, fontFamily: HEAD, color: i === 3 ? C.gold : C.text }}>{st.n}</div>
                <div style={{ fontSize: 20, color: C.muted, height: 26 }}>{st.d}</div>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 140, right: 140, top: 880, textAlign: 'center', fontSize: 19, color: C.muted, opacity: interpolate(f, [s.cue(2), s.cue(2) + 20], [0, 1], clamp) }}>
        Illustrative planning assumptions, not results. Every stage is tracked in the product, so real numbers replace these after a pilot.
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 940, textAlign: 'center', opacity: head, transform: `translateY(${(1 - head) * 30}px)` }}>
        <div style={{ fontSize: 60, fontWeight: 800, fontFamily: HEAD }}>
          Growth, <span style={{ color: C.xray }}>without cold calls.</span>
        </div>
      </div>
    </Scene>
  );
};

/* ---------- S13 Close ---------- */
export const S13: React.FC = () => {
  const s = SHOTS.s13_close;
  const f = useCurrentFrame();
  const wipe = interpolate(f, [4, 34], [0, 100], { ...clamp, easing: EASE_IO });
  const glow = interpolate(f, [30, 60], [0, 1], clamp);
  return (
    <Scene dur={s.dur} out={20}>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
        <div style={{ clipPath: `inset(0 ${100 - wipe}% 0 0)`, filter: `drop-shadow(0 0 ${30 * glow}px ${C.xray}55)` }}>
          <Logo size={1.9} />
        </div>
        <Words text="See what your portfolio is hiding." delay={s.cue(1)} stagger={3} style={{ fontSize: 52, fontWeight: 600, marginTop: 50, justifyContent: 'center' }} color={(w) => (w === 'hiding.' ? C.xray : undefined)} />
        <FadeUp delay={s.cue(1) + 30}>
          <div style={{ marginTop: 60, fontFamily: MONO, fontSize: 22, color: C.dim, letterSpacing: 4 }}>WEALTHGENIX · HACKATHON 2026</div>
        </FadeUp>
      </AbsoluteFill>
    </Scene>
  );
};
