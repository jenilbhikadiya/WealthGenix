import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_IO, EASE_LAND, MONO } from '../theme';
import { Card, clamp, FadeUp, Footnote, Kicker, Logo, mix, Phone, Pill, Scene, useP, Words } from '../ui';
import { SHOTS } from '../timeline';
import { BETTER_SCHEMES } from '../data';
import { Cursor, ScoreRing } from './B';

/* ---------- S09 Actions & better schemes ---------- */
export const S09: React.FC = () => {
  const s = SHOTS.s09_actions;
  const f = useCurrentFrame();
  const press = interpolate(f, [s.cue(2) + 24, s.cue(2) + 42], [0, 1], clamp);
  const phone = useP(s.cue(2) + 34, 26, EASE_IO);
  const swap = useP(s.cue(3) - 6, 22, EASE_IO);
  const curX = interpolate(f, [s.cue(2) - 10, s.cue(2) + 22], [1000, 805], { ...clamp, easing: EASE_IO });
  const curY = interpolate(f, [s.cue(2) - 10, s.cue(2) + 22], [980, 420], { ...clamp, easing: EASE_IO });
  const celebrate = useP(s.cue(4), 20, EASE_LAND);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, top: 96 }}>
        <Kicker>Step 3 · From finding to action</Kicker>
        <Words text="Every finding becomes an action." delay={s.cue(0)} style={{ fontSize: 60, fontWeight: 800, marginTop: 18 }} />
      </div>

      {/* non-NJ: better schemes */}
      <div style={{ position: 'absolute', left: 150, top: 300, width: 880, opacity: 1 - swap, transform: `translateX(${-swap * 80}px)` }}>
        <FadeUp delay={s.cue(1)}>
          <div style={{ fontFamily: MONO, color: C.muted, fontSize: 22, letterSpacing: 3, marginBottom: 18 }}>BETTER SCHEMES IN THE SAME CATEGORY</div>
        </FadeUp>
        {BETTER_SCHEMES.map((b, i) => (
          <FadeUp key={b.name} delay={s.cue(1) + 12 + i * 8} y={30}>
            <Card style={{ padding: '24px 30px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 26 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 20, color: C.muted, fontFamily: MONO }}>{b.cat.toUpperCase()}</div>
                <div style={{ fontSize: 32, fontWeight: 700, marginTop: 4 }}>{b.name}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 34, fontWeight: 800, color: C.good, fontFamily: MONO }}>{b.r3.toFixed(1)}%</div>
                <div style={{ fontSize: 17, color: C.muted }}>3Y p.a. · TER {b.ter}%</div>
              </div>
              <div
                style={{
                  padding: '16px 30px',
                  borderRadius: 14,
                  background: i === 0 && press > 0 ? C.good : C.brand,
                  color: i === 0 && press > 0 ? '#04210F' : '#fff',
                  fontSize: 24,
                  fontWeight: 700,
                  transform: `scale(${i === 0 && press > 0 && press < 0.4 ? 0.94 : 1})`,
                }}
              >
                Invest
              </div>
            </Card>
          </FadeUp>
        ))}
      </div>
      {swap < 1 ? <Cursor x={curX} y={curY} press={press} /> : null}

      {/* NJ holdings: positive */}
      <div style={{ position: 'absolute', left: 150, top: 300, width: 880, opacity: swap, transform: `translateX(${(1 - swap) * 80}px)` }}>
        <Card glow={C.good} style={{ padding: 40 }}>
          <div style={{ fontFamily: MONO, color: C.good, fontSize: 22, letterSpacing: 3 }}>ALREADY WITH NJ</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 34, marginTop: 20 }}>
            <div style={{ position: 'relative', transform: `scale(${mix(celebrate, 0.9, 1)})` }}>
              <ScoreRing value={82 * Math.min(1, swap * 1.2)} size={220} color={C.good} />
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 72, fontWeight: 800, color: C.good }}>82</div>
            </div>
            <div>
              <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.15 }}>Your NJ funds are on track.</div>
              <div style={{ fontSize: 26, color: C.muted, marginTop: 12 }}>Beating their benchmark by +2.1% a year. Keep going.</div>
              <Pill color={C.good} style={{ marginTop: 20, fontSize: 22, opacity: celebrate }}>
                ✓ Healthy portfolio
              </Pill>
            </div>
          </div>
        </Card>
      </div>

      {/* phone: NJ E-Wealth deep link */}
      <div style={{ position: 'absolute', right: 190, top: 150, opacity: phone, transform: `translateY(${(1 - phone) * 120}px) rotate(${(1 - phone) * 4}deg)` }}>
        <Phone w={420} h={820}>
          <div style={{ padding: '90px 34px 0', textAlign: 'center' }}>
            <div style={{ width: 150, height: 150, borderRadius: 36, margin: '0 auto', background: `linear-gradient(145deg, ${C.brand}, #0F2F8F)`, display: 'grid', placeItems: 'center', fontSize: 58, fontWeight: 800, boxShadow: `0 20px 60px ${C.brand}66` }}>NJ</div>
            <div style={{ fontSize: 36, fontWeight: 800, marginTop: 28 }}>NJ E-Wealth</div>
            <div style={{ fontSize: 20, color: C.muted, marginTop: 6 }}>Invest in mutual funds</div>
            <div style={{ marginTop: 34, height: 64, borderRadius: 32, background: C.brand, display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 700 }}>Install · Open app</div>
            <div style={{ marginTop: 30, textAlign: 'left', padding: 20, borderRadius: 18, background: 'rgba(255,255,255,0.05)', fontSize: 19, color: C.muted, lineHeight: 1.5 }}>
              Opening <b style={{ color: C.text }}>Large Cap Index · Scheme A</b> in the app after install
            </div>
          </div>
        </Phone>
      </div>
      <Footnote>Scheme names and returns are illustrative demo data. Mutual fund investments are subject to market risks.</Footnote>
    </Scene>
  );
};

