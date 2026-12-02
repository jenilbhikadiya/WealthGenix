import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_IO, EASE_LAND, MONO } from '../theme';
import { Browser, Card, clamp, FadeUp, Kicker, mix, Pill, ScanBeam, Scene, useP, Words } from '../ui';
import { SHOTS } from '../timeline';
import { inr, RIYA_FUNDS } from '../data';
import { SCREENS } from '../screens';

const Check: React.FC<{ color?: string; size?: number }> = ({ color = C.good, size = 30 }) => (
  <svg width={size} height={size} viewBox="0 0 30 30">
    <circle cx="15" cy="15" r="14" fill={`${color}22`} stroke={color} strokeWidth="2" />
    <path d="M8.5 15.5 L13 20 L21.5 10.5" stroke={color} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Cursor: React.FC<{ x: number; y: number; press?: number }> = ({ x, y, press = 0 }) => (
  <div style={{ position: 'absolute', left: x, top: y, zIndex: 50, pointerEvents: 'none' }}>
    {press > 0 && press < 1 ? (
      <div style={{ position: 'absolute', left: -40 * press, top: -40 * press, width: 80 * press, height: 80 * press, borderRadius: '50%', border: `3px solid ${C.xray}`, opacity: 1 - press }} />
    ) : null}
    <svg width="40" height="40" viewBox="0 0 24 24" style={{ transform: `scale(${press > 0 && press < 0.4 ? 0.88 : 1})`, filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.5))' }}>
      <path d="M4 2 L20 12 L12.5 13.5 L9 21 Z" fill="#fff" stroke="#0A1124" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  </div>
);

/* ---------- S05 Connect ---------- */
export const S05: React.FC = () => {
  const s = SHOTS.s05_connect;
  const f = useCurrentFrame();
  const consent = interpolate(f, [s.cue(0) + 70, s.cue(0) + 84], [0, 1], clamp);
  const manual = useP(s.cue(1), 18);
  const typed = Math.floor(interpolate(f, [s.cue(1) + 10, s.cue(1) + 50], [0, 26], clamp));
  const timer = useP(s.cue(2), 18);
  const curX = interpolate(f, [s.cue(0) + 30, s.cue(0) + 66, s.cue(1) - 4, s.cue(1) + 8], [1200, 640, 640, 1180], { ...clamp, easing: EASE_IO });
  const curY = interpolate(f, [s.cue(0) + 30, s.cue(0) + 66, s.cue(1) - 4, s.cue(1) + 8], [900, 560, 560, 600], { ...clamp, easing: EASE_IO });
  const press = interpolate(f, [s.cue(0) + 68, s.cue(0) + 86], [0, 1], clamp);
  const shot = SCREENS.connect;
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, top: 96 }}>
        <Kicker delay={4}>Step 1 · Connect</Kicker>
      </div>
      <div style={{ position: 'absolute', left: 150, top: 170, width: 1620, height: 820 }}>
        <FadeUp delay={2} y={50}>
          <Browser src={shot} style={{ width: 1620, height: 820 }}>
            <div style={{ padding: '50px 70px' }}>
              <div style={{ fontSize: 48, fontWeight: 800 }}>Connect your portfolio</div>
              <div style={{ fontSize: 24, color: C.muted, marginTop: 8 }}>Your data is used only for this X-Ray, with your consent.</div>
              <div style={{ display: 'flex', gap: 36, marginTop: 40 }}>
                {/* AA option */}
                <div style={{ flex: 1, padding: 34, borderRadius: 20, border: `2px solid ${consent > 0 ? C.good : C.xray}`, background: `${C.xray}0c`, boxShadow: `0 0 40px ${C.xray}22` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontSize: 30, fontWeight: 700 }}>Account Aggregator</div>
                    <Pill color={C.xray} style={{ fontSize: 17, padding: '6px 14px' }}>RBI-licensed</Pill>
                  </div>
                  <div style={{ fontSize: 21, color: C.muted, marginTop: 10 }}>Fetch all your mutual funds in one go</div>
                  <div style={{ marginTop: 26, height: 64, borderRadius: 14, background: consent > 0 ? C.good : C.brand, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, fontSize: 24, fontWeight: 700, color: consent > 0 ? '#04210F' : '#fff' }}>
                    {consent > 0 ? (
                      <>
                        <Check color="#04210F" size={28} /> Consent granted · 5 funds found
                      </>
                    ) : (
                      'Give consent & connect'
                    )}
                  </div>
                  <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {RIYA_FUNDS.map((fd, i) => {
                      const q = interpolate(f, [s.cue(0) + 88 + i * 5, s.cue(0) + 104 + i * 5], [0, 1], { ...clamp, easing: EASE });
                      return (
                        <div key={i} style={{ opacity: q, transform: `translateX(${(1 - q) * 20}px)`, display: 'flex', justifyContent: 'space-between', fontSize: 19, color: C.text, padding: '6px 4px', borderBottom: `1px solid ${C.line}` }}>
                          <span>{fd.name}</span>
                          <span style={{ fontFamily: MONO, color: C.muted }}>{inr(fd.value)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {/* Manual option */}
                <div style={{ flex: 1, padding: 34, borderRadius: 20, border: `2px solid ${manual > 0.5 ? C.xray : C.line}`, background: 'rgba(255,255,255,0.03)' }}>
                  <div style={{ fontSize: 30, fontWeight: 700 }}>Enter manually</div>
                  <div style={{ fontSize: 21, color: C.muted, marginTop: 10 }}>Type in fund names and amounts</div>
                  {['Fund name', 'Amount invested', 'Monthly SIP'].map((lab, i) => (
                    <div key={lab} style={{ marginTop: 22 }}>
                      <div style={{ fontSize: 17, color: C.muted, marginBottom: 8 }}>{lab}</div>
                      <div style={{ height: 56, borderRadius: 12, border: `1.5px solid ${i === 0 && manual > 0.5 ? C.xray : C.line}`, display: 'flex', alignItems: 'center', padding: '0 18px', fontSize: 22 }}>
                        {i === 0 ? 'Mid Cap Opportunities Fund'.slice(0, typed) : ''}
                        {i === 0 && manual > 0.5 && f % 30 < 15 ? <span style={{ width: 2, height: 28, background: C.xray, marginLeft: 2 }} /> : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Browser>
        </FadeUp>
      </div>
      {!shot ? <Cursor x={curX} y={curY} press={press} /> : null}
      <div style={{ position: 'absolute', right: 120, top: 92, opacity: timer, transform: `scale(${mix(timer, 0.8, 1)})` }}>
        <Pill color={C.good} style={{ fontSize: 30, padding: '14px 28px' }}>
          ⏱ Under 1 minute
        </Pill>
      </div>
    </Scene>
  );
};

/* ---------- S06 Scan ---------- */
const CHECKS = [
  { k: 'Cost', v: '₹18k/yr extra', c: C.bad },
  { k: 'Overlap', v: '3 of 5 funds', c: C.warn },
  { k: 'Performance', v: '1 fund lagging', c: C.bad },
  { k: 'Allocation', v: '90% equity', c: C.warn },
  { k: 'Goal gap', v: '62% funded', c: C.warn },
];
export const S06: React.FC = () => {
  const s = SHOTS.s06_scan;
  const f = useCurrentFrame();
  const cycle = 70;
  const local = f - 10;
  const beamY = local > 0 && f < s.cue(7) + 20 ? ((local % cycle) / cycle) * 640 : -200;
  const ai = useP(s.cue(7), 24);
  const sentence = 'Your funds cost about ₹18,000 a year more than cheaper options.';
  const typed = Math.floor(interpolate(f, [s.cue(7) + 30, s.cue(7) + 110], [0, sentence.length], clamp));
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, top: 96 }}>
        <Kicker>Step 2 · The X-Ray scan</Kicker>
        <Words text="The X-Ray goes to work." delay={s.cue(0)} style={{ fontSize: 60, fontWeight: 800, marginTop: 18 }} />
      </div>
      {/* fund list being scanned */}
      <div style={{ position: 'absolute', left: 150, top: 300, width: 760, height: 560, opacity: mix(ai, 1, 0.35), transform: `scale(${mix(ai, 1, 0.92)})`, transformOrigin: 'left top' }}>
        <Card style={{ position: 'absolute', inset: 0, padding: 28, overflow: 'hidden' }}>
          {RIYA_FUNDS.map((fd, i) => {
            const hit = beamY > 40 + i * 100 && beamY < 40 + i * 100 + 120;
            return (
              <div key={i} style={{ height: 88, marginBottom: 12, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', background: hit ? `${C.xray}18` : 'rgba(255,255,255,0.04)', border: `1px solid ${hit ? C.xray + '88' : 'rgba(255,255,255,0.06)'}` }}>
                <span style={{ fontSize: 24, fontWeight: 600 }}>{fd.name}</span>
                <span style={{ fontFamily: MONO, fontSize: 20, color: C.muted }}>TER {fd.ter.toFixed(1)}%</span>
              </div>
            );
          })}
          <ScanBeam y={beamY} />
        </Card>
      </div>
      {/* five checks */}
      <div style={{ position: 'absolute', left: 990, top: 300, width: 780, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <FadeUp delay={s.cue(1)}>
          <div style={{ fontSize: 24, color: C.muted, fontFamily: MONO, letterSpacing: 3, marginBottom: 6 }}>RULES ENGINE · 5 CHECKS</div>
        </FadeUp>
        {CHECKS.map((c, i) => {
          const p = interpolate(f, [s.cue(2 + i), s.cue(2 + i) + 14], [0, 1], { ...clamp, easing: EASE_LAND });
          return (
            <div key={c.k} style={{ opacity: Math.min(1, p * 1.4), transform: `translateX(${(1 - p) * 50}px)`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 26px', borderRadius: 16, background: C.surface, border: `1px solid ${C.line}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 30, fontWeight: 700 }}>
                <Check color={C.xray} /> {c.k}
              </div>
              <span style={{ fontFamily: MONO, fontSize: 22, color: c.c, opacity: interpolate(f, [s.cue(2 + i) + 10, s.cue(2 + i) + 22], [0, 1], clamp) }}>{c.v}</span>
            </div>
          );
        })}
      </div>
      {/* AI layer */}
      <div style={{ position: 'absolute', left: 150, right: 150, bottom: 70, opacity: ai, transform: `translateY(${(1 - ai) * 40}px)` }}>
        <Card glow={C.xray} style={{ padding: '26px 34px', display: 'flex', alignItems: 'center', gap: 30 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ padding: '10px 18px', borderRadius: 12, background: `${C.brand}33`, border: `1px solid ${C.brand}`, fontFamily: MONO, fontSize: 20 }}>Numbers</div>
            <span style={{ color: C.xray, fontSize: 30 }}>→</span>
            <div style={{ padding: '10px 18px', borderRadius: 12, background: `${C.xray}22`, border: `1px solid ${C.xray}`, fontFamily: MONO, fontSize: 20, color: C.xray }}>Self-hosted Qwen</div>
            <span style={{ color: C.xray, fontSize: 30 }}>→</span>
          </div>
          <div style={{ fontSize: 30, fontWeight: 600 }}>
            “{sentence.slice(0, typed)}
            {typed < sentence.length ? <span style={{ color: C.xray }}>▍</span> : '”'}
          </div>
        </Card>
      </div>
    </Scene>
  );
};

/* ---------- S07 Score ---------- */
export const ScoreRing: React.FC<{ value: number; size?: number; color?: string }> = ({ value, size = 520, color = C.warn }) => {
  const r = size / 2 - 30;
  const circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size}>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={28} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={28}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${(circ * value) / 100} ${circ}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ filter: `drop-shadow(0 0 16px ${color}aa)` }}
      />
    </svg>
  );
};

export const S07: React.FC = () => {
  const s = SHOTS.s07_score;
  const f = useCurrentFrame();
  const v = interpolate(f, [s.cue(1) - 14, s.cue(1) + 36], [0, 54], { ...clamp, easing: EASE });
  const ringIn = useP(4, 24);
  const leak = useP(s.cue(3), 18);
  const col = v < 40 ? C.bad : C.warn;
  return (
    <Scene dur={s.dur}>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ position: 'relative', opacity: ringIn, transform: `scale(${mix(ringIn, 0.85, 1)}) translateX(${mix(leak, 0, -280)}px)` }}>
          <ScoreRing value={v} size={560} color={col} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontSize: 26, color: C.muted, fontFamily: MONO, letterSpacing: 3 }}>WEALTH HEALTH SCORE</div>
            <div style={{ fontSize: 190, fontWeight: 800, lineHeight: 1, color: col, fontVariantNumeric: 'tabular-nums' }}>{Math.round(v)}</div>
            <div style={{ fontSize: 34, color: C.muted, fontWeight: 600 }}>out of 100</div>
          </div>
        </div>
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 1080, top: 380, opacity: leak, transform: `translateX(${(1 - leak) * 60}px)` }}>
        <FadeUp delay={s.cue(2)}>
          <div style={{ fontSize: 56, fontWeight: 800 }}>Not a disaster.</div>
        </FadeUp>
        <div style={{ fontSize: 56, fontWeight: 800, color: C.bad, marginTop: 10 }}>But money is leaking.</div>
        <Pill color={C.bad} style={{ marginTop: 30, fontSize: 28 }}>
          3 money leaks found
        </Pill>
      </div>
    </Scene>
  );
};

