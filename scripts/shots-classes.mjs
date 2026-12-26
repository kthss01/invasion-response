// 병과 카드(테스트 모드, 19 문서 2절)를 하나씩 띄워 전투 장면을 찍는다. 그림을 눈으로 확인하는 데 쓴다.
// 사용법: node scripts/shots-classes.mjs <E2E 빌드 URL> <폴더> [infantry-0,engineer-1] [초 목록 3,7,12]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2];
const dir = process.argv[3];
const only = process.argv[4]?.split(',');
const at = (process.argv[5] ?? '3,7,12').split(',').map(Number);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${url}${url.includes('?') ? '&' : '?'}campaign`, { waitUntil: 'load' });
await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
await page.locator('[data-menu="sandbox"]').click();
await page.waitForSelector('.sandbox-screen:not(.hidden)');
const cards = await page.evaluate(() => [...document.querySelectorAll('[data-scenario^="class-"]')].map((b) => b.dataset.scenario));
console.log(`병과 카드 ${cards.length}장`);
for (const id of cards.filter((c) => !only || only.includes(c.slice(6)))) {
  await page.locator(`[data-scenario="${id}"]`).click();
  await page.locator('[data-action="scenario-start"]').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run');
  await page.evaluate(() => window.__sl.tank()); // 찍는 동안 쓰러지지 않게
  const t0 = await page.evaluate(() => window.__sl.app.state.time);
  const seen = new Set();
  for (const sec of at) {
    // 레벨업 창이 뜨면 첫 카드를 골라 이어 간다
    for (let i = 0; i < 300 && (await page.evaluate(() => window.__sl.app.state.time)) < t0 + sec; i++) {
      if (await page.evaluate(() => window.__sl.app.state.levelUpChoices.length > 0)) await page.keyboard.press('Digit1');
      await page.waitForTimeout(200);
    }
    await page.screenshot({ path: `${dir}/${id.slice(6)}-${sec}.png` });
    for (const x of await page.evaluate(() => window.__sl.app.state.squad[0].abilityStates.filter((a) => a.cooldownLeft > 0 || a.activeLeft > 0).map((a) => a.id))) seen.add(x);
  }
  console.log(id, '나간 능력:', [...seen].join(' '));
  await page.evaluate(() => window.__sl.app.toTitle());
  await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
  await page.locator('[data-menu="sandbox"]').click();
  await page.waitForSelector('.sandbox-screen:not(.hidden) [data-scenario]');
}
console.log(errors.length ? `오류 ${errors.length}: ${errors.slice(0, 5).join(' | ')}` : '오류 없음');
await browser.close();
