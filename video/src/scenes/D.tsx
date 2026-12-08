import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_LAND, HEAD, MONO } from '../theme';
import { Card, clamp, FadeUp, Kicker, mix, PageShot, Pill, Scene, Spot, useP, Words } from '../ui';
import { SHOTS } from '../timeline';
import { BH, BW, Cursor, Disclaimer, SiteFrame, toScreen } from './B';

/* Feature scenes for the full-length cut. All screens come from public/screens2 (captured with ?demo=1&theme=dark). */

const fade = (f: number, a: number, len = 14) => interpolate(f, [a, a + len], [0, 1], { ...clamp, easing: EASE });
const ramp = (f: number, a: number, len = 16) => interpolate(f, [a, a + len], [0, 1], clamp);

const Pills: React.FC<{ items: { at: number; text: string; color?: string }[] }> = ({ items }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: 'absolute', right: 140, top: 62, display: 'flex', gap: 14 }}>
      {items.map((it) => {
        const p = fade(f, it.at, 12);
        return (
          <div key={it.text} style={{ opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}>
            <Pill color={it.color ?? C.xray} style={{ fontSize: 23 }}>
              {it.text}
            </Pill>
          </div>
        );
      })}
    </div>
  );
};

const Layer: React.FC<{ o: number; children: React.ReactNode }> = ({ o, children }) => (
  <div style={{ position: 'absolute', inset: 0, opacity: o }}>{children}</div>
);

/* ---------- S05b More ways in: CAS upload + AA consent ---------- */
export const S05b: React.FC = () => {
  const s = SHOTS.s05b_more;
  const f = useCurrentFrame();
  const toAA = fade(f, s.cue(3) - 8, 16);
  const keysCas = [
    { f: 0, cx: 960, cy: 330, z: 1.2 },
    { f: s.cue(1), cx: 960, cy: 300, z: 1.5 },
    { f: s.cue(2) - 10, cx: 960, cy: 300, z: 1.5 },
    { f: s.cue(2) + 14, cx: 960, cy: 530, z: 1.5 },
  ];
  const keysAA = [
    { f: 0, cx: 960, cy: 470, z: 1.5 },
    { f: s.cue(3) + 30, cx: 960, cy: 530, z: 2.0 },
    { f: s.dur, cx: 980, cy: 540, z: 2.1 },
  ];
  const lock = ramp(f, s.cue(1) + 75, 18) * (1 - ramp(f, s.cue(2) - 8, 10));
  const list = ramp(f, s.cue(2) + 20, 18) * (1 - ramp(f, s.cue(3) - 12, 10));
  const terms = ramp(f, s.cue(3) + 50, 18);
  const voEnd = s.voFrom + Math.round(22.46 * 30);
  const pressAt = voEnd - 26;
  const press = interpolate(f, [pressAt, pressAt + 18], [0, 1], clamp);
  const btn = toScreen(keysAA, Math.min(f, pressAt), 1151, 671);
  const cx = interpolate(f, [pressAt - 40, pressAt], [1600, btn.x], { ...clamp, easing: EASE });
  const cy = interpolate(f, [pressAt - 40, pressAt], [1000, btn.y], { ...clamp, easing: EASE });
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Step 1 · More ways in</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <Layer o={1 - toAA}>
            <PageShot src="screens2/cas-result.png" w={BW} h={BH} keys={keysCas}>
              <Spot x={780} y={252} w={360} h={26} p={lock} r={10} />
              <Spot x={400} y={340} w={1120} h={355} p={list} />
            </PageShot>
          </Layer>
          <Layer o={toAA}>
            <PageShot src="screens2/aa-consent.png" w={BW} h={BH} keys={keysAA}>
              <Spot x={692} y={468} w={540} h={86} p={terms} r={10} />
            </PageShot>
          </Layer>
        </div>
      </SiteFrame>
      {f > pressAt - 44 ? <Cursor x={cx} y={cy} press={press} opacity={fade(f, pressAt - 44, 8)} /> : null}
      <Pills
        items={[
          { at: s.cue(1) + 60, text: 'Read in your browser · never uploaded' },
          { at: s.cue(2) + 6, text: '6 holdings found', color: C.good },
          { at: s.cue(3) + 20, text: 'Purpose · data · duration', color: C.gold },
        ].filter((it) => (it.at < s.cue(3) ? f < s.cue(3) - 6 : true))}
      />
    </Scene>
  );
};

