// 비행체 돌입 E2E (결정 61·62): 실내 맵에서 벽에 막히고, 제어반 둘을 끄고, 격문을 지나 지휘 개체를 쓰러뜨린 뒤 착륙장으로 탈출한다.
// 분대는 순간 이동하지 않고 화살표(가는 길)를 따라 실제 키 입력으로 걷는다. 전투는 무적으로 한다.
// 사용법: node scripts/e2e-raid.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (name) => {
  if (!shotDir) return;
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${shotDir}/raid-${name}.png` });
};
const objective = () => page.evaluate(() => window.__sl.objective());
/** 시뮬레이션을 빨리 감으며 목표 지점까지 길을 따라 걷는다. 도착하거나 until 이 참이면 끝 */
const walkTo = (x, y, near = 60, limit = 60) =>
  page.evaluate(([tx, ty, r, sec]) => window.__sl.walkTo(tx, ty, r, sec), [x, y, near, limit]);

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());
await page.evaluate(() => {
  const mission = { id: 'e2e-raid', kind: 'raid', title: '착륙지 강습', region: '시험장', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 7 };
  window.__sl.startMission(mission, 4);
  window.__sl.tank(9000);
});
await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state?.walls);
let o = await objective();
check('돌입 목표와 실내 맵으로 시작한다', o.kind === 'raid' && !o.opened && o.consoles.length === 2);
check('목표 문구가 제어반을 알린다', /제어반을 꺼 조종실 격문 열기 0 \/ 2/.test(await page.evaluate(() => document.body.innerText)));
await shot('1-yard');

// 벽: 위로 계속 걸어도 착륙장 밖으로 나가지 못한다
await page.waitForFunction(() => window.__sl.guideInfo().arrows.length > 0);
const guide = await page.evaluate(() => window.__sl.guideInfo());
check('미니맵에 벽이 있고 화살표가 제어반을 가리킨다', guide.walls > 20 && guide.arrows.some((a) => a.kind === 'node' && a.size === 'main'), `벽 ${guide.walls}조각`);
const wall = await page.evaluate(() => {
  const s = window.__sl.app.state;
  window.__sl.pushMove(0, -1, 5);
  return { blocked: s.walls.grid.blockedAt(s.player.x, s.player.y), y: s.player.y, inside: s.squad.every((m) => !s.walls.grid.blockedAt(m.x, m.y)) };
});
check('벽을 뚫고 나가지 못한다', !wall.blocked && wall.inside && Math.abs(wall.y) < 450, `y ${Math.round(wall.y)}`);

for (const [i, name] of ['2-console-a', '3-console-b'].entries()) {
  o = await objective();
  const c = o.consoles[i];
  const walked = await walkTo(c.x, c.y, 90);
  check(`${i + 1}번째 제어반까지 길을 따라 걸어간다`, walked.arrived, `${walked.time.toFixed(1)}초`);
  await shot(name);
  await page.evaluate(() => window.__sl.fastForwardAuto(window.__sl.app.state.objective.def.holdTime + 1));
  o = await objective();
  check(`${i + 1}번째 제어반이 꺼진다`, o.cut === i + 1);
}
check('격문이 열리고 지휘 개체가 나온다', o.opened && !!o.leader?.alive);
const bridge = await walkTo(o.leader.x, o.leader.y, 200);
check('조종실까지 걸어 들어간다', bridge.arrived, `${bridge.time.toFixed(1)}초`);
await shot('4-bridge');
const done = await page.evaluate(() => window.__sl.completeObjective());
check('지휘 개체를 쓰러뜨리면 목표를 이루고 수송기가 온다', done.ok && done.objective.leaderDown);
const ex = await page.evaluate(() => ({ ...window.__sl.app.state.extraction }));
const back = await walkTo(ex.x, ex.y, 60);
check('착륙장까지 걸어 돌아온다', back.arrived, `${back.time.toFixed(1)}초`);
await shot('5-landing');
const out = await page.evaluate(() => {
  const s = window.__sl.app.state; // 끝나면 앱이 상태를 비우므로 먼저 잡아 둔다
  window.__sl.hurryDropship();
  window.__sl.fastForwardAuto(40);
  return s.outcome;
});
check('타고 떠나면 돌입 성공이다', out?.result === 'victory' && out.reason === 'raided', JSON.stringify(out?.reason));
check('콘솔 오류가 없다', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `실패 ${failed}건` : '모두 통과');
process.exit(failed ? 1 : 0);
