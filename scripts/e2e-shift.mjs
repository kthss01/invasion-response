// 뱀서 전환 화면(결정 79) E2E: 테스트 모드 작전에서 분대 레벨 표시, 조각 줍기, 전술 고르기(숫자 키·클릭)와 다시 뽑기(T), 고른 뒤 이어지는 전투.
// 너비 1280·1366·1920 에서 다른 HUD 와 겹치지 않는지, 뱀서 전환을 끈 작전에는 아무것도 나오지 않는지도 본다.
// 사용법: node scripts/e2e-shift.mjs <E2E 빌드 URL> [스크린샷 폴더]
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);

/** 테스트 모드에서 작전을 연다. on 이면 뱀서 전환 상황 카드(6명), 아니면 평소 지상 작전 */
async function launch(on, card = 'shift-late') {
  await page.goto(url + (url.includes('?') ? '&' : '?') + 'campaign', { waitUntil: 'load' });
  await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
  await ev(() => window.__sl.imagesSettled());
  await page.locator('[data-menu="sandbox"]').click();
  if (on) {
    await page.locator('[data-view="cards"]').click(); // 지난 작전에 따라 실험실 화면으로 열릴 수 있다
    await page.locator(`[data-scenario="${card}"]`).click();
    await page.locator('.sbx-head [data-action="head-start"]').click();
  } else {
    await page.locator('[data-lab="ground"]').click();
    await page.locator('[data-preset="veterans-threat8"]').click();
    await page.locator('[data-action="launch-ground"]').click();
  }
  await page.waitForFunction(() => window.__sl.app.mode === 'run' && window.__sl.app.state?.phase === 'playing');
  // 대원이 쓰러져 검사가 끊기지 않게 한다
  // 체력 칸 규칙에서는 칸 수만큼 그리므로 크게 올리면 화면이 멎는다
  await ev(() => window.__sl.app.state.squad.forEach((m) => (m.hp = m.maxHp = m.cells ? 12 : 9999)));
}
/** 다음 레벨이 need 이고 조금만 주우면 오르게 하고, 분대 둘레에 조각을 뿌린다 */
const feed = (need) => ev((lv) => {
  const s = window.__sl.app.state;
  s.shift.level = lv - 1;
  s.shift.xp = s.shift.xpNext - 3;
  s.shift.pickWait = 0; // 창과 창 사이의 간격을 기다리지 않는다
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    s.shift.shards.push({ id: 90000 + s.tick * 10 + i, x: s.player.x + Math.cos(a) * 150, y: s.player.y + Math.sin(a) * 150, value: 1, alive: true, tick: s.tick, pulled: false });
  }
}, need);
const picking = () => page.waitForFunction(() => window.__sl.app.state.phase === 'levelup' && !!document.querySelector('.shift-pick')?.offsetParent, null, { timeout: 10000 });
const info = () => ev(() => {
  const s = window.__sl.app.state;
  return { phase: s.phase, tick: s.tick, level: s.shift.level, choices: [...s.shift.choices], tactics: { ...s.shift.tactics }, picks: s.shift.picks.length };
});

// ---------- 1. 끈 작전 ----------
await launch(false);
await wait(500);
check('뱀서 전환을 끈 작전: 분대 레벨 칸이 없다', await ev(() => !window.__sl.app.state.shift && document.querySelector('.shift-hud').offsetParent === null));

// ---------- 2. 분대 레벨 칸 ----------
await launch(true);
await wait(600);
const hud = await ev(() => ({ text: document.querySelector('.shift-head').innerText.replace(/\s/g, ' ').replace(/(\D) *(\d+) *$/, '$1$2').trim(), shown: document.querySelector('.shift-hud').offsetParent !== null, tactics: document.querySelectorAll('.shift-slot').length }));
check('분대 레벨 칸이 보이고 "분대 레벨"로 적는다', hud.shown && /^분대 레벨\d+$/.test(hud.text) && hud.tactics === 0, JSON.stringify(hud));

