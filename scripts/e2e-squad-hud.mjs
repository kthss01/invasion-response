// 분대 초상화 HUD(결정 29)·사주경계 애니메이션(결정 30) E2E: 6명 분대 카드, 상태 표시, 툴팁, 변경분 갱신,
// 이동(게걸음 경계)·정지(무릎 쏴)·접촉(스냅 조준·"접촉!")·쓰러짐 연속 스크린샷, 적 250 + 보스 프레임 p95.
// E2E 전용 빌드(vite build --mode e2e)에서 검증 훅(window.__sl, window.__slPoses, window.__slSquadBar)을 쓴다.
// 사용법: node scripts/e2e-squad-hud.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
// 기기 배율 2: 확대 스크린샷에서 픽셀 자세가 보이도록 (성능 측정도 이 배율에서 한다 — 더 엄격)
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n, clip) => shotDir && page.screenshot({ path: `${shotDir}/${n}.png`, ...(clip ? { clip } : {}) });
const poses = () => page.evaluate(() => window.__sl.app.state.squad.map((s) => ({ id: s.id, state: s.state, pose: window.__slPoses.get(s.id) ?? null })));
/** 분대 주변 확대 (분대 중심은 화면 가운데) */
const squadClip = async (n) => {
  const c = await page.evaluate(() => {
    const cv = document.querySelector('canvas').getBoundingClientRect();
    return { cx: cv.left + cv.width / 2, cy: cv.top + cv.height / 2 };
  });
  await shot(n, { x: c.cx - 130, y: c.cy - 120, width: 260, height: 220 });
};
const BAR_CLIP = { x: 0, y: 0, width: 1280, height: 170 };

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());

