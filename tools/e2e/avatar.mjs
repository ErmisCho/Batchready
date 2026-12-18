// Emulated face-to-face (Tavus avatar) interview: fake camera + recorded pitch as the mic.
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] || 'http://127.0.0.1:8765';
const out = path.join(here, 'out');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(here, 'pitch.wav')}%noloop`,
    `--use-file-for-fake-video-capture=${path.join(here, 'slide.y4m')}`,
    '--autoplay-policy=no-user-gesture-required', '--window-size=1280,800'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['camera', 'microphone'] });
const page = await ctx.newPage();
await page.goto(base);
await page.getByRole('button', { name: /face-to-face/i }).click();
await page.waitForURL(/#\/live\//, { timeout: 30000 });
const id = page.url().split('/').pop();
const iv = await (await fetch(`${base}/api/interviews/${id}`)).json();
log('interview', id, iv.provider, iv.join_url);
const call = await ctx.newPage();
await call.goto(iv.join_url);
try {
  const name = call.getByRole('textbox').first();
  await name.waitFor({ timeout: 20000 });
  await name.fill('Founder');
  await call.getByRole('button', { name: /continue|join/i }).first().click();
} catch (e) { log('name step skipped', e.message.slice(0, 80)); }
try { await call.getByRole('button', { name: /join/i }).first().click({ timeout: 8000 }); } catch {}
for (let i = 0; i < +(process.env.SECS || 120) / 10; i++) {
  await new Promise(r => setTimeout(r, 10000));
  const d = await (await fetch(`${base}/api/interviews/${id}`)).json();
  log(`t+${(i + 1) * 10}s lines=${d.transcript.length} scores=${Object.keys(d.scores).length}`, (d.transcript.at(-1)?.text || '').slice(0, 90));
  if (i === 2) await call.screenshot({ path: path.join(out, 'avatar.png') });
}
await page.bringToFront();
await page.screenshot({ path: path.join(out, 'avatar-board.png') });
await fetch(`${base}/api/interviews/${id}/end`, { method: 'POST' });
log('ended');
await browser.close();
