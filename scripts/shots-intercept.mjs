// 결정 88 실제 흐름 캡처: 새 캠페인 → 지구 상황판 스캔 → 첫 비행체 탐지(신호 포착) → 요격기 선택
// → 격납고 발진 → 지구본 접근 → 조준 고정 → 공중전 시작 → 격추 → 지구본 귀환 → 결과 카드.
// 사용: npm run build:e2e && node scripts/serve.mjs dist-e2e 4422 && node scripts/shots-intercept.mjs [url] [출력 폴더] [너비] [높이]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { pinCampaignSeed, scanUntilCard, startNewCampaign } from './lib/campaign.mjs';

const url = process.argv[2] ?? 'http://localhost:4422/survivors-lab/';
const dir = process.argv[3] ?? 'shots-intercept';
const W = Number(process.argv[4] ?? 1366);
const H = Number(process.argv[5] ?? 768);
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const shot = (name) => page.screenshot({ path: `${dir}/${name}-${W}.png` });
const at = async (t0, ms) => {
  const wait = ms - (Date.now() - t0);
  if (wait > 0) await page.waitForTimeout(wait);
};
const mode = () => page.evaluate(() => window.__sl.app.mode);

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await pinCampaignSeed(page, 7);
await startNewCampaign(page);
await page.keyboard.press('KeyG');
await page.waitForFunction(() => window.__sl.app.mode === 'command');
await page.mouse.move(2, H - 2);
await page.waitForTimeout(800);

// 1) 스캔: 실제로 Space 를 눌러 레이더가 도는 모습
await page.keyboard.press('Space');
await page.waitForTimeout(900);
await shot('i1-scan');

// 2) 첫 비행체 탐지까지 (다른 카드는 넘긴다). 카드가 뜨기 전의 지구본 연출과 카드
const found = await scanUntilCard(page, /비행체 탐지|사냥선 탐지/, 60);
const t0 = Date.now();
await at(t0, 700);
await shot('i2-detect');
await at(t0, 2300);
await shot('i3-detect-card');
console.log('탐지 카드', found.title, '날짜', found.day, '본 카드', found.seen.join(' / '));

// 3) 요격기 선택 → 출격 연출
await page.locator('.ev-opt[data-action="openIntercept"]').click();
await page.waitForSelector('.intercept-picker', { timeout: 5000 });
await shot('i4-picker');
await page.locator('.intercept-picker .intercept-go, .intercept-picker .intercept-opt:enabled').first().click();
const t1 = Date.now();
for (const [ms, name] of [
  [500, 'i5-hangar-doors'],
  [1300, 'i6-hangar-launch'],
  [3000, 'i7-approach'],
  [5000, 'i8-lock'],
]) {
  await at(t1, ms);
  await shot(name);
}
await page.waitForFunction(() => window.__sl.app.mode === 'air', null, { timeout: 15000 });
await page.waitForFunction(() => window.__sl.app.flow.air?.state, null, { timeout: 10000 });
console.log('출격 → 공중전', Date.now() - t1, 'ms');
await page.waitForTimeout(500);
await shot('i9-air');

// 4) 격추 → 지휘소 귀환 연출 → 결과 카드
await page.evaluate(() => {
  window.__sl.airBoss();
  const b = window.__sl.app.flow.air.state.boss;
  if (b) b.hp = 1;
});
await page.waitForSelector('.air-result', { timeout: 30000 });
await page.locator('.air-result .air-primary').click();
await page.waitForFunction(() => window.__sl.app.mode === 'command', null, { timeout: 10000 });
const t2 = Date.now();
await at(t2, 500);
await shot('i10-return-mark');
await at(t2, 1500);
await shot('i11-return-fly');
await at(t2, 3200);
await shot('i12-return-card');
console.log('모드', await mode(), '오류', JSON.stringify(errors));
await browser.close();
