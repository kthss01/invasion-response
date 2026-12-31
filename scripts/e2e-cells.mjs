// 기지 화면의 체력 칸 E2E (설계 17의 8절, 결정 91): 규칙을 켠 화면과 끈 화면을 두 너비에서 돌며 글이 잘리거나 넘치지 않는지 본다.
// 첫 작전의 안내 무전과 귀환 보고도 확인한다.
// 사용법: node scripts/e2e-cells.mjs <E2E 빌드 URL> [스크린샷 폴더]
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
/** 보이는 글 중 칸 밖으로 잘린 것(말줄임·숨김)과 화면 밖으로 나간 것 */
const cutTexts = () =>
  page.evaluate(() => {
    const out = [];
    for (const e of document.querySelectorAll('#ui *')) {
      if (e.children.length > 3 || !e.textContent.trim() || e.closest('.hidden,.sr-only,[aria-hidden="true"]')) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const st = getComputedStyle(e);
      const cutX = st.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1;
      const cutY = st.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 2;
      if (cutX || cutY || r.right > innerWidth + 1) out.push(`${e.className || e.tagName}: ${e.textContent.trim().slice(0, 40)}`);
    }
    return [...new Set(out)];
  });
const setRules = (on) => page.evaluate((v) => Object.assign(window.__sl.campaignRules, { hpCells: v, survivorShift: v }), on);
const toBase = (tab) => page.evaluate((t) => window.__sl.app.flow.toBase(t), tab);
const visibleText = () => page.evaluate(() => document.querySelector('#ui').innerText);

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());
await page.evaluate(() => localStorage.clear());
await pinCampaignSeed(page, 20261224);
await startNewCampaign(page);

// 장비·피로·병과가 섞인 명단
const ids = await page.evaluate(() => {
  const c = window.__sl.app.flow.campaign;
  const [a, b, d, e] = c.roster;
  Object.assign(a, { classId: 'support', rank: 3, xp: 400, abilities: ['support_medic_kit', 'support_combat_stim'], maxHp: 134, defense: 0, fatigue: 80 });
  a.loadout = { weaponTier: 'conventional', gun: 'assaultRifle', armor: 'armor_top', items: ['vest'] };
  Object.assign(b, { classId: 'heavy', rank: 2, xp: 200, abilities: [], maxHp: 120, defense: 5 });
  b.loadout = { weaponTier: 'conventional', gun: 'hmg', armor: 'armor_alloy', items: ['medkit'] };
  Object.assign(d, { classId: 'rookie', xp: 200 });
  Object.assign(e, { classId: 'assault', rank: 1, xp: 110, abilities: [] });
  c.inventory = { ...c.inventory, armor_reinforced: 2, armor_alloy: 2, armor_top: 1, vest: 2, carapace_shield: 1, medkit: 3 };
  c.stores.gel = 60;
  c.materials.sample = 400;
  c.materials.alloy = 400;
  c.research.done.push('autopsy:linker', 'autopsy:brute', 'autopsy:runner', 'autopsy:mimic', 'autopsy:spitter', 'analysis:alloy', 'armor:alloy');
  const free = c.base.cells.filter((x) => !x.facility && x.col !== 3);
  Object.assign(free[0], { excavated: true, facility: 'gene-lab' });
  c.rescue.candidates.push({ id: 's900', name: '구조 후보', background: 'nurse', aptitude: 'sturdy', willing: true, aim: 65, maxHp: 100, mobility: 220, will: 44, missionId: 'm', missionTitle: '시험', rescuedDay: 0, calmed: false });
  return [a.id, b.id, d.id, e.id];
});

for (const [w, h] of [[1366, 768], [1280, 720]]) {
  await page.setViewportSize({ width: w, height: h });
  const cuts = {};
  for (const on of [false, true]) {
    const tag = `${w}-${on ? 'on' : 'off'}`;
    cuts[on] = {};
    await setRules(on);
    const look = async (name) => {
      await page.waitForTimeout(250);
      if (shotDir) await page.screenshot({ path: `${shotDir}/${tag}-${name}.png` });
      cuts[on][name] = await cutTexts();
      return visibleText();
    };
    const row = (id) => page.locator(`.soldier-row[data-soldier="${id}"]`).click();
    await toBase('barracks');
    await row(ids[0]);
    const medic = await look('barracks-medic');
    check(`${tag} 병영: 칸 그림 ${on ? '있음' : '없음'}`, ((await page.locator('.barracks .cell-pips').count()) > 0) === on);
    check(`${tag} 병영: 의무병 능력 이름`, medic.includes('방호 자극제')); // 이름은 규칙과 상관없이 같다 (19 문서 2절)
    await row(ids[1]);
    await look('barracks-heavy');
    await page.locator('.barracks .open-loadout').click();
    await look('loadout');
    check(`${tag} 장비 창: 보호막 줄`, ((await page.locator('.lo-stat[data-stat="shield"]').count()) > 0) === on);
    await page.locator('.loadout-window .lo-slot').nth(1).click().catch(() => {});
    await look('loadout-armor');
    await page.keyboard.press('Escape');
    await row(ids[2]);
    await look('class-choice');
    await row(ids[0]);
    await page.keyboard.press('r');
    await page.keyboard.press('3');
    await look('enhance-heart');
    await page.keyboard.press('5');
    await look('enhance-legs');
    await page.keyboard.press('Escape');
    await page.locator('.open-rescue').click();
    await look('rescue');
    await page.keyboard.press('Escape');
    await toBase('barracks');
    await row(ids[0]);
    await page.locator('.barracks .stat-grid').scrollIntoViewIfNeeded();
    await look('barracks-stats');
    await page.locator('.barracks .open-skilltree').click();
    const tree = await look('skilltree');
    check(`${tag} 스킬 트리: 의무병 갈래 이름`, tree.includes('치료 드론') && tree.includes('공격 드론'));
    await page.keyboard.press('Escape');
    await toBase('squads');
    await look('squads');
    await toBase('engineering');
    await look('craft');
    await page.evaluate(() => document.querySelector('.eng-tab[data-eng="foundry"], .eng-tab:nth-child(3)')?.click());
    await look('foundry');
    await toBase('lab');
    await look('lab');
    await toBase('launch');
    const launch = await look('launch');
    check(`${tag} 출격 준비: 칸 그림 ${on ? '있음' : '없음'}`, ((await page.locator('.slot-stat .cell-pips').count()) > 0) === on, launch.includes('체력') ? '' : '체력 표시가 없다');
    await page.locator('.slot-pick-btn').first().click();
    await look('picker');
    await page.keyboard.press('Escape');
  }
  // 끈 화면에서도 잘리던 글은 이번 변경과 상관없다. 켠 뒤 새로 잘린 것만 본다
  const fresh = Object.entries(cuts.true).flatMap(([k, v]) => v.filter((t) => !cuts.false[k]?.some((o) => o.split(':')[0] === t.split(':')[0])).map((t) => `${k} ${t}`));
  check(`${w}×${h}: 켠 뒤 새로 잘린 글 없음`, fresh.length === 0, fresh.slice(0, 8).join(' | '));
}

