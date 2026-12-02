import { continueRender, delayRender, staticFile } from 'remotion';

const faces: [string, string, string][] = [];
for (const w of ['400', '500', '600', '700', '800']) {
  faces.push(['Jakarta', `fonts/plus-jakarta-sans-latin-${w}-normal.woff2`, w]);
  faces.push(['Jakarta', `fonts/plus-jakarta-sans-latin-ext-${w}-normal.woff2`, w]);
}
faces.push(['JBMono', 'fonts/jetbrains-mono-latin-400-normal.woff2', '400']);
faces.push(['JBMono', 'fonts/jetbrains-mono-latin-600-normal.woff2', '600']);

if (typeof document !== 'undefined') {
  const handle = delayRender('fonts');
  Promise.all(
    faces.map(([fam, src, weight]) => {
      const ff = new FontFace(fam, `url(${staticFile(src)}) format('woff2')`, { weight, unicodeRange: src.includes('-ext-') ? 'U+0100-02AF, U+20A0-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF' : undefined });
      return ff.load().then((f) => document.fonts.add(f));
    }),
  ).then(() => continueRender(handle));
}
