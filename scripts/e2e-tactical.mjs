// 전술 행동 확장 E2E (분대 설계 12.1 수송기 탈출, 12.2 장전 외침, 12.4 아이템 사용 버튼).
// 아이템 바(칸·쿨타임·불가 표시·툴팁·단축키), 투척(칸 클릭 조준·우클릭 취소·단축키 짧게 자동·길게 겨누기·Q/E),
// 구급 키트, 장전 말풍선·무전 줄, 탈출 요청(X 확인) → 수송기 카운트다운·착륙·탑승·이륙 → 디브리핑,
// 상단 초상화 HUD 와 겹치지 않음, 작전 시작 수송기 이륙, 콘솔 오류 없음.
// E2E 전용 빌드(vite build --mode e2e)에서 검증 훅(window.__sl)을 쓴다.
// 사용법: node scripts/e2e-tactical.mjs <URL> [스크린샷 폴더]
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
const shot = async (n, clip) => shotDir && page.screenshot({ path: `${shotDir}/tactical-${n}.png`, ...(clip ? { clip } : {}) });
const st = (fn, arg) => page.evaluate(fn, arg);
/** 시뮬레이션을 n 틱 진행하고 앱 프레임 한 번 그리기를 기다린다 */
const tick = async (n = 1) => {
  await st((k) => window.__sl.fastForward(k / 60), n);
  await page.waitForTimeout(60);
  // 컴퓨터가 바쁘면 60ms 안에 한 장도 못 그린다: 실제로 두 프레임이 지나기를 기다린다
  await st(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
};
/** 월드 좌표 → 화면 좌표 */
const toScreen = (x, y) =>
  st(([wx, wy]) => {
    const s = window.__sl.app.state;
    const cv = document.getElementById('game').getBoundingClientRect();
    const scale = Math.min(cv.width / 1280, cv.height / 720);
    return { x: cv.left + cv.width / 2 + (wx - s.player.x) * scale, y: cv.top + cv.height / 2 + (wy - s.player.y) * scale };
  }, [x, y]);

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());

// ---------- 작전 시작: 분대를 내려 준 수송기가 떠난다 ----------
await page.evaluate(() => {
  const sl = window.__sl;
  sl.app.startRun(11);
  const s = sl.app.state;
  for (const seg of s.balance.spawn.schedule) seg.rate = 0; // 조용한 전장 (화면 검증용)
});
await page.waitForTimeout(400);
await shot('0-intro-takeoff');
check('작전 시작: 수송기가 분대를 내려 주고 이륙 (표시 시간 안)', await st(() => window.__sl.app.state.time < 3.4));

// ---------- 대원별 소형 장비 구성 ----------
await page.evaluate(() => {
  const s = window.__sl.app.state;
  window.__sl.tank(400);
  const kits = [
    ['grenade', 'medkit'],
    ['alien_grenade'],
    ['stealth_smoke', 'combat_stim'],
    ['medkit', 'stun_device'],
  ];
  s.squad.forEach((m, i) => {
    m.loadout.items = kits[i % kits.length].slice();
    m.itemCooldowns = {};
    for (const id of m.loadout.items) m.itemCooldowns[id] = { left: 0, max: 0 };
  });
});
await tick(5);
const bar = await st(() => {
  const members = [...document.querySelectorAll('.tac-member')];
  const top = document.querySelector('.squad-bar')?.getBoundingClientRect();
  const b = document.querySelector('.tac-bar').getBoundingClientRect();
  return {
    members: members.length,
    slots: members.map((m) => m.querySelectorAll('.tac-slot:not(.none)').length),
    cds: [...document.querySelectorAll('.tac-cd')].map((u) => u.textContent),
    quick: [...document.querySelectorAll('.tac-quick')].map((u) => u.textContent),
    keys: [...document.querySelectorAll('.tac-key')].map((k) => k.textContent),
    blocked: [...document.querySelectorAll('.tac-slot.blocked')].map((x) => x.dataset.item),
    tip: document.querySelector('.tac-slot[data-item="stun_device"]')?.title ?? '',
    barTop: b.top,
    barBottom: b.bottom,
    hudBottom: top ? top.bottom : 0,
    view: window.innerHeight,
  };
});
check('아이템 바: 대원 4명, 칸 수 = 소모형 장비 수', bar.members === 4 && JSON.stringify(bar.slots) === '[2,1,2,2]', JSON.stringify(bar));
check('처음에는 모두 준비됨, 단축키 표시 (1~4, ⇧, Q·E)', bar.cds.every((x) => x === '') && bar.quick.filter((x) => x === 'Q').length === 1 && bar.quick.filter((x) => x === 'E').length === 1 && bar.keys.includes('1') && bar.keys.includes('⇧1') && bar.keys.includes('⇧4'), `${bar.cds} / ${bar.quick} / ${bar.keys}`);
check('사용 불가 칸 어둡게 + 사유 툴팁 (제압할 대상 없음, 치료할 아군 없음)', bar.blocked.includes('stun_device') && bar.blocked.includes('medkit') && /사용 불가/.test(bar.tip), JSON.stringify(bar.blocked));
check('상단 초상화 HUD 와 겹치지 않음 (바는 화면 아래)', bar.barTop > bar.hudBottom + 300 && bar.barBottom <= bar.view, JSON.stringify(bar));
await shot('1-item-bar', { x: 140, y: 690, width: 1000, height: 110 });

