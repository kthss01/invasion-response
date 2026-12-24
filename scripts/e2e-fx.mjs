// 지상 전투 이펙트 E2E (작업 04 combat-fx): 무기별 타격감, 글자 상한, 처치·폭발 흐름, 지속 효과, 보스 연출, 설정.
// E2E 전용 빌드의 검증 훅(window.__sl, window.__slFx)을 쓴다. 장면을 세운 뒤 일시정지해 같은 순간을 찍는다.
// 사용법: node scripts/e2e-fx.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';
import { fxScene } from './lib/fx-scene.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let failed = 0;
const errors = [];
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, ...options });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window && '__slFx' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
  return page;
}
const page = await open();
/** HUD 를 가리고 전장만 찍는다 */
const shot = async (name, w = 700, h = 440, dx = 0, dy = 0) => {
  if (!shotDir) return;
  await page.evaluate(() => (document.getElementById('ui').style.visibility = 'hidden'));
  await page.screenshot({ path: `${shotDir}/${name}.png`, clip: { x: 683 - w / 2 + dx, y: 384 - h / 2 + dy, width: w, height: h } });
  await page.evaluate(() => (document.getElementById('ui').style.visibility = ''));
};
const pause = () => page.evaluate(() => window.__sl.app.pause());
const resume = () => page.evaluate(() => window.__sl.app.resume());
const counts = () => page.evaluate(() => window.__slFx.counts());

// ── 1. 무기 계열 × 단계: 대원 6명 앞에 표적을 세우고 실제로 쏘게 한다 ──
await page.evaluate(fxScene, { enemies: 0, boss: false });
await page.evaluate(() => {
  clearInterval(window.__fxTimer);
  const st = window.__sl.app.state;
  st.weaponLevels = { projectile: 1, orbit: 0, pulse: 0 };
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    for (const r of [150, 260]) window.__sl.spawnEnemy(i % 2 ? 'brute' : 'chaser', st.player.x + Math.cos(a) * r, st.player.y + Math.sin(a) * r * 0.75);
  }
});
// 컴퓨터가 바쁘면 게임이 느리게 돌므로 실제 시간이 아니라 게임 시간으로 기다린다
await page.waitForFunction(() => window.__sl.app.state.time > 2.6, null, { timeout: 20000 });
const w = await page.evaluate(() => ({ ...window.__slFx.weapon.stats }));
check('명중 불꽃이 탄이 사라진 자리에 생긴다', w.impacts > 20, JSON.stringify(w));
check('재래식 총은 탄피를 떨군다', w.casings > 2, `casings ${w.casings}`);
check('저격 관통이 따로 표시된다', w.pierces > 0, `pierces ${w.pierces}`);
await page.waitForFunction(() => window.__slFx.weapon.beams.some((b) => Math.hypot(b.x1 - b.x0, b.y1 - b.y0) > 90) && window.__sl.app.state.squad.filter((s) => window.__sl.app.state.tick - s.firedTick < 4).length >= 2, null, { polling: 'raf', timeout: 8000 }).catch(() => {});
await pause();
await shot('weapons', 720, 520);
await resume();

// ── 2. 밀집 전투의 글자 상한 ──
await page.evaluate(fxScene, { enemies: 350, boss: false, explosions: true });
let maxTexts = 0;
let maxParticles = 0;
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(150);
  const c = await counts();
  maxTexts = Math.max(maxTexts, c.texts);
  maxParticles = Math.max(maxParticles, c.particles);
}
check('적 350에서 피해 숫자 16개·입자 520개 이하', maxTexts > 0 && maxTexts <= 16 && maxParticles > 20 && maxParticles <= 520, `글자 ${maxTexts}, 입자 ${maxParticles}`);

// ── 3. 폭발 흐름과 계통별 처치: 빈 전장에서 시간을 나눠 찍는다 ──
await page.evaluate(fxScene, { enemies: 0, boss: false });
await page.evaluate(() => {
  clearInterval(window.__fxTimer);
  const st = window.__sl.app.state;
  st.weaponLevels = { projectile: 1, orbit: 0, pulse: 0 };
  st.events.push({ type: 'explosion', x: st.player.x + 170, y: st.player.y, radius: 85 });
});
const phases = [];
for (const [name, ms] of [['blast-1-flash', 40], ['blast-2-wave', 90], ['blast-3-smoke', 330], ['blast-4-scorch', 1300]]) {
  await page.waitForTimeout(ms);
  await pause();
  const c = await counts();
  phases.push(c);
  await shot(name, 260, 240, 180, 0);
  await resume();
}
check('폭발이 섬광 → 연기 → 그을음으로 이어진다', phases[0].flashes + phases[0].rings > 0 && phases[2].smokes > 0 && phases[3].smokes === 0 && phases[3].decals > 0, phases.map((p) => `섬광${p.flashes} 고리${p.rings} 연기${p.smokes} 얼룩${p.decals}`).join(' → '));

