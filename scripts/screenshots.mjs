// 테마·그래픽 확인용 스크린샷 (E2E 빌드의 검증 훅 사용).
// 타이틀 / 전투(일반 적 3종·시료·무기 3종) / 보스 돌진 예고 / 레벨업 / 결과 화면을 저장한다.
// 사용법: node scripts/screenshots.mjs <e2e 빌드 URL> <저장 폴더>
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const dir = process.argv[3] ?? 'screenshots';
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
const shot = (n) => page.screenshot({ path: `${dir}/${n}.png` });

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.waitForTimeout(300);
await shot('1-title');

// 전투: 70초 진행 후 무기 3종을 켜고 적 3종을 화면에 배치
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
await page.evaluate(() => {
  const sl = window.__sl;
  const s = sl.app.state;
  s.player.hp = s.player.maxHp = 1e9;
  sl.fastForwardAuto(70);
  s.weaponLevels = { projectile: 2, orbit: 2, pulse: 2 };
  // 촬영 중 레벨업 창이 뜨지 않도록 이 런의 수거만 잠시 끈다 (스크린샷 전용)
  s.balance = structuredClone(s.balance);
  s.savedPickup = [s.balance.player.pickupRadius, s.balance.player.magnetRadius];
  s.balance.player.pickupRadius = 0;
  s.balance.player.magnetRadius = 0;
});
await page.waitForTimeout(2500);
await shot('2-combat');
await page.evaluate(() => {
  const s = window.__sl.app.state;
  [s.balance.player.pickupRadius, s.balance.player.magnetRadius] = s.savedPickup;
});

// 레벨업 창
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.gems.push({ x: s.player.x, y: s.player.y, value: 500, alive: true });
});
await page.waitForFunction(() => window.__sl.app.state.phase === 'levelup', null, { timeout: 5000 });
await page.waitForTimeout(300);
await shot('3-levelup');
await page.keyboard.press('Digit1');

// 보스 돌진 예고
await page.evaluate(() => {
  const sl = window.__sl;
  sl.fastForwardAuto(232);
  const s = sl.app.state;
  // 빨리 감기로 쌓인 시료·근접 적을 정리해 장면을 읽기 쉽게 한다 (스크린샷 전용)
  s.gems.length = 0;
  s.enemies = s.enemies.filter((e) => e.kind === 'boss' || Math.hypot(e.x - s.player.x, e.y - s.player.y) > 220);
  s.player.invuln = 10;
});
await page.waitForTimeout(600);
await page.evaluate(() => {
  const s = window.__sl.app.state;
  // 보스를 화면 안으로 옮기고 예고 상태로 만든다
  s.boss.x = s.player.x + 260;
  s.boss.y = s.player.y - 60;
  s.boss.brain.mode = 'telegraph';
  s.boss.brain.timer = 0.3;
  const d = Math.hypot(s.player.x - s.boss.x, s.player.y - s.boss.y);
  s.boss.brain.dirX = (s.player.x - s.boss.x) / d;
  s.boss.brain.dirY = (s.player.y - s.boss.y) / d;
});
await page.waitForTimeout(120);
await shot('4-boss');

// 결과(임무 성공)
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.pendingLevelUps = 0;
  s.boss.hp = 1;
});
await page.waitForFunction(() => window.__sl.app.mode === 'result', null, { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(300);
await shot('5-result');

await browser.close();
console.log(errors.length ? `오류: ${errors.join(' | ')}` : `저장 완료: ${dir}`);
process.exit(errors.length ? 1 : 0);
