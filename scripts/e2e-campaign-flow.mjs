// 캠페인 흐름 검사 (결정 74): 상황 사건 선택 → 결과, 납치 카드에서 바로 출격 준비, 귀환 보고(고르지 않은 곳), 연구 완료 카드에서 다음 연구, 월말 평가 근거.
// 실제 캠페인 흐름(?campaign)을 화면으로 조작한다. 전투는 검증 훅(completeObjective)으로 끝낸다.
// 사용법: node scripts/e2e-campaign-flow.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { cardTitle, clearCards, dismissCard, pinCampaignSeed, startNewCampaign } from './lib/campaign.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
const seed = Number(process.env.SL_SEED ?? 20261224);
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
  return ok;
}
async function finish() {
  check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
}
/** 등장 애니메이션이 끝난 모습을 찍는다 */
const shot = async (n) => {
  if (!shotDir) return;
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `${shotDir}/flow-${n}.png` });
};
const waitMode = (mode, timeout = 20000) => page.waitForFunction((m) => window.__sl.app.mode === m, mode, { timeout });
const front = () => page.evaluate(() => window.__sl.app.flow.clock.alerts[0]?.type ?? null);

/** 원하는 종류의 카드가 맨 앞에 올 때까지 시간을 흘리고, 그 전에 온 카드는 넘긴다. 넘긴 카드의 종류를 돌려준다 */
async function scanTo(type, maxDays) {
  const from = await page.evaluate(() => window.__sl.app.flow.campaign.day);
  const seen = [];
  for (;;) {
    const t = await front();
    if (t === type) return { found: true, seen };
    if (t !== null) {
      seen.push(t);
      await dismissCard(page);
      continue;
    }
    if ((await page.evaluate(() => window.__sl.app.flow.campaign.day)) - from >= maxDays) return { found: false, seen };
    await page.evaluate(() => {
      const f = window.__sl.app.flow;
      for (let i = 0; i < 10 && f.clock.alerts.length === 0; i++) f.command.advanceBy(24);
    });
  }
}

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await pinCampaignSeed(page, seed);
await startNewCampaign(page);

// ---------- 납치: 카드에서 바로 출격 준비 → 귀환 보고 ----------
const abd = await scanTo('abduction', 12);
if (!check('납치 사건 카드', abd.found, abd.seen.join(' '))) await finish();
const picks = page.locator('.event-card .ev-mission .ev-pick');
check('납치 카드: 지역 세 곳에 출격 준비 버튼, 기지 사람의 말', (await picks.count()) === 3 && (await page.locator('.event-card .ev-voice').count()) === 1);
const rewards = await page.locator('.event-card .ev-mission .rewards').allTextContents();
check('세 곳의 보상이 서로 다르다', new Set(rewards).size === 3, rewards.join(' / '));
await shot('1-abduction');
const chosen = await picks.first().getAttribute('data-pick');
await picks.first().click();
await waitMode('base');
check('카드에서 고른 작전으로 출격 준비', (await page.evaluate(() => window.__sl.app.flow.base.uiState?.missionId)) === chosen, chosen);
await page.locator('.launch-go').click();
await waitMode('run');
const left = await page.evaluate(() => window.__sl.app.flow.campaign.activeMission.leftBehind?.length ?? 0);
check('포기한 두 곳을 기록', left === 2, String(left));
const done = await page.evaluate(() => {
  const r = window.__sl.completeObjective();
  if (r.ok) {
    window.__sl.tank();
    window.__sl.toExtraction();
  }
  return r;
});
if (!check('작전 목표 달성', done.ok, JSON.stringify(done.objective))) await finish();
await waitMode('debrief');
// 귀환하면 지구본이 바로 열리고, 읽지 않은 보고가 안내문을 거치지 않고 카드로 뜬다 (결정 93)
await page.getByRole('button', { name: '본부로 복귀' }).click();
await waitMode('command');
check('귀환 → 지구본에 보고 카드가 바로 떠 있다', (await page.locator('.event-card').count()) === 1 && (await page.locator('.base-screen:not(.hidden):not(.debrief-screen)').count()) === 0);
await shot('2-globe-report');
const back = await scanTo('missionAftermath', 0);
if (!check('지휘소에 귀환 보고 카드', back.found, back.seen.join(' '))) await finish();
const news = await page.locator('.event-card .ev-news-item').count();
const rises = await page.locator('.event-card .ev-news-item.tone-bad .ev-shift.up').count();
check('다녀온 곳 1 + 고르지 않은 곳 2, 오른 공포가 보인다', news === 3 && rises >= 2, `${news} ${rises}`);
await shot('3-aftermath');
await clearCards(page);

