// 테스트 모드(결정 40) E2E: 타이틀 → 테스트 모드 화면 → 지상 런(도구 막대) → 결과 → 다시 → 공중전 런 → 결과.
// 분리 원칙: 테스트 모드를 쓰기 전후로 캠페인 저장 바이트가 같은지, 캠페인 런에는 도구 막대가 없는지 확인한다.
// 사용법: node scripts/e2e-sandbox.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/sandbox-${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);
const sep = url.includes('?') ? '&' : '?';
const SAVE_KEY = 'survivors-lab:save:campaign';
const SANDBOX_KEY = 'survivors-lab:sandbox:config';
const storageDump = () => ev(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));

// ---------- 0. 캠페인 저장 하나 만들기 (분리 원칙 기준) ----------
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await ev(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
await page.locator('[data-menu="new"]').click();
// 새 캠페인 시작 설정 (결정 49): 기본값으로 작전 개시
if ((await page.locator('.setup-start').count()) > 0) await page.locator('.setup-start').click();
await wait(300);
await ev(() => window.__sl.app.toTitle());
await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
const before = await storageDump();
check('캠페인 저장 생성', typeof before[SAVE_KEY] === 'string' && before[SAVE_KEY].length > 100);

// ---------- 1. 타이틀 메뉴 ----------
const menu = await page.locator('.title-screen:not(.hidden) .menu-btn').evaluateAll((bs) => bs.map((b) => b.dataset.menu));
check('타이틀: 테스트 모드 항목', JSON.stringify(menu) === '["continue","new","prologue","sandbox","settings","credits"]', JSON.stringify(menu));
const sbBtn = page.locator('[data-menu="sandbox"]');
check('테스트 모드 항목이 캠페인과 구분 표시', (await sbBtn.getAttribute('class')).includes('separate') && /반영되지 않음/.test(await sbBtn.textContent()));
await shot('0-title');
await sbBtn.click();
await page.waitForSelector('.sandbox-screen:not(.hidden)');
check('테스트 모드 화면 진입', (await ev(() => window.__sl.app.mode)) === 'sandbox');
check('"결과는 캠페인에 반영되지 않음" 표시', await page.locator('.sbx-head .sbx-badge').isVisible());
check('타이틀 숨김', (await page.locator('.title-screen:not(.hidden)').count()) === 0);

// 첫 화면은 상황 카드 (결정 75)
check('첫 화면: 상황 카드', (await page.locator('[data-view="cards"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('.sbx-card').count()) >= 17);

// ---------- 2. 지상 작전 실험실 편집 ----------
await page.locator('[data-lab="ground"]').click();
await page.locator('[data-preset="veterans-threat8"]').click();
check('프리셋 "후반 분대 위협도 8" → 대원 6명', (await page.locator('.sbx-soldier').count()) === 6);
check('프리셋 위협도 8', (await page.locator('[data-field="threat"]').inputValue()) === '8');
const card0 = page.locator('.sbx-soldier[data-soldier="0"]');
await card0.locator('[data-field="classId"]').selectOption({ label: '저격병' });
await card0.locator('[data-field="rank"]').selectOption({ label: '7 · 소령' });
await card0.locator('[data-ability="sniper_stagger"]').click();
check('능력 선택(2택 1)', (await card0.locator('[data-ability="sniper_stagger"]').getAttribute('aria-pressed')) === 'true' && (await card0.locator('[data-ability="sniper_pierce"]').getAttribute('aria-pressed')) === 'false');
check('고정 계급 능력(연쇄 저격) 표시', (await card0.locator('[data-ability="sniper_chain_shot"]').getAttribute('aria-pressed')) === 'true');
await card0.locator('[data-field="gun"]').selectOption({ label: '지정사수 소총' });
check('대원 칸에 사격 방식 선택 없음 (결정 81)', (await card0.locator('[data-field="fireMode"]').count()) === 0);
await card0.locator('[data-field="targetPriority"]').selectOption({ label: '마무리' });
await card0.locator('[data-field="tier"]').selectOption({ label: '펄스' });
await card0.locator('[data-field="item0"]').selectOption({ label: '조준경' });
await page.locator('[data-field="mission"]').selectOption({ label: '추락지 회수' });
check('추락지 → 비행체 선택 활성', !(await page.locator('[data-field="ufoClass"]').isDisabled()));
await page.locator('[data-field="ufoClass"]').selectOption({ label: '전투함' });
await page.locator('[data-field="foundry-foundry:rocket-plus"]').click();
await page.locator('[data-field="seed"]').fill('4242');
await page.locator('[data-field="seed"]').dispatchEvent('change');
let saved = JSON.parse(await ev((k) => localStorage.getItem(k), SANDBOX_KEY));
check('설정은 테스트 모드 키에 저장', saved.ground.squad[0].classId === 'sniper' && saved.ground.squad[0].gun === 'dmr' && !('fireMode' in saved.ground.squad[0]) && saved.ground.squad[0].targetPriority === 'finisher' && saved.ground.mission === 'crash' && saved.ground.seed === 4242 && saved.ground.foundry.includes('foundry:rocket-plus'), JSON.stringify(saved.ground.squad[0]));
await shot('1-ground-lab');

// 시험 규칙 켜고 끄기 (뱀서 전환·체력 칸·일반인)와 유전자 접는 칸
const ruleOn = async (f) => (await page.locator(`[data-field="${f}"]`).first().getAttribute('aria-pressed')) === 'true';
check('시험 규칙 세 칸 (기본 끔)', !(await ruleOn('survivorShift')) && !(await ruleOn('hpCells')) && !(await ruleOn('bystanders')));
// 칸 규칙 글이 있는 능력 중 화면에 있는 첫 단추 (healthCells.ts ABILITY_TEXT 의 일부)
const cellTitle = () => ev(() => {
  for (const id of ['support_medic_kit', 'assault_grit', 'assault_hold_on', 'support_rally', 'assault_quick_recover', 'support_field_care']) {
    const b = document.querySelector(`[data-ability="${id}"]`);
    if (b) return { id, title: b.getAttribute('title'), name: b.textContent };
  }
  return null;
});
const cellBefore = await cellTitle();
await page.locator('[data-field="hpCells"]').first().click();
const cellAfter = await cellTitle();
check('체력 칸을 켜면 능력 설명이 칸 규칙 글로', cellBefore !== null && cellAfter !== null && cellAfter.title !== cellBefore.title && cellAfter.title.includes('칸'), JSON.stringify([cellBefore, cellAfter]));
await page.locator('[data-field="bystanders"]').first().click();
saved = JSON.parse(await ev((k) => localStorage.getItem(k), SANDBOX_KEY));
check('체력 칸·일반인 켜기 저장', saved.ground.hpCells === true && saved.ground.bystanders === true && saved.ground.survivorShift === false);
await page.locator('[data-field="hpCells"]').first().click();
await page.locator('[data-field="bystanders"]').first().click();
await page.locator('[data-field="rival"]').selectOption({ index: 1 });
check('응답회 시험이면 뱀서 전환 칸이 막힌다', await page.locator('[data-field="survivorShift"]').first().isDisabled());
await page.locator('[data-field="rival"]').selectOption({ index: 0 });
check('평소 작전이면 뱀서 전환 칸을 켤 수 있다', !(await page.locator('[data-field="survivorShift"]').first().isDisabled()));
const geneFold = card0.locator('[data-augment-fold="유전자 강화"]');
check('유전자 다섯 부위는 접는 칸 하나', (await geneFold.count()) === 1 && (await geneFold.locator('[data-augment]').count()) === 5 && (await geneFold.locator('summary').textContent()).includes('없음'));
saved = JSON.parse(await ev((k) => localStorage.getItem(k), SANDBOX_KEY));
check('규칙 칸을 다시 끄면 설정이 처음 그대로', saved.ground.hpCells === false && saved.ground.bystanders === false && saved.ground.rival === 'off');

// ---------- 3. 지상 런 + 도구 막대 ----------
await page.locator('[data-action="launch-ground"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
let st = await ev(() => {
  const s = window.__sl.app.state;
  // 총기·표적 우선순위는 시뮬레이션 대원 상태에서 읽는다 (39b9921). 사격 방식은 결정 81로 없다
  return { sandbox: s.sandbox, mission: s.launch.mission, squad: s.squad.map((m) => [m.classId, m.rank, m.tier, m.gun, m.abilities.length, 'fireMode' in m, m.targetPriority]), mods: s.launch.campaignMods };
});
check('테스트 런 시작: 설정대로 분대·작전 (런 대원의 총기·표적)', st.squad.length === 6 && st.squad[0][0] === 'sniper' && st.squad[0][2] === 'pulse' && st.squad[0][3] === 'dmr' && st.squad[0][5] === false && st.squad[0][6] === 'finisher' && st.mission.origin === 'crash' && st.mission.ufoClass === 'warship', JSON.stringify(st.squad[0]));
check('개량 공방 효과 켜짐 (campaignMods.foundry)', JSON.stringify(st.mods?.foundry ?? []).includes('foundry:rocket-plus'));
check('보조 기능 state.sandbox', st.sandbox && st.sandbox.invincible === false);
check('도구 막대 표시', await page.locator('.sbx-toolbar').isVisible());
await page.locator('[data-field="tb-invincible"]').click();
await page.locator('.sbx-mini[data-speed="4"]').click();
st = await ev(() => ({ inv: window.__sl.app.state.sandbox.invincible, scale: window.__sl.app.sandboxRun.timeScale() }));
check('도구 막대: 무적·4배속', st.inv === true && st.scale === 4, JSON.stringify(st));
// 고정 1초를 재면 컴퓨터가 느릴 때 프레임당 스텝 한도에 걸려 덜 나간다(CI 2.30초). 프레임을 하나씩 따라가며
// '그 프레임에 나가야 할 스텝 수'(실제 간격 × 4, 게임 루프의 한도까지)와 실제로 나간 스텝 수를 맞춰 본다.
// 처음 보는 적이 나오면 게임이 0.5초 동안 0.35배로 느려지므로(첫 조우 감속) 그 프레임은 기대값도 그만큼 줄인다
const speed4 = await ev(
  () =>
    new Promise((resolve) => {
      const st = window.__sl.app.state;
      const dt = st.balance.run.fixedDt;
      const MAX_STEPS = 5; // app.ts 의 프레임당 스텝 한도
      const SLOW_MUL = 0.35; // app.ts 의 FIRST_SIGHT_SLOW_MUL
      let slowLeft = 0; // 직전 프레임이 끝났을 때 남은 감속 시간
      let slowFrames = 0;
      let last = null;
      let tick = st.tick;
      let real = 0;
      let frames = 0;
      let expected = 0;
      let actual = 0;
      const frame = (now) => {
        if (last !== null) {
          const gap = (now - last) / 1000;
          real += gap;
          frames++;
          if (slowLeft > 0) slowFrames++;
          expected += Math.min((Math.min(gap, 0.1) * 4 * (slowLeft > 0 ? SLOW_MUL : 1)) / dt, MAX_STEPS);
          actual += st.tick - tick;
        }
        last = now;
        tick = st.tick;
        slowLeft = window.__sl.app.slowLeft;
        if (frames < 60) requestAnimationFrame(frame);
        else resolve({ frames, slowFrames, real: +real.toFixed(2), expected: Math.round(expected), actual, ratio: +(actual / expected).toFixed(3) });
      };
      requestAnimationFrame(frame);
    }),
);
check('4배속: 프레임마다 실제 시간의 4배만큼 진행 (한도까지, 오차 10%)', speed4.ratio > 0.9 && speed4.ratio < 1.1, JSON.stringify(speed4));
await page.locator('.sbx-mini[data-speed="1"]').click();
await page.locator('[data-field="tb-spawnPaused"]').click();
// 총수는 분대가 기존 적을 잡으면 줄어들므로, 생성 전에 없던 정예(id 기준)와 보스 등장으로 확인한다
const e0 = await ev(() => window.__sl.app.state.enemies.map((e) => e.id));
await page.locator('[data-spawn-kind="brute"]').click();
await page.locator('[data-action="tb-elite"]').click();
await page.locator('[data-spawn="5"]').click();
await page.locator('[data-spawn-kind="boss"]').click();
await page.locator('[data-spawn="1"]').click();
st = await ev((before) => ({ newElite: window.__sl.app.state.enemies.filter((e) => e.variant === 'elite' && e.kind === 'brute' && !before.includes(e.id)).length, boss: !!window.__sl.app.state.boss, paused: window.__sl.app.state.sandbox.spawnPaused }), e0);
check('즉시 생성: 정예 돌격체 5 + 보스', st.newElite >= 5 && st.boss && st.paused, JSON.stringify(st));
// 행동이 붙은 새 적 (03 3.6.4·5.3): 통제체·강하체·강습체·돌파체 1기씩 (정예 끔).
// HP 가 낮아 1~2초면 분대가 잡으므로, 생성 버튼을 누른 그 순간(버튼 처리 직후, 다음 프레임 전)에 읽는다
await page.locator('[data-action="tb-elite"]').click();
await ev((before) => {
  window.__spawned = { controller: 0, glider: 0, trooper: 0, breaker: 0 };
  const known = new Set([...before, ...window.__sl.app.state.enemies.map((e) => e.id)]);
  window.__onSpawnClick = () => {
    for (const e of window.__sl.app.state.enemies) {
      if (known.has(e.id)) continue;
      known.add(e.id);
      if (e.role === 'controller' && e.mind) window.__spawned.controller++;
      if (e.role === 'glider' && e.glide) window.__spawned.glider++;
      if (e.role === 'trooper' && e.assault) window.__spawned.trooper++;
      if (e.role === 'breaker' && e.breach) window.__spawned.breaker++;
    }
  };
  window.addEventListener('click', window.__onSpawnClick);
}, e0);
await page.locator('[data-spawn-kind="controller"]').click();
await page.locator('[data-spawn="1"]').click();
await page.locator('[data-spawn-kind="glider"]').click();
await page.locator('[data-spawn="1"]').click();
await page.locator('[data-spawn-kind="trooper"]').click();
await page.locator('[data-spawn="1"]').click();
await page.locator('[data-spawn-kind="breaker"]').click();
await page.locator('[data-spawn="1"]').click();
await page.locator('[data-action="tb-elite"]').click();
st = await ev(() => (window.removeEventListener('click', window.__onSpawnClick), window.__spawned));
check('즉시 생성: 통제체·강하체·강습체·돌파체 각 1기 (행동 상태 포함)', st.controller === 1 && st.glider === 1 && st.trooper === 1 && st.breaker === 1, JSON.stringify(st));
// 약한 적을 둘러 세워 처치·전리품이 생기게 한다 (정예 끔)
await page.locator('[data-action="tb-elite"]').click();
await page.locator('[data-spawn-kind="chaser"]').click();
await page.locator('[data-spawn="20"]').click();
await ev(() => window.__sl.fastForward(20));
await wait(400);
check('무적: 피해 없음', (await ev(() => window.__sl.app.state.stats.damageTaken)) === 0);
await shot('2-ground-run');
await page.locator('[data-action="tb-extract"]').click();
// 명령은 다음 시뮬레이션 스텝에서 처리되므로 고정 대기 대신 수송기가 생길 때까지 기다린다
const called = await page.waitForFunction(() => window.__sl.app.state.dropship !== null, null, { timeout: 5000 }).then(() => true, () => false);
check('도구 막대: 탈출 요청 → 수송기', called, called ? '' : JSON.stringify(await ev(() => { const s = window.__sl.app.state; return { outcome: s.outcome, phase: s.phase, time: s.time, cmds: s.commands.length, mode: window.__sl.app.mode }; })));
await ev(() => window.__sl.toExtraction(true));
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 8000 });
check('런 종료 → 테스트 모드 결과 화면', (await ev(() => window.__sl.app.mode)) === 'sandbox');
check('결과: 도구 막대 제거', (await page.locator('.sbx-toolbar').count()) === 0);
const rows = await page.locator('.sbx-table tr').count();
const sum = await ev(() => window.__sl.app.sandbox.lastSummary);
check('결과: 대원 6명 표·처치·명중률', rows === 7 && sum.kills > 0 && sum.accuracy !== null, `rows ${rows}, kills ${sum.kills}, acc ${sum.accuracy}`);
const abilityCount = sum.soldiers.reduce((n, s) => n + s.abilities.reduce((m, a) => m + a.count, 0), 0);
check('결과: 대원별 능력 발동 횟수', abilityCount > 0, `발동 ${abilityCount}회`);
check('결과: 전리품·처치한 적 목록', (await page.locator('.sbx-lists .sbx-chip').count()) > 0);
await shot('3-ground-result');

// ---------- 4. 같은 설정으로 다시 → 중단 ----------
await page.locator('[data-action="retry"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
st = await ev(() => ({ seed: window.__sl.app.state.seed, cls: window.__sl.app.state.squad[0].classId, t: window.__sl.app.state.time }));
check('같은 설정으로 다시: 같은 시드·분대로 새 런', st.seed === 4242 && st.cls === 'sniper' && st.t < 1, JSON.stringify(st));
await wait(600);
await page.keyboard.press('Escape');
await page.waitForSelector('.screen:not(.hidden) >> text=일시정지');
await page.getByRole('button', { name: /타이틀로/ }).first().click();
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 5000 });
check('일시정지 → 타이틀로 = 실험 중단 결과', /중단/.test(await page.locator('.sbx-outcome').textContent()));

// ---------- 4a. 잔해 회수 (공중 폭파한 비행체) ----------
await page.keyboard.press('Escape'); // 결과 → 설정
await page.locator('[data-preset="debris-warship"]').click();
check('잔해 회수: 작전 이름, 비행체 등급은 고르고 난이도는 등급표', (await page.locator('[data-field="mission"]').evaluate((s) => s.selectedOptions[0].textContent)) === '잔해 회수' && !(await page.locator('[data-field="ufoClass"]').isDisabled()) && (await page.locator('[data-field="difficulty"]').isDisabled()));
await page.locator('.sbx-head [data-action="head-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state.launch.mission.origin === 'debris');
st = await ev(() => { const s = window.__sl.app.state; return { ufo: s.launch.mission.ufoClass, need: s.objective.need, pieces: s.objective.debris.length }; });
check('잔해 회수: 조각 9개 중 5개면 되는 작전', st.ufo === 'warship' && st.need === 5 && st.pieces === 9, JSON.stringify(st));
const debrisGoal = await page.waitForFunction(() => /0 ?\/ ?5/.test(document.querySelector('.op-objective-text')?.textContent ?? ''), null, { timeout: 5000 }).then(() => true, () => false);
check('잔해 회수: 목표 줄이 필요한 다섯을 센다', debrisGoal, await page.locator('.op-objective-text').textContent());
await ev(() => window.__sl.fastForwardAuto(12));
await wait(400);
await shot('3a-debris-run');
await page.keyboard.press('Escape');
await page.waitForSelector('.screen:not(.hidden) >> text=일시정지');
await page.getByRole('button', { name: /타이틀로/ }).first().click();
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 5000 });

// ---------- 4b. 기지 방어전 (계획 13) ----------
await page.keyboard.press('Escape'); // 결과 → 설정
await page.locator('[data-preset="defend-base"]').click();
check('기지 방어전: 아군 방어조·대군 칸이 시험 규칙 칸 뒤에 (뱀서 전환은 막힘)', await ev(() => {
  const f = (k) => document.querySelector(`.sbx-mission [data-field="${k}"]`);
  const order = ['survivorShift', 'hpCells', 'bystanders', 'garrison', 'horde'].map(f);
  return order.every(Boolean) && order.every((b, i) => i === 0 || (order[i - 1].compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)) && f('survivorShift').disabled && f('garrison').getAttribute('aria-pressed') === 'true';
}));
// 머리의 바로 시작 (지상 실험실 탭): "타이틀로" 옆, 아래 "지상 작전 시작"과 같은 동작
check('지상 실험실: 머리에 바로 시작', (await page.locator('.sbx-head [data-action="head-start"]').textContent()).includes('지상 작전 시작') && (await page.locator('.sbx-head [data-action="head-start"]').isEnabled()));
await page.locator('.sbx-head [data-action="head-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state.objective.kind === 'defend');
st = await ev(() => { const s = window.__sl.app.state; return { rooms: s.walls ? s.launch.defense.rooms.length : 0, devices: s.objective.devices.length, inv: s.sandbox.invincible }; });
check('기지 방어전: 기지를 눕힌 전장, 장치 4곳, 무적 꺼짐', st.rooms >= 5 && st.devices === 4 && st.inv === false, JSON.stringify(st));
check('기지 방어전: 탈출 버튼 없음', !(await page.locator('.tac-extract').isVisible()) && (await page.locator('[data-action="tb-extract"]').count()) === 0);
st = await ev(() => { const s = window.__sl.app.state; window.__sl.fastForwardAuto(1); return { allies: s.garrison.groups.map((g) => g.members.length), max: s.balance.spawn.maxActive }; });
check('기지 방어전: 경비조·대기조 8명과 대군 상한 500', JSON.stringify(st.allies) === '[4,4,0]' && st.max === 500, JSON.stringify(st));
await ev(() => window.__sl.fastForwardAuto(30));
await wait(400);
await shot('3b-defend-run');
await ev(() => {
  const s = window.__sl.app.state;
  for (const d of s.objective.devices) if (d.key) d.hp = 1e9;
  window.__sl.tank();
  window.__sl.fastForwardAuto(290 - s.time);
  if (s.objective.leader) { s.objective.leader.hp = 0; s.objective.leader.alive = false; }
});
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 8000 });
check('기지 방어전: 대장 처치 → 방어 성공 결과와 장치 내구', /방어 성공/.test(await page.locator('.sbx-outcome').textContent()) && /남은 내구|파괴됨/.test(await page.locator('[data-result="ground"]').textContent()));

