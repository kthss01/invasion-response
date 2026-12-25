// 공중전 E2E: 헤드리스 Chrome 으로 공중전 미리보기(?air=)를 띄워 조작·레벨업·일시정지·보스·결과·철수·
// 무장별 화면을 확인하고 스크린샷을 남긴다. 배포 빌드(dist)에 공중전 디버그 훅이 없는지도 확인한다.
// 사용법: node scripts/e2e-air.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/air-${n}.png` });
const snap = () => page.evaluate(() => window.__air.snapshot());
const wait = (ms) => page.waitForTimeout(ms);
const sep = url.includes('?') ? '&' : '?';
const audioMode = () => page.evaluate(() => globalThis.__slAudio?.mode);

// ---------- 1. 주소 쿼리 진입과 조작 ----------
await page.goto(`${url}${sep}air=scoutSmall&seed=3`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__air?.handle?.screen === 'run');
let s = await snap();
check('?air= 로 공중전 화면 진입, 출격 직후 모선이 전장에 있다 (결정 41)', s.screen === 'run' && s.phase === 'playing' && s.stage === 'engage' && s.boss !== null, JSON.stringify({ screen: s.screen, stage: s.stage, boss: s.boss }));
check('픽셀 스프라이트 굽기 성공', s.sprites.ready === true, JSON.stringify(s.sprites));
check('공중전 캔버스가 화면을 덮는다', await page.locator('.air-root canvas').isVisible());
const x0 = s.x;
await page.keyboard.down('KeyD');
// 첫 프레임들은 그림 굽기로 느릴 수 있어 시간이 아니라 움직인 거리를 기다린다
await page.waitForFunction((x) => window.__air.snapshot().x > x + 80, x0, { timeout: 4000 }).catch(() => {});
await page.keyboard.up('KeyD');
s = await snap();
check('D 키로 오른쪽 이동 (관성)', s.x > x0 + 80, `x ${x0} → ${s.x}`);
check('키 입력이 아래 지상 앱으로 새지 않는다', (await page.evaluate(() => window.__sl?.app.mode)) === 'title');
await page.keyboard.down('KeyW');
await wait(500);
await page.keyboard.up('KeyW');
s = await snap();
check('기수가 이동 방향(위)으로 선회', Math.abs(s.heading + Math.PI / 2) < 0.6, `heading ${s.heading}`);

// ---------- 1-2. 조종 (결정 42): 회피 기동·부스트·마우스 조준 ----------
const roll0 = await page.evaluate(() => window.__air.eventCounts.roll ?? 0);
await page.keyboard.down('KeyA');
await wait(150);
await page.keyboard.press('Space');
await wait(60);
s = await snap();
await page.keyboard.up('KeyA');
const rolls = (await page.evaluate(() => window.__air.eventCounts.roll ?? 0)) - roll0;
check('Space → 회피 기동 (무적·횟수 소모)', rolls === 1 && s.invuln > 0 && s.rollCharges === s.rollMax - 1, JSON.stringify({ rolls, invuln: s.invuln, charges: s.rollCharges }));
await page.keyboard.down('KeyS');
await page.keyboard.down('ShiftLeft');
await wait(600);
s = await snap();
await page.keyboard.up('ShiftLeft');
await page.keyboard.up('KeyS');
check('Shift 누르고 이동 → 부스트 (게이지 소모, 속도 상승)', s.boosting === true && s.boost < 1 && s.speed > 400, JSON.stringify({ boosting: s.boosting, boost: s.boost, speed: s.speed }));
await page.mouse.move(1100, 360);
await wait(150);
s = await snap();
check('마우스를 움직이면 수동 조준 (오른쪽)', s.aim !== null && Math.abs(s.aim) < 0.8, `aim ${s.aim}`);
await page.mouse.click(640, 360, { button: 'right' });
await wait(80);
check('우클릭 → 회피 기동', (await page.evaluate(() => window.__air.eventCounts.roll ?? 0)) - roll0 >= 2 || (await snap()).rollCharges === 0);
await shot('0-controls');
await page.evaluate(() => {
  // 다음 확인이 자동 조준으로 진행되게 마우스 조준 유효 시간을 넘긴다 (봇 빨리 감기는 조준을 쓰지 않는다)
  window.__air.handle.state.aimAngle = null;
});

