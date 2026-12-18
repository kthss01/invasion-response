// 배포용 빌드(또는 실제 Pages 주소)를 헤드리스 Chrome 으로 여는 DOM 기반 스모크 테스트.
// 디버그 훅 없이 화면에 보이는 것만으로 판정한다.
// 사용법: node scripts/smoke.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4173/survivors-lab/';
const shotDir = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
const bad = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/smoke-${n}.png` });
const timerText = () => page.locator('.timer span').first().textContent();

await page.goto(url, { waitUntil: 'load' });
check('타이틀 표시', await page.getByRole('heading', { name: 'Survivors Lab' }).isVisible());
check('디버그 훅 미노출', await page.evaluate(() => !('__sl' in window)));
await shot('title');

await page.keyboard.press('Enter');
await page.waitForTimeout(2300);
const t1 = await timerText();
check('시작 후 HUD 타이머 진행', t1 === '0:02' || t1 === '0:03', `timer=${t1}`);
check('HUD HP 표시', /HP 100 \/ 100/.test(await page.locator('.bar.hp .label').textContent()));
await page.keyboard.down('KeyD');
await page.waitForTimeout(600);
await page.keyboard.up('KeyD');
await shot('play');

await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('일시정지 화면', await page.getByRole('heading', { name: '일시정지' }).isVisible());
const tp = await timerText();
await page.waitForTimeout(1200);
check('일시정지 중 타이머 정지', (await timerText()) === tp, `timer=${tp}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('재개', !(await page.getByRole('heading', { name: '일시정지' }).isVisible()));

// 새로고침 후에도 정상 로딩
await page.reload({ waitUntil: 'load' });
check('새로고침 후 타이틀', await page.getByRole('heading', { name: 'Survivors Lab' }).isVisible());

check('리소스 4xx/5xx 없음', bad.length === 0, bad.join(' | '));
check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