// ---------- 첫 작전 안내 → 귀환 보고 ----------
await page.setViewportSize({ width: 1366, height: 768 });
await setRules(true);
await page.evaluate((list) => { for (const s of window.__sl.app.flow.campaign.roster) if (list.includes(s.id)) s.fatigue = 0; }, ids);
await toBase('launch');
await page.evaluate(() => window.__sl.app.flow.toBase('launch', [], window.__sl.app.flow.campaign.missions.find((m) => m.story)?.id));
await page.locator('.launch-go').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
const radios = [];
/** 무전이 바뀔 때마다 적으며 sec 초를 지켜본다. 전술 창이 뜨면 첫 번째를 고른다 */
const listen = async (sec, until) => {
  for (let i = 0; i < sec * 4; i++) {
    const r = await page.evaluate(() => {
      const app = window.__sl.app;
      if (app.state?.phase === 'levelup') document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', key: '1', bubbles: true }));
      return document.querySelector('.op-radio:not(.hidden) .op-radio-text')?.textContent ?? null;
    });
    if (r && !radios.includes(r)) {
      radios.push(r);
      if (shotDir) await page.screenshot({ path: `${shotDir}/run-radio-${radios.length}.png` });
    }
    if (until && radios.some((x) => x.includes(until))) return true;
    await page.waitForTimeout(250);
  }
  return false;
};
check('첫 작전: 분대 레벨 안내', await listen(25, '분대 레벨'));
check('첫 작전: 본부의 첫 무전이 먼저', radios.findIndex((r) => r.includes('첫 접촉')) < radios.findIndex((r) => r.includes('분대 레벨')));
// 보호막 → 칸 → 마지막 1칸: 가까운 적을 대원 위에 올려 실제로 맞게 한다
const bump = (cells, shield) =>
  page.evaluate(([n, k]) => {
    const st = window.__sl.app.state;
    const s = st.squad[1];
    Object.assign(s, { hp: n, invuln: 0 });
    Object.assign(s.cells, { shield: k, guard: 0 });
    window.__sl.spawnEnemy('chaser', s.x, s.y);
  }, [cells, shield]);
await bump(3, 1);
check('첫 작전: 보호막 안내', await listen(25, '흰 보호막'));
await bump(2, 0);
check('첫 작전: 체력 칸 안내', await listen(25, '체력 칸을 잃는다'));
check('첫 작전: 마지막 칸 안내', await listen(25, '다쳐서'));
console.log(radios.map((r) => `  무전: ${r}`).join('\n'));
await page.evaluate(() => {
  window.__sl.completeObjective();
  window.__sl.toExtraction();
});
await page.waitForFunction(() => document.querySelector('.debrief-screen:not(.hidden)'), null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(1500);
if (shotDir) await page.screenshot({ path: `${shotDir}/debrief-1366.png` });
const report = await page.evaluate(() => document.querySelector('.debrief-screen')?.innerText ?? '');
check('귀환 보고: 잃은 칸과 부상 까닭', report.includes('잃은 칸') && report.includes('부상 까닭'), report ? '' : '귀환 보고가 없다');
const debriefCut = await cutTexts();
await page.setViewportSize({ width: 1280, height: 720 });
await page.waitForTimeout(300);
if (shotDir) await page.screenshot({ path: `${shotDir}/debrief-1280.png` });
console.log('  보고에서 잘린 글:', [...new Set([...debriefCut, ...(await cutTexts())])].join(' | ') || '없음');

check('페이지 오류 없음', errors.length === 0, errors.slice(0, 5).join(' | '));
await browser.close();
console.log(failed === 0 ? '모두 통과' : `실패 ${failed}`);
process.exit(failed ? 1 : 0);
