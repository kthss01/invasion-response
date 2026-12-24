// 미니맵·목표 방향 안내 E2E (결정 66): 회수 작전의 잔해가 미니맵과 화살표에 나오는가, HUD 에 가리지 않는가,
// 임무마다 갈 곳이 맞는가, V 키, 해상도별 겹침, 야간. E2E 전용 빌드의 검증 훅(window.__sl)을 쓴다.
// 사용법: node scripts/e2e-minimap.mjs <URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const st = (fn, arg) => page.evaluate(fn, arg);
/**
 * 미니맵(초당 10번)과 HUD 자리 재기(초당 4번)가 한 번씩 돌 때까지.
 * 0.5초를 기다린 뒤, 화면 시계(app.clock, 프레임마다 최대 0.1초)도 0.5초 흐를 때까지 더 기다린다.
 * 컴퓨터가 바쁘면 첫 프레임만 1초쯤 걸려서, 시간만 재면 아직 한 번도 그리지 않은 미니맵을 읽는다
 */
const settle = async () => {
  const from = await st(() => window.__sl.app.clock);
  await page.waitForTimeout(500);
  await page.waitForFunction((c) => window.__sl.app.clock >= c + 0.5, from, { timeout: 15000 });
};

/** 적이 나오지 않는 작전을 시작한다. size = 분대 인원 */
const start = (kind, size = 4, story) =>
  st(
    ([kind, size, story]) => {
      const sl = window.__sl;
      sl.app.startRun(42);
      const base = sl.app.state.launch.squad;
      const squad = Array.from({ length: size }, (_, i) => ({ ...structuredClone(base[i % base.length]), id: `m${i}` }));
      const mission = { id: 'map', kind, title: '', region: '', difficulty: 1, story: !!story, chapterId: story, rewards: {}, threatOnIgnore: 0, seed: 42 };
      sl.app.startCampaignRun({ mission, squad, threat: 0 }, 42);
      for (const seg of sl.app.state.balance.spawn.schedule) seg.rate = 0;
      sl.tank(400);
      sl.fastForward(5); // 시작 수송기가 떠난 뒤
    },
    [kind, size, story],
  );
const info = () =>
  st(() => {
    const s = window.__sl.app.state;
    const o = s.objective;
    const left = o.kind === 'recover' ? o.debris.filter((d) => !d.collected).map((d) => ({ x: d.x, y: d.y })) : [];
    return { ...window.__sl.guideInfo(), left, px: s.player.x, py: s.player.y };
  });
const main = (i) => i.arrows.find((a) => a.size === 'main');
/** 화살표 중심이 HUD 조각 뒤에 있는가 */
const covered = (a) =>
  st(([x, y]) => [...document.querySelectorAll('.sb-card,.bars,.timer,.side,.op-objective,.op-radio,.tac-bar,.minimap,.pause-hint')].filter((n) => {
    const r = n.getBoundingClientRect();
    return r.width > 0 && x > r.left - 12 && x < r.right + 12 && y > r.top - 12 && y < r.bottom + 12;
  }).map((n) => n.className), [a.x, a.y]);

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => {
  localStorage.removeItem('sl-minimap');
  return window.__sl.imagesSettled();
});