// ---------- 6명 분대 구성 (병과·계급·능력·장비가 다른 대원) ----------
await page.evaluate(() => {
  const sl = window.__sl;
  sl.app.startRun(7);
  const st = sl.app.state;
  const base = st.squad[0];
  const specs = [
    { name: '한서윤', nickname: '망치', classId: 'heavy', rank: 5, weapon: 'mg', abilities: ['heavy_rocket_launcher', 'heavy_wide_blast', 'heavy_extra_rocket', 'heavy_spin_up'], items: { grenade: 0 } },
    { name: '박도현', nickname: '돌풍', classId: 'assault', rank: 3, weapon: 'shotgun', abilities: ['assault_breach_fire', 'assault_dash', 'assault_hold_on'], items: {} },
    { name: '이지안', nickname: '매눈', classId: 'sniper', rank: 4, weapon: 'sniperRifle', abilities: ['sniper_pierce', 'sniper_far_sight', 'sniper_priority'], items: {} },
    { name: '최하린', classId: 'support', rank: 2, weapon: 'rifle', abilities: ['support_field_care'], items: { medkit: 0 } },
    { name: '정우진', classId: 'rookie', rank: 0, weapon: 'rifle', abilities: [], items: {} },
    { name: '강민서', classId: 'assault', rank: 1, weapon: 'shotgun', abilities: [], items: { grenade: 100 } },
  ];
  st.squad = specs.map((sp, i) => {
    const s = structuredClone(base);
    Object.assign(s, sp, { index: i, id: `hud-${i}`, itemCooldowns: Object.fromEntries(Object.entries(sp.items).map(([k, left]) => [k, { left, max: left }])), tier: i === 0 ? 'laser' : 'conventional' });
    delete s.items;
    s.x = st.player.x + Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / 6) * 60;
    s.y = st.player.y + Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / 6) * 60;
    s.hp = s.maxHp = 100;
    return s;
  });
  st.commandLeader = 0; // 분대를 바꿨으므로 지휘관(최고 계급 장교 = 중위 한서윤)을 다시 지정
  // 적을 모두 치워 조용한 상태에서 시작 (접촉은 뒤에서 따로 만든다)
  for (const e of st.enemies) e.alive = false;
  st.enemies.length = 0;
  for (const seg of (st.balance = structuredClone(st.balance)).spawn.schedule) seg.rate = 0;
  sl.tank();
});
// 새 런 첫 프레임은 스프라이트 굽기 등으로 늦을 수 있다: 카드가 다시 만들어질 때까지 기다린다
await page.waitForFunction(() => document.querySelectorAll('.squad-bar .sb-card').length === 6, null, { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(200);

// ---------- 초상화 HUD ----------
const cards = page.locator('.squad-bar .sb-card');
check('상단 분대 HUD 표시', await page.locator('.squad-bar:not(.hidden)').isVisible());
check('대원 카드 6장', (await cards.count()) === 6, JSON.stringify(await page.evaluate(() => ({ mode: window.__sl.app.mode, phase: window.__sl.app.state?.phase, n: window.__sl.app.state?.squad.length, cards: document.querySelectorAll('.sb-card').length, hud: document.querySelector('.hud')?.className }))));
check('카드 이름·별명', (await cards.nth(0).textContent()).includes('한서윤') && (await cards.nth(0).locator('.sb-sub').textContent()).includes('망치'));
check('분대장 표식은 최고 계급 1명', (await page.locator('.sb-card.leader').count()) === 1 && (await cards.nth(0).evaluate((n) => n.classList.contains('leader'))));
check('계급장: 장교 금색 사각 2개(중위), 사병 갈매기 2줄(상병)', (await cards.nth(0).locator('.sb-rank.officer i').count()) === 2 && (await cards.nth(3).locator('.sb-rank:not(.officer) i').count()) === 2);
check('초상 캔버스', (await page.locator('.sb-card .sb-por canvas').count()) === 6);
check('병과 표식', (await cards.nth(2).locator('.sb-cls').textContent()) === '저격');
{
  // 결정 54(병과 능력 두 갈래 재설계): 로켓은 heavy_rocket_launcher 능력(쿨다운). 없어진 heavy_bulwark 대신 갈래 능력
  const ab = { all: await cards.nth(0).locator('.sb-ab').count(), active: await cards.nth(0).locator('.sb-ab:not(.passive)').count() };
  check('능력 아이콘: 중화기 로켓 쿨다운 + 능력 (최대 4)', ab.all === 4 && ab.active === 1, JSON.stringify(ab));
}
check('소형 장비 재사용 시간 (준비됨 ✓, 남은 초)', (await cards.nth(0).locator('.sb-item.it-grenade').textContent()) === '✓' && Number(await cards.nth(5).locator('.sb-item.it-grenade').textContent()) > 90 && (await cards.nth(3).locator('.sb-item.it-medkit').count()) === 1);
check('처치 수', (await cards.nth(0).locator('.sb-kills').textContent()) === '0');
check('작전 목표·타이머와 겹치지 않음', await page.evaluate(() => {
  const r = (q) => document.querySelector(q)?.getBoundingClientRect();
  const bar = r('.squad-bar');
  const hits = [...document.querySelectorAll('.squad-bar .sb-card')].map((c) => c.getBoundingClientRect());
  const others = ['.timer', '.bars', '.op-objective'].map(r).filter(Boolean);
  return !!bar && hits.every((h) => others.every((o) => h.right <= o.left || h.left >= o.right || h.bottom <= o.top || h.top >= o.bottom));
}));

// 변경분만 갱신: 카드 DOM 이 프레임마다 다시 만들어지지 않는다
await page.evaluate(() => {
  window.__hudMarks = [...document.querySelectorAll('.squad-bar .sb-card')];
  window.__hudMut = 0;
  window.__hudObs = new MutationObserver((l) => (window.__hudMut += l.length));
  window.__hudObs.observe(document.querySelector('.squad-bar'), { subtree: true, childList: true, attributes: true, characterData: true });
});
await page.waitForTimeout(1000);
const stable = await page.evaluate(() => ({
  same: [...document.querySelectorAll('.squad-bar .sb-card')].every((c, i) => c === window.__hudMarks[i]),
  mut: window.__hudMut,
}));
check('카드 DOM 유지 (재생성 없음)', stable.same);
check('정지 상태 1초간 DOM 변경 적음 (쿨다운 진행만)', stable.mut < 120, `변경 ${stable.mut}건/초`);

// 피격 번쩍
const flash = await page.evaluate(async () => {
  const s = window.__sl.app.state.squad[1];
  s.hp -= 20;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return document.querySelectorAll('.squad-bar .sb-card')[1].getAnimations().length;
});
check('피격 시 카드 붉게 번쩍', flash > 0);

// 툴팁
await cards.nth(2).hover();
await page.waitForTimeout(100);
check('툴팁: 능력 설명', (await cards.nth(2).locator('.sb-tip').isVisible()) && (await cards.nth(2).locator('.sb-tip').textContent()).includes('관통'));
await shot('hud-tooltip', { x: 0, y: 0, width: 1280, height: 280 });
await page.mouse.move(640, 600);

// 능력 발동 연출: 일시정지 중(시뮬레이션이 abilityStates 를 덮어쓰지 않을 때) 작전당 1회 능력 횟수를 줄여 HUD 를 직접 갱신
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
const trig = await page.evaluate(() => {
  const st = window.__sl.app.state;
  const bar = window.__slSquadBar;
  const s = st.squad[1];
  // 복제해 만든 대원이라 시뮬레이션 능력 상태가 비어 있다: 버티기 상태를 직접 둔다
  s.abilityStates = [{ id: 'assault_hold_on', cooldownLeft: 0, cooldownMax: 0, usesLeft: 1, activeLeft: 0 }];
  bar.update(st);
  const before = bar.triggers;
  s.abilityStates = [{ id: 'assault_hold_on', cooldownLeft: 0, cooldownMax: 0, usesLeft: 0, activeLeft: 2 }];
  bar.update(st);
  const card = document.querySelectorAll('.squad-bar .sb-card')[1];
  const callout = card.querySelector('.sb-callout');
  return { fired: bar.triggers - before, text: callout.textContent, anim: callout.getAnimations().length, spent: !!card.querySelector('.sb-ab.spent') };
});
check('작전당 1회 능력 발동: 감지·"버티기!" 문구·횟수 0 흐림', trig.fired >= 1 && trig.text === '버티기!' && trig.anim > 0 && trig.spent, JSON.stringify(trig));
await page.waitForTimeout(150);
await shot('hud-ability-trigger', { x: 0, y: 0, width: 1280, height: 170 });
await page.keyboard.press('Escape');
await page.waitForTimeout(100);

// ---------- 사주경계: 이동 ----------
await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
let ps = await poses();
check('이동 중: 모두 경계 걸음·총 낮춤', ps.every((p) => p.pose && p.pose.stance === 'walk' && p.pose.hold === 'low'), JSON.stringify(ps.map((p) => p.pose?.stance + '/' + p.pose?.hold)));
const zones = ps.map((p) => p.pose?.zone);
check('6명 구역: 전방·전방 우·우·후미·좌·전방 좌', zones.join(',') === 'front,frontRight,right,rear,left,frontLeft', zones.join(','));
const sideLook = ps[2].pose && Math.abs(Math.atan2(Math.sin(ps[2].pose.lookAngle + Math.PI / 2), Math.cos(ps[2].pose.lookAngle + Math.PI / 2))) > Math.PI / 4;
check('측면 대원은 진행 방향(위)이 아닌 자기 구역을 본다 (게걸음)', sideLook);
await shot('pose-1-move-a');
await squadClip('pose-1-move-a-zoom');
await page.waitForTimeout(500);
await shot('pose-2-move-b');
await squadClip('pose-2-move-b-zoom');
// 훑기: 시간이 흐르면 시선이 움직인다
const look1 = ps.map((p) => p.pose.lookAngle);
await page.waitForTimeout(700);
ps = await poses();
check('훑기: 시선이 구역 안에서 움직인다', ps.some((p, i) => Math.abs(p.pose.lookAngle - look1[i]) > 0.05));
// 방향 전환 → 분대장 수신호
await page.keyboard.up('KeyW');
await page.keyboard.down('KeyD');
await page.waitForTimeout(80);
ps = await poses();
check('큰 방향 전환 시 분대장 수신호', ps[0].pose.handSignal === true && ps.slice(1).every((p) => !p.pose.handSignal));
await shot('pose-3-turn-signal');
await squadClip('pose-3-turn-signal-zoom');
await page.waitForTimeout(600);
await page.keyboard.up('KeyD');

// ---------- 정지 → 무릎 쏴 ----------
await page.waitForTimeout(150);
ps = await poses();
check('정지 직후: 서서 경계', ps.every((p) => p.pose.stance === 'stand'));
await page.waitForTimeout(500);
ps = await poses();
check('정지 0.4초 뒤: 무릎 쏴', ps.every((p) => p.pose.stance === 'kneel' && p.pose.hold === 'ready'));
await shot('pose-4-kneel');
await squadClip('pose-4-kneel-zoom');

// ---------- 접촉: 적 1마리를 사거리 안으로 ----------
const contactId = await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  sl.fastForward(0.02);
  // 이미 죽은 적 객체를 재활용하지 않고, 저격수 바로 오른쪽 위에 하나를 둔다 (생성은 시뮬레이션 내부 함수라 직접 넣는다)
  const near = st.squad[1];
  const e = { id: 99999, kind: 'chaser', x: near.x + 170, y: near.y - 40, radius: 12, hp: 1e9, maxHp: 1e9, speed: 0, contactDamage: 0, xp: 0, alive: true, hitFlash: 0, orbitReady: 0, brain: null, ranged: null, elite: null, captureHp: 0, suppressed: false };
  st.enemies.push(e);
  st.hash.insert?.(e);
  return near.id;
});
await page.waitForTimeout(120);
ps = await poses();
const contact = ps.find((p) => p.pose && p.pose.contact > 0);
check('접촉: 가장 가까운 대원 1명이 "접촉!"', !!contact && contact.id === contactId, JSON.stringify(ps.map((p) => [p.id, +(p.pose?.contact ?? 0).toFixed(2)])));
check('접촉: 사거리 안 대원은 견착 조준', ps.filter((p) => p.pose?.hold === 'aim').length >= 1);
await shot('pose-5-contact');
await squadClip('pose-5-contact-zoom');
await page.waitForTimeout(300);
await shot('pose-6-contact-fire');
await squadClip('pose-6-contact-fire-zoom');