/* ---------- S10b What-if simulator ---------- */
export const S10b: React.FC = () => {
  const s = SHOTS.s10b_whatif;
  const f = useCurrentFrame();
  const K = 1640 / 1212; // card scale
  const TOP = 330;
  const H = Math.round(345 * K);
  const keys = [{ f: 0, cx: 606, cy: 172.5, z: 1 }];
  const pressAt = s.cue(2) + 34;
  const after = fade(f, pressAt + 2, 8);
  const press = interpolate(f, [pressAt, pressAt + 18], [0, 1], clamp);
  const box = { x: 140 + 52 * K - 6, y: TOP + 232 * K - 6 };
  const cx = interpolate(f, [s.cue(2) - 4, pressAt], [1500, box.x], { ...clamp, easing: EASE });
  const cy = interpolate(f, [s.cue(2) - 4, pressAt], [980, box.y], { ...clamp, easing: EASE });
  const sliders = ramp(f, s.cue(1)) * (1 - ramp(f, s.cue(2) + 10, 10));
  const score = ramp(f, s.cue(3)) * (1 - ramp(f, s.cue(4) - 4, 10));
  const gap = ramp(f, s.cue(4) + 20);
  const big = useP(s.cue(3) + 6, 22, EASE_LAND);
  const card = useP(4, 24);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>What-if simulator</Kicker>
      </div>
      <div style={{ position: 'absolute', left: 140, top: 150, right: 140 }}>
        <Words text="Try the fix before the call." delay={s.cue(0) + 6} style={{ fontSize: 76, fontWeight: 700 }} color={(w) => (w === 'fix' ? C.xray : undefined)} />
      </div>
      <div style={{ position: 'absolute', left: 140, top: TOP, width: 1640, height: H, borderRadius: 22, overflow: 'hidden', opacity: card, transform: `translateY(${(1 - card) * 50}px)`, boxShadow: '0 30px 80px rgba(0,0,0,.5)' }}>
        <PageShot src="screens2/whatif-before.png" w={1640} h={H} keys={keys} pageW={1212}>
          <Spot x={30} y={100} w={600} h={112} p={sliders} />
        </PageShot>
        <Layer o={after}>
          <PageShot src="screens2/whatif-after.png" w={1640} h={H} keys={keys} pageW={1212}>
            <Spot x={646} y={80} w={258} h={78} p={score} color={C.good} />
            <Spot x={646} y={278} w={350} h={32} p={gap} color={C.gold} r={10} />
          </PageShot>
        </Layer>
      </div>
      {f < pressAt + 30 ? <Cursor x={cx} y={cy} press={press} opacity={fade(f, s.cue(2) - 8, 8) * (1 - fade(f, pressAt + 18, 10))} /> : null}
      <div style={{ position: 'absolute', left: 140, right: 140, top: TOP + H + 50, display: 'flex', gap: 30, alignItems: 'stretch' }}>
        <div style={{ opacity: big, transform: `scale(${mix(big, 0.85, 1)})`, transformOrigin: 'left center' }}>
          <Card glow={C.good} style={{ padding: '22px 34px', display: 'flex', alignItems: 'baseline', gap: 18 }}>
            <span style={{ fontFamily: HEAD, fontSize: 64, fontWeight: 800, color: C.warn }}>54</span>
            <span style={{ fontSize: 44, color: C.muted }}>→</span>
            <span style={{ fontFamily: HEAD, fontSize: 64, fontWeight: 800, color: C.good }}>82</span>
            <span style={{ fontSize: 26, color: C.muted, marginLeft: 8 }}>Wealth Health Score</span>
          </Card>
        </div>
        <FadeUp delay={s.cue(4) + 26}>
          <Card glow={C.gold} style={{ padding: '22px 34px', height: '100%', display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ fontFamily: HEAD, fontSize: 30, fontWeight: 700, color: C.gold }}>Honest:</span>
            <span style={{ fontSize: 28 }}>about ₹40,800 more a month closes the goal gap</span>
          </Card>
        </FadeUp>
      </div>
      <Disclaimer opacity={0.9} />
    </Scene>
  );
};

