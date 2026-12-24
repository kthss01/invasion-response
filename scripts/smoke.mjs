// 배포용 빌드(또는 실제 Pages 주소)를 헤드리스 Chrome 으로 여는 DOM 기반 스모크 테스트.
// 디버그 훅 없이 화면에 보이는 것만으로 판정한다.
// 사용법: node scripts/smoke.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4173/invasion-response/';
// 두 번째 인자가 --play 같은 옵션이면 스크린샷 폴더가 아니다
const shotDir = process.argv[3]?.startsWith('--') ? undefined : process.argv[3];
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
// 이전 실행의 저장이 남아 있으면 지운다 (새 캠페인부터 확인)
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
check('타이틀 표시', await page.getByRole('heading', { name: 'Invasion Response' }).isVisible());
check('디버그 훅 미노출', await page.evaluate(() => !('__sl' in window)));
check('저장 없음 → 이어하기 숨김', (await page.getByRole('button', { name: /이어하기/ }).count()) === 0);
await shot('title');

// ---------- 테스트 모드 (결정 40): 캠페인과 분리, 저장은 별도 키 ----------
await page.getByRole('button', { name: /테스트 모드/ }).click();
await page.waitForTimeout(200);
check('테스트 모드 화면 + "결과는 캠페인에 반영되지 않음"', (await page.getByRole('heading', { name: '테스트 모드' }).isVisible()) && (await page.locator('.sbx-head .sbx-badge').isVisible()));
check('테스트 모드는 캠페인 저장을 만들지 않음', await page.evaluate(() => localStorage.getItem('survivors-lab:save:campaign') === null));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('테스트 모드 → Esc → 타이틀', await page.getByRole('heading', { name: 'Invasion Response' }).isVisible());

// ---------- 캠페인 흐름: 새 캠페인 → 지구본 ↔ 기지 건설 → 작전실 → 출격 ----------
await page.getByRole('button', { name: /새 캠페인/ }).click();
await page.waitForTimeout(200);
// 새 캠페인 시작 설정 (결정 49): 기본값으로 작전 개시 (설정 화면이 없는 배포본에서도 돈다)
if ((await page.locator('.setup-start').count()) > 0) await page.locator('.setup-start').click();
// 프롤로그 (결정 69): 배포 빌드에서 실제로 나오는지 보고 버튼으로 건너뛴다
await page.waitForSelector('.prologue-screen:not(.hidden)', { timeout: 15000 }).catch(() => {});
check('새 캠페인 → 프롤로그', (await page.locator('.prologue-screen:not(.hidden) .pro-text p').count()) > 0);
await shot('prologue');
await page.locator('.pro-skip').click();
await page.waitForTimeout(300);
const onGlobe = async () => (await page.locator('.command-screen:not(.hidden) .scan-btn').count()) === 1 && (await page.locator('.base-screen:not(.hidden)').count()) === 0;
check('새 캠페인 → 지구본이 바로 열린다', await onGlobe());
check('디버그 승리 조작 미노출', (await page.locator('button', { hasText: /디버그|강제 승리|즉시 승리/ }).count()) === 0);
await page.locator('.sc-btn[data-shortcut="build"]').click();
await page.waitForTimeout(300);
check('지구본 아래 메뉴 → 기지 건설 단면도', (await page.getByRole('heading', { name: '기지 건설' }).isVisible()) && (await page.locator('.bb-canvas').isVisible()));
await shot('build');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const clockText = () => page.locator('.cmd-clock').first().textContent();
const c0 = await clockText();
check('Esc → 지구본', await onGlobe(), c0);
await page.keyboard.press('Space');
await page.waitForTimeout(1500);
await page.keyboard.press('Space');
const c1 = await clockText();
check('감시 진행 → 시계 진행', c1 !== c0, `${c0} → ${c1}`);
await shot('command');
await page.locator('.sc-btn[data-shortcut="ops"]').click();
await page.waitForTimeout(200);
check('바로가기 → 작전실', await page.getByRole('heading', { name: '작전실' }).isVisible());
await page.locator('.mission-card.story').first().click();
await page.getByRole('button', { name: '출격 준비로' }).last().click();
await page.waitForTimeout(200);
await page.locator('.launch-go').click();
await page.waitForTimeout(2300);
const t1 = await timerText();
check('출격 후 HUD 타이머 진행', t1 === '0:02' || t1 === '0:03', `timer=${t1}`);
// 체력 칸 규칙(CAMPAIGN_RULES.hpCells)이 켜졌으면 칸으로 나온다
check('HUD 분대 HP 표시', /^(HP \d+ \/ \d+|체력 [1-9]\d* \/ [1-9]\d*칸)$/.test(await page.locator('.bar.hp .label').textContent()));
check('캠페인 런: 테스트 모드 도구 막대 없음', (await page.locator('.sbx-toolbar').count()) === 0);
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