// ---------- 2. 교전 화면 ----------
await page.evaluate(() => window.__air.fastForwardAuto(14));
await wait(900);
s = await snap();
const launched = await page.evaluate(() => window.__air.eventCounts.hangarLaunch ?? 0);
// 처치가 빨라 찍는 순간 화면에 남은 적이 0일 수 있다: 발진 횟수와 처치 수로 본다
check('모선이 내보낸 작은 비행체가 몰려오고 처치된다', launched > 0 && s.kills > 0, `launches ${launched}, escorts ${s.escorts}, kills ${s.kills}`);
await shot('1-approach');

// ---------- 3. 런 안 성장 없음 (결정 47) ----------
s = await snap();
check('처치해도 레벨업 창·카드가 없고 진행이 멈추지 않는다', s.screen === 'run' && (await page.locator('.air-levelup, .air-card').count()) === 0 && (await page.evaluate(() => window.__air.eventCounts.levelUp ?? 0)) === 0, `screen ${s.screen}`);
check('조종 파일럿 숙련이 상태에 실린다 (개발용 파일럿)', s.pilot?.callsign === '서리' && s.skills?.aim === 2, JSON.stringify({ pilot: s.pilot, skills: s.skills }));

// ---------- 4. 일시정지 ----------
await page.keyboard.press('Escape');
await page.waitForSelector('.air-pause', { timeout: 2000 });
check('Esc 짧게 → 일시정지 창', (await snap()).screen === 'paused');
check('일시정지 창에 마지막 일격 안내와 T 키', /미사일로 끝내면 공중 폭파.*포로 끝내면 추락.*미사일 보류·해제 T/.test(await page.locator('.air-pause').innerText()));
await shot('2-pause');
await page.waitForFunction(() => globalThis.__slAudio?.mode === 'airPaused', null, { timeout: 2000 }).catch(() => {}); // 음악 모드는 다음 프레임에 바뀐다
check('일시정지 동안 음악 모드 airPaused (app.ts 모드보다 앞섬)', (await audioMode()) === 'airPaused', String(await audioMode()));
await page.keyboard.press('Escape');
await wait(100);
check('Esc 다시 → 재개', (await snap()).screen === 'run');
check('재개하면 음악 모드 air', (await audioMode()) === 'air', String(await audioMode()));

// ---------- 5. 모선: 출격구 발진·탄막 ----------
// 여기까지 자동 사격으로 HP 가 200 아래까지 준다. 그대로 두면 다음 공격 예고를 기다리는 동안 모선이 먼저 격추되고(게임 시간 24초 무렵),
// 예고가 오지 않아 추락 연출까지 끝나 버린다. HP 를 채워 6절에서 정한 때에 격추한다
await page.evaluate(() => {
  const b = window.__air.handle.state.boss;
  b.hp = b.maxHp;
});
await wait(2600);
s = await snap();
const launches = await page.evaluate(() => ({ open: window.__air.eventCounts.hangarOpen ?? 0, launch: window.__air.eventCounts.hangarLaunch ?? 0 }));
check('모선 출격구가 열리고 작은 비행체 발진', launches.open > 0 && launches.launch > 0, JSON.stringify(launches));
check('교전 시간 감소', s.boss !== null && s.contactLeft < 60, JSON.stringify({ boss: s.boss, contactLeft: s.contactLeft }));
// 예고 표시가 잡히도록 다음 예고 시점에 맞춰 찍는다
await page.waitForFunction(() => window.__air.handle.state.boss?.attack && window.__air.handle.state.boss.attack.t < 0.5, null, { timeout: 5000 }).catch(() => {});
await wait(250);
await shot('3-boss-telegraph');
await wait(700);
s = await snap();
check('모선 탄막 발사 (적 탄 존재)', s.enemyShots > 0 || (await page.evaluate(() => window.__air.eventCounts.bossFire ?? 0)) > 0);
await shot('4-boss-barrage');

