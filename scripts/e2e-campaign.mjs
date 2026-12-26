// 캠페인 흐름 E2E (작업 A 7단계): E2E 빌드의 ?campaign 으로 배포 빌드와 같은 화면 흐름을 처음부터 끝까지 돈다.
// 타이틀 → 새 캠페인 → 지구본 ↔ 기지(연구 시작) → 지구본(감시 진행 → 연구 완료 사건 카드 → 연구실로)
// → 작전실 → 출격 → 런(보스 처치·후송) → 디브리핑 → 기지(스토리 진행·저장)
// → 지구 상황판(비행체 탐지 → 요격 → 공중전 격추 → 결과 카드 → 추락지 작전) → 두 번째 출격 → 일시정지 타이틀로(철수 처리) → 이어하기.
// 캠페인 시드는 고정한다(어떤 사건이 언제 오는지가 시드로 정해진다). 다른 시드로 돌리려면 SL_SEED 환경 변수를 쓴다.
// 사용법: node scripts/e2e-campaign.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { clearCards, pinCampaignSeed, scanUntilCard } from './lib/campaign.mjs';
import { clickMarker } from './lib/map.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
const seed = Number(process.env.SL_SEED ?? 20261223);
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/campaign-${n}.png` });
const flow = () =>
  page.evaluate(() => {
    const f = window.__sl.app.flow;
    const c = f.campaign;
    return {
      mode: window.__sl.app.mode,
      screen: f.screen,
      day: c?.day,
      story: c?.storyProgress,
      active: !!c?.activeMission,
      research: c?.research.active ?? null,
      completed: c?.research.done.length ?? 0,
      saveError: f.saveError,
    };
  });
const waitMode = (mode, timeout = 10000) => page.waitForFunction((m) => window.__sl.app.mode === m, mode, { timeout });
const baseHeading = (name) => page.locator('.base-head h2', { hasText: name }).isVisible();

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);

// ---------- 타이틀 ----------
check('새 타이틀 화면 (캠페인 흐름)', (await page.locator('.title-screen:not(.hidden)').count()) === 1 && (await flow()).mode === 'title');
check('예전 타이틀(작전 선택 버튼) 숨김', (await page.getByRole('button', { name: /작전 선택/ }).count()) === 0);
await pinCampaignSeed(page, seed);
await page.getByRole('button', { name: /새 캠페인/ }).click();
// 시작 설정 (결정 49): 북미·어려움을 골라 시작 → 메타 본부·난이도에 반영
await page.locator('.setup-area[data-area="area_na"]').click();
await page.locator('.setup-diff[data-difficulty="hard"]').click();
await page.locator('.setup-start').click();
await waitMode('command');
const started = await page.evaluate(() => ({ hq: window.__sl.app.flow.campaign.strategy.hqRegion, diff: window.__sl.app.flow.campaign.strategy.difficulty }));
check('시작 설정 → 본부 북미 동부·어려움', started.hq === 'na-east' && started.diff === 'hard', JSON.stringify(started));
let f = await flow();
check('새 캠페인 → 지구본이 바로 열림, 저장됨', f.screen === 'command' && (await page.locator('.base-screen:not(.hidden)').count()) === 0 && f.day === 0 && f.saveError === null && (await page.evaluate(() => localStorage.length > 0)), JSON.stringify(f));
await shot('1-globe');
// 지구본의 본부 칸 (결정 93): 시작 안내와 위기·주의가 여기 있고, 아래 메뉴는 기지 건설부터 1~8
const hq0 = await page.evaluate(() => ({
  tab: document.querySelector('.list-tab.active')?.dataset.listTab,
  notice: document.querySelector('.hq-notice')?.textContent ?? '',
  shortages: document.querySelectorAll('.hq-item[data-hq^="short:"]').length,
  menu: [...document.querySelectorAll('.sc-btn')].map((b) => b.dataset.shortcut).join(),
  icons: [...document.querySelectorAll('.sc-btn')].every((b) => b.querySelector('img')),
}));
check('본부 칸: 시작 안내·부족 자원, 아래 메뉴 8개(그림 있음)', hq0.tab === 'hq' && /스캔/.test(hq0.notice) && hq0.shortages > 0 && hq0.menu === 'build,ops,barracks,engineering,lab,training,hangar,squads' && hq0.icons, JSON.stringify(hq0));
{
  // 지구본에서 숫자 키 → 시설, 시설에서 Esc·G·왼쪽 메뉴 → 지구본
  const seen = [];
  for (const [key, tab] of [['b', 'hub'], ['1', 'hub'], ['2', 'ops'], ['3', 'barracks'], ['4', 'engineering'], ['5', 'lab'], ['6', 'training'], ['8', 'squads']]) {
    await page.keyboard.press(key);
    await waitMode('base');
    const at = await page.locator('.nav-item.active').getAttribute('data-tab');
    if (at !== tab) seen.push(`${key}→${at}`);
    if (key === '2') await page.keyboard.press('g');
    else if (key === '3') await page.locator('.nav-globe').click();
    else await page.keyboard.press('Escape');
    await waitMode('command', 3000).catch(() => seen.push(`${key}: 돌아오지 못함`));
  }
  check('지구본 B·숫자 키 → 시설, Esc·G·맨 위 메뉴 → 지구본', seen.length === 0, seen.join(' '));
}
// 기지 건설: 굴착·건설·전력만. 칸을 골라 굴착하면 저장되고 지구본의 예정 목록에 나온다
await page.locator('.sc-btn[data-shortcut="build"]').click();
await waitMode('base');
const build0 = await page.evaluate(() => ({
  head: document.querySelector('.base-section.hub h2')?.textContent,
  old: document.querySelectorAll('.hub-todo, .hub-alerts, .bb-hubgrid').length,
  power: document.querySelector('.bb')?.textContent.includes('전력'),
}));
await page.evaluate(() => {
  const s = window.__sl.app.flow.base.buildScreen;
  s.select({ floor: 1, col: 4 });
});
await page.locator('.bb-dig').click();
await shot('1a-build');
const jobs = await page.evaluate(() => window.__sl.app.flow.campaign.base.jobs.length);
await page.keyboard.press('Escape');
const deselected = await page.evaluate(() => window.__sl.app.mode === 'base' && window.__sl.app.flow.base.buildScreen.uiState.selected === null);
await page.keyboard.press('Escape');
await waitMode('command');
await page.locator('[data-list-tab="queue"]').click();
const digRow = await page.locator('.q-excavation').innerText();
check('기지 건설: 단면도·전력만, 굴착 → 예정 목록, Esc 는 칸 선택부터 푼다', build0.head === '기지 건설' && build0.old === 0 && build0.power && jobs === 1 && deselected && /지하 1층 5열 굴착/.test(digRow), JSON.stringify({ build0, jobs, deselected, digRow }));
await page.locator('.q-excavation').click();
await waitMode('base');
check('예정 목록의 굴착 → 기지 건설', (await page.locator('.nav-item.active').getAttribute('data-tab')) === 'hub');
// 기지 메뉴 7 "격납고" (결정 89) → 칸을 눌러 기체 창, Esc 로 닫으면 격납고, 한 번 더 누르면 지구본
{
  await page.keyboard.press('7');
  await page.waitForSelector('.base-section.hangar .hg-bay.is-craft', { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => window.__sl.app.flow.base?.hangar?.stage.ready, null, { timeout: 15000 }).catch(() => {});
  await shot('1b-hangar');
  const has = (await page.locator('.hg-bay.is-craft').count()) === 2 && (await page.locator('.hg-bay.is-empty').count()) === 2 && (await page.locator('.hg-pilot').count()) === 2;
  if (has) {
    await page.locator('.hg-bay.is-craft').first().click();
    await page.waitForSelector('.craft-window', { timeout: 3000 }).catch(() => {});
    await shot('1c-craft');
  }
  const opened = (await page.locator('.craft-window').count()) === 1;
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.craft-window'), null, { timeout: 3000 }).catch(() => {});
  const closed = (await page.locator('.craft-window').count()) === 0;
  const back = (await page.locator('.nav-item.active').getAttribute('data-tab')) === 'hangar' && (await page.evaluate(() => !!document.activeElement?.dataset.bay));
  await page.keyboard.press('Escape');
  const globe = await waitMode('command', 3000).then(() => true, () => false);
  check('기지 메뉴 7 → 격납고(기체 2·빈칸 2·파일럿 2), 칸 → 기체 창, Esc 두 번 → 지구본', has && opened && closed && back && globe, JSON.stringify({ has, opened, closed, back, globe }));
}
// ---------- 기지: 연구 시작 (재료는 시험용으로 넣는다) ----------
await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  fl.campaign.materials.alloy = (fl.campaign.materials.alloy ?? 0) + 20;
  fl.toBase('lab');
});
await page.waitForTimeout(150);
check('연구실 탭', await baseHeading('연구실'));
await page.locator('.research-row', { hasText: '외계 합금 분석' }).getByRole('button', { name: '연구 시작' }).click();
await page.waitForTimeout(150);
f = await flow();
check('연구 시작 → 메타 반영', f.research !== null, JSON.stringify(f.research));

// ---------- 지구본: 감시 진행 → 연구 완료 카드 ----------
await page.keyboard.press('KeyG');
await waitMode('command');
check('G → 지구본', (await page.locator('.scan-btn').count()) === 1);
await page.locator('[data-list-tab="queue"]').click();
check('진행 중 과제가 예정 목록에 (진행 막대)', /외계 합금 분석/.test(await page.locator('.q-research').innerText()) && (await page.locator('.q-research .q-meter').count()) === 1);
await page.locator('[data-list-tab="ops"]').click();
// 전략층(04 3절): 본부 위성·공포가 실제 메타에서 오고, 지도 지역 → 위성 발사가 메타에 반영된다
check('전략층: 위성 1/2 +재고 1, 지역 15곳', (await page.locator('.res-sat b').textContent()) === '1/2 +1' && (await page.locator('.geo-label[data-region]').count()) === 15, await page.locator('.res-sat b').textContent());
// 합성 이벤트가 아니라 드러난 자리를 실제 마우스로 누른다
await clickMarker(page, '.geo-label[data-region="eu-west"]');
await page.locator('.sat-btn').click();
const satState = await page.evaluate(() => window.__sl.app.flow.campaign.strategy.regions.find((r) => r.id === 'eu-west').satellite);
check('지도 지역 → 위성 발사 → 메타 궤도 진입·저장', satState === 'launching' && (await page.locator('.res-sat b').textContent()) === '2/2', satState);
await page.locator('.speed-btn[data-speed="2"]').click();
// 실시간 감시 진행(Space)이 실제로 시간을 흘려 사건 카드에서 멈추는지 한 번 확인하고, 이후에는 날짜 기준으로 원하는 카드까지 간다
await page.keyboard.press('Space');
await page.waitForSelector('.command-screen .event-card', { timeout: 30000 });
check('Space 감시 진행 → 사건 카드에서 시간 정지', await page.evaluate(() => !window.__sl.app.flow.clock.running && window.__sl.app.flow.campaign.day > 0));
const card = (await scanUntilCard(page, '연구 완료')).title;
f = await flow();
check('하루 경과 → 연구 완료 사건 카드, 시간 정지', card === '연구 완료' && f.completed === 1 && f.day > 0 && !(await page.evaluate(() => window.__sl.app.flow.clock.running)), `${card} ${JSON.stringify(f)}`);
await shot('2-alert');
await page.locator('.event-card .ev-opt', { hasText: '연구실로' }).click();
await waitMode('base');
check('사건 카드 → 연구실', await baseHeading('연구실'));

// ---------- 지구 작전지도 → 스토리 브리핑 → 출격 준비 → 출격 (결정 49) ----------
await page.keyboard.press('Digit1');
await page.waitForTimeout(100);
await page.keyboard.press('KeyG');
await waitMode('command');
const storyPin = await page.evaluate(() => {
  const c = window.__sl.app.flow.campaign;
  const pin = document.querySelector('.command-screen .geo-pin[data-cat="story"]');
  return { pin: pin?.dataset.pin ?? null, hq: c.strategy.hqRegion, seed: c.seed };
});
await clickMarker(page, '.geo-pin[data-cat="story"]');
const storyBrief = await page.locator('.command-screen .focus-card.brief').textContent();
check('스토리 핀 → 브리핑 (1장, 본부가 아닌 지역)', /1장/.test(storyBrief) && !/북미 동부 ·/.test(storyBrief), JSON.stringify(storyPin));
await page.locator('.command-screen .brief-go[data-brief-action="launch"]').click();
await waitMode('base');
check('브리핑 출격 준비로 → 기지 출격 준비 탭(작전 선택됨)', (await baseHeading('출격 준비')) && (await page.evaluate(() => window.__sl.app.flow.base.uiState?.missionId)) === storyPin.pin, storyPin.pin);
await page.locator('.launch-go').click();
await waitMode('run');
f = await flow();
const run = await page.evaluate(() => ({ chapter: window.__sl.app.state.chapter.id, squad: window.__sl.app.state.squad.length, flowRun: window.__sl.app.flowRun }));
check('출격 → 런 (캠페인 분대·작전)', run.flowRun && run.squad >= 4 && run.chapter === 'ch1-first-signal' && f.active, JSON.stringify(run));
check('캠페인 화면이 런 위에 남지 않음', (await page.locator('.base-screen:not(.hidden), .title-screen:not(.hidden), .command-screen:not(.hidden)').count()) === 0);
await shot('3-run');

// ---------- 보스 처치 → 후송 → 디브리핑 ----------
await page.evaluate(() => {
  const sl = window.__sl;
  const s = sl.app.state;
  // 보스가 나올 때까지 빨리 감기 (분대는 무적)
  for (let i = 0; i < 120 && !s.boss; i++) {
    sl.tank();
    sl.fastForwardAuto(5);
  }
  sl.tank();
  if (s.boss) s.boss.hp = 1;
});
await page.waitForFunction(() => window.__sl.app.state?.extraction != null, null, { timeout: 15000 });
await page.evaluate(() => window.__sl.toExtraction());
await waitMode('debrief', 15000);
f = await flow();
check('후송 → 디브리핑, 메타 반영·저장', f.story === 1 && !f.active && f.saveError === null, JSON.stringify(f));
check('디브리핑 도장: 작전 성공', /작전 성공/.test(await page.locator('body').textContent()));
await shot('4-debrief');
await page.getByRole('button', { name: '본부로 복귀' }).click();
await waitMode('command');
check('디브리핑 → 지구본', (await page.locator('.base-screen:not(.hidden):not(.debrief-screen)').count()) === 0);
await shot('4b-globe-after');

// ---------- 지구본: 비행체 탐지 → 요격 → 공중전 → 결과 카드 → 추락지 작전 ----------
const ufoScan = await scanUntilCard(page, '외계 비행체 탐지');
f = await flow();
const contacts = await page.evaluate(() => window.__sl.app.flow.campaign.contacts.length);
check('감시 진행 → 비행체 탐지 카드 (메타 접촉)', ufoScan.found && contacts > 0, JSON.stringify({ day: f.day, contacts, 넘긴카드: ufoScan.seen.length - 1 }));
check('지도에 비행체 표시', (await page.locator('.command-screen .geo-ufo[data-contact]').count()) >= 1);
await shot('5-ufo');
const interceptorsBefore = await page.evaluate(() => window.__sl.app.flow.campaign.interceptors.map((i) => i.status).join(','));
// 탐지 카드에서 "추적만 한다" → 지도 비행체를 눌러 브리핑 → 요격 준비 (재요격 경로, 결정 49) → 요격기 선택 창
await page.locator('.event-card .ev-opt[data-action="dismiss"]').click();
await clearCards(page); // 같은 날 다른 카드가 겹쳐 오면 지도를 가린다
await clickMarker(page, '.geo-ufo[data-contact]');
await page.locator('.command-screen .brief-go[data-brief-action="intercept"]').click();
await page.waitForSelector('.intercept-picker', { timeout: 3000 });
const picks = await page.locator('.intercept-picker .intercept-opt').count();
check('추적만 한 뒤 지도 비행체 → 요격기 선택 창 (기체 목록)', picks === 2 && /출격 가능/.test(await page.locator('.intercept-picker').textContent()), `기체 ${picks}`);
const pilotCalls = await page.evaluate(() => window.__sl.app.flow.campaign.pilots.map((p) => p.callsign));
const pickerText = (await page.locator('.intercept-picker').textContent()) ?? '';
check('요격기 선택 창에 배치 파일럿 호출부호 (결정 47)', pilotCalls.length === 2 && pilotCalls.every((k) => pickerText.includes(k)), pilotCalls.join(','));
check('처음 만난 비행체: 선택 창도 이름과 위협을 가린다', pickerText.includes('미확인 비행체') && !/위협 (낮음|보통|높음|매우 높음)/.test(pickerText), pickerText.slice(0, 60));
await shot('5b-picker');
// 격납고 (결정 47·48): 선택 창 → 격납고 → 파일럿 배치 교대 → Esc 로 닫으면 선택 창이 다시 열린다
await page.locator('.intercept-picker .intercept-hangar').click();
await page.waitForSelector('.hg-screen .hg-bay.is-craft', { timeout: 3000 });
await page.waitForTimeout(600);
await shot('5c-hangar-screen');
await page.locator('.hg-screen .hg-bay.is-craft').first().click();
await page.waitForSelector('.craft-window', { timeout: 3000 });
const hangarInfo = await page.evaluate(() => ({
  marks: [...document.querySelectorAll('.craft-window .cw-mark')].map((b) => b.dataset.mark).join(),
  options: document.querySelectorAll('.craft-window .lo-option').length,
  pics: document.querySelectorAll('.craft-window .lo-option canvas').length,
  selects: document.querySelectorAll('.craft-window select').length,
  stats: document.querySelectorAll('.craft-window .cw-stats .lo-stat').length,
}));
check('기체 창: 기체 위 칸 표시, 부품은 그림 목록(선택 상자 없음), 수치 표', hangarInfo.marks === 'weapon,missile,module0,pilot' && hangarInfo.options >= 4 && hangarInfo.pics === hangarInfo.options && hangarInfo.selects === 0 && hangarInfo.stats === 7, JSON.stringify(hangarInfo));
await shot('5c-hangar');
// 디자인 공통 규칙(08): 1366×768에서 격납고 창이 스크롤 없이 들어간다
{
  const vp = page.viewportSize();
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(150);
  const fit = await page.evaluate(() => {
    const p = document.querySelector('.craft-window');
    return p ? { scroll: p.scrollHeight, client: p.clientHeight } : null;
  });
  check('기체 창: 1366×768에서 스크롤 없음', fit !== null && fit.scroll <= fit.client + 1, JSON.stringify(fit));
  if (vp) await page.setViewportSize(vp);
}
const before = await page.evaluate(() => window.__sl.app.flow.campaign.pilots.map((p) => p.interceptorId));
// 미사일을 올려 보면 바뀐 수치와 모습이 보이고, 한 번 눌러서는 아직 바뀌지 않는다 (재무장 1일)
await page.locator('.craft-window .cw-mark[data-mark="missile"]').click();
const look0 = await page.locator('.cw-figure').getAttribute('data-look');
await page.locator('.craft-window .lo-option[data-option="air-missile-multi"]').hover();
const pre = await page.evaluate(() => ({ look: document.querySelector('.cw-figure').dataset.look, changed: document.querySelectorAll('.cw-stats .changed').length }));
await page.locator('.craft-window .lo-option[data-option="air-missile-multi"]').click();
const kept = await page.evaluate(() => window.__sl.app.flow.campaign.interceptors[0].status);
check('기체 창: 부품에 올리면 그림·수치 미리 보기, 재무장이 드는 교체는 한 번 더 눌러야 한다', pre.look !== look0 && pre.changed > 0 && kept === 'ready' && (await page.locator('.lo-option.armed').count()) === 1, JSON.stringify({ ...pre, kept }));
await shot('5d-craft-preview');
// 조종사 칸(4번 키) → 다른 기체의 파일럿을 고르면 서로 교대
await page.keyboard.press('4');
await page.locator('.craft-window .lo-option:not(.equipped)').first().click();
await page.waitForTimeout(100);
const after = await page.evaluate(() => window.__sl.app.flow.campaign.pilots.map((p) => p.interceptorId));
check('격납고: 파일럿을 다른 기체로 옮기면 서로 교대 (저장됨)', after[0] === before[1] && after[1] === before[0], JSON.stringify({ before, after }));
await page.keyboard.press('Escape');
check('기체 창을 닫으면 격납고 화면이 남는다', (await page.locator('.craft-window').count()) === 0 && (await page.locator('.hg-screen').count()) === 1);
// 파일럿 창 (결정 89): 계급이 오른 파일럿이 특기를 고른다. 되돌릴 수 없어 두 번 눌러야 한다
await page.evaluate(() => Object.assign(window.__sl.app.flow.campaign.pilots[0], { rank: 1, xp: 5 }));
await page.locator('.hg-screen .hg-pilot').first().click();
await page.waitForSelector('.pilot-window', { timeout: 3000 });
const perksOf = () => page.evaluate(() => window.__sl.app.flow.campaign.pilots[0].perks ?? []);
await page.locator('.pw-perk[data-perk="roll-counter"]').click({ force: true });
const locked = (await perksOf()).length === 0;
await page.locator('.pw-perk[data-perk="quick-reload"]').click();
const once = (await perksOf()).length === 0;
await page.locator('.pw-perk[data-perk="quick-reload"]').click();
await page.locator('.pw-perk[data-perk="spare-flares"]').click({ force: true });
check('파일럿 창: 특기는 두 번 눌러 정하고, 높은 계급의 특기와 남은 하나는 고를 수 없다', locked && once && (await perksOf()).join() === 'quick-reload', JSON.stringify({ locked, once, perks: await perksOf() }));
await shot('5e-pilot');
await page.keyboard.press('Escape');
check('파일럿 창을 닫으면 격납고 화면이 남는다', (await page.locator('.pilot-window').count()) === 0 && (await page.locator('.hg-screen').count()) === 1);
await page.keyboard.press('Escape');
await page.waitForSelector('.intercept-picker', { timeout: 3000 });
check('격납고 닫기 → 요격기 선택 창으로 돌아온다', (await page.locator('.hg-screen').count()) === 0);
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('Esc → 선택 창 닫힘, 지휘소 유지', (await page.locator('.intercept-picker').count()) === 0 && (await flow()).mode === 'command');
await page.locator('.command-screen .alert-btn[data-contact]').first().click();
await page.locator('.command-screen .brief-go[data-brief-action="intercept"]').click();
await page.waitForSelector('.intercept-picker', { timeout: 3000 });
const chosen = await page.locator('.intercept-picker .intercept-opt').nth(1).getAttribute('data-interceptor');
await page.locator('.intercept-picker .intercept-opt').nth(1).click();
await waitMode('air');
await page.waitForFunction(() => window.__sl.app.flow.air?.state, null, { timeout: 10000 });
check('요격 → 공중전 화면 (지휘소 숨김)', (await page.locator('.air-hud, .air-root, canvas.air-canvas').count()) > 0 && (await page.locator('.command-screen:not(.hidden)').count()) === 0, interceptorsBefore);
await page.waitForTimeout(400);
await shot('6-air');
await page.evaluate(() => window.__sl.airBoss());
await page.waitForTimeout(300);
await page.evaluate(() => {
  const b = window.__sl.app.flow.air.state.boss;
  if (b) b.hp = 1;
});
await page.waitForSelector('.air-result', { timeout: 15000 });
await page.locator('.air-result .air-primary').click();
await waitMode('command');
await page.waitForSelector('.event-card', { timeout: 5000 });
// 결정 88: 결과 카드보다 먼저 지구본 그 자리에 격추 표시, 편대가 본부로 돌아온다 (이름표는 한 자씩 찍힌다)
await page.waitForFunction(() => document.querySelector('.geo-callout:not([hidden]) b')?.textContent === '격추 확인', null, { timeout: 3000 }).catch(() => {});
const airBack = await page.evaluate(() => ({
  callout: document.querySelector('.geo-callout:not([hidden]) b')?.textContent ?? null,
  lead: document.querySelector('.cmd-modal')?.style.getPropertyValue('--lead') ?? '',
  back: !!window.__sl.app.flow.command.flight,
}));
check('공중전 뒤 지구본: "격추 확인" 표시·귀환 비행·카드는 늦게(결정 88)', airBack.callout === '격추 확인' && airBack.lead === '2.6s', JSON.stringify(airBack));
const airCard = await page.locator('.event-card h2').first().textContent();
const air = await page.evaluate(() => {
  const c = window.__sl.app.flow.campaign;
  return { shot: c.ufosShotDown, crash: c.missions.filter((m) => m.origin === 'crash').length, repairing: c.interceptors.filter((i) => i.status !== 'ready').length };
});
check('격추 → 메타 반영(격추 수·추락지 작전·정비), 결과 카드', air.shot === 1 && air.crash === 1 && air.repairing >= 1 && /격추/.test(airCard), `${airCard} ${JSON.stringify(air)}`);
check('고른 기체(두 번째)가 출격·정비', await page.evaluate((id) => window.__sl.app.flow.campaign.interceptors.find((i) => i.id === id)?.status !== 'ready', chosen), chosen);
await shot('7-air-result');
await page.locator('.event-card .ev-opt[data-action="openMission"]').click();
await waitMode('base');
check('결과 카드 → 작전실에 추락지 작전', (await baseHeading('작전실')) && (await page.locator('.mission-card', { hasText: '추락' }).count()) >= 1);

// 정비 완료 알림: 멈추지 않는 소식으로 온다 (결정 74). 소식이 올 때까지 시간을 흘리며 카드는 넘긴다
await page.keyboard.press('KeyG');
await waitMode('command');
const repairNews = async () => page.evaluate(() => window.__sl.app.flow.clock.news.find((n) => n.title === '요격기 정비 완료')?.title ?? null);
for (let i = 0; i < 60 && (await repairNews()) === null; i++) {
  await clearCards(page);
  await page.evaluate(() => window.__sl.app.flow.command.advanceBy(24));
}
const repairCard = await repairNews();
const allReady = await page.evaluate(() => window.__sl.app.flow.campaign.interceptors.every((i) => i.status === 'ready'));
const repairShown = await page.locator('.command-screen .news-toast', { hasText: '요격기 정비 완료' }).count();
check('정비 끝 → "요격기 정비 완료" 소식 알림', repairCard === '요격기 정비 완료' && allReady && repairShown >= 1, `${repairCard} 알림 ${repairShown}`);
await clearCards(page); // 정비 완료와 같은 날 온 카드(비행체 탐지 등)가 남으면 아래 바로가기 버튼을 가린다

// ---------- 편대 출격 (결정 56): 첫 격추 뒤 2기 편성 → 2기 공중전 → 기체별 결과 반영, 격납고 제작 주문 ----------
const ids = await page.evaluate(() => {
  const fl = window.__sl.app.flow;
  const c = structuredClone(fl.campaign);
  c.contacts = [{ id: 'ufo_e2e', ufoClass: 'scoutLarge', bossHpFrac: 1, detectedDay: c.day, endsDay: c.day + 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout' }];
  c.pilots.forEach((p) => { p.status = 'ready'; p.restDays = 0; });
  c.materials.sample += 100;
  c.encountered = [...(c.encountered ?? []), 'ufo:scoutLarge']; // 아는 급이어야 위협이 나온다
  fl.campaign = c;
  fl.openPicker('ufo_e2e');
  return c.interceptors.map((i) => i.id);
});
await page.waitForSelector('.intercept-picker', { timeout: 3000 });
const knownText = (await page.locator('.intercept-picker').textContent()) ?? '';
check('아는 급이면 선택 창에 출격 전 위험 표시 (결정 71)', /위협 (낮음|보통|높음|매우 높음)/.test(knownText), knownText.match(/위협[^·]*/)?.[0] ?? '없음');
const wingUi = () => page.evaluate(() => ({
  title: document.querySelector('.intercept-picker h2')?.textContent,
  on: [...document.querySelectorAll('.intercept-picker .intercept-opt.is-on')].map((e) => e.dataset.interceptor),
  roles: [...document.querySelectorAll('.intercept-picker .intercept-role')].map((e) => e.textContent),
  go: document.querySelector('.intercept-picker .intercept-go')?.textContent,
}));
let w = await wingUi();
check('첫 격추 뒤 → 편대 편성 창, 2기 자동 편성', w.title === '편대 편성' && w.on.length === 2 && /2 \/ 2기/.test(w.go), JSON.stringify(w));
await page.locator('.intercept-picker .intercept-lead').nth(1).click();
w = await wingUi();
check('두 번째 기체를 편대장으로', /편대장/.test(w.roles[1]) && /동료/.test(w.roles[0]), JSON.stringify(w.roles));
await page.waitForTimeout(300);
await shot('7b-squadron');
await page.keyboard.press('KeyH');
await page.locator('.hg-screen .hg-bay.is-empty').first().click();
await page.waitForSelector('.hg-modal .hg-buy', { timeout: 3000 });
const fundsBefore = await page.evaluate(() => window.__sl.app.flow.campaign.materials.sample);
await page.locator('.hg-modal .hg-buy').first().click();
await page.waitForTimeout(100);
const order = await page.evaluate(() => ({ n: window.__sl.app.flow.campaign.interceptorOrders?.length ?? 0, funds: window.__sl.app.flow.campaign.materials.sample }));
check('격납고 → 요격기 주문 (자금 지불, 주문 표시)', order.n === 1 && order.funds < fundsBefore && (await page.locator('.hg-screen .hg-bay.is-order').count()) === 1 && (await page.locator('.hg-modal').count()) === 0, JSON.stringify({ fundsBefore, ...order }));
await shot('7c-hangar-order');
await page.keyboard.press('Escape');
await page.waitForSelector('.intercept-picker', { timeout: 3000 });
await page.locator('.intercept-picker .intercept-lead').nth(1).click();
await page.keyboard.press('Enter');
await waitMode('air');
await page.waitForFunction(() => window.__sl.app.flow.air?.state, null, { timeout: 10000 });
const craft = await page.evaluate(() => window.__sl.app.flow.air.state.craft.map((k) => k.id));
check('편대 출격 → 2기 공중전, 고른 편대장이 조종 기체', craft.length === 2 && craft[0] === ids[1] && craft[1] === ids[0], craft.join(','));
const airScreen = () => page.evaluate(() => window.__sl.app.flow.air.screen);
check('첫 편대 출격 → 멈춘 채 편대 명령 안내 셋 (19 문서 8절)', (await airScreen()) === 'brief' && (await page.locator('.air-wing-brief [data-order]').count()) === 3, await airScreen());
await page.keyboard.press('Enter');
check('안내를 확인하면 교전이 시작되고 다시 뜨지 않게 적힌다', (await airScreen()) === 'run' && (await page.evaluate(() => window.__sl.app.flow.campaign.wingBriefed)) === true);
await page.waitForTimeout(3000);
await shot('7d-squadron-air');
const sortiesBefore = await page.evaluate(() => window.__sl.app.flow.campaign.interceptors.map((i) => i.sorties));
await page.evaluate(() => window.__sl.airBoss());
await page.waitForTimeout(300);
await page.evaluate(() => {
  const st = window.__sl.app.flow.air.state;
  if (st.boss) st.boss.hp = 1;
});
await page.waitForSelector('.air-result', { timeout: 15000 });
await page.locator('.air-result .air-primary').click();
await waitMode('command');
await page.waitForSelector('.event-card', { timeout: 5000 });
const wingCard = (await page.locator('.event-card').first().textContent()) ?? '';
const wingAfter = await page.evaluate(() => window.__sl.app.flow.campaign.interceptors.map((i) => ({ name: i.name, sorties: i.sorties, status: i.status })));
check('편대 결과: 두 기체 모두 출격·정비 반영, 카드에 기체별 결과', wingAfter.every((i, n) => i.sorties === sortiesBefore[n] + 1 && i.status !== 'ready' && wingCard.includes(i.name)), JSON.stringify(wingAfter));
await shot('7e-squadron-result');
await clearCards(page);
await page.keyboard.press('Escape');
// 아래 메뉴 "격납고" → 요격기 격납고 창 (결정 47·48), 닫으면 지휘소
// 시드에 따라 다음 사건 카드(비행체 탐지 등)가 이어서 뜰 수 있다: 남은 카드는 맨 뒤 선택지로 넘긴다
for (let i = 0; i < 6 && (await page.locator('.command-screen .event-card').count()) > 0; i++) {
  await page.locator('.command-screen .event-card .ev-opt').last().click();
  await page.waitForTimeout(100);
}
const hangarNote = await page.locator('.sc-btn[data-shortcut="hangar"]').textContent();
await page.locator('.sc-btn[data-shortcut="hangar"]').click();
await page.waitForSelector('.hg-screen', { timeout: 3000 });
check('지휘소 격납고 버튼 → 전체 화면 격납고 (대기 기체 수 표시)', (await page.locator('.hg-screen .hg-bay.is-craft').count()) === 2 && /대기 \d기/.test(hangarNote), hangarNote);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('격납고 창 닫기 → 지휘소 유지', (await page.locator('.hg-screen').count()) === 0 && (await page.evaluate(() => window.__sl.app.mode)) === 'command');
await page.locator('.sc-btn[data-shortcut="ops"]').click();
await waitMode('base');

// ---------- 작전실 그림 중심: 장면 그림·브리핑·예상 적·키보드 ----------
await page.keyboard.press('Digit2');
await page.waitForTimeout(100);
const scenesReady = await page
  .waitForFunction(() => { const ps = [...document.querySelectorAll('.ops .scene-pic')]; return ps.length > 0 && ps.every((p) => p.dataset.ready === '1'); }, null, { timeout: 15000 })
  .then(() => true, () => false);
const sceneSrc = await page.evaluate(() => [...document.querySelectorAll('.ops .mission-card .scene-pic img')].map((i) => i.src));
check('작전실: 작전마다 현장 그림, 서로 다르다', scenesReady && sceneSrc.length >= 2 && new Set(sceneSrc).size === sceneSrc.length, `${sceneSrc.length}장`);
const opsBrief = await page.evaluate(() => {
  const b = document.querySelector('.ops-brief');
  const tiles = [...b.querySelectorAll('.ops-threat')];
  return {
    id: b.dataset.brief,
    hero: b.querySelector('.ops-hero .scene-pic')?.dataset.ready === '1',
    threats: tiles.length,
    // 모르는 적: 그림 없이 "?" 와 미확인 문구만
    unknownClean: tiles.filter((t) => t.classList.contains('unknown')).every((t) => !t.querySelector('canvas') && /미확인/.test(t.textContent)),
    rewards: b.querySelectorAll('.ops-reward').length,
    ignore: b.querySelector('.ops-ignore')?.textContent ?? '',
  };
});
check('작전실 브리핑: 큰 그림·예상 적·보상 그림·고르지 않으면', opsBrief.hero && opsBrief.threats > 0 && opsBrief.unknownClean && opsBrief.rewards > 0 && opsBrief.ignore.length > 6, JSON.stringify(opsBrief));
await page.locator('.mission-card').first().focus();
await page.keyboard.press('ArrowDown');
const kb = await page.evaluate(() => ({ focus: document.activeElement?.dataset.mission, brief: document.querySelector('.ops-brief')?.dataset.brief, second: document.querySelectorAll('.mission-card')[1]?.dataset.mission }));
check('작전실: 아래 방향키 → 다음 작전, 브리핑이 그 작전', kb.focus === kb.second && kb.brief === kb.second, JSON.stringify(kb));
await page.keyboard.press('Enter');
check('작전실: Enter → 그 작전을 고름', (await page.locator(`.mission-card.selected[data-mission="${kb.second}"]`).count()) === 1 && (await flow()).active === false);
await page.locator(`.mission-card.selected[data-mission="${kb.second}"]`).click(); // 풀기
await shot('ops-pictures');

// ---------- 두 번째 출격 → 일시정지 타이틀로 (철수 처리) ----------
await page.locator('.mission-card').first().click();
await page.getByRole('button', { name: '출격 준비로' }).last().click();
await page.waitForTimeout(100);
await page.locator('.launch-go').click();
await waitMode('run');
check('출격한 런 화면은 그림용 카메라를 쓰지 않는다', await page.evaluate(() => window.__sl.app.renderer.preview === null));
const dayBefore = (await flow()).day;
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
check('캠페인 일시정지 문구: 철수로 처리', /철수로 처리됩니다/.test(await page.locator('.pause-title-note').textContent()));
await page.getByRole('button', { name: '타이틀로' }).first().click();
await waitMode('title');
f = await flow();
check('런 도중 타이틀로 → 철수 처리·저장', !f.active && f.day >= dayBefore && f.saveError === null, JSON.stringify(f));

// ---------- 새로고침 → 이어하기 ----------
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.getByRole('button', { name: /이어하기/ }).click();
await waitMode('command');
f = await flow();
check('이어하기 → 지구본, 같은 캠페인', f.story === 1 && f.completed === 1, JSON.stringify(f));
await shot('8-continue');

// ---------- 패배한 캠페인 이어하기 → 패배 화면 → Esc 타이틀 (작업 C 40edc5d) ----------
const lostSaved = await page.evaluate(() => {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    const raw = localStorage.getItem(k);
    if (!raw || !raw.includes('"schemaVersion"')) continue;
    const d = JSON.parse(raw);
    if (!d.campaign?.strategy) continue;
    d.campaign.strategy.lost = true;
    localStorage.setItem(k, JSON.stringify(d));
    return true;
  }
  return false;
});
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.getByRole('button', { name: /이어하기/ }).click();
await waitMode('defeat');
check('패배한 캠페인 이어하기 → 패배 화면', lostSaved && (await page.locator('.defeat-screen:not(.hidden)').count()) === 1 && (await page.locator('.base-screen:not(.hidden):not(.defeat-screen)').count()) === 0);
await shot('9-defeat');
await page.keyboard.press('Escape');
await waitMode('title');
check('패배 화면 Esc → 타이틀', (await page.locator('.defeat-screen:not(.hidden)').count()) === 0 && (await page.locator('.title-screen:not(.hidden)').count()) === 1);

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