// ---------- 회수 작전: 잔해가 미니맵과 화살표에 나온다 ----------
await start('recover');
await settle();
let i = await info();
const onMap = i.minimap.markers.filter((m) => m.kind === 'debris');
check('미니맵에 남은 잔해가 모두 나온다', i.left.length === 5 && i.left.every((d) => onMap.some((m) => m.x === d.x && m.y === d.y)), `${onMap.length}개`);
const nearest = i.left.slice().sort((a, b) => Math.hypot(a.x - i.px, a.y - i.py) - Math.hypot(b.x - i.px, b.y - i.py))[0];
let arrow = main(i);
const want = Math.atan2(nearest.y - i.py, nearest.x - i.px);
check('큰 화살표가 가장 가까운 잔해를 가리킨다', arrow?.kind === 'debris' && Math.cos(arrow.angle - want) > 0.999, JSON.stringify(arrow));
check('화살표가 HUD 에 가리지 않는다', arrow && (await covered(arrow)).length === 0, arrow && (await covered(arrow)).join(','));
const inked = await st(() => {
  const c = document.querySelector('.minimap canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let k = 0; k < d.length; k += 4) if (d[k] > 230 && d[k + 1] > 180 && d[k + 2] < 130) n++; // 잔해의 노랑
  return n;
});
check('미니맵 캔버스에 잔해 색이 실제로 그려졌다', inked > 40, `${inked}px`);
if (shotDir) await page.screenshot({ path: `${shotDir}/minimap-recover.png` });

// 잔해가 화면 안이지만 분대 카드 뒤에 있을 때
await st(() => {
  const d = window.__sl.app.state.objective.debris[0];
  window.__sl.moveSquad(d.x, d.y + 310);
});
await settle();
arrow = main(await info());
check('HUD 뒤에 숨은 잔해도 화살표가 가리킨다', arrow?.kind === 'debris' && arrow.distance < 330 && (await covered(arrow)).length === 0, JSON.stringify(arrow));
// 빈 곳에 보이면 화살표가 필요 없다
await st(() => {
  const d = window.__sl.app.state.objective.debris[0];
  window.__sl.moveSquad(d.x - 220, d.y);
});
await settle();
check('잔해가 눈에 보이면 큰 화살표는 사라진다', !main(await info()));

// 하나 줍기 → 전부 줍기
await st(() => {
  const sl = window.__sl;
  const d = sl.app.state.objective.debris[0];
  sl.moveSquad(d.x, d.y);
  sl.fastForward(0.1);
});
await settle();
i = await info();
check('주운 잔해는 미니맵에서 빠진다', i.minimap.markers.filter((m) => m.kind === 'debris').length === 4);
await st(() => {
  const sl = window.__sl;
  for (const d of sl.app.state.objective.debris) {
    sl.moveSquad(d.x, d.y);
    sl.fastForward(0.05);
  }
  const ex = sl.app.state.objective.extraction;
  sl.moveSquad(ex.x + 1500, ex.y);
});
await settle();
arrow = main(await info());
check('다 모으면 후송 지점을 가리킨다', arrow?.kind === 'evac' && Math.cos(arrow.angle - Math.PI) > 0.99, JSON.stringify(arrow));

// ---------- 임무마다 갈 곳 ----------
for (const [kind, expected] of [['rescue', 'civilian'], ['destroy', 'structure'], ['defuse', 'node'], ['escort', 'vehicle']]) {
  await start(kind);
  if (kind === 'escort') await st(() => window.__sl.moveSquad(1500, 1500));
  await settle();
  i = await info();
  arrow = main(i);
  check(`${kind}: 큰 화살표 = ${expected}, 미니맵에도 있다`, arrow?.kind === expected && i.minimap.markers.some((m) => m.kind === expected) && (await covered(arrow)).length === 0, JSON.stringify(arrow));
}

// ---------- 야간: 화면 안이지만 어둠 속인 시민 ----------
await start('rescue', 4, 'ch4-night-of-fear');
await st(() => {
  const c = window.__sl.app.state.objective.civilians[0];
  window.__sl.moveSquad(c.x - 430, c.y);
});
await settle();
arrow = main(await info());
check('야간: 어둠 속 시민도 화살표가 가리킨다', arrow?.kind === 'civilian' && arrow.distance < 440, JSON.stringify(arrow));

// ---------- V 키: 작게 → 크게 → 숨김 → 작게 ----------
const modes = [];
for (let k = 0; k < 3; k++) {
  await page.keyboard.press('KeyV');
  modes.push(await st(() => [window.__sl.app.minimap.mode, document.querySelector('.minimap canvas').getClientRects().length > 0, localStorage.getItem('sl-minimap')]));
}
check('V: 크게 → 숨김 → 작게, 고른 크기를 기억한다', JSON.stringify(modes) === '[["large",true,"large"],["hidden",false,"hidden"],["small",true,"small"]]', JSON.stringify(modes));

// ---------- 해상도별 겹침 (6인 분대, 작은 지도와 큰 지도) ----------
await start('recover', 6);
for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]]) {
  await page.setViewportSize({ width: w, height: h });
  for (const mode of ['small', 'large']) {
    await st((m) => window.__sl.app.minimap.setMode(m), mode);
    await settle();
    const r = await st(() => {
      const box = (n) => n.getBoundingClientRect();
      const m = box(document.querySelector('.minimap'));
      const hit = [];
      for (const n of document.querySelectorAll('.sb-card,.bars,.timer,.side,.op-objective,.op-radio,.tac-bar,.tac-chatter,.boss-bar,.pause-hint,.audio-toggle')) {
        const b = box(n);
        if (b.width > 0 && b.height > 0 && b.left < m.right && b.right > m.left && b.top < m.bottom && b.bottom > m.top) hit.push(n.className);
      }
      return { hit, inside: m.left >= 0 && m.top >= 0 && m.right <= innerWidth && m.bottom <= innerHeight, size: [Math.round(m.width), Math.round(m.height)], bottom: Math.round(m.bottom) };
    });
    check(`${w}×${h} ${mode === 'small' ? '작은' : '큰'} 지도: 화면 안, HUD 와 겹치지 않음`, r.inside && r.hit.length === 0 && r.bottom < h - 100, JSON.stringify(r));
    if (shotDir) await page.screenshot({ path: `${shotDir}/minimap-${mode}-${w}.png` });
  }
}
await st(() => window.__sl.app.minimap.setMode('small'));

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
// 부하가 크면 브라우저를 닫는 데 오래 걸려 5초만 기다린다 (남은 것은 playwright 가 프로세스 종료 때 끈다)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
console.log(failed === 0 ? '\n모두 통과' : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
