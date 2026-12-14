# NJ WealthGenix logo (14 December)

jenil asked for a WealthGenix logo in the NJ logo family (NJ WEALTH, NJ CAPITAL,
NJ MUTUAL FUND, NJ E-Wealth, NJ PARTNER DESK): red banner, white keylines, the
blue/black/red Nj mark in a white box, product name in bold white caps.
The Nj mark is redrawn in SVG; text is outlined to paths (Liberation Sans Bold).

| File | Use |
| --- | --- |
| `logo-banner.svg` | Main horizontal lockup (web header, Flutter home bar) |
| `logo-banner-tagline.svg` / `.png` | With "Clear the path to your goals" (web footer, app splash) |
| `logo-light.svg`, `logo-dark.svg` | No banner, for white or dark backgrounds |
| `icon.svg`, `icon-512.png` | Rounded app icon (Android launcher) |
| `icon-square.svg` | Square icon (iOS, PWA, apple-touch-icon) |
| `favicon.svg`, `mark.svg` | Favicon and the bare Nj mark |
| `logo-sheet.jpg` | All variants on one page |
| `screenshots/` | Website and app, before and after |

Rebuild: `pip install fonttools && python3 artifacts/14_december/logo/generate.py && node artifacts/14_december/logo/rasterize.js`
(generate.py copies the web SVGs to web/assets/brand/; rasterize.js writes every favicon, launcher icon, iOS icon and splash PNG.)

Also on the OTP login card (banner with tagline). The before shots were taken on main before the
OTP login and account menu landed, so the header in them has fewer buttons.
