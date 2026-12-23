// 기지 화면 E2E (작업 C): 목업 캠페인으로 기지 화면을 띄워 탭 이동·작전 선택·병영·진급·제작·연구·확장·출격 준비를 확인한다.
// 런 연결(app.ts)은 작업 A 범위라 출격은 RunLaunch 기록까지만 확인한다.
// 사용법: node scripts/e2e-base.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4174/survivors-lab/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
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
const shot = async (n) => shotDir && page.screenshot({ path: `${shotDir}/base-${n}.png` });
const base = (fn, arg) => page.evaluate(fn, arg);
const heading = (name) => page.locator('.base-head h2', { hasText: name }).isVisible();
const tab = (name) => page.locator('.nav-item', { hasText: name }).click();

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());

// ---------- 분대 그래픽 미리보기 (런 화면) ----------
const canvasHash = () =>
  page.evaluate(() => {
    const c = document.getElementById('game');
    const d = c.getContext('2d').getImageData(c.width / 2 - 200, c.height / 2 - 150, 400, 300).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 16) h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) | 0;
    return h;
  });
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
await page.evaluate(() => {
  const s = window.__sl.app.state;
  s.player.hp = s.player.maxHp = 1e9;
  for (const e of s.enemies) e.alive = false;
  s.balance = structuredClone(s.balance);
  for (const seg of s.balance.spawn.schedule) seg.rate = 0;
  window.__sl.app.pause();
});
check('병과 대원 시트 준비', (await page.evaluate(() => window.__sl.sprites())).soldierSheets === true);
// 일시정지 중에도 그리기는 계속되고 애니메이션은 시뮬레이션 시간 기준이라 화면이 고정된다.
// 첫 몇백 ms 안에 글꼴 로딩 등으로 한 번 바뀔 수 있어, 두 번 연속 같은 값이 나올 때까지 기다린다.
// 일시정지 중 캔버스가 한 번 저절로 바뀌는 경우가 있다(늦은 리소스 반영 등, 미리보기와 무관).
// 그래서 끔 → 켬 → 끔을 반복하고, 두 '끔' 화면이 같은 순환에서 판정한다.
const setPreview = async (on) => {
  await page.evaluate((v) => window.__sl.squadPreview(v), on);
  await page.waitForTimeout(150);
};
await page.evaluate(() => document.fonts.ready);
let cycle = null;
for (let i = 0; i < 5 && !cycle; i++) {
  await setPreview(false);
  const off1 = await canvasHash();
  await setPreview(true);
  const on = await canvasHash();
  await setPreview(false);
  const off2 = await canvasHash();
  if (off1 === off2) cycle = { off1, on, off2 };
}
check(
  '분대 미리보기(병과 5종·쓰러짐·업기·HP 막대) 그려짐, 끄면 사라짐',
  cycle !== null && cycle.on !== cycle.off1,
  JSON.stringify(cycle),
);
await setPreview(true);
// 결정 26·27: 지상 HUD 는 레벨·경험치 막대 대신 "확보 전리품"
await page.evaluate(() => window.__sl.lootPreview(true));
await page.waitForTimeout(100);
const lootHud = await page.evaluate(() => ({
  strip: !document.querySelector('.loot-strip').classList.contains('hidden'),
  xpHidden: document.querySelector('.bar.xp').classList.contains('hidden'),
  items: document.querySelectorAll('.loot-item:not(.hidden)').length,
  field: document.querySelector('.loot-field').textContent,
}));
check('HUD 확보 전리품 (5종 표시, 경험치 막대 숨김, 현장 수)', lootHud.strip && lootHud.xpHidden && lootHud.items === 5 && lootHud.field === '현장 2', JSON.stringify(lootHud));
await shot('0-squad');
await page.evaluate(() => window.__sl.lootPreview(false));
// 미리보기를 끄면 실제 런의 확보 전리품 표시로 돌아간다 (지상 작전은 경험치 막대 없음, 결정 26)
await page.waitForTimeout(100);
check('전리품 미리보기를 끄면 실제 확보 전리품 표시', await page.evaluate(() => document.querySelector('.bar.xp').classList.contains('hidden') && !document.querySelector('.loot-strip').classList.contains('hidden')));

// 일시정지 메뉴 "철수" (X 키와 같음): 후송 지점을 열고 재개, HUD 는 제한 시간 대신 후송 안내
const abortBefore = await page.evaluate(() => {
  const b = document.querySelector('.abort-btn');
  return { visible: !!b && b.offsetParent !== null, disabled: b?.disabled };
});
check('일시정지 메뉴 철수 버튼 (활성)', abortBefore.visible && abortBefore.disabled === false, JSON.stringify(abortBefore));
await page.locator('.abort-btn').click();
await page.waitForTimeout(200);
const abortAfter = await page.evaluate(() => ({
  requested: window.__sl.app.state.abortRequested,
  extraction: !!window.__sl.app.state.extraction,
  sub: document.querySelector('.timer .sub').textContent,
  extractCls: document.querySelector('.timer .sub').classList.contains('extract'),
}));
check('철수 → 후송 지점 열림·재개·HUD "철수 중"', abortAfter.requested && abortAfter.extraction && abortAfter.sub.startsWith('철수 중') && abortAfter.extractCls, JSON.stringify(abortAfter));
await page.evaluate(() => window.__sl.app.pause());
check('철수 뒤 철수 버튼 비활성', await page.evaluate(() => document.querySelector('.abort-btn').disabled));
await page.evaluate(() => window.__sl.baseMock());
await page.waitForSelector('.base-screen:not(.hidden)');

