// Optional sharing tool. Run against the site served by "npm run serve".
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { once } from 'node:events';

const require = createRequire(import.meta.url);
const url = new URL(process.argv[2] || 'http://127.0.0.1:8080/');
url.searchParams.set('replay', '1');
const out = resolve(process.argv[3] || 'shots');
const fps = 16;
async function render() {
  const { chromium } = require(process.env.REPLAY_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({
    headless: true,
    args: process.env.REPLAY_SINGLE_PROCESS === '1' ? ['--single-process', '--disable-gpu'] : [],
  });
  let temp, encoder;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 }, reducedMotion: 'reduce' });
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.locator('#replay-panel[data-ready="true"]').waitFor();
    await page.locator('#district-count').filter({ hasText: /^\d+$/ }).waitFor();
    await mkdir(out, { recursive: true });
    temp = await mkdtemp(join(out, '.render-'));
    // Drive the actual player on a virtual clock so encoding speed cannot skip a placement.
    await page.clock.install();
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const card = page.locator('.map-card');
    const capture = () => card.screenshot({ type: 'jpeg', quality: 92 });
    const duration = Math.min(40000, Number(await page.locator('#scrub').getAttribute('max')) * 250);
    encoder = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-vf',
        'pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v',
        'libvpx-vp9',
        '-crf',
        '32',
        '-b:v',
        '0',
        '-pix_fmt',
        'yuv420p',
        join(temp, 'replay.webm'),
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    const done = once(encoder, 'close');
    done.catch(() => {});
    encoder.stdin.on('error', () => {}); // Propagate encoder failures from write callbacks and close.
    const write = (buffer) =>
      new Promise((ok, fail) => encoder.stdin.write(buffer, (e) => (e ? fail(e) : ok())));
    const initial = await capture();
    for (let i = 0; i < fps / 2; i++) await write(initial);
    await page.locator('#play').evaluate((b) => b.click());
    const frames = Math.ceil((duration * fps) / 1000) + 2;
    for (let i = 1; i <= frames; i++) {
      await page.clock.runFor(Math.round((i * 1000) / fps) - Math.round(((i - 1) * 1000) / fps));
      await write(await capture());
    }
    await page.waitForFunction(() => {
      const scrub = document.querySelector('#scrub');
      return scrub.value === scrub.max;
    });
    await page.clock.runFor(3000);
    const poster = await card.screenshot({ path: join(temp, 'replay.jpg'), type: 'jpeg', quality: 94 });
    for (let i = 0; i < fps; i++) await write(poster);
    encoder.stdin.end();
    const [code] = await done;
    if (code !== 0) throw Error('Video encoder exited with ' + code);
    for (const file of ['replay.webm', 'replay.jpg']) await rename(join(temp, file), join(out, file));
    console.log('Saved replay.webm and replay.jpg in ' + out);
  } finally {
    encoder?.stdin.destroy();
    if (encoder && encoder.exitCode === null) encoder.kill();
    await browser.close();
    if (temp) await rm(temp, { recursive: true, force: true });
  }
}
render().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
