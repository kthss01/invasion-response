// 기갑병 E2E (강화 병사 09 4절): 병영에서 개조(잃는 것, 두 번 확인) → 저장·새로고침 → 정비소에서 슈트와 기관포 → 출격,
// 테스트 모드의 "기갑병 시험" 카드와 대원 칸의 기갑병 줄도 확인한다.
// 사용법: node scripts/e2e-mech.mjs <E2E 빌드 URL> [스크린샷 폴더]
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/mech-${n}.png` });
const camp = (fn, arg) => page.evaluate(([src, a]) => new Function('c', 'a', `return (${src})(c, a)`)(window.__sl.app.flow.campaign, a), [fn.toString(), arg]);

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await pinCampaignSeed(page, 20261224);
await startNewCampaign(page);

// ---------- 병영: 개조 ----------
const [id, rookie] = await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  const c = fl.campaign;
  const [a, b] = c.roster;
  Object.assign(a, { classId: 'heavy', rank: 2, xp: 200, abilities: ['heavy_rocket_launcher'] });
  a.loadout = { weaponTier: 'conventional', gun: 'hmg', fireMode: 'auto', armor: 'armor_basic', items: ['grenade'] };
  c.research.done.push('analysis:gel', 'analysis:mech-frame', 'armor:alloy', 'tier:laser');
  Object.assign(c.materials, { sample: 500, alloy: 300, core: 10 });
  c.stores.gel = 100;
  fl.toBase('barracks');
  return [a.id, b.id];
});
await page.locator(`.soldier-row[data-soldier="${id}"]`).click();
// 개조 칸은 병영의 강화 창(R) 기갑 탭에 있다
const openMech = async () => {
  await page.keyboard.press('r');
  await page.locator('[data-entab="mech"]').click();
};
await openMech();
const panel = page.locator(`.enhance-window [data-mech-panel="${id}"]`);
check('기갑 연구실이 없으면 까닭을 보이고 막는다', (await panel.locator('.mech-block').textContent()) === '기갑 연구실을 먼저 짓는다' && (await panel.locator('.mech-convert').isDisabled()));
// 기갑 연구실을 놓는다 (건설 자체는 basebuild 검사가 본다)
await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  const cell = fl.campaign.base.cells.find((x) => x.floor === 2 && x.col === 4 && !x.facility);
  Object.assign(cell, { excavated: true, facility: 'mech-lab' });
  fl.toBase('barracks');
});
await page.locator(`.soldier-row[data-soldier="${id}"]`).click();
await openMech();
const losses = await panel.locator('.mech-losses li').allTextContents();
check('잃는 것: 병과 능력과 장비를 이름으로 보인다', losses.length === 2 && losses[0].includes('로켓'), losses.join(' / '));
await panel.locator('[data-mech-pick="mech_charge_punch"]').click();
await panel.locator('.mech-convert').click();
check('첫 확인만으로는 시작하지 않는다', (await camp((c, a) => c.roster.find((s) => s.id === a).status, id)) === 'ready' && (await panel.locator('.mech-confirm-1').isVisible()));
await panel.scrollIntoViewIfNeeded();
await shot('confirm');
await panel.locator('.mech-confirm-1').click();
await panel.locator('.mech-confirm-2').click();
const after = await camp((c, a) => ({ s: c.roster.find((x) => x.id === a).status, gel: c.stores.gel, grenade: c.inventory.grenade ?? 0 }), id);
check('두 번 확인하면 개조가 시작되고 공생 겔을 낸다', after.s === 'enhancing' && after.gel === 75, JSON.stringify(after));
check('개조 중에는 남은 날과 취소를 보인다', (await panel.textContent()).includes('3일 남음') && (await panel.locator('.mech-cancel').isVisible()));
await page.keyboard.press('Escape');
check('명단에 남은 날', (await page.locator(`.soldier-row[data-soldier="${id}"]`).textContent()).includes('강화 중 · 3일'));
await page.locator(`.soldier-row[data-soldier="${rookie}"]`).click();
await openMech();
check('신병에게는 개조 칸이 없다', (await page.locator('.mech-panel').count()) === 0);
await page.keyboard.press('Escape');

// ---------- 저장하고 다시 열기, 정비소 ----------
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.locator('[data-menu="continue"]').click();
await page.waitForFunction(() => window.__sl.app.flow?.campaign);
check('새로고침해도 개조 작업이 남는다', (await camp((c, a) => c.enhanceJobs.find((j) => j.soldierId === a)?.mech?.pick, id)) === 'mech_charge_punch');
await page.evaluate((a) => {
  // 사흘이 지난 상태로 둔다 (하루 진행 규칙은 tests/meta-mech.test.ts 가 본다)
  const fl = window.__sl.app.flow;
  const c = fl.campaign;
  c.enhanceJobs = [];
  Object.assign(c.roster.find((s) => s.id === a), { status: 'ready', enhance: { mech: { suit: 1, picks: ['mech_charge_punch'], weaponTier: 'conventional' } } });
  fl.toBase('barracks');
}, id);
await page.locator(`.soldier-row[data-soldier="${id}"]`).click();
check('병영: 기갑병으로 보이고 병과 장비 버튼이 없다', (await page.locator('.detail-title').textContent()).includes('기갑병') && (await page.locator('.open-loadout').count()) === 0);
await shot('barracks');
await page.locator('.mech-to-bench').click();
const unit = page.locator(`[data-mech-unit="${id}"]`);
await unit.locator('[data-mech-pick="mech_grenade"]').click();
await unit.locator('.mech-build').click();
await unit.locator('.mech-cannon').click();
const rec = await camp((c, a) => c.roster.find((s) => s.id === a).enhance.mech, id);
check('정비소: 2단계 슈트(유탄)와 레이저 기관포', JSON.stringify(rec) === JSON.stringify({ suit: 2, picks: ['mech_charge_punch', 'mech_grenade'], weaponTier: 'laser' }), JSON.stringify(rec));
check('정비소: 다음 슈트는 필요한 연구를 알려 준다', (await unit.locator('.mech-block').first().textContent()).startsWith('연구 필요:'));
await shot('bench');

// ---------- 출격 ----------
await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  fl.toBase('launch');
});
await page.evaluate(() => {
  const b = window.__sl.app.flow.base;
  const m = window.__sl.app.flow.campaign.missions[0];
  b.callbacks().onPrepareMission(m.id);
});
await page.locator('.launch-go').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run' || window.__sl.app.state?.squad?.some((s) => s.mech), null, { timeout: 20000 });
await page.waitForFunction(() => (window.__sl.app.state?.time ?? 0) > 3, null, { timeout: 30000 });
const run = await page.evaluate(() => window.__sl.app.state.squad.filter((s) => s.mech).map((s) => ({ suit: s.mech.suit, gun: s.gun, tier: s.tier, r: s.radius })));
check('작전: 2단계 슈트와 레이저 기관포로 나간다', JSON.stringify(run) === JSON.stringify([{ suit: 2, gun: 'rotaryCannon', tier: 'laser', r: 19 }]), JSON.stringify(run));
await shot('mission');

// ---------- 테스트 모드 ----------
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.locator('[data-menu="sandbox"]').click();
await page.locator('.sbx-card', { hasText: '기갑병 시험' }).click();
await shot('sandbox-card');
await page.locator('[data-action="head-start"]').click();
await page.waitForFunction(() => window.__sl.app.state?.squad?.some((s) => s.mech), null, { timeout: 20000 });
await page.waitForFunction(() => {
  const w = window;
  w.__mechUsed ??= new Set();
  for (const a of w.__sl.app.state.squad[0].abilityStates) if (a.cooldownLeft > 0) w.__mechUsed.add(a.id);
  return w.__mechUsed.size >= 2;
}, null, { timeout: 40000 });
check('테스트 모드 카드: 3단계 기갑병이 능력을 저절로 쓴다', (await page.evaluate(() => window.__sl.app.state.squad[0].mech.suit)) === 3, JSON.stringify(await page.evaluate(() => [...window.__mechUsed])));
check('분대 표시줄에 기갑병', (await page.locator('.squad-bar').textContent()).includes('기갑'));
await shot('sandbox-run');

check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