// ---------- 지휘실 ----------
check('기지 화면 표시 (지휘실)', await heading('지휘실'));
check('본부 알림 (개량·연구 완료)', (await page.locator('.base-notices .chip').count()) === 2 && (await page.locator('.base-notices', { hasText: '개량 완료: 정밀 회수 기법' }).count()) === 1);
check('자원·위협도 표시', (await page.locator('.base-mats .mat').count()) === 3 && (await page.locator('.threat-meter i.on').count()) === 3);
check('시설 탭 8개', (await page.locator('.nav-item').count()) === 8);
await shot('1-hub');
const xs = await page.evaluate(() => ({
  ground: [...document.querySelectorAll('.xs-ground [data-room]')].map((b) => b.dataset.room),
  cells: document.querySelectorAll('.xs-grid [data-cell]').length,
  shaft: document.querySelectorAll('.xs-cell.shaft').length,
  steam: document.querySelectorAll('.xs-cell.steam').length,
}));
check(
  '지휘실 기지 단면도: 지상 고정 방 5 + 지하 7열×4층(승강 통로 4, 지열 3)',
  xs.ground.join() === 'command,hangar,barracks,lab,engineering' && xs.cells === 28 && xs.shaft === 4 && xs.steam === 3,
  JSON.stringify(xs),
);
await page.locator('[data-cell="1-4"]').click();
check('단면도 시설 칸 → 장교 훈련소', (await base(() => window.__slBase.screen.uiState.tab)) === 'training');
await page.locator('.nav-item[data-tab="hub"]').click();
await page.locator('[data-room="barracks"]').click();
check('지상 방 → 병영', (await base(() => window.__slBase.screen.uiState.tab)) === 'barracks');
await page.locator('.nav-item[data-tab="hub"]').click();

// 기지 건설 연결: vm.base 가 있으면 지하 격자는 기지 건설 위젯, 칸·버튼으로 기지 건설 화면
await base(() => window.__slBase.enableBaseBuild());
await page.waitForSelector('.bb-hubgrid');
const bb = await page.evaluate(() => ({
  cells: document.querySelectorAll('.bb-hubgrid [data-cell]').length,
  shaft: document.querySelectorAll('.bb-hubcell.shaft').length,
  steam: document.querySelectorAll('.bb-hubcell.steam').length,
  oldGrid: document.querySelectorAll('.xs-grid').length,
  ground: document.querySelectorAll('.bb-hubgrid [data-room]').length,
  oldGround: document.querySelectorAll('.xs-ground').length,
  power: document.querySelector('.hub .base-head')?.textContent ?? '',
}));
check(
  '지휘실 기지 건설 위젯: 칸 28·통로 4·지열 2+, 지상 방 5는 위젯 그림(DOM 줄 없음), 전력 표시',
  bb.cells === 28 && bb.shaft === 4 && bb.steam >= 2 && bb.oldGrid === 0 && bb.ground === 5 && bb.oldGround === 0 && /전력 \d+ \/ \d+/.test(bb.power),
  JSON.stringify(bb),
);
await shot('1b-hub-basebuild');
await page.locator('.bb-hubgrid [data-room="lab"]').click();
check('위젯 지상 방 → 연구실', (await base(() => window.__slBase.screen.uiState.tab)) === 'lab');
await page.locator('.nav-item[data-tab="hub"]').click();
await page.locator('.bb-hubgrid [data-cell="1-4"]').click();
check('완공 연구동 칸 → 연구실', (await base(() => window.__slBase.screen.uiState.tab)) === 'lab');
await page.locator('.nav-item[data-tab="hub"]').click();
await page.locator('.bb-hubgrid [data-cell="2-4"]').click();
check('완공 공작동 칸 → 정비소', (await base(() => window.__slBase.screen.uiState.tab)) === 'engineering');
await page.locator('.nav-item[data-tab="hub"]').click();
// 지휘실 요약 (결정 52): 할 일·진행 중·위기 세 칸, 지하는 파낸 층 + 1층만 보이고 펼치면 전부
const hubSum = await page.evaluate(() => ({
  todo: document.querySelector('.hub-todo .hub-todo-main')?.dataset.todo,
  progress: [...document.querySelectorAll('.hub-progress [data-progress]')].map((b) => b.dataset.progress.split(':')[0]),
  alerts: [...document.querySelectorAll('.hub-alerts [data-alert]')].map((li) => li.dataset.alert),
  risk: document.querySelector('.hub-alerts')?.classList.contains('is-alert'),
}));
check('지휘실 요약: 할 일·진행 중(연구 먼저, 최대 5)·위기(빨강 먼저)', !!hubSum.todo && hubSum.progress[0] === 'research' && hubSum.progress.length === 5 && hubSum.alerts[0] === 'panic:eu-west' && hubSum.risk, JSON.stringify(hubSum));
// 격납고 방 → 격납고 메뉴 (결정 89). 목업에는 캠페인이 없어 안내만 보인다
const hangarText = await page.locator('.bb-hubgrid [data-room="hangar"]').textContent();
await page.locator('.bb-hubgrid [data-room="hangar"]').click();
const hangarTab = await base(() => window.__slBase.screen.uiState.tab);
await page.keyboard.press('1');
check('격납고 방: 요격기·파일럿 수, 누르면 격납고 메뉴', hangarText.includes('요격기 2기') && hangarText.includes('파일럿 3명') && hangarTab === 'hangar', hangarText);
const cropH = () => page.evaluate(() => document.querySelector('.hub-grid-crop')?.getBoundingClientRect().height ?? 0);
const h0 = await cropH();
if (await page.locator('.hub-floors-toggle').count()) await page.locator('.hub-floors-toggle').click();
const h1 = await cropH();
// 목업 기지는 B3 까지 파여 있어 4층이 모두 보인다(접을 층 없음). 새 캠페인의 접힘은 e2e-campaign 에서 본다
check('지하 격자 표시 (펼치기 뒤 줄지 않음)', h0 > 0 && h1 >= h0, `${Math.round(h0)} → ${Math.round(h1)}`);
await page.locator('.bb-hubgrid [data-cell="4-0"]').click();
const opened = await base(() => ({
  visible: window.__slBase.screen.buildVisible,
  sel: window.__slBase.screen.buildScreen?.uiState.selected,
}));
check('암반 칸 → 기지 건설 화면 (그 칸 선택)', opened.visible && opened.sel?.floor === 4 && opened.sel?.col === 0, JSON.stringify(opened));
await shot('1c-basebuild');
// 기지 건설 화면이 떠 있는 동안 숫자 키는 기지 탭을 바꾸지 않는다
await page.keyboard.press('3');
check('건설 화면 중 숫자 키 무시', (await base(() => window.__slBase.screen.uiState.tab)) === 'hub');
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await page.waitForTimeout(50);
check('Esc 두 번 → 지휘실 복귀', !(await base(() => window.__slBase.screen.buildVisible)) && (await heading('지휘실')));
await page.locator('.hub-build-open').click();
check('"기지 건설" 버튼 → 건설 화면', await base(() => window.__slBase.screen.buildVisible));
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await page.waitForTimeout(50);
check('닫힘 확인', !(await base(() => window.__slBase.screen.buildVisible)));

