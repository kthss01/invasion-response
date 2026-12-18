// E2E 전용 빌드(vite build --mode e2e)에서 전체 흐름을 검증한다.
// 시작 → 레벨업 선택 → 일시정지 → 보스 등장 → 승리 → 재도전 → 패배 → 타이틀
// 6분을 실시간으로 기다리지 않도록 검증 훅으로 시뮬레이션을 앞당긴다.
// 사용법: node scripts/e2e.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/survivors-lab/';
const shotDir = process.argv[3];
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/e2e-${n}.png` });
const snap = () => page.evaluate(() => window.__sl.snapshot());
const visible = (name) => page.getByRole('heading', { name }).isVisible();

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
check('QA-01 타이틀', await visible('Survivors Lab'));

// 시작: Enter 한 번에 런이 한 번만 시작되는지 (포커스된 버튼 기본 동작과 중복 방지)
await page.evaluate(() => {
  const app = window.__sl.app;
  window.__starts = 0;
  const orig = app.startRun.bind(app);
  app.startRun = (...a) => {
    window.__starts++;
    return orig(...a);
  };
});
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
check('QA-01 시작', (await snap()).mode === 'run');
check('Enter 1회 = 시작 1회', (await page.evaluate(() => window.__starts)) === 1, `starts=${await page.evaluate(() => window.__starts)}`);

// HUD 일시정지 버튼(마우스)
await page.getByRole('button', { name: /일시정지 \(Esc\)/ }).click();
await page.waitForTimeout(150);
check('HUD 일시정지 버튼', (await snap()).mode === 'paused');
await page.keyboard.press('Escape');
await page.waitForTimeout(150);

// 레벨업: 플레이어 위치에 XP 를 놓아 2레벨 상승을 유도
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.gems.push({ x: s.player.x, y: s.player.y, value: 15, alive: true });
});
await page.waitForTimeout(400);
let s = await snap();
check('QA-04 레벨업 창 표시', s.phase === 'levelup' && (await page.locator('.card').count()) === 3, `level=${s.level}`);
await shot('levelup');
const tBefore = s.time;
await page.waitForTimeout(500);
check('QA-04 선택 중 시간 정지', (await snap()).time === tBefore);
await page.keyboard.press('Digit1');
await page.waitForTimeout(250);
s = await snap();
check('QA-04 연속 레벨업 두 번째 창', s.phase === 'levelup');
await page.locator('.card').nth(1).click();
await page.waitForTimeout(250);
s = await snap();
check('QA-04 선택 후 재개', s.phase === 'playing' && (await page.locator('.screen:not(.hidden)').count()) === 0);

// 일시정지 / 레벨업 중 일시정지 요청 무시
await page.keyboard.press('KeyP');
await page.waitForTimeout(200);
check('QA-09 일시정지', (await snap()).mode === 'paused' && (await visible('일시정지')));
await page.getByRole('button', { name: /계속하기/ }).click();
await page.waitForTimeout(200);
check('QA-09 재개', (await snap()).mode === 'run');

// 보스 등장까지 앞당김 (무적 상태로)
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.player.hp = s.player.maxHp = 1e9;
  window.__sl.fastForwardAuto(300.05 - s.time);
});
await page.waitForTimeout(400);
s = await snap();
check('QA-06 300초 보스 등장', s.bossSpawned && s.time >= 300, `time=${s.time.toFixed(2)}`);
check('QA-06 보스 출현 배너·체력바', (await page.locator('.banner:not(.hidden)').count()) === 1 && (await page.locator('.boss-bar:not(.hidden)').count()) === 1);
await shot('boss');

// 보스 예고 화면 확인
await page.evaluate(() => {
  const s = window.__sl.app.state;
  while (s.boss.brain.mode !== 'telegraph') window.__sl.fastForwardAuto(1 / 60);
  s.player.hp = s.player.maxHp = 100;
  s.player.hp = 100;
});
await page.waitForTimeout(150);
await shot('telegraph');

// 보스 처치 → 승리
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.player.hp = s.player.maxHp = 1e9;
  s.boss.hp = 1;
});
await page.waitForFunction(() => window.__sl.app.mode === 'result', null, { timeout: 10000 });
s = await snap();
check('QA-07 보스 처치 시 승리 결과', s.outcome?.result === 'victory' && (await visible('임무 성공')));
await shot('victory');

// 재도전 → 상태 초기화 (Enter 1회 = 재시작 1회)
await page.evaluate(() => (window.__starts = 0));
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
s = await snap();
check('QA-08 재도전 초기화', s.mode === 'run' && s.time < 1 && s.level === 1 && s.kills === 0 && !s.bossSpawned && s.hp === 100, JSON.stringify(s));
check('결과 화면 Enter 1회 = 재시작 1회', (await page.evaluate(() => window.__starts)) === 1);
check('QA-08 HUD 초기화', /^0:0[01]$/.test(await page.locator('.timer span').first().textContent()));

// 사망 → 패배
await page.evaluate(() => (window.__sl.app.state.player.hp = 0));
await page.waitForFunction(() => window.__sl.app.mode === 'result', null, { timeout: 5000 });
s = await snap();
check('QA-07 HP 0 패배 결과', s.outcome?.reason === 'death' && (await visible('임무 실패')));
await shot('defeat');

// 시간 초과 패배
await page.getByRole('button', { name: /재도전/ }).click();
await page.waitForTimeout(200);
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.player.hp = s.player.maxHp = 1e9;
  window.__sl.fastForwardAuto(301);
  s.boss.hp = s.boss.maxHp = 1e12; // 시간 초과를 검증하기 위해 보스가 죽지 않게 한다
  window.__sl.fastForwardAuto(100);
});
await page.waitForFunction(() => window.__sl.app.mode === 'result', null, { timeout: 5000 });
s = await snap();
check('QA-07 360초 시간 초과 패배', s.outcome?.reason === 'timeout' && Math.abs(s.time - 360) < 1e-6, `time=${s.time}`);

// 타이틀 복귀
await page.getByRole('button', { name: '타이틀로' }).click();
await page.waitForTimeout(200);
check('타이틀 복귀', (await snap()).mode === 'title' && (await visible('Survivors Lab')));

// 여러 번 재시작 후에도 오류 없음
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  await page.evaluate(() => (window.__sl.app.state.player.hp = 0));
  await page.waitForFunction(() => window.__sl.app.mode === 'result');
  await page.getByRole('button', { name: '타이틀로' }).click();
}
check('QA-08 5회 반복 재시작', (await snap()).mode === 'title');

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
