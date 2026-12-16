// Run: node scripts/make-icons.mjs
// Renders Yachtly's icons from one original SVG mark: a white "Y" drawn as
// three rounded strokes (no font glyph), with the sun from the landing hero.
import { chromium } from '@playwright/test';

const NAVY = '#122B49';
const SUN = '#F2A65A';
const out = process.argv[2] ?? 'assets/images';
const store = process.argv[3] ?? 'docs/store-assets';

// The mark on a 100x100 grid, centred. `scale` shrinks it for safe zones.
const mark = (color, scale = 1, sun = true) => {
  const s = 0.56 * scale;
  const t = (100 - 100 * s) / 2;
  return `<g transform="translate(${t} ${t}) scale(${s})" fill="none" stroke="${color}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 14 L50 52 L82 14"/><path d="M50 52 L50 88"/>
    ${sun ? `<circle cx="86" cy="80" r="9" fill="${SUN}" stroke="none"/>` : ''}
  </g>`;
};
const svg = (body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">${bg ? `<rect width="100" height="100" fill="${bg}"/>` : ''}${body}</svg>`;

const files = [
  // iOS and the general app icon: square, no transparency (Apple rounds the corners).
  [`${out}/icon.png`, 1024, svg(mark('#FFFFFF', 1.15), NAVY)],
  // Android adaptive icon: the system crops to a circle/squircle within the middle 66%.
  [`${out}/android-icon-foreground.png`, 512, svg(mark('#FFFFFF', 0.95))],
  [`${out}/android-icon-background.png`, 512, svg('', NAVY)],
  [`${out}/android-icon-monochrome.png`, 512, svg(mark('#FFFFFF', 0.95, false))],
  // Splash: shown small on the navy splash background.
  [`${out}/splash-icon.png`, 228, svg(mark('#FFFFFF', 1.5))],
  // Browser tab.
  [`${out}/favicon.png`, 48, svg(mark('#FFFFFF', 1.45), NAVY)],
  // Play Store listing icon.
  [`${store}/icon-512.png`, 512, svg(mark('#FFFFFF', 1.15), NAVY)],
];

const browser = await chromium.launch();
for (const [file, size, body] of files) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${body}</body></html>`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
  console.log('wrote', file, size);
}
await browser.close();