// ---------- 작전실 ----------
await page.keyboard.press('2');
check('숫자 키로 작전실', await heading('작전실'));
check('작전 3건, 스토리 표시', (await page.locator('.mission-card').count()) === 3 && (await page.locator('.mission-card.story').count()) === 1);
const goDisabled = await page.locator('.ops .buttons button.primary').isDisabled();
await page.locator('.mission-card[data-mission="m-gen-a"]').click();
check('작전 선택 → 출격 준비 버튼 활성', goDisabled && (await page.locator('.mission-card.selected').count()) === 1 && !(await page.locator('.ops .buttons button.primary').isDisabled()));
await shot('2-ops');

// ---------- 병영 ----------
await tab('병영');
check('병영 명단 8명', (await page.locator('.soldier-row').count()) === 8);
check('부상자 표시', (await page.locator('.soldier-row.wounded').count()) === 1);
check('장교 계급장', (await page.locator('.soldier-row .rank-badge.officer').count()) >= 1);
// 결정 57: 선택을 기다리는 대원 띠 (병과 선택 먼저, 그다음 진급) → 누르면 그 대원으로
const strip = await page.evaluate(() => [...document.querySelectorAll('.pending-strip .pending-go')].map((b) => b.dataset.pending + ':' + b.querySelector('.pending-text span').textContent));
check('선택 대기 띠: 병과 선택 → 진급 순서', strip.length === 2 && strip[0] === 's8:병과를 고른다' && strip[1].includes('진급'), strip.join(' | '));
await page.locator('.pending-go[data-pending="s8"]').click();
check('띠를 누르면 그 대원이 골라진다', (await page.locator('.soldier-row.selected').getAttribute('data-soldier')) === 's8');
await page.locator('.soldier-row[data-soldier="s8"]').click();
// 병과 선택 (결정 37): 대기 배지 → 네 병과 카드 → 고르면 확인 칸 → 확정
check('병과 선택 대기 배지', (await page.locator('.soldier-row[data-soldier="s8"] .class-pending').count()) === 1);
check('병과 선택 카드 4장 (특성·첫 능력·총기)', (await page.locator('.class-card').count()) === 4 && (await page.locator('.class-card[data-class="sniper"] .class-card-guns').textContent()).includes('저격총'));
check('의무병 카드는 일병 능력 2개 (의무 장비 + 야전 지휘, 결정 45)', (await page.locator('.class-card[data-class="support"] .class-card-ability').allTextContents()).join('|') === '첫 능력: 의무 장비|첫 능력: 야전 지휘');
await page.locator('.class-card[data-class="sniper"]').click();
check('병과를 고르면 확인 칸 (아직 미확정)', (await page.locator('.class-confirm-btn').count()) === 1 && (await base(() => window.__slBase.vm.roster.find((s) => s.id === 's8').classId)) === 'rookie');
await shot('3-barracks');
await page.locator('.class-cancel').click();
check('취소하면 확인 칸 사라짐', (await page.locator('.class-confirm-btn').count()) === 0);
await page.locator('.class-card[data-class="sniper"]').click();
await page.locator('.class-confirm-btn').click();
const promoted = await base(() => window.__slBase.vm.roster.find((s) => s.id === 's8'));
check('병과 확정 → 저격병 일병·저격총·첫 능력, 카드 사라짐', promoted.classId === 'sniper' && promoted.rank === 1 && promoted.loadout.gun === 'sniperRifle' && promoted.abilities.length === 1 && (await page.locator('.class-card').count()) === 0, JSON.stringify(promoted.loadout));
check('병영 상세에 사격 방식(저격총 2종)·표적 6종', (await page.locator('.soldier-detail .fire-mode').count()) === 2 && (await page.locator('.soldier-detail .tactic-btn.target').count()) === 6 && (await page.locator('.soldier-detail .tactic-btn.target.on').getAttribute('data-target')) === 'dangerous');
const n0 = await page.locator('.soldier-row').count();
check('모집 버튼 대신 구조한 사람들 버튼', (await page.locator('button.recruit').count()) === 0 && (await page.locator('.open-rescue').innerText()).includes('(2)'));
await page.locator('.open-rescue').click();
check('입대를 원하지 않는 사람은 영입 버튼이 꺼진다', await page.locator('[data-candidate="c2"] .rescue-enlist').isDisabled());
await page.locator('[data-candidate="c1"] .rescue-enlist').click();
check('구조한 사람 영입 (목업)', (await page.locator('.soldier-row').count()) === n0 + 1);
await page.keyboard.press('Escape');
await page.locator('.memorial-toggle').click();
check('추모 명단 (장교 표시)', (await page.locator('.memorial-row').count()) === 2 && (await page.locator('.memorial-row.officer').count()) === 1);
await page.keyboard.press('Escape');
check('Esc → 지휘실', await heading('지휘실'));

