import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_IO, EASE_LAND, HEAD, MONO } from '../theme';
import { Card, clamp, FadeUp, Kicker, Logo, mix, Pill, ScanBeam, Scene, useP, Words } from '../ui';
import { SHOTS } from '../timeline';
import { inr, RIYA_FUNDS, TOTAL_VALUE } from '../data';

/* ---------- shared: portfolio statement card with an X-ray layer ---------- */
const FLAG_COLOR = { cost: C.bad, overlap: C.warn, lag: C.bad } as const;
const FLAG_TEXT = { cost: 'High cost', overlap: 'Overlap', lag: 'Lagging' } as const;
const FLAG_NOTE = { cost: 'COSTS MORE THAN SIMILAR FUNDS', overlap: '90% SAME STOCKS', lag: '2.1% VS NIFTY 50 12%' } as const;

const Rows: React.FC<{ xray?: boolean }> = ({ xray }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 26 }}>
    {RIYA_FUNDS.map((f, i) => (
      <div
        key={i}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 22px',
          borderRadius: 14,
          background: xray ? 'transparent' : 'rgba(255,255,255,0.04)',
          border: xray ? `1.5px dashed ${C.xray}66` : '1px solid rgba(255,255,255,0.06)',
          position: 'relative',
        }}
      >
        <div>
          <div style={{ fontSize: 24, fontWeight: 600, color: xray ? C.xray : C.text }}>{f.name}</div>
          <div style={{ fontSize: 17, color: xray ? `${C.xray}aa` : C.muted, marginTop: 4, fontFamily: xray ? MONO : undefined }}>
            {xray ? (f.flag ? FLAG_NOTE[f.flag] : 'NO ISSUES') : f.app}
          </div>
        </div>
        {xray && f.flag ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: FLAG_COLOR[f.flag], fontWeight: 700, fontSize: 19, fontFamily: MONO }}>
            <span style={{ width: 14, height: 14, borderRadius: 7, background: FLAG_COLOR[f.flag], boxShadow: `0 0 18px ${FLAG_COLOR[f.flag]}` }} />
            {FLAG_TEXT[f.flag].toUpperCase()}
          </div>
        ) : (
          <div style={{ fontSize: 24, fontWeight: 700, color: xray ? C.xray : C.text, fontFamily: xray ? MONO : undefined }}>{inr(f.value)}</div>
        )}
      </div>
    ))}
  </div>
);

export const Statement: React.FC<{ beamY: number | null; width?: number; height?: number }> = ({ beamY, width = 820, height = 640 }) => {
  const reveal = beamY ?? -100;
  return (
    <div style={{ position: 'relative', width, height }}>
      <Card style={{ position: 'absolute', inset: 0, padding: 36, clipPath: `inset(${Math.max(0, reveal)}px 0 0 0)` }}>
        <div style={{ fontSize: 20, color: C.muted, letterSpacing: 3, fontFamily: MONO }}>MY PORTFOLIO</div>
        <div style={{ fontSize: 56, fontWeight: 800, fontFamily: HEAD, marginTop: 8 }}>{inr(TOTAL_VALUE)}</div>
        <Rows />
      </Card>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          padding: 36,
          borderRadius: 24,
          background: 'rgba(4, 20, 38, 0.92)',
          border: `1.5px solid ${C.xray}55`,
          boxShadow: `0 0 80px ${C.xray}22, inset 0 0 120px ${C.xray}10`,
          clipPath: `inset(0 0 ${Math.max(0, height - reveal)}px 0)`,
        }}
      >
        <div style={{ fontSize: 20, color: C.xray, letterSpacing: 3, fontFamily: MONO }}>X-RAY VIEW</div>
        <div style={{ fontSize: 56, fontWeight: 800, fontFamily: HEAD, marginTop: 8, color: C.xray }}>3 leaks found</div>
        <Rows xray />
      </div>
      {beamY !== null && beamY > -40 && beamY < height + 40 ? <ScanBeam y={beamY} width={width + 120} left={-60} /> : null}
    </div>
  );
};

