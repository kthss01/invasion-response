// 구조 작전 흐름 E2E (결정 50): 새 캠페인 → 구조 요청 카드 → 출격 준비 → 생존자 3명을 꺼내 일부만 태우고 떠나기
// → 귀환 결과 → 영입·귀향 선택 → 저장하고 다시 열기 → 병영에서 이어서 고르기. 1366×768·1920×1080 스크린샷을 남긴다.
// 사용법: node scripts/e2e-rescue.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { clearCards, pinCampaignSeed, scanUntilCard, startNewCampaign } from './lib/campaign.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
const seed = Number(process.env.SL_SEED ?? 20261223);
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
async function shots(name) {
  if (!shotDir) return;
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${shotDir}/rescue-${name}-${w}.png` });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}
const waitMode = (mode) => page.waitForFunction((m) => window.__sl.app.mode === m, mode, { timeout: 15000 });
const camp = () =>
  page.evaluate(() => {
    const c = window.__sl.app.flow.campaign;
    return {
      roster: c.roster.map((s) => s.id),
      candidates: c.rescue.candidates.map((x) => ({ id: x.id, willing: x.willing })),
      enlisted: c.rescue.enlisted,
      returned: c.rescue.returned,
      sample: c.materials.sample,
      active: !!c.activeMission,
      saveError: window.__sl.app.flow.saveError,
    };
  });
/** 창이 화면 안에 들어오고 가로로 넘치지 않는가 */
const fits = (sel) =>
  page.evaluate((q) => {
    const r = document.querySelector(q)?.getBoundingClientRect();
    return !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth + 1;
  }, sel);

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());
await pinCampaignSeed(page, seed);
await startNewCampaign(page);

// ---------- 병영: 모집 버튼 없음, 안내만 ----------
await page.keyboard.press('3');
check('병영에 모집 버튼이 없고 구조 안내가 있다', (await page.locator('.base-screen button.recruit').count()) === 0 && /구조 작전에서 구한 사람/.test(await page.locator('.barracks-recruit-hint').textContent()));

// ---------- 구조 요청 카드 → 출격 준비 ----------
await page.keyboard.press('Escape');
await waitMode('command');
const card = await scanUntilCard(page, /^구조 요청/, 30);
check('구조 요청 카드가 뜬다', card.found, `${card.day}일, 카드 ${card.seen.join(' / ')}`);
await shots('1-card');
await page.locator('.command-screen .event-card .ev-opt').first().click();
await waitMode('base');
// 카드는 작전 목록으로 간다. 목록에서 구조 요청을 골라 출격 준비로
await page.locator('.mission-card', { hasText: '구조 요청' }).click();
await page.locator('.ops .buttons button.primary').click();
const mission = await page.evaluate(() => {
  const f = window.__sl.app.flow;
  const m = f.campaign.missions.find((x) => x.origin === 'rescue');
  return { id: m?.id, picked: f.base.uiState?.missionId };
});
check('카드 → 작전 목록 → 출격 준비 (구조 요청 선택됨)', !!mission.id && mission.id === mission.picked, JSON.stringify(mission));
await shots('2-launch');
await page.locator('.launch-go').click();
await waitMode('run');

// ---------- 전장: 3명만 꺼내고 떠난다 ----------
/** n 명째 생존자를 꺼낸다 (실제 시뮬레이션으로 곁에 머문다) */
const freeOne = () =>
  page.evaluate(() => {
    const sl = window.__sl;
    const o = sl.app.state.objective;
    for (const c of o.civilians) c.hp = c.maxHp = 1e9;
    const c = o.civilians.find((x) => x.state === 'waiting');
    for (let i = 0; i < 100 && c.state === 'waiting'; i++) {
      sl.tank();
      sl.moveSquad(c.x, c.y);
      sl.fastForwardAuto(0.1);
    }
    return { state: c.state, following: o.following };
  });
await page.evaluate(() => {
  const o = window.__sl.app.state.objective;
  window.__sl.tank();
  window.__sl.moveSquad(o.civilians[0].x - 60, o.civilians[0].y);
  window.__sl.fastForwardAuto(1.5);
});
await shots('3-freeing');
for (let i = 0; i < 3; i++) await freeOne();
const before = await page.evaluate(() => ({ following: window.__sl.app.state.objective.following, ship: window.__sl.app.state.dropship !== null }));
check('세 명이 따라오고 수송기는 아직 오지 않는다', before.following === 3 && !before.ship, JSON.stringify(before));
await shots('4-following');
await page.evaluate(() => window.__sl.abort()); // 일부만 태우고 떠나기 (X 와 같은 명령)
await page.waitForFunction(() => window.__sl.app.state?.dropship != null, null, { timeout: 15000 });
await page.evaluate(() => {
  window.__sl.tank();
  window.__sl.toExtraction(false);
});
await page.waitForFunction(() => window.__sl.app.state?.dropship?.phase === 'landed', null, { timeout: 15000 });
await shots('5-boarding');
await page.evaluate(() => window.__sl.app.mode === 'run' && window.__sl.fastForwardAuto(30));
await waitMode('debrief');
let c = await camp();
check('귀환 결과: 작전 성공, 태운 3명이 후보로', /작전 성공/.test(await page.locator('body').textContent()) && c.candidates.length === 3 && !c.active, JSON.stringify(c.candidates));
check('귀환 결과에 구조 3 / 4명', /구조\s*3 \/ 4명/.test(await page.locator('body').textContent()));
await shots('6-debrief');

// ---------- 선택 ----------
await page.getByRole('button', { name: /본부로 복귀/ }).click();
await waitMode('base');
await page.waitForSelector('.rescue-overlay:not(.hidden) .rescue-card');
check('본부로 돌아오면 선택 창이 열리고 후보 3명', (await page.locator('.rescue-card').count()) === 3);
check('선택 창이 화면 안에 들어온다', await fits('.rescue-window'));
await shots('7-choice');
const unwilling = c.candidates.find((x) => !x.willing);
if (unwilling) check('입대를 원하지 않으면 영입할 수 없다', await page.locator(`[data-candidate="${unwilling.id}"] .rescue-enlist`).isDisabled());
const willing = c.candidates.find((x) => x.willing);
const roster0 = c.roster.length;
await page.locator(`[data-candidate="${willing.id}"] .rescue-enlist`).click();
c = await camp();
check('영입 → 명단 +1, 후보 2명, 저장됨', c.roster.length === roster0 + 1 && c.roster.includes(willing.id) && c.candidates.length === 2 && c.enlisted === 1 && c.saveError === null);
await shots('8-enlisted');
await page.keyboard.press('Escape');
check('Esc 는 선택 창만 닫는다', !(await page.locator('.rescue-overlay:not(.hidden)').count()) && (await page.locator('.base-head h2', { hasText: '병영' }).isVisible()));
check('영입한 대원이 병영 명단에 있다', (await page.locator(`.soldier-row[data-soldier="${willing.id}"]`).count()) === 1);
check('병영에 남은 후보 2명', /\(2\)/.test(await page.locator('.open-rescue').textContent()));
await shots('9-barracks');

// ---------- 병영에서 나오면 지구본, 남은 후보는 본부 칸의 할 일로 (결정 93) ----------
await page.keyboard.press('Escape');
await waitMode('command');
await clearCards(page);
check('병영에서 Esc → 지구본, 구조한 사람이 할 일에 남아 있다', /구조한 사람 2명/.test(await page.locator('[data-hq="rescue"]').innerText()));
await page.locator('[data-hq="rescue"]').click();
await waitMode('base');
check('할 일을 누르면 병영으로', await page.locator('.base-head h2', { hasText: '병영' }).isVisible());

// ---------- 고르기 전에 닫고 다시 열기 ----------
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.getByRole('button', { name: /이어하기/ }).click();
await waitMode('command');
await clearCards(page);
c = await camp();
check('다시 열어도 후보 2명이 남아 있다', c.candidates.length === 2 && c.enlisted === 1);
await page.keyboard.press('3');
await page.locator('.open-rescue').click();
const home = c.candidates[0];
await page.locator(`[data-candidate="${home.id}"] .rescue-return`).click();
check('귀향은 한 번 더 확인한다', (await camp()).candidates.length === 2 && (await page.locator('.rescue-return-confirm').count()) === 1);
await shots('10-return');
await page.locator('.rescue-return-confirm').click();
const after = await camp();
check('귀향 → 후보 1명, 명단 그대로', after.candidates.length === 1 && after.returned === 1 && after.roster.length === c.roster.length, await page.locator('.rescue-last').textContent());

check('콘솔 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '구조 작전 E2E 통과' : `실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