// ---------- 투척 조준: 1 길게 → 조준 표시, 떼면 투척 ----------
const enemyAt = await page.evaluate(() => {
  const sl = window.__sl;
  const s = sl.app.state;
  const out = [];
  for (let i = 0; i < 7; i++) out.push([s.player.x + 210 + (i % 3) * 16, s.player.y - 40 + Math.floor(i / 3) * 16]);
  return out;
});
await page.evaluate((pts) => {
  for (const [x, y] of pts) window.__sl.spawnEnemy('brute', x, y);
}, enemyAt);
const target = await toScreen(enemyAt[0][0], enemyAt[0][1]);
await page.keyboard.down('Digit1');
await page.mouse.move(target.x, target.y);
await page.waitForTimeout(400);
const aim = await st(() => ({ hint: !document.querySelector('.tac-hint').classList.contains('hidden'), text: document.querySelector('.tac-hint').textContent, aiming: document.querySelector('.tac-slot.aiming')?.dataset.item }));
check('1 길게 → 투척 조준 (안내 문구·칸 강조)', aim.hint && aim.aiming === 'grenade' && /키를 떼면/.test(aim.text), JSON.stringify(aim));
await shot('2-throw-aim');
await page.keyboard.up('Digit1');
await tick(2);
let s1 = await st(() => {
  const s = window.__sl.app.state;
  return { left: s.squad[0].itemCooldowns.grenade.left, cd: document.querySelector('.tac-slot[data-item="grenade"] .tac-cd').textContent, veil: getComputedStyle(document.querySelector('.tac-slot[data-item="grenade"] .tac-veil')).display, grenades: s.projectiles.filter((p) => p.kind === 'grenade').length, hint: document.querySelector('.tac-hint').classList.contains('hidden') };
});
check('키를 떼면 그 대원이 투척 (쿨타임 시작, 남은 초·가림막, 수류탄 비행)', s1.left > 12 && Number(s1.cd) >= 13 && s1.veil === 'block' && s1.grenades >= 1 && s1.hint, JSON.stringify(s1));
await page.waitForTimeout(120);
await shot('3-grenade-thrown');
await tick(60);

// 쿨타임 중에 누르면 남은 시간을 알린다
await page.keyboard.press('Digit1');
await page.waitForTimeout(60);
s1 = await st(() => ({ toast: document.querySelector('.tac-toast').textContent, shown: !document.querySelector('.tac-toast').classList.contains('hidden') }));
check('준비 안 됐을 때 누르면 이유와 남은 초', s1.shown && /재사용까지 \d+초/.test(s1.toast), JSON.stringify(s1));

// 칸 클릭 = 조준, 우클릭 취소
await page.locator('.tac-slot[data-item="alien_grenade"]').click();
await page.waitForTimeout(60);
await page.mouse.click(target.x, target.y, { button: 'right' });
await page.waitForTimeout(60);
s1 = await st(() => ({ aiming: !!document.querySelector('.tac-slot.aiming'), left: window.__sl.app.state.squad[1].itemCooldowns.alien_grenade.left }));
check('우클릭 = 조준 취소 (사용 안 함)', !s1.aiming && s1.left === 0, JSON.stringify(s1));

// 단축키 짧게 = 자동 투척 (적 없는 곳이면 거절 알림)
await page.keyboard.press('Digit2');
await tick(2);
s1 = await st(() => ({ left: window.__sl.app.state.squad[1].itemCooldowns.alien_grenade.left, toast: document.querySelector('.tac-toast').textContent }));
check('단축키 짧게 = 자동 투척 (밀집 지점)', s1.left > 0 || /사거리 안에 적이 없음/.test(s1.toast), JSON.stringify(s1));