for (const family of ['vanguard', 'infested', 'machine']) {
  await page.evaluate((f) => {
    const sl = window.__sl;
    const st = sl.app.state;
    sl.app.renderer.setCrowdFamily(f);
    for (const [i, kind] of ['chaser', 'runner', 'brute', 'brute'].entries()) {
      sl.spawnEnemy(kind, st.player.x - 170 + i * 110, st.player.y - 130);
      const e = st.enemies.at(-1);
      if (i === 3) e.variant = 'elite';
    }
  }, family);
  await page.waitForTimeout(60); // 한 번 그려져야 외형을 안다
  await page.evaluate(() => {
    const st = window.__sl.app.state;
    for (const e of st.enemies) {
      e.alive = false;
      st.events.push({ type: 'enemyKilled', kind: e.kind, x: e.x, y: e.y });
    }
  });
  await page.waitForTimeout(80);
  await pause();
  const c = await counts();
  check(`처치 연출 (${family})`, c.particles > 10 && c.decals > 0, JSON.stringify(c));
  await shot(`kill-${family}`, 520, 200, 0, -130);
  await resume();
  await page.waitForTimeout(300);
}

// ── 4. 지속 효과: 연막·불길·보호 장막, 적의 제압·부식·표적 지정·감속·표적 공유 ──
await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  const p = st.player;
  st.squadFx.smokes.push({ x: p.x - 210, y: p.y, radius: 90, left: 20, reduction: 0.5 });
  st.squadFx.fires.push({ x: p.x + 210, y: p.y + 30, radius: 85, left: 20, tickLeft: 1, damage: 0, owner: 0 });
  st.squadFx.shelterLeft = 20;
  ['slowLeft', 'mgSlowLeft', 'corrodeLeft', 'markLeft', 'shareLeft', 'stunLeft', 'jamLeft'].forEach((k, i) => {
    sl.spawnEnemy('brute', p.x - 300 + i * 100, p.y - 140);
    st.enemies.at(-1).fx = { slowLeft: 0, corrodeLeft: 0, markLeft: 0, mgSlowMul: 0.8, [k]: 60 };
  });
});
await page.waitForTimeout(700);
await pause();
await shot('status', 720, 420);
await resume();
check('불길에서 불티가 오른다', (await counts()).particles > 0);

// 병과 능력 발동 (결정 54): 이벤트 일곱 가지와 질주 잔상
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.squadFx.smokes.length = st.squadFx.fires.length = st.squadFx.shelterLeft = 0;
  st.enemies.length = 0;
  const p = st.player;
  const ids = ['assault_counter', 'assault_quick_recover', 'assault_hit_and_run', 'assault_frenzy', 'assault_grit', 'heavy_spin_up', 'sniper_execute'];
  ids.forEach((abilityId, index) => st.events.push({ type: 'abilityTriggered', index: index % 6, abilityId, x: p.x - 300 + index * 100, y: p.y - 130 }));
});
await page.waitForTimeout(110);
await pause();
await shot('abilities', 760, 440);
await resume();
const pulses = await page.evaluate(() => ({ ...window.__slFx.ability.stats }));
check('새 병과 능력 일곱 가지에 발동 연출이 있다', Object.keys(pulses).length === 7, JSON.stringify(pulses));
await page.evaluate(() => {
  for (const s of window.__sl.app.state.squad) s.abilityStates = [{ id: s.index % 2 ? 'assault_quick_recover' : 'assault_hit_and_run', cooldownLeft: 0, cooldownMax: 0, activeLeft: 5 }];
});
await page.keyboard.down('KeyD');
await page.waitForTimeout(450);
await pause();
await shot('dash', 420, 260);
await resume();
await page.keyboard.up('KeyD');
// 챕터 4~7 보스 행동과 연결선 끊김
await page.evaluate(() => {
  const sl = window.__sl;
  const st = sl.app.state;
  const p = st.player;
  st.enemies.length = 0;
  for (const dx of [-60, 60]) sl.spawnEnemy('chaser', p.x + dx, p.y - 170);
  const [a, b] = st.enemies;
  st.events.push({ type: 'linkBroken', sourceId: a.id, targetId: b.id, cause: 'source' });
  ['brood', 'volley', 'summon', 'ward', 'phase'].forEach((action, i) => st.events.push({ type: 'bossAction', role: 'origin', action, x: p.x - 300 + i * 150, y: p.y + 110 }));
});
await page.waitForTimeout(100);
await pause();
await shot('boss-actions', 760, 440);
await resume();

