import { staticFile } from 'remotion';

// Bundled web fonts as a fallback for machines without Sora/Inter/JetBrains Mono installed.
// (No delayRender here: a module-level font wait proved flaky in long multi-tab renders.
//  For deterministic renders install the fonts system-wide; see README.)
const faces: [string, string, string][] = [];
for (const w of ['400', '600', '700', '800']) faces.push(['SoraWeb', `fonts/sora-latin-${w}-normal.woff2`, w]);
for (const w of ['400', '500', '600', '700']) {
  faces.push(['InterWeb', `fonts/inter-latin-${w}-normal.woff2`, w]);
  faces.push(['InterWeb', `fonts/inter-latin-ext-${w}-normal.woff2`, w]);
}
faces.push(['JBMonoWeb', 'fonts/jetbrains-mono-latin-400-normal.woff2', '400']);
faces.push(['JBMonoWeb', 'fonts/jetbrains-mono-latin-600-normal.woff2', '600']);

if (typeof document !== 'undefined' && !document.getElementById('xray-fonts')) {
  const style = document.createElement('style');
  style.id = 'xray-fonts';
  style.textContent = faces
    .map(([fam, src, w]) => `@font-face{font-family:'${fam}';src:url('${staticFile(src)}') format('woff2');font-weight:${w};font-display:block;${src.includes('-ext-') ? 'unicode-range:U+0100-02AF,U+20A0-20C0;' : ''}}`)
    .join('\n');
  document.head.appendChild(style);
}