/* ---------- S10c Every asset: Vikram ---------- */
export const S10c: React.FC = () => {
  const s = SHOTS.s10c_multi;
  const f = useCurrentFrame();
  const toFind = fade(f, s.cue(3) - 6, 14);
  const back = fade(f, s.cue(4) - 10, 14);
  const keysTop = [
    { f: 0, cx: 960, cy: 470, z: 1.15 },
    { f: s.cue(1) + 30, cx: 960, cy: 470, z: 1.2 },
    { f: s.cue(1) + 80, cx: 960, cy: 790, z: 1.45 },
    { f: s.cue(3), cx: 960, cy: 800, z: 1.5 },
  ];
  const keysFind = [
    { f: s.cue(3) - 6, cx: 606, cy: 303, z: 1 },
    { f: s.cue(3) + 40, cx: 606, cy: 330, z: 1 },
    { f: s.cue(3) + 120, cx: 606, cy: 560, z: 1 },
    { f: s.cue(4) - 10, cx: 606, cy: 777, z: 1 },
  ];
  const keysScore = [
    { f: s.cue(4) - 10, cx: 760, cy: 470, z: 1.6 },
    { f: s.dur, cx: 680, cy: 520, z: 1.8 },
  ];
  const mixSpot = ramp(f, s.cue(1) + 90, 18);
  const fi = ramp(f, s.cue(3) + 70, 16);
  const st = ramp(f, s.cue(3) + 150, 16);
  const scoreSpot = ramp(f, s.cue(4) + 10, 16);
  const assets = ['Funds', 'Stocks', 'IPOs', 'Bonds', 'FDs', 'Gold'];
  const at0 = s.cue(1) + 60; // "spread across ..." list
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Every asset · Meet Vikram, 51</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <PageShot src="screens2/vikram-top.png" w={BW} h={BH} keys={keysTop}>
            <Spot x={380} y={874} w={1160} h={128} p={mixSpot} />
          </PageShot>
          <Layer o={toFind * (1 - back)}>
            <PageShot src="screens2/vikram-findings.png" w={BW} h={BH} keys={keysFind} pageW={1212}>
              <Spot x={814} y={293} w={382} h={360} p={fi} color={C.bad} />
              <Spot x={18} y={672} w={381} h={410} p={st} color={C.warn} />
            </PageShot>
          </Layer>
          <Layer o={back}>
            <PageShot src="screens2/vikram-top.png" w={BW} h={BH} keys={keysScore}>
              <Spot x={372} y={346} w={336} h={396} p={scoreSpot} r={24} />
            </PageShot>
          </Layer>
        </div>
      </SiteFrame>
      <div style={{ position: 'absolute', right: 140, top: 62, display: 'flex', gap: 10 }}>
        {assets.map((a, i) => {
          const p = fade(f, at0 + i * 22, 12) * (1 - fade(f, s.cue(3) - 10, 10));
          return (
            <div key={a} style={{ opacity: p, transform: `translateY(${(1 - p) * -14}px)` }}>
              <Pill color={C.xray} style={{ fontSize: 22, padding: '8px 18px' }}>{a}</Pill>
            </div>
          );
        })}
      </div>
      <Pills
        items={[
          { at: s.cue(3) + 6, text: '8 checks across every asset' },
          { at: s.cue(4) + 6, text: '67 / 100', color: C.brand },
        ].filter(() => f >= s.cue(3) - 2)}
      />
      <Disclaimer opacity={0.9} />
    </Scene>
  );
};

