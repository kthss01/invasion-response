// 기지 단면도(건설) 화면 E2E: 실제 건설 규칙 + 목업 자원으로 화면을 띄워
// 칸 선택(캔버스 클릭)·굴착·건설 메뉴·부족 사유·미리보기·철거·취소·시간 진행·키보드·좁은 화면을 확인한다.
// 사용법: node scripts/e2e-basebuild.mjs <E2E 빌드 URL> [스크린샷 폴더]
//   예: npm run build:e2e && node scripts/serve.mjs dist-e2e 4174 & node scripts/e2e-basebuild.mjs http://localhost:4174/invasion-response/ docs/worklogs/img/2026-12-19-base-build
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/invasion-response/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/basebuild-${n}.png` });
const h = (fn, arg) => page.evaluate(fn, arg);

// 칸 좌표 (CSS 픽셀 726 × 438 캔버스 기준. 결정 57에서 그림 픽셀은 2로 줄였지만 칸 좌표는 그대로다)
const U = 3;
const LEFT = 14;
const CELL_W = 30;
const CELL_H = 22;
const GAP = 2;
const GRID_TOP = 44;
const CANVAS_W = (LEFT + 7 * CELL_W + 6 * GAP + 6) * U;

/** 캔버스의 (floor, col) 칸 가운데를 누른다 */
async function clickCell(floor, col) {
  const box = await page.locator('.bb-canvas').boundingBox();
  const k = box.width / CANVAS_W;
  const x = (LEFT + col * (CELL_W + GAP) + CELL_W / 2) * U * k;
  const y = (GRID_TOP + (floor - 1) * (CELL_H + GAP) + CELL_H / 2) * U * k;
  await page.mouse.click(box.x + x, box.y + y);
  await page.waitForTimeout(60);
}
const panelHead = () => page.locator('.bb-panel-head .term-label').textContent();
const funds = () => h(() => window.__slBaseBuild.vm.ctx.funds);

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await h(() => window.__sl.baseBuildMock());
await page.waitForSelector('.basebuild-screen:not(.hidden)');
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);

// ---------- 첫 화면 ----------
const first = await h(() => {
  const c = document.querySelector('.bb-canvas');
  const g = c.getContext('2d');
  const px = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data).join(',');
  return {
    w: c.width,
    h: c.height,
    stats: [...document.querySelectorAll('.bb-stat .term-label')].map((n) => n.textContent),
    power: document.querySelector('.bb-power')?.dataset.power,
    queue: document.querySelectorAll('.bb-queue-item').length,
    jobs: window.__slBaseBuild.vm.layout.jobs.length,
    // 하늘·흙이 서로 다른 색 (그림이 실제로 그려졌는가)
    sky: px(10, 10),
    soil: px(10, c.height - 4),
  };
});
check('단면도 캔버스 표시', first.w >= 726 && first.h >= 438 && first.sky !== first.soil, JSON.stringify(first));
check('상단 요약 (자금·인력·위성·연구·환급·유지비)', ['자금', '과학자', '기술자', '위성', '연구 속도', '제작 환급', '유지비/월'].every((s) => first.stats.includes(s)), first.stats.join(','));
const power = await h(() => {
  const l = window.__slBaseBuild.vm.layout;
  return { attr: document.querySelector('.bb-power').dataset.power, jobs: l.jobs.length };
});
check('전력 막대 (사용 / 공급)', /^\d+\/\d+$/.test(power.attr), power.attr);
check('작업 대기열이 규칙 상태와 같다', first.queue === first.jobs && first.jobs >= 3, `${first.queue} / ${first.jobs}`);
const f0 = await h(() => window.__slBaseBuild.screen.frames);
// 바쁜 컴퓨터에서는 0.3초에 네 장을 못 그린다. 멈춰 있으면 5초 뒤 아래 검사가 실패로 잡는다
await page.waitForFunction((n) => window.__slBaseBuild.screen.frames > n, f0 + 3, { timeout: 5000 }).catch(() => {});
check('단면도 애니메이션 (프레임 진행)', (await h(() => window.__slBaseBuild.screen.frames)) > f0 + 3);
await shot('1-overview');

// ---------- 굴착 ----------
await clickCell(3, 6);
check('캔버스 클릭 → 칸 선택 (B3 7열)', (await panelHead()).includes('B3 · 7열'));
const digBtn = page.locator('.bb-dig');
const shortText = await page.locator('.bb-short').allTextContents();
check('이어지지 않은 칸: 굴착 불가 사유', (await digBtn.isDisabled()) && shortText.join().includes('가로로 이어져야'), shortText.join());
await clickCell(4, 3);
const deep = await page.locator('.bb-short').allTextContents();
check('아래층: 위층 승강 통로 사유', deep.join().includes('승강 통로를 먼저'), deep.join());
await shot('2-blocked');
await clickCell(3, 5);
check('굴착 버튼 활성 (굴착 대기 칸과 이어짐)', await digBtn.isEnabled());
let before = await funds();
await digBtn.click();
await page.waitForTimeout(60);
check('굴착 주문 → 자금 −40 (3층)', (await funds()) === before - 40, `${before} → ${await funds()}`);
check('굴착 주문 → 칸 작업 표시', (await page.locator('.bb-job-now').count()) === 1);

// ---------- 시간 진행 → 굴착 완료 ----------
const evBefore = await h(() => window.__slBaseBuild.events.length);
await page.locator('.bb-advance button', { hasText: '+5일' }).click();
await page.waitForTimeout(60);
const ev = await h(() => window.__slBaseBuild.events.map((e) => e.kind));
check('+5일 → 굴착 완료 사건', ev.length > evBefore && ev.includes('excavated'), ev.join(','));

// ---------- 건설 메뉴 ----------
await clickCell(1, 6);
const menu = await h(() => [...document.querySelectorAll('.bb-build')].map((n) => ({ id: n.dataset.facility, blocked: n.classList.contains('blocked'), why: n.querySelector('.bb-short')?.textContent ?? '' })));
const lab = menu.find((m) => m.id === 'lab');
check('건설 메뉴 표시 (빈 칸)', menu.length >= 8, menu.map((m) => m.id).join(','));
check('연구동 3번째: 과학자 부족 사유', lab?.blocked && lab.why.includes('과학자 15명'), JSON.stringify(lab));
const thermal = menu.find((m) => m.id === 'power-thermal');
check('지열 발전실: 지열 칸 아님 사유', thermal?.blocked && thermal.why.includes('지열'), JSON.stringify(thermal));
const sig = menu.find((m) => m.id === 'signal-decoder');
check('통신 해독실: 연구 해금 사유', sig?.blocked && sig.why.includes('연구'), JSON.stringify(sig));
check('승강 통로는 일반 칸 메뉴에 없다', !menu.some((m) => m.id === 'lift'));
await page.locator('.bb-build[data-facility="foundry"]').hover();
await page.waitForTimeout(80);
check('마우스 올림 → 칸 미리보기', (await h(() => window.__slBaseBuild.screen.uiState.preview)) === 'foundry');
await shot('3-build-menu');
before = await funds();
await page.locator('.bb-build[data-facility="foundry"] .bb-build-btn').click();
await page.waitForTimeout(60);
check('개량 공방 건설 → 자금 −150', (await funds()) === before - 150, `${before} → ${await funds()}`);
await page.locator('.bb-cancel').click();
await page.waitForTimeout(60);
check('건설 취소 → 전액 환불', (await funds()) === before);

// ---------- 철거 ----------
await clickCell(1, 3);
check('승강 통로: 철거 불가', await page.locator('.bb-dismantle').isDisabled());
await clickCell(1, 4);
check('완공 시설 패널 (연구동, 인접 표시)', (await page.locator('.bb-panel h3').first().textContent()) === '연구동' && (await page.locator('.bb-note').allTextContents()).join().includes('맞닿은'));
await page.locator('.bb-dismantle').click();
await page.locator('.bb-dismantle-yes').click();
await page.waitForTimeout(60);
check('철거 확인 → 빈 칸', (await h(() => window.__slBaseBuild.vm.layout.cells[4].facility)) === undefined && (await page.locator('.bb-build').count()) > 0);

// ---------- 인접 연결 (공작동 두 개) ----------
await clickCell(3, 4);
await page.locator('.bb-build[data-facility="workshop"] .bb-build-btn').click();
await page.waitForTimeout(60);
await page.locator('.bb-advance button', { hasText: '+5일' }).click();
await page.locator('.bb-advance button', { hasText: '+5일' }).click();
await page.waitForTimeout(80);
const ws = await h(() => window.__slBaseBuild.events.filter((e) => e.kind === 'built').map((e) => e.facility));
check('공작동 완공 (인접 쌍)', ws.includes('workshop'), ws.join(','));
const fxKinds = await h(() => window.__slBaseBuild.screen.fxKinds);
check('완공 순간 연출', fxKinds.some((k) => k === 'built@3-4'), fxKinds.join(' '));
const refund = await page.locator('.bb-stat', { hasText: '제작 환급' }).locator('b').textContent();
check('제작 환급 7% 표시', refund === '7%', refund);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await shot('4-adjacency');

// ---------- 키보드 ----------
await page.keyboard.press('ArrowDown');
check('방향키 → 칸 선택', (await h(() => window.__slBaseBuild.screen.uiState.selected)) !== null);
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await page.waitForTimeout(60);
check('Esc 두 번 → 선택 해제 후 닫기', (await h(() => window.__slBaseBuild.closes)) === 1 && (await page.locator('.basebuild-screen.hidden').count()) === 1);

// ---------- 좁은 화면 ----------
await page.setViewportSize({ width: 820, height: 900 });
await h(() => window.__slBaseBuild.screen.show(window.__slBaseBuild.vm));
await page.waitForTimeout(150);
const narrow = await page.locator('.bb-canvas').boundingBox();
check('좁은 화면: 단면도가 화면 폭 안', narrow.width <= 820 && narrow.width > 600, JSON.stringify(narrow));
await shot('5-narrow');

// ---------- 지휘실 격자 위젯 ----------
await page.setViewportSize({ width: 1280, height: 800 });
await h(() => {
  window.__slBaseBuild.screen.hide();
  window.__slBaseBuild.mountHubGrid();
});
// 바쁜 컴퓨터에서는 0.3초에 네 장을 못 그린다. 멈춰 있으면 5초 뒤 아래 검사가 실패로 잡는다
await page.waitForFunction(() => Number(document.querySelector('#bb-hubgrid-preview .bb-hubgrid')?.dataset.frames) > 3, null, { timeout: 5000 }).catch(() => {});
const hub = await h(() => {
  const root = document.querySelector('#bb-hubgrid-preview .bb-hubgrid');
  const c = root.querySelector('canvas');
  const px = Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data);
  return {
    cells: root.querySelectorAll('[data-cell]').length,
    shaft: root.querySelectorAll('.bb-hubcell.shaft').length,
    steam: root.querySelectorAll('.bb-hubcell.steam').length,
    frames: Number(root.dataset.frames),
    painted: px[3] > 0,
    title: root.querySelector('[data-cell="1-4"]').title,
  };
});
check('지휘실 격자 위젯: 칸 28(통로 4, 지열 ≥2), 그림, 애니메이션', hub.cells === 28 && hub.shaft === 4 && hub.steam >= 2 && hub.painted && hub.frames > 3, JSON.stringify(hub));
await page.locator('#bb-hubgrid-preview [data-cell="2-4"]').click();
check('지휘실 격자 위젯: 칸 클릭 → 콜백', (await h(() => window.__slBaseBuild.hubClicks)).join() === '2-4');
await shot('6-hubgrid');
await h(() => window.__slBaseBuild.mountHubGrid());
await page.waitForTimeout(100);
check('지휘실 격자 위젯: 다시 그리면 하나만 남는다', (await page.locator('.bb-hubgrid').count()) === 1);

// 지상 줄 (surface): 위장 시설·고정 방 5개 + 방 버튼·글자
await h(() =>
  window.__slBaseBuild.mountHubGrid({
    surface: true,
    rooms: [
      { id: 'command', title: '작전실 · 지구 상황판', lines: ['작전 3건 대기'] },
      { id: 'hangar', title: '격납고', lines: ['수송기 대기'] },
    ],
  }),
);
await page.waitForTimeout(150);
const surf = await h(() => {
  const root = document.querySelector('#bb-hubgrid-preview .bb-hubgrid');
  const c = root.querySelector('canvas');
  const rooms = [...root.querySelectorAll('[data-room]')].map((b) => b.dataset.room);
  const cmd = root.querySelector('[data-room="command"]').getBoundingClientRect();
  const cell = root.querySelector('[data-cell="1-0"]').getBoundingClientRect();
  return {
    rooms,
    ratio: +(c.width / c.height).toFixed(3),
    text: root.querySelector('[data-room="command"] .bb-hubroom-text')?.textContent,
    roomAboveCell: cmd.bottom <= cell.top + 1,
    frames: Number(root.dataset.frames),
  };
});
check(
  '지휘실 격자 위젯 surface: 지상 방 5개·글자·칸보다 위',
  surf.rooms.join() === 'command,hangar,barracks,lab,engineering' && surf.ratio === +(726 / 404).toFixed(3) && surf.text === '작전실 · 지구 상황판작전 3건 대기' && surf.roomAboveCell,
  JSON.stringify(surf),
);
await page.locator('#bb-hubgrid-preview [data-room="hangar"]').click();
await page.locator('#bb-hubgrid-preview [data-cell="1-4"]').click();
check('지휘실 격자 위젯 surface: 방·칸 클릭 → 콜백', (await h(() => window.__slBaseBuild.roomClicks)).join() === 'hangar' && (await h(() => window.__slBaseBuild.hubClicks)).at(-1) === '1-4');
await shot('6b-hubgrid-surface');

// ---------- 전시 배치 (14종 시설 그림) ----------
await h(() => {
  document.getElementById('bb-hubgrid-preview')?.remove();
  window.__slBaseBuild.screen.show(window.__slBaseBuild.vm);
  window.__slBaseBuild.showcase();
});
const sf0 = await h(() => window.__slBaseBuild.screen.frames);
await page.waitForTimeout(400);
const showcase = await h(() => ({
  frames: window.__slBaseBuild.screen.frames,
  built: window.__slBaseBuild.vm.layout.cells.filter((c) => c.facility).length,
  fx: window.__slBaseBuild.screen.fxKinds.filter((k) => k.startsWith('built')).length,
}));
check('전시 배치: 시설 그림·완공 연출이 오류 없이 돈다', showcase.frames > sf0 && showcase.built >= 18 && showcase.fx > 0, JSON.stringify(showcase));
await shot('7-showcase');

// ---------- 기지 방어전 시설 손상·수리 그림 [잠정] ----------
const dmg = await h(() => {
  const bb = window.__slBaseBuild;
  const kinds = () => bb.screen.fxKinds.filter((k) => /damaged|repair/.test(k));
  const damagedCells = bb.vm.layout.cells.filter((c) => c.damaged).length;
  bb.setDamaged(1, 4, false);
  const a = kinds();
  bb.setDamaged(1, 4, true);
  const b = kinds();
  bb.setDamaged(1, 4, true, 4);
  const c = kinds();
  return { damagedCells, a, b, c, frames: bb.screen.frames };
});
await page.waitForTimeout(400);
const dmgFrames = await h(() => window.__slBaseBuild.screen.frames);
check(
  '손상·수리 시작·수리 완료 연출',
  dmg.damagedCells >= 2 && dmg.a.includes('repaired@1-4') && dmg.b.includes('damaged@1-4') && dmg.c.includes('repairStart@1-4') && dmgFrames > dmg.frames,
  JSON.stringify(dmg),
);
await shot('8-damaged');

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