// ---------- 5. 공중전 실험실 ----------
await page.keyboard.press('Escape'); // 결과 → 설정
await page.locator('[data-lab="air"]').click();
await page.locator('[data-preset="air-command"]').click();
check('공중전 프리셋: 상위 기체·융합 창·지휘함', (await page.locator('[data-field="hullType"] option:checked').textContent()).includes('상위') && (await page.locator('[data-field="airUfoClass"] option:checked').textContent()) === '지휘함');
check('공중전 모듈 표시: 회피 장치는 수동, 능동 모듈은 Q/E (결정 42)', (await page.locator('[data-field="module-mod-dodge"]').textContent()).includes('수동') && (await page.locator('[data-field="module-mod-aim"]').textContent()).includes('Q/E') && (await page.locator('.sbx-air-controls').textContent()).includes('Shift'));
// 파일럿 숙련 (결정 47): 편대장을 에이스로 → 조준만 7로 낮춘다
await page.locator('[data-skill-preset="0:ace"]').click();
await page.locator('[data-field="skill-aim"]').fill('7');
const pilotUi = await ev(() => ({ aim: document.querySelector('[data-field="skill-aim"]').value, man: document.querySelector('[data-field="skill-maneuver"]').value, note: document.querySelector('.sbx-pilot[data-pilot="0"] .sbx-note').textContent }));
check('파일럿 숙련 선택: 에이스 → 조준 7, 효과 요약', pilotUi.aim === '7' && pilotUi.man === '10' && pilotUi.note.includes('피해 +28%') && pilotUi.note.includes('기동 +30'), JSON.stringify(pilotUi));
// 개량 공방 (05 5.2): 요격기 무장 개량 켜기
await page.locator('[data-field="air-foundry-foundry:interceptor-guns"]').click();
check('공중전 개량 공방: 요격기 무장 개량 켬', (await page.locator('[data-field="air-foundry-foundry:interceptor-guns"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('.sbx-air-foundry').textContent()).includes('+15%'));
await page.locator('.sbx-assist [data-field="invincible"]').click();
await shot('4-air-lab');
await page.locator('[data-action="launch-air"]').click();
await page.waitForFunction(() => window.__sl.app.sandbox.air?.screen === 'run', null, { timeout: 8000 });
st = await ev(() => {
  const h = window.__sl.app.sandbox.air;
  return { inv: h.state.sandbox?.invincible, ufo: h.state.launch.contact.ufoClass, weapon: h.state.launch.interceptor.weaponPart, hull: h.state.launch.interceptor.hullType, stage: h.state.launch.alienStage, skills: h.state.craft[0].skills, foundry: h.state.launch.foundry, fmul: h.state.foundryDamageMul };
});
check('공중전 런: 설정대로 기체·무장·비행체·진척', st.ufo === 'command' && st.weapon === 'air-lance' && st.hull === 'interceptor-adv' && st.stage === 8 && st.inv === true, JSON.stringify(st));
check('공중전 런: 편대장 파일럿 숙련 반영', JSON.stringify(st.skills) === JSON.stringify({ aim: 7, maneuver: 10, composure: 10 }), JSON.stringify(st.skills));
check('공중전 런: 개량 공방 무장 피해 ×1.15', JSON.stringify(st.foundry) === '["foundry:interceptor-guns"]' && Math.abs(st.fmul - 1.15) < 1e-9, JSON.stringify([st.foundry, st.fmul]));
check('공중전 위 도구 막대', await page.locator('.sbx-toolbar.lab-air').isVisible());
await page.locator('.sbx-mini[data-speed="3"]').click();
check('공중전 3배속', (await ev(() => window.__sl.app.sandbox.air.timeScale)) === 3);
await ev(() => window.__sl.app.sandbox.air.setBot(true));
await wait(2500);
const air = await ev(() => ({ t: window.__sl.app.sandbox.air.state.time, dmg: window.__sl.app.sandbox.air.state.stats.damageTaken, hull: window.__sl.app.sandbox.air.state.craft[0].hull }));
check('공중전 무적·배속 진행', air.t > 4 && air.dmg === 0, JSON.stringify(air));
await shot('5-air-run');
await page.locator('[data-action="tb-end"]').click();
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="air"]', { timeout: 15000 });
const airSum = await ev(() => window.__sl.app.sandbox.lastSummary);
check('공중전 결과 요약 (파일럿 숙련 포함)', airSum.kind === 'air' && airSum.outcome.includes('철수') && airSum.ufo === '지휘함' && airSum.pilot.includes('조준 7') && airSum.foundry === '요격기 무장 개량', JSON.stringify(airSum));
check('공중전 화면 정리', (await page.locator('.air-root').count()) === 0 && (await page.locator('.sbx-toolbar').count()) === 0);
await shot('6-air-result');

// ---------- 5-2. 편대 실험 (결정 56): 무장·기체 수 설정이 그대로 전투와 결과에 들어간다 ----------
await page.keyboard.press('Escape');
await page.locator('[data-lab="air"]').click();
await page.locator('[data-preset="air-squadron"]').click();
await page.locator('[data-field="wingCount"]').selectOption({ label: '2기' });
await page.locator('[data-field="wing-0-weapon"]').selectOption({ label: '펄스 포' });
await page.locator('[data-field="missilePart"]').selectOption({ label: '중형 유도 미사일' });
await page.locator('[data-skill-preset="1:veteran"]').click();
check('동료 파일럿 숙련 묶음', (await page.locator('.sbx-pilot').count()) === 2 && (await page.locator('[data-field="wing-0-skill-composure"]').inputValue()) === '5');
await shot('7-air-squadron-lab');
await page.locator('[data-action="launch-air"]').click();
await page.waitForFunction(() => window.__sl.app.sandbox.air?.screen === 'run', null, { timeout: 8000 });
const wing = await ev(() => window.__sl.app.sandbox.air.state.craft.map((c) => [c.weapon.id, c.missile?.id ?? null]));
const wingSkills = await ev(() => window.__sl.app.sandbox.air.state.craft[1].skills);
check('편대 실험: 동료 파일럿 숙련 반영', JSON.stringify(wingSkills) === JSON.stringify({ aim: 5, maneuver: 5, composure: 5 }), JSON.stringify(wingSkills));
check('편대 실험: 2기, 기체별 무장', JSON.stringify(wing) === JSON.stringify([['air-laser', 'air-missile'], ['air-pulse', 'air-missile-multi']]), JSON.stringify(wing));
await ev(() => window.__sl.app.sandbox.air.setBot(true));
await wait(2500);
await shot('8-air-squadron-run');
await page.locator('[data-action="tb-end"]').click();
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="air"]', { timeout: 15000 });
const wingSum = await ev(() => window.__sl.app.sandbox.lastSummary);
check('편대 결과: 기체별 기여 표', wingSum.crew.length === 2 && (await page.locator('.sbx-air-result .sbx-table').count()) === 2, JSON.stringify(wingSum.crew));
await shot('9-air-squadron-result');

// ---------- 5-3. 상황 카드 (결정 75): 장면 그림·도중 시작·세부 조정·저장·멈춤·처음부터 다시·이전 판 비교 ----------
await page.keyboard.press('Escape'); // 결과 → 설정
await page.setViewportSize({ width: 1366, height: 768 });
await page.locator('[data-view="cards"]').click();
const cardInfo = await ev(() => ({ all: document.querySelectorAll('.sbx-card').length, pending: document.querySelectorAll('.sbx-card:disabled').length, groups: document.querySelectorAll('.sbx-card-group').length }));
check('상황 카드: 묶음 11개·카드 60장 이상 (일곱 병과·분대 고유 스킬·지휘 명령·응답회·실내전·비행체 돌입·기지 방어전·뱀서 전환 포함)', cardInfo.groups === 11 && cardInfo.pending === 0 && cardInfo.all >= 60, JSON.stringify(cardInfo));
await page.waitForFunction(() => document.querySelectorAll('.sbx-card [data-thumb-ready]').length >= document.querySelectorAll('.sbx-card:not(:disabled)').length, null, { timeout: 60000 });
const thumbs = await ev(() => [...document.querySelectorAll('.sbx-card [data-thumb-ready]')].map((i) => i.naturalWidth));
check('상황 카드: 카드마다 장면 그림 (실제 렌더러)', thumbs.length >= 34 && thumbs.every((w) => w === 640), JSON.stringify(thumbs.length));
const uniq = await ev(() => new Set([...document.querySelectorAll('.sbx-card [data-thumb-ready]')].map((i) => i.src)).size);
check('상황 카드: 그림이 서로 다르다 (카드마다 구도·장소·빛)', uniq === thumbs.length, `${uniq}/${thumbs.length}`);
await ev(() => (document.querySelector('.sbx-body').scrollTop = 0));
await shot('10-cards');
await page.locator('[data-scenario="downed-rescue"]').click();
await page.waitForSelector('.sbx-detail[data-detail="downed-rescue"] .sbx-thumb.big [data-thumb-ready]', { timeout: 20000 });
check('고른 상황: 장면 그림·볼 것·조정', (await page.locator('.sbx-detail .sbx-watch li').count()) === 3 && (await page.locator('[data-field="q-downed"]').inputValue()) === '2' && (await page.locator('.sbx-more').getAttribute('open')) === null);
// 세부 조정: 분대 HP 50%, 갑주 돌격체 묶음 추가 → 그림이 새로 그려진다
const thumbBefore = await page.locator('.sbx-detail .sbx-thumb.big').getAttribute('data-thumb');
check('카드 상세에도 시험 규칙 세 칸', (await page.locator('[data-field="q-survivorShift"]').count()) === 1 && (await page.locator('[data-field="q-hpCells"]').count()) === 1 && (await page.locator('[data-field="q-bystanders"]').count()) === 1);
await page.locator('[data-field="q-hpCells"]').click();
check('카드 상세에서 체력 칸 켜기', (await page.locator('[data-field="q-hpCells"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('.sbx-rules .sbx-note').first().textContent()).includes('칸'));
await page.locator('[data-field="q-hpCells"]').click();
await page.locator('[data-field="q-hp"]').fill('50');
await page.locator('[data-action="q-enemy-add"]').click();
await page.locator('[data-field="q-enemy-2-kind"]').selectOption({ label: '갑주 돌격체' });
await page.locator('[data-field="q-enemy-2-count"]').fill('3');
await page.waitForSelector('.sbx-detail .sbx-thumb.big [data-thumb-ready]', { timeout: 20000 });
const thumbAfter = await page.locator('.sbx-detail .sbx-thumb.big').getAttribute('data-thumb');
check('세부 조정을 바꾸면 장면 그림도 바뀐다', thumbBefore !== thumbAfter);
await ev(() => (document.querySelector('.sbx-body').scrollTop = 0));
await shot('11-detail');
// 저장 → 카드 값으로 되돌리기 → 불러오기
await page.locator('[data-field="save-name"]').fill('e2e 구조 연습');
await page.locator('[data-action="save-situation"]').click();
check('상황 저장', (await page.locator('.sbx-save-row').count()) === 1 && (await page.locator('.sbx-save-row').textContent()).includes('e2e 구조 연습'));
await page.locator('[data-action="scenario-reset"]').click();
check('카드 값으로 되돌리기', (await page.locator('[data-field="q-hp"]').inputValue()) === '70' && (await page.locator('.sbx-enemy-row').count()) === 2);
await page.locator('.sbx-save-load').first().click();
check('저장한 상황 불러오기', (await page.locator('[data-field="q-hp"]').inputValue()) === '50' && (await page.locator('.sbx-enemy-row').count()) === 3);
// 시작: 도중 상황 그대로
await page.locator('[data-action="scenario-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
const mid = () => ev(() => {
  const s = window.__sl.app.state;
  return { t: s.time, down: s.squad.filter((m) => m.state !== 'active').length, hp: s.squad.filter((m) => m.state === 'active').map((m) => m.hp / m.maxHp), brutes: s.enemies.filter((e) => e.kind === 'brute').length, tick: s.tick };
});
st = await mid();
check('카드 그림 카메라는 실제 런에 남지 않는다', (await ev(() => window.__sl.app.renderer.preview)) === null);
check('도중 시작: 1분째·둘 쓰러짐·HP 50%·갑주 돌격체', st.t < 61 && st.t >= 60 && st.down === 2 && st.hp.every((r) => r <= 0.51) && st.brutes >= 3, JSON.stringify(st));
await page.locator('[data-action="tb-pause"]').click();
const p1 = (await mid()).tick;
await wait(500);
const p2 = (await mid()).tick;
check('도구 막대: 멈춤', p1 === p2 && (await page.locator('.sbx-toolbar.paused').count()) === 1, `${p1} ${p2}`);
await page.locator('[data-action="tb-pause"]').click();
await wait(800);
check('도구 막대: 계속', (await mid()).tick > p2);
await page.locator('[data-action="tb-restart"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state.time < 61);
st = await mid();
check('도구 막대: 처음부터 다시 (같은 도중 상황)', st.t < 61 && st.down === 2 && st.brutes >= 3 && (await page.locator('[data-result]').count()) === 0, JSON.stringify(st));
await page.locator('[data-action="tb-end"]').click();
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 15000 });
check('결과: 상황 이름', (await page.locator('.sbx-result-label').textContent()).includes('쓰러진 대원 구하기'));
await page.locator('[data-action="retry"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
await wait(1500);
await page.locator('[data-action="tb-end"]').click();
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 15000 });
const cmp = await ev(() => [...document.querySelectorAll('.sbx-compare-table tr')].map((r) => r.textContent));
check('결과를 이전 판과 나란히', cmp.length >= 8 && cmp[0].includes('이번 판') && cmp[0].includes('이전 판'), JSON.stringify(cmp.slice(0, 3)));
await shot('12-compare');
// 공중 카드: 모선 HP 25%·기체 내구 50%부터
await page.locator('[data-action="to-cards"]').click();
// 머리의 바로 시작 (사용자 요청): 카드를 고르기 전에는 막혀 있다
const headGo = '.sbx-head [data-action="head-start"]';
check('결과 → 카드로: 앞서 고른 카드로 머리 시작 가능', (await page.locator(headGo).isEnabled()) && (await page.locator('.sbx-head-pick').textContent()) === '쓰러진 대원 구하기', await page.locator('.sbx-head-pick').textContent());
await page.locator('[data-action="scenario-close"]').click();
check('상황 카드: 고르기 전 머리 시작 버튼은 막힘', (await page.locator(headGo).isDisabled()) && (await page.locator('.sbx-head-pick').textContent()).includes('카드를 고르면'));
await page.locator('[data-scenario="air-warship-final"]').click();
await page.waitForSelector('.sbx-detail[data-detail="air-warship-final"] .sbx-thumb.big [data-thumb-ready]', { timeout: 30000 });
const pickName = await page.locator('.sbx-detail h2').textContent();
check('고른 카드 이름이 머리 시작 버튼 옆에', (await page.locator(headGo).isEnabled()) && (await page.locator('.sbx-head-pick').textContent()) === pickName, pickName);
// 1280·1366·1920 에서 머리 글자(제목·배지·이름·버튼)가 서로 겹치지 않고, 카드를 내려 봐도 버튼이 보인다
const headFit = {};
for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080]]) {
  await page.setViewportSize({ width, height });
  await ev(() => (document.querySelector('.sbx-body').scrollTop = 99999));
  headFit[width] = await ev(() => {
    const parts = ['.sbx-title', '.sbx-head > .sbx-badge', '.sbx-head-pick', '.sbx-head [data-action="head-start"]', '.sbx-head [data-action="back"]'].map((q) => document.querySelector(q).getBoundingClientRect());
    let overlap = 0;
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const [p, q] = [parts[i], parts[j]];
      if (p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5) overlap++;
    }
    const go = parts[3];
    const hit = document.elementFromPoint(go.left + go.width / 2, go.top + go.height / 2);
    const pick = document.querySelector('.sbx-head-pick');
    return { overlap, visible: !!hit?.closest('[data-action="head-start"]'), inView: go.top >= 0 && go.right <= innerWidth, cut: pick.scrollWidth > pick.clientWidth + 1, scrolled: document.querySelector('.sbx-body').scrollTop > 0 };
  });
}
check('머리 바로 시작: 1280·1366·1920 겹침 없음·내려 봐도 보임', Object.values(headFit).every((r) => r.overlap === 0 && r.visible && r.inView && r.scrolled), JSON.stringify(headFit));
await page.setViewportSize({ width: 1366, height: 768 });
await ev(() => (document.querySelector('.sbx-body').scrollTop = 0));
await shot('13-air-detail');
// 아래 "이 상황으로 출격" 대신 머리 버튼으로 시작한다 (같은 동작)
await page.locator(headGo).click();
await page.waitForFunction(() => window.__sl.app.sandbox.air?.screen === 'run', null, { timeout: 8000 });
st = await ev(() => { const s = window.__sl.app.sandbox.air.state; return { boss: s.boss.hp / s.boss.maxHp, hull: s.craft[0].hull / s.craft[0].hullMax, ufo: s.launch.contact.ufoClass }; });
check('공중 도중 시작: 전투함 HP 25%·내구 50%', st.ufo === 'warship' && Math.abs(st.boss - 0.25) < 0.02 && Math.abs(st.hull - 0.5) < 0.02, JSON.stringify(st));
await page.locator('[data-action="tb-pause"]').click();
check('공중 멈춤', (await ev(() => window.__sl.app.sandbox.air.timeScale)) === 0);
await ev(() => (window.__sl.app.sandbox.air.__old = true)); // 철수 연출 중인 옛 런과 새 런을 구분한다
await page.locator('[data-action="tb-restart"]').click();
await page.waitForFunction(() => { const a = window.__sl.app.sandbox.air; return a && !a.__old && a.screen === 'run' && a.state.time < 1; }, null, { timeout: 8000 });
check('공중 처음부터 다시', (await ev(() => window.__sl.app.sandbox.air.timeScale)) === 1);
await page.locator('[data-action="tb-end"]').click();
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="air"]', { timeout: 15000 });
// 실내전 시험 (결정 70): 시작 → 벽 맵 → 미리 놓은 적을 모두 처치 → 결과
await page.keyboard.press('Escape');
await page.locator('[data-view="cards"]').click();
await page.locator('[data-scenario="indoor"]').click();
await page.waitForSelector('.sbx-detail[data-detail="indoor"] .sbx-thumb.big [data-thumb-ready]', { timeout: 20000 });
check('실내전 카드: 맵·모두 처치 조건', (await page.locator('[data-field="q-interior"] option:checked').textContent()).includes('비행체') && (await page.locator('[data-field="q-clear"]').getAttribute('aria-pressed')) === 'true');
await ev(() => (document.querySelector('.sbx-body').scrollTop = 0));
await shot('14-indoor-detail');
await page.locator('[data-action="scenario-start"]').click();
await page.waitForFunction(() => window.__sl.app.mode === 'run');
st = await ev(() => { const s = window.__sl.app.state; return { walls: !!s.walls, paused: s.sandbox.spawnPaused, left: s.enemies.filter((e) => e.alive).length, inv: s.sandbox.invincible }; });
check('실내전 런: 벽 맵·생성 표 멈춤·미리 놓은 적', st.walls && st.paused && st.left >= 21, JSON.stringify(st));
if (!st.inv) await page.locator('[data-field="tb-invincible"]').click();
await page.locator('.sbx-mini[data-speed="4"]').click();
await wait(2500);
await shot('15-indoor-run');
await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 90000 });
check('실내전: 모두 처치하면 결과로', (await page.locator('.sbx-outcome').textContent()).includes('모두 처치'), await page.locator('.sbx-outcome').textContent());