// ---------- 6. 결과 화면과 보고: 포로 끝내면 추락 ----------
/** 격추 연출이 sec 초 진행되면 게임 시간을 멈춘다. 검사가 느려도 연출 중간을 보고 건너뛸 수 있다 */
const freezeFallAt = (sec) =>
  page.evaluate((at) => {
    const run = window.__air.handle;
    const total = 3.8; // AIR_RUN.bossDeathTime
    run.timeScale = 1;
    const freeze = () => {
      const left = run.state.boss?.dyingLeft ?? -1;
      if (left >= 0 && left <= total - at) run.timeScale = 0;
      else if (run.screen === 'run') requestAnimationFrame(freeze);
    };
    requestAnimationFrame(freeze);
  }, sec);
const frozen = () => page.waitForFunction(() => window.__air.handle.timeScale === 0, null, { timeout: 15000 }).catch(() => {});
/** 대기 웨이브·작은 비행체를 걷고 모선 바로 아래에 둔다 */
const faceBoss = (gap) =>
  page.evaluate((d) => {
    const st = window.__air.handle.state;
    st.pendingSwarms = [];
    st.pendingFormations = [];
    st.pendingMines = [];
    for (const e of st.escorts) e.alive = false;
    st.craft[0].hull = st.craft[0].hullMax;
    st.craft[0].x = st.boss.x;
    st.craft[0].y = st.boss.y + st.boss.radius + d;
  }, gap);

check('격추 전 모선이 살아 있다', await page.evaluate(() => window.__air.handle.state.boss.alive && window.__air.handle.state.boss.dyingLeft < 0));
await page.keyboard.press('KeyT');
await wait(80);
check('T → 미사일 보류', (await snap()).missileHold === true);
await freezeFallAt(1.4);
// HP 를 한 번에 내리면 남은 군집이 한꺼번에 나와 포가 그쪽을 노리므로 걷어 낸다. 이미 날아가던 미사일도 없애 포로 끝낸다
await faceBoss(180);
await page.evaluate(() => {
  const st = window.__air.handle.state;
  st.shots = st.shots.filter((x) => x.kind !== 'missile');
  st.boss.hp = 1;
});
// 추락 연출 (결정 48): 격추 뒤 기울며 떨어지는 중간을 찍고, Space 로 건너뛴다
await frozen();
const crashMid = await page.evaluate(() => ({ dying: window.__air.handle.state.boss?.dyingLeft ?? -1, fall: window.__air.handle.state.boss?.fall, escorts: window.__air.handle.state.escorts.filter((e) => e.alive).length, screen: window.__air.handle.screen }));
check('포로 격추 → 추락 연출 진행 중 (결과 화면 전, 통제 잃은 작은 비행체 정리 중)', crashMid.dying > 0.5 && crashMid.fall === 'crash' && crashMid.screen === 'run', JSON.stringify(crashMid));
check('추락 중에는 조준 표시가 남지 않는다', await page.evaluate(() => { const s = window.__air.handle.state; return s.craft.every((c) => c.lock === null && c.seek === null); }));
await shot('5a-crash');
const skipFrom = await page.evaluate(() => window.__air.handle.state.time);
await page.keyboard.press('Space');
await page.evaluate(() => (window.__air.handle.timeScale = 1));
await page.waitForFunction(() => window.__air.handle?.screen === 'result', null, { timeout: 8000, polling: 50 }).catch(() => {});
const skip = await page.evaluate((from) => ({ sec: +(window.__air.handle.state.time - from).toFixed(2), skipped: window.__air.eventCounts.crashSkipped ?? 0, crashed: window.__air.eventCounts.bossCrashed ?? 0 }), skipFrom);
// 건너뛰지 않으면 게임 시간 2.4초가 남아 있다
check('Space → 추락 연출 건너뛰기 (충돌 이벤트 1회, 게임 시간 1초 안에 결과)', skip.sec > 0 && skip.sec < 1 && skip.skipped === 1 && skip.crashed === 1, JSON.stringify(skip));
await page.waitForSelector('.air-result', { timeout: 2000 }).catch(async (e) => {
  console.log('결과 화면 대기 실패 상태:', JSON.stringify(await snap()), JSON.stringify(await page.evaluate(() => ({ aim: window.__air.handle.state.aimAngle, dying: window.__air.handle.state.boss?.dyingLeft }))));
  throw e;
});
s = await snap();
check('모선 격추 → 결과 화면', s.outcome === 'shotDown' && s.screen === 'result');
check('결과 화면에 추락지 회수 작전 표시', (await page.locator('.air-result').innerText()).includes('추락지 회수'));
await shot('5-result');
await page.keyboard.press('Enter');
await wait(200);
const reports = await page.evaluate(() => window.__air.reports);
const r = reports[0];
check('확인 → 화면 정리, onEnd(AirReport) 호출', (await page.locator('.air-root').count()) === 0 && reports.length === 1);
check(
  'AirReport 계약 필드',
  r && r.outcome === 'shotDown' && r.crashSite?.missionKind === 'recover' && r.crashSite.expiresInHours === 48 && r.crashSite.breakup === undefined && r.bossHpFracAfter === 0 && r.interceptorId === 'dev-1' && r.escortKills > 0,
  JSON.stringify(r),
);