// ---------- 쓰러짐·업힘·전사·장전 ----------
await page.evaluate(() => {
  const st = window.__sl.app.state;
  for (const e of st.enemies) e.alive = false;
  const [, , sniper, support, rookie, assault2] = st.squad;
  // 쓰러짐 (출혈 진행)
  // 다른 대원이 업거나 안정화하지 않도록 멀리 둔다
  rookie.state = 'downed';
  rookie.hp = 0;
  rookie.bleed = 23.4;
  rookie.x += 700;
  // 업힘: 강민서를 지원병이 업는다
  assault2.state = 'carried';
  assault2.hp = 0;
  assault2.carriedBy = support.index;
  assault2.bleed = 31;
  support.carrying = assault2.index;
  // 전사 + 장전 표시(시뮬레이션 장전 필드가 생기기 전 선택적 읽기 검증)
  sniper.state = 'dead';
  Object.assign(st.squad[0], { ammo: 0, reloading: true, reloadLeft: 3, reloadTime: 3.5 });
  // 탄 1발: 주변에 적이 없으면 시뮬레이션이 전술 장전을 시작한다(분대 설계 3.5)
  Object.assign(st.squad[1], { ammo: 1, reloading: false, reloadLeft: 0 });
  // 지금부터 매 프레임 기록한다. 아래 카드 검사가 느리면 그사이 장전이 끝나므로, 나중에 보기 시작하면 놓친다
  const seen = (window.__reloadSeen = { sim: 0, hud: 0, both: 0 });
  const watch = () => {
    const sim = st.squad[1].reloading;
    const hud = document.querySelectorAll('.squad-bar .sb-card')[1].classList.contains('reloading');
    if (sim) seen.sim++;
    if (hud) seen.hud++;
    if (sim && hud) seen.both++;
    if (window.__sl.app.state === st) requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
});
await page.waitForTimeout(300);
check('쓰러짐 카드: 흑백 + 출혈 초', (await cards.nth(4).evaluate((n) => n.classList.contains('downed'))) && /^2[0-9]$/.test(await cards.nth(4).locator('.sb-bleed').textContent()));
check('업힘 카드: 업은 대원 이름', (await cards.nth(5).locator('.sb-band').textContent()).includes('최하린'));
check('업는 대원 카드: 업는 중 표시', (await cards.nth(3).locator('.sb-band').textContent()).includes('업는 중'));
check('전사 카드: 검은 띠', (await cards.nth(2).evaluate((n) => n.classList.contains('dead'))) && (await cards.nth(2).locator('.sb-band').textContent()) === '전사');
check('장전 띠 + 탄창 막대', (await cards.nth(0).evaluate((n) => n.classList.contains('reloading'))) && (await cards.nth(0).locator('.sb-ammo span').textContent()) === '장전');
// 장전 시작은 시뮬레이션이 정한다(이어 쏘기나 장비 사용이 끝난 뒤). 시간이 아니라 기록된 상태를 기다린다
const tactical = await page.waitForFunction(() => window.__reloadSeen.both > 0, null, { timeout: 8000 }).then(() => true, () => false);
const s1 = await page.evaluate(() => {
  const { state, ammo, magazine, reloading, reloadLeft, burstLeft, itemBusy, carrying } = window.__sl.app.state.squad[1];
  return { state, ammo, magazine, reloading, reloadLeft, burstLeft, itemBusy, carrying, seen: window.__reloadSeen, mode: window.__sl.app.mode, enemies: window.__sl.app.state.enemies.filter((e) => e.alive).length, card: document.querySelectorAll('.squad-bar .sb-card')[1].className };
});
check('탄 부족 → 전술 장전 (실제 시뮬레이션 장전이 HUD 에 보임)', tactical, JSON.stringify(s1));
await shot('hud-states', BAR_CLIP);
await shot('pose-7-downed');
await squadClip('pose-7-downed-zoom');

// ---------- 경계 부채꼴 끄기 ----------
check('경계 부채꼴 설정 저장', await page.evaluate(() => {
  window.__slPoses.setGuardFan(false);
  const off = localStorage.getItem('survivors-lab.guardFan') === 'off';
  window.__slPoses.setGuardFan(true);
  return off;
}));

// ---------- 결정 54 능력 표시: 반격 충격 쿨다운, 치고 빠지기 지속 효과, 가속 사격 3단계 최대 ----------
{
  const r = await page.evaluate(() => {
    const sl = window.__sl;
    sl.app.startRun(9);
    const st = sl.app.state;
    const base = st.squad[0];
    st.squad = [
      { classId: 'heavy', rank: 2, weapon: 'mg', gun: 'hmg', abilities: ['heavy_rocket_launcher', 'heavy_spin_up'] },
      { classId: 'assault', rank: 5, weapon: 'shotgun', gun: 'pumpShotgun', abilities: ['assault_counter', 'assault_hit_and_run', 'assault_quick_recover'] },
    ].map((sp, i) => Object.assign(structuredClone(base), sp, { index: i, id: `ab54-${i}`, name: ['한서윤', '박도현'][i] }));
    sl.app.pause();
    const [h, a] = st.squad;
    const put = (s, id, o) => {
      const live = s.abilityStates.find((x) => x.id === id);
      if (live) Object.assign(live, o);
      else s.abilityStates.push({ id, cooldownLeft: 0, cooldownMax: 0, activeLeft: 0, ...o });
    };
    put(h, 'heavy_spin_up', { stacks: 3 });
    put(a, 'assault_counter', { cooldownLeft: 2.5, cooldownMax: 5 });
    put(a, 'assault_hit_and_run', { activeLeft: 0.8 });
    window.__slSquadBar.update(st);
    const cards = [...document.querySelectorAll('.squad-bar .sb-card')];
    return {
      cards: cards.length,
      maxed: cards[0]?.querySelectorAll('.sb-ab.maxed').length ?? 0,
      heavyNum: cards[0]?.querySelector('.sb-ab.maxed small')?.textContent ?? '',
      assault: [...(cards[1]?.querySelectorAll('.sb-ab') ?? [])].map((n) => n.className),
    };
  });
  check(
    '결정 54 능력: 가속 사격 3단계 최대 표시, 반격 충격 쿨다운, 치고 빠지기 지속 빛남',
    r.cards === 2 && r.maxed === 1 && r.heavyNum === '3' && /cooldown/.test(r.assault[0]) && !/ready/.test(r.assault[0]) && /active/.test(r.assault[1]),
    JSON.stringify(r),
  );
  await page.evaluate(() => {
    const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
    if (scr) scr.style.visibility = 'hidden';
  });
  await page.waitForTimeout(150);
  await shot('hud-abilities-54', { x: 0, y: 0, width: 1280, height: 130 });
}

// ---------- 성능: 적 250 + 보스 (시간 기준이라 컴퓨터 부하에 흔들린다 → SL_PERF=1 일 때만, 수동 성능 측정에서 돌린다) ----------
if (process.env.SL_PERF === '1') {
  await page.evaluate(() => {
    const sl = window.__sl;
    sl.app.startRun(3);
    sl.stressFixture(250, true);
  });
  await page.waitForTimeout(600);
  await page.keyboard.down('KeyA');
  await page.evaluate(() => window.__sl.startMetrics());
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyA');
  await page.waitForTimeout(2500);
  const perf = await page.evaluate(() => ({ m: window.__sl.stopMetrics(), hud: window.__slSquadBar?.lastUpdateMs ?? null }));
  const hudCost = await page.evaluate(() => {
    const bar = window.__slSquadBar;
    const st = window.__sl.app.state;
    if (!bar) return null;
    const t = [];
    for (let i = 0; i < 300; i++) {
      const t0 = performance.now();
      bar.update(st);
      t.push(performance.now() - t0);
    }
    t.sort((a, b) => a - b);
    return { p50: +t[150].toFixed(3), p95: +t[285].toFixed(3) };
  });
  console.log('성능', JSON.stringify(perf.m), 'HUD 갱신', JSON.stringify(hudCost));
  check('적 250 + 보스: 렌더(+HUD) p95 < 8ms', perf.m.render.p95 < 8, `render p95 ${perf.m.render.p95}ms, frame p95 ${perf.m.frame.p95}ms`);
  check('HUD 갱신 p95 < 0.5ms', hudCost && hudCost.p95 < 0.5, JSON.stringify(hudCost));
  await shot('perf-250-boss');
} else {
  console.log('SKIP  성능 기준 검사 (SL_PERF=1 로 실행)');
}

check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\n모두 통과' : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