// ---------- 3. 고르기: 보호 시간, 숫자 키 ----------
await page.keyboard.down('KeyD');
await feed(2);
await picking();
const open = await info();
const cards = await ev(() => [...document.querySelectorAll('.shift-card')].map((c) => ({ id: c.dataset.tactic, name: c.querySelector('b').textContent, desc: c.querySelector('.shift-desc').textContent, painted: c.querySelector('canvas').getContext('2d').getImageData(0, 0, 104, 56).data.some((v, i) => i % 4 !== 3 && v > 120) })));
check('레벨 2에 전술 셋이 뜨고 그림·이름·설명이 있다', open.level === 2 && cards.length === 3 && cards.every((c, i) => c.id === open.choices[i] && c.name && c.desc && c.painted), JSON.stringify(cards));
check('초점이 카드가 아니라 창에 있다', await ev(() => document.activeElement?.classList.contains('shift-pick')));
await ev(() => { window.__sl.app.levelUpOpenedAt = window.__sl.app.clock; }); // 느린 실행기에서도 보호 시간 안에 누르게 창이 방금 뜬 것으로 둔다
await page.keyboard.press('Digit2');
const early = await info();
check('뜨자마자 누른 숫자 키는 무시한다', early.phase === 'levelup' && early.picks === 0);
await wait(900);
const held = await info();
check('고르는 동안 전투가 멈춘다', held.tick === open.tick, `${open.tick} → ${held.tick}`);
await shot('pick-1366');
await page.keyboard.press('Digit2');
await page.waitForFunction(() => window.__sl.app.state.phase === 'playing');
const x0 = await ev(() => window.__sl.app.state.player.x);
await wait(700);
const after = await info();
const moved = (await ev(() => window.__sl.app.state.player.x)) - x0;
check('숫자 키 2로 고르면 그 전술이 1단계가 되고 전투가 이어진다', after.tactics[open.choices[1]] === 1 && after.tick > open.tick && (await ev(() => window.__sl.app.mode)) === 'run', JSON.stringify(after.tactics));
check('누르고 있던 이동이 고른 뒤에도 이어진다', moved > 20, `${moved.toFixed(0)}`);
await page.keyboard.up('KeyD');
check('고른 전술이 분대 레벨 칸에 나온다', await ev((id) => document.querySelector(`.shift-slot[data-tactic="${id}"] .shift-pips .on`) !== null, open.choices[1]));

// ---------- 4. 클릭으로 고르기, 연속 고르기 ----------
await ev(() => { const s = window.__sl.app.state.shift; s.pendingPicks += 1; s.pickWait = 0; });
await picking();
const second = await info();
await wait(900);
await ev(() => {
  const e = window.__slAudio.engine;
  window.__played = [];
  const play = e.play.bind(e);
  e.play = (id, opts) => (window.__played.push(id), play(id, opts));
});
await page.locator('.shift-card').nth(0).click();
await wait(400);
const clicked = await info();
check('클릭으로도 고른다', clicked.picks === second.picks + 1 && clicked.tactics[second.choices[0]] === second.tactics[second.choices[0]] + 1);
const heard = await ev(() => window.__played.filter((id) => id === 'card_select' || id.startsWith('ui_')));
check('클릭으로 고르면 고르는 소리가 한 번만 난다', heard.length === 1 && heard[0] === 'card_select', JSON.stringify(heard));

// ---------- 4-1. 작전 변경: 누적 레벨 5부터 후보를 다시 뽑는다 (18 문서 3절) ----------
const rerolls = () => ev(() => window.__sl.app.state.shift.rerolls);
check('다시 뽑기는 횟수가 없으면 보이지 않는다', (await rerolls()) === 0 && !(await page.locator('.shift-reroll').isVisible()));
await ev(() => { const s = window.__sl.app.state.shift; s.rerolls = 2; s.pendingPicks += 1; s.pickWait = 0; });
await picking();
const offer = await info();
check('남은 횟수가 적힌 다시 뽑기 단추가 나온다', /2회/.test(await page.locator('.shift-reroll').textContent()) && (await page.locator('.shift-reroll').isVisible()));
await ev(() => { window.__sl.app.levelUpOpenedAt = window.__sl.app.clock; });
await page.keyboard.press('KeyT');
check('다시 뽑기도 뜨자마자 누른 키는 무시한다', JSON.stringify((await info()).choices) === JSON.stringify(offer.choices) && (await rerolls()) === 2);
await wait(900);
await shot('reroll-1366');
await page.keyboard.press('KeyT');
await wait(100);
const redrawn = await info();
const shown = await ev(() => [...document.querySelectorAll('.shift-card')].map((c) => c.dataset.tactic));
check('T 키로 후보를 모두 바꾼다', redrawn.phase === 'levelup' && redrawn.picks === offer.picks && redrawn.choices.every((id) => !offer.choices.includes(id)) && JSON.stringify(shown) === JSON.stringify(redrawn.choices) && (await rerolls()) === 1, `${offer.choices} → ${redrawn.choices}`);
await wait(900);
await page.locator('.shift-reroll').click();
await wait(100);
check('단추로도 바꾸고, 다 쓰면 단추가 사라진다', (await rerolls()) === 0 && (await info()).phase === 'levelup' && !(await page.locator('.shift-reroll').isVisible()));
await wait(900);
await page.keyboard.press('KeyT');
check('횟수가 없으면 T 키는 아무 일도 하지 않는다', (await info()).phase === 'levelup' && (await rerolls()) === 0);
await page.keyboard.press('Digit1');
await page.waitForFunction(() => window.__sl.app.state.phase === 'playing');

