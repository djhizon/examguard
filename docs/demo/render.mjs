// Render docs/demo/demo.html to docs/demo/demo.gif (README) and docs/demo/demo.mp4.
// Steps through window.render(t) frame by frame in headless Chromium, then encodes
// with ffmpeg (two-pass palette for the GIF). Usage: node docs/demo/render.mjs [fps]
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import process from 'node:process';
import { chromium } from 'playwright';

/* global window */

const here = dirname(fileURLToPath(import.meta.url));
const fps = Number(process.argv[2] ?? 30);
const frames = mkdtempSync(join(tmpdir(), 'examguard-reel-'));

// Prefer Playwright's own Chromium; fall back to an installed Google Chrome.
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(join(here, 'demo.html')).href);
const total = await page.evaluate(() => window.DURATION);
const count = Math.ceil(total * fps);
for (let i = 0; i < count; i++) {
  await page.evaluate((t) => window.render(t), i / fps);
  await page
    .locator('#stage')
    .screenshot({ path: join(frames, `f${String(i).padStart(5, '0')}.png`) });
  if (i % 60 === 0) process.stdout.write(`\rframe ${i}/${count}`);
}
await browser.close();
console.log(`\rrendered ${count} frames (${total.toFixed(1)} s)`);

const ff = (...args) =>
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const input = ['-framerate', String(fps), '-i', join(frames, 'f%05d.png')];
const mp4 = join(here, 'demo.mp4');
ff(
  ...input,
  '-vf',
  'scale=1920:1080:flags=lanczos',
  '-c:v',
  'libx264',
  '-preset',
  'slow',
  '-crf',
  '26',
  '-tune',
  'animation',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  mp4,
);
const gif = join(here, 'demo.gif');
const palette = join(frames, 'palette.png');
const scale = 'fps=15,scale=900:-1:flags=lanczos';
ff(...input, '-vf', `${scale},palettegen=max_colors=160:stats_mode=diff`, palette);
ff(
  ...input,
  '-i',
  palette,
  '-lavfi',
  `${scale}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
  gif,
);
rmSync(frames, { recursive: true, force: true });
for (const f of [gif, mp4])
  console.log(`${f.split('/').pop()}  ${(statSync(f).size / 1e6).toFixed(2)} MB`);