// ---------- 상황 사건 ----------
const inc = await scanTo('incident', 20);
if (!check('상황 사건 카드', inc.found, inc.seen.join(' '))) await finish();
const title = await cardTitle(page);
const opts = page.locator('.event-card .ev-opt');
const hints = await page.locator('.event-card .ev-opt-note').allTextContents();
check('선택마다 대가 안내, 기본(Enter) 선택 없음', (await opts.count()) >= 2 && hints.length === (await opts.count()) && (await page.locator('.event-card .ev-opt.primary').count()) === 0, `${title}: ${hints.join(' | ')}`);
await shot('4-incident');
await page.keyboard.press('Enter');
check('Enter 로는 정해지지 않는다', (await front()) === 'incident');
// 답하지 않은 채 새로고침해도 이어하기에서 다시 묻는다
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.getByRole('button', { name: /이어하기/ }).click();
await waitMode('command');
const again = await scanTo('incident', 0);
check('새로고침 → 이어하기에도 같은 사건이 기다린다', again.found && (await cardTitle(page)) === title, String(await cardTitle(page)));
const enabled = page.locator('.event-card .ev-opt:enabled').first();
const label = await enabled.textContent();
await enabled.click();
await page.waitForFunction(() => window.__sl.app.flow.clock.alerts[0]?.type === 'incidentResult');
check('고르면 결과 카드로 바뀐다', (await page.locator('.event-card .ev-news-item').count()) === 1 && (await page.locator('.event-card').innerText()).includes(label), label);
check('사건이 끝났다 (저장 상태)', await page.evaluate(() => window.__sl.app.flow.campaign.strategy.incidents.pending === null));
await shot('5-incident-result');
await clearCards(page);

// ---------- 연구 완료 → 카드에서 다음 연구 ----------
const started = await page.evaluate(() => {
  const f = window.__sl.app.flow;
  const c = f.campaign;
  for (const k of Object.keys(c.materials)) c.materials[k] = Math.max(c.materials[k], 500);
  c.stores.fragment = Math.max(c.stores.fragment ?? 0, 50);
  c.stores['artifact:energy-sample'] = Math.max(c.stores['artifact:energy-sample'] ?? 0, 1);
  for (const r of c.strategy.regions) r.panic = Math.min(r.panic, 2); // 월말까지 협약이 무너지지 않게
  f.toBase('lab');
  return true;
});
await page.locator('.research-row .research-go button:enabled').first().click();
await page.evaluate(() => (window.__sl.app.flow.campaign.research.queue = []));
await page.evaluate(() => window.__sl.app.flow.toCommand());
const res = await scanTo('researchDone', 25);
if (!check('연구 완료 카드', started && res.found, res.seen.join(' '))) await finish();
check('보고 글과 연구 책임의 말', (await page.locator('.event-card .ev-research-text p').count()) >= 1 && /연구 책임/.test(await page.locator('.event-card .ev-voice').innerText()));
const next = page.locator('.event-card .ev-picks .ev-pick');
check('다음 연구를 바로 고를 수 있다', (await next.count()) >= 1);
await shot('6-research');
const nextId = await next.first().getAttribute('data-pick');
await next.first().click();
await page.waitForFunction((id) => window.__sl.app.flow.campaign.research.active === id, nextId);
check('카드에서 연구 시작 → 지금 연구 표시', /지금 연구/.test(await page.locator('.event-card .ev-status').innerText()) && (await next.count()) === 0, nextId);
await clearCards(page);