/* ---------- S01 cold open ---------- */
export const S01: React.FC = () => {
  const s = SHOTS.s01_open;
  const f = useCurrentFrame();
  const beam = interpolate(f, [s.cue(1), s.cue(1) + 60], [-60, 700], { ...clamp, easing: EASE_IO });
  const cardIn = useP(6, 30);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, top: 300, width: 780 }}>
        <Words text="Every investor has a portfolio." delay={s.cue(0)} style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.12 }} />
        <Words
          text="Very few have ever seen inside it."
          delay={s.cue(1)}
          style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.12, marginTop: 24 }}
          color={(w) => (w === 'inside' || w === 'it.' ? C.xray : undefined)}
        />
      </div>
      <div style={{ position: 'absolute', right: 150, top: 220, opacity: cardIn, transform: `translateY(${(1 - cardIn) * 40}px) perspective(1600px) rotateY(${mix(cardIn, -14, -6)}deg)` }}>
        <Statement beamY={f < s.cue(1) ? null : beam} />
      </div>
    </Scene>
  );
};

/* ---------- S02 Meet Riya ---------- */
const APPS = ['Broker app', 'Direct-plan app', 'Bank app'];
export const S02: React.FC = () => {
  const s = SHOTS.s02_riya;
  const f = useCurrentFrame();
  const move = interpolate(f, [s.cue(2) - 10, s.cue(2) + 14], [0, 1], { ...clamp, easing: EASE_IO });
  const doubt = interpolate(f, [s.cue(6), s.cue(6) + 20], [0, 1], clamp);
  const questions = ['What am I really earning?', 'What am I paying in costs?', 'Will I reach my goals?'];
  return (
    <Scene dur={s.dur}>
      {/* Riya card */}
      <div style={{ position: 'absolute', left: mix(move, 660, 130), top: mix(move, 380, 200) }}>
        <FadeUp delay={s.cue(0)} y={40}>
          <Card style={{ width: 600, padding: 40, display: 'flex', gap: 32, alignItems: 'center' }}>
            <div
              style={{
                width: 130,
                height: 130,
                borderRadius: 65,
                background: `linear-gradient(135deg, ${C.gold}, #E8805A)`,
                display: 'grid',
                placeItems: 'center',
                fontSize: 64,
                fontWeight: 800, fontFamily: HEAD,
                boxShadow: '0 0 0 6px rgba(255,255,255,0.06)',
              }}
            >
              R
            </div>
            <div>
              <div style={{ fontSize: 56, fontWeight: 800, fontFamily: HEAD }}>Riya, 32</div>
              <FadeUp delay={s.cue(1) + 10} y={10}>
                <Pill color={C.warn} style={{ marginTop: 12, fontSize: 22 }}>
                  Not an NJ client
                </Pill>
              </FadeUp>
            </div>
          </Card>
        </FadeUp>
      </div>
      {/* three apps with funds */}
      <div style={{ position: 'absolute', left: 800, top: 140, display: 'flex', gap: 26 }}>
        {APPS.map((app, ai) => {
          const p = interpolate(f, [s.cue(2) + ai * 8, s.cue(2) + ai * 8 + 22], [0, 1], { ...clamp, easing: EASE });
          const funds = RIYA_FUNDS.filter((x) => x.app === app);
          return (
            <div key={app} style={{ opacity: p, transform: `translateY(${(1 - p) * 60}px)` }}>
              <Card style={{ width: 310, padding: 24, minHeight: 360 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 22, fontWeight: 700, color: C.muted }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: ['#7C6BFF', '#22B8F0', '#E39B2D'][ai], display: 'inline-block' }} />
                  {app}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20 }}>
                  {funds.map((fd, i) => {
                    const q = interpolate(f, [s.cue(2) + 20 + (ai * 2 + i) * 6, s.cue(2) + 38 + (ai * 2 + i) * 6], [0, 1], { ...clamp, easing: EASE_LAND });
                    return (
                      <div key={i} style={{ opacity: Math.min(1, q * 1.5), transform: `translateY(${(1 - q) * -40}px) rotate(${(1 - q) * (i % 2 ? 5 : -5)}deg)`, padding: '14px 16px', borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.07)' }}>
                        <div style={{ fontSize: 21, fontWeight: 600, lineHeight: 1.25 }}>{fd.name}</div>
                        <div style={{ fontSize: 19, color: C.muted, marginTop: 4 }}>{inr(fd.value)}</div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>
          );
        })}
      </div>
      {/* questions */}
      <div style={{ position: 'absolute', left: 130, top: 600, display: 'flex', gap: 22 }}>
        {questions.map((q, i) => (
          <FadeUp key={q} delay={s.cue(3 + i)} y={24}>
            <div
              style={{
                padding: '22px 30px',
                borderRadius: 18,
                border: `1.5px solid ${C.line}`,
                background: C.surface,
                fontSize: 30,
                fontWeight: 600,
                display: 'flex',
                gap: 16,
                alignItems: 'center',
                opacity: mix(doubt, 1, 0.55),
              }}
            >
              <span style={{ width: 44, height: 44, borderRadius: 22, background: `${C.warn}22`, color: C.warn, display: 'grid', placeItems: 'center', fontWeight: 800, fontFamily: HEAD, transform: `scale(${1 + doubt * 0.08 * Math.sin((f - s.cue(6)) / 5 + i)})` }}>?</span>
              {q}
            </div>
          </FadeUp>
        ))}
      </div>
      <div style={{ position: 'absolute', left: 130, top: 790 }}>
        <Words text="Most investors don't know." delay={s.cue(7)} style={{ fontSize: 76, fontWeight: 800, fontFamily: HEAD }} color={(w) => (w === "don't" || w === 'know.' ? C.warn : undefined)} />
      </div>
    </Scene>
  );
};

/* ---------- S03 partner problem ---------- */
export const S03: React.FC = () => {
  const s = SHOTS.s03_partner;
  const f = useCurrentFrame();
  const strike = interpolate(f, [s.cue(1), s.cue(1) + 16], [0, 1], { ...clamp, easing: EASE });
  const good = useP(s.cue(2), 24);
  const names = ['Unknown lead #1042', 'Unknown lead #1043', 'Unknown lead #1044', 'Unknown lead #1045'];
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, top: 150, width: 1620 }}>
        <Kicker delay={s.cue(0)}>The other side</Kicker>
        <Words text="NJ partners need a reason to start a conversation." delay={s.cue(0) + 6} style={{ fontSize: 64, fontWeight: 700, marginTop: 24, maxWidth: 1500 }} />
      </div>
      <div style={{ position: 'absolute', left: 150, top: 440 }}>
        <FadeUp delay={s.cue(0) + 30}>
          <Card style={{ width: 700, padding: 36, opacity: mix(strike, 1, 0.5), filter: `saturate(${mix(strike, 1, 0.2)})` }}>
            <div style={{ fontSize: 22, color: C.muted, fontFamily: MONO, letterSpacing: 3 }}>COLD-CALL LIST</div>
            {names.map((n, i) => (
              <div key={n} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 26, padding: '14px 0', borderBottom: i < 3 ? `1px solid ${C.line}` : 'none', color: C.muted }}>
                <span>{n}</span>
                <span style={{ fontFamily: MONO, fontSize: 20 }}>No context</span>
              </div>
            ))}
            <div style={{ position: 'absolute', left: 30, right: 30, top: '55%', height: 6, background: C.bad, borderRadius: 3, transform: `scaleX(${strike})`, transformOrigin: 'left', boxShadow: `0 0 20px ${C.bad}` }} />
          </Card>
        </FadeUp>
      </div>
      <div style={{ position: 'absolute', left: 940, top: 440, opacity: good, transform: `translateX(${(1 - good) * 60}px)` }}>
        <Card glow={C.good} style={{ width: 830, padding: 40 }}>
          <div style={{ fontSize: 22, color: C.good, fontFamily: MONO, letterSpacing: 3 }}>A DATA-BACKED REASON</div>
          <div style={{ fontSize: 40, fontWeight: 700, marginTop: 18, lineHeight: 1.3 }}>
            “Riya, your funds cost about <span style={{ color: C.good }}>₹13,845 a year</span> more than they need to. Can I show you how to fix that?”
          </div>
          <div style={{ marginTop: 22, display: 'flex', gap: 14 }}>
            <Pill color={C.good} style={{ fontSize: 20 }}>Personal</Pill>
            <Pill color={C.good} style={{ fontSize: 20 }}>Specific</Pill>
            <Pill color={C.good} style={{ fontSize: 20 }}>Warm</Pill>
          </div>
        </Card>
      </div>
    </Scene>
  );
};

