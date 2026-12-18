// 실제 브라우저(헤드리스 Chrome)에서 게임을 실행해 핵심 흐름을 확인하는 스모크 테스트.
// 사용법: node scripts/smoke.mjs <URL> [스크린샷 저장 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4173/';
const shotDir = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
async function shot(name) {
  if (shotDir) await page.screenshot({ path: `${shotDir}/${name}.png` });
}

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}debug`, { waitUntil: 'load' });
check('타이틀 표시', await page.getByRole('heading', { name: 'Survivors Lab' }).isVisible());
await shot('01-title');

await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await page.keyboard.down('KeyD');
await page.waitForTimeout(1500);
await page.keyboard.up('KeyD');
const s1 = await page.evaluate(() => {
  const st = window.__sl.app.state;
  return { mode: window.__sl.app.mode, time: st.time, x: st.player.x };
});
check('시작 후 시간 진행', s1.mode === 'run' && s1.time > 1, `time=${s1.time.toFixed(2)}`);
check('D 키로 오른쪽 이동', s1.x > 100, `x=${s1.x.toFixed(1)}`);
await page.waitForTimeout(2500);
await shot('02-play');

await page.keyboard.press('Escape');
const t0 = await page.evaluate(() => window.__sl.app.state.time);
await page.waitForTimeout(600);
const p1 = await page.evaluate(() => ({ mode: window.__sl.app.mode, time: window.__sl.app.state.time }));
check('일시정지 중 시간 정지', p1.mode === 'paused' && p1.time === t0, `mode=${p1.mode}`);
await shot('03-pause');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
check('재개', (await page.evaluate(() => window.__sl.app.mode)) === 'run');

// 확장 시나리오(레벨업, 결과, 재도전)는 디버그 훅이 있으면 실행
const hasFlow = await page.evaluate(() => typeof window.__sl.flow === 'function');
if (hasFlow) {
  const flow = await page.evaluate(() => window.__sl.flow());
  for (const r of flow) check(r.name, r.ok, r.detail);
  await shot('04-flow');
}

check('콘솔/리소스 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} 통과`);
process.exit(failed ? 1 : 0);