// ---------- 멈추지 않는 소식과 묶음 카드 ----------
// 굴착 하나만 내일 끝나게 해 두고 하루를 흘린다. 같은 날 다른 사건이 겹치면 카드를 넘기고 다음 날 다시 본다
let quiet = null;
for (let i = 0; i < 10 && !quiet?.ok; i++) {
  await clearCards(page);
  quiet = await page.evaluate(() => {
    const f = window.__sl.app.flow;
    const c = structuredClone(f.campaign);
    const cell = c.base.cells.find((x) => !x.excavated);
    c.base.jobs = [{ id: 9001, kind: 'excavate', floor: cell.floor, col: cell.col, days: 5, daysLeft: 1, active: true, paid: { funds: 0, items: {} } }];
    f.campaign = c;
    f.clock.running = true;
    const day = c.day;
    f.command.advanceBy(24);
    const n = f.clock.news[0];
    return { ok: f.clock.alerts.length === 0 && f.clock.running && f.campaign.day === day + 1 && n?.type === 'excavationDone', running: f.clock.running, alerts: f.clock.alerts.length, news: n?.title };
  });
}
check('굴착 완료는 감시를 멈추지 않는다', quiet.ok, JSON.stringify(quiet));
const toast = page.locator('.command-screen .news-toast', { hasText: '굴착 완료' });
check('위쪽에 소식 알림이 뜬다', (await toast.count()) >= 1);
await page.evaluate(() => (window.__sl.app.flow.clock.running = false));
check('지구본 아래 진행 띠에 끝난 굴착이 뜬다', (await page.locator('.pstrip .pchip.is-done').count()) >= 1, await page.locator('.pstrip-open').innerText());
await shot('8-news-toast');
await page.locator('[data-list-tab="news"]').click();
const rows = page.locator('.news-list .news-btn');
const tabH = await page.locator('[data-list-tab] > span').evaluateAll((ns) => ns.map((n) => n.getClientRects().length));
const fits = () =>
  page.evaluate(() => {
    const strip = document.querySelector('.list-tabs');
    const box = strip.getBoundingClientRect();
    return strip.scrollWidth <= strip.clientWidth && [...strip.children].every((n) => n.scrollWidth <= n.clientWidth && n.clientHeight < 48 && n.getBoundingClientRect().right <= box.right + 1);
  });