/* ---------- S10d Tax X-Ray ---------- */
export const S10d: React.FC = () => {
  const s = SHOTS.s10d_tax;
  const f = useCurrentFrame();
  const n = Math.round(interpolate(f, [s.cue(2) - 4, s.cue(2) + 34], [0, 19625], { ...clamp, easing: EASE }));
  const big = useP(s.cue(2) - 6, 20, EASE_LAND);
  const card = useP(s.cue(0) + 10, 26);
  const K = 600 / 407;
  const rows = [
    { at: s.cue(1) + 20, amt: '₹15,625', text: 'Book ~₹1.25 L of long-term gains inside this year’s tax-free limit', c: C.xray },
    { at: s.cue(1) + 150, amt: '₹4,000', text: 'Offset gains with the loss on the Zentra Foods IPO', c: C.xray },
    { at: s.cue(3) + 10, amt: '₹0', text: 'Tax to switch into the suggested NJ schemes', c: C.good },
  ];
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Tax X-Ray</Kicker>
      </div>
      <div style={{ position: 'absolute', left: 140, top: 160, width: 960 }}>
        <Words text="Tax he can save, legally." delay={s.cue(0) + 8} style={{ fontSize: 74, fontWeight: 700 }} color={(w) => (w === 'legally.' ? C.xray : undefined)} />
        <div style={{ marginTop: 40, display: 'flex', flexDirection: 'column', gap: 20 }}>
          {rows.map((r) => (
            <FadeUp key={r.amt} delay={r.at}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 24 }}>
                <span style={{ fontFamily: MONO, fontSize: 40, fontWeight: 700, color: r.c, width: 210, flexShrink: 0 }}>{r.amt}</span>
                <span style={{ fontSize: 30, color: C.text, lineHeight: 1.3 }}>{r.text}</span>
              </div>
            </FadeUp>
          ))}
        </div>
        <div style={{ marginTop: 46, opacity: big, transform: `scale(${mix(big, 0.85, 1)})`, transformOrigin: 'left center' }}>
          <Card glow={C.xray} style={{ padding: '24px 36px', display: 'inline-flex', alignItems: 'baseline', gap: 20 }}>
            <span style={{ fontFamily: HEAD, fontSize: 84, fontWeight: 800, color: C.xray }}>₹{n.toLocaleString('en-IN')}</span>
            <span style={{ fontSize: 30, color: C.muted }}>saved for Vikram</span>
          </Card>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 1180, top: 190, width: 600, height: Math.round(453 * K), borderRadius: 22, overflow: 'hidden', opacity: card, transform: `translateY(${(1 - card) * 50}px) rotate(${mix(card, 2, 0)}deg)`, boxShadow: '0 30px 80px rgba(0,0,0,.55)' }}>
        <PageShot src="screens2/tax-card.png" w={600} h={Math.round(453 * K)} keys={[{ f: 0, cx: 203.5, cy: 226.5, z: 1 }]} pageW={407} />
      </div>
      <div style={{ position: 'absolute', left: 140, right: 140, bottom: 22, textAlign: 'center', fontSize: 19, color: C.muted }}>
        Illustrative demo data. Tax figures are indicative under current rules; confirm with a tax adviser before acting.
      </div>
    </Scene>
  );
};

/* ---------- S10e Family X-Ray ---------- */
export const S10e: React.FC = () => {
  const s = SHOTS.s10e_family;
  const f = useCurrentFrame();
  const K1 = 1640 / 1212;
  const K2 = 1640 / 1196;
  const H1 = Math.round(221 * K1);
  const H2 = Math.round(158 * K2);
  const card = useP(s.cue(0) + 8, 24);
  const lens = useP(s.cue(3) - 4, 24);
  const tiles = [42, 328, 614].map((x, i) => ({ x, p: ramp(f, s.cue(1) + 20 + i * 40, 12) * (1 - ramp(f, s.cue(1) + 60 + i * 40, 12)) }));
  const house = ramp(f, s.cue(2) + 20, 16);
  const aum = ramp(f, s.cue(3) + 60, 16);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Family X-Ray</Kicker>
      </div>
      <div style={{ position: 'absolute', left: 140, top: 150, right: 140 }}>
        <Words text="One household. One score." delay={s.cue(0) + 6} style={{ fontSize: 76, fontWeight: 700 }} color={(w) => (w === 'score.' ? C.xray : undefined)} />
      </div>
      <div style={{ position: 'absolute', left: 140, top: 300, width: 1640, height: H1, borderRadius: 22, overflow: 'hidden', opacity: card, transform: `translateY(${(1 - card) * 50}px)` }}>
        <PageShot src="screens2/family-card.png" w={1640} h={H1} keys={[{ f: 0, cx: 606, cy: 110.5, z: 1 }]} pageW={1212}>
          {tiles.map((t, i) => (
            <Spot key={i} x={t.x} y={72} w={272} h={110} p={t.p} />
          ))}
          <Spot x={899} y={72} w={273} h={110} p={house} color={C.gold} />
        </PageShot>
      </div>
      <div style={{ position: 'absolute', left: 140, top: 300 + H1 + 60, width: 1640, height: H2, borderRadius: 22, overflow: 'hidden', opacity: lens, transform: `translateY(${(1 - lens) * 50}px)` }}>
        <PageShot src="screens2/family-lens.png" w={1640} h={H2} keys={[{ f: 0, cx: 598, cy: 79, z: 1 }]} pageW={1196}>
          <Spot x={262} y={62} w={214} h={84} p={aum} color={C.gold} r={12} />
        </PageShot>
      </div>
      <div style={{ position: 'absolute', left: 140, top: 300 + H1 + 60 + H2 + 40 }}>
        <FadeUp delay={s.cue(3) + 70}>
          <Pill color={C.gold} style={{ fontSize: 26 }}>One household · ₹68.32 L consolidation lead for NJ · routed to Priya Shah</Pill>
        </FadeUp>
      </div>
      <Disclaimer opacity={0.9} />
    </Scene>
  );
};

