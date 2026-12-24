// 기지 시설 네 화면(정비소·연구실·훈련소·병영) 전후 비교 캡처와 배치 점검 (결정 57).
// 같은 목업 기지와 같은 새 캠페인을 1366×768, 1920×1080 으로 찍고 가로 넘침, 버튼 겹침, 작은 글자를 센다.
// 사용법: node scripts/shots-facility.mjs <E2E 빌드 URL> <폴더> <접두어(before|after)> [화면 ...]
//   예: node scripts/serve.mjs dist-e2e 4581 & node scripts/shots-facility.mjs http://localhost:4581/invasion-response/ docs/worklogs/img/2026-12-23-facility-screens before
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4581/invasion-response/';
const dir = process.argv[3] ?? 'shots';
const prefix = process.argv[4] ?? 'shot';
const TABS = process.argv.length > 5 ? process.argv.slice(5) : ['engineering', 'lab', 'training', 'barracks'];
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
let failed = 0;

/** 지금 탭의 배치 문제를 모은다 */
const audit = () => {
  // 닫은 기지 화면도 DOM 에 숨어 남으므로 보이는 화면만 잰다
  const main = document.querySelector('.base-screen:not(.hidden) .base-main');
  if (!main || main.clientHeight === 0) return null;
  const seen = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const box = main.getBoundingClientRect();
  const wide = [...main.querySelectorAll('*')].filter((n) => seen(n) && n.getBoundingClientRect().right > box.right + 1).map((n) => n.className || n.tagName);
  const buttons = [...main.querySelectorAll('button')].filter(seen);
  const overlaps = [];
  for (let i = 0; i < buttons.length; i++)
    for (let j = i + 1; j < buttons.length; j++) {
      if (buttons[i].contains(buttons[j]) || buttons[j].contains(buttons[i])) continue;
      const a = buttons[i].getBoundingClientRect();
      const b = buttons[j].getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${buttons[i].textContent}×${buttons[j].textContent}`);
    }
  // 글자가 들어 있는 요소만: 14px 미만 (머리표·표식 12px 은 따로 센다)
  let small = 0;
  let tiny = 0;
  for (const n of main.querySelectorAll('*')) {
    if (!seen(n) || ![...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
    const f = parseFloat(getComputedStyle(n).fontSize);
    if (f < 12) tiny++;
    else if (f < 14) small++;
  }
  return { scrollX: main.scrollWidth - main.clientWidth, wide: [...new Set(wide)].slice(0, 5), overlaps: overlaps.slice(0, 5), small, tiny, pages: +(main.scrollHeight / main.clientHeight).toFixed(2) };
};

for (const [w, h] of [
  [1366, 768],
  [1920, 1080],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => document.fonts.ready);
  for (const source of ['mock', 'camp']) {
    await page.evaluate((s) => (s === 'mock' ? window.__sl.baseMock() : window.__sl.baseCampaign()), source);
    await page.waitForSelector('.base-screen:not(.hidden)');
    const snap = async (name) => {
      await page.waitForTimeout(200);
      // 품목 그림은 프레임마다 조금씩 구워진다 (art/artView.ts)
      await page.waitForFunction(() => [...document.querySelectorAll('.base-screen:not(.hidden) .art-pic')].every((c) => c.getClientRects().length === 0 || c.dataset.ready === '1'), null, { timeout: 15000 });
      await page.screenshot({ path: `${dir}/${prefix}-${name}-${source}-${w}.png` });
      const a = await page.evaluate(audit);
      if (!a) {
        failed++;
        console.log(`FAIL  ${name} ${source} ${w}  화면을 잴 수 없다`);
        return;
      }
      const bad = a.scrollX > 0 || a.wide.length > 0 || a.overlaps.length > 0;
      if (bad) failed++;
      console.log(`${bad ? 'FAIL' : 'PASS'}  ${name} ${source} ${w}  화면 ${a.pages}장 길이 · 14px 미만 ${a.small} · 12px 미만 ${a.tiny}${bad ? `  가로 ${a.scrollX} 넘침 ${a.wide.join(',')} 겹침 ${a.overlaps.join(' / ')}` : ''}`);
    };
    for (const tab of TABS) {
      await page.click(`.base-screen:not(.hidden) .nav-item[data-tab="${tab}"]`);
      await snap(tab);
      // 정비소의 다른 작업대 (분리 전 화면에는 없다)
      if (tab !== 'engineering') continue;
      for (const sub of ['foundry', 'supply']) {
        const t = page.locator(`.base-screen:not(.hidden) .eng-tab[data-eng="${sub}"]`);
        if ((await t.count()) === 0) continue;
        await t.click();
        await snap(`${tab}-${sub}`);
      }
    }
    await page.evaluate((s) => (s === 'mock' ? window.__slBase.close() : window.__slCamp.close()), source);
  }
  await page.close();
}
for (const e of errors) console.log(`오류  ${e}`);
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