const tabFits = [];
for (const [w, h] of [[1280, 720], [1366, 768]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(100);
  tabFits.push(await fits());
}
check('목록 탭 네 개의 이름이 한 줄이고 칸을 넘지 않는다 (1280·1366)', tabH.join() === '1,1,1,1' && tabFits.every(Boolean), JSON.stringify([tabH, tabFits]));
check("왼쪽 '소식'에 남는다", (await rows.count()) >= 1 && /굴착 완료/.test(await rows.first().innerText()), (await rows.first().innerText()).replace(/\s+/g, ' '));
await shot('9-news-list');
await page.locator('[data-list-tab="ops"]').click();
check('읽은 소식은 수에서 빠진다', (await page.locator('[data-list-tab="news"] .count').innerText()) === '0');
await toast.first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
check('알림은 잠시 뒤 사라진다', (await toast.count()) === 0);

// ---------- 진행 상황 화면 (결정 118): 끝나는 순서, 놀고 있는 자리, 서둘러 끝내기 ----------
await page.evaluate(() => {
  const f = window.__sl.app.flow;
  const c = structuredClone(f.campaign);
  const [a, b] = c.base.cells.filter((x) => !x.excavated);
  c.base.jobs = [
    { id: 9002, kind: 'excavate', floor: b.floor, col: b.col, days: 4, daysLeft: 4, active: true, paid: { funds: 0, items: {} } },
    { id: 9003, kind: 'excavate', floor: a.floor, col: a.col, days: 2, daysLeft: 2, active: true, paid: { funds: 0, items: {} } },
  ];
  c.materials.sample = 200;
  f.campaign = c;
});
await page.locator('.pstrip-open').click();
const pg = page.locator('.pg-screen');
const digs = pg.locator('.pg-row.kind-dig');
const digDays = await digs.locator('.pg-left').allInnerTexts();
check('진행 상황: 먼저 끝나는 일이 위에 있다', digDays.join() === '2일,4일', digDays.join());
check('진행 상황: 막 끝난 일이 보인다', (await pg.locator('.pg-fin').count()) >= 1);
const rushBtn = digs.first().locator('.rush-btn');
const rushSays = await rushBtn.innerText();
const [, cost, after] = /자금 (\d+)[^]*남는 양 (\d+)/.exec(rushSays) ?? [];
check('서두르기 단추에 값과 남는 양이 먼저 보인다', Number(cost) > 0 && Number(cost) + Number(after) === 200, rushSays.replace(/\s+/g, ' '));
await shot('10-progress');
await rushBtn.click();
const rushed = await page.evaluate(() => ({ funds: window.__sl.app.flow.campaign.materials.sample, jobs: window.__sl.app.flow.campaign.base.jobs.map((j) => j.id) }));
check('누르면 값만큼 내고 바로 끝난다', rushed.funds === Number(after) && rushed.jobs.join() === '9002', JSON.stringify(rushed));
await page.keyboard.press('Escape');
check('Esc → 지구본으로', !(await pg.isVisible()) && (await page.locator('.command-screen').isVisible()));
await page.keyboard.press('p');
await digs.first().locator('.pg-row-main').click();
await page.waitForTimeout(300);
check('일을 누르면 그 화면(기지 건설)으로 간다', (await page.locator('.nav-item.active').getAttribute('data-tab')) === 'hub' && !(await pg.isVisible()));
await page.locator('.nav-item').first().click();
await page.waitForTimeout(300);
await clearCards(page);
await page.evaluate(() => {
  const f = window.__sl.app.flow;
  const c = structuredClone(f.campaign);
  const cells = c.base.cells.filter((x) => x.excavated && !x.facility).slice(0, 1).concat(c.base.cells.filter((x) => !x.excavated).slice(0, 1));
  c.base.jobs = cells.map((x, i) => {
    x.excavated = true;
    return { id: 9100 + i, kind: 'build', floor: x.floor, col: x.col, facility: i === 0 ? 'workshop' : 'lab', days: 5, daysLeft: 1, active: true, paid: { funds: 0, items: {} } };
  });
  f.campaign = c;
});
const baseRep = await scanTo('baseReport', 2);
check('같은 날 끝난 기지 일은 한 장', baseRep.found && (await page.locator('.event-card .ev-lines li').count()) === 2, baseRep.seen.join(' '));
if (baseRep.found) await shot('10-base-report');
await clearCards(page);

// ---------- 월말 평가 ----------
const rep = await scanTo('monthlyReport', 40);
if (!check('월말 평가 카드', rep.found, rep.seen.join(' '))) await finish();
check('평가 근거(막아 낸 일·깎은 일)와 연락관의 말', (await page.locator('.report-deeds .deeds').count()) >= 2 && (await page.locator('.report-comment').count()) === 1, (await page.locator('.report-deeds').innerText()).replace(/\s+/g, ' '));
await shot('7-report');

// 작은 화면에서 카드가 화면을 벗어나지 않는다
await page.setViewportSize({ width: 1024, height: 640 });
const box = await page.locator('.event-card').boundingBox();
check('1024×640 에서도 카드가 화면 안', box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1024 && box.y + box.height <= 640, JSON.stringify(box));
await finish();