// ---------- 6-2. 미사일로 끝내면 공중 폭파 → 잔해 회수 ----------
await page.evaluate(() => window.__air.start({ ufo: 'transport', weapon: 'air-cannon', missile: 'air-missile', seed: 3 }));
await page.waitForFunction(() => window.__air.handle?.screen === 'run');
await wait(1200);
await faceBoss(240);
await wait(500);
await freezeFallAt(0.5);
await page.evaluate(() => window.__air.shootDown('air-missile'));
await frozen();
const fall = () => page.evaluate(() => ({ fall: window.__air.handle.state.boss?.fall, dying: window.__air.handle.state.boss?.dyingLeft, broke: window.__air.eventCounts.bossBrokeUp ?? 0, crashed: window.__air.eventCounts.bossCrashed ?? 0, screen: window.__air.handle.screen }));
let f = await fall();
check('미사일로 격추 → 공중 폭파 연출 (부서지기 전에는 선체가 남아 있다)', f.fall === 'breakup' && f.broke === 0 && f.screen === 'run', JSON.stringify(f));
await shot('5b-breakup-hull');
await freezeFallAt(1);
await frozen();
f = await fall();
check('선체가 공중에서 한 번 부서지고 지면 충돌은 없다', f.broke === 1 && f.crashed === 0 && f.screen === 'run', JSON.stringify(f));
await shot('5c-breakup-burst');
await freezeFallAt(2.2);
await frozen();
await shot('5d-breakup-fall');
await page.evaluate(() => (window.__air.handle.timeScale = 1));
await page.waitForSelector('.air-result', { timeout: 8000 });
const breakText = await page.locator('.air-result').innerText();
check('결과 화면: 모선 공중 폭파, 잔해 회수 작전 (72시간, 합금)', breakText.includes('모선 공중 폭파') && breakText.includes('잔해 회수 작전') && breakText.includes('72시간 안에 출동 · 합금 45') && !breakText.includes('추락지'), breakText.replaceAll('\n', ' / '));
await shot('5e-breakup-result');
await page.keyboard.press('Enter');
await wait(200);
const broke = (await page.evaluate(() => window.__air.reports)).at(-1);
check('AirReport: 부품 보존 0, breakup 표시', broke.outcome === 'shotDown' && JSON.stringify(broke.crashSite) === JSON.stringify({ ufoClass: 'transport', missionKind: 'recover', expiresInHours: 72, salvageFrac: 0, breakup: true }), JSON.stringify(broke.crashSite));

// ---------- 7. Esc 길게 → 철수 ----------
await page.evaluate(() => window.__air.start({ ufo: 'scoutLarge', seed: 5 }));
await page.waitForFunction(() => window.__air.handle?.screen === 'run');
await wait(300);
await page.keyboard.down('Escape');
await wait(1250);
await page.keyboard.up('Escape');
await page.waitForSelector('.air-result', { timeout: 4000 });
s = await snap();
check('Esc 1초 길게 → 철수(aborted), 기체 보존', s.outcome === 'aborted' && s.hull > 0);
check('결과 화면 음악 모드 airResult', (await audioMode()) === 'airResult', String(await audioMode()));
await page.keyboard.press('Enter');
await wait(100);
check('화면을 닫으면 앱 화면 모드로 돌아간다', !/^air/.test(String(await audioMode())), String(await audioMode()));