/* ---------- S10 Fix with an NJ partner → lead ---------- */
export const S10: React.FC = () => {
  const s = SHOTS.s10_lead;
  const f = useCurrentFrame();
  const btn = useP(s.cue(1) - 10, 24, EASE_LAND);
  const press = interpolate(f, [s.cue(2) - 4, s.cue(2) + 14], [0, 1], clamp);
  const booked = useP(s.cue(2) + 10, 20);
  const slide = useP(s.cue(3) - 8, 26, EASE_IO);
  const notif = useP(s.cue(3) + 16, 18, EASE_LAND);
  const expand = useP(s.cue(4), 26, EASE_IO);
  const curX = interpolate(f, [s.cue(1) + 10, s.cue(2) - 6], [1300, 900], { ...clamp, easing: EASE_IO });
  const curY = interpolate(f, [s.cue(1) + 10, s.cue(2) - 6], [900, 590], { ...clamp, easing: EASE_IO });
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: mix(slide, 0, -420), right: mix(slide, 0, 420), top: 0, bottom: 0, opacity: 1 - slide, filter: `blur(${slide * 10}px)` }}>
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
          <Words text="The top action is simple." delay={s.cue(0)} style={{ fontSize: 56, fontWeight: 700, color: C.muted, justifyContent: 'center' }} />
          <div
            style={{
              marginTop: 50,
              opacity: btn,
              transform: `scale(${mix(btn, 0.8, 1) * (press > 0 && press < 0.4 ? 0.96 : 1)})`,
              padding: '34px 60px',
              borderRadius: 24,
              background: booked > 0.5 ? C.good : `linear-gradient(135deg, ${C.brand}, #5B8CFF)`,
              color: booked > 0.5 ? '#04210F' : '#fff',
              fontSize: 48,
              fontWeight: 800,
              boxShadow: `0 20px 80px ${booked > 0.5 ? C.good : C.brand}66`,
            }}
          >
            {booked > 0.5 ? '✓ Call booked · Thu, 11:00 AM' : 'Fix this with an NJ partner  →'}
          </div>
          <FadeUp delay={s.cue(2) + 16}>
            <div style={{ marginTop: 30, fontSize: 28, color: C.muted }}>One tap. A registered NJ partner calls you back.</div>
          </FadeUp>
        </AbsoluteFill>
      </div>
      {slide < 0.3 ? <Cursor x={curX} y={curY} press={press} /> : null}

      {/* Partner app */}
      <div style={{ position: 'absolute', right: 170, top: 110, opacity: slide, transform: `translateX(${(1 - slide) * 300}px)` }}>
        <Phone w={500} h={880}>
          <div style={{ padding: '70px 28px 0' }}>
            <div style={{ fontFamily: MONO, color: C.muted, fontSize: 18, letterSpacing: 2 }}>NJ PARTNER APP</div>
            <div style={{ fontSize: 34, fontWeight: 800, marginTop: 6 }}>Leads</div>
            <div
              style={{
                marginTop: 22,
                padding: 22,
                borderRadius: 20,
                background: `${C.xray}12`,
                border: `1.5px solid ${C.xray}88`,
                opacity: notif,
                transform: `translateY(${(1 - notif) * -50}px)`,
                boxShadow: `0 0 40px ${C.xray}33`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 58, height: 58, borderRadius: 29, background: 'linear-gradient(135deg,#FF9A6B,#E2557A)', display: 'grid', placeItems: 'center', fontSize: 28, fontWeight: 800 }}>R</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 26, fontWeight: 800 }}>Riya, 32</div>
                  <div style={{ fontSize: 17, color: C.xray, fontWeight: 700 }}>● NEW WARM LEAD · call booked</div>
                </div>
                <div style={{ fontSize: 40, fontWeight: 800, color: C.warn }}>54</div>
              </div>
              <div style={{ overflow: 'hidden', maxHeight: 520 * expand, opacity: expand }}>
                <div style={{ marginTop: 18, fontFamily: MONO, fontSize: 16, color: C.muted, letterSpacing: 2 }}>TOP LEAKS</div>
                {['₹18k/yr extra cost', '3 overlapping large-cap funds', 'Mid cap fund: 2% vs Nifty ~7%'].map((t) => (
                  <div key={t} style={{ fontSize: 21, marginTop: 10, display: 'flex', gap: 10 }}>
                    <span style={{ color: C.bad }}>●</span>
                    {t}
                  </div>
                ))}
                <div style={{ marginTop: 18, fontFamily: MONO, fontSize: 16, color: C.muted, letterSpacing: 2 }}>TALKING POINT</div>
                <div style={{ fontSize: 21, marginTop: 8, lineHeight: 1.4, padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.05)' }}>
                  “Consolidate the 3 overlapping funds into one lower-cost scheme and lift her education SIP.”
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                  <div style={{ flex: 1, height: 54, borderRadius: 14, background: C.good, color: '#04210F', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 21 }}>Call Thu 11:00</div>
                  <div style={{ flex: 1, height: 54, borderRadius: 14, border: `1.5px solid ${C.line}`, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 21 }}>View X-Ray</div>
                </div>
              </div>
            </div>
          </div>
        </Phone>
      </div>
      <div style={{ position: 'absolute', left: 150, top: 380, width: 700, opacity: slide }}>
        <Kicker delay={s.cue(3)}>Lands in the partner app</Kicker>
        <Words text="A warm lead, with a ready-made talking point." delay={s.cue(3) + 8} style={{ fontSize: 60, fontWeight: 800, marginTop: 20, lineHeight: 1.15 }} />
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
        <Words text="Trust is built in." delay={s.cue(0)} style={{ fontSize: 72, fontWeight: 800, marginTop: 18 }} />
      </div>
      <div style={{ position: 'absolute', left: 150, right: 150, top: 380, display: 'flex', gap: 36 }}>
        {pillars.map((p, i) => {
          const a = interpolate(f, [s.cue(1 + i), s.cue(1 + i) + 22], [0, 1], { ...clamp, easing: EASE });
          const active = f >= s.cue(1 + i) && (i === 2 || f < s.cue(2 + i));
          return (
            <div key={p.t} style={{ flex: 1, opacity: a, transform: `translateY(${(1 - a) * 60}px)` }}>
              <Card glow={active ? p.c : undefined} style={{ padding: 40, height: 440, opacity: active ? 1 : 0.7 }}>
                <Icon kind={p.kind} color={p.c} />
                <div style={{ fontSize: 40, fontWeight: 800, marginTop: 26 }}>{p.t}</div>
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

/* ---------- S12 Impact funnel ---------- */
export const S12: React.FC = () => {
  const s = SHOTS.s12_impact;
  const f = useCurrentFrame();
  const stages = ['X-Rays completed', 'Partner calls booked', 'New NJ clients', 'AUM moved to NJ'];
  const head = useP(s.cue(5), 22);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, top: 110 }}>
        <Kicker>Business impact</Kicker>
        <Words text="Every X-Ray is a qualified lead." delay={s.cue(0)} style={{ fontSize: 64, fontWeight: 800, marginTop: 18 }} />
      </div>
      <div style={{ position: 'absolute', left: 150, right: 150, top: 400, display: 'flex', alignItems: 'center' }}>
        {stages.map((t, i) => {
          const a = interpolate(f, [s.cue(1 + i), s.cue(1 + i) + 18], [0, 1], { ...clamp, easing: EASE_LAND });
          const h = 300 - i * 40;
          return (
            <div
              key={t}
              style={{
                flex: 1,
                height: h,
                marginLeft: i ? -30 : 0,
                clipPath: i === 0 ? 'polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%)' : 'polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%, 12% 50%)',
                background: `linear-gradient(135deg, ${C.brand}${a > 0.5 ? 'ff' : '33'}, ${i === 3 ? C.good : C.xray}${a > 0.5 ? 'cc' : '22'})`,
                opacity: mix(a, 0.25, 1),
                transform: `scale(${mix(a, 0.94, 1)})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 70px',
                textAlign: 'center',
                fontSize: 34,
                fontWeight: 800,
                color: '#fff',
              }}
            >
              {t}
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 800, textAlign: 'center', opacity: head, transform: `translateY(${(1 - head) * 30}px)` }}>
        <div style={{ fontSize: 64, fontWeight: 800 }}>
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
