// E2E 전용 빌드(vite build --mode e2e)에서 전체 흐름을 검증한다.
// 시작 → 레벨업 선택 → 일시정지 → 보스 등장 → 승리 → 재도전 → 패배 → 타이틀
// 6분을 실시간으로 기다리지 않도록 검증 훅으로 시뮬레이션을 앞당긴다.
// 사용법: node scripts/e2e.mjs <URL> [스크린샷 폴더]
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/e2e-${n}.png` });
const snap = () => page.evaluate(() => window.__sl.snapshot());
const visible = (name) => page.getByRole('heading', { name }).isVisible();
// ms 사이에 눈에 띄게 바뀐 게임 캔버스 픽셀 수 (검증 전용 readback. 게임 루프는 readback 하지 않는다).
// 같은 그림을 다시 그려도 그래픽 장치의 반올림으로 몇십 픽셀이 1~3씩 흔들린다(24번 가운데 4번). 해시로 견주면 그때마다 실패하므로 세 색의 차이 합이 24를 넘는 픽셀만 센다
const movedPixels = (ms) =>
  page.evaluate(async (wait) => {
    const c = document.getElementById('game');
    const read = () => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const a = read();
    await new Promise((r) => setTimeout(r, wait));
    const b = read();
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
    return n;
  }, ms);
// 분대 표시 확인 (일시정지 상태에서 부른다): 같은 화면을 분대를 뺀 채 다시 그려, 대원마다 몸통 자리의 픽셀이 바뀐 비율(%)을 잰다.
// 일시정지 중에는 나머지 그림이 멈춰 있어(바로 앞 검사가 확인) 차이는 모두 분대가 그린 것이다.
// 예전에는 신병 전투복 색 픽셀 수를 셌는데, 자세·장비·총구 연출에 따라 142~294로 흔들려 기준을 정할 수 없었다.
const squadCoverage = async () => {
  await page.evaluate(() => {
    // 대원을 덮어 그리는 것만 치운다: 가까운 적·보스, 장전 말풍선("재장전, 엄호 바람!"), 전투 이펙트.
    // 말풍선이 대원 한두 명을 통째로 가리는 것이 예전 측정값이 흔들린 원인이었다
    const s = window.__sl.app.state;
    for (const e of s.enemies) if (e.kind !== 'boss' && Math.hypot(e.x - s.player.x, e.y - s.player.y) < 120) e.alive = false;
    if (s.boss && s.boss.alive && Math.hypot(s.boss.x - s.player.x, s.boss.y - s.player.y) < 160) s.boss.x = s.player.x + 400;
    window.__sl.app.tactical.shouts.reset(s.seed);
    window.__slFx.reset(); // 피해 숫자·총구 불꽃·연기
    // 일시정지 순간에 남은 피격 화면 번쩍임·흔들림과 대원 피격 번쩍임도 끈다 (색과 위치를 바꾼다)
    window.__sl.app.renderer.hurtFlash = 0;
    window.__sl.app.renderer.shake = 0;
    for (const m of s.squad) m.invuln = 0;
  });
  return page.evaluate(async () => {
    const { app } = window.__sl;
    const s = app.state;
    const c = document.getElementById('game');
    const nextFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const grab = async () => {
      await nextFrames();
      return c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    };
    // 분대를 빼면 렌더러가 기억하던 대원별 연출(반동 등)도 지워진다. 그래서 뺀 화면을 먼저 찍고, 되돌린 뒤 두 장을 찍어 비교한다
    app.squadPreview = [];
    const without = await grab();
    app.squadPreview = null;
    const withSquad = await grab();
    const again = await grab();
    const k = app.renderer.scale; // 월드 → 캔버스 배율
    const changed = (a, b, m) => {
      // 몸통 자리: 발밑 표시(고리·탄창)와 머리 위 표시(HP 막대)를 뺀 가운데
      const x0 = Math.round(c.width / 2 + (m.x - s.player.x - 5) * k);
      const y0 = Math.round(c.height / 2 + (m.y - s.player.y - 12) * k);
      const w = Math.round(10 * k);
      const h = Math.round(12 * k);
      let n = 0;
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = (y * c.width + x) * 4;
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
        }
      }
      return Math.round((n / (w * h)) * 100);
    };
    const alive = s.squad.filter((m) => m.state === 'active');
    return { shown: alive.map((m) => changed(withSquad, without, m)), still: alive.map((m) => changed(withSquad, again, m)) };
  });
};
// 몸통 그림을 끄고 잰 대조군은 0~8%, 분대가 아예 없으면 0%, 정상 그림은 측정한 모든 시드에서 39% 이상이었다.
// 두 무리 사이의 값을 쓴다 (작업 일지 2026-12-23-qa-ci)
const SQUAD_COVERAGE_MIN = 20;
const checkSquadShown = async (name) => {
  const v = await squadCoverage();
  // still 이 0 이 아니면 분대 말고 다른 것이 움직인 것이라 판정을 믿을 수 없다
  const ok = v.shown.length >= 4 && v.shown.every((p) => p >= SQUAD_COVERAGE_MIN) && v.still.every((p) => p === 0);
  check(name, ok, `몸통 자리 변화 ${v.shown.join('·')}% (기준 ${SQUAD_COVERAGE_MIN}%) ${ok ? '' : JSON.stringify(v.still) + (await squadInfo())}`);
};
/** 분대 표시 검사 실패 시 원인 확인용 상태 */
const squadInfo = () =>
  page.evaluate(() => {
    const s = window.__sl.app.state;
    return JSON.stringify({ mode: window.__sl.app.mode, squad: s.squad.map((m) => `${m.state}@${Math.round(m.x - s.player.x)},${Math.round(m.y - s.player.y)}`) });
  });

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
check('QA-01 타이틀', await visible('Invasion Response'));

// 시작: Enter 한 번에 런이 한 번만 시작되는지 (포커스된 버튼 기본 동작과 중복 방지)
await page.evaluate(() => {
  const app = window.__sl.app;
  window.__starts = 0;
  const orig = app.startRun.bind(app);
  app.startRun = (...a) => {
    window.__starts++;
    return orig(...a);
  };
});
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
check('QA-01 시작', (await snap()).mode === 'run');
await page.evaluate(() => window.__sl.imagesSettled());
const sp = await page.evaluate(() => window.__sl.sprites());
check('스프라이트 준비 완료·사용 중', sp.status === 'ready' && sp.active, JSON.stringify({ ...sp, imageErrors: undefined }));
check(
  '승인 에셋 이미지 로딩 (요원·타일·장식)',
  Object.values(sp.images).every((v) => v === 'ready') && sp.agentSheet && sp.pixelGround,
  JSON.stringify(sp.images),
);
check('Enter 1회 = 시작 1회', (await page.evaluate(() => window.__starts)) === 1, `starts=${await page.evaluate(() => window.__starts)}`);

// HUD 일시정지 버튼(마우스)
await page.getByRole('button', { name: /일시정지 \(Esc\)/ }).click();
await page.waitForTimeout(150);
check('HUD 일시정지 버튼', (await snap()).mode === 'paused');
await page.keyboard.press('Escape');
await page.waitForTimeout(150);

// QA-04 (결정 26·27로 대체): 지상 작전에는 레벨업 창이 없고, 처치 전리품을 대원이 주워 확보한다
await page.evaluate(() => {
  window.__sl.tank();
  window.__sl.fastForward(20);
});
await page.waitForTimeout(200);
let s = await snap();
check('QA-04 처치해도 레벨업 창이 뜨지 않음', s.kills > 0 && s.phase === 'playing' && s.level === 1 && (await page.locator('.card').count()) === 0, `kills=${s.kills} level=${s.level}`);
const securedBefore = s.loot.secured.sample ?? 0;
await page.evaluate(() => window.__sl.dropLootNearSquad('sample', 3));
await page.waitForTimeout(400);
s = await snap();
check('QA-04 전리품 줍기 → 확보', (s.loot.secured.sample ?? 0) >= securedBefore + 3, JSON.stringify(s.loot));
const lootHud = await page.evaluate(() => ({
  strip: !document.querySelector('.loot-strip').classList.contains('hidden'),
  xpHidden: document.querySelector('.bar.xp').classList.contains('hidden'),
}));
check('QA-04 HUD 확보 전리품 표시 (경험치 막대 숨김)', lootHud.strip && lootHud.xpHidden, JSON.stringify(lootHud));
await shot('loot');

// 일시정지 / 레벨업 중 일시정지 요청 무시
await page.keyboard.press('KeyP');
await page.waitForTimeout(200);
check('QA-09 일시정지', (await snap()).mode === 'paused' && (await visible('일시정지')));
await page.getByRole('button', { name: /계속하기/ }).click();
await page.waitForTimeout(200);
check('QA-09 재개', (await snap()).mode === 'run');

// 보스 등장까지 앞당김 (무적 상태로)
await page.evaluate(() => {
  const s = window.__sl.app.state;
  window.__sl.tank();
  window.__sl.fastForwardAuto(300.05 - s.time);
});
await page.waitForTimeout(400);
s = await snap();
check('QA-06 300초 보스 등장', s.bossSpawned && s.time >= 300, `time=${s.time.toFixed(2)}`);
check('QA-06 보스 출현 배너·체력바', (await page.locator('.banner:not(.hidden)').count()) === 1 && (await page.locator('.boss-bar:not(.hidden)').count()) === 1);
await shot('boss');

// 애니메이션: 진행 중에는 화면이 바뀌고, 일시정지 중에는 적·요원·효과 그림이 멈춘다
{
  const running = await movedPixels(300);
  check('진행 중 캔버스 갱신', running > 200, `움직인 픽셀 ${running}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const paused = await movedPixels(600);
  check('일시정지 중 애니메이션 정지 (움직인 픽셀 없음)', paused === 0, `움직인 픽셀 ${paused}`);
  await checkSquadShown('스프라이트 모드: 분대 표시');
  // 외부 이미지 로딩 실패 시: 상태 기록, 요원은 벡터 실루엣·바닥은 자체 바닥으로 계속 표시
  await page.evaluate(() => window.__sl.rebuildSprites(false, true));
  await page.waitForTimeout(150);
  const bi = await page.evaluate(() => window.__sl.sprites());
  check(
    '이미지 로딩 실패 상태 기록',
    Object.values(bi.images).every((v) => v === 'failed') && !bi.agentSheet && !bi.pixelGround && bi.imageErrors.length === 3 && bi.active,
    JSON.stringify(bi.images),
  );
  await checkSquadShown('이미지 실패 시 분대 폴백 표시');
  // 스프라이트 준비 실패를 강제해도 도형으로 계속 그려지는지
  await page.evaluate(() => window.__sl.rebuildSprites(true));
  await page.waitForTimeout(200);
  const f = await page.evaluate(() => window.__sl.sprites());
  check('스프라이트 실패 상태 기록', f.status === 'failed' && !f.active && !!f.error, JSON.stringify(f));
  await checkSquadShown('실패 시 도형 폴백: 분대 표시');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('실패 시 도형 폴백: 진행 계속', (await snap()).mode === 'run' && (await snap()).time > 300.3);
  await shot('fallback');
  await page.evaluate(() => window.__sl.rebuildSprites(false));
  await page.waitForTimeout(100);
  const re = await page.evaluate(() => window.__sl.sprites());
  check('스프라이트·이미지 재준비', re.active && re.agentSheet && re.pixelGround);
}

