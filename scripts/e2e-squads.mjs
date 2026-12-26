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
check('새 캠페인은 1분대를 가지고 시작한다', c0.squads.length === 1 && c0.squads[0].name === '1분대' && c0.squads[0].memberIds.length === Math.min(10, c0.roster.length));
// 새 캠페인에는 장교가 없다. 혜택을 보려고 첫 분대원을 소위로 올린다 (화면 검사용)
const officer = c0.squads[0].memberIds[0];
await page.evaluate((id) => (window.__sl.app.flow.campaign.roster.find((s) => s.id === id).rank = 4, window.__sl.app.flow.toBase('hub')), officer);
await tab('squads');
check('분대 메뉴: 정원 10자리 그림에 대원이 선다', (await page.locator('.sq-member').count()) === 10 && (await page.locator('.sq-member:not(.is-empty) .sq-figure').count()) === c0.squads[0].memberIds.length);
check('장교가 있으면 분대 혜택을 받는다고 알린다', await page.locator('.sq-record .sq-benefit.is-on').isVisible());
check('분대장이 앞줄 넷의 가운데 자리에 서고 표시가 붙는다', await page.evaluate((id) => [...document.querySelectorAll('.sq-member')].findIndex((x) => x.dataset.soldier === id && x.querySelector('.sq-leader-tag')), officer) === 1);
// 이름과 표식은 작은 단추 뒤에 접혀 있다
const openEdit = async () => {
  if (!(await page.locator('#sq-name-input').isVisible())) await page.locator('.sq-edit-btn').click();
};
check('이름·표식 칸은 접혀 있다', (await page.locator('#sq-name-input').count()) === 0 && (await page.locator('.sq-emblem-btn').count()) === 0);
check('나가는 대원과 교대조, 세 칸(특기·누적 레벨·지휘)의 머리가 1366×768 첫 화면에 들어온다', await page.evaluate(() => ['.sq-spec', '.sq-level', '.sq-cmd'].every((sel) => document.querySelector(sel)?.getBoundingClientRect().top + 60 <= innerHeight)));
check('누적 레벨: 열 칸 띠에 연 칸 하나와 다음 칸 하나', (await page.locator('.sq-lv-cell').count()) === 10 && (await page.locator('.sq-lv-cell.is-open').count()) === 1 && (await page.locator('.sq-lv-cell.is-next').count()) === 1);
await page.locator('.sq-lv-cell[data-level="10"]').hover();
check('누적 레벨 칸을 가리키면 그 혜택 글이 보인다', /누적 10/.test(await page.locator('.sq-lv-detail').textContent()), await page.locator('.sq-lv-detail').textContent());
await openEdit();
await page.locator('.sq-emblem-btn[data-emblem-pick="wave"]').click();
check('분대 표식 바꾸기', (await camp()).squads[0].emblem === 'wave' && (await page.locator('.sq-tab.on .sq-emblem[data-emblem="wave"]').count()) === 1);
await shots('1-menu');
await page.locator(`.sq-member[data-soldier="${officer}"] .sq-open`).click();
check('그림 속 대원을 누르면 병영의 대원 창이 열린다', (await page.locator(`${base} .base[data-tab="barracks"], ${base}.base[data-tab="barracks"], .base[data-tab="barracks"]`).count()) === 1 && (await page.locator(`.soldier-row.selected[data-soldier="${officer}"]`).count()) === 1);
await tab('squads');

await openEdit();
await page.locator('#sq-name-input').fill('   ');
await page.keyboard.press('Enter');
check('빈 이름은 까닭과 함께 막힌다', /적어야/.test(await page.locator('.sq-rename-msg').textContent()));
await page.locator('#sq-name-input').fill('번개 분대');
await page.keyboard.press('Enter');
check('이름 바꾸기', (await camp()).squads[0].name === '번개 분대' && /번개 분대/.test(await page.locator('.sq-tab.on').textContent()));

// ---------- 특기 바꾸기 ----------
const spec0 = (await camp()).squads[0].specialty;
await page.locator('.sq-spec-change').click();
check('특기 바꾸기: 카드 여섯 장이 열리고 무료라고 알린다', (await page.locator('.sq-spec-card').count()) === 6 && (await page.locator(`.sq-spec-card.on[data-specialty="${spec0}"]`).count()) === 1 && /무료/.test(await page.locator('.sq-spec-pick').textContent()));
const spec1 = await page.locator('.sq-spec-card:not(.on)').first().getAttribute('data-specialty');
await page.locator(`.sq-spec-card[data-specialty="${spec1}"]`).click();
check('특기를 고르면 바로 바뀌고 고르기 칸이 닫힌다', (await camp()).squads[0].specialty === spec1 && spec1 !== spec0 && (await page.locator('.sq-spec-pick').count()) === 0 && (await page.locator(`.sq-spec .scene-pic[data-scene="squad_${spec1}"]`).count()) === 1);
check('분대 단추에 특기 그림과 누적 레벨이 보인다', (await page.locator(`.sq-tab.on .sq-icon[data-icon="${spec1}"]`).count()) === 1 && /누적\s*1/.test(await page.locator('.sq-tab.on .sq-lv-tag').textContent()));

