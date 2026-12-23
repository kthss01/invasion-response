// 기지 단면도 전후 비교 캡처: 같은 목업 기지, 같은 크기(1366×768, 1920×1080), 방 부분 3배 확대.
// 사용법: node scripts/shots-basebuild.mjs <E2E 빌드 URL> <폴더> <접두어(before|after)>
//   예: npm run build:e2e && node scripts/serve.mjs dist-e2e 4561 & node scripts/shots-basebuild.mjs http://localhost:4561/survivors-lab/ docs/worklogs/img/2026-12-23-basebuild-art before
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4561/survivors-lab/';
const dir = process.argv[3] ?? 'shots';
const prefix = process.argv[4] ?? 'shot';
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];

async function open(width, height, scale = 1) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

for (const [w, h] of [
  [1366, 768],
  [1920, 1080],
]) {
  const { ctx, page } = await open(w, h);
  // 기지 건설 화면 (전체 단면도)
  await page.evaluate(() => window.__sl.baseBuildMock());
  await page.waitForSelector('.basebuild-screen:not(.hidden)');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${dir}/${prefix}-basebuild-${w}.png` });
  // 전시 배치 (14종 시설이 한 화면에. 결정 57 이후에만 있다)
  if (await page.evaluate(() => typeof window.__slBaseBuild.showcase === 'function')) {
    await page.evaluate(() => window.__slBaseBuild.showcase());
    await page.waitForTimeout(2600); // 완공 연출이 끝난 뒤
    await page.screenshot({ path: `${dir}/${prefix}-showcase-${w}.png` });
    await page.evaluate(() => {
      window.__slBaseBuild.close();
      window.__sl.baseBuildMock();
    });
    await page.waitForTimeout(500);
  }
  // 지휘실 (기지 화면 + 지하 격자 위젯)
  await page.evaluate(() => {
    window.__slBaseBuild.close();
    window.__sl.baseMock();
  });
  await page.waitForSelector('.base-screen:not(.hidden)');
  await page.evaluate(() => window.__slBase.enableBaseBuild?.());
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${dir}/${prefix}-hub-${w}.png` });
  await ctx.close();
}

// 3배 확대: 1층 왼쪽 방들(발전실·관제소·승강 통로)과 연구동
{
  const { ctx, page } = await open(1366, 768, 3);
  await page.evaluate(() => window.__sl.baseBuildMock());
  await page.waitForSelector('.basebuild-screen:not(.hidden)');
  await page.waitForTimeout(900);
  const box = await page.locator('.bb-canvas').boundingBox();
  // 캔버스 위쪽 40%~80%, 가운데 65% 폭 (지상 방 아래 ~ 2층)
  await page.screenshot({
    path: `${dir}/${prefix}-zoom3x.png`,
    clip: { x: box.x + box.width * 0.05, y: box.y + box.height * 0.3, width: box.width * 0.62, height: box.height * 0.42 },
  });
  // 전시 배치 3배 확대 (B2~B4)
  if (await page.evaluate(() => typeof window.__slBaseBuild.showcase === 'function')) {
    await page.evaluate(() => window.__slBaseBuild.showcase());
    await page.waitForTimeout(2600);
    await page.screenshot({
      path: `${dir}/${prefix}-showcase-zoom3x.png`,
      clip: { x: box.x + box.width * 0.03, y: box.y + box.height * 0.42, width: box.width * 0.62, height: box.height * 0.58 },
    });
  }
  await ctx.close();
}

// 순간 연출: 3일을 넘겨 굴착 완료·승강 통로 완공이 겹치는 순간을 두 번 찍는다
{
  const { ctx, page } = await open(1366, 768);
  await page.evaluate(() => window.__sl.baseBuildMock());
  await page.waitForSelector('.basebuild-screen:not(.hidden)');
  await page.waitForTimeout(500);
  const box = await page.locator('.bb-canvas').boundingBox();
  if (await page.evaluate(() => typeof window.__slBaseBuild.showcase === 'function')) {
    // +1일 버튼을 세 번 눌러 3일을 넘긴다 (마지막 날에 굴착·승강 통로가 끝난다)
    await page.evaluate(() => {
      const one = [...document.querySelectorAll('.bb-advance button')].find((b) => b.textContent?.includes('+1'));
      for (let i = 0; i < 3; i++) one?.click();
    });
    for (const [ms, tag] of [
      [350, 'a'],
      [1250, 'b'],
    ]) {
      await page.waitForTimeout(ms === 350 ? 350 : 900);
      await page.screenshot({ path: `${dir}/${prefix}-fx-${tag}.png`, clip: { x: box.x, y: box.y + box.height * 0.45, width: box.width, height: box.height * 0.55 } });
    }
  }
  await ctx.close();
}

// 기지 방어전 손상·수리 [잠정]: 1층 연구동(1-4)을 손상 → 수리 4일 → 수리 완료. 2배 해상도로 1층 오른쪽을 찍는다
{
  const { ctx, page } = await open(1366, 768, 2);
  await page.evaluate(() => window.__sl.baseBuildMock());
  await page.waitForSelector('.basebuild-screen:not(.hidden)');
  await page.waitForTimeout(500);
  if (await page.evaluate(() => typeof window.__slBaseBuild.setDamaged === 'function')) {
    const box = await page.locator('.bb-canvas').boundingBox();
    const clip = { x: box.x + box.width * 0.42, y: box.y + box.height * 0.26, width: box.width * 0.58, height: box.height * 0.42 };
    const snap = (tag) => page.screenshot({ path: `${dir}/${prefix}-damage-${tag}.png`, clip });
    await page.evaluate(() => window.__slBaseBuild.setDamaged(1, 4, true));
    await page.waitForTimeout(250);
    await snap('a-impact');
    await page.waitForTimeout(2000);
    await snap('b-damaged');
    await page.evaluate(() => window.__slBaseBuild.setDamaged(1, 4, true, 4));
    await page.waitForTimeout(1800);
    await snap('c-repairing');
    await page.evaluate(() => {
      const one = [...document.querySelectorAll('.bb-advance button')].find((b) => b.textContent?.includes('+1'));
      for (let i = 0; i < 4; i++) one?.click();
    });
    await page.waitForTimeout(1300);
    await snap('d-repaired');
  }
  await ctx.close();
}

await browser.close();
console.log(errors.length ? `오류: ${errors.join(' | ')}` : `캡처 완료: ${dir}/${prefix}-*`);
process.exit(errors.length ? 1 : 0);
