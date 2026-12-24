// 지휘소(지구 작전지도)·타이틀 전후 비교 스크린샷 (결정 49, 작업 04): 실제 캠페인 흐름(?campaign)으로 새 캠페인을 열고
// 1366×768, 1920×1080 두 크기에서 타이틀·지구 상황판(결정 74부터 지구본)·브리핑·출격 궤적·경보를 찍는다. 작전 핀이 여럿 보이도록 시험용으로 미션을 몇 개 더 넣는다(저장하지 않음).
// 사용법: node scripts/shots-command-map.mjs <E2E 빌드 URL> <스크린샷 폴더> <접두어(before|after)>
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4421/invasion-response/';
const dir = process.argv[3] ?? 'docs/worklogs/img/2026-12-23-command-map';
const tag = process.argv[4] ?? 'after';
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

for (const [w, h] of [
  [1366, 768],
  [1920, 1080],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const sep = url.includes('?') ? '&' : '?';
  await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${dir}/${tag}-title-${w}.png` });
  // 새 캠페인: 시작 설정 화면이 있으면 기본값으로 시작
  await page.getByRole('button', { name: /새 캠페인/ }).first().click();
  await page.waitForTimeout(400);
  if ((await page.locator('.title-setup').count()) > 0) {
    await page.screenshot({ path: `${dir}/${tag}-setup-${w}.png` });
    await page.locator('.setup-start').click();
  }
  await page.waitForFunction(() => window.__sl.app.mode === 'base');
  // 시험용 미션: 납치 묶음·추락지·협약 임무가 지도에 같이 보이게 (스토리 1장은 새 캠페인에 이미 있다)
  await page.evaluate(() => {
    const f = window.__sl.app.flow;
    const c = f.campaign;
    const base = c.missions[0];
    const add = (id, patch) => c.missions.push({ ...base, id, story: false, chapterId: undefined, ...patch });
    const hour = c.day * 24 + 8;
    add('shot-abd-1', { title: '항구 도시 실종 신고', origin: 'abduction', regionId: 'sa-east', groupId: 'g1', kind: 'recover', expiresAtHour: hour + 30 });
    add('shot-abd-2', { title: '국경 마을 습격', origin: 'abduction', regionId: 'eu-east', groupId: 'g1', kind: 'eliminate', expiresAtHour: hour + 30 });
    add('shot-abd-3', { title: '사막 정착촌 납치', origin: 'abduction', regionId: 'af-north', groupId: 'g1', kind: 'capture', expiresAtHour: hour + 30 });
    add('shot-crash', { title: '정찰선 추락지', origin: 'crash', regionId: 'eu-north', kind: 'recover', expiresAtHour: hour + 40 });
    add('shot-council', { title: '협약 특수 임무', origin: 'council', regionId: 'eu-west', kind: 'eliminate', expiresAtHour: hour + 70 });
    f.toCommand();
  });
  await page.waitForFunction(() => window.__sl.app.mode === 'command');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${dir}/${tag}-command-${w}.png` });
  // 작전 브리핑 (결정 49 이후 화면에만 있다): 스토리 핀을 눌러 연다
  // 지구본(결정 74)에서는 뒷면 핀을 누를 수 없으므로 목록의 스토리 작전을 누른다 (지구본이 그쪽으로 돈다)
  const story = page.locator('.alert-item.cat-story .alert-btn');
  if ((await story.count()) > 0) {
    await story.first().click();
    await page.waitForTimeout(1400);
    await page.screenshot({ path: `${dir}/${tag}-brief-${w}.png` });
    // 출격 궤적 (결정 74): 브리핑 Enter → 본부에서 목적지로 수송기가 난다. 가운데쯤에서 찍는다
    if (tag !== 'before') {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${dir}/${tag}-flight-${w}.png` });
    }
  }
  // 경보 배색 (결정 57 이후): 시험용 지휘소에서 비행체 탐지 카드를 띄운다
  if (tag !== 'before') {
    await page.goto(url);
    await page.waitForFunction(() => window.__sl?.commandMock);
    await page.evaluate(() => window.__sl.commandMock());
    await page.waitForTimeout(300);
    await page.locator('.scan-btn').click();
    await page.waitForSelector('[data-alert]');
    await page.keyboard.press('Enter');
    await page.locator('.scan-btn').click();
    await page.waitForSelector('.ev-ufoDetected');
    await page.waitForTimeout(1700); // 지구본이 돌고 카드가 뜬 뒤 (결정 74)
    await page.screenshot({ path: `${dir}/${tag}-alarm-${w}.png` });
  }
  await page.close();
}
await browser.close();
console.log('완료');