// 기지 방어전 정보판은 캔버스 그림이라 HUD(DOM)와 저절로 비키지 않는다: 해상도마다 겹치는 조각을 찾는다.
// 자리가 가장 모자란 경우로 본다: 두 줄 무전, 장전 외침 세 줄, 작은·큰 미니맵, 지도가 가장 높은 깊은 기지
const heights = {};
for (const card of ['defend-base', 'defend-deep']) {
  let tall = 0;
  await page.keyboard.press('Escape'); // 결과 → 설정
  await page.locator('[data-view="cards"]').click();
  await page.locator(`[data-scenario="${card}"]`).click();
  await page.locator('.sbx-seed input').first().fill('1'); // 시드에 따라 노려지는 시설이 달라 지도 높이가 바뀐다. 1은 깊은 기지에서 가장 높다
  await page.locator('.sbx-seed input').first().dispatchEvent('change');
  await page.locator('[data-action="scenario-start"]').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state.objective.kind === 'defend');
  await ev(() => window.__sl.tank());
  for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const seen = [];
    for (const map of ['small', 'large']) {
      for (let i = 0; i < 3 && (await ev(() => document.querySelector('.minimap').dataset.mode)) !== map; i++) {
        await page.keyboard.press('KeyV');
        await wait(150);
      }
      await wait(600); // 자리 재기(0.25초마다)와 미니맵 갱신
      const r = await ev(() => {
        const radio = document.querySelector('.op-radio');
        radio.classList.remove('hidden');
        radio.lastElementChild.textContent = '본부: 땅이 울린다. 놈들이 시설 아래로 굴을 판다. 다음 방으로 이동하라.';
        const chat = document.querySelector('.tac-chatter');
        chat.innerHTML = '<div class="tac-chat"><span class="tac-chat-name">시험 3 "망치"</span><span class="tac-chat-text">탄창 비었다! 벨트 갈아 끼운다, 엄호해!</span></div>'.repeat(3);
        const p = window.__sl.guideInfo().panel;
        const box = (n) => n.getBoundingClientRect();
        const parts = ['.pause-btn', '.audio-ctl', '.tac-chatter', '.sbx-toolbar', '.minimap', '.op-radio', '.tac-bar', '.op-objective', '.bars', '.side', '.timer', '.sb-card'];
        const missing = parts.filter((q) => ![...document.querySelectorAll(q)].some((n) => box(n).width > 0));
        const hit = p ? parts.filter((q) => [...document.querySelectorAll(q)].some((n) => box(n).width > 0 && box(n).left < p.right && box(n).right > p.left && box(n).top < p.bottom && box(n).bottom > p.top)) : [];
        const inside = !!p && p.left >= 0 && p.top >= 0 && p.right <= innerWidth && p.bottom <= innerHeight;
        return { map: document.querySelector('.minimap').dataset.mode, panel: p && [p.left, p.top, p.right, p.bottom].map(Math.round), inside, hit, missing };
      });
      seen.push(r);
      if (r.panel) tall = Math.max(tall, r.panel[3] - r.panel[1]);
      await shot(`16-${card}-${width}-${map}`);
    }
    check(`${card} ${width}×${height}: 정보판이 화면 안에 있고 HUD 와 겹치지 않음`, seen.every((r, i) => r.map === ['small', 'large'][i] && r.inside && r.hit.length === 0 && r.missing.length === 0), JSON.stringify(seen));
  }
  heights[card] = tall;
  await page.locator('[data-action="tb-end"]').click();
  await page.waitForSelector('.sandbox-screen:not(.hidden) [data-result="ground"]', { timeout: 8000 });
}
check('깊은 기지의 정보판이 보통 기지보다 높다 (자리가 가장 모자란 경우를 봤다)', heights['defend-deep'] > heights['defend-base'], JSON.stringify(heights));
await ev(() => localStorage.removeItem('sl-minimap'));
await page.setViewportSize({ width: 1440, height: 900 });