// ---------- 5. 지원 화기 여섯과 강화 여섯을 최고 단계로 켠 전투 ----------
const SIX = ['jointFire', 'shockwave', 'escortDrone', 'arcBolt', 'lanceBeam', 'barrage', 'chainBlast', 'fireRate', 'pierce', 'gearCycle', 'fieldAid', 'mobility'];
await ev((six) => {
  const s = window.__sl.app.state;
  for (const k of Object.keys(s.shift.tactics)) s.shift.tactics[k] = six.includes(k) ? 3 : 0;
  s.weaponLevels.orbit = s.weaponLevels.pulse = 3;
  s.weaponTimers.pulse = 0.2;
  s.shift.field.timers = {}; // 앞에서 고른 지원 화기가 기다리는 중이어도 바로 나가게
  for (let i = 0; i < 260; i++) {
    const a = i * 2.4;
    const d = 130 + (i % 13) * 40;
    window.__sl.spawnEnemy(['chaser', 'runner', 'brute'][i % 3], s.player.x + Math.cos(a) * d, s.player.y + Math.sin(a) * d * 0.7);
    const e = s.enemies[s.enemies.length - 1];
    e.hp = e.maxHp = 10;
  }
  window.__seen = {};
  window.__watch = setInterval(() => {
    const c = window.__sl.app.renderer.shift.counts();
    for (const k in c) window.__seen[k] = Math.max(window.__seen[k] ?? 0, c[k]);
  }, 16);
}, SIX);
await wait(700);
await shot('battle-1366');
await wait(1800);
const seen = await ev(() => (clearInterval(window.__watch), window.__seen));
check('폭발·충격 고리·기총 소사·저격·부채꼴 파편·조각 흡수 연출이 전투에서 나온다', seen.blasts > 0 && seen.waves > 0 && seen.strafes > 0 && seen.beams > 0 && seen.fans > 0 && seen.motes > 0, JSON.stringify(seen));

