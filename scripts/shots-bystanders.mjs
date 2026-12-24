// 전장의 일반인 화면 캡처 (결정 85): 테스트 모드 상황 카드 '일반인이 있는 거리'를 실제로 시작해 찍는다.
// 사용법: node scripts/shots-bystanders.mjs <e2e 빌드 URL> [저장 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4752/invasion-response/';
const dir = process.argv[3] ?? 'docs/worklogs/img/2026-12-24-bystanders';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.app.sandbox.open());
const card = page.locator('[data-scenario="bystander-street"]');
await card.scrollIntoViewIfNeeded();
await page.waitForTimeout(3000);
await page.screenshot({ path: `${dir}/card.png` });
await card.click();
await page.locator('[data-action="head-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
/** 살아 있는 사람이 많고 세 모습이 함께 보이는 순간을 찾는다 */
const modes = () => page.evaluate(() => {
  const b = window.__sl.app.state?.bystanders;
  const n = { run: 0, cower: 0, trip: 0, lost: 0, brave: 0, escaped: b?.escaped, dead: b?.lost, t: window.__sl.app.state?.time.toFixed(1) };
  for (const p of b?.people ?? []) {
    n[p.mode]++;
    if (p.brave) n.brave++;
  }
  return n;
});
await page.waitForTimeout(1200);
await page.screenshot({ path: `${dir}/start.png` });
console.log('시작', JSON.stringify(await modes()));
const want = [['cower', (n) => n.cower >= 1 && n.run >= 2], ['trip', (n) => n.trip >= 1 && n.run >= 2], ['lost', (n) => n.lost >= 1]];
const until = Date.now() + 40000;
while (want.length && Date.now() < until) {
  const n = await modes();
  const i = want.findIndex(([, ok]) => ok(n));
  if (i >= 0) {
    await page.screenshot({ path: `${dir}/${want[i][0]}.png` });
    console.log(want[i][0], JSON.stringify(n));
    want.splice(i, 1);
  }
  await page.waitForTimeout(80);
}
// 자세별 가까운 그림: 시간을 멈추고 달림·웅크림·넘어짐·쓰러짐을 나란히 세워 찍는다 (그림 확인용으로 놓은 장면)
const poses = await page.evaluate(() => {
  const app = window.__sl.app;
  const s = app.state;
  app.sandbox.paused = true;
  s.enemies.length = 0;
  const proto = s.bystanders.people[0];
  const list = [];
  ['run', 'cower', 'trip', 'lost'].forEach((mode, i) => [3, 14].forEach((look, k) => {
    list.push({ ...proto, id: 900 + i * 2 + k, look, mode, modeTime: 0.6, dirX: k ? -1 : 1, dirY: 0, brave: false, hurt: false, x: s.player.x - 105 + i * 70, y: s.player.y + 90 + k * 40 });
  }));
  s.bystanders.people = list;
  return list.length;
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${dir}/poses.png`, clip: { x: 490, y: 415, width: 300, height: 100 } });
console.log('자세 그림', poses);
await page.evaluate(() => window.__sl.app.endSandboxRun());
await page.waitForSelector('.sbx-result');
await page.screenshot({ path: `${dir}/result.png` });
console.log('결과', await page.locator('.sbx-dl').innerText().then((t) => t.replace(/\s+/g, ' ')));
console.log('못 찍은 장면', want.map(([k]) => k).join(',') || '없음', '· 오류', errors.length, errors.slice(0, 3).join(' | '));
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