// 보스 예고 화면 확인
await page.evaluate(() => {
  const s = window.__sl.app.state;
  while (s.boss.brain.mode !== 'telegraph') window.__sl.fastForwardAuto(1 / 60);
  window.__sl.tank(100);
});
await page.waitForTimeout(150);
await shot('telegraph');

// 보스 처치 → 후송 지점 개방 → 탈출 → 승리 (설계 8절: 목표 → 탈출)
await page.evaluate(() => {
  const s = window.__sl.app.state;
  window.__sl.tank();
  s.boss.hp = 1;
});
await page.waitForFunction(() => window.__sl.app.state.extraction !== null, null, { timeout: 10000 });
check('보스 처치 후 후송 지점 개방, 아직 종료 아님', await page.evaluate(() => window.__sl.app.mode === 'run' && window.__sl.app.state.extraction.cause === 'objective'));
await page.evaluate(() => window.__sl.toExtraction());
await page.waitForFunction(() => window.__sl.app.mode === 'result', null, { timeout: 10000 });
s = await snap();
check('QA-07 보스 처치 시 승리 결과', s.outcome?.result === 'victory' && (await visible('임무 성공')));
{
  // 결정 27 회수: 성공이면 확보분 + 현장 전부가 보고에 담긴다
  const r = await page.evaluate(() => window.__sl.report());
  check('QA-04 성공 보고에 확보 전리품 회수', r?.outcome === 'success' && (r.materialsGained.sample ?? 0) >= securedBefore + 3, JSON.stringify(r?.materialsGained));
}
await shot('victory');