// ---------- 분대장 임명과 되돌리기 ----------
const second = c0.squads[0].memberIds[1];
await page.evaluate((id) => (window.__sl.app.flow.campaign.roster.find((s) => s.id === id).rank = 4, window.__sl.app.flow.toBase('squads')), second);
const autoLead = await page.locator('.sq-member.is-leader').getAttribute('data-soldier');
const other = autoLead === officer ? second : officer;
check('임명하지 않으면 분대장은 자동이다', (await page.locator('.sq-leader-tag.is-named').count()) === 0 && /자동/.test(await page.locator('.sq-leader-tag').textContent()) && (await page.locator('.sq-lead-auto').count()) === 0);
await page.locator(`.sq-member[data-soldier="${other}"] .sq-lead`).click();
check('"분대장으로" → 그 장교가 임명 분대장이 된다', (await camp()).squads[0].leaderId === other && (await page.locator(`.sq-member.is-leader[data-soldier="${other}"] .sq-leader-tag.is-named`).count()) === 1 && /임명/.test(await page.locator('.sq-leader-tag').textContent()));
await shots('1b-leader');
await page.locator('.sq-lead-auto').click();
check('"자동으로 되돌리기" → 임명이 풀린다', (await camp()).squads[0].leaderId === undefined && (await page.locator('.sq-leader-tag.is-named').count()) === 0 && (await page.locator(`.sq-member.is-leader[data-soldier="${autoLead}"]`).count()) === 1);
await page.evaluate(([id, rank]) => (window.__sl.app.flow.campaign.roster.find((s) => s.id === id).rank = rank, window.__sl.app.flow.toBase('squads')), [second, c0.roster.find((s) => s.id === second).rank]);

await page.locator('.sq-create').click();
check('분대 만들기 → 새 분대가 바로 열린다', (await camp()).squads.length === 2 && /2분대/.test(await page.locator('.sq-tab.on').textContent()) && (await page.locator('.sq-member.is-empty').count()) === 10);
const spec2 = (await camp()).squads[1].specialty;
check('새 분대가 받은 특기를 알린다', spec2 !== spec1 && /받은 특기/.test(await page.locator('.sq-new').textContent()));
await page.locator('.sq-spec-change').click();
const taken = page.locator(`.sq-spec-card[data-specialty="${spec1}"]`);
check('다른 분대가 쓰는 특기는 잠겨 있고 누가 쓰는지 보인다', (await taken.getAttribute('aria-disabled')) === 'true' && /번개 분대/.test(await taken.locator('.sq-spec-owner').textContent()));
await taken.click({ force: true }); // aria-disabled 라 그냥 누르면 기다리기만 한다
check('잠긴 특기는 눌러도 바뀌지 않는다', (await camp()).squads[1].specialty === spec2 && (await page.locator('.sq-spec-pick').count()) === 1);
await shots('1c-specialty');
await page.locator('.sq-spec-close').click();
const mover = c0.squads[0].memberIds.at(-1);
await page.locator(`.sq-pool[data-pool="others"] [data-soldier="${mover}"]`).click();
let c = await camp();
check('다른 분대 대원을 누르면 옮겨 온다', c.squads[1].memberIds.includes(mover) && !c.squads[0].memberIds.includes(mover));
await page.locator(`.sq-member[data-soldier="${mover}"] .sq-out`).click();
c = await camp();
check('예비로 빼기', c.squads.every((q) => !q.memberIds.includes(mover)) && (await page.locator(`.sq-pool[data-pool="reserve"] [data-soldier="${mover}"]`).count()) === 1);
await page.locator('.sq-disband').click();
check('해체는 먼저 누적 레벨과 기록이 사라진다고 묻는다', (await camp()).squads.length === 2 && /누적 레벨.*사라지고/.test(await page.locator('.sq-confirm').textContent()));
await page.locator('.sq-disband-no').click();
check('그만두면 분대가 남는다', (await camp()).squads.length === 2 && (await page.locator('.sq-confirm').count()) === 0);
await page.locator('.sq-disband').click();
await page.locator('.sq-disband-yes').click();
check('빈 분대 해체', (await camp()).squads.length === 1);

// ---------- 출격 준비: 분대로 채우기, 혜택 ----------
await prepare();
const filled = await page.evaluate(() => window.__sl.app.flow.base.uiState.slots);
c = await camp();
check('출격 준비는 분대원으로만 채운다', filled.every((id) => id === null || c.squads[0].memberIds.includes(id)) && filled.includes(officer));
check('분대 혜택 받음과 분대장 표시', (await page.locator('.launch-squad .sq-benefit.is-on').count()) === 1 && (await page.locator('.slot-card.leader').count()) === 1);
// 이 검사의 분대장은 병과가 없는 신병이라 지휘 명령은 "없음"으로 남는다
await page.locator('.pk-chip[data-perk="skill"]').hover();
check('고유 스킬을 가리키면 장면이 뜬다', await page.locator('.pk-chip[data-perk="skill"] .pk-pop .scene-pic').isVisible());
await page.mouse.move(700, 700);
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
}, { officer, hurt: c.squads[0].memberIds.filter((id) => id !== officer).slice(2) }); // 나갈 수 있는 분대원을 셋만 남겨 한 칸이 비게 한다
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
check('섞이면 켜졌던 것이 모두 꺼짐으로 보인다', (await page.locator('.launch-squad .pk-chip.is-off .pk-off').count()) === 3 && (await page.locator('.launch-squad .pk-chip.is-on').count()) === 0);
await shots('4-mixed');
await page.locator('.slot-pick-btn').first().click();
check('대원 고르기 창에 소속이 보인다', (await page.locator('.squad-picker .sp-squad').count()) === c.roster.length);
check('대원 고르기 창: 분대 밖 대원에는 혜택이 꺼진다고 적는다', (await page.locator('.squad-picker .sp-off').count()) > 0 && (await page.locator(`.squad-picker [data-soldier="${officer}"] .sp-off`).count()) === 0);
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
check('형식 16 저장: 지금 명단으로 첫 분대', old.squads.length === 1 && old.squads[0].name === '1분대' && old.squads[0].memberIds.length === Math.min(10, old.roster.length) && old.squads[0].sorties === 0);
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