// ---------- 정비소·연구실·훈련소 ----------
await tab('정비소');
const owned0 = await base(() => window.__slBase.vm.items.find((i) => i.id === 'grenade').owned);
await page.locator('.craft-row[data-craft="grenade"] button').click();
check('제작 → 재고 증가', (await base(() => window.__slBase.vm.items.find((i) => i.id === 'grenade').owned)) === owned0 + 1);
check('잠긴 제작 항목은 비활성', await page.locator('.craft-row[data-craft="armor_alloy"] button').isDisabled());
await shot('4-engineering');
// 결정 57: 고른 장비 상세에 비교 수치·재료 표·얻는 곳, 잠긴 장비에는 필요한 연구
await page.locator('.craft-row[data-craft="gun_dmr_conventional"] .craft-info').click();
const cd = await page.evaluate(() => ({
  id: document.querySelector('.craft-detail')?.dataset.detail,
  delta: document.querySelectorAll('.craft-detail .gun-stat.up, .craft-detail .gun-stat.down').length,
  short: document.querySelectorAll('.craft-detail .fac-cost tr.short').length,
  src: document.querySelector('.craft-detail .fac-sources')?.textContent ?? '',
  make: document.querySelector('.craft-detail .craft-make')?.disabled,
  why: document.querySelector('.craft-row[data-craft="armor_alloy"] .craft-why')?.textContent ?? '',
}));
check('제작 상세: 수치 비교·부족한 재료 2줄·얻는 곳, 잠긴 장비는 필요한 연구', cd.id === 'gun_dmr_conventional' && cd.delta >= 2 && cd.short === 2 && cd.src.includes('침묵하는 송신탑') && cd.make === true && cd.why === '연구 필요: 외계 합금 가공', JSON.stringify(cd));
// 결정 68: 목록·상세·재료·창고의 그림이 모두 그려지고, 창고 그림을 누르면 그 장비의 상세
const blankPics = () => page.evaluate(() => [...document.querySelectorAll('.engineering .fac-pic')].filter((p) => !p.querySelector('canvas')).map((p) => p.dataset.pic));
const picsReady = () => page.waitForFunction(() => { const c = [...document.querySelectorAll('.engineering .fac-pic canvas')]; return c.length > 0 && c.every((x) => x.dataset.ready === '1'); }, null, { timeout: 15000 }).then(() => true, () => false);
check('제작 작업대: 모든 품목에 그림', (await blankPics()).length === 0 && (await picsReady()), (await blankPics()).join(','));
check('작업대마다 "여기서 하는 일" 안내', (await page.locator('.eng-guide').innerText()).includes('여기서 하는 일'));
await page.locator('.inv-row', { hasText: '강화 방호복' }).click();
check('창고 그림 → 그 장비 상세', (await page.locator('.craft-detail').getAttribute('data-detail')) === 'armor_reinforced');
await page.locator('.eng-tab[data-eng="foundry"]').click();
check('개량 공방: 모든 과제에 그림', (await blankPics()).length === 0 && (await picsReady()), (await blankPics()).join(','));
// 개량 공방 (squad-meta listFoundry 형식): 16과제, 상태별 표시, 시작·취소
const fd = await page.evaluate(() => ({
  rows: document.querySelectorAll('.foundry-row').length,
  done: document.querySelectorAll('.foundry-row.state-done').length,
  active: document.querySelectorAll('.foundry-row.state-active .mini-fill').length,
  locked: document.querySelectorAll('.foundry-row.state-locked').length,
  blockedNote: document.querySelector('.foundry-row[data-foundry="foundry:extended-mag"] .foundry-note')?.textContent ?? '',
  blockedDisabled: document.querySelector('.foundry-row[data-foundry="foundry:extended-mag"] .foundry-start')?.disabled,
  engineers: document.querySelector('.foundry-head .chip')?.textContent ?? '',
}));
check(
  '개량 공방 16과제 (완료 1·진행 1·잠김 10, 조건 부족 사유·비활성, 기술자 수)',
  fd.rows === 16 && fd.done === 1 && fd.active === 1 && fd.locked === 10 && fd.blockedNote.includes('기술자 15명 필요') && fd.blockedDisabled === true && fd.engineers === '기술자 13명',
  JSON.stringify(fd),
);
const sample0 = await base(() => window.__slBase.vm.materials.sample);
await page.locator('.foundry-row[data-foundry="foundry:medkit-plus"] .foundry-start').click();
const started = await page.evaluate(() => !!document.querySelector('.foundry-row[data-foundry="foundry:medkit-plus"].state-active .foundry-cancel'));
check('개량 시작 → 진행 중·자금 차감', started && (await base(() => window.__slBase.vm.materials.sample)) < sample0);
await shot('4b-foundry');
await page.locator('.foundry-row[data-foundry="foundry:medkit-plus"] .foundry-cancel').click();
check('개량 취소 → 시작 가능', await page.evaluate(() => !!document.querySelector('.foundry-row[data-foundry="foundry:medkit-plus"].state-available')));
// 위성 제작 주문 (04 3.4): 창고·궤도·주문 진행, 자금 부족이면 비활성과 사유
const sampleBeforeSat = await base(() => window.__slBase.vm.materials.sample);
await base(() => { window.__slBase.vm.materials.sample = 150; });
await page.locator('.eng-tab[data-eng="supply"]').click();
check('납품과 위성: 모든 품목에 그림', (await blankPics()).length === 0 && (await picsReady()), (await blankPics()).join(','));
await page.locator('.satellite-order-btn[data-qty="1"]').scrollIntoViewIfNeeded();
const sat0 = await page.evaluate(() => ({
  head: [...document.querySelectorAll('.satellite-head .chip')].map((e) => e.textContent).join('|'),
  orders: document.querySelectorAll('.satellite-order-row').length,
}));
await page.locator('.satellite-order-btn[data-qty="1"]').click();
const sat1 = await page.evaluate(() => ({
  orders: document.querySelectorAll('.satellite-order-row').length,
  two: document.querySelector('.satellite-order-btn[data-qty="2"]')?.disabled,
  one: document.querySelector('.satellite-order-btn[data-qty="1"]')?.disabled,
  why: document.querySelector('.satellite-block')?.textContent ?? '',
}));
check(
  '위성 주문 → 주문 줄 추가, 자금 부족이면 버튼 비활성·사유',
  sat0.head.includes('창고 1기') && sat0.head.includes('궤도 2/3기') && sat1.orders === sat0.orders + 1 && sat1.one === true && sat1.two === true && sat1.why.includes('자금 부족'),
  JSON.stringify({ sat0, sat1 }),
);
await shot('4c-satellite');
await base((v) => { window.__slBase.vm.materials.sample = v; }, sampleBeforeSat);
// 협약 요청 납품 (04 3.6): 납품 가능 1건 + 재료 부족 1건(사유·비활성)
const rq = await page.evaluate(() => ({
  rows: document.querySelectorAll('.request-row').length,
  blocked: document.querySelector('.request-row[data-request="req-2"] .request-fulfill')?.disabled,
  why: document.querySelector('.request-row[data-request="req-2"] .request-block')?.textContent ?? '',
}));
check('협약 요청 2건, 부족한 요청은 사유·비활성', rq.rows === 2 && rq.blocked === true && rq.why.startsWith('보유'), JSON.stringify(rq));
await page.locator('.request-row[data-request="req-1"]').scrollIntoViewIfNeeded();
await shot('4d-requests');
const alloy0 = await base(() => window.__slBase.vm.materials.alloy);
await page.locator('.request-row[data-request="req-1"] .request-fulfill').click();
check('납품 → 요청 사라짐·재료 차감', (await page.locator('.request-row').count()) === 1 && (await base(() => window.__slBase.vm.materials.alloy)) === alloy0 - 20);
await tab('연구실');
check('진행 중 연구 막대, 동시 연구 금지', (await page.locator('.research-row.state-active .mini-fill').count()) === 1 && (await page.locator('.research-row[data-research="alloy-armor"] button').isDisabled()));
// 결정 57: 끝나면 열리는 것, 스토리 필수 표식과 관문, 잠긴 연구는 접힘 칸
const lab = await page.evaluate(() => ({
  unlock: document.querySelector('.research-row.state-active .research-unlocks')?.textContent ?? '',
  tag: document.querySelector('.research-row[data-research="alloy-armor"] .ui-tag')?.textContent ?? '',
  met: document.querySelectorAll('.research-gate .met').length,
  unmet: document.querySelectorAll('.research-gate .unmet').length,
  open: document.querySelector('[data-fold="lab-locked"]')?.open,
}));
check('연구실: 끝나면 열리는 것·스토리 필수·관문 ✓/✗', lab.unlock.includes('레이저 무기 제작') && lab.tag === '스토리 필수' && lab.met === 1 && lab.unmet === 2 && lab.open === false, JSON.stringify(lab));
await page.locator('[data-fold="lab-locked"] summary').click();
check('잠긴 연구 접힘 칸이 펼쳐진다', await page.locator('.research-row[data-research="pulse"]').isVisible());
await shot('5-lab');
await tab('장교 훈련소');
await page.locator('.upgrade-row[data-size="5"] button').click();
check('분대 확장 I → 5명', (await base(() => window.__slBase.vm.squadSize)) === 5 && (await page.locator('.squad-size i.on').count()) === 5);
check('분대 확장 II 조건 미충족 비활성', await page.locator('.upgrade-row[data-size="6"] button').isDisabled());
// 장교 훈련 과제: 이수·할인(원래 비용 줄긋기)·조건 부족
const tr = await page.evaluate(() => ({
  rows: document.querySelectorAll('.training-row').length,
  done: document.querySelectorAll('.training-row.state-done').length,
  locked: [...document.querySelectorAll('.training-row.state-locked .training-buy')].every((b) => b.disabled),
  was: document.querySelectorAll('.training-row .cost.was').length,
}));
check('훈련 과제: 이수 1·할인 표시·조건 부족 비활성', tr.rows >= 3 && tr.done === 1 && tr.locked && tr.was === tr.rows - 1, JSON.stringify(tr));
check('훈련 과정마다 효과를 받는 대원', (await page.locator('.training-row .training-target').count()) === tr.rows);
const trId = await page.evaluate(() => document.querySelector('.training-row.state-available')?.dataset.training);
const matTr = await base(() => ({ ...window.__slBase.vm.materials }));
await base(() => { window.__slBase.vm.materials.sample = 500; window.__slBase.vm.materials.alloy = 100; window.__slBase.screen.update(window.__slBase.vm); });
await shot('6b-training');
await page.locator(`.training-row[data-training="${trId}"] .training-buy`).click();
await base((m) => { Object.assign(window.__slBase.vm.materials, m); window.__slBase.screen.update(window.__slBase.vm); }, matTr);
check('훈련 과제 이수 → 이수 표시', (await page.locator(`.training-row[data-training="${trId}"].state-done`).count()) === 1);
await shot('6-training');

