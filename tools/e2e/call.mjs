// Emulated live interview: Chrome with a synthetic founder voice (pitch.wav) and a fake camera
// showing a slide (slide.y4m). Records a video of the page and prints the final verdict.
// Usage: node call.mjs [baseUrl]   (backend must be running; needs MAZED_AGENT_ID configured)
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] || 'http://127.0.0.1:8765';
const out = path.join(here, 'out');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(here, 'pitch.wav')}%noloop`,
    `--use-file-for-fake-video-capture=${path.join(here, 'slide.y4m')}`,
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,800',
  ],
});
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  permissions: ['camera', 'microphone'],
  recordVideo: { dir: out, size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
await page.goto(base);
await page.getByRole('button', { name: /start live interview/i }).click();
await page.waitForURL(/#\/live\//, { timeout: 30000 });
const id = page.url().split('/').pop();
log('interview', id);

// Join the Mazed call in its own tab (the page's "Open in new tab" path) with a real click.
const { join_url } = await (await fetch(`${base}/api/interviews/${id}`)).json();
const call = await ctx.newPage();
await call.goto(join_url);
await call.getByRole('button', { name: /start call/i }).click({ timeout: 30000 });
await page.bringToFront();
log('call started');

// The founder audio is ~155 s; watch the board while it plays.
for (let t = 0; t < 17; t++) {
  await page.waitForTimeout(10000);
  const iv = await (await fetch(`${base}/api/interviews/${id}`)).json();
  const said = iv.transcript.filter((m) => m.role !== 'system').length;
  const scored = Object.values(iv.scores || {}).filter((s) => s && s.score != null).length;
  log(`t+${(t + 1) * 10}s status=${iv.status} lines=${said} scored=${scored}/6 similar=${iv.similar.length} seen=${iv.seen.length}`);
  if (t === 6) await page.screenshot({ path: path.join(out, 'live.png') });
}

await page.getByRole('button', { name: /end interview/i }).click();
log('ended; waiting for verdict');
await page.waitForURL(/#\/report\//, { timeout: 60000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: path.join(out, 'report-quick.png'), fullPage: true });
for (let t = 0; t < 24; t++) {
  const iv = await (await fetch(`${base}/api/interviews/${id}`)).json();
  if (iv.status === 'done' || iv.status === 'failed') {
    log('final', iv.status, iv.report?.verdict, '|', iv.report?.headline, '|', iv.error || '');
    log('transcript:', JSON.stringify(iv.transcript.filter((m) => m.role !== 'system').map((m) => `${m.role}: ${m.text}`)));
    log('seen:', JSON.stringify(iv.seen));
    break;
  }
  await page.waitForTimeout(5000);
}
await page.waitForTimeout(2000);
await page.screenshot({ path: path.join(out, 'report-final.png'), fullPage: true });
await ctx.close();
await browser.close();
log('video + screenshots in', out);