// ── 5. 보스: 등장 → 예고(폭발 위에서도 보임) → 손상 단계 → 처치 ──
await page.evaluate(fxScene, { enemies: 40, boss: true });
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.boss.x = st.player.x - 230;
  st.boss.y = st.player.y - 20;
  st.boss.speed = 0;
});
await page.waitForTimeout(180);
await pause();
await shot('boss-1-entrance');
await resume();
/** 보스 앞 띠 가장자리의 예고색 픽셀 수 */
const telegraphPixels = () =>
  page.evaluate(() => {
    const c = document.getElementById('game');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 255) < 6 && Math.abs(d[i + 1] - 61) < 6 && Math.abs(d[i + 2] - 110) < 6) n++;
    return n;
  });
const telegraph = async () => {
  await page.evaluate(() => {
    const st = window.__sl.app.state;
    const b = st.boss;
    Object.assign(b.brain, { mode: 'telegraph', timer: 0, dirX: 1, dirY: 0 });
    // 예고 띠 위에 폭발을 겹쳐 가려지지 않는지 본다
    for (const d of [120, 230]) st.events.push({ type: 'explosion', x: b.x + d, y: b.y, radius: 85 });
  });
  await page.waitForTimeout(140);
  await pause();
  const n = await telegraphPixels();
  return n;
};
const full = await telegraph();
await shot('boss-2-telegraph');
await resume();
check('폭발이 겹쳐도 돌진 예고선이 보인다', full > 1200, `예고색 픽셀 ${full}`);
await page.evaluate(() => {
  const b = window.__sl.app.state.boss;
  Object.assign(b.brain, { mode: 'chase', timer: -99 });
  b.hp = b.maxHp * 0.3;
});
await page.waitForTimeout(160);
await pause();
await shot('boss-3-damaged');
await resume();
// 새 보스의 예고 구역(포격·정신 파동): 폭발이 겹쳐도 경계선이 보이고, 터지면 연출이 나온다
const zone = async (delayLeft) =>
  page.evaluate((delay) => {
    const st = window.__sl.app.state;
    const p = st.player;
    st.hazards = [
      { x: p.x + 190, y: p.y + 60, radius: 80, inner: 0, delayLeft: delay, delayMax: 1.5, damage: 0, kind: 'artillery' },
      { x: p.x - 230, y: p.y - 20, radius: 170, inner: 0, delayLeft: delay, delayMax: 1.5, damage: 0, kind: 'pulse' },
    ];
    if (delay > 0.5) st.events.push({ type: 'explosion', x: p.x + 220, y: p.y + 60, radius: 85 });
  }, delayLeft);