// ---------- 출격 준비 ----------
await tab('출격 준비');
check('출격 준비: 슬롯 5칸 + 잠김 1칸', (await page.locator('.slot-card:not(.locked)').count()) === 5 && (await page.locator('.slot-card.locked').count()) === 1);
check('분대장 표시 (소위)', (await page.locator('.slot-card.leader').count()) === 1);
check('출격 칸 무기 탄창·장전 표시 (결정 28)', (await page.locator('.slot-card .weapon-stat').count()) === 5 && (await page.locator('.slot-card .weapon-stat', { hasText: '한 발씩' }).count()) === 1);
// 결정 52: 1366×768 에서 6칸이 스크롤 없이 한 화면에 (대원 칸 한 줄 ≤ 92px), 출격 버튼은 머리줄에
await page.setViewportSize({ width: 1366, height: 768 });
const fit = await page.evaluate(() => {
  for (let e = document.querySelector('.launch'); e; e = e.parentElement) e.scrollTop = 0;
  const cards = [...document.querySelectorAll('.slot-card')].map((c) => c.getBoundingClientRect());
  const go = document.querySelector('.launch-go').getBoundingClientRect();
  return { n: cards.length, bottom: Math.round(Math.max(...cards.map((r) => r.bottom))), tall: Math.round(Math.max(...cards.map((r) => r.height))), goTop: Math.round(go.top), h: innerHeight };
});
check('출격 준비 6칸 한 화면 (1366×768)', fit.n === 6 && fit.bottom <= fit.h && fit.tall <= 92 && fit.goTop < 200, JSON.stringify(fit));
check('출격 칸 총 수치 칸: 산탄총은 피해×알 수', (await page.locator('.slot-card .gun-stat[data-stat="damage"]', { hasText: '×' }).count()) >= 1);
await page.setViewportSize({ width: 1280, height: 800 });
const portraits = await page.evaluate(() =>
  [...document.querySelectorAll('.slot-card canvas.portrait')].map((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  }),
);
check('출격 칸 대원 초상(픽셀 스프라이트)', portraits.length === 5 && portraits.every((n) => n > 100), JSON.stringify(portraits));
let ui = await base(() => window.__slBase.screen.uiState);
check('빈 칸 자동 채움 (5명)', ui.slots.filter(Boolean).length === 5, JSON.stringify(ui.slots));
// 대원 고르기: 초상을 누르면 명단 초상 창 (기본 선택 상자 없음)
const picker = '.squad-picker-overlay:not(.hidden)';
check('출격 칸에 기본 선택 상자 없음', (await page.locator('.launch select').count()) === 0);
await page.locator('.slot-card[data-slot="0"] .slot-pick-btn').click();
const pickerInfo = await page.evaluate((sel) => ({
  n: document.querySelectorAll(`${sel} .sp-soldier[data-soldier]:not([data-soldier=""])`).length,
  pics: [...document.querySelectorAll(`${sel} .sp-soldier canvas.portrait`)].length,
  focus: document.activeElement?.dataset.soldier,
}), picker);
const rosterN = await base(() => window.__slBase.vm.roster.length);
check('초상 → 대원 고르기 창 (명단 전원 초상·지금 대원에 초점)', pickerInfo.n === rosterN && pickerInfo.pics === rosterN && pickerInfo.focus === ui.slots[0], JSON.stringify(pickerInfo));
await page.locator(`${picker} .sp-soldier[data-soldier=""]`).click();
ui = await base(() => window.__slBase.screen.uiState);
check('칸 비우기', ui.slots[0] === null && (await page.locator(picker).count()) === 0);
const wounded = await base(() => window.__slBase.vm.roster.find((s) => s.status === 'wounded').id);
await page.locator('.slot-card[data-slot="0"] .slot-pick-btn').click();
check('부상 대원은 선택 불가 (이유 표시)', (await page.locator(`${picker} .sp-soldier[data-soldier="${wounded}"]`).getAttribute('aria-disabled')) === 'true' && (await page.locator(`${picker} .sp-soldier[data-soldier="${wounded}"] .sp-state`).textContent()).includes('부상'));
await page.locator(`${picker} .sp-soldier[data-soldier="${wounded}"]`).click({ force: true });
check('부상 대원을 눌러도 배치 안 됨', (await base(() => window.__slBase.screen.uiState)).slots[0] === null && (await page.locator(picker).count()) === 1);
// 키보드: 방향키로 s1 까지 옮겨 Enter
await page.keyboard.press('Escape');
await page.locator('.slot-card[data-slot="0"] .slot-pick-btn').focus();
await page.keyboard.press('Enter');
for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement?.dataset.soldier)) !== 's1'; i++) await page.keyboard.press('ArrowRight');
await page.keyboard.press('Enter');
ui = await base(() => window.__slBase.screen.uiState);
check('키보드로 대원 배치 (방향키·Enter)', ui.slots[0] === 's1', JSON.stringify(ui.slots));
check('대원 배치 후 초점 유지', await page.evaluate(() => document.activeElement?.classList.contains('slot-pick-btn') && document.activeElement.closest('.slot-card')?.dataset.slot === '0'));
// 다른 칸 대원을 고르면 자리 교체 (기존 규칙 setSlot)
const other1 = ui.slots[1];
await page.locator('.slot-card[data-slot="0"] .slot-pick-btn').click();
check('다른 칸 대원은 "교체" 표시', (await page.locator(`${picker} .sp-soldier[data-soldier="${other1}"] .sp-state`).textContent()).includes('2번 칸과 교체'));
await page.locator(`${picker} .sp-soldier[data-soldier="${other1}"]`).click();
let swapped = (await base(() => window.__slBase.screen.uiState)).slots;
check('대원 교체 (1↔2번 칸)', swapped[0] === other1 && swapped[1] === 's1', JSON.stringify(swapped));
await page.locator('.slot-card[data-slot="0"] .slot-pick-btn').click();
await page.locator(`${picker} .sp-soldier[data-soldier="s1"]`).click();
swapped = (await base(() => window.__slBase.screen.uiState)).slots;
check('다시 교체해 원래대로', swapped[0] === 's1' && swapped[1] === other1, JSON.stringify(swapped));
// 장비 그림 칸 → 같은 장비 창 (결정 67). 막힌 총·단계 판정은 창이 보인다
const loWin = '.loadout-overlay:not(.hidden) .loadout-window';
const loOpt = (key) => `${loWin} .lo-option[data-option="${key}"]`;
const gearPics = await page.evaluate(() => [...document.querySelectorAll('.launch .slot-card .gear-tile canvas')].length);
check('출격 칸 장비 그림 (주무기·방어구·소형 장비 칸)', gearPics >= 5 * 2, String(gearPics));
await page.locator('.slot-card[data-slot="0"] .gear-tile.equip-weapon').click();
check('주무기 그림 칸 → 주무기 칸이 열린 장비 창', (await page.evaluate(() => document.querySelector('.loadout-overlay:not(.hidden) .lo-slot.on')?.dataset.loslot)) === 'weapon');
check('레이저 단계는 연구 전 선택 불가', await page.locator(`${loWin} .lo-option[data-option$=":laser"]`).evaluateAll((os) => os.length > 0 && os.every((o) => o.getAttribute('aria-disabled') === 'true')));
// 총기 선택 (결정 35·43): s1 돌격병은 산탄총만(잠긴 자동 산탄총은 막힘), 의무병 s4 → 전투소총(재고 1) 장착
check('잠긴 총기 막힘 (연구 필요)', (await page.locator(loOpt('autoShotgun:conventional')).getAttribute('aria-disabled')) === 'true');
const assaultGuns = await page.locator(`${loWin} .lo-option`).evaluateAll((os) => [...new Set(os.map((o) => o.dataset.option.split(':')[0]))]);
check('돌격병 총기는 산탄총만 (결정 43)', assaultGuns.join(',') === 'pumpShotgun,autoShotgun', assaultGuns.join(','));
await page.keyboard.press('Escape');
const medSlot = (await base(() => window.__slBase.screen.uiState)).slots.indexOf('s4');
check('의무병 s4 가 출격 칸에 있다', medSlot >= 0, String(medSlot));
const med = `.slot-card[data-slot="${medSlot}"]`;
await page.locator(`${med} .gear-tile.equip-weapon`).click();
await page.locator(loOpt('battleRifle:conventional')).click();
await page.keyboard.press('Escape');
const gunNow = await base(() => window.__slBase.vm.roster.find((s) => s.id === 's4').loadout);
const gunInfo = await page.locator(`${med} .gun-info`).textContent();
check('총기 선택 → 장착·성격/수치 표시', gunNow.gun === 'battleRifle' && gunInfo.includes('반자동') && gunInfo.includes('탄창'), `${JSON.stringify(gunNow)} ${gunInfo}`);
// 사격 방식·표적 우선순위 (결정 38·39): 전투소총은 단발·3점사, 표적 6종
const tac0 = await page.evaluate((sel) => ({
  modes: [...document.querySelectorAll(`${sel} .fire-mode`)].map((b) => b.dataset.mode),
  on: document.querySelector(`${sel} .fire-mode.on`)?.dataset.mode,
  targets: document.querySelectorAll(`${sel} .tactic-btn.target svg`).length,
  onTarget: document.querySelector(`${sel} .tactic-btn.target.on`)?.dataset.target,
}), med);
check('사격 방식 2종(전투소총)·표적 아이콘 6종', tac0.modes.join(',') === 'single,burst' && tac0.on === 'single' && tac0.targets === 6 && tac0.onTarget === 'ranged', JSON.stringify(tac0));
await page.locator(`${med} .fire-mode[data-mode="burst"]`).click();
await page.locator(`${med} .tactic-btn.target[data-target="dangerous"]`).click();
const tac1 = await base(() => { const s = window.__slBase.vm.roster.find((x) => x.id === 's4'); return { mode: s.loadout.fireMode, target: s.targetPriority }; });
const tacDesc = await page.locator(`${med} .target-desc`).textContent();
check('사격 방식·표적 선택 반영과 설명', tac1.mode === 'burst' && tac1.target === 'dangerous' && tacDesc.startsWith('위험한 적'), `${JSON.stringify(tac1)} ${tacDesc}`);
const firstName = await page.locator('.slot-card[data-slot="1"] strong').first().textContent();
const sid1 = (await base(() => window.__slBase.screen.uiState)).slots[1];
await page.locator('.slot-card[data-slot="1"] .gear-tile.equip-item').click();
await page.locator(loOpt('scope')).click();
const scopeOk = await base((sid) => window.__slBase.vm.roster.find((s) => s.id === sid).loadout.items[0] ?? null, sid1);
// 조준경 1개는 s2 가 장착 중이라 다른 대원은 고를 수 없다 (s2 자신이면 이미 장착)
check('장비 재고 제한 반영', sid1 === 's2' ? scopeOk === 'scope' : (await page.locator(loOpt('scope')).getAttribute('aria-disabled')) === 'true', `${firstName} ${scopeOk}`);
await page.locator(`${loWin} [data-loslot="armor"]`).click();
await page.locator(loOpt('armor_reinforced')).click();
await page.keyboard.press('Escape');
check('장비 그림 칸에 바꾼 방어구', (await page.locator('.slot-card[data-slot="1"] .gear-tile.equip-armor').getAttribute('data-value')) === 'armor_reinforced');
await shot('7-launch');
await page.locator('.launch-go').click();
const launches = await base(() => window.__slBase.launches);
check(
  '출격 → RunLaunch (작전·분대·위협도)',
  launches.length === 1 && launches[0].mission.id === 'm-gen-a' && launches[0].squad.length === 5 && launches[0].squad[0].id === 's1' && launches[0].threat === 3,
  JSON.stringify(launches[0]?.squad.map((s) => `${s.id}:${s.classId}:${s.loadout.armor}`)),
);

