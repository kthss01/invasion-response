// 대원 초상화·필드 스프라이트 E2E: 절차 생성 초상(대원마다 다른 얼굴, 병과 장비, 계급장, 상태), 기지 화면 연결,
// 필드 병과 실루엣·총 계열 무기, 의무병 야전 지휘 오라(분대 설계 12.10, 시뮬레이션 판정) 표시를 확인하고 스크린샷을 남긴다.
// E2E 전용 빌드(vite build --mode e2e)의 검증 훅(window.__sl, window.__slSquadBar, window.__slBase)을 쓴다.
// 사용법: node scripts/e2e-portraits.mjs <URL> [스크린샷 폴더]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/survivors-lab/';
const shotDir = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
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

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());

// ---------- 작전: 병과 5종 + 다른 얼굴 ----------
await page.evaluate(() => {
  const sl = window.__sl;
  sl.app.startRun(11);
  const st = sl.app.state;
  const base = st.squad[0];
  const specs = [
    { name: '윤하린', classId: 'support', rank: 2, gun: 'assaultRifle', fireMode: 'burst', dx: 0, dy: 0 },
    { name: '한서윤', classId: 'heavy', rank: 5, gun: 'hmg', fireMode: 'sustained', dx: -70, dy: -20 },
    { name: '박도현', classId: 'assault', rank: 3, gun: 'pumpShotgun', fireMode: 'buckshot', dx: 70, dy: -20 },
    { name: '이지안', classId: 'sniper', rank: 6, gun: 'sniperRifle', fireMode: 'aimed', dx: -40, dy: 60 },
    { name: '정우진', classId: 'rookie', rank: 0, gun: 'assaultRifle', fireMode: 'burst', dx: 40, dy: 60 },
    { name: '강민서', classId: 'assault', rank: 1, gun: 'autoShotgun', fireMode: 'auto', dx: 330, dy: 0 },
  ];
  st.squad = specs.map((sp, i) => {
    const s = structuredClone(base);
    Object.assign(s, { name: sp.name, classId: sp.classId, rank: sp.rank, gun: sp.gun, fireMode: sp.fireMode }, { index: i, id: `por-${i}`, tier: i === 1 ? 'laser' : i === 3 ? 'pulse' : 'conventional' });
    s.x = st.player.x + sp.dx;
    s.y = st.player.y + 150 + sp.dy; // 수송 차량 아래쪽 빈 곳
    s.abilities = sp.classId === 'support' ? ['support_field_command'] : []; // 의무병 야전 지휘 (12.10)
    s.faceX = 0;
    s.faceY = 1;
    s.hp = s.maxHp = 100;
    return s;
  });
  st.commandLeader = 3;
  for (const e of st.enemies) e.alive = false;
  st.enemies.length = 0;
  for (const seg of (st.balance = structuredClone(st.balance)).spawn.schedule) seg.rate = 0;
  sl.tank();
  sl.app.pause();
  window.__slSquadBar.update(st);
});
await page.waitForTimeout(250);

const cards = page.locator('.squad-bar .sb-card');
check('HUD 카드 6장', (await cards.count()) === 6);
const hud = await page.evaluate(() =>
  [...document.querySelectorAll('.squad-bar .sb-card')].map((c) => {
    const cv = c.querySelector('.sb-por canvas');
    return { key: cv?.dataset.portrait ?? '', data: cv ? cv.toDataURL() : '', buffed: c.classList.contains('buffed') };
  }),
);
check('초상 6장 모두 다른 그림 (대원마다 얼굴·장비)', new Set(hud.map((h) => h.data)).size === 6);
check('초상 키에 대원 id (얼굴 시드)', hud.every((h, i) => h.key.startsWith(`por-${i}|`)), hud.map((h) => h.key).join(' / '));
check('같은 병과(돌격 2명)도 얼굴이 다르다', hud[2].data !== hud[5].data);
check(
  '의무병 강화 오라: 반경 200 안 5명 강화, 330 떨어진 대원은 아님',
  hud.slice(0, 5).every((h) => h.buffed) && !hud[5].buffed,
  hud.map((h) => h.buffed).join(','),
);
await shot('hud-portraits', { x: 0, y: 0, width: 1280, height: 120 });

// 강화 3종 (12.10): 전투 자극제(의무병 능력 지속 중) + 사기 진작(squadFx.moraleLeft) → 배지 3개·발밑 표시
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.squad[0].abilityStates = [{ id: 'support_combat_stim', cooldownLeft: 8, cooldownMax: 10, activeLeft: 3 }];
  st.squadFx.moraleLeft = 4;
  window.__slSquadBar.update(st);
});
const badges = await page.evaluate(() => [...document.querySelectorAll('.squad-bar .sb-card')].map((c) => [...c.querySelectorAll('.sb-buff')].map((b) => b.className.replace('sb-buff b-', '')).join('+')));
check('강화 배지: 반경 안 = 지휘+자극제+사기, 먼 대원 = 사기만', badges.slice(0, 5).every((b) => b === 'command+stim+morale') && badges[5] === 'morale', badges.join(' / '));
await page.waitForTimeout(150);
await shot('hud-buffs', { x: 0, y: 0, width: 1280, height: 120 });
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.squad[0].abilityStates = [];
  st.squadFx.moraleLeft = 0;
  window.__slSquadBar.update(st);
});

