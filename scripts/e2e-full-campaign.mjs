// 캠페인 완주 회귀 검사: 새 캠페인에서 스토리 작전을 차례로 끝내며 마지막 챕터(와 엔딩)까지 간다.
// 챕터마다: 관문(연구·시설·제작) 충족 → 작전실 → 출격 → 목표 달성 → 수송기 귀환 → 디브리핑 → 저장
//          → 새로고침 → 이어하기 → 저장이 그대로인지 확인 → 다음 챕터.
//
// 검사하는 것: 화면 연결, 관문이 실제 규칙(연구·건설·제작·날짜 진행)으로 열리는지, 저장·이어하기로 진행이 유지되는지.
// 검사하지 않는 것: 전투 난이도와 경제 밸런스. 그래서 분대는 무적으로 하고, 기본 재료와 지역 공포는 검증 훅으로 채운다.
// 스토리 노획물(artifact:*)은 절대 채워 주지 않는다. 모자라서 진행이 막히면 그것이 찾아야 할 버그다.
//
// E2E 전용 빌드의 검증 훅(window.__sl)만 쓴다. 공개 빌드에는 이 훅이 없다 (smoke.mjs 가 확인).
// 사용법: node scripts/e2e-full-campaign.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { clearCards, pinCampaignSeed, scanUntilCard, startNewCampaign } from './lib/campaign.mjs';
import { clickMarker } from './lib/map.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/survivors-lab/';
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
  return ok;
}
/** 담당 세션에 알린 버그를 우회할 때 남긴다. 통과로 숨기지 않고 CI 화면에도 경고로 띄운다 */
const known = [];
function knownIssue(text) {
  known.push(text);
  console.log(`알려진 문제  ${text}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=완주 검사가 우회한 버그::${text}`);
}
/** 진행이 막히면 뒤 단계는 의미가 없으므로 여기서 끝낸다 */
async function finish() {
  check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failed ? `\n실패 ${failed}건` : `\n모두 통과${known.length ? ` (알려진 문제 ${known.length}건을 우회함)` : ''}`);
  process.exit(failed ? 1 : 0);
}
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/full-${n}.png` });
const waitMode = (mode, timeout = 20000) => page.waitForFunction((m) => window.__sl.app.mode === m, mode, { timeout });
const summary = () =>
  page.evaluate(() => {
    const c = window.__sl.app.flow.campaign;
    return { story: c.storyProgress, day: c.day, roster: c.roster.length, flown: c.missionsFlown, research: c.research.done.length, active: !!c.activeMission, stores: c.stores, inventory: c.inventory, lost: !!c.strategy.lost };
  });

// ───────── 관문 ─────────

/** 기본 재료와 지역 공포만 채운다. 스토리 노획물·포로·유해는 채우지 않는다 */
const topUp = () =>
  page.evaluate(() => {
    const c = window.__sl.app.flow.campaign;
    for (const k of Object.keys(c.materials)) c.materials[k] = Math.max(c.materials[k], 2000);
    for (const k of ['fragment', 'rare']) c.stores[k] = Math.max(c.stores[k] ?? 0, 200);
    for (const r of c.strategy.regions) if (!r.left) r.panic = 0; // 납치·테러를 무시해도 협약이 무너지지 않게 한다
  });

/** 지구 상황판에서 하루를 흘리고 사건 카드를 모두 넘긴다 */
async function passDays(days) {
  await topUp();
  await page.evaluate(() => window.__sl.app.flow.toCommand());
  const until = (await summary()).day + days;
  for (;;) {
    await clearCards(page);
    if ((await summary()).day >= until) break;
    await page.evaluate((limit) => {
      const f = window.__sl.app.flow;
      while (f.clock.alerts.length === 0 && f.campaign.day < limit) f.command.advanceBy(24);
    }, until);
  }
}

/** 기지 화면의 연구 목록에서 id 를 시작한다. 선행 연구가 있으면 false (다음 차례에 다시 온다) */
async function startResearch(id) {
  await page.evaluate(() => window.__sl.app.flow.toBase('lab'));
  const go = page.locator(`.research-row[data-research="${id}"] .research-go button`);
  if ((await go.count()) === 0 || !(await go.isEnabled())) return false;
  await go.click();
  return page.evaluate((r) => window.__sl.app.flow.campaign.research.active === r || window.__sl.app.flow.campaign.research.queue.includes(r) || window.__sl.app.flow.campaign.research.done.includes(r), id);
}

/**
 * 시설 착공. 기지 건설 화면이 부르는 것과 같은 행동(baseBuild)을 쓴다. 칸이 없으면 굴착하고, 전력이 모자라면 발전실을 먼저 짓는다.
 * 돌려주는 값은 이번에 새로 시작한 일 (없으면 null)
 */
const startFacility = (id) =>
  page.evaluate((facility) => {
    const f = window.__sl.app.flow;
    f.toBase('hub');
    const act = f.base.actions.baseBuild;
    const base = () => f.campaign.base;
    const jobs = () => base().jobs.length;
    if (base().jobs.some((j) => j.kind === 'build' && j.facility === facility)) return '공사 중';
    const tryOn = (kind) => {
      for (const c of base().cells) {
        if (!c.excavated || c.facility) continue;
        const n = jobs();
        act.build(c.floor, c.col, kind);
        if (jobs() > n) return `${kind} 착공 (${c.floor}층 ${c.col}열)`;
      }
      return null;
    };
    const digging = base().jobs.some((j) => j.kind === 'excavate');
    const done = tryOn(facility);
    if (done) return done;
    if (!base().jobs.some((j) => j.kind === 'build' && j.facility === 'power')) {
      const power = tryOn('power');
      if (power) return power;
    }
    if (digging) return '굴착 중';
    for (const c of base().cells) {
      if (c.excavated) continue;
      const n = jobs();
      act.excavate(c.floor, c.col);
      if (jobs() > n) return `굴착 (${c.floor}층 ${c.col}열)`;
    }
    return base().jobs.length > 0 ? '공사 대기' : null;
  }, id);

async function craftItem(id) {
  await page.evaluate(() => window.__sl.app.flow.toBase('engineering'));
  const go = page.locator(`.craft-row[data-craft="${id}"] button`);
  if ((await go.count()) === 0 || !(await go.first().isEnabled())) return false;
  await go.first().click();
  return true;
}

/** 다음 스토리 작전의 관문 상태 (기지 화면의 "다음 단계" 안내와 같은 값) */
const nextStory = () => page.evaluate(() => window.__sl.nextStory());

/** 연구 id 와 아직 끝나지 않은 선행 연구 (깊이 우선, 먼저 할 것부터) */
const researchChain = (id) => page.evaluate((r) => window.__sl.researchChain(r), id);

/**
 * 비행체를 하나 격추한다 (챕터 2 관문). 탐지될 때까지 날을 보내고, 지도의 비행체 → 브리핑 → 요격기 선택 → 공중전 순으로 화면을 누른다.
 * 공중전은 훅으로 기체를 무적으로 하고 모선 HP 를 1 남긴다. 마지막 한 발과 격추 판정은 실제 시뮬레이션이 한다
 */
async function shootDownUfo(maxTries = 6) {
  const shots = () => page.evaluate(() => window.__sl.app.flow.campaign.ufosShotDown);
  const from = await shots();
  for (let i = 0; i < maxTries && (await shots()) === from; i++) {
    await topUp();
    await page.evaluate(() => window.__sl.app.flow.toCommand());
    await clearCards(page);
    if ((await page.locator('.command-screen .geo-ufo[data-contact]').count()) === 0) {
      const found = await scanUntilCard(page, /비행체 탐지|사냥선 탐지/, 60);
      await clearCards(page);
      if (!found.found) return false;
    }
    await clickMarker(page, '.geo-ufo[data-contact]');
    const go = page.locator('.command-screen .brief-go[data-brief-action="intercept"]');
    if (!(await go.isEnabled())) {
      await passDays(1); // 그 권역에 뜰 수 있는 요격기가 없다
      continue;
    }
    await go.click();
    await page.locator('.intercept-picker .intercept-opt:enabled').first().click();
    await waitMode('air');
    await page.waitForFunction(() => window.__sl.app.flow.air?.state, null, { timeout: 10000 });
    await page.evaluate(() => {
      window.__sl.airBoss();
      window.__sl.app.flow.air.state.boss.hp = 1;
    });
    await page.locator('.air-result .air-primary').click({ timeout: 30000 });
    await waitMode('command');
    await clearCards(page);
  }
  return (await shots()) > from;
}

/** 관문이 열릴 때까지 실제 규칙으로 연구·건설·제작을 진행한다. 막히면 이유를 돌려준다 */
async function openGate(maxDays = 200) {
  const from = (await summary()).day;
  let idle = 0;
  for (;;) {
    const n = await nextStory();
    if (n.gate.met) return { ok: true, days: (await summary()).day - from };
    if ((await summary()).day - from > maxDays || idle >= 3) return { ok: false, days: (await summary()).day - from, missing: n.gate, stores: (await summary()).stores };
    await topUp();
    const did = [];
    const active = await page.evaluate(() => window.__sl.app.flow.campaign.research.active);
    if (active) did.push(`연구 중 ${active}`);
    else {
      for (const id of n.gate.missingResearch) {
        for (const r of await researchChain(id)) if (did.length === 0 && (await startResearch(r))) did.push(`연구 ${r}`);
      }
    }
    for (const id of n.gate.missingFacilities) {
      const r = await startFacility(id);
      if (r) did.push(r);
    }
    for (const id of Object.keys(n.gate.missingItems)) if (await craftItem(id)) did.push(`제작 ${id}`);
    if (n.gate.missingStrategy?.length && (await shootDownUfo())) did.push('비행체 격추');
    // 할 수 있는 일이 하나도 없는 채로 며칠이 지나면 막힌 것이다
    idle = did.length === 0 ? idle + 1 : 0;
    await passDays(2);
  }
}

// ───────── 작전 ─────────

/** 스토리가 아닌 작전을 하나 골라 출격했다가 일시정지 메뉴로 철수한다 (플레이어가 할 수 있는 조작만) */
async function flyOtherMission() {
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.__sl.app.flow.toBase('ops'));
    if ((await page.locator('.mission-card:not(.story)').count()) > 0) break;
    await passDays(5);
  }
  await page.locator('.mission-card:not(.story)').first().click();
  await page.getByRole('button', { name: '출격 준비로' }).last().click();
  await page.locator('.launch-go').click();
  await waitMode('run');
  await page.keyboard.press('Escape');
  await waitMode('paused');
  await page.getByRole('button', { name: '타이틀로' }).first().click();
  await waitMode('title');
  await page.getByRole('button', { name: /이어하기/ }).click();
  await waitMode('base');
}

/** 검증 훅으로 목표를 달성하고(판정은 실제 시뮬레이션) 수송기로 귀환한다 */
async function completeObjective() {
  const r = await page.evaluate(() => window.__sl.completeObjective());
  if (r.ok) await page.evaluate(() => (window.__sl.tank(), window.__sl.toExtraction()));
  return r;
}

// ───────── 시작 ─────────
const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await pinCampaignSeed(page, seed);
await startNewCampaign(page);
await waitMode('base');
check('새 캠페인 시작', (await summary()).story === 0);

let reachedEnd = false;
for (;;) {
  const next = await nextStory();
  if (next === null) {
    reachedEnd = true;
    break;
  }
  const label = `챕터 ${next.number}`;
  if (!next.playable) {
    // 아직 만들지 않은 챕터: 관문이 열려도 작전실에 나오지 않아야 한다
    await page.evaluate(() => window.__sl.app.flow.toBase('ops'));
    check(`${label} 는 아직 없음 → 스토리 작전 카드가 나오지 않음`, (await page.locator('.mission-card.story').count()) === 0);
    console.log(`알림  챕터 ${next.number}~7 이 아직 없어 엔딩까지는 검사하지 못했다 (챕터 ${next.number - 1}까지 확인)`);
    break;
  }

  const gate = await openGate();
  if (!check(`${label} 관문 열림 (연구·시설·제작을 실제 규칙으로)`, gate.ok, gate.ok ? `${gate.days}일` : JSON.stringify(gate))) await finish();

  await page.evaluate(() => window.__sl.app.flow.toBase('ops'));
  const story = page.locator('.mission-card.story');
  if ((await story.count()) === 0) {
    knownIssue(`${label}: 관문이 열렸는데 스토리 작전이 작전실에 없음 → 다른 작전을 다녀온 뒤 다시 확인 (refreshMissions 가 날짜 진행 뒤에 불리지 않음)`);
    await flyOtherMission();
    await page.evaluate(() => window.__sl.app.flow.toBase('ops'));
  }
  if (!check(`${label} 작전실에 스토리 작전`, (await story.count()) === 1)) await finish();
  await story.click();
  await page.getByRole('button', { name: '출격 준비로' }).last().click();
  await page.locator('.launch-go').click();
  await waitMode('run');
  const run = await page.evaluate(() => ({ chapter: window.__sl.app.state.chapter.number, squad: window.__sl.app.state.squad.length, active: !!window.__sl.app.flow.campaign.activeMission }));
  check(`${label} 출격 (분대 ${run.squad}명)`, run.chapter === next.number && run.squad >= 4 && run.active, JSON.stringify(run));

  const done = await completeObjective();
  if (!check(`${label} 목표 달성 → 수송기 호출`, done.ok, `${Math.round(done.time)}초 ${JSON.stringify(done.objective)}`)) await finish();
  await waitMode('debrief');
  const after = await summary();
  await shot(`${next.number}-debrief`);
  if (!check(`${label} 성공 → 디브리핑·스토리 진행`, after.story === next.number && !after.active && /작전 성공/.test(await page.locator('body').textContent()), JSON.stringify({ story: after.story }))) await finish();
  await page.getByRole('button', { name: '기지로 복귀' }).click();
  await page.waitForFunction(() => window.__sl.app.mode !== 'debrief');
  const mode = await page.evaluate(() => window.__sl.app.mode);
  if (next.number === 7) {
    const text = await page.locator('body').innerText();
    check('마지막 디브리핑 다음에 엔딩 화면', mode === 'ending' && /침공 종식/.test(text), `${mode} ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
    await shot('ending');
  } else check(`${label} 뒤에는 엔딩이 나오지 않음`, mode !== 'ending', mode);

  // 저장 → 새로고침 → 이어하기: 진행이 그대로여야 한다
  const before = await summary();
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.getByRole('button', { name: /이어하기/ }).click();
  await waitMode('base');
  const loaded = await summary();
  check(`${label} 뒤 저장 → 새로고침 → 이어하기: 진행·날짜·재고 유지`, JSON.stringify(loaded) === JSON.stringify(before), JSON.stringify(loaded) === JSON.stringify(before) ? `${loaded.day}일, 연구 ${loaded.research}건` : `${JSON.stringify(before)} → ${JSON.stringify(loaded)}`);
}

if (reachedEnd) {
  const s = await summary();
  check('모든 스토리 작전 완료 (7 / 7), 캠페인은 패배하지 않음', s.story === 7 && !s.lost);
  check('기지에 스토리 7 / 7 표시', /스토리 7 \/ 7/.test(await page.locator('body').innerText()));
  await page.evaluate(() => window.__sl.app.flow.toBase('ops'));
  check('끝난 뒤 스토리 작전이 더 나오지 않음', (await page.locator('.mission-card.story').count()) === 0);
}
await finish();
