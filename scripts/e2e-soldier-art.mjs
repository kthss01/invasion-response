// 대원 캐릭터 그림 E2E (결정 57, docs/design/10-art-direction.md): 필드 대원 병과 실루엣·방어구·무기 단계, 동작,
// 초상(표정·계급 장비·병과 배경) 장면을 같은 크기로 찍고(1배 + 3배 확대), 적 350 + 분대 6명 프레임 비용을 잰다.
// 전후 비교를 위해 새 훅(window.__slSoldierArt)이 없어도 장면·측정은 돌아간다.
// 사용법: node scripts/e2e-soldier-art.mjs <URL> [스크린샷 폴더] [접두어]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4551/invasion-response/';
const shotDir = process.argv[3];
const prefix = process.argv[4] ?? '';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

/** 캔버스 영역을 1배 PNG 와 3배(최근접) PNG 로 저장 (화면 좌표 기준 영역) */
async function shot2(name, clip) {
  if (!shotDir) return;
  await page.screenshot({ path: `${shotDir}/${prefix}${name}.png`, clip });
  const data = await page.screenshot({ clip });
  const b64 = data.toString('base64');
  const up = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width * 3;
    c.height = img.height * 3;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png').split(',')[1];
  }, b64);
  const fs = await import('node:fs');
  fs.writeFileSync(`${shotDir}/${prefix}${name}-x3.png`, Buffer.from(up, 'base64'));
}

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());

// ---------- 장면: 신병 + 병과 일곱, 방어구·무기 단계가 다른 8명, 적 없음 ----------
const SPECS = [
  { name: '정우진', classId: 'rookie', rank: 0, gun: 'assaultRifle', tier: 'conventional', armor: 'armor_basic' },
  { name: '박도현', classId: 'assault', rank: 3, gun: 'pumpShotgun', tier: 'laser', armor: 'armor_reinforced' },
  { name: '강민서', classId: 'infantry', rank: 2, gun: 'battleRifle', tier: 'conventional', armor: 'armor_reinforced' },
  { name: '오세훈', classId: 'rocketeer', rank: 3, gun: 'carbine', tier: 'pulse', armor: 'armor_top' },
  { name: '한서윤', classId: 'heavy', rank: 3, gun: 'hmg', tier: 'pulse', armor: 'armor_alloy' },
  { name: '이지안', classId: 'sniper', rank: 6, gun: 'sniperRifle', tier: 'laser', armor: 'armor_reinforced' },
  { name: '윤하린', classId: 'support', rank: 2, gun: 'carbine', tier: 'conventional', armor: 'armor_top' },
  { name: '문가온', classId: 'engineer', rank: 2, gun: 'carbine', tier: 'conventional', armor: 'armor_reinforced' },
];
await page.evaluate((specs) => {
  const sl = window.__sl;
  sl.app.startRun(11);
  const st = sl.app.state;
  const base = st.squad[0];
  st.squad = specs.map((sp, i) => {
    const s = structuredClone(base);
    Object.assign(s, { name: sp.name, classId: sp.classId, rank: sp.rank, gun: sp.gun, tier: sp.tier, index: i, id: `art-${i}` });
    s.loadout = { ...s.loadout, armor: sp.armor, weaponTier: sp.tier, gun: sp.gun };
    s.x = st.player.x - 175 + i * 50;
    s.y = st.player.y + 150;
    s.faceX = 0;
    s.faceY = 1;
    s.hp = s.maxHp = 100;
    s.abilities = [];
    return s;
  });
  st.commandLeader = 3;
  st.enemies.length = 0;
  for (const seg of (st.balance = structuredClone(st.balance)).spawn.schedule) seg.rate = 0;
  sl.tank();
  sl.app.pause();
  window.__slSquadBar?.update(st);
  const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
  if (scr) scr.style.visibility = 'hidden';
}, SPECS);
await page.waitForTimeout(300);
const center = await page.evaluate(() => {
  const cv = document.querySelector('canvas').getBoundingClientRect();
  return { cx: Math.round(cv.left + cv.width / 2), cy: Math.round(cv.top + cv.height / 2) };
});
// 카메라 = 분대 중심. 분대가 player 아래 150 에 있으므로 월드→화면 배율을 읽어 영역을 잡는다
const zoom = await page.evaluate(() => {
  const c = document.getElementById('game');
  return (c.getBoundingClientRect().width / c.width) * (window.__sl.app.renderer?.viewScale?.() ?? 1);
});
const lineClip = { x: center.cx - 210, y: center.cy + 150 - 55, width: 420, height: 100 }; // 일시정지 중 카메라는 player 에 머문다
await shot2('field-lineup', lineClip);
check('장면 준비 (신병 + 병과 일곱)', (await page.evaluate(() => new Set(window.__sl.app.state.squad.map((s) => s.classId)).size)) === 8, `zoom ${zoom}`);

