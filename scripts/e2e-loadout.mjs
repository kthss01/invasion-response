// 대원 장비 창 E2E (결정 67): 실제 캠페인 흐름(?campaign)에서 병영 → 장비 창 → 바꾸기 → 저장·새로고침 → 출격까지 확인한다.
// 키보드 조작, 막힌 이유, 모두 벗기기, 출격 준비의 같은 창, 1366×768·1024×768 배치도 본다.
// 사용법: node scripts/e2e-loadout.mjs <E2E 빌드 URL> [스크린샷 폴더]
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/loadout-${n}.png` });
const waitMode = (mode) => page.waitForFunction((m) => window.__sl.app.mode === m, mode, { timeout: 20000 });
const soldier = (id) => page.evaluate((i) => structuredClone(window.__sl.app.flow.campaign.roster.find((s) => s.id === i)), id);
const stock = (item) => page.evaluate((i) => window.__sl.app.flow.campaign.inventory[i] ?? 0, item);
const focused = () => page.evaluate(() => ({ ...document.activeElement?.dataset }));
const win = '.loadout-overlay:not(.hidden) .loadout-window';
const opt = (key) => `${win} .lo-option[data-option="${key}"]`;
const stat = (key) => page.locator(`${win} .lo-stat[data-stat="${key}"]`).textContent();
/** 창이 화면 안에 있고 안쪽 스크롤이 없는가 */
const fits = () =>
  page.evaluate((sel) => {
    const w = document.querySelector(sel);
    const r = w.getBoundingClientRect();
    return { ok: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && w.scrollHeight <= w.clientHeight + 1 && w.scrollWidth <= w.clientWidth + 1, box: [r.top, r.bottom, w.scrollHeight, w.clientHeight].map(Math.round) };
  }, win);

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());
await page.evaluate(() => localStorage.clear());
await pinCampaignSeed(page, 20261223);
await startNewCampaign(page);

// 명단과 창고 꾸미기: 저격병·의무병·부상한 신병, 창고에 레이저 저격총·합금 장갑·조준경
const [sniper, medic, hurt] = await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  const c = fl.campaign;
  const [a, b, d] = c.roster;
  Object.assign(a, { classId: 'sniper', rank: 1, xp: 110, abilities: ['sniper_marksman'] });
  a.loadout = { weaponTier: 'conventional', gun: 'sniperRifle', armor: 'armor_basic', items: [] };
  Object.assign(b, { classId: 'support', rank: 1, xp: 110 });
  b.loadout = { weaponTier: 'conventional', gun: 'assaultRifle', armor: 'armor_basic', items: ['medkit'] };
  Object.assign(d, { status: 'wounded', woundMissions: 2 });
  d.loadout.items = []; // 새 캠페인에서 수류탄을 들고 시작하는 대원일 수 있다 (결정 94)
  c.inventory = { grenade: 2, scope: 1, armor_alloy: 1, gun_sniper_rifle_laser: 1 };
  c.research.done.push('tier:laser', 'analysis:alloy', 'armor:alloy');
  fl.toBase('barracks');
  return [a.id, b.id, d.id];
});
await page.locator(`.soldier-row[data-soldier="${sniper}"]`).click();
await shot('barracks');

// ---------- 병영 → 장비 창 (키보드 E) ----------
const btn = await page.evaluate(() => document.querySelector('.barracks .open-loadout')?.getBoundingClientRect().bottom ?? 9999);
check('병영: 고른 대원 옆에 장비 버튼 (스크롤 없이 보임)', btn < 768, String(Math.round(btn)));
await page.keyboard.press('e');
check('E → 장비 창', await page.locator(win).isVisible());
let f = await fits();
check('1366×768: 창이 화면 안, 안쪽 스크롤 없음 (총)', f.ok, JSON.stringify(f));
await shot('weapon');

// 주무기 칸: 총마다 한 묶음(그림 + 언제 좋은가 한 줄), 단계는 그 안의 단추. 가리키지 않으면 지금 총의 막대만
const guns = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .lo-gun`)].map((c) => ({ gun: c.dataset.gun, scene: c.querySelector('canvas.lo-scene')?.dataset.gunScene, good: c.querySelector('.lo-gun-good')?.textContent, tiers: c.querySelectorAll('.lo-option[data-option]').length })), win);
check('주무기: 총마다 카드 (그림·한 줄·단계 단추 3개)', guns.length === 2 && guns.every((g) => g.scene && g.good && g.tiers === 3), JSON.stringify(guns));
const bars = () => page.evaluate((sel) => [...document.querySelectorAll(`${sel} .lo-compare .lo-trait`)].map((r) => r.dataset.trait + r.querySelector('.lo-trait-delta').textContent).join(' '), win);
check('비교: 가리키지 않으면 지금 총의 막대 다섯 개만', (await bars()) === 'crowd big move range uptime' && (await page.locator(`${win} .lo-bar-mark`).count()) === 0, await bars());
await page.locator(opt('sniperRifle:conventional')).focus();
await page.keyboard.press('ArrowDown');
check('아래 방향키 → 아래 총의 같은 단계', (await focused()).option === 'dmr:conventional', JSON.stringify(await focused()));
check('비교: 다른 총에 초점 → 지금 표식과 ▲▼', /▲/.test(await bars()) && /▼/.test(await bars()) && (await page.locator(`${win} .lo-bar-mark`).count()) === 5, await bars());
check('비교: 가리킨 총의 좋을 때·아쉬울 때 두 줄', (await page.locator(`${win} .lo-when-line`).count()) === 2);
await page.keyboard.press('ArrowUp');
await page.keyboard.press('ArrowRight');
check('위·오른쪽 방향키 → 같은 총의 다음 단계', (await focused()).option === 'sniperRifle:laser', JSON.stringify(await focused()));
await page.locator(`${win} .lo-slot.on`).focus();
check('초점이 떠나면 미리 보기를 거둔다', (await page.locator(`${win} .lo-bar-mark`).count()) === 0);

