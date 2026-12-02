// Optional headless interaction checks and captures. Serve the repository first.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.REPLAY_PLAYWRIGHT || 'playwright');
const fixture = JSON.parse(fs.readFileSync('test/fixtures/site-desk.json'));
const published = JSON.parse(fs.readFileSync('plots/index.json'));
// This recorded activity starts with the three original placements.
const index = { ...published, plots: published.plots.filter(p => ['p001', 'p002', 'p003'].includes(p.id)) };
const snapshot = JSON.parse(fs.readFileSync('src/districts.json'));
async function verify() {
  const browser = await chromium.launch({
    headless: true,
    args: process.env.REPLAY_SINGLE_PROCESS === '1' ? ['--single-process', '--disable-gpu'] : [],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let capture = fixture.activity[0],
      art = index,
      timelineCalls = 0;
    const time = Date.now();
    const relative = (m) => new Date(time - m * 60000).toISOString();
    capture = {
      ...capture,
      now: relative(0),
      live: [
        { ...capture.live[0], since: relative(2) },
        { ...capture.live[1], since: relative(1), state: 'checked' },
      ],
      events: [{ ...capture.events[0], at: relative(5) }],
    };
    fixture.globalActivity.events.forEach((e, i) => (e.at = relative(3 - i)));
    const routes = [];
    await page.route('**/api/desk?**', async (r) => {
      const url = new URL(r.request().url());
      const action = url.searchParams.get('action');
      routes.push(url);
      let reply;
      if (action === 'timeline') {
        timelineCalls++;
        reply = fixture.timeline;
      }
      if (action === 'activity')
        reply = url.searchParams.has('project')
          ? capture
          : {
              ...fixture.globalActivity,
              events: fixture.globalActivity.events.map((e) => ({
                ...e,
                project: 'glass-garden',
                project_title: 'Glass Garden',
              })),
            };
      if (action === 'projects') reply = { projects: snapshot };
      if (action === 'board') {
        const slug = url.searchParams.get('project');
        const accepted = new Set(capture.events.filter(event => event.kind === 'accepted').map(event => event.item_id));
        reply = {
          project: { slug, state: 'open', item_url: 'https://example.org/#{item}' },
          ...(slug === 'common-ground' ? { items: index.lots.slice(3).map(lot => ({
            item_id: lot.id, state: accepted.has(lot.id) ? 'merged' : 'open', live_agents: 0,
          })) } : {}),
          counters: { open: snapshot.find((d) => d.slug === slug)?.open ?? 2 },
        };
      }
      await r.fulfill({ json: reply ?? {}, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.route('**/plots/index.json', (r) => r.fulfill({ json: art }));
    const base = process.argv[2] || 'http://127.0.0.1:8080/';
    fs.mkdirSync('scratch', { recursive: true });
    page.setDefaultTimeout(45000);
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(base + '?replay=1', { waitUntil: 'commit' });
    await page.locator('#replay-panel[data-ready="true"]').waitFor();
    await page.getByRole('button', { name: 'Back to live' }).click();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.getByRole('heading', { name: 'Happening now' }).waitFor();
    await page.waitForFunction(() => document.querySelector('#now-list')?.textContent.includes('~ada'));
    assert.match(await page.locator('#now-list').innerText(), /being checked/i);
    await page.waitForFunction(() => document.querySelector('#feed').textContent.includes('Birch at dusk'));
    await page.locator('#district-list button').filter({ hasText: 'Glass Garden' }).click();
    assert.match(await page.locator('dialog').innerText(), /Birch at dusk/i);
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      document.activeElement.blur();
      window.scrollTo({ top: 0, behavior: 'instant' });
      document.querySelector('#district-list').scrollTop = 0;
    });
    await page.screenshot({ path: 'scratch/live-1440.png' });
    await page.setViewportSize({ width: 375, height: 940 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: 'scratch/live-375.png' });
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('link', { name: 'Replay', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#scrub')?.max === '5');
    assert.equal(new URL(page.url()).searchParams.get('replay'), '1');
    const scrub = page.locator('#scrub');
    await scrub.focus();
    await page.keyboard.press('Home');
    assert.match(await page.locator('#replay-count').innerText(), /^0/);
    for (const key of ['ArrowRight', 'ArrowRight']) await page.keyboard.press(key);
    assert.match(await page.locator('#replay-count').innerText(), /^2/);
    await page.locator('#scrub').evaluate((el) => el.blur());
    await page.screenshot({ path: 'scratch/replay-1440.png' });
    await scrub.focus();
    await page.keyboard.press('End');
    assert.match(await page.locator('#replay-count').innerText(), /^3/);
    await page.getByRole('button', { name: 'Back to live' }).click();
    await page.getByRole('link', { name: 'Replay', exact: true }).click();
    assert.equal(timelineCalls, 1);
    await page.getByRole('button', { name: '16×', exact: true }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#scrub').value === '5');
    await page.getByRole('button', { name: 'Back to live' }).click();
    const poll = async (predicate) => {
      await page.clock.fastForward(15100);
      await page.waitForFunction(predicate);
    };
    capture = fixture.activity[1];
    await poll(() => document.querySelector('#now-list').innerText.includes('Reopened'));
    assert.match(await page.locator('#lot-list li[data-id="p014"]').textContent(), /Being checked.*~ada/);
    assert.match(await page.locator('#lot-list li[data-id="p019"]').textContent(), /Open plot/);
    capture = fixture.activity[2];
    await poll(() => document.querySelector('#now-list').innerText.includes('Awaiting publication'));
    await page.getByText('1 contributed', {exact:true}).waitFor();
    art = { ...index, plots: [...index.plots, { ...index.plots[0], id: 'p014' }] };
    await poll(() => document.querySelector('#lot-list li[data-id="p014"]').textContent.includes('Placed by ~ada'));
    assert.match(await page.locator('#lot-list li[data-id="p014"]').textContent(), /Placed by ~ada/);
    capture = fixture.activity[3];
    await poll(() => document.querySelector('#now-list').innerText.includes('Removed'));
    await page.getByText('0 contributed', {exact:true}).waitFor();
    assert.ok(routes.some((url) => url.searchParams.get('since') === fixture.activity[2].cursor));
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const reads = routes.length;
    await page.clock.fastForward(90000);
    assert.equal(routes.length, reads);
    const resumed = page.waitForRequest((r) => r.url().includes('action=activity'));
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await resumed;
    assert.deepEqual(errors, []);
    console.log(
      'Headless desktop/mobile, activity, districts, reduced motion, replay, speed, keyboard, deep link verified.',
    );
  } finally {
    await browser.close();
  }
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
