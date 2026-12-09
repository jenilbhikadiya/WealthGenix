import vo from './vo.json';
import { FPS } from './theme';

export type SceneId = keyof typeof vo;

// Frames of silence before the VO starts in each scene, and how long the picture holds after it ends.
const PRE = 18;
const TAIL: Partial<Record<SceneId, number>> = {
  s01_open: 36,
  s04_idea: 30,
  s07_score: 30,
  s08_leaks: 30,
  s10_lead: 36,
  s10c_multi: 30,
  s10d_tax: 30,
  s10e_family: 30,
  s12_impact: 30,
  s13_close: 75, // brand lockup hold
};

export const ORDER: SceneId[] = [
  's01_open',
  's02_riya',
  's03_partner',
  's04_idea',
  's05_connect',
  's05b_more',
  's05c_upload',
  's06_scan',
  's07_score',
  's08_leaks',
  's09_actions',
  's10_lead',
  's10b_whatif',
  's10c_multi',
  's10d_tax',
  's10e_family',
  's10f_lang',
  's11_trust',
  's11b_proof',
  's12_impact',
  's13_close',
];

export type SceneTiming = { id: SceneId; from: number; dur: number; voFrom: number; cue: (i: number) => number };

let t = 0;
export const SHOTS = Object.fromEntries(
  ORDER.map((id) => {
    const m = vo[id];
    const dur = PRE + Math.ceil(m.dur * FPS) + (TAIL[id] ?? 20);
    const s: SceneTiming = { id, from: t, dur, voFrom: PRE, cue: (i: number) => PRE + Math.round(m.cues[Math.min(i, m.cues.length - 1)] * FPS) };
    t += dur;
    return [id, s];
  }),
) as Record<SceneId, SceneTiming>;

export const TOTAL = t;
