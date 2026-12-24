// 프롤로그 장면별 캡처 (결정 69): 1366×768 과 1920×1080 을 동시에 찍는다. 약 30초.
// 사용법: node scripts/shots-prologue.mjs <E2E 빌드 URL> <스크린샷 폴더> [장면 번호(1부터) ...]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4642/invasion-response/';
const dir = process.argv[3] ?? 'docs/worklogs/img/2026-12-23-prologue';
const only = process.argv.slice(4).map(Number);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function shoot(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log(`오류 ${width}: ${e.message}`));
  await page.goto(`${url}?campaign`, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.waitForTimeout(1600);
  if (!only.length) await page.screenshot({ path: `${dir}/title-${width}.png` });
  await page.locator('.title-screen [data-menu="prologue"]').click();
  await page.waitForSelector('.prologue-screen:not(.hidden)');
  const count = await page.locator('.pro-pips i').count();
  for (let i = 0; i < count; i++) {
    if (only.length && !only.includes(i + 1)) continue;
    await page.evaluate((k) => window.__sl.app.flow.prologue.go(k), i);
    await page.waitForTimeout(2200); // 전환과 글이 다 나타난 뒤
    const id = await page.locator('.prologue-screen').getAttribute('data-scene');
    await page.screenshot({ path: `${dir}/${i + 1}-${id}-${width}.png` });
  }
  console.log(`${width}×${height} 층 굽는 시간(ms): ${await page.evaluate(() => JSON.stringify(window.__sl.app.flow.prologue.bakeMs))}`);
}
await Promise.all([shoot(1366, 768), shoot(1920, 1080)]);
// 컴퓨터가 바쁘면 닫기가 1분 넘게 걸리기도 한다. 5초만 기다리고, 남은 브라우저는 종료할 때 playwright 가 정리한다
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
