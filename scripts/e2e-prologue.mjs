// 프롤로그 E2E (결정 69): 새 캠페인에서 한 번 나오는지, 끝까지 넘기기, 건너뛰기(버튼·Esc 길게), 타이틀 다시 보기,
// 이어하기에서는 나오지 않는지, 움직임 줄이기, 두 해상도의 배치를 확인한다. 약 30초.
// 사용법: node scripts/e2e-prologue.mjs <E2E 빌드 URL>
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4642/invasion-response/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => (m.type() === 'error' || m.text().includes('[prologue]')) && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const mode = (m) => page.waitForFunction((want) => window.__sl.app.mode === want, m);
const scene = () => page.locator('.prologue-screen').getAttribute('data-scene');
const isHidden = () => page.evaluate(() => document.querySelector('.prologue-screen')?.classList.contains('hidden') ?? true);
const day = () => page.evaluate(() => JSON.parse(localStorage.getItem('survivors-lab:save:campaign') ?? 'null') !== null);
async function open() {
  await page.goto(`${url}?campaign&prologue`, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
}
async function newCampaign() {
  await page.locator('.title-screen [data-menu="new"]').click();
  await page.locator('.setup-start').click();
  await mode('prologue');
}

// ---------- 1. 첫 화면은 프롤로그를 기다리지 않는다 ----------
const early = [];
page.on('request', (r) => /assets\/prologue/i.test(r.url()) && early.push(r.url()));
await open();
await page.evaluate(() => localStorage.clear());
check('첫 화면에서 프롤로그 파일을 받지 않는다', early.length === 0, early.join(', '));

// ---------- 2. 새 캠페인 → 처음부터 끝까지 (키·클릭·버튼) ----------
await newCampaign();
check('프롤로그 파일은 처음 볼 때 받는다', early.length > 0);
check('시작 설정 뒤에 프롤로그가 나오고 캠페인은 이미 저장됐다', (await scene()) === 'signal' && (await day()));
check('첫 장: 글과 그림 설명이 있다', (await page.locator('.pro-text p').count()) >= 1 && ((await page.locator('.pro-view').getAttribute('aria-label')) ?? '').length > 5);
const painted = () =>
  page.evaluate(() => {
    const c = document.querySelector('.pro-view');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 997) colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return colors.size;
  });
const seen = [];
const poor = [];
const steps = [() => page.keyboard.press('Enter'), () => page.keyboard.press('Space'), () => page.locator('.pro-stage').click(), () => page.locator('.pro-next').click(), () => page.keyboard.press('ArrowRight')];
const total = await page.locator('.pro-pips i').count();
for (let i = 0; i < total; i++) {
  seen.push(await scene());
  if ((await painted()) < 12) poor.push(seen.at(-1));
  if (i < total - 1) {
    await steps[i % steps.length]();
    await page.waitForFunction((k) => window.__sl.app.flow.prologue.sceneIndex === k, i + 1, { timeout: 5000 });
  }
}
check('키·클릭·버튼 모두 정확히 한 장씩 넘어간다', new Set(seen).size === total && total >= 4 && total <= 6, seen.join(' → '));
check('모든 장면에 그림이 그려졌다', poor.length === 0, poor.join(', '));
await page.keyboard.press('ArrowLeft');
check('← 로 앞 장을 다시 본다', (await scene()) === seen.at(-2));
await page.keyboard.press('Enter');
check('마지막 장 버튼은 본부로', ((await page.locator('.pro-next').textContent()) ?? '').includes('본부로'));
await page.keyboard.press('Enter');
await mode('command');
check('끝까지 보면 지구본으로 간다', (await isHidden()) && (await page.locator('.command-screen:not(.hidden)').count()) === 1);

// ---------- 3. 이어하기에서는 나오지 않는다 ----------
await open();
await page.locator('.title-screen [data-menu="continue"]').click();
await mode('command');
check('이어하기는 프롤로그 없이 지구본으로', await isHidden());

// ---------- 4. 건너뛰기 ----------
await open();
await newCampaign();
await page.keyboard.press('Escape');
await page.waitForTimeout(800);
check('Esc 를 짧게 누르면 넘어가지 않는다', (await page.evaluate(() => window.__sl.app.mode)) === 'prologue' && (await scene()) === 'signal');
await page.keyboard.down('Escape');
await mode('command');
await page.keyboard.up('Escape');
check('Esc 를 길게 누르면 전체를 건너뛰고 지구본으로', await isHidden());

// ---------- 5. 타이틀에서 다시 보기 ----------
await open();
const before = await page.evaluate(() => localStorage.getItem('survivors-lab:save:campaign'));
await page.locator('.title-screen [data-menu="prologue"]').click();
await mode('prologue');
await page.locator('.pro-skip').click();
await mode('title');
check('다시 보기 → 건너뛰기 버튼 → 타이틀, 저장은 그대로', (await isHidden()) && before === (await page.evaluate(() => localStorage.getItem('survivors-lab:save:campaign'))));

// ---------- 6. 움직임 줄이기 + 배치 ----------
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.evaluate(() => localStorage.removeItem('sl-visual'));
await open();
await page.locator('.title-screen [data-menu="prologue"]').click();
await mode('prologue');
const frame = () => page.evaluate(() => document.querySelector('.pro-view').toDataURL().length + document.querySelector('.pro-view').style.transform);
const still = [await frame()];
await page.waitForTimeout(900);
still.push(await frame());
check('움직임 줄이기: 그림과 글이 멈춰 있다', still[0] === still[1] && (await page.evaluate(() => document.querySelector('.prologue-screen').getAnimations({ subtree: true }).length)) === 0);
for (const [w, h] of [[1366, 768], [1920, 1080], [1024, 768]]) {
  await page.setViewportSize({ width: w, height: h });
  const bad = [];
  for (let i = 0; i < total; i++) {
    await page.evaluate((k) => window.__sl.app.flow.prologue.go(k), i);
    const r = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const [stage, text, bar, next] = ['.pro-stage', '.pro-text', '.pro-bar', '.pro-next'].map(box);
      const lines = [...document.querySelectorAll('.pro-text p')].map((p) => p.getBoundingClientRect());
      return {
        fits: bar.bottom <= innerHeight && next.right <= innerWidth && stage.left >= 0,
        clear: lines[0].top >= stage.bottom - 1 && lines.at(-1).bottom <= bar.top + 1 && text.width <= innerWidth,
        size: parseFloat(getComputedStyle(document.querySelector('.pro-text p')).fontSize),
      };
    });
    if (!r.fits || !r.clear || r.size < 16) bad.push(`${i + 1}장 ${JSON.stringify(r)}`);
  }
  check(`${w}×${h}: 글이 그림·버튼과 겹치지 않고 화면 안에 있다`, bad.length === 0, bad.join(' / '));
}
check('오류 없음', errors.length === 0, errors.join(' | '));
// 컴퓨터가 바쁘면 닫기가 1분 넘게 걸리기도 한다. 5초만 기다리고, 남은 브라우저는 종료할 때 playwright 가 정리한다
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(failed ? 1 : 0);