// 총: 키보드로 레이저 저격총에 올리면 전후 수치와 그림이 먼저 바뀌고, Enter 로 장착
const fig0 = await page.locator(`${win} .lo-figure`).getAttribute('data-figure');
const px = () => page.evaluate((sel) => document.querySelector(`${sel} .lo-figure`).toDataURL(), win);
const px0 = await px();
await page.locator(opt('sniperRifle:laser')).focus();
check('미리 보기: 피해 전 → 후', /→.*▲/.test(await stat('damage')), await stat('damage'));
check('미리 보기: 대원 그림의 총이 바뀜', (await page.locator(`${win} .lo-figure`).getAttribute('data-figure')) !== fig0 && (await px()) !== px0);
check('미리 보기만으로는 장착되지 않는다', (await soldier(sniper)).loadout.weaponTier === 'conventional');
await shot('preview');
await page.keyboard.press('Enter');
check('Enter → 레이저 저격총 장착·창고에서 빠짐', (await soldier(sniper)).loadout.weaponTier === 'laser' && (await stock('gun_sniper_rifle_laser')) === 0);
check('바뀐 수치를 알림', (await page.locator(`${win} .lo-last`).textContent()).includes('피해'), await page.locator(`${win} .lo-last`).textContent());
check('장착 뒤 초점 유지', (await focused()).option === 'sniperRifle:laser');
// 막힌 총: 이유를 보이고 장착하지 않는다
// aria-disabled 라 Playwright 의 click 은 기다리기만 한다. 키보드로 누른다
await page.locator(opt('sniperRifle:pulse')).press('Enter');
check('막힌 총: 이유 표시', (await page.locator(`${win} .lo-last.tone-risk`).textContent()).includes('연구 필요') && (await soldier(sniper)).loadout.weaponTier === 'laser');

// 방어구: 숫자 키 2, 방향키로 이동
await page.keyboard.press('2');
check('숫자 키 2 → 방어구 칸, 장착한 것에 초점', (await focused()).option === 'armor_basic');
await page.keyboard.press('ArrowDown');
check('아래 방향키 → 아래 줄 선택지', (await focused()).option === 'armor_alloy', JSON.stringify(await focused()));
const px1 = await px();
await page.keyboard.press('Enter');
check('합금 장갑 장착·그림 바뀜', (await soldier(sniper)).loadout.armor === 'armor_alloy' && (await px()) !== px0 && px1 !== px0);
await shot('armor');

// 소형 장비: 가장 긴 목록도 스크롤 없이
await page.keyboard.press('3');
f = await fits();
check('1366×768: 창이 화면 안, 안쪽 스크롤 없음 (소형 장비)', f.ok, JSON.stringify(f));
const medkit = await page.locator(`${opt('medkit')} .lo-option-state`).textContent();
check('다른 대원이 쓰는 장비: 이름 표시', medkit === `${(await soldier(medic)).name} 사용 중`, medkit);
await page.locator(opt('scope')).click();
check('조준경 장착', (await soldier(sniper)).loadout.items.join() === 'scope' && (await stock('scope')) === 0);
await shot('item');
const drone = await page.locator(`${opt('repair_drone')} .lo-option-state`).textContent();
check('잠긴 장비: 연구 필요', drone.startsWith('연구 필요'), drone);

// 표적 (사격 방식 칸은 결정 81로 없앴다)
check('장비 창에 사격 방식 칸 없음', (await page.locator(`${win} .fire-mode`).count()) === 0);
await page.locator(`${win} .tactic-btn.target[data-target="tough"]`).click();
const tac = await soldier(sniper);
check('표적 바꾸기', !('fireMode' in tac.loadout) && tac.targetPriority === 'tough');

