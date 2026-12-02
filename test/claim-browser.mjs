// Optional headless QA. Use REPLAY_PLAYWRIGHT to select an existing Playwright installation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildIndex } from '../tools/registry/registry-format.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.REPLAY_PLAYWRIGHT || 'playwright');
const index = buildIndex({ local: true });
const base = 'https://world.test/common-ground/';
const claimHref = 'https://loopfunder.com/help-build/common-ground?claim=';
const items = index.lots.slice(3).map(lot => ({
  item_id: lot.id, points: 1, live_agents: 0,
  state: index.plots.some(p => p.id === lot.id) ? 'merged' : 'open',
  title: lot.kind[0].toUpperCase() + lot.kind.slice(1) + ' plot ' + lot.id,
}));
const [keyboardLot, pointerLot, blockedLot, noImageLot, inFlightLot, pendingLot] = items
  .filter(item => item.state === 'open').slice(0, 6).map(item => item.item_id);
assert.ok(pendingLot, 'The integration fixture needs six unpublished lots');
items.find(i => i.item_id === pointerLot).detail = { tier: 'standard', effort: { minutes: 20 } };
items.find(i => i.item_id === blockedLot).blocked = true;
const board = { project: { slug: 'common-ground', state: 'open' }, items };
const garden = { slug: 'garden', title: 'Garden', built: 1, total: 2 };
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1440, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    let offline = false, claimed = false;
    await page.route('**/*', async r => {
      const url = new URL(r.request().url());
      assert.equal(r.request().method(), 'GET');
      if (url.origin === 'https://loopfunder.com' && url.pathname === '/api/desk') {
        if (offline) return r.abort();
        const project = url.searchParams.get('project');
        const replies = {
          board: project === 'common-ground' ? board : { project: garden, counters: { open: 1 } },
          projects: { projects: [garden] },
          activity: { cursor: '1', live: [{item_id: inFlightLot, state: 'claimed', handle: '~ada'},
            ...(claimed ? [{item_id: keyboardLot, state: 'claimed', handle: '~bea'}] : [])],
            events: [{seq: 1, item_id: pendingLot, kind: 'accepted', handle: '~lin'}] },
          timeline: { project: 'common-ground', items: [] },
        };
        return r.fulfill({ json: replies[url.searchParams.get('action')] || {} });
      }
      if (!url.href.startsWith(base)) throw Error('Unexpected read: ' + url.href);
      const path = url.href.slice(base.length).split('?')[0] || 'index.html';
      if (path === 'plots/index.json') return r.fulfill({ json: index });
      if (path === 'thumbs/slot-' + noImageLot + '.svg') return r.fulfill({ status: 404, body: '' });
      try {
        return await r.fulfill({ path: new URL('../' + path, import.meta.url).pathname });
      } catch {
        return r.fulfill({status: 404, body: ''});
      }
    });
    await page.clock.install();
    await page.goto(base);
    await page.getByText(items.filter(i => i.state === 'merged').length + ' contributed', {exact:true}).waitFor();
    const intro = page.locator('.intro');
    assert.match(await intro.innerText(), /choose an open plot/i);
    assert.ok((await intro.locator('a').boundingBox()).y < 600);
    assert.equal(await intro.locator('a').getAttribute('href'), claimHref.split('?')[0]);
    const map = page.locator('#world'), dialog = page.getByRole('dialog');
    const dismiss = async () => {
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await page.waitForFunction(() => !location.hash);
    };
    const inspect = async id => {
      await page.evaluate(id => { location.hash = id; }, id);
      await dialog.waitFor();
    };
    const cta = dialog.getByRole('link', {name:'Claim this spot', exact:true});
    await map.focus();
    // From the seed, move vertically along its clear column, then across
    // the target row. Arrow navigation skips the four central plaza cells.
    const seed = index.lots.find(l => l.id === 'p001');
    const dest = index.lots.find(l => l.id === keyboardLot);
    for (let step = 0; step < Math.abs(dest.y - seed.y); step++)
      await page.keyboard.press(dest.y > seed.y ? 'ArrowDown' : 'ArrowUp');
    const across = index.lots.filter(l => l.y === dest.y && l.x !== seed.x &&
      l.x >= Math.min(seed.x, dest.x) && l.x <= Math.max(seed.x, dest.x));
    for (const lot of across) await page.keyboard.press(dest.x > seed.x ? 'ArrowRight' : 'ArrowLeft');
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    assert.equal(await cta.getAttribute('href'), claimHref + keyboardLot);
    assert.equal(await dialog.getByRole('heading').innerText(), items.find(i => i.item_id === keyboardLot).title);
    assert.match(await dialog.innerText(), /estimate unavailable/i);
    await page.keyboard.press('Tab');
    assert.ok(await cta.evaluate(el => el === document.activeElement));
    await dismiss();
    assert.ok(await map.evaluate(el => el === document.activeElement));
    const {x, y, width:w, height:h} = await map.boundingBox();
    const s = Math.min(w / 32.5, h / 15.7);
    const lot = index.lots.find(l => l.id === pointerLot);
    await page.mouse.click(x + w / 2 + (lot.x - lot.y) * s,
      y + h * 0.49 + ((lot.x + lot.y + 1) * 0.47 - 5.64) * s);
    await dialog.waitFor();
    assert.equal(await cta.getAttribute('href'), claimHref + lot.id);
    assert.match(await dialog.innerText(), /standard.*20 min/is);
    await dialog.locator('img').evaluate(img => img.decode());
    assert.equal(await dialog.locator('img').getAttribute('src'), './thumbs/slot-' + pointerLot + '.svg');
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await dismiss();
    for (const [id, status] of [['p001', /Placed by/], [index.plots.at(-1).id, /Placed by/], [blockedLot, /unavailable|waiting/i],
      [inFlightLot, /~ada/], [pendingLot, /publication/i]]) {
      await inspect(id);
      assert.match(await dialog.innerText(), status);
      assert.equal(await dialog.locator('a[href*="?claim="]').count(), 0);
      await dismiss();
    }
    await inspect(noImageLot);
    await dialog.getByText('Plot preview unavailable.').waitFor();
    assert.equal(await cta.getAttribute('href'), claimHref + noImageLot);
    await dismiss();

    await inspect(keyboardLot);
    await cta.focus();
    claimed = true;
    await page.clock.fastForward(15100);
    await dialog.getByText(/Claimed by ~bea/).waitFor();
    assert.equal(await cta.count(), 0);
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
    claimed = false;
    await page.clock.fastForward(15100);
    await cta.waitFor();
    await dismiss();
    await page.locator('#district-list button').first().click();
    assert.equal(await dialog.locator('a[href*="?claim="]').count(), 0);
    await dismiss();
    await page.locator('#replay-link').click();
    await page.locator('#replay-panel[data-ready="true"]').waitFor();
    await inspect(keyboardLot);
    assert.equal(await dialog.locator('a[href*="?claim="]').count(), 0);
    await dismiss();
    offline = true;
    await page.goto(base + '#' + keyboardLot);
    const check = dialog.getByRole('link', {name:/check availability/i});
    assert.equal(await check.getAttribute('href'), claimHref + keyboardLot);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + 'px · pointer, keyboard, focus return, metadata, exclusions, replay and offline passed');
  }
} finally {
  await browser.close();
}
