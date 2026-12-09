// Render QA stills: node scripts/stills.mjs out/qa/v1 120 400 ...
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import path from 'node:path';
const [dir, ...frames] = process.argv.slice(2);
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
const composition = await selectComposition({ serveUrl, id: 'XRayPitch', browserExecutable: process.env.REMOTION_BROWSER });
for (const f of frames) {
  await renderStill({ serveUrl, composition, frame: Number(f), output: `${dir}/f${String(f).padStart(5, '0')}.jpg`, imageFormat: 'jpeg', scale: 0.5, browserExecutable: process.env.REMOTION_BROWSER });
  console.log('ok', f);
}