// 대원 바꾸기: 부상 대원도 장비는 바꿀 수 있다
await page.keyboard.press('PageDown');
await page.keyboard.press('PageDown');
check('PageDown → 다음 대원 (부상)', (await page.locator(`${win} .lo-status`).textContent()).includes('장비는 지금 바꿀 수 있다'));
await page.locator(opt('grenade')).click();
check('부상 대원 장비 교체', (await soldier(hurt)).loadout.items.join() === 'grenade');
await page.locator(`${win} .lo-unequip`).click();
check('모두 벗겨 창고로', (await soldier(hurt)).loadout.items.length === 0 && (await stock('grenade')) === 2 && (await page.locator(`${win} .lo-unequip`).isDisabled()));
check('벗긴 뒤에도 초점이 창 안에 있다', await page.evaluate((sel) => document.querySelector(sel).contains(document.activeElement), win));
await shot('wounded');
await page.setViewportSize({ width: 1024, height: 768 });
const small = await page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1; }, win);
check('1024×768: 가로로 넘치지 않음', small);
await page.setViewportSize({ width: 1366, height: 768 });
await page.keyboard.press('Escape');
check('Esc → 병영으로, 장비 버튼에 초점', !(await page.locator(win).isVisible()) && (await focused()).loadout === hurt, JSON.stringify(await focused()));

// ---------- 저장 → 새로고침 → 이어하기 ----------
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());
await page.getByRole('button', { name: /이어하기/ }).click();
await waitMode('command');
const want = { weaponTier: 'laser', gun: 'sniperRifle', armor: 'armor_alloy', items: ['scope'] };
const saved = (await soldier(sniper)).loadout;
const same = (a) => Object.keys(want).every((k) => JSON.stringify(a[k]) === JSON.stringify(want[k]));
check('새로고침·이어하기 뒤에도 장비 유지', same(saved), JSON.stringify(saved));

// ---------- 출격 준비: 같은 창, 같은 결과 → 출격 ----------
await page.keyboard.press('2');
await page.locator('.mission-card').first().click();
await page.getByRole('button', { name: '출격 준비로' }).last().click();
const slot = await page.evaluate((id) => window.__sl.app.flow.base.uiState.slots.indexOf(id), sniper);
const card = `.slot-card[data-slot="${slot}"]`;
// 출격 칸 장비는 그림 칸 (data-value = 장착 선택지 키). 기본 선택 상자는 없다
const gearOf = (sel) => page.locator(`${card} .gear-tile.equip-${sel}`).getAttribute('data-value');
check('출격 칸에 병영에서 바꾼 장비 (그림 칸)', (await gearOf('weapon')) === 'sniperRifle:laser' && (await gearOf('armor')) === 'armor_alloy' && (await gearOf('item')) === 'scope' && (await page.locator(`${card} select`).count()) === 0);
const gearPics = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .gear-tile canvas`)].length, card);
check('출격 칸 장비 그림 3장 (주무기·방어구·소형 장비)', gearPics === 3, String(gearPics));
const tall = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.slot-card')].map((c) => c.getBoundingClientRect().height)));
check('출격 칸 높이 그대로 (≤ 92px)', tall <= 92, String(Math.round(tall)));
await page.locator(`${card} .open-loadout`).click();
check('출격 준비의 장비 버튼 → 같은 창', await page.locator(win).isVisible());
await page.keyboard.press('3');
await page.locator(opt('grenade')).click();
await page.keyboard.press('Escape');
check('창에서 바꾼 장비가 출격 칸에 반영', (await gearOf('item')) === 'grenade');
// 소형 장비 그림 칸 → 그 칸이 열린 같은 창. 키보드(Enter)로 연다
await page.locator(`${card} .gear-tile.equip-item`).focus();
await page.keyboard.press('Enter');
const itemOpen = await page.evaluate(() => document.querySelector('.loadout-overlay:not(.hidden) .lo-slot.on')?.dataset.loslot);
check('소형 장비 그림 칸(Enter) → 소형 장비 칸이 열린 장비 창', itemOpen === 'item', String(itemOpen));
await page.locator(opt('scope')).click();
await page.keyboard.press('Escape');
check('창을 닫으면 출격 칸으로 초점 복귀', await page.evaluate(() => !!document.activeElement?.closest('.slot-card')));
check('조준경으로 되돌림', (await gearOf('item')) === 'scope');
await shot('launch');
await page.locator('.launch-go').click();
await waitMode('run');
const run = await page.evaluate((id) => {
  const s = window.__sl.app.state.squad.find((x) => x.id === id);
  return { loadout: s.loadout, target: s.targetPriority, tier: s.tier, gun: s.gun, cooldowns: s.itemCooldowns, maxHp: s.maxHp, cells: !!s.cells, baseCells: s.cells ? window.__sl.app.state.balance.hpCells.base : 0 };
}, sniper);
check('실제 출격에 병영 장비가 들어감 (총·단계·방어구·소형 장비·표적)', same(run.loadout) && run.tier === 'laser' && run.gun === 'sniperRifle' && run.target === 'tough', JSON.stringify(run));
// 체력 칸 규칙이 켜졌으면 합금 방어구는 체력 대신 칸 하나를 더한다
check('방어구 체력이 작전에 반영 (+40, 칸 규칙이면 +1칸)', run.cells ? run.maxHp === run.baseCells + 1 : run.maxHp >= (await soldier(sniper)).maxHp + 40, String(run.maxHp));

console.log(errors.length ? errors.join('\n') : '오류 없음');
await browser.close();
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
