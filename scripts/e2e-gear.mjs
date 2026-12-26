// 소형 장비 효과 E2E (결정 101): 테스트 모드의 상황 카드로 시작해 장갑판·감지기·억제제를 단축키로 쓰고, 보호막·드론이 화면에 보이는지 본다.
// E2E 전용 빌드(vite build --mode e2e)의 검증 훅(window.__sl)을 쓴다.
// 사용법: node scripts/e2e-gear.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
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
const ev = (fn, arg) => page.evaluate(fn, arg);
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/gear-${n}.png` });
const tick = async (n = 1) => {
  await ev((k) => window.__sl.fastForward(k / 60), n);
  // 컴퓨터가 바빠도 실제로 두 프레임이 지나기를 기다린다
  await ev(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
};

/** 상황 카드로 작전을 시작한다 */
async function startCard(id) {
  await page.goto(`${url}${url.includes('?') ? '&' : '?'}campaign`, { waitUntil: 'load' }); // 카드마다 새로 연다
  await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
  await ev(() => window.__sl.imagesSettled());
  await page.locator('[data-menu="sandbox"]').click();
  await page.locator(`[data-scenario="${id}"]`).click();
  await page.locator('[data-action="scenario-start"]').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run');
}
const events = () => ev(() => window.__gear);
/** 게임 이벤트 중 장비 것을 모은다 */
const watch = () =>
  ev(() => {
    window.__gear = {};
    const app = window.__sl.app;
    const hook = app.sandboxRun;
    const old = hook.onEvents.bind(hook);
    hook.onEvents = (list) => {
      for (const e of list) if (['gearBlocked', 'gearReady', 'scanPulse', 'mistDeployed', 'plateDeployed', 'plateBroken', 'squadHeal', 'shieldBlocked', 'shieldDown', 'shieldUp', 'shieldShove', 'squadThrust', 'itemResult', 'flashBurst', 'explosion'].includes(e.type)) window.__gear[e.type] = (window.__gear[e.type] ?? 0) + 1;
      old(list);
    };
  });

// ---------- 방어 장비 카드 ----------
await startCard('shift-gear');
await watch();
const items = await ev(() => [...document.querySelectorAll('.tac-slot:not(.none)')].map((x) => [x.dataset.item, x.querySelector('.tac-quick')?.textContent ?? '', !!x.querySelector('canvas, img')]));
check('아이템 바: 장갑판 둘과 감지기, 장갑판은 E', items.filter((x) => x[0] === 'deploy_plate').length === 2 && items.some((x) => x[0] === 'mimic_sensor') && items.some((x) => x[0] === 'deploy_plate' && x[1] === 'E'), JSON.stringify(items));
await tick(6);
await shot('1-start');
await page.keyboard.down('Digit2');
await page.mouse.move(800, 400);
await page.waitForTimeout(350);
const aim = await ev(() => [document.querySelector('.tac-slot.aiming')?.dataset.item, document.querySelector('.tac-hint').textContent]);
check('2 길게 → 장갑판 놓을 자리 조준', aim[0] === 'deploy_plate' && aim[1].includes('장갑판'), JSON.stringify(aim));
await shot('2-plate-aim');
await page.keyboard.up('Digit2');
await page.waitForFunction(() => (window.__sl.app.state.squadFx.plates ?? []).length > 0, null, { timeout: 8000 });
await page.keyboard.press('Digit3');
await tick(2);
await shot('3-plate-scan');
let got = await events();
check('장갑판이 서고 감지기가 훑는다', got.plateDeployed >= 1 && got.scanPulse >= 1, JSON.stringify(got));
check('훑은 적에 표시가 붙는다', (await ev(() => window.__sl.app.state.enemies.filter((e) => e.fx?.scanLeft > 0).length)) > 10);
await page.waitForFunction(() => window.__gear.gearBlocked > 0, null, { timeout: 30000 }).then(() => shot('4-blocked'), () => {});
await page.waitForFunction(() => window.__sl.app.state.squad.some((m) => m.gear?.drone?.beamLeft > 0.2), null, { timeout: 30000 }).then(() => shot('5-drone'), () => {});
got = await events();
check('보호막이나 갑판이 막고 드론이 고친다', got.gearBlocked >= 1 && got.squadHeal >= 1, JSON.stringify(got));

// ---------- 방패 카드 (19 문서 6절) ----------
await startCard('gear-shield');
await watch();
await tick(30);
await shot('7-shield');
await page.waitForFunction(() => window.__gear.shieldBlocked > 0, null, { timeout: 20000 }).then(() => shot('8-shield-block'), () => {});
await page.waitForFunction(() => document.querySelector('.tac-slot.now[data-item="riot_shield"]'), null, { timeout: 20000 }).then(() => shot('9-button-glow'), () => {});
const glow = await ev(() => [...document.querySelectorAll('.tac-slot.now')].map((x) => [x.dataset.item, x.querySelector('.tac-tip').textContent]));
check('쓰기 좋은 때 단추가 빛나고 까닭이 뜬다', glow.length > 0 && glow.every((x) => x[1].length > 0), JSON.stringify(glow));
await page.keyboard.press('Digit1');
await page.waitForFunction(() => window.__gear.itemResult > 0, null, { timeout: 8000 }).catch(() => {});
await tick(5);
await shot('10-shield-slam');
check('밀친 결과가 단추 위에 뜬다', (await ev(() => document.querySelector('.tac-slot[data-item="riot_shield"].told .tac-tip')?.textContent ?? '')).includes('밀침'));
await page.keyboard.press('Digit3');
await tick(8);
await shot('11-thrust');
await page.waitForFunction(() => window.__gear.shieldDown > 0, null, { timeout: 5000 }).catch(() => {});
await ev(() => { for (const m of window.__sl.app.state.squad) if (m.gear?.guard) m.gear.guard.hp = Math.min(1, m.gear.guard.hp); }); // 거의 닳은 방패로 깨지는 순간을 본다
await page.waitForFunction(() => window.__gear.shieldDown > 0, null, { timeout: 20000 }).then(() => shot('12-shield-down'), () => {});
got = await events();
check('방패가 막고, 밀고, 깨지고, 분대가 튀어 나간다', got.shieldBlocked > 0 && got.shieldShove > 0 && got.shieldDown > 0 && got.squadThrust > 0, JSON.stringify(got));

// ---------- 폭탄 카드 ----------
await startCard('shift-gadgets');
await watch();
await page.keyboard.press('KeyQ');
await page.waitForFunction(() => window.__gear.itemResult > 0, null, { timeout: 8000 }).catch(() => {});
await shot('13-grenade');
await page.keyboard.press('KeyE');
await page.waitForFunction(() => window.__gear.flashBurst > 0, null, { timeout: 8000 }).catch(() => {});
await tick(3);
await shot('14-flash');
await page.keyboard.press('Digit3');
await page.keyboard.press('Digit3');
await page.waitForFunction(() => window.__sl.app.state.squadFx.smokes.length > 0, null, { timeout: 8000 }).catch(() => {});
await tick(40);
await shot('15-smoke');
got = await events();
check('수류탄과 섬광탄의 결과를 알린다', got.itemResult >= 2 && got.explosion > 0 && got.flashBurst > 0, JSON.stringify(got));

// ---------- 번식 억제제 카드 ----------
await startCard('gear-brood');
await watch();
await page.keyboard.press('KeyE');
await page.waitForFunction(() => (window.__sl.app.state.squadFx.mists ?? []).length > 0, null, { timeout: 8000 });
await tick(20);
await shot('6-mist');
const looks = await ev(() => { const s = window.__sl.app.state; const z = s.squadFx.mists[0]; return { r: z.radius, left: z.left }; });
check('E → 억제제 구름', looks.r > 100 && looks.left > 5, JSON.stringify(looks));
check('구름 안의 적이 느려진다', (await ev(() => window.__sl.app.state.enemies.filter((e) => e.fx?.mistLeft > 0).length)) >= 1);

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\n모두 통과' : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