/* ---------- S08 Leaks ---------- */
const Stage: React.FC<{ from: number; to: number; children: React.ReactNode }> = ({ from, to, children }) => {
  const f = useCurrentFrame();
  const a = interpolate(f, [from, from + 18], [0, 1], { ...clamp, easing: EASE });
  const b = to < 0 ? 1 : interpolate(f, [to - 10, to + 6], [1, 0], { ...clamp, easing: EASE });
  if (f < from - 1 || (to >= 0 && f > to + 8)) return null;
  return <AbsoluteFill style={{ opacity: Math.min(a, b), transform: `translateY(${(1 - a) * 40 - (1 - b) * 40}px)` }}>{children}</AbsoluteFill>;
};

const LeakHead: React.FC<{ n: number; title: string; color?: string }> = ({ n, title, color = C.bad }) => (
  <div style={{ position: 'absolute', left: 150, top: 200 }}>
    <div style={{ fontFamily: MONO, fontSize: 26, letterSpacing: 6, color }}>{n ? `LEAK ${n} OF 3` : 'AND THE GOAL'}</div>
    <div style={{ fontSize: 64, fontWeight: 800, marginTop: 14, maxWidth: 760, lineHeight: 1.12 }}>{title}</div>
  </div>
);

export const S08: React.FC = () => {
  const s = SHOTS.s08_leaks;
  const f = useCurrentFrame();
  const k = (i: number) => s.cue(i);
  // tracker at top
  const found = [k(0), k(2), k(4)].filter((x) => f >= x + 10).length;
  const cost = interpolate(f, [k(1), k(1) + 50], [0, 18000], { ...clamp, easing: EASE });
  const bars = interpolate(f, [k(5) + 6, k(5) + 50], [0, 1], { ...clamp, easing: EASE });
  const goal = interpolate(f, [k(6) + 20, k(6) + 90], [0, 62], { ...clamp, easing: EASE });
  const venn = interpolate(f, [k(3) - 10, k(3) + 40], [0, 1], { ...clamp, easing: EASE_IO });
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 150, right: 150, top: 80, display: 'flex', alignItems: 'center', gap: 18 }}>
        <div style={{ fontFamily: MONO, color: C.muted, fontSize: 22, letterSpacing: 3 }}>RIYA'S X-RAY · SCORE 54</div>
        <div style={{ flex: 1 }} />
        {['Cost', 'Overlap', 'Performance'].map((t, i) => (
          <Pill key={t} color={i < found ? C.bad : C.dim} style={{ fontSize: 20, padding: '8px 18px', opacity: i < found ? 1 : 0.5 }}>
            {i < found ? '●' : '○'} {t}
          </Pill>
        ))}
      </div>

      <Stage from={k(0)} to={k(2)}>
        <LeakHead n={1} title="Paying more than she needs to" />
        <div style={{ position: 'absolute', left: 150, top: 470 }}>
          <div style={{ fontSize: 150, fontWeight: 800, color: C.bad, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{inr(cost)}</div>
          <div style={{ fontSize: 34, color: C.muted, marginTop: 12 }}>a year, vs. cheaper options</div>
        </div>
        <div style={{ position: 'absolute', left: 1050, top: 300, width: 720 }}>
          <Card style={{ padding: 40 }}>
            <div style={{ fontFamily: MONO, color: C.muted, fontSize: 22, letterSpacing: 2 }}>AVG. EXPENSE RATIO</div>
            {[
              { l: 'Riya’s funds', v: 1.62, c: C.bad },
              { l: 'Cheaper options', v: 0.45, c: C.good },
            ].map((b, i) => {
              const p = interpolate(f, [k(1) + i * 10, k(1) + 40 + i * 10], [0, 1], { ...clamp, easing: EASE });
              return (
                <div key={b.l} style={{ marginTop: 30 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28, fontWeight: 600 }}>
                    <span>{b.l}</span>
                    <span style={{ color: b.c, fontFamily: MONO }}>{(b.v * p).toFixed(2)}%</span>
                  </div>
                  <div style={{ height: 22, borderRadius: 11, background: 'rgba(255,255,255,0.06)', marginTop: 12 }}>
                    <div style={{ width: `${(b.v / 1.8) * 100 * p}%`, height: '100%', borderRadius: 11, background: b.c }} />
                  </div>
                </div>
              );
            })}
            <div style={{ marginTop: 30, fontSize: 22, color: C.muted }}>3 of 5 funds are on costlier regular plans</div>
          </Card>
        </div>
      </Stage>

      <Stage from={k(2)} to={k(4)}>
        <LeakHead n={2} title="Paying for diversification she doesn't have" color={C.warn} />
        <div style={{ position: 'absolute', left: 150, top: 520, fontSize: 34, color: C.muted, maxWidth: 760, lineHeight: 1.4 }}>
          <span style={{ color: C.warn, fontWeight: 800, fontSize: 96, display: 'block', lineHeight: 1 }}>3 of 5</span>
          large-cap funds hold mostly the same stocks
        </div>
        <div style={{ position: 'absolute', left: 1080, top: 260, width: 640, height: 600 }}>
          {[
            { x: 320 - 130 * venn, y: 230 - 40 * venn, l: 'Bluechip' },
            { x: 320 + 130 * venn, y: 230 - 40 * venn, l: 'Top 100' },
            { x: 320, y: 230 + 120 * venn, l: 'Focused' },
          ].map((c, i) => (
            <div key={i} style={{ position: 'absolute', left: c.x - 200, top: c.y - 200 + 40, width: 400, height: 400, borderRadius: '50%', border: `3px solid ${C.warn}`, background: `${C.warn}1a`, mixBlendMode: 'screen' }}>
              <div style={{ position: 'absolute', width: '100%', textAlign: 'center', top: i === 2 ? 330 : 70, fontSize: 24, fontWeight: 700, color: C.warn }}>{c.l}</div>
            </div>
          ))}
          <div style={{ position: 'absolute', left: 220, top: 230, width: 200, textAlign: 'center', fontSize: 40, fontWeight: 800, opacity: venn, color: '#fff', textShadow: '0 2px 20px #000' }}>
            ~70%
            <div style={{ fontSize: 18, fontWeight: 600, color: C.text }}>same stocks</div>
          </div>
        </div>
      </Stage>

      <Stage from={k(4)} to={k(6)}>
        <LeakHead n={3} title="One fund is falling behind the market" />
        <div style={{ position: 'absolute', left: 150, top: 520, fontSize: 30, color: C.muted, maxWidth: 760, lineHeight: 1.4 }}>Mid Cap Opportunities Fund vs. Nifty 50, average return per year</div>
        <div style={{ position: 'absolute', left: 1080, top: 260, width: 640, height: 560, display: 'flex', alignItems: 'flex-end', gap: 90, justifyContent: 'center' }}>
          {[
            { l: 'Her fund', v: 2, c: C.bad },
            { l: 'Nifty 50', v: 7, c: C.xray },
          ].map((b) => (
            <div key={b.l} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
              <div style={{ fontSize: 60, fontWeight: 800, color: b.c, fontFamily: MONO }}>{b.l === 'Nifty 50' ? '~' : ''}{(b.v * bars).toFixed(1)}%</div>
              <div style={{ width: 170, height: 60 * b.v * bars, borderRadius: '16px 16px 0 0', background: `linear-gradient(180deg, ${b.c}, ${b.c}55)`, boxShadow: `0 0 40px ${b.c}44` }} />
              <div style={{ fontSize: 28, fontWeight: 700 }}>{b.l}</div>
            </div>
          ))}
        </div>
      </Stage>

      <Stage from={k(6)} to={-1}>
        <LeakHead n={0} title="Her child's education goal is under-funded" color={C.warn} />
        <div style={{ position: 'absolute', left: 150, right: 150, top: 560 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 30, color: C.muted }}>At current SIPs she reaches</div>
            <div style={{ fontSize: 120, fontWeight: 800, color: C.warn, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{Math.round(goal)}%</div>
          </div>
          <div style={{ height: 44, borderRadius: 22, background: 'rgba(255,255,255,0.07)', marginTop: 26, position: 'relative', overflow: 'hidden' }}>
            <div style={{ width: `${goal}%`, height: '100%', borderRadius: 22, background: `linear-gradient(90deg, ${C.brand}, ${C.warn})` }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, color: C.muted, marginTop: 14, fontFamily: MONO }}>
            <span>TODAY</span>
            <span style={{ color: C.bad, opacity: interpolate(f, [k(6) + 90, k(6) + 110], [0, 1], clamp) }}>38% GAP</span>
            <span>GOAL · 2034</span>
          </div>
        </div>
      </Stage>
    </Scene>
  );
};