await zone(0.9);
await page.waitForTimeout(140);
await pause();
const zonePx = await telegraphPixels();
await shot('boss-6-hazard');
await resume();
check('폭발이 겹쳐도 예고 구역 경계선이 보인다', zonePx > 1200, `예고색 픽셀 ${zonePx}`);
await page.waitForTimeout(900);
await zone(0.02);
await page.waitForTimeout(120);
await pause();
const zoneFx = await counts();
const zoneLeft = await page.evaluate(() => window.__sl.app.state.hazards.length);
await shot('boss-7-hazard-blast');
await resume();
check('예고 구역이 터지면 폭발 연출이 나온다', zoneLeft === 0 && zoneFx.rings > 0 && zoneFx.particles > 0, JSON.stringify(zoneFx));
// 탄 고리 준비 동작(ai.charge): 폭발이 겹쳐도 조여드는 붉은 고리가 보인다
const quiet = await telegraphPixels();
await page.evaluate(() => {
  const st = window.__sl.app.state;
  const b = st.boss;
  b.ai = { timerA: 0, timerB: 0, timerC: 0, wardLeft: 0, phase: 0, charge: 'ring', chargeLeft: 0.55 };
  st.events.push({ type: 'explosion', x: b.x + 60, y: b.y, radius: 85 });
});
await page.waitForFunction(() => window.__sl.app.state.boss.ai.chargeLeft < 0.4, null, { polling: 'raf', timeout: 5000 });
await pause();
const chargePx = await telegraphPixels();
await shot('boss-8-charge');
await page.evaluate(() => (window.__sl.app.state.boss.ai = undefined));
await resume();
check('폭발이 겹쳐도 보스 준비 동작 고리가 보인다', chargePx - quiet > 400, `예고색 픽셀 ${quiet} → ${chargePx}`);
await page.evaluate(() => {
  const st = window.__sl.app.state;
  const b = st.boss;
  b.alive = false;
  st.events.push({ type: 'enemyKilled', kind: 'boss', x: b.x, y: b.y });
});
await page.waitForTimeout(500);
await pause();
await shot('boss-4-breaking');
await resume();
await page.waitForTimeout(620);
await pause();
await shot('boss-5-explosion');
await resume();
const bs = await page.evaluate(() => ({ ...window.__slFx.boss.stats }));
check('보스 등장·손상 단계·처치 연출이 한 번씩', bs.entrances === 1 && bs.stages === 1 && bs.deaths === 1, JSON.stringify(bs));

// ── 6. 공용 화면 설정(visualSettings): 일시정지 창 버튼, 저장, 낮음에서도 예고 유지 ──
await pause();
const row = page.locator('.screen:not(.hidden) .visual-settings');
check('일시정지 창에 화면 설정이 보인다', await row.isVisible());
if (shotDir) await page.screenshot({ path: `${shotDir}/settings-pause.png` });
await row.getByRole('radiogroup', { name: '이펙트' }).getByRole('radio', { name: '낮음' }).click();
await row.getByRole('radiogroup', { name: '화면 흔들림' }).getByRole('radio', { name: '끔' }).click();
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('sl-visual') ?? 'null'));
let v = await saved();
check('버튼으로 이펙트 낮음·흔들림 끔', v?.fx === 'low' && v?.shake === 'off', JSON.stringify(v));
await page.evaluate(fxScene, { enemies: 40, boss: true });
await page.evaluate(() => {
  const st = window.__sl.app.state;
  Object.assign(st.boss, { x: st.player.x - 230, y: st.player.y - 20, speed: 0 });
});
await page.waitForTimeout(100);
const low = await telegraph();
await shot('boss-telegraph-low');
check('낮음에서도 돌진 예고가 그대로 보인다', low > 1200, `예고색 픽셀 ${low}`);
await resume();
await page.evaluate(fxScene, { enemies: 350, boss: false, explosions: true });
let lowMax = 0;
let lowTexts = 0;
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(150);
  const c = await counts();
  lowMax = Math.max(lowMax, c.particles);
  lowTexts = Math.max(lowTexts, c.texts);
}
check('낮음이면 입자 220개·글자 8개 이하', lowMax > 0 && lowMax <= 220 && lowTexts <= 8, `입자 ${lowMax}, 글자 ${lowTexts}`);
await page.close();

// 동작 줄이기 환경: 고른 적이 없으면 입자는 낮음 상한, 흔들림 없음. 예고는 그대로
const calm = await open({ reducedMotion: 'reduce' });
await calm.evaluate(fxScene, { enemies: 350, boss: false, explosions: true });
let calmMax = 0;
for (let i = 0; i < 6; i++) {
  await calm.waitForTimeout(150);
  calmMax = Math.max(calmMax, await calm.evaluate(() => window.__slFx.counts().particles));
}
check('동작 줄이기 환경에서는 기본값이 낮은 강도', calmMax > 0 && calmMax <= 220, `입자 ${calmMax}`);
await calm.evaluate(() => window.__sl.app.pause());
check('움직임 줄이기 칸이 켜져 있다', await calm.locator('.visual-settings input[type=checkbox]').isChecked());
await calm.close();

check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
// 컴퓨터가 바쁘면 닫기가 끝나지 않을 때가 있어 5초까지만 기다린다 (process.exit 이 브라우저를 함께 끝낸다)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
console.log(failed === 0 ? '\n모든 항목 통과' : `\n실패 ${failed}개`);
process.exit(failed === 0 ? 0 : 1);
