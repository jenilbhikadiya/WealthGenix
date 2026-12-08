import { SHOTS } from './timeline';

type Cue = { from: number; src: string; volume: number; dur?: number; trim?: number; note: string };
// riser-cine.mp3 peaks at its end (~146f); `trim` skips the start so the peak lands on `from + dur`.
const RISER = 146;
const at = (id: keyof typeof SHOTS, off: number) => SHOTS[id].from + off;
const cue = (id: keyof typeof SHOTS, i: number, off = 0) => SHOTS[id].from + SHOTS[id].cue(i) + off;

// Declarative SFX pin table. Every entry is relative to a scene start or a VO cue, so it follows retimes.
export const SFX: Cue[] = [
  { from: cue('s01_open', 1, -4), src: 'data-scan.mp3', volume: 0.35, dur: 75, note: 'scan beam reveals X-ray layer' },
  { from: cue('s02_riya', 2, -6), src: 'paper-slide.mp3', volume: 0.3, note: 'fund cards deal into apps' },
  { from: cue('s03_partner', 1), src: 'swoosh-slow.mp3', volume: 0.25, note: 'cold-call list struck out' },
  { from: cue('s04_idea', 0, -40), src: 'riser-cine.mp3', volume: 0.25, dur: 40, trim: RISER - 40, note: 'into logo reveal' },
  { from: cue('s04_idea', 0, 0), src: 'sweep-digital.mp3', volume: 0.35, note: 'logo scan wipe' },
  { from: cue('s04_idea', 2, 4), src: 'paper-slide.mp3', volume: 0.25, note: 'business-goal pill' },
  { from: cue('s05_connect', 0, 74), src: 'switch-tap.mp3', volume: 0.5, note: 'consent click' },
  { from: cue('s05_connect', 1, -6), src: 'air-woosh-quick.mp3', volume: 0.2, note: 'switch to manual tab' },
  { from: cue('s05b_more', 1, 70), src: 'sparkle.mp3', volume: 0.2, note: 'never uploaded line' },
  { from: cue('s05b_more', 2), src: 'paper-slide.mp3', volume: 0.25, note: 'holdings found' },
  { from: cue('s05b_more', 3, -8), src: 'air-woosh-quick.mp3', volume: 0.2, note: 'cut to AA consent' },
  { from: at('s05b_more', SHOTS.s05b_more.voFrom + Math.round(22.46 * 30) - 26), src: 'switch-tap.mp3', volume: 0.5, note: 'Approve & fetch' },
  { from: cue('s05c_upload', 1, 30), src: 'hit-weak.mp3', volume: 0.3, note: 'document rejected' },
  { from: cue('s05c_upload', 2, 20), src: 'pop.mp3', volume: 0.3, note: 'what to upload instead' },
  { from: cue('s05c_upload', 3, -8), src: 'air-woosh-quick.mp3', volume: 0.2, note: 'to zip upload' },
  { from: cue('s05c_upload', 4, 30), src: 'paper-slide.mp3', volume: 0.25, note: 'documents checked list' },
  { from: at('s06_scan', 8), src: 'data-compute.mp3', volume: 0.18, dur: 120, note: 'scan running' },
  ...[2, 3, 4, 5, 6].map((i) => ({ from: cue('s06_scan', i), src: 'clock-tick-single.mp3', volume: 0.35, note: `check ${i - 1} ticks` })),
  { from: cue('s07_score', 1, -14), src: 'riser-cine.mp3', volume: 0.2, dur: 50, trim: RISER - 50, note: 'score counts up' },
  { from: cue('s07_score', 1, 36), src: 'bass-hit-short.mp3', volume: 0.45, note: 'score lands at 54' },
  { from: cue('s08_leaks', 0), src: 'hit-weak.mp3', volume: 0.4, note: 'leak 1' },
  { from: cue('s08_leaks', 2), src: 'hit-weak.mp3', volume: 0.4, note: 'leak 2' },
  { from: cue('s08_leaks', 4), src: 'hit-weak.mp3', volume: 0.4, note: 'leak 3' },
  { from: cue('s08_leaks', 6), src: 'whoosh-fast.mp3', volume: 0.25, note: 'goal stage' },
  { from: cue('s09_actions', 2, 6), src: 'switch-tap.mp3', volume: 0.5, note: 'Invest in NJ Flexi Cap tap' },
  { from: cue('s09_actions', 2, 20), src: 'air-woosh-quick.mp3', volume: 0.25, note: 'camera pans to E-Wealth app card' },
  { from: cue('s09_actions', 3, -8), src: 'transition-tech.mp3', volume: 0.25, note: 'cut to NJ client report' },
  { from: cue('s09_actions', 4), src: 'sparkle.mp3', volume: 0.3, note: 'healthy NJ portfolio celebrated' },
  { from: cue('s10_lead', 1, 30), src: 'switch-tap.mp3', volume: 0.55, note: 'Fix with an NJ partner tap' },
  { from: cue('s10_lead', 3, -4), src: 'pop.mp3', volume: 0.35, note: 'call booked' },
  { from: cue('s10_lead', 4, -6), src: 'air-woosh-quick.mp3', volume: 0.2, note: 'camera moves to the partner-app lead card' },
  { from: cue('s10b_whatif', 2, 34), src: 'switch-tap.mp3', volume: 0.5, note: 'switch-to-NJ checkbox' },
  { from: cue('s10b_whatif', 3, 6), src: 'bass-hit-short.mp3', volume: 0.35, note: '54 → 82' },
  { from: cue('s10c_multi', 1, 60), src: 'paper-slide.mp3', volume: 0.22, note: 'asset pills' },
  { from: cue('s10c_multi', 3, -6), src: 'transition-tech.mp3', volume: 0.22, note: 'to 8 findings' },
  { from: cue('s10c_multi', 4, 10), src: 'hit-weak.mp3', volume: 0.35, note: '67 / 100' },
  { from: cue('s10d_tax', 2, -6), src: 'shimmer-sparkle-sweep.mp3', volume: 0.25, note: '₹19,625 counter' },
  { from: cue('s10e_family', 2, 20), src: 'pop.mp3', volume: 0.35, note: 'household score' },
  { from: cue('s10e_family', 3, -4), src: 'swoosh-slow.mp3', volume: 0.22, note: 'business lens in' },
  { from: cue('s10f_lang', 1, 4), src: 'switch-tap.mp3', volume: 0.45, note: 'pick Hindi' },
  { from: cue('s10f_lang', 1, 50), src: 'sweep-digital.mp3', volume: 0.25, note: 'site switches to Hindi' },
  { from: cue('s10f_lang', 2, -4), src: 'sweep-digital.mp3', volume: 0.25, note: 'Gujarati' },
  ...[0, 30, 66, 128, 178].map((d) => ({ from: cue('s11b_proof', 1, d), src: 'clock-tick-single.mp3', volume: 0.3, note: 'trust step' })),
  { from: cue('s11b_proof', 2, 46), src: 'sparkle.mp3', volume: 0.3, note: 'Data stays at NJ badge' },
  { from: cue('s12_impact', 6), src: 'shimmer-sparkle-sweep.mp3', volume: 0.25, note: 'growth line' },
  { from: at('s13_close', 4 - 90), src: 'riser-cine.mp3', volume: 0.28, dur: 90, trim: RISER - 90, note: 'into close' },
  { from: at('s13_close', 4), src: 'impact-cine-big.mp3', volume: 0.5, dur: 90, note: 'logo lands (peak)' },
  { from: cue('s13_close', 1, 10), src: 'sparkle.mp3', volume: 0.3, note: 'tagline sparkle' },
];