// 재도전 → 상태 초기화 (Enter 1회 = 재시작 1회)
await page.evaluate(() => (window.__starts = 0));
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
s = await snap();
check('QA-08 재도전 초기화', s.mode === 'run' && s.time < 1 && s.level === 1 && s.kills === 0 && !s.bossSpawned && s.hp === 400, JSON.stringify(s));
check('결과 화면 Enter 1회 = 재시작 1회', (await page.evaluate(() => window.__starts)) === 1);
check('QA-08 HUD 초기화', /^0:0[01]$/.test(await page.locator('.timer span').first().textContent()));

// 사망 → 패배
await page.evaluate(() => window.__sl.wipe());
await page.waitForFunction(() => window.__sl.app.mode === 'result', null, { timeout: 5000 });
s = await snap();
check('QA-07 HP 0 패배 결과', s.outcome?.reason === 'death' && (await visible('임무 실패')));
await shot('defeat');

// 시간 초과 패배
await page.getByRole('button', { name: /재도전/ }).click();
await page.waitForTimeout(200);
await page.evaluate(() => {
  const s = window.__sl.app.state;
  window.__sl.tank();
  window.__sl.fastForwardAuto(301);
  s.boss.hp = s.boss.maxHp = 1e12; // 시간 초과를 검증하기 위해 보스가 죽지 않게 한다
  window.__sl.fastForwardAuto(45); // 340초에 수송기 자동 출발 (제한 시각 360초 착륙, 12.1)
  window.__sl.__timeoutShip = { cause: s.dropship?.cause, arriveTick: s.dropship?.arriveTick };
  window.__sl.toExtraction();
});
await page.waitForFunction(() => window.__sl.app.mode === 'result', null, { timeout: 5000 });
s = await snap();
{
  const ship = await page.evaluate(() => window.__sl.__timeoutShip);
  check('QA-07 제한 시간: 수송기 자동 출발, 360초 착륙', ship?.cause === 'timeout' && ship.arriveTick === 360 * 60, JSON.stringify(ship));
}
check('QA-07 시간 초과 패배 (수송기 탑승 후, 검증 훅이 착륙을 앞당김)', s.outcome?.reason === 'timeout' && s.time >= 340 && s.time < 380, `time=${s.time}`);

