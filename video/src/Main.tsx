import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, interpolate, useVideoConfig } from 'remotion';
import './fonts';
import { Backdrop } from './ui';
import { SHOTS, ORDER, TOTAL } from './timeline';
import { S01, S02, S03, S04 } from './scenes/A';
import { S05, S06, S07, S08 } from './scenes/B';
import { S09, S10, S11, S12, S13 } from './scenes/C';
import { S05b, S10b, S10c, S10d, S10e, S10f, S11b, S05c } from './scenes/D';
import { SFX } from './sfx';

const COMP = { s01_open: S01, s02_riya: S02, s03_partner: S03, s04_idea: S04, s05_connect: S05, s06_scan: S06, s07_score: S07, s08_leaks: S08, s09_actions: S09, s10_lead: S10, s11_trust: S11, s12_impact: S12, s13_close: S13, s05b_more: S05b, s10b_whatif: S10b, s10c_multi: S10c, s10d_tax: S10d, s10e_family: S10e, s10f_lang: S10f, s11b_proof: S11b, s05c_upload: S05c };

export const Main: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  return (
    <AbsoluteFill style={{ background: '#060B1A' }}>
      <Backdrop />
      {ORDER.map((id) => {
        const s = SHOTS[id];
        const Comp = COMP[id];
        return (
          <Sequence key={id} from={s.from} durationInFrames={s.dur} name={id}>
            <Comp />
            <Sequence from={s.voFrom} name={`vo-${id}`}>
              <Audio src={staticFile(`vo/${id}.wav`)} volume={1} />
            </Sequence>
          </Sequence>
        );
      })}
      {bgm ? (
        <Audio
          src={staticFile('bgm/house-vibez.mp3')}
          loop
          volume={(f) => interpolate(f, [0, 45, TOTAL - 90, TOTAL], [0, 0.1, 0.1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
        />
      ) : null}
      {SFX.map((s, i) => (
        <Sequence key={i} from={s.from} durationInFrames={s.dur ?? 90} name={`sfx-${s.src}`}>
          <Audio src={staticFile(`sfx/${s.src}`)} volume={s.volume} startFrom={s.trim ?? 0} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