// ---------- 6. 너비별 겹침 ----------
const PARTS = ['.sb-card', '.bars', '.timer', '.side', '.op-objective', '.op-radio', '.tac-bar', '.tac-chatter', '.pause-btn', '.audio-ctl', '.minimap', '.sbx-toolbar'];
for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]]) {
  await page.setViewportSize({ width: w, height: h });
  for (const map of ['small', 'large']) {
    for (let i = 0; i < 3 && (await ev(() => document.querySelector('.minimap').dataset.mode)) !== map; i++) {
      await page.keyboard.press('KeyV');
      await wait(150);
    }
    // 후반 작전에서 오래 서 있는 상태(포위)로 두고, 알림 줄까지 넣은 크기로 겹침을 본다
    await ev(() => { const s = window.__sl.app.state; s.launch.threat = 8; s.launch.hpCells = true; s.shift.stay = { x: s.player.x, y: s.player.y, sec: 99 }; });
    await wait(500);
    const r = await ev((parts) => {
      document.querySelector('.op-radio').classList.remove('hidden');
      document.querySelector('.op-radio').lastElementChild.textContent = '본부: 땅이 울린다. 놈들이 시설 아래로 굴을 판다. 다음 방으로 이동하라.';
      const box = (n) => n.getBoundingClientRect();
      const me = box(document.querySelector('.shift-hud'));
      const hit = parts.filter((q) => [...document.querySelectorAll(q)].some((n) => { const b = box(n); return b.width > 0 && b.left < me.right && b.right > me.left && b.top < me.bottom && b.bottom > me.top; }));
      return { map: document.querySelector('.minimap').dataset.mode, me: [me.left, me.top, me.right, me.bottom].map(Math.round), hit, slots: document.querySelectorAll('.shift-slot').length, warn: document.querySelector('.shift-warn').offsetParent !== null && document.querySelector('.shift-warn').getBoundingClientRect().right <= me.right };
    }, PARTS);
    await shot(`hud-${w}-${map}`);
    check(`${w}×${h} 미니맵 ${map}: 분대 레벨 칸(지원 화기 6·강화 6, 포위 알림)이 다른 HUD 와 겹치지 않음`, r.map === map && r.slots === 12 && r.warn && r.hit.length === 0, JSON.stringify(r));
  }
  // 고르기 창: 짝이 있는 전술 셋을 1단계로 낮춰 다시 연다 (조합 안내 줄까지 들어가는지 본다)
  await ev(() => { const s = window.__sl.app.state; for (const k of ['arcBolt', 'lanceBeam', 'barrage']) s.shift.tactics[k] = 1; s.shift.pendingPicks += 1; s.shift.pickWait = 0; });
  await picking();
  await wait(800);
  const p = await ev(() => {
    const box = (n) => n.getBoundingClientRect();
    const panel = box(document.querySelector('.shift-pick').closest('.panel'));
    const tool = box(document.querySelector('.sbx-toolbar'));
    // 창 안의 여러 점에서 맨 위에 있는 것이 창인가 (목표 줄·무전이 위로 올라오지 않는가)
    let covered = 0;
    for (let i = 1; i < 20; i++) for (let j = 1; j < 12; j++) {
      const top = document.elementFromPoint(panel.left + (panel.width * i) / 20, panel.top + (panel.height * j) / 12);
      if (!top?.closest('.shift-picking')) covered++;
    }
    const el = document.querySelector('.shift-pick').closest('.panel');
    return { inside: panel.left >= 0 && panel.top >= 0 && panel.right <= innerWidth && panel.bottom <= innerHeight, tool: tool.width > 0 && tool.left < panel.right && tool.right > panel.left && tool.top < panel.bottom && tool.bottom > panel.top, covered, scroll: el.scrollHeight > el.clientHeight + 1, hints: document.querySelectorAll('.shift-combo').length };
  });
  await shot(`pick-${w}`);
  check(`${w}×${h}: 고르기 창이 화면 안에 있고 가려지지 않음`, p.inside && !p.tool && p.covered === 0 && !p.scroll && p.hints === 3, JSON.stringify(p));
  await page.keyboard.press('Digit1');
  await wait(300);
  await ev((six) => { const s = window.__sl.app.state; for (const k of six) s.shift.tactics[k] = 3; }, SIX);
}