// Q = 준비된 폭발물, E = 섬광탄·연막탄. 쿨타임이 끝나면 칸이 번쩍인다
await page.evaluate((pts) => {
  const sl = window.__sl;
  for (const m of sl.app.state.squad) for (const id in m.itemCooldowns) m.itemCooldowns[id] = { left: 0, max: 0 };
  for (const [x, y] of pts) sl.spawnEnemy('brute', x, y);
}, enemyAt);
await tick(2);
s1 = await st(() => ({ ready: document.querySelector('.tac-slot[data-item="grenade"]').classList.contains('ready') }));
check('준비된 순간 칸이 번쩍인다', s1.ready, JSON.stringify(s1));
await page.keyboard.press('KeyQ');
await page.keyboard.press('KeyE');
await tick(2);
s1 = await st(() => {
  const s = window.__sl.app.state;
  return { grenade: s.squad[0].itemCooldowns.grenade.left, alien: s.squad[1].itemCooldowns.alien_grenade.left, smoke: s.squad[2].itemCooldowns.stealth_smoke.left, smokes: s.squadFx.smokes.length };
});
check('Q = 폭발물 하나, E = 연막탄 (섬광탄이 없을 때)', s1.grenade > 0 && s1.alien === 0 && s1.smoke > 0 && s1.smokes === 1, JSON.stringify(s1));
await page.waitForTimeout(150);
await shot('3b-quick-throw');
await tick(60);

// ---------- 구급 키트: Shift+1 → 다친 아군에게 달려가 처치 ----------
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.squad[2].hp = 120;
  s.squad[2].maxHp = 400;
});
await tick(2);
await page.keyboard.press('Shift+Digit1');
await tick(6);
await shot('4-medkit-run', { x: 440, y: 230, width: 400, height: 320 });
await tick(150);
s1 = await st(() => {
  const s = window.__sl.app.state;
  return { hp: s.squad[2].hp, medkit: s.squad[0].itemCooldowns.medkit.left, action: s.squad[0].itemAction };
});
check('Shift+1 = 둘째 칸(구급 키트): 가장 다친 아군 회복', s1.hp > 120 && s1.medkit > 0 && s1.action === null, JSON.stringify(s1));

// ---------- 장전 외침: 탄창을 비워 장전시키면 말풍선 + 무전 줄 ----------
await page.evaluate(() => {
  const s = window.__sl.app.state;
  for (const m of s.squad) {
    m.ammo = 0;
    m.reloading = false;
  }
});
await tick(3);
const shout = await st(() => {
  return {
    bubbles: window.__sl.tacticalInfo().bubbles,
    chatter: [...document.querySelectorAll('.tac-chat')].map((c) => c.textContent),
  };
});
check('장전 외침: 동시 말풍선 2개까지, 무전 줄 표시', shout.bubbles >= 1 && shout.bubbles <= 2 && shout.chatter.length >= 1, JSON.stringify(shout));
await tick(14); // 튀어 오르는 연출이 끝난 뒤 문구가 읽히게
await shot('5-reload-shout', { x: 440, y: 230, width: 400, height: 320 });
await shot('5b-reload-chatter', { x: 900, y: 640, width: 380, height: 160 });

// ---------- 직접 장전 (결정 73): R → 명령 → 장전, 버튼·카드·전장이 같은 상태를 보인다 ----------
await tick(300); // 위에서 시작한 장전이 끝나게
const calm = () => page.evaluate(() => {
  const s = window.__sl.app.state;
  s.enemies.length = 0;
  for (const m of s.squad) Object.assign(m, { ammo: m.magazine, reloading: false, reloadQueued: false, burstLeft: 0, targetId: -1 });
});
await calm();
await tick(1);
const reloadUi = () => st(() => ({
  mode: document.querySelector('.tac-reload').dataset.mode,
  label: document.querySelector('.tac-reload-label').textContent,
  cards: [...document.querySelectorAll('.squad-bar .sb-card')].map((c) => c.dataset.ammo),
  on: [...document.querySelectorAll('.squad-bar .sb-card')].map((c) => c.querySelectorAll('.sb-ammo i.on').length),
  sim: window.__sl.app.state.squad.map((m) => m.reloading),
  log: window.__sl.app.state.commandLog.filter((c) => c.cmd.type === 'reload').length,
  toast: document.querySelector('.tac-toast').textContent,
}));
await page.keyboard.press('KeyR');
await tick(1);
let rl = await reloadUi();
check('R: 탄창이 넉넉하면 명령을 보내지 않고 까닭을 알린다', rl.log === 0 && rl.mode === 'full' && /넉넉/.test(rl.toast), JSON.stringify(rl));
await page.evaluate(() => {
  for (const m of window.__sl.app.state.squad) m.ammo = Math.ceil(m.magazine * 0.55);
});
await page.keyboard.press('KeyR');
await tick(2);
rl = await reloadUi();
check('R: 분대가 장전하고 버튼이 장전 중으로 바뀐다', rl.log === 1 && rl.mode === 'busy' && /장전 중/.test(rl.label) && rl.sim.some(Boolean), JSON.stringify(rl));
check('분대 카드가 장전 중인 대원과 같다', rl.sim.every((on, i) => (rl.cards[i] === 'reloading') === on), JSON.stringify(rl));
await shot('5c-reload-order');
await tick(400);
rl = await reloadUi();
check('장전이 끝나면 탄약 칸이 모두 켜진다', rl.cards.every((c) => c === 'ok') && rl.on.every((n) => n >= 2), JSON.stringify(rl));
await page.evaluate(() => {
  for (const m of window.__sl.app.state.squad) m.ammo = Math.ceil(m.magazine * 0.55);
});
await page.locator('.tac-reload').click();
await tick(2);
check('장전 버튼 클릭도 같은 명령을 보낸다', (await reloadUi()).log === 2);
await calm();