// ---------- 8. 전투함: 방패정 보호막 + 펄스 포 ----------
await page.evaluate(() => window.__air.start({ ufo: 'warship', hull: 'interceptor-adv', weapon: 'air-pulse', modules: ['mod-dodge', 'mod-plating'], seed: 2 }));
await page.waitForFunction(() => window.__air.handle?.screen === 'run');
await wait(1500);
s = await snap();
const guards = await page.evaluate(() => window.__air.handle.state.escorts.filter((e) => e.guarding && e.alive).length);
check('전투함: 출격 직후 방패정 3 전개, 보호막 표시', s.boss?.shielded === true && guards === 3, JSON.stringify({ boss: s.boss, guards }));
check('보조 모듈 칸, 회피 장치 장착 시 회피 기동 2회', s.modules.length === 2 && s.rollMax === 2, JSON.stringify({ modules: s.modules.length, rollMax: s.rollMax }));
await shot('6-warship-shield');

// ---------- 9. 무장별 화면 (레이저·기관포·융합 창) ----------
for (const [weapon, hull, name] of [
  ['air-laser', 'interceptor', '7-laser'],
  ['air-cannon', 'interceptor', '8-cannon'],
  ['air-lance', 'interceptor-adv', '9-lance'],
]) {
  await page.evaluate(([w, h]) => window.__air.start({ ufo: 'abductor', weapon: w, hull: h, seed: 4, bot: true }), [weapon, hull]);
  await page.waitForFunction(() => window.__air.handle?.screen === 'run');
  await page.evaluate(() => window.__air.fastForwardAuto(20));
  await wait(1800);
  s = await snap();
  check(`${weapon}: 실시간 봇 조종으로 교전`, s.kills > 0 && s.playerShots + (s.escorts >= 0 ? 0 : 1) >= 0, `kills ${s.kills}`);
  await shot(name);
}
await page.evaluate(() => window.__air.stop());

// ---------- 9-2. 편대와 미사일 (결정 56): 명령 키, 대형 직접 발사, 부위 파괴, 조종 인계, 기체별 결과 ----------
await page.evaluate(() => window.__air.start({ ufo: 'transport', weapon: 'air-laser', missile: 'air-missile-heavy', wing: ['air-cannon+air-missile-multi', 'air-laser+air-missile'], modules: ['mod-dodge'], seed: 6 }));
await page.waitForFunction(() => window.__air.handle?.screen === 'run');
s = await snap();
check('3기 편대: 기체마다 주무장과 미사일', s.craft.length === 3 && s.craft.map((c) => c.missile).join() === 'air-missile-heavy,air-missile-multi,air-missile', JSON.stringify(s.craft.map((c) => [c.weapon, c.missile])));
await page.keyboard.press('Digit1');
await wait(80);
check('1 → 모선 집중 명령', (await snap()).order === 'focus');
await shot('9b-order-focus');
await page.keyboard.press('Digit3');
await wait(80);
check('3 → 모여서 방어 명령', (await snap()).order === 'guard');
// 동료가 편대장 곁(190 안)으로 모인다
await page
  .waitForFunction(() => { const [a, ...w] = window.__air.handle.state.craft; return w.every((c) => Math.hypot(c.x - a.x, c.y - a.y) <= 190); }, null, { timeout: 6000 })
  .then(() => check('모여서 방어: 동료가 편대장 곁에 붙는다', true), () => check('모여서 방어: 동료가 편대장 곁에 붙는다', false));