// 타이틀 복귀
await page.getByRole('button', { name: '타이틀로' }).click();
await page.waitForTimeout(200);
check('타이틀 복귀', (await snap()).mode === 'title' && (await visible('Invasion Response')));

// 재시작 시 런별 연출 상태 초기화 (파동·피해 숫자·처치 효과·흔들림)
{
  const r = await page.evaluate(() => {
    const sl = window.__sl;
    sl.app.renderer.handleEvents([
      { type: 'pulse', x: 0, y: 0, radius: 80 },
      { type: 'enemyHit', x: 0, y: 0, amount: 5 },
      { type: 'enemyKilled', kind: 'chaser', x: 0, y: 0 },
      { type: 'playerHurt', amount: 1 },
      { type: 'levelUp', level: 2 },
    ]);
    const before = sl.effects();
    sl.app.startRun(7);
    return { before, after: sl.effects() };
  });
  const zero = Object.values(r.after).every((v) => v === 0);
  check('재시작 시 연출 상태 초기화', r.before.rings > 0 && r.before.bursts > 0 && zero, JSON.stringify(r));
  await page.evaluate(() => window.__sl.wipe());
  await page.waitForFunction(() => window.__sl.app.mode === 'result');
  await page.getByRole('button', { name: '타이틀로' }).click();
  await page.waitForTimeout(150);
}

// 여러 번 재시작 후에도 오류 없음
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__sl.wipe());
  await page.waitForFunction(() => window.__sl.app.mode === 'result');
  await page.getByRole('button', { name: '타이틀로' }).click();
}
check('QA-08 5회 반복 재시작', (await snap()).mode === 'title');

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
