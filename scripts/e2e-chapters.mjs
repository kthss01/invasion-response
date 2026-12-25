// 작전(챕터) 흐름 E2E: 타이틀 → 작전 선택 → 브리핑 → 런(목표 HUD·무전) → 디브리핑 → 다음 작전 → 재도전 → 마지막 작전.
// E2E 전용 빌드(vite build --mode e2e)에서 검증 훅으로 시간을 앞당긴다. 기본 흐름(e2e.mjs)과 분리해 둔다.
// 사용법: node scripts/e2e-chapters.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
/** 작전 수 (src/content/chapters.ts CHAPTERS). 작전을 늘리면 여기와 아래 '마지막 작전' 절을 함께 고친다 */
const OPERATIONS = 7;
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/chapters-${n}.png` });
const snap = () => page.evaluate(() => window.__sl.snapshot());
const heading = (name) => page.getByRole('heading', { name }).isVisible();
const goalText = () => page.locator('.op-objective-text').textContent();
/** 목표 문구가 바뀔 때까지 기다린 뒤 읽는다 (바쁘면 화면 갱신이 늦다). 끝내 안 바뀌면 지금 문구를 돌려줘 check 가 실패한다 */
const goalAfter = async (re) => {
  await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.op-objective-text')?.textContent ?? ''), re.source, { timeout: 5000 }).catch(() => {});
  return goalText();
};
const waitMode = (mode, timeout = 10000) => page.waitForFunction((m) => window.__sl.app.mode === m, mode, { timeout });

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);

// ---------- 타이틀 → 작전 선택 ----------
check('타이틀에 작전 선택 버튼', await page.getByRole('button', { name: /작전 선택/ }).isVisible());
await page.keyboard.press('KeyC');
await page.waitForTimeout(150);
check('작전 선택 화면', (await snap()).mode === 'select' && (await heading('작전 선택')) && (await page.locator('.op-card').count()) === OPERATIONS); // 챕터 1~7 (작업 04)
await shot('1-select');
// 화면이 작아도 '뒤로' 버튼이 스크롤 없이 온전히 보인다
const backCut = [];
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 800], [1024, 600], [390, 700]]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(80);
  const cut = await page.evaluate(() => {
    const panel = document.querySelector('.op-select');
    const btn = [...panel.querySelectorAll('.buttons button')].at(-1).getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const top = document.elementFromPoint(btn.x + btn.width / 2, btn.y + btn.height / 2);
    const bar = panel.querySelector('.buttons').getBoundingClientRect();
    const lastCard = [...panel.querySelectorAll('.op-card')].at(-1).getBoundingClientRect();
    // 스크롤이 없는 화면에서는 카드도 가리지 않아야 하고, 버튼 줄은 창 바닥에 붙어야 한다
    if (panel.scrollHeight <= panel.clientHeight && lastCard.bottom > bar.top) return true;
    if (box.bottom - bar.bottom > 3) return true;
    return btn.top < box.top || btn.bottom > Math.min(box.bottom, innerHeight) || !top?.closest('.op-select .buttons');
  });
  if (cut) backCut.push(`${width}x${height}`);
  await shot(`1-select-${width}`);
}
await page.setViewportSize({ width: 1280, height: 800 });
check('작전 선택: 화면 크기 5종에서 뒤로 버튼이 잘리거나 카드를 가리지 않음', backCut.length === 0, backCut.join(', '));
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('작전 선택 → Esc → 타이틀', (await snap()).mode === 'title');
await page.getByRole('button', { name: /작전 선택/ }).click();
await page.waitForTimeout(100);

// ---------- 작전 2 브리핑 → 런 ----------
await page.locator('.op-card').nth(1).click();
await page.waitForTimeout(150);
check('작전 2 브리핑', (await snap()).mode === 'briefing' && (await heading('추락 지점')));
await shot('2-briefing');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
let s = await snap();
check('작전 2 개시', s.mode === 'run' && s.chapter === 'ch2-crash-site' && (await page.evaluate(() => window.__sl.app.campaignRun)), JSON.stringify(s.objective));
check('목표 HUD 한 줄', /조각 회수 0 \/ 5/.test(await goalText()));
check('무전 배너 표시', await page.locator('.op-radio:not(.hidden)').isVisible());
check('기본 배너·화면과 겹치지 않음', (await page.locator('.banner:not(.hidden)').count()) === 0 && (await page.locator('.screen:not(.hidden)').count()) === 0);
check('보스 없는 작전의 타이머 문구', /제한 시간/.test(await page.locator('.timer .sub').textContent()));

// 원거리 개체 등장 구간까지 진행하며 조준·발사를 모두 센다.
// 마지막 몇 초만 보면 막 나온 사수가 아직 사거리(420) 밖이라 0발일 수 있다(시드 200개 중 5개). 처음부터 세면 모든 시드에서 18발 이상이다
const ranged = await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  sl.tank();
  const aimed = new Set();
  const shots = new Set();
  let firstShot = null;
  for (let i = 0; i < 130 * 60 && st.phase !== 'ended'; i++) {
    sl.fastForwardAuto(1 / 60);
    for (const e of st.enemies) if (e.ranged?.mode === 'aim') aimed.add(e.id);
    for (const shot of st.enemyShots) shots.add(shot);
    if (firstShot === null && shots.size > 0) firstShot = Math.round(st.time * 10) / 10;
  }
  return { time: Math.round(st.time), aimed: aimed.size, shots: shots.size, firstShot };
});
await page.waitForTimeout(300);
check('원거리 사격 개체가 조준 후 적 탄을 쏜다 (130초 동안 10발 이상)', ranged.aimed > 0 && ranged.shots >= 10, JSON.stringify(ranged));
await shot('3-recover');

// 잔해 회수 → 후송
await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  for (const d of st.objective.debris) {
    window.__sl.moveSquad(d.x, d.y);
    sl.fastForwardAuto(1 / 60);
  }
});
const waiting = await goalAfter(/수송기 도착 대기/);
// 수송기 도착 시각(2:30)까지 앞당긴다
await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  sl.fastForwardAuto(st.objective.extractionOpenTick / 60 - st.time + 0.1);
});
const leaving = await goalAfter(/후송 지점으로 이동|착륙 지점|탑승/);
check('조각 회수 → 수송기 대기 → 후송 목표', /수송기 도착 대기/.test(waiting) && /후송 지점으로 이동|착륙 지점|탑승/.test(leaving), `${waiting} → ${leaving}`);
await page.evaluate(() => {
  window.__sl.toExtraction(); // 수송기 착륙 → 착륙 지점(회수 목표의 후송 지점) 탑승 → 이륙 (12.1)
});
await waitMode('result');
await page.waitForTimeout(200);
s = await snap();
check('작전 2 성공 디브리핑', s.outcome?.reason === 'extracted' && (await heading('작전 성공')) && (await page.getByRole('button', { name: /다음 작전/ }).isVisible()));
check('기본 결과 화면은 숨김', !(await heading('임무 성공')));
await shot('4-debrief');

// ---------- 다음 작전(3) ----------
await page.keyboard.press('KeyN');
await page.waitForTimeout(150);
check('다음 작전 → 작전 3 브리핑', (await snap()).mode === 'briefing' && (await heading('사냥')));
await page.getByRole('button', { name: /작전 개시/ }).click();
await page.waitForTimeout(300);
const cap = await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  window.__sl.tank();
  sl.fastForwardAuto(61);
  const t = st.objective.target;
  return { spawned: !!t, shield: t?.elite?.shield ?? 0 };
});
check('엘리트 등장·보호막', cap.spawned && cap.shield > 0, JSON.stringify(cap));
const capGoal = await goalAfter(/무력화/);
check('목표 HUD: 무력화', /무력화/.test(capGoal), capGoal);
await shot('5-capture');
const sup = await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  const t = st.objective.target;
  // 실제 무기로 제압되도록: 다른 적 제거, 보호막 0·재생 끔, HP 는 임계값 바로 위, 사거리 안에 배치
  for (const e of st.enemies) if (e !== t) e.alive = false;
  t.elite.shield = 0;
  t.elite.regenDelay = 1e9;
  t.hp = t.captureHp + 1;
  t.x = st.player.x + 120;
  t.y = st.player.y;
  for (let i = 0; i < 600 && !t.suppressed; i++) sl.fastForwardAuto(1 / 60);
  return { suppressed: t.suppressed, alive: t.alive };
});
check('제압(처치 아님)', sup.suppressed && sup.alive, JSON.stringify(sup));
// 제압 위치와 무관하게 확보 반경 안에 들어가 6초 머문다 (제압된 대상은 움직이지 않음)
await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  window.__sl.moveSquad(st.objective.target.x + 20, st.objective.target.y);
  sl.fastForwardAuto(6);
});
// 확보하면 후송 지점이 열린다 → 탈출해야 성공
check('작전 3 확보 후 후송 지점 개방', await page.evaluate(() => window.__sl.app.state.objective.captured && window.__sl.app.state.extraction !== null && window.__sl.app.mode === 'run'));
await page.evaluate(() => {
  window.__sl.toExtraction();
  window.__sl.fastForwardAuto(1 / 60);
});
await waitMode('result');
await page.waitForTimeout(200);
s = await snap();
check('작전 3 성공 (포획)', s.outcome?.reason === 'captured' && (await heading('작전 성공')));
check('작전 3 다음에는 작전 4 버튼이 있다 (챕터 4~7 추가)', await page.getByRole('button', { name: /다음 작전/ }).isVisible());

// 재도전: 같은 작전으로 초기화
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
s = await snap();
check('재도전 = 같은 작전 처음부터', s.mode === 'run' && s.chapter === 'ch3-hunt' && s.time < 1 && s.kills === 0, JSON.stringify({ chapter: s.chapter, time: s.time }));

// ---------- 철수 (일시정지 중 X) ----------
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
await page.keyboard.press('KeyX');
await page.waitForTimeout(150);
s = await snap();
check('철수 요청: 작전 재개 + 철수 후송 지점', s.mode === 'run' && s.extraction?.cause === 'abort', JSON.stringify(s.extraction));
check('철수 목표 문구', /철수/.test(await goalAfter(/철수/)));
await page.evaluate(() => {
  window.__sl.toExtraction();
  window.__sl.fastForwardAuto(1 / 60);
});
await waitMode('result');
await page.waitForTimeout(150);
s = await snap();
check('철수 = 작전 실패, 대원 귀환', s.outcome?.reason === 'aborted' && (await heading('작전 실패')) && s.squad.every((m) => m.state === 'extracted'), JSON.stringify(s.squad.map((m) => m.state)));
await page.keyboard.press('Enter');
await page.waitForTimeout(300);

// ---------- 실패 디브리핑 ----------
await page.evaluate(() => window.__sl.wipe());
await waitMode('result');
await page.waitForTimeout(150);
check('실패 디브리핑', (await heading('작전 실패')) && !(await page.getByRole('button', { name: /다음 작전/ }).isVisible()));
await page.getByRole('button', { name: '작전 선택' }).click();
await page.waitForTimeout(150);
check('디브리핑 → 작전 선택', (await snap()).mode === 'select');

// ---------- 마지막 작전(7): 주재체 → 근원체 → 탈출, 다음 작전 없음 ----------
await page.locator('.op-card').nth(OPERATIONS - 1).click();
await page.waitForTimeout(150);
check('마지막 작전 브리핑', (await snap()).mode === 'briefing' && (await heading('근원')));
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
const last = await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  sl.tank();
  // 보스가 나올 때까지 감고, 실제 무기로 쓰러지도록 HP 1·막 없음으로 분대 옆에 붙인다
  const beat = (role, seconds) => {
    for (let t = 0; t < seconds && !(st.boss?.alive && st.boss.role === role); t++) sl.fastForwardAuto(1);
    const b = st.boss;
    if (!b?.alive || b.role !== role) return false;
    for (let i = 0; i < 900 && b.alive; i++) {
      for (const e of st.enemies) if (e !== b) e.alive = false;
      b.hp = Math.min(b.hp, 1);
      b.linkCount = 0;
      b.ai.wardLeft = 0;
      b.x = st.player.x + 120;
      b.y = st.player.y;
      sl.fastForwardAuto(1 / 60);
    }
    return !b.alive;
  };
  const overseer = beat('overseer', 200);
  const between = st.bossDefeated;
  const origin = beat('origin', 15);
  sl.fastForwardAuto(1 / 60);
  return { overseer, between, origin, bossDefeated: st.bossDefeated, extraction: st.extraction !== null };
});
check('주재체 처치로는 끝나지 않고 근원체까지 처치해야 후송', last.overseer && !last.between && last.origin && last.bossDefeated && last.extraction, JSON.stringify(last));
await page.evaluate(() => {
  window.__sl.toExtraction();
  window.__sl.fastForwardAuto(1 / 60);
});
await waitMode('result');
await page.waitForTimeout(200);
s = await snap();
check('마지막 작전 성공', s.chapter === 'ch7-source' && s.outcome?.reason === 'boss' && (await heading('작전 성공')));
check('마지막 작전은 다음 작전 버튼 없음', !(await page.getByRole('button', { name: /다음 작전/ }).isVisible()));
await shot('6-last-debrief');
await page.getByRole('button', { name: '작전 선택' }).click();
await page.waitForTimeout(150);
await page.keyboard.press('Escape');
await page.waitForTimeout(150);

// ---------- 기본 시작은 여전히 챕터 1, 기본 결과 화면 ----------
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
s = await snap();
check('타이틀 시작 = 챕터 1 기본 흐름', s.mode === 'run' && s.chapter === 'ch1-first-signal' && !(await page.evaluate(() => window.__sl.app.campaignRun)));
await page.evaluate(() => window.__sl.wipe());
await waitMode('result');
await page.waitForTimeout(150);
check('기본 흐름 결과 = 임무 실패 화면', (await heading('임무 실패')) && !(await heading('작전 실패')));

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
// 컴퓨터가 바쁘면 닫기가 끝나지 않을 때가 있어 5초까지만 기다린다 (process.exit 이 브라우저를 함께 끝낸다)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