// ---------- 7. 적 떼 속의 지휘 개체 (결정 98): 겨누기, 보호막 붕괴 충격파, 무력화와 확보 안내 ----------
await page.setViewportSize({ width: 1366, height: 768 });
await launch(true, 'mission-capture');
const until = async (fn, ms = 40000) => {
  for (let t = 0; t < ms; t += 200) {
    // 전술 고르기가 뜨면 첫 장을 고르고 이어 간다
    if (await ev(() => window.__sl.app.state.phase === 'levelup')) await page.keyboard.press('Digit1');
    if (await ev(fn)) return true;
    await wait(200);
  }
  return false;
};
const goalText = () => ev(() => document.querySelector('.op-objective').textContent);
check('지휘 개체가 나온다', await until(() => !!window.__sl.app.state.objective.target));
check('목표 줄이 마음껏 쏘라고 알린다', await until(() => /마음껏 쏴라/.test(document.querySelector('.op-objective').textContent)), await goalText());
await ev(() => {
  const s = window.__sl.app.state;
  const t = s.objective.target;
  t.x = s.player.x + 220;
  t.y = s.player.y;
  t.elite.shield = 200; // 겨누는 모습을 볼 동안 버티게 한다
  for (let i = 0; i < 60; i++) {
    window.__sl.spawnEnemy('chaser', s.player.x + Math.cos(i * 2.4) * (60 + (i % 9) * 30), s.player.y + Math.sin(i * 2.4) * (60 + (i % 9) * 30));
    s.enemies[s.enemies.length - 1].horde = true;
  }
});
check('무리가 붙어도 지휘 개체를 겨누는 대원이 있다', await until(() => { const s = window.__sl.app.state; return s.squad.some((m) => m.targetId === s.objective.target.id); }, 5000));
await shot('boss-aim');
await ev(() => { const s = window.__sl.app.state; s.objective.target.elite.shield = 0; window.__waves = 0; window.__watch = setInterval(() => { window.__waves = Math.max(window.__waves, window.__sl.app.renderer.shift.counts().waves); }, 16); });
check('보호막이 깨지면 충격파가 퍼지고 무리가 멈춘다', await until(() => window.__waves > 0 && window.__sl.app.state.enemies.some((e) => e.horde && (e.fx?.stunLeft ?? 0) > 0), 5000));
await shot('boss-shock');
await ev(() => { clearInterval(window.__watch); const t = window.__sl.app.state.objective.target; t.hp = Math.min(t.hp, t.captureHp + 1); t.x = window.__sl.app.state.player.x + 60; t.y = window.__sl.app.state.player.y; });
check('무력화하면 확보 안내로 바뀐다', await until(() => /곁에서 확보/.test(document.querySelector('.op-objective').textContent), 20000), await goalText());
check('곁에 있으면 확보가 끝난다', await until(() => window.__sl.app.state.objective.captured, 30000), await goalText());

check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));

// ---------- 8. 맵에서 줍는 물건 (19 문서 5.2절): 줍기, 화면 밖 상자의 방향, 상자 열림 ----------
await launch(true, 'shift-supplies');
await ev(() => { const s = window.__sl.app.state; s.shift.pendingPicks = -1e6; const u = s.shift.supply; const p = s.player; u.items.length = u.drops.length = 0; u.propIn = u.dropIn = 1e9; u.drops.push({ id: 9001, x: p.x + 1100, y: p.y + 200, fall: 0, total: 1, open: -1, indoor: false }); });
await wait(300);
await shot('supply-far');
await ev(() => { const s = window.__sl.app.state; const p = s.player; s.shift.supply.items.push({ id: 9002, kind: 'beacon', x: p.x, y: p.y, tick: 0 }); for (let i = 0; i < 40; i++) s.shift.shards.push({ id: 95000 + i, x: p.x + Math.cos(i) * 700, y: p.y + Math.sin(i) * 400, value: 0.01, alive: true, tick: 0, pulled: false }); });
check('회수 신호기: 멀리 있던 조각을 모두 줍는다', await page.waitForFunction(() => window.__sl.app.state.shift.shards.every((g) => !g.alive || g.id < 95000 || g.id >= 95040), null, { timeout: 8000 }).then(() => true, () => false), JSON.stringify(await ev(() => { const s = window.__sl.app.state; return { picked: s.shift.supply.picked, phase: s.phase, items: s.shift.supply.items, left: s.shift.shards.filter((g) => g.alive && g.id >= 95000).slice(0, 3), at: [s.player.x, s.player.y], squad: s.squad.map((m) => [m.x, m.y, m.state]) }; })));
await ev(() => { const s = window.__sl.app.state; s.shift.supply.drops = [{ id: 9003, x: s.player.x, y: s.player.y, fall: 0.05, total: 1, open: -1, indoor: false }]; window.__ranks = Object.values(s.shift.tactics).reduce((a, b) => a + b, 0); });
check('보급 상자: 닿으면 열리고 멈추지 않은 채 전술이 오른다', await page.waitForFunction(() => Object.values(window.__sl.app.state.shift.tactics).reduce((a, b) => a + b, 0) > window.__ranks && window.__sl.app.state.phase === 'playing', null, { timeout: 8000 }).then(() => true, () => false));
await wait(150);
await shot('supply-open');

await browser.close();
console.log(failed ? `\n실패 ${failed}개` : '\n모두 통과');
process.exit(failed ? 1 : 0);
