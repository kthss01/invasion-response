// 분대 배속·피로도 E2E (결정 80·90): 새 캠페인 → 분대 메뉴에서 만들기·이름·배속 → 출격(혜택 받음) → 귀환 기록·피로
// → 다른 대원을 섞어 혜택이 꺼지는 출격 → 쉬는 날 회복 → 형식 16 저장을 열어 첫 분대가 생기는지.
// 사용법: node scripts/e2e-squads.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { pinCampaignSeed, scanUntilCard, startNewCampaign } from './lib/campaign.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
const SAVE_KEY = 'survivors-lab:save:campaign';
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
  for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${shotDir}/squads-${name}-${w}.png` });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}
const waitMode = (mode) => page.waitForFunction((m) => window.__sl.app.mode === m, mode, { timeout: 15000 });
const base = '.base-screen:not(.hidden):not(.debrief-screen)';
const tab = (id) => page.locator(`${base} .nav-item[data-tab="${id}"]`).click();
const camp = () =>
  page.evaluate(() => {
    const c = window.__sl.app.flow.campaign;
    return { day: c.day, squads: structuredClone(c.squads), roster: c.roster.map((s) => ({ id: s.id, name: s.name, rank: s.rank, fatigue: s.fatigue ?? 0, status: s.status })) };
  });
const reload = async () => {
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.getByRole('button', { name: /이어하기/ }).click();
  await waitMode('command');
  await page.evaluate(() => window.__sl.app.flow.toBase('hub'));
};
/** 출격 준비에서 첫 일반 작전으로 나가 목표를 달성하고 귀환 결과까지 간다 */
async function flyMission() {
  await page.locator(`${base} .launch-go`).click();
  await waitMode('run');
  const run = await page.evaluate(() => {
    const s = window.__sl.app.state;
    return { squad: s.launch.squad.map((x) => ({ id: x.id, tired: !!x.tired })), leader: s.commandLeader, bonus: s.launch.squadBonus !== false };
  });
  const done = await page.evaluate(() => window.__sl.completeObjective());
  if (done.ok) await page.evaluate(() => (window.__sl.tank(), window.__sl.toExtraction()));
  else throw new Error(`목표를 달성하지 못했다: ${JSON.stringify(done)}`);
  await waitMode('debrief');
  return run;
}
const prepare = () =>
  page.evaluate(() => {
    const f = window.__sl.app.flow;
    f.toBase('launch', [], f.campaign.missions.find((m) => !m.story && m.origin !== 'rescue')?.id ?? f.campaign.missions[0].id);
  });
const backToBase = async () => {
  await page.locator('.debrief-continue').click();
  await page.waitForFunction(() => window.__sl.app.mode !== 'debrief');
  if (await page.locator('.rescue-done').isVisible().catch(() => false)) await page.keyboard.press('Escape');
  await page.evaluate(() => window.__sl.app.flow.toBase('hub'));
};

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());
await pinCampaignSeed(page, 20261224);
await startNewCampaign(page);

// ---------- 새 캠페인: 첫 분대, 분대 메뉴 ----------
const c0 = await camp();
check('새 캠페인은 1분대를 가지고 시작한다', c0.squads.length === 1 && c0.squads[0].name === '1분대' && c0.squads[0].memberIds.length === Math.min(6, c0.roster.length));
// 새 캠페인에는 장교가 없다. 혜택을 보려고 첫 분대원을 소위로 올린다 (화면 검사용)
const officer = c0.squads[0].memberIds[0];
await page.evaluate((id) => (window.__sl.app.flow.campaign.roster.find((s) => s.id === id).rank = 4, window.__sl.app.flow.toBase('hub')), officer);
await tab('squads');
check('분대 메뉴: 정원 6자리 그림에 대원이 선다', (await page.locator('.sq-member').count()) === 6 && (await page.locator('.sq-member:not(.is-empty) .sq-figure').count()) === c0.squads[0].memberIds.length);
check('장교가 있으면 분대 혜택을 받는다고 알린다', await page.locator('.sq-record .sq-benefit.is-on').isVisible());
check('분대장이 가운데 자리에 서고 표시가 붙는다', await page.evaluate((id) => [...document.querySelectorAll('.sq-member')].findIndex((x) => x.dataset.soldier === id && x.querySelector('.sq-leader-tag')), officer) === 2);
await page.locator('.sq-emblem-btn[data-emblem-pick="wave"]').click();
check('분대 표식 바꾸기', (await camp()).squads[0].emblem === 'wave' && (await page.locator('.sq-tab.on .sq-emblem[data-emblem="wave"]').count()) === 1);
await shots('1-menu');
await page.locator(`.sq-member[data-soldier="${officer}"] .sq-open`).click();
check('그림 속 대원을 누르면 병영의 대원 창이 열린다', (await page.locator(`${base} .base[data-tab="barracks"], ${base}.base[data-tab="barracks"], .base[data-tab="barracks"]`).count()) === 1 && (await page.locator(`.soldier-row.selected[data-soldier="${officer}"]`).count()) === 1);
await tab('squads');

await page.locator('#sq-name-input').fill('   ');
await page.keyboard.press('Enter');
check('빈 이름은 까닭과 함께 막힌다', /적어야/.test(await page.locator('.sq-rename-msg').textContent()));
await page.locator('#sq-name-input').fill('번개 분대');
await page.keyboard.press('Enter');
check('이름 바꾸기', (await camp()).squads[0].name === '번개 분대' && /번개 분대/.test(await page.locator('.sq-tab.on').textContent()));

await page.locator('.sq-create').click();
check('분대 만들기 → 새 분대가 바로 열린다', (await camp()).squads.length === 2 && /2분대/.test(await page.locator('.sq-tab.on').textContent()) && (await page.locator('.sq-member.is-empty').count()) === 6);
const mover = c0.squads[0].memberIds.at(-1);
await page.locator(`.sq-pool[data-pool="others"] [data-soldier="${mover}"]`).click();
let c = await camp();
check('다른 분대 대원을 누르면 옮겨 온다', c.squads[1].memberIds.includes(mover) && !c.squads[0].memberIds.includes(mover));
await page.locator(`.sq-member[data-soldier="${mover}"] .sq-out`).click();
c = await camp();
check('예비로 빼기', c.squads.every((q) => !q.memberIds.includes(mover)) && (await page.locator(`.sq-pool[data-pool="reserve"] [data-soldier="${mover}"]`).count()) === 1);
await page.locator('.sq-disband').click();
check('빈 분대 해체', (await camp()).squads.length === 1);

// ---------- 출격 준비: 분대로 채우기, 혜택 ----------
await prepare();
const filled = await page.evaluate(() => window.__sl.app.flow.base.uiState.slots);
c = await camp();
check('출격 준비는 분대원으로만 채운다', filled.every((id) => id === null || c.squads[0].memberIds.includes(id)) && filled.includes(officer));
check('분대 혜택 받음과 분대장 표시', (await page.locator('.launch-squad .sq-benefit.is-on').count()) === 1 && (await page.locator('.slot-card.leader').count()) === 1);
await shots('2-launch');
const run1 = await flyMission();
check('전투: 분대장 보너스 켜짐', run1.leader >= 0 && run1.bonus);
check('귀환 결과에 분대 기록과 혜택', /번개 분대.*1번째 출격.*분대 혜택을 받았다/.test(await page.locator('.debrief-squad').textContent()));
await shots('3-debrief');
await backToBase();
c = await camp();
check('기록: 출격 1, 성공 1', c.squads[0].sorties === 1 && c.squads[0].successes === 1, JSON.stringify(c.squads[0]));
const grown = c.squads[0].points;
check('누적 점수: 이번 작전의 분대 레벨 + 성공 10', grown >= 11 && grown <= 40, `${grown}점`);
const flown = run1.squad.map((s) => s.id);
const rested = c.roster.filter((s) => !flown.includes(s.id));
check('피로: 출격한 대원만 쌓인다', flown.every((id) => (c.roster.find((s) => s.id === id)?.fatigue ?? 1) > 0) && rested.every((s) => s.fatigue === 0), JSON.stringify(c.roster.map((s) => s.fatigue)));

// ---------- 다른 대원이 섞인 출격, 지친 대원, 부상자 빈자리 ----------
await page.evaluate(({ officer, hurt }) => {
  const f = window.__sl.app.flow;
  for (const s of f.campaign.roster) {
    s.status = 'ready';
    s.woundMissions = 0;
  }
  Object.assign(f.campaign.roster.find((s) => s.id === officer), { fatigue: 60 });
  for (const id of hurt) Object.assign(f.campaign.roster.find((s) => s.id === id), { status: 'wounded', woundMissions: 2 });
}, { officer, hurt: c.squads[0].memberIds.filter((id) => id !== officer).slice(0, 2) });
await prepare();
check('부상자가 있으면 빈자리와 이름을 알린다', /빈자리 1칸.*부상 — 2작전 쉼/.test(await page.locator('.sq-absent').textContent()), await page.locator('.sq-absent').textContent());
check('빈자리가 있어도 혜택은 유지', (await page.locator('.launch-squad .sq-benefit.is-on').count()) === 1);
// 출격 인원을 6명으로 늘려도 한 화면에 들어오는가 (결정 52)
await page.evaluate(() => {
  const f = window.__sl.app.flow;
  f.campaign.squadSize = 6;
  f.toBase('launch', [], f.campaign.missions[0].id);
});
await page.locator('.sq-fill-btn').click();
const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.slot-card')].map((x) => x.getBoundingClientRect().bottom)));
check('6명 출격 칸이 1366×768 한 화면에 들어온다', bottom <= 768, `아래 끝 ${Math.round(bottom)}px`);
await shots('2-launch-six');
await page.evaluate(() => {
  const f = window.__sl.app.flow;
  f.campaign.squadSize = 4;
  f.toBase('launch', [], f.campaign.missions[0].id);
});
check('지친 대원 표시', (await page.locator('.slot-card .fatigue-tag.is-tired').count()) === 1);
await page.locator('.sq-fill-btn').click();
const mixed = await page.locator('.launch-squad .sq-benefit').textContent();
check('빈칸을 예비로 채우면 혜택이 꺼지고 누구 때문인지 보인다', /분대 혜택 없음/.test(mixed) && /예비 인원/.test(mixed), mixed);
await shots('4-mixed');
await page.locator('.slot-pick-btn').first().click();
check('대원 고르기 창에 소속이 보인다', (await page.locator('.squad-picker .sp-squad').count()) === c.roster.length);
await shots('5-picker');
await page.keyboard.press('Escape');
await page.locator('.sq-reset-btn').click();
check('분대원으로 되돌리기', (await page.locator('.launch-squad .sq-benefit.is-on').count()) === 1);
await page.locator('.sq-fill-btn').click();
const run2 = await flyMission();
check('전투: 섞이면 분대장 보너스가 꺼진다', run2.leader === -1 && !run2.bonus, JSON.stringify(run2));
check('전투: 지친 대원도 출격했다', run2.squad.some((s) => s.id === officer && s.tired));
check('귀환 결과: 혜택 없음', /분대 혜택 없이/.test(await page.locator('.debrief-squad').textContent()));
await backToBase();
const mixedGain = (await camp()).squads[0].points - grown;
check('누적 점수: 다른 대원이 섞이면 절반만 쌓인다', mixedGain >= 5 && mixedGain <= 20, `+${mixedGain}점`);
await tab('barracks');
check('병영 명단에 소속과 피로', (await page.locator('.soldier-squad').count()) >= c.roster.length - 1 && (await page.locator('.soldier-row .fatigue-tag').count()) > 0);
await shots('6-barracks');

// ---------- 회복, 저장 ----------
// 일반 모집 (결정 84): 신청 → 남은 날 → 열흘 뒤 도착은 아래에서 본다
await page.evaluate(() => {
  const f = window.__sl.app.flow;
  f.campaign.materials.sample = 100;
  f.toBase('barracks');
});
await page.locator('.recruit-request').click();
check('일반 모집 신청: 비용을 내고 남은 날이 보인다', /10일 뒤 도착/.test(await page.locator('.recruit-wait').textContent()) && (await page.evaluate(() => window.__sl.app.flow.campaign.materials.sample)) === 80);
await shots('7-recruit');
const tired = await camp();
await page.evaluate(() => window.__sl.app.flow.toCommand());
await scanUntilCard(page, /^$/, 4); // 사건 카드는 모두 넘기고 나흘을 흘린다
const rest = await camp();
const days = rest.day - tired.day;
check('쉬는 날마다 8씩 풀린다', days >= 3 && tired.roster.every((s) => (rest.roster.find((x) => x.id === s.id)?.fatigue ?? 0) === Math.max(0, s.fatigue - 8 * days)), `${days}일 ${JSON.stringify(rest.roster.map((s) => s.fatigue))}`);
await page.evaluate(() => window.__sl.app.flow.toCommand());
await scanUntilCard(page, /신병 도착/, 14);
check('열흘 뒤 신병 도착 카드가 뜨고 예비 인원으로 들어온다', (await page.evaluate(() => window.__sl.app.flow.campaign.recruitOrder)) === null && (await camp()).roster.length === rest.roster.length + 1);
await shots('8-arrival');
await page.evaluate(() => window.__sl.app.flow.persist());
await reload();
check('저장하고 다시 열어도 분대가 같다', JSON.stringify((await camp()).squads) === JSON.stringify(rest.squads));

// ---------- 지휘소 바로 가기 ----------
await page.evaluate(() => {
  const f = window.__sl.app.flow;
  f.campaign.roster[0].fatigue = 60;
  f.toCommand();
});
const quick = page.locator('.sc-btn[data-shortcut="squads"]');
await quick.waitFor();
const gaps = [];
for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(100);
  gaps.push(
    await page.evaluate(() => {
      const btns = [...document.querySelectorAll('.sc-btn')].map((x) => x.getBoundingClientRect());
      const scan = document.querySelector('.scan-box').getBoundingClientRect();
      return { gap: Math.round(scan.left - Math.max(...btns.map((r) => r.right))), oneRow: new Set(btns.map((r) => Math.round(r.top))).size === 1, inView: btns.every((r) => r.bottom <= innerHeight) };
    }),
  );
}
await page.setViewportSize({ width: 1366, height: 768 });
check('바로 가기 8개가 한 줄이고 스캔 단추와 떨어져 있다 (1280·1366·1920)', (await page.locator('.sc-btn').count()) === 8 && gaps.every((g) => g.gap >= 16 && g.oneRow && g.inView), JSON.stringify(gaps));
check('바로 가기 "분대"에 지친 대원 수가 보인다', /지침 \d/.test(await quick.textContent()));
await shots('10-shortcut');
await quick.click();
await waitMode('base');
check('바로 가기 "분대" → 분대 메뉴', await page.locator('.sq-member').first().isVisible());

// ---------- 형식 16 저장 ----------
await page.evaluate((key) => {
  const raw = JSON.parse(localStorage.getItem(key));
  raw.schemaVersion = 16;
  delete raw.campaign.squads;
  delete raw.campaign.nextSquadSerial;
  delete raw.campaign.recruitOrder;
  for (const s of raw.campaign.roster) delete s.fatigue;
  localStorage.setItem(key, JSON.stringify(raw));
}, SAVE_KEY);
await reload();
const old = await camp();
check('형식 16 저장: 지금 명단으로 첫 분대', old.squads.length === 1 && old.squads[0].name === '1분대' && old.squads[0].memberIds.length === Math.min(6, old.roster.length) && old.squads[0].sorties === 0);
// 남은 작전이 없으면 새 작전이 올 때까지 하루씩 흘린다
await page.evaluate(() => window.__sl.app.flow.toCommand());
for (let i = 0; i < 30 && (await page.evaluate(() => window.__sl.app.flow.campaign.missions.length)) === 0; i++) await scanUntilCard(page, /^$/, 1);
await page.evaluate(() => window.__sl.app.flow.toBase('hub'));
await tab('squads');
check('형식 16 저장: 분대 화면이 열린다', (await page.locator('.sq-member .sq-figure').count()) === old.squads[0].memberIds.length);
await prepare();
const run3 = await flyMission();
await backToBase();
const last = await camp();
check('형식 16 저장: 출격과 기록', run3.squad.length > 0 && last.squads[0].sorties === 1);

// ---------- 기갑병이 섞인 분대 그림 ----------
const mechId = last.squads[0].memberIds[1];
await page.evaluate((id) => {
  const f = window.__sl.app.flow;
  f.campaign.roster.find((s) => s.id === id).enhance = { mech: { suit: 1, picks: ['mech_charge_punch'], weaponTier: 'conventional' } };
  f.toBase('hub');
}, mechId);
await tab('squads');
check('기갑병은 슈트를 입은 큰 몸으로 선다', (await page.locator(`.sq-member[data-soldier="${mechId}"] .sq-figure`).evaluate((x) => x.width)) === 120);
await shots('9-mech');

check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `\n${failed}건 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
