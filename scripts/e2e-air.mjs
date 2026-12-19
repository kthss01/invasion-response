// 공중전 E2E: 헤드리스 Chrome 으로 공중전 미리보기(?air=)를 띄워 조작·레벨업·일시정지·보스·결과·철수·
// 무장별 화면을 확인하고 스크린샷을 남긴다. 배포 빌드(dist)에 공중전 디버그 훅이 없는지도 확인한다.
// 사용법: node scripts/e2e-air.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/survivors-lab/';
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
await wait(700);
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

// ---------- 3. 레벨업 카드 ----------
await page.evaluate(() => {
  const st = window.__air.handle.state;
  // 카드 하나만 확인하도록 주변 에너지 조각·대기 레벨업을 비운다
  for (const g of st.shards) g.alive = false;
  st.pendingLevelUps = 0;
  st.xp = st.xpToNext;
});
await page.waitForSelector('.air-levelup', { timeout: 3000 });
s = await snap();
check('레벨업 3택 카드 표시, 시뮬레이션 정지', s.screen === 'levelup' && (await page.locator('.air-card').count()) === s.choices.length && s.choices.length >= 2);
await shot('2-levelup');
const t0 = s.time;
await wait(450); // 입력 보호 시간
await page.keyboard.press('Digit1');
await wait(150);
s = await snap();
check('1 키로 카드 선택 후 재개', s.screen === 'run' && (await page.locator('.air-levelup').count()) === 0, `screen ${s.screen}`);
check('선택 창 동안 시간이 멈춰 있었다', s.time - t0 < 0.4, `${t0} → ${s.time}`);

// ---------- 4. 일시정지 ----------
await page.keyboard.press('Escape');
await page.waitForSelector('.air-pause', { timeout: 2000 });
check('Esc 짧게 → 일시정지 창', (await snap()).screen === 'paused');
check('일시정지 동안 음악 모드 airPaused (app.ts 모드보다 앞섬)', (await audioMode()) === 'airPaused', String(await audioMode()));
await page.keyboard.press('Escape');
await wait(100);
check('Esc 다시 → 재개', (await snap()).screen === 'run');
check('재개하면 음악 모드 air', (await audioMode()) === 'air', String(await audioMode()));

// ---------- 5. 모선: 출격구 발진·탄막 ----------
await wait(2600);
s = await snap();
const launches = await page.evaluate(() => ({ open: window.__air.eventCounts.hangarOpen ?? 0, launch: window.__air.eventCounts.hangarLaunch ?? 0 }));
check('모선 출격구가 열리고 작은 비행체 발진', launches.open > 0 && launches.launch > 0, JSON.stringify(launches));
check('교전 시간 감소', s.boss !== null && s.contactLeft < 60, JSON.stringify({ boss: s.boss, contactLeft: s.contactLeft }));
// 스크린샷이 레벨업 카드에 가리지 않게 대기 레벨업을 비우고 떠 있는 카드는 고른다
await page.evaluate(() => {
  const st = window.__air.handle.state;
  st.pendingLevelUps = 0;
  st.xp = 0;
  for (const g of st.shards) g.alive = false;
});
await page.waitForFunction(() => {
  const h = window.__air.handle;
  if (h.screen === 'levelup') h.choose(0);
  return h.screen === 'run';
}, null, { timeout: 3000, polling: 200 }).catch(() => {});
// 예고 표시가 잡히도록 다음 예고 시점에 맞춰 찍는다
await page.waitForFunction(() => window.__air.handle.state.boss?.attack && window.__air.handle.state.boss.attack.t < 0.5, null, { timeout: 5000 }).catch(() => {});
await wait(250);
await shot('3-boss-telegraph');
await wait(700);
s = await snap();
check('모선 탄막 발사 (적 탄 존재)', s.enemyShots > 0 || (await page.evaluate(() => window.__air.eventCounts.bossFire ?? 0)) > 0);
await shot('4-boss-barrage');

// ---------- 6. 결과 화면과 보고 ----------
await page.evaluate(() => {
  const st = window.__air.handle.state;
  st.boss.hp = 1;
  st.craft[0].hull = st.craft[0].hullMax;
  // HP 를 한 번에 내리면 남은 군집이 한꺼번에 나와 유도탄이 그쪽을 노린다: 대기 웨이브·작은 비행체를 걷고 모선 가까이 둔다
  st.pendingSwarms = [];
  st.pendingFormations = [];
  st.pendingMines = [];
  for (const e of st.escorts) e.alive = false;
  for (const g of st.shards) g.alive = false;
  st.pendingLevelUps = 0;
  st.xp = 0;
  st.craft[0].x = st.boss.x;
  st.craft[0].y = st.boss.y + st.boss.radius + 180;
});
// 이미 떠 있던 레벨업 카드가 있으면 고르고 진행한다
await page.waitForFunction(() => {
  const h = window.__air.handle;
  if (h.screen === 'levelup') h.choose(0);
  return h.screen === 'result';
}, null, { timeout: 8000, polling: 200 }).catch(() => {});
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
  r && r.outcome === 'shotDown' && r.crashSite?.missionKind === 'recover' && r.crashSite.expiresInHours === 48 && r.bossHpFracAfter === 0 && r.interceptorId === 'dev-1' && r.escortKills > 0,
  JSON.stringify(r),
);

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

// ---------- 10. 실시간 봇 완주 (소형 정찰선) ----------
await page.evaluate(() => window.__air.start({ ufo: 'scoutSmall', seed: 1, bot: true, skipResult: true }));
await page.waitForFunction(() => window.__air.handle?.screen === 'run');
await page.evaluate(() => window.__air.fastForwardAuto(30));
await page.waitForFunction(() => window.__air.reports.length >= 3, null, { timeout: 60000 });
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