// 흑백: 색을 빼도 병과가 구분되는지 (같은 장면을 회색조로)
if (shotDir) {
  const fs = await import('node:fs');
  const data = (await page.screenshot({ clip: lineClip })).toString('base64');
  const gray = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width * 3;
    c.height = img.height * 3;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.filter = 'grayscale(1)';
    x.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png').split(',')[1];
  }, data);
  fs.writeFileSync(`${shotDir}/${prefix}field-lineup-gray-x3.png`, Buffer.from(gray, 'base64'));
}

const hasArt = await page.evaluate(() => '__slSoldierArt' in window && '__slSoldierActs' in window);

// ---------- 방어구·무기 단계 사다리: 같은 병과(기관총병·신병·로켓병·기술병)를 단계만 바꿔 세운다 ----------
await page.evaluate(() => {
  const st = window.__sl.app.state;
  const ladder = [
    ['heavy', 'armor_basic', 'conventional'],
    ['heavy', 'armor_reinforced', 'laser'],
    ['heavy', 'armor_alloy', 'pulse'],
    ['heavy', 'armor_top', 'pulse'],
    ['rookie', 'armor_basic', 'conventional'],
    ['rookie', 'armor_top', 'laser'],
    ['rocketeer', 'armor_basic', 'conventional'],
    ['engineer', 'armor_top', 'laser'],
  ];
  st.squad.forEach((s, i) => {
    const [cls, armor, tier] = ladder[i];
    s.classId = cls;
    s.gun = cls === 'heavy' ? 'hmg' : 'assaultRifle';
    s.weapon = cls === 'heavy' ? 'mg' : 'rifle';
    s.tier = tier;
    s.loadout = { ...s.loadout, armor, weaponTier: tier, gun: s.gun };
    s.id = `art-${i}`;
  });
});
await page.waitForTimeout(200);
// 바쁜 컴퓨터에서는 한 프레임이 350ms 넘게 걸린다: 실제로 두 프레임이 그려지기를 기다린다
await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
await shot2('field-tiers', lineClip);
if (hasArt) {
  const keys = await page.evaluate(() => [...window.__slSoldierArt.sheets.keys()]);
  check('방어구 단계마다 다른 시트 (기관총병 0~3)', [0, 1, 2, 3].every((t) => keys.some((k) => k.startsWith(`infantry|heavy|${t}|`))), keys.join(' / '));
}