// 작전을 고르지 않으면 출격 불가
await base(() => window.__slBase.screen.show(window.__slBase.vm, 'launch'));
await page.locator('.nav-item', { hasText: '작전실' }).click();
await page.locator('.mission-card.selected').click(); // 선택 해제
await tab('출격 준비');
check('작전 미선택 → 출격 비활성·안내', (await page.locator('.launch-go').isDisabled()) && (await page.locator('.launch-problems li').first().textContent()).includes('작전'));

// ---------- 디브리핑 ----------
await base(() => window.__slBase.debrief());
await page.waitForTimeout(100);
const deb = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.debrief-row')];
  return {
    visible: !document.querySelector('.debrief-screen').classList.contains('hidden'),
    baseHidden: document.querySelector('.base-screen:not(.debrief-screen)').classList.contains('hidden'),
    rows: rows.length,
    kia: document.querySelectorAll('.debrief-row.kia').length,
    promos: [...document.querySelectorAll('.debrief-promo .chip.goal')].map((c) => c.textContent),
    acc: rows.map((r) => r.querySelector('.accuracy strong')?.textContent),
    portraits: document.querySelectorAll('.debrief-row canvas.portrait').length,
    stamp: document.querySelector('.debrief-stamp strong')?.textContent,
    secured: document.querySelectorAll('.debrief-loot-row.secured [data-loot]').length,
    recovered: document.querySelectorAll('.debrief-loot-row.recovered [data-loot]').length,
    lootIcons: document.querySelectorAll('.debrief-loot canvas.loot-icon').length,
  };
});
check('디브리핑: 대원 5명·전사 1·진급 2·초상', deb.visible && deb.baseHidden && deb.rows === 5 && deb.kia === 1 && deb.promos.length === 2 && deb.portraits === 5, JSON.stringify(deb));
check('디브리핑: 전리품 확보 5종 + 회수반 수거 5종 (아이콘)', deb.secured === 5 && deb.recovered === 5 && deb.lootIcons === 10, JSON.stringify(deb));
check('디브리핑: 명중률 표시 (사격 없음은 —)', deb.acc[0] === '72%' && deb.acc[4] === '—' && deb.stamp === '작전 성공', JSON.stringify(deb.acc));
await shot('9-debrief');
await page.keyboard.press('Enter');
await page.waitForTimeout(100);
check(
  '디브리핑 Enter → 기지 복귀',
  (await base(() => window.__slBase.debriefsDone)) === 1 &&
    (await page.locator('.debrief-screen.hidden').count()) === 1 &&
    (await page.locator('.base-screen:not(.debrief-screen):not(.hidden)').count()) === 1,
);