// ---------- 탈출 요청: X → 확인 → X → 수송기 ----------
await tick(120);
await page.keyboard.press('KeyX');
await page.waitForTimeout(80);
const confirm = await st(() => ({ mode: document.querySelector('.tac-extract').dataset.mode, label: document.querySelector('.tac-extract-label').textContent, ship: window.__sl.app.state.dropship }));
check('X 한 번 = 확인 대기 (아직 호출 안 함)', confirm.mode === 'confirm' && confirm.ship === null, JSON.stringify(confirm));
await page.keyboard.press('KeyX');
await tick(2);
let ship = await st(() => {
  const s = window.__sl.app.state;
  return { cause: s.dropship?.cause, phase: s.dropship?.phase, eta: (s.dropship.arriveTick - s.tick) / 60, label: document.querySelector('.tac-extract-label').textContent, sub: document.querySelector('.timer .sub').textContent };
});
check('X 다시 = 탈출 요청: 수송기 30초 뒤 도착, 버튼·상단 카운트다운', ship.cause === 'abort' && ship.phase === 'inbound' && ship.eta > 29 && /수송기/.test(ship.label) && /수송기 도착/.test(ship.sub), JSON.stringify(ship));
await page.waitForTimeout(100);
await shot('6-extraction-called');

// 착륙 지점으로 분대를 옮기고 하강 직전까지
await page.evaluate(() => {
  const sl = window.__sl;
  const ex = sl.app.state.dropship;
  sl.moveSquad(ex.x - 120, ex.y + 40);
  sl.fastForward((ex.arriveTick - sl.app.state.tick) / 60 - 1.2);
});
await page.waitForTimeout(80);
await shot('7-descent');
await tick(80);
ship = await st(() => window.__sl.app.state.dropship.phase);
check('착륙 (램프 개방)', ship === 'landed', ship);
await tick(40);
await shot('8-landed-ramp');
// 분대가 구역으로 걸어 들어가 차례로 탑승
await page.evaluate(() => {
  const sl = window.__sl;
  const ex = sl.app.state.dropship;
  sl.moveSquad(ex.x, ex.y + 10);
});
await tick(40);
await shot('9-boarding');
const boarding = await st(() => window.__sl.app.state.dropship.boarded.length);
check('구역 안 대원 0.5초 간격 탑승', boarding >= 1 && boarding <= 4, `탑승 ${boarding}`);
await tick(110);
ship = await st(() => ({ phase: window.__sl.app.state.dropship?.phase, outcome: window.__sl.app.state.outcome }));
await shot('10-takeoff');
check('모두 타면 즉시 이륙', ship.phase === 'departing' || ship.phase === 'gone', JSON.stringify(ship));
await tick(200);
await page.waitForTimeout(300);
const end = await st(() => ({ mode: window.__sl.app.mode, outcome: window.__sl.app.state?.outcome, squad: window.__sl.app.state?.squad.map((m) => m.state), bar: document.querySelector('.tac-bar').classList.contains('hidden') }));
check('이륙 후 철수 결과, 전원 귀환, 바 숨김', end.outcome?.reason === 'aborted' && end.squad.every((x) => x === 'extracted') && end.bar, JSON.stringify(end));

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\n모두 통과' : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