/* ---------- S10f Languages ---------- */
export const S10f: React.FC = () => {
  const s = SHOTS.s10f_lang;
  const f = useCurrentFrame();
  const hi = fade(f, s.cue(1) + 50, 14);
  const gu = fade(f, s.cue(2) - 4, 14);
  const keysMenu = [
    { f: 0, cx: 960, cy: 420, z: 1.1 },
    { f: s.cue(0) + 40, cx: 960, cy: 420, z: 1.1 },
    { f: s.cue(1) - 10, cx: 1133, cy: 220, z: 2.4 },
  ];
  const keysPage = [
    { f: s.cue(1) + 50, cx: 980, cy: 420, z: 1.2 },
    { f: s.dur, cx: 1020, cy: 450, z: 1.35 },
  ];
  const hiSpot = ramp(f, s.cue(1) + 4, 12);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Speaks your language</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <PageShot src="screens2/lang-menu.png" w={BW} h={BH} keys={keysMenu}>
            <Spot x={1022} y={192} w={232} h={38} p={hiSpot} r={10} />
          </PageShot>
          <Layer o={hi}>
            <PageShot src="screens2/vikram-hi.png" w={BW} h={BH} keys={keysPage} />
          </Layer>
          <Layer o={gu}>
            <PageShot src="screens2/vikram-gu.png" w={BW} h={BH} keys={keysPage} />
          </Layer>
        </div>
      </SiteFrame>
      <Pills
        items={[
          { at: 10, text: 'English' },
          { at: s.cue(1) + 50, text: 'Hindi', color: C.gold },
          { at: s.cue(2) - 4, text: 'Gujarati', color: C.good },
        ]}
      />
    </Scene>
  );
};

/* ---------- S11b Proof of trust ---------- */
export const S11b: React.FC = () => {
  const s = SHOTS.s11b_proof;
  const f = useCurrentFrame();
  const toBadge = fade(f, s.cue(2) - 6, 14);
  const keysTrust = [
    { f: 0, cx: 960, cy: 440, z: 1.2 },
    { f: s.cue(1) - 4, cx: 960, cy: 470, z: 1.55 },
  ];
  const keysBadge = [
    { f: s.cue(2) - 6, cx: 700, cy: 300, z: 1.8 },
    { f: s.cue(2) + 40, cx: 600, cy: 320, z: 2.2 },
    { f: s.dur, cx: 600, cy: 320, z: 2.3 },
  ];
  // the five step cards (CSS px), lit one by one with the VO: ask, approve, fetch, analyse, control
  const xs = [370, 608, 848, 1086, 1324];
  const steps = [0, 30, 66, 128, 178].map((d, i) => {
    const a = s.cue(1) + d;
    const b = i < 4 ? s.cue(1) + [30, 66, 128, 178][i] : s.cue(2) - 10;
    return ramp(f, a, 10) * (1 - ramp(f, b, 10));
  });
  const badge = ramp(f, s.cue(2) + 46, 16);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Proof of trust</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <PageShot src="screens2/trust-view.png" w={BW} h={BH} keys={keysTrust}>
            {xs.map((x, i) => (
              <Spot key={i} x={x} y={424} w={226} h={190} p={steps[i]} r={20} />
            ))}
          </PageShot>
          <Layer o={toBadge}>
            <PageShot src="screens2/riya-top.png" w={BW} h={BH} keys={keysBadge}>
              <Spot x={370} y={283} w={140} h={32} p={badge} color={C.good} r={18} />
            </PageShot>
          </Layer>
        </div>
      </SiteFrame>
      <Pills
        items={[
          { at: s.cue(1) + 6, text: 'Read-only' },
          { at: s.cue(1) + 140, text: 'Revoke any time', color: C.gold },
          { at: s.cue(2) + 40, text: 'Data stays at NJ', color: C.good },
        ]}
      />
    </Scene>
  );
};