await page.locator('.base-exit').click();
check('타이틀로 → 기지 닫힘', (await base(() => window.__slBase.exits)) === 1 && (await page.locator('.base-screen:not(.debrief-screen).hidden').count()) === 1);

// 좁은 화면에서도 탭·본문 표시
await page.setViewportSize({ width: 820, height: 900 });
await base(() => window.__slBase.screen.show(window.__slBase.vm, 'launch'));
check('좁은 화면 레이아웃', (await page.locator('.base-nav').boundingBox()).width > 700);
await shot('8-narrow');

// ---------- 실제 캠페인 (campaignAdapter + squad-meta 규칙) ----------
await page.setViewportSize({ width: 1280, height: 800 });
await base(() => window.__slBase.close());
await page.evaluate(() => window.__sl.baseCampaign(2026));
await page.waitForSelector('.base-screen:not(.hidden) .bb-hubgrid');
const camp0 = await page.evaluate(() => ({
  roster: window.__slCamp.campaign.roster.length,
  rows: document.querySelectorAll('.base-screen:not(.hidden) .bb-hubgrid [data-cell]').length,
}));
check('실제 캠페인 기지 화면 (지휘실 기지 건설 위젯)', camp0.rows === 28, JSON.stringify(camp0));
await page.keyboard.press('3');
// 후보 한 명을 꾸며 넣고 영입한다 (구조 → 귀환 → 선택 전체 흐름은 e2e-rescue)
await page.evaluate(() => {
  const h = window.__slCamp;
  h.campaign.rescue.candidates.push({ id: 's900', name: '시험 후보', background: 'nurse', aptitude: 'steady', willing: true, aim: 65, maxHp: 100, mobility: 220, will: 44, missionId: 'm', missionTitle: '시험', regionId: h.campaign.strategy.regions[0].id, rescuedDay: 0, calmed: false });
  h.refresh();
});
await page.locator('.base-screen:not(.hidden) .open-rescue').click();
await page.locator('[data-candidate="s900"] .rescue-enlist').click();
await page.keyboard.press('Escape');
check('실제 캠페인: 영입 → 명단 +1', (await page.evaluate(() => window.__slCamp.campaign.roster.length)) === camp0.roster + 1);
await page.keyboard.press('1');
await page.locator('.base-screen:not(.hidden) .bb-hubgrid [data-cell="1-4"]').click();
await page.locator('.basebuild-screen:not(.hidden) button', { hasText: '굴착 시작' }).click();
check('실제 캠페인: 기지 건설 굴착 → 공사 대기열', (await page.evaluate(() => window.__slCamp.campaign.base.jobs.length)) === 1);
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await page.keyboard.press('2');
await page.locator('.base-screen:not(.hidden) .mission-card').first().click();
await page.keyboard.press('8');
await page.locator('.base-screen:not(.hidden) .launch-actions button.primary, .base-screen:not(.hidden) button.primary', { hasText: '출격' }).last().click();
const camp1 = await page.evaluate(() => ({
  launches: window.__slCamp.launches.length,
  active: !!window.__slCamp.campaign.activeMission,
  errors: window.__slCamp.errors,
}));
check('실제 캠페인: 출격 → activeMission·런 입력', camp1.launches === 1 && camp1.active && camp1.errors.length === 0, JSON.stringify(camp1));
await shot('10-campaign');

