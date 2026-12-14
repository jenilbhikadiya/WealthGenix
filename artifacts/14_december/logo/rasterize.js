// Renders the logo SVGs to the PNGs the web and Flutter apps need.
// Run after generate.py:  node artifacts/14_december/logo/rasterize.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const HERE = __dirname, REPO = path.resolve(HERE, '../../..');
const svg = n => fs.readFileSync(path.join(HERE, n), 'utf8');
const M = p => path.join(REPO, 'mobile', p);
const W = p => path.join(REPO, 'web', p);
const RED = '#D7182F';
// [svg, width px, height px, out, background]
const jobs = [
  ['favicon.svg', 32, 32, W('assets/brand/favicon-32.png')],
  ['icon-square.svg', 180, 180, W('assets/brand/apple-touch-icon.png')],
  ['icon.svg', 512, 512, path.join(HERE, 'icon-512.png')],
  ['logo-banner-tagline.svg', 1302, 336, path.join(HERE, 'logo-banner-tagline.png')],
  // Flutter home app bar (4x of 168x32 dp)
  ['logo-banner.svg', 672, 128, M('assets/brand/logo-banner.png')],
  // Flutter web
  ['favicon.svg', 32, 32, M('web/favicon.png')],
  ['icon-square.svg', 192, 192, M('web/icons/Icon-192.png')],
  ['icon-square.svg', 512, 512, M('web/icons/Icon-512.png')],
  ['maskable', 192, 192, M('web/icons/Icon-maskable-192.png')],
  ['maskable', 512, 512, M('web/icons/Icon-maskable-512.png')],
  // Android launcher
  ...[['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]
    .map(([d, s]) => ['icon.svg', s, s, M(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`)]),
  // Android splash logo (280dp wide)
  ...[['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]
    .map(([d, k]) => ['logo-banner-tagline.svg', Math.round(280 * k), Math.round(72.3 * k), M(`android/app/src/main/res/drawable-${d}/launch_logo.png`)]),
  // iOS splash (280pt wide)
  ...[['', 1], ['@2x', 2], ['@3x', 3]]
    .map(([s, k]) => ['logo-banner-tagline.svg', 280 * k, Math.round(72.3 * k), M(`ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage${s}.png`)]),
];
// iOS app icons: opaque square, iOS rounds the corners itself.
const iosDir = M('ios/Runner/Assets.xcassets/AppIcon.appiconset');
for (const f of fs.readdirSync(iosDir).filter(f => f.endsWith('.png'))) {
  const m = f.match(/(\d+(?:\.\d+)?)x[\d.]+@(\d)x/);
  const s = Math.round(parseFloat(m[1]) * +m[2]);
  jobs.push(['icon-square.svg', s, s, path.join(iosDir, f)]);
}
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${RED}"/>`
  + `<image href="data:image/svg+xml;base64,${Buffer.from(svg('mark.svg')).toString('base64')}" x="25" y="25" width="50" height="50"/></svg>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [name, w, h, out] of jobs) {
    const src = name === 'maskable' ? maskable : svg(name);
    const body = src.replace(/<svg ([^>]*?)width="[^"]+" height="[^"]+"/, '<svg $1').replace('<svg ', `<svg width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet" `);
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<html><body style="margin:0;background:transparent">${body}</body></html>`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.locator('svg').first().screenshot({ path: out, omitBackground: true });
  }
  await b.close();
  console.log('wrote', jobs.length, 'PNGs');
})();