// ---------- 6. 분리 원칙: 캠페인 저장 그대로 ----------
await page.locator('.sbx-head [data-action="back"]').click();
await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
const after = await storageDump();
check('분리: 캠페인 저장 바이트 동일', after[SAVE_KEY] === before[SAVE_KEY]);
const changed = Object.keys(after).filter((k) => after[k] !== before[k]);
check('분리: 바뀐 저장 키는 테스트 모드 키뿐 (설정·저장한 상황)', JSON.stringify(changed) === JSON.stringify([SANDBOX_KEY, 'survivors-lab:sandbox:saves']), JSON.stringify(changed));

// ---------- 7. 캠페인 런에는 도구 막대·보조 기능 없음 ----------
await page.locator('[data-menu="continue"]').click();
await wait(300);
// 스모크와 같은 경로: 지구본(첫 화면) → 작전실 → 스토리 작전 → 출격
await page.locator('.sc-btn[data-shortcut="ops"]').click();
await wait(200);
await page.locator('.mission-card.story').first().click();
await page.getByRole('button', { name: '출격 준비로' }).last().click();
await wait(200);
await page.locator('.launch-go').click();
await wait(800);
st = await ev(() => ({ mode: window.__sl.app.mode, sandbox: window.__sl.app.state?.sandbox ?? null, flowRun: window.__sl.app.flowRun, hook: window.__sl.app.sandboxRun }));
check('캠페인 런: 보조 기능·도구 막대 없음', st.mode === 'run' && st.flowRun === true && st.sandbox === null && st.hook === null && (await page.locator('.sbx-toolbar').count()) === 0, JSON.stringify(st));

check('콘솔·페이지 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed === 0 ? '\n테스트 모드 E2E 전부 통과' : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
