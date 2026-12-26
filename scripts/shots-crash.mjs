// 비행체가 떨어진 전장 캡처 (19 문서 12절, 결정 120): 잔해 지대, 추락 현장, 불시착을 등급마다 찍는다.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const all = process.argv.slice(2);
const flags = Object.fromEntries(all.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const [url, dir, origins = 'debris,crash,grounded', classes = 'scoutSmall,abductor,transport,warship'] = all.filter((a) => !a.startsWith('--'));
const seed = Number(flags.seed ?? 42);
const [w, h] = (flags.size ?? '1366x768').split('x').map(Number);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let errors = 0;
for (const origin of origins.split(',')) {
  for (const ufoClass of classes.split(',')) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', (e) => (errors++, console.log(`오류 ${origin} ${ufoClass}: ${e.message}`)));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => '__sl' in window);
    await page.evaluate(() => window.__sl.imagesSettled());
    const spots = await page.evaluate(
      ([origin, ufoClass, seed]) => {
        const sl = window.__sl;
        sl.app.startRun(seed);
        const squad = sl.app.state.launch.squad;
        const kind = origin === 'grounded' ? 'raid' : 'recover';
        sl.app.startCampaignRun({ mission: { id: 'shot', kind, title: '', region: '', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed, origin, ufoClass }, squad, threat: 0 }, seed);
        sl.tank();
        sl.app.state.time = 10;
        const s = sl.app.state;
        const site = s.wreck;
        const out = [['start', 0, 0]];
        if (site) out.push(['hull', site.x, site.y]);
        const g = s.walls?.layout;
        if (g) for (const z of g.zones) out.push([`room-${z.id}`, g.originX + (z.cx + z.w / 2) * 40, g.originY + (z.cy + z.h / 2) * 40]);
        return out;
      },
      [origin, ufoClass, seed],
    );
    for (const [name, x, y] of spots) {
      await page.evaluate(([x, y]) => window.__sl.moveSquad(x, y), [x, y]);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${dir}/${origin}-${ufoClass}-${name}.jpg`, type: 'jpeg', quality: 84 });
    }
    await page.close();
  }
}
await browser.close();
console.log(errors ? `오류 ${errors}건` : `저장: ${dir}`);
