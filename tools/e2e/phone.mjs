// Emulated phone: whole avatar call inside the page (no new tab), fake camera + recorded pitch.
import { chromium, devices } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] || 'http://127.0.0.1:8765';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(here, 'pitch.wav')}%noloop`,
    `--use-file-for-fake-video-capture=${path.join(here, 'slide.y4m')}`, '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ ...devices['Pixel 7'], permissions: ['camera', 'microphone'] });
const page = await ctx.newPage();
await page.goto(base);
await page.getByRole('button', { name: /face-to-face/i }).click();
await page.waitForURL(/#\/live\//, { timeout: 30000 });
const id = page.url().split('/').pop();
log('interview', id, 'new-tab buttons visible:', await page.getByText('Open in new tab').count());
const f = page.frameLocator('iframe');
await f.getByRole('textbox').first().fill('Founder', { timeout: 30000 });
await f.getByRole('button', { name: /continue|join/i }).first().click();
try { await f.getByRole('button', { name: /join/i }).first().click({ timeout: 8000 }); } catch {}
for (let i = 0; i < +(process.env.SECS || 50) / 10; i++) {
  await new Promise(r => setTimeout(r, 10000));
  const d = await (await fetch(`${base}/api/interviews/${id}`)).json();
  log(`t+${(i + 1) * 10}s lines=${d.transcript.length} scores=${Object.keys(d.scores).length}`, (d.transcript.at(-1)?.text || '').slice(0, 80));
  if (i === 1) await page.screenshot({ path: path.join(here, 'out', 'phone.png') });
}
await fetch(`${base}/api/interviews/${id}/end`, { method: 'POST' });
await browser.close();