/* ---------- S05c Smart upload check: wrong document rejected + mixed .zip ---------- */
export const S05c: React.FC = () => {
  const s = SHOTS.s05c_upload;
  const f = useCurrentFrame();
  const toZip = fade(f, s.cue(3) - 8, 16);
  const keysBad = [
    { f: 0, cx: 590, cy: 300, z: 1 },
    { f: s.cue(1) - 6, cx: 590, cy: 300, z: 1 },
    { f: s.cue(1) + 24, cx: 590, cy: 560, z: 1.05 },
    { f: s.cue(2) - 6, cx: 590, cy: 600, z: 1.05 },
    { f: s.cue(2) + 20, cx: 760, cy: 660, z: 1.4 },
  ];
  const keysZip = [
    { f: s.cue(3) - 8, cx: 590, cy: 300, z: 1 },
    { f: s.cue(3) + 50, cx: 590, cy: 330, z: 1 },
    { f: s.cue(3) + 90, cx: 590, cy: 560, z: 1 },
    { f: s.cue(4) - 4, cx: 590, cy: 600, z: 1 },
    { f: s.cue(4) + 26, cx: 590, cy: 920, z: 1 },
  ];
  const err = ramp(f, s.cue(1) + 30, 14) * (1 - ramp(f, s.cue(1) + 110, 12));
  const msg = ramp(f, s.cue(1) + 110, 14) * (1 - ramp(f, s.cue(2) - 4, 10));
  const up = ramp(f, s.cue(2) + 24, 14);
  const name = ramp(f, s.cue(3) + 14, 14) * (1 - ramp(f, s.cue(3) + 70, 10));
  const found = ramp(f, s.cue(3) + 96, 14) * (1 - ramp(f, s.cue(4) - 6, 10));
  const docs = ramp(f, s.cue(4) + 30, 14);
  return (
    <Scene dur={s.dur}>
      <div style={{ position: 'absolute', left: 140, top: 70 }}>
        <Kicker delay={2}>Step 1 · Smart upload check</Kicker>
      </div>
      <SiteFrame>
        <div style={{ position: 'relative', width: BW, height: BH }}>
          <Layer o={1 - toZip}>
            <PageShot src="screens2/upload-rejected.png" w={BW} h={BH} keys={keysBad} pageW={1180}>
              <Spot x={360} y={366} w={460} h={36} p={err} color={C.bad} r={10} />
              <Spot x={30} y={492} w={1120} h={80} p={msg} color={C.bad} r={12} />
              <Spot x={520} y={576} w={620} h={190} p={up} color={C.gold} />
            </PageShot>
          </Layer>
          <Layer o={toZip}>
            <PageShot src="screens2/upload-zip.png" w={BW} h={BH} keys={keysZip} pageW={1180}>
              <Spot x={390} y={112} w={400} h={30} p={name} r={10} />
              <Spot x={28} y={366} w={1124} h={360} p={found} color={C.good} />
              <Spot x={28} y={862} w={1124} h={142} p={docs} />
            </PageShot>
          </Layer>
        </div>
      </SiteFrame>
      <Pills
        items={(f < s.cue(3) - 6
          ? [
              { at: s.cue(1) + 30, text: 'Wrong document caught', color: C.bad },
              { at: s.cue(2) + 20, text: 'AI says what to upload instead', color: C.gold },
            ]
          : [
              { at: s.cue(3) + 4, text: 'Several PDFs or one .zip' },
              { at: s.cue(4) + 26, text: 'Used ✓ · skipped ✕ with the reason', color: C.good },
            ])}
      />
    </Scene>
  );
};
