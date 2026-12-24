// 대원 강화 창 E2E (강화 병사 09): 병영 → 강화 창 → 부위 고르기 → 시술 → 취소·완료 → 저장·새로고침, 그리고 테스트 모드의 유전자 카드까지 본다.
// 사용법: node scripts/e2e-enhance.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { pinCampaignSeed, startNewCampaign } from './lib/campaign.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/enhance-${n}.png` });
const win = '.enhance-overlay:not(.hidden) .enhance-window';
const card = (id) => `${win} .en-card[data-gene="${id}"]`;
const soldier = (id) => page.evaluate((i) => structuredClone(window.__sl.app.flow.campaign.roster.find((s) => s.id === i)), id);
const gel = () => page.evaluate(() => window.__sl.app.flow.campaign.stores.gel ?? 0);
const fits = () =>
  page.evaluate((sel) => {
    const w = document.querySelector(sel);
    const r = w.getBoundingClientRect();
    return { ok: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && w.scrollHeight <= w.clientHeight + 1 && w.scrollWidth <= w.clientWidth + 1, box: [r.top, r.bottom, r.left, r.right].map(Math.round) };
  }, win);
const boot = async () => {
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
};

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await boot();
await page.evaluate(() => localStorage.clear());
await pinCampaignSeed(page, 20261224);
await startNewCampaign(page);

// ---------- 강화를 모를 때 ----------
await page.evaluate(() => window.__sl.app.flow.toBase('barracks'));
check('겔을 얻기 전: 강화 버튼이 없다', (await page.locator('.open-enhance').count()) === 0);

// ---------- 겔은 있지만 연구실이 없을 때 ----------
const id = await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  const c = fl.campaign;
  c.stores.gel = 40;
  c.materials.sample = 200;
  c.research.done.push('autopsy:linker', 'autopsy:brute', 'autopsy:runner');
  fl.toBase('barracks');
  return c.roster[0].id;
});
await page.locator(`.soldier-row[data-soldier="${id}"]`).click();
await page.keyboard.press('r');
check('R → 강화 창', await page.locator(win).isVisible());
check('연구실이 없으면 할 일을 알려 준다', (await page.locator(`${win} .en-steps li`).count()) === 3 && (await page.locator(`${win} .en-pick`).count()) === 0);
let f = await fits();
check('1366×768: 창이 화면 안 (안내 있음)', f.ok, JSON.stringify(f));
await shot('no-lab');
await page.keyboard.press('Escape');

// ---------- 연구실이 있을 때 ----------
await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  const c = fl.campaign;
  // 규칙(전력·연결)은 단위 테스트가 본다. 여기서는 빈칸 하나를 완공된 유전자 연구실로 바꾼다
  const cell = c.base.cells.find((x) => !x.facility && x.col !== 3);
  Object.assign(cell, { excavated: true, facility: 'gene-lab' });
  fl.toBase('barracks');
});
await page.locator(`.soldier-row[data-soldier="${id}"]`).click();
await page.locator('.open-enhance').click();
const hasLab = (await page.locator(`${win} .en-steps`).count()) === 0;
check('연구실이 있으면 안내가 사라진다', hasLab);
await page.waitForTimeout(600); // 그림은 프레임마다 조금씩 굽는다
f = await fits();
check('1366×768: 창이 화면 안', f.ok, JSON.stringify(f));
check('부위 다섯, 카드 둘', (await page.locator(`${win} .en-slot`).count()) === 5 && (await page.locator(`${win} .en-card`).count()) === 2);
check('카드에 전후 비교', /→/.test(await page.locator(`${card('mind_wall')} .en-changes`).textContent()), await page.locator(`${card('mind_wall')} .en-changes`).textContent());
check('잠긴 카드: 먼저 할 연구', (await page.locator(`${card('mind_recoil')} .en-reason`).textContent()).includes('먼저 할 연구'));
await shot('brain');
await page.keyboard.press('3');
check('숫자 키 3 → 심장', (await page.locator(card('second_heart')).count()) === 1);
await shot('heart');

// 시작 확인 → 취소 → 다시 시작
await page.locator(`${card('second_heart')} .en-pick`).click();
await page.keyboard.press('Escape');
check('확인 중 Esc → 확인만 물린다', (await page.locator(win).isVisible()) && (await page.locator(`${win} .en-start`).count()) === 0 && (await gel()) === 40);
await page.locator(`${card('second_heart')} .en-pick`).click();
await shot('confirm');
await page.keyboard.press('Enter');
check('시작: 겔 20을 쓰고 대원이 강화 중', (await gel()) === 20 && (await soldier(id)).status === 'enhancing');
check('남은 날 표시', (await page.locator(`${win} .en-job`).textContent()).includes('4일 남음'), await page.locator(`${win} .en-job`).textContent());
check('초점이 창 안에 있다', await page.evaluate((sel) => document.querySelector(sel).contains(document.activeElement), win));
await shot('working');
await page.locator(`${win} .en-cancel`).click();
await page.locator(`${win} .en-cancel-yes`).click();
check('취소: 절반을 돌려받고 복귀', (await gel()) === 30 && (await soldier(id)).status === 'ready');

// 다시 시술 → 저장·새로고침 뒤에도 남는다 → 완료
await page.locator(`${card('second_heart')} .en-pick`).click();
await page.locator(`${card('second_heart')} .en-start`).click();
await page.setViewportSize({ width: 1024, height: 768 });
const small = await page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1; }, win);
check('1024×768: 가로로 넘치지 않음', small);
await shot('small');
await page.setViewportSize({ width: 1366, height: 768 });
await page.keyboard.press('Escape');
check('Esc → 병영, 강화 버튼에 초점', (await page.evaluate(() => document.activeElement?.className ?? '')).includes('open-enhance'));
check('명단에 남은 날', (await page.locator(`.soldier-row[data-soldier="${id}"]`).textContent()).includes('강화 중 · 4일'));
await page.reload({ waitUntil: 'load' });
await boot();
const saved = await page.evaluate(() => {
  for (let i = 0; i < localStorage.length; i++) {
    const t = localStorage.getItem(localStorage.key(i)) ?? '';
    if (t.includes('enhanceJobs')) return t.includes('second_heart');
  }
  return false;
});
check('새로고침 뒤 저장에 시술이 남아 있다', saved);

// ---------- 테스트 모드 ----------
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await boot();
await page.locator('[data-menu="sandbox"]').click();
await page.waitForSelector('.sandbox-screen:not(.hidden)');
await page.locator('[data-scenario="gene-endure"]').first().click();
await page.waitForTimeout(400);
await shot('sandbox');
const rows = await page.locator('[data-soldier="0"] [data-augment^="gene"]').count();
check('테스트 모드: 유전자 다섯 줄', rows === 5, String(rows));

await page.locator('[data-action="scenario-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
const genes = await page.evaluate(() => window.__sl.app.state.squad.map((s) => s.genes?.ids.length ?? 0));
check('유전자 카드: 네 대원 모두 유전자 셋을 가지고 시작', genes.length === 4 && genes.every((n) => n === 3), genes.join());
await page.waitForTimeout(2500);
await shot('run');

check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