// ---------- 캠페인 패배 화면 (04 3.3): 꾸민 캠페인으로 띄워 지역·통계·추모·버튼 확인 ----------
await page.evaluate(() => window.__slCamp.close());
await page.evaluate(() => window.__sl.defeatPreview());
const df = await page.evaluate(() => ({
  left: document.querySelectorAll('.defeat-screen:not(.hidden) .defeat-region.left').length,
  regions: document.querySelectorAll('.defeat-screen:not(.hidden) .defeat-region').length,
  fallen: document.querySelectorAll('.defeat-screen:not(.hidden) .defeat-fallen').length,
  tiles: [...document.querySelectorAll('.defeat-tile strong')].map((e) => e.textContent).join('|'),
  stamp: document.querySelector('.defeat-stamp')?.textContent ?? '',
}));
check('패배 화면: 이탈 7/15·통계·추모 4줄', df.left === 7 && df.regions === 15 && df.fallen === 4 && df.tiles.startsWith('112일|23회|3 / 7|6기') && df.stamp.includes('7 / 7'), JSON.stringify(df));
await page.waitForTimeout(5000); // 전문 타자 효과가 끝날 때까지
await shot('11-defeat');
await page.keyboard.press('Escape');
check('패배 화면: Esc → 타이틀로 콜백·닫힘', (await page.evaluate(() => window.__slDefeat.picks.join(','))) === 'toTitle' && (await page.locator('.defeat-screen.hidden').count()) === 1);

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
