// Draws the app icons from one SVG and saves them as PNGs. Run with: node scripts/make-icons.mjs
// Uses the Chromium that Playwright installs (npx playwright install chromium).
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";

const art = (scale) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <path d="M256 170 C214 142 156 138 108 152 V360 C156 346 214 350 256 380 Z" fill="#fbf7ee"/>
    <path d="M256 170 C298 142 356 138 404 152 V360 C356 346 298 350 256 380 Z" fill="#fdecc4"/>
    <path d="M256 170 V380" stroke="#27457a" stroke-width="10" stroke-linecap="round"/>
    <path d="M292 262 l30 30 l56 -68" fill="none" stroke="#27457a" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M140 214 h78 M140 256 h78 M140 298 h54" stroke="#27457a" stroke-opacity=".45" stroke-width="12" stroke-linecap="round"/>
  </g>`;

// "any": rounded tile on a transparent corner. "maskable": full bleed, art inside the safe zone.
const svg = (maskable) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${maskable ? 0 : 112}" fill="#27457a"/>${art(maskable ? 0.74 : 1)}</svg>`;

const OUT = [
  ["public/icons/icon-192.png", 192, false],
  ["public/icons/icon-512.png", 512, false],
  ["public/icons/maskable-192.png", 192, true],
  ["public/icons/maskable-512.png", 512, true],
  ["app/apple-icon.png", 180, true],
  ["app/icon.png", 64, false],
];

const browser = await chromium.launch();
for (const [file, size, maskable] of OUT) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg(maskable)}`);
  await writeFile(file, await page.screenshot({ omitBackground: true, type: "png" }));
  await page.close();
  console.log(file);
}
await browser.close();