await shot('9c-order-guard');
await page.keyboard.press('Digit2');
await wait(80);
check('2 → 호위기 처리 명령', (await snap()).order === 'escort');
await page.evaluate(() => {
  const st = window.__air.handle.state;
  st.craft[0].x = st.boss.x;
  st.craft[0].y = st.boss.y + st.boss.radius + 260;
  st.craft[0].hull = st.craft[0].hullMax;
});
await page.waitForFunction(() => window.__air.snapshot().craft[0].locked, null, { timeout: 8000 }).catch(() => {});
s = await snap();
check('대형 미사일은 고정돼도 스스로 쏘지 않는다', s.craft[0].locked && s.craft[0].reload === 0, JSON.stringify(s.craft[0]));
await shot('10-squadron-lock');
await page.keyboard.press('KeyR');
await wait(120);
check('R → 대형 미사일 발사, 재장전', (await snap()).craft[0].reload > 5, `reload ${(await snap()).craft[0].reload}`);
await wait(500);
await shot('11-squadron-heavy');
await page.evaluate(() => window.__air.fastForwardAuto(12));
await wait(300);
s = await snap();
check('동료가 스스로 싸운다 (모선 또는 작은 비행체에 피해)', s.craft.slice(1).every((c) => c.stats.escortDamage + c.stats.bossDamage > 0), JSON.stringify(s.craft.map((c) => c.stats)));
await shot('12-squadron-fight');
await page.evaluate(() => {
  const st = window.__air.handle.state;
  for (const c of st.craft) c.hull = c.hullMax;
  st.craft[0].invuln = 0;
  st.craft[0].hull = 1;
  // 편대장 바로 위에 적 탄을 놓아 정상 피격 경로로 격추시킨다
  st.craft[0].dashLeft = 0;
  st.enemyShots.push({ x: st.craft[0].x, y: st.craft[0].y, vx: 1, vy: 0, radius: 12, damage: 500, travelLeft: 100, alive: true, boss: true });
});
await page.waitForFunction(() => (window.__air.eventCounts.leadChanged ?? 0) > 0, null, { timeout: 4000 }).catch(() => {});
s = await snap();
check('편대장기가 격추되면 남은 기체로 조종이 넘어간다', s.screen === 'run' && s.phase === 'playing' && s.craft[0].alive && s.craft[0].slot !== 0 && s.craft.some((c) => c.slot === 0 && !c.alive), JSON.stringify(s.craft.map((c) => [c.slot, c.alive])));
await shot('13-squadron-succession');
await page.evaluate(() => {
  const st = window.__air.handle.state;
  st.pendingSwarms = [];
  st.pendingFormations = [];
  for (const e of st.escorts) e.alive = false;
  st.boss.hp = 1;
  st.boss.shielded = false;
  for (const c of st.craft) if (c.alive) c.hull = c.hullMax;
  st.craft[0].x = st.boss.x;
  st.craft[0].y = st.boss.y + st.boss.radius + 150;
});
await page.waitForSelector('.air-result', { timeout: 10000 });
const crewText = await page.locator('.air-crew').innerText();
check('결과 화면에 기체별 표 (손실 표시)', (await page.locator('.air-crew tr').count()) === 4 && crewText.includes('격추됨'), crewText.replaceAll('\n', ' / '));
await shot('14-squadron-result');
await page.keyboard.press('Enter');
await wait(150);
const wingReport = (await page.evaluate(() => window.__air.reports)).at(-1);
check('AirReport.crew: 격추 성공이어도 편대장기 손실이 드러난다', wingReport.outcome === 'shotDown' && wingReport.crew.length === 3 && wingReport.crew[0].survived === false && wingReport.crew.slice(1).some((c) => c.survived), JSON.stringify(wingReport.crew));
const reportsBefore = await page.evaluate(() => window.__air.reports.length);

// ---------- 10. 실시간 봇 완주 (소형 정찰선) ----------
await page.evaluate(() => window.__air.start({ ufo: 'scoutSmall', seed: 1, bot: true, skipResult: true }));
await page.waitForFunction(() => window.__air.handle?.screen === 'run');
await page.evaluate(() => window.__air.fastForwardAuto(30));
await page.waitForFunction((n) => window.__air.reports.length > n, reportsBefore, { timeout: 60000 });
const last = (await page.evaluate(() => window.__air.reports)).at(-1);
check('실시간 봇이 끝까지 진행해 보고를 낸다', ['shotDown', 'escaped', 'lost', 'aborted'].includes(last.outcome), JSON.stringify(last));

check('페이지 오류 없음', errors.length === 0, errors.join(' | '));

// ---------- 11. 배포 빌드에 공중전 디버그 훅이 없다 ----------
if (existsSync('dist/assets')) {
  const js = readdirSync('dist/assets').filter((f) => f.endsWith('.js')).map((f) => readFileSync(`dist/assets/${f}`, 'utf8')).join('\n');
  check('배포 빌드(dist)에 __air 훅·?air 진입 없음', !js.includes('__air') && !js.includes('installAirHooks'));
} else {
  console.log('SKIP  배포 빌드 검사 (dist 없음, npm run build 후 다시 실행)');
}

await browser.close();
console.log(failed === 0 ? '\n모든 공중전 E2E 통과' : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