// ---------- 동작: 장전·투척·피격·치료·업기·쓰러짐·탑승 ----------
if (hasArt) {
  await page.evaluate(() => {
    const st = window.__sl.app.state;
    const base = st.squad[0];
    const specs = [
      ['infantry', 'assaultRifle', 'rifle'],
      ['assault', 'pumpShotgun', 'shotgun'],
      ['heavy', 'hmg', 'mg'],
      ['sniper', 'sniperRifle', 'sniperRifle'],
      ['support', 'assaultRifle', 'rifle'],
      ['rocketeer', 'carbine', 'rifle'],
      ['engineer', 'carbine', 'rifle'],
      ['support', 'assaultRifle', 'rifle'],
    ];
    st.squad = specs.map(([cls, gun, weapon], i) => {
      const s = structuredClone(base);
      Object.assign(s, { classId: cls, gun, weapon, index: i, id: `act-${i}`, tier: 'conventional' });
      s.loadout = { ...s.loadout, armor: i % 2 ? 'armor_reinforced' : 'armor_basic', gun };
      s.x = st.player.x - 175 + i * 50;
      s.y = st.player.y + 150;
      s.state = 'active';
      s.carrying = -1;
      s.carriedBy = -1;
      s.itemAction = null;
      return s;
    });
    const sq = st.squad;
    // 0 소총 장전 (탄창 꺼냄), 3 저격총 장전(노리쇠)
    Object.assign(sq[0], { reloading: true, reloadTime: 2, reloadLeft: 1.6 });
    Object.assign(sq[3], { reloading: true, reloadTime: 2.2, reloadLeft: 2.1 });
    // 4 구급 키트 처치
    sq[4].itemAction = { kind: 'medkit', slot: 0, itemId: 'medkit', target: 6, phase: 'treat', left: 2, goalX: sq[4].x, goalY: sq[4].y };
    // 5 가 6 을 업는다
    sq[6].state = 'carried';
    sq[6].carriedBy = 5;
    sq[5].carrying = 6;
    sq[6].x = sq[5].x;
    sq[6].y = sq[5].y;
    // 7 수송기 탑승
    sq[7].state = 'extracted';
    window.__slSoldierActs.clear();
    window.__slSoldierActs.note([
      { type: 'soldierFired', index: 1, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'grenade' },
      { type: 'soldierHurt', index: 2, amount: 5 },
      { type: 'soldierBoarded', index: 7, x: sq[7].x, y: sq[7].y, carried: -1 },
    ]);
  });
  await page.waitForTimeout(250);
  const acts = await page.evaluate(() => [1, 2, 7].map((i) => window.__slSoldierActs.of(i, window.__sl.app.state.time)?.kind ?? null));
  check('동작 기록: 투척·피격·탑승', acts.join(',') === 'throw,hit,board', acts.join(','));
  await shot2('field-actions', { x: center.cx - 210, y: center.cy + 150 - 60, width: 420, height: 105 });
  // 쓰러짐: 0 을 눕힌다
  await page.evaluate(() => {
    const st = window.__sl.app.state;
    Object.assign(st.squad[0], { state: 'downed', bleed: 10, bleedMax: 20, reloading: false });
  });
  await page.waitForTimeout(150);
  await shot2('field-downed', { x: center.cx - 210, y: center.cy + 150 - 60, width: 160, height: 105 });
}

// 초상: HUD 카드
await shot2('hud-portraits', { x: 0, y: 0, width: 1280, height: 120 });

// ---------- 프레임 비용: 적 350 + 분대 6명 ----------
await page.evaluate(() => {
  const sl = window.__sl;
  sl.app.startRun(3);
  const st = sl.app.state;
  const base = st.squad[0];
  st.squad = Array.from({ length: 6 }, (_, i) => {
    const s = structuredClone(st.squad[i % st.squad.length] ?? base);
    s.index = i;
    s.id = `perf-${i}`;
    s.classId = ['infantry', 'assault', 'heavy', 'rocketeer', 'support', 'engineer'][i];
    return s;
  });
  sl.stressFixture(350, false);
});
await page.waitForTimeout(800);
await page.keyboard.down('KeyD');
await page.evaluate(() => window.__sl.startMetrics());
await page.waitForTimeout(3000);
await page.keyboard.up('KeyD');
await page.waitForTimeout(2000);
const perf = await page.evaluate(() => window.__sl.stopMetrics());
console.log('성능(적 350 + 분대 6)', JSON.stringify(perf));
// 시간 기준은 실행기 속도에 흔들려 성능 측정(perf.yml, --perf)에서만 판정한다. 값은 늘 남긴다
const perfText = `render p95 ${perf.render.p95}ms, frame p95 ${perf.frame.p95}ms`;
if (process.env.SL_PERF === '1') check('적 350 + 분대 6: 렌더 p95 < 8ms', perf.render.p95 < 8, perfText);
else console.log(`측정  적 350 + 분대 6  — ${perfText}`);
if (shotDir) await shot2('perf-350', { x: center.cx - 260, y: center.cy - 160, width: 520, height: 320 });

check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\n모든 항목 통과' : `\n실패 ${failed}개`);
process.exit(failed === 0 ? 0 : 1);