// 필드: 병과 실루엣·무기·오라 고리
const fieldClip = async (n, w = 520, h = 300) => {
  const c = await page.evaluate(() => {
    const cv = document.querySelector('canvas').getBoundingClientRect();
    return { cx: cv.left + cv.width / 2, cy: cv.top + cv.height / 2 };
  });
  await shot(n, { x: c.cx - w / 2, y: c.cy + 150 - h / 2 + 15, width: w, height: h });
};
// 일시정지 창은 스크린샷에서만 가린다 (그리기는 일시정지 중에도 계속된다)
await page.evaluate(() => {
  const scr = document.querySelector('.pause-title-note')?.parentElement?.parentElement;
  if (scr) scr.style.visibility = 'hidden';
});
await page.waitForTimeout(100);
check('병과별 대원 시트 준비', (await page.evaluate(() => window.__sl.sprites())).soldierSheets === true);
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.squad[0].abilityStates = [{ id: 'support_combat_stim', cooldownLeft: 8, cooldownMax: 10, activeLeft: 3 }];
  st.squadFx.moraleLeft = 4;
});
await page.waitForTimeout(100);
await fieldClip('field-aura', 760, 460);
await fieldClip('field-classes', 300, 170);
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.squad[0].abilityStates = [];
  st.squadFx.moraleLeft = 0;
});

// 체력 상태 → 초상 (반창고·피 흘림·쓰러짐)
const keyOf = (i) => page.evaluate((k) => document.querySelectorAll('.squad-bar .sb-card .sb-por canvas')[k].dataset.portrait, i);
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.squad[1].maxHp = st.squad[2].maxHp = 100; // tank() 가 키운 최대 체력을 되돌린다
  st.squad[1].hp = 40;
  st.squad[2].hp = 20;
  window.__slSquadBar.update(st);
});
const hurt = await keyOf(1);
const crit = await keyOf(2);
check('체력 40% → 초상 반창고(hurt)', hurt.includes('|hurt|'), hurt);
check('체력 20% → 초상 피 흘림(critical)', crit.includes('|critical|'), crit);
await page.evaluate(() => {
  const st = window.__sl.app.state;
  st.squad[0].state = 'downed';
  st.squad[0].bleed = 8;
  window.__slSquadBar.update(st);
});
const down = await keyOf(0);
const buffAfter = await page.evaluate(() => [...document.querySelectorAll('.squad-bar .sb-card')].map((c) => c.classList.contains('buffed')));
check('쓰러진 의무병 → 초상 눈 감음(down), 오라 꺼짐', down.includes('|down|') && buffAfter.every((b) => !b), `${down} / ${buffAfter.join(',')}`);
await shot('hud-conditions', { x: 0, y: 0, width: 1280, height: 120 });

// ---------- 기지 화면 ----------
await page.evaluate(() => window.__sl.baseMock());
await page.waitForTimeout(300);
const tab = (n) => page.locator('.nav-item', { hasText: n }).first().click();
await tab('병영');
await page.waitForTimeout(200);
const detailKey = () => page.evaluate(() => document.querySelector('.soldier-detail .portrait')?.dataset.portrait ?? '');
const k1 = await detailKey();
check('병영 상세 초상: 대원 id·계급', /^s\d+\|/.test(k1), k1);
await shot('base-barracks');
await page.locator('.roster-row, [data-soldier]', { hasText: '배준호' }).first().click();
await page.waitForTimeout(150);
const kw = await detailKey();
check('부상 회복 중 대원 → 초상 머리 붕대(wounded)', kw.includes('|wounded|'), kw);
await tab('출격 준비');
await page.waitForTimeout(200);
const launch = await page.evaluate(() => [...document.querySelectorAll('.slot-head .portrait')].map((c) => ({ key: c.dataset.portrait, data: c.toDataURL() })));
check('출격 준비 초상: 슬롯마다 다른 얼굴', launch.length >= 4 && new Set(launch.map((l) => l.data)).size === launch.length, `${launch.length}장`);
await shot('base-launch');
await page.evaluate(() => window.__slBase.debrief());
await page.waitForTimeout(300);
const deb = await page.evaluate(() => [...document.querySelectorAll('.debrief-row .portrait')].map((c) => c.dataset.portrait));
check('결과 화면 초상: 대원 id 별', deb.length > 0 && deb.every((k) => /^s\d+\|/.test(k)), deb.join(' / '));
check('결과 화면: 전사자는 잿빛(dead)', deb.some((k) => k.includes('|dead|')) || !(await page.locator('.debrief-row.kia').count()), deb.join(' / '));
await shot('base-debrief');

check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed === 0 ? '\n모든 항목 통과' : `\n실패 ${failed}개`);
process.exit(failed === 0 ? 0 : 1);