/* ---------- S04 Introducing WealthGenix ---------- */
export const S04: React.FC = () => {
  const s = SHOTS.s04_idea;
  const f = useCurrentFrame();
  const wipe = interpolate(f, [s.cue(0) - 6, s.cue(0) + 30], [0, 100], { ...clamp, easing: EASE_IO });
  const beamX = interpolate(f, [s.cue(0) - 6, s.cue(0) + 30], [-200, 1100], { ...clamp, easing: EASE_IO });
  const up = interpolate(f, [s.cue(1) - 8, s.cue(1) + 14], [0, 1], { ...clamp, easing: EASE_IO });
  const biz = useP(s.cue(2) + 4, 20);
  const v1 = useP(s.cue(3), 18);
  const v2 = useP(s.cue(4), 18);
  return (
    <Scene dur={s.dur}>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ transform: `translateY(${mix(up, 0, -170)}px) scale(${mix(up, 1.35, 1)})`, position: 'relative' }}>
          <div style={{ clipPath: `inset(0 ${100 - wipe}% 0 0)` }}>
            <Logo size={1.6} />
          </div>
          <div style={{ position: 'absolute', top: -40, bottom: -40, left: beamX * 0.5, width: 3, background: C.xray, boxShadow: `0 0 30px 8px ${C.xray}88`, opacity: wipe > 0 && wipe < 100 ? 1 : 0 }} />
          <FadeUp delay={s.cue(0) + 26} style={{ textAlign: 'center', marginTop: 26 }}>
            <div style={{ fontSize: 40, color: C.muted, fontWeight: 500 }}>
              See what your portfolio is <span style={{ color: C.xray }}>hiding</span>.
            </div>
          </FadeUp>
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', top: 590, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 22 }}>
        {['Free', 'AI-powered portfolio X-Ray', 'Any investor, NJ client or not'].map((t, i) => (
          <FadeUp key={t} delay={s.cue(1) + 10 + i * 8}>
            <Pill style={{ fontSize: 30, padding: '14px 30px' }}>{t}</Pill>
          </FadeUp>
        ))}
      </div>
      <div style={{ position: 'absolute', top: 690, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: biz, transform: `translateY(${(1 - biz) * 20}px)` }}>
        <Pill color={C.gold} style={{ fontSize: 32, padding: '16px 34px' }}>Business goal: turn investors who are not with NJ into NJ clients</Pill>
      </div>
      <div style={{ position: 'absolute', top: 830, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 40 }}>
        <div style={{ opacity: v1, transform: `translateY(${(1 - v1) * 20}px)`, fontSize: 52, fontWeight: 800, fontFamily: HEAD }}>Value first.</div>
        <svg width="90" height="30" style={{ opacity: v2 }}>
          <path d="M0 15 H80 M66 3 L82 15 L66 27" stroke={C.xray} strokeWidth="4" fill="none" strokeLinecap="round" />
        </svg>
        <div style={{ opacity: v2, transform: `translateY(${(1 - v2) * 20}px)`, fontSize: 52, fontWeight: 800, fontFamily: HEAD, color: C.xray }}>Conversation second.</div>
      </div>
    </Scene>
  );
};