// --play: 사람처럼 키보드로 일정 시간 플레이 (원을 그리며 이동, 레벨업은 1번 선택)
const playIdx = process.argv.indexOf('--play');
if (playIdx > 0) {
  const seconds = Number(process.argv[playIdx + 1] ?? 60);
  const dirs = [['KeyD'], ['KeyD', 'KeyS'], ['KeyS'], ['KeyS', 'KeyA'], ['KeyA'], ['KeyA', 'KeyW'], ['KeyW'], ['KeyW', 'KeyD']];
  let levelUps = 0;
  const end = Date.now() + seconds * 1000;
  let i = 0;
  while (Date.now() < end) {
    if (await page.locator('.card').first().isVisible().catch(() => false)) {
      await page.waitForTimeout(200);
      await page.keyboard.press('Digit1');
      levelUps++;
      continue;
    }
    if (await page.getByRole('heading', { name: /임무 성공|임무 실패/ }).isVisible()) break;
    const keys = dirs[i++ % dirs.length];
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(700);
    for (const k of keys) await page.keyboard.up(k);
  }
  const kills = await page.locator('.side div').first().textContent();
  const xp = await page.locator('.bar.xp .label').textContent();
  check('키보드 플레이: 적 처치', /처치 [1-9]/.test(kills), kills);
  // 결정 26: 지상 작전에는 레벨업 창이 없다 (전리품 줍기로 대체)
  // 공개 빌드에는 디버그 훅이 없으므로 HUD 전리품 줄에서 읽는다: 확보 수량 합과 현장 잔여(처치 드롭이 났다는 증거)
  const loot = await page.evaluate(() => {
    const strip = document.querySelector('.loot-strip');
    const num = (t) => Number((t ?? '').replace(/[^0-9]/g, '')) || 0;
    if (!strip || strip.classList.contains('hidden')) return { shown: false, secured: 0, field: 0 };
    let secured = 0;
    for (const el of strip.querySelectorAll('.loot-item:not(.hidden)')) secured += num(el.textContent);
    return { shown: true, secured, field: num(strip.querySelector('.loot-field')?.textContent) };
  });
  check(
    '키보드 플레이: 레벨업 창 없음, 전리품 줄 표시·드롭 발생',
    levelUps === 0 && loot.shown && loot.secured + loot.field > 0,
    `확보 ${loot.secured}, 현장 ${loot.field}, ${xp}`,
  );
  await shot('played');
}

// 새로고침 후에도 정상 로딩: 저장이 있으니 이어하기, 런 도중 끊긴 작전은 철수로 처리된다
await page.reload({ waitUntil: 'load' });
check('새로고침 후 타이틀', await page.getByRole('heading', { name: 'Invasion Response' }).isVisible());
const cont = page.getByRole('button', { name: /이어하기/ });
check('저장 → 이어하기 표시', await cont.isVisible());
await cont.click();
await page.waitForTimeout(300);
check('이어하기 → 지구본, 중단 작전 철수 처리', (await onGlobe()) && /철수로 처리/.test(await page.locator('body').textContent()));
await shot('continue');

// public/ 정적 파일이 하위 경로에서 제공되는지 (에셋 출처 기록)
const assetPaths = [
  'assets/ATTRIBUTION.md',
  'assets/sprites/guard_white_spritesheet.png',
  'assets/tiles/tileset.png',
  'assets/tiles/doodads_spritesheet.png',
];
const assetStatus = await page.evaluate(async (paths) => Promise.all(paths.map(async (p) => (await fetch(p)).status)), assetPaths);
check('정적 에셋 경로(출처 기록·스프라이트·타일)', assetStatus.every((v) => v === 200), assetStatus.join(','));
check('리소스 4xx/5xx 없음', bad.length === 0, bad.join(' | '));
check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
