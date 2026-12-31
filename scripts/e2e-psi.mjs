// 감응 시험 화면 E2E (강화 병사 09 6절): 병영 → 강화 창의 감응 탭 → 여러 명 시험 → 단계 상승 대원의 능력 고르기 → 저장·새로고침.
// 사용법: node scripts/e2e-psi.mjs <E2E 빌드 URL> [스크린샷 폴더]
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/psi-${n}.png` });
const win = '.enhance-overlay:not(.hidden) .enhance-window';
const campaign = (f, arg) => page.evaluate(`(${f})(window.__sl.app.flow.campaign, ${JSON.stringify(arg ?? null)})`);
const fits = () =>
  page.evaluate((sel) => {
    const w = document.querySelector(sel);
    const r = w.getBoundingClientRect();
    return { ok: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && w.scrollWidth <= w.clientWidth + 1, box: [r.top, r.bottom, r.left, r.right].map(Math.round) };
  }, win);
const boot = async () => {
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
};
const barracks = () => page.evaluate(() => window.__sl.app.flow.toBase('barracks'));

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await boot();
await page.evaluate(() => localStorage.clear());
await pinCampaignSeed(page, 20261224);
await startNewCampaign(page);

// ---------- 시험실이 없을 때 ----------
await campaign((c) => void c.research.done.push('analysis:psi'));
await barracks();
const ids = await campaign((c) => c.roster.map((s) => s.id));
await page.locator(`.soldier-row[data-soldier="${ids[0]}"]`).click();
await page.keyboard.press('r');
check('시험실이 없으면 할 일을 알려 준다', (await page.locator(`${win} .psi-lab`).textContent()).includes('감응 시험실이 없다') && (await page.locator(`${win} .psi-start`).count()) === 0);
await page.keyboard.press('Escape');

// ---------- 시험 ----------
await campaign((c) => void Object.assign(c.base.cells.find((x) => !x.facility && x.col !== 3), { excavated: true, facility: 'psi-lab' }));
await barracks();
await page.locator(`.soldier-row[data-soldier="${ids[0]}"]`).click();
await page.locator('.open-enhance').click();
const card = (id) => page.locator(`${win} .psi-card.test[data-soldier="${id}"]`);
check('보고 있던 대원이 미리 골라져 있다', (await card(ids[0]).getAttribute('aria-pressed')) === 'true');
check('시험 전에 확률을 보여 준다', /^\d+%$/.test(await card(ids[0]).locator('.psi-chance').textContent()), await card(ids[0]).locator('.psi-chance').textContent());
await card(ids[1]).click();
check('두 명 고름: 버튼에 인원과 날짜', /2명 · 4일/.test(await page.locator(`${win} .psi-start`).textContent()), await page.locator(`${win} .psi-start`).textContent());
await page.waitForTimeout(600);
const f = await fits();
check('1366×768: 창이 화면 안', f.ok, JSON.stringify(f));
await shot('test');
await page.locator(`${win} .psi-start`).click();
check('시작: 두 대원이 강화 작업 중', (await campaign((c) => c.enhanceJobs.filter((j) => j.kind === 'psi').length)) === 2 && (await page.locator(`${win} .psi-card.running`).count()) === 2);
await shot('running');
await page.keyboard.press('Escape');

// ---------- 능력 고르기 ----------
await campaign((c, id) => void (c.roster.find((s) => s.id === id).enhance = { psi: { gifted: true, tests: 1, level: 2, xp: 50, picks: [] } }), ids[2]);
await barracks();
await page.locator(`[data-pending-psi="${ids[2]}"]`).click();
check('대기 띠 → 감응 탭의 2택', (await page.locator(`${win} .psi-choice [data-psi]`).count()) === 2);
await shot('choice');
check('고르기 전에는 확정 단추가 막혀 있다', await page.locator(`${win} .psi-confirm`).isDisabled());
await page.locator(`${win} [data-psi="psi_dread"]`).click();
check('카드를 눌러도 바로 정해지지 않는다 (확인 단계)', (await campaign((c, id) => c.roster.find((s) => s.id === id).enhance.psi.picks.length, ids[2])) === 0 && (await page.locator(`${win} [data-psi="psi_dread"]`).getAttribute('aria-pressed')) === 'true');
await shot('choice-confirm');
await page.locator(`${win} .psi-confirm`).click();
check('고른 능력이 남고 선택 칸이 사라진다', (await campaign((c, id) => c.roster.find((s) => s.id === id).enhance.psi.picks.join(), ids[2])) === 'psi_dread' && (await page.locator(`${win} .psi-choice`).count()) === 0);
await page.setViewportSize({ width: 1024, height: 768 });
check('1024×768: 가로로 넘치지 않음', (await fits()).ok);
await shot('small');
await page.reload({ waitUntil: 'load' });
await boot();
const saved = await page.evaluate(() => Object.keys(localStorage).some((k) => (localStorage.getItem(k) ?? '').includes('psi_dread')));
check('새로고침 뒤 저장에 고른 능력이 남아 있다', saved);

check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
