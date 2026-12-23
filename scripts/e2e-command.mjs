// 지휘소(지구 상황판)·타이틀 화면 E2E: 목업으로 두 화면을 띄워 메뉴·설정·제작진·덮어쓰기 확인,
// 지도 선택·감시 진행·사건 카드(위성·비행체·연구·납치·제작·회복·월간 보고)·위성 발사·기지 바로가기를 확인하고 스크린샷을 남긴다.
// 화면 흐름 연결(app.ts)은 chapter-system 세션 범위라 행동은 목업 핸들의 기록으로 확인한다.
// 사용법: node scripts/e2e-command.mjs <E2E 빌드 URL> [스크린샷 폴더]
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
// 등장 애니메이션(카드 튀어나옴 등)이 끝난 뒤 찍는다
const shot = async (n) => {
  if (!shotDir) return;
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${shotDir}/${n}.png` });
};
const ev = (fn, arg) => page.evaluate(fn, arg);
const appMode = () => ev(() => window.__sl.app.mode);

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => document.fonts.ready);
const modeBefore = await appMode();

// ================= 타이틀 =================
await ev(() => window.__sl.titleMock(true));
await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
const menu = await page.locator('.menu-btn').evaluateAll((bs) => bs.map((b) => [b.dataset.menu, b.classList.contains('primary')]));
check('타이틀: 저장 있음 → 이어하기·새 캠페인·테스트 모드·설정·제작진, 이어하기가 기본', JSON.stringify(menu) === JSON.stringify([['continue', true], ['new', false], ['sandbox', false], ['settings', false], ['credits', false]]), JSON.stringify(menu));
check('타이틀: 첫 메뉴에 초점', (await ev(() => document.activeElement?.dataset.menu)) === 'continue');
check('타이틀: 조직 표장·게임 이름·마지막 기록 카드', (await page.locator('.title-emblem').count()) === 1 && (await page.locator('.title-name').textContent()).length > 0 && (await page.locator('.title-save').isVisible()));
const bgLit = await ev(() => {
  const c = document.querySelector('.title-backdrop');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let lit = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
  return lit;
});
check('타이틀: 상황판 배경(지도·레이더) 그려짐', bgLit > 2000, `밝은 픽셀 ${bgLit}`);
check('타이틀: 기밀 등급 띠·기밀 도장·화면 꺾쇠', (await page.locator('.title-classified').isVisible()) && (await page.locator('.title-stamp').textContent()) === '기밀' && (await page.locator('.title-corners i').count()) === 4);
await page.waitForTimeout(1900); // 부팅 문구·도장
check('타이틀: 부팅 문구 끝에 명령 대기 프롬프트와 깜박이는 커서', (await page.locator('.boot-prompt').textContent()).includes('명령 대기') && (await page.locator('.boot-cursor').evaluate((c) => getComputedStyle(c).animationName)) === 'cursor-blink');
await shot('1-title');

await page.keyboard.press('ArrowDown');
check('타이틀: ↓ 로 다음 메뉴', (await ev(() => document.activeElement?.dataset.menu)) === 'new');
await page.keyboard.press('ArrowUp');
await page.keyboard.press('ArrowUp');
check('타이틀: ↑ 는 맨 위에서 맨 아래로 돈다', (await ev(() => document.activeElement?.dataset.menu)) === 'credits');

await page.locator('[data-menu="new"]').click();
check('새 캠페인 → 시작 설정(권역 5·난이도 2, 기본 아시아·태평양·보통) + 덮어쓰기 경고', (await page.locator('.title-setup').isVisible()) && (await page.locator('.setup-area').count()) === 5 && (await page.locator('.setup-diff').count()) === 2 && (await page.locator('.setup-area.selected').getAttribute('data-area')) === 'area_apac' && (await page.locator('.setup-diff.selected').getAttribute('data-difficulty')) === 'normal' && (await page.locator('.setup-warn').isVisible()));
const setupLit = await ev(() => {
  const c = document.querySelector('.setup-map');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let gold = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] === 0xff && d[i + 1] === 0xd1 && d[i + 2] === 0x66) gold++;
  return gold;
});
check('시작 설정: 작은 지도에 고른 권역 강조', setupLit > 200, `강조 픽셀 ${setupLit}`);
await page.keyboard.press('Escape');
check('Esc → 메뉴로, 새 캠페인 미시작', (await page.locator('.title-sub').count()) === 0 && (await ev(() => window.__slTitle.log.length)) === 0);
await page.locator('[data-menu="new"]').click();
await page.locator('.setup-area[data-area="area_eu"]').click();
await page.locator('.setup-diff[data-difficulty="hard"]').click();
check('권역·난이도 고르면 본부·보너스 표시가 바뀐다', (await page.locator('.setup-hq').textContent()).includes('서유럽') && (await page.locator('.setup-info').textContent()).includes('장교 교류 협정') && (await page.locator('.setup-start').textContent()).includes('유럽 · 어려움'));
await shot('1c-title-setup');
await page.locator('.setup-start').click();
check('작전 개시 → newCampaign(유럽·서유럽 본부·어려움)', JSON.stringify(await ev(() => window.__slTitle.log)) === '["new:area_eu:eu-west:hard"]', JSON.stringify(await ev(() => window.__slTitle.log)));

await page.locator('[data-menu="settings"]').click();
check('설정 패널 열림', await page.locator('.title-settings').isVisible());
await page.locator('[data-setting="reducedMotion"]').click();
await page.locator('[data-setting="musicVolume"]').fill('25');
const settings = await ev(() => window.__slTitle.settings.at(-1));
const busMusic = await ev(() => window.__slAudio?.engine.settings.volume.music ?? null);
check('설정 음량 → 사운드 엔진 음악 버스 0.25', busMusic === 0.25, String(busMusic));
check('설정 변경 → changeSettings (움직임 줄이기 켬, 음악 25)', settings?.reducedMotion === true && settings?.musicVolume === 25, JSON.stringify(settings));
await ev(() => window.__slAudio.engine.setVolume('sfx', 0.4));
check('사운드 엔진 음량이 바뀌면(구석 버튼·M 키) 설정 표시 갱신', (await page.locator('[data-setting="sfxVolume"]').inputValue()) === '40' && (await page.locator('.title-settings').isVisible()));
check('움직임 줄이기 → 화면에 반영', (await page.locator('.title.still').count()) === 1);
await shot('2-title-settings');
await page.locator('.sub-back').click();
await page.locator('[data-menu="credits"]').click();
const credits = await page.locator('.title-credits').textContent();
check('제작진: 외부 에셋(CC0)·팬 프로젝트 알림', credits.includes('CC0') && credits.includes('비공식 팬 프로젝트'));
await shot('3-title-credits');
await page.keyboard.press('Escape');
check('제작진 닫으면 그 메뉴에 초점 복귀', (await ev(() => document.activeElement?.dataset.menu)) === 'credits');
await page.locator('[data-menu="continue"]').click();
check('이어하기 → continueCampaign', (await ev(() => window.__slTitle.log.at(-1))) === 'continue');
await page.keyboard.press('Enter');
check('타이틀이 떠 있는 동안 키가 아래 화면으로 새지 않음', (await appMode()) === modeBefore, `${modeBefore} → ${await appMode()}`);
await ev(() => window.__slTitle.close());

await ev(() => window.__sl.titleMock(false));
await page.waitForSelector('.title-screen:not(.hidden) .menu-btn');
const fresh = await page.locator('.title-screen:not(.hidden) .menu-btn').evaluateAll((bs) => bs.map((b) => b.dataset.menu));
check('저장 없음 → 이어하기 없음, 새 캠페인이 맨 위', JSON.stringify(fresh) === '["new","sandbox","settings","credits"]' && (await page.locator('.title-screen:not(.hidden) .title-save').count()) === 0, JSON.stringify(fresh));
await page.locator('.title-screen:not(.hidden) [data-menu="new"]').click();
check('저장 없음 → 덮어쓰기 경고 없는 시작 설정', (await page.locator('.title-setup').isVisible()) && (await page.locator('.setup-warn').count()) === 0);
await page.keyboard.press('Enter');
check('시작 설정 Enter(작전 개시에 초점) → 기본값으로 새 캠페인', (await ev(() => window.__slTitle.log.at(-1))) === 'new:area_apac:asia-east:normal', await ev(() => window.__slTitle.log.at(-1)));
await shot('1b-title-nosave');
await ev(() => window.__slTitle.close());

// ================= 지휘소 (04 문서 7.7 뷰 모델·콜백) =================
await ev(() => window.__sl.commandMock());
await page.waitForSelector('.command-screen:not(.hidden) .geo-canvas');
const cmd = (fn, arg) => page.evaluate(fn, arg);
const vmOf = () => cmd(() => {
  const vm = window.__slCommand.vm();
  return { hour: vm.clock.hour, running: vm.running, alert: vm.alerts[0]?.type ?? null, alerts: vm.alerts.length, sat: vm.satellites, left: vm.regionsLeft };
});
const regionName = () => page.locator('.region-box h2').textContent();
check('지휘소: 지역 15·권역 5·바로가기 6', (await page.locator('.geo-label').count()) === 15 && (await page.locator('.zone-chip').count()) === 5 && (await page.locator('.sc-btn').count()) === 6);
// 결정 49: 지도가 가운데 패널 높이를 대부분 쓰고, 핀은 지도 안·서로 겹치지 않게 놓인다
const mapBox = await ev(() => {
  const m = document.querySelector('.geo-map').getBoundingClientRect();
  const f = document.querySelector('.geo-frame').getBoundingClientRect();
  const pins = [...document.querySelectorAll('.geo-pin')].map((n) => n.getBoundingClientRect());
  const inside = pins.every((r) => r.left >= m.left - 1 && r.top >= m.top - 1 && r.right <= m.right + 1 && r.bottom <= m.bottom + 1);
  let overlaps = 0;
  for (let i = 0; i < pins.length; i++)
    for (let j = i + 1; j < pins.length; j++) {
      const a = pins[i];
      const b = pins[j];
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) overlaps++;
    }
  return { fill: m.height / f.height, inside, overlaps, pins: pins.length };
});
check('지도: 패널 높이 85% 이상·핀이 지도 안·겹침 없음', mapBox.fill > 0.85 && mapBox.inside && mapBox.overlaps === 0 && mapBox.pins >= 2, JSON.stringify(mapBox));
check('작전 종류 표식: 스토리 별·추락지 세모 (범례 6종)', (await page.locator('.geo-pin[data-cat="story"] .shape-star').count()) === 1 && (await page.locator('.geo-pin[data-cat="crash"] .shape-triangle').count()) === 1 && (await page.locator('.lg-cat').count()) === 6);
check('지휘소: 시계 1개월 차 3일 08:00', (await page.locator('[data-live="date"]').textContent()).includes('1개월 차 · 3일') && (await page.locator('[data-live="time"]').textContent()) === '08:00');
const mapLit = await ev(() => {
  const c = document.querySelector('.geo-canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const colors = new Set();
  for (let i = 0; i < d.length; i += 4 * 7) colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  return colors.size;
});
check('지휘소: 지도 캔버스 그려짐(공포 색·바다·경계)', mapLit > 12, `색 ${mapLit}종`);
check('지휘소: 본부 지역(동아시아) 기본 선택', (await regionName()) === '동아시아');
check('지휘소: 위성 3/4 +1 (가동+발사 중 / 용량, +재고)', (await page.locator('.res-sat b').textContent()) === '3/4 +1', await page.locator('.res-sat b').textContent());
await shot('4-command');

await page.locator('.geo-label[data-region="mideast"]').click();
check('지역 표지 클릭 → 지역 상세(중동)', (await regionName()) === '중동');
check('위성 없는 지역 → 위성 발사 버튼(가능)', await page.locator('.sat-btn').isEnabled());
// 캔버스 클릭: 오스트레일리아 서부(경도 120, 위도 -25)
const pt = await ev(() => {
  const r = document.querySelector('.geo-canvas').getBoundingClientRect();
  return { x: r.left + ((120 + 180) / 360) * r.width, y: r.top + ((80 + 25) / 138) * r.height };
});
await page.mouse.click(pt.x, pt.y);
check('지도 캔버스 클릭 → 그 지역 선택(오세아니아)', (await regionName()) === '오세아니아');
await page.locator('.zone-chip[data-area="area_eu"]').click();
check('권역 칩 클릭 → 그 권역 첫 지역 선택(서유럽)', (await regionName()) === '서유럽');
check('위성 가동 지역 → 발사 버튼 없음', (await page.locator('.sat-btn').count()) === 0);

await page.locator('[data-speed="2"]').click();
check('속도 ×3 선택', await page.locator('[data-speed="2"].active').isVisible());
await page.keyboard.press('Space');
check('Space → toggleScan → running', (await vmOf()).running === true && (await page.locator('.scan-text').textContent()) === '감시 중지');
await page.waitForSelector('[data-alert]', { timeout: 5000 });
const afterSat = await vmOf();
check('사건 시각에서 정지·카드(위성 가동, 3일 14:00)', afterSat.running === false && afterSat.alert === 'satelliteOnline' && afterSat.hour === 62, JSON.stringify(afterSat));
check('카드가 가리키는 지역(북미 동부) 자동 선택', (await regionName()) === '북미 동부');
check('위험하지 않은 카드(위성 가동)는 경보 배색 아님', (await page.locator('.command.alarm').count()) === 0);
check('카드가 떠 있으면 감시 진행 버튼 잠김', await page.locator('.scan-btn').isDisabled());
check('감시 중 키가 아래 화면으로 새지 않음', (await appMode()) === modeBefore);
await page.keyboard.press('Enter');
check('Enter → 맨 앞 행동(확인)으로 카드 닫힘', (await page.locator('.cmd-modal').count()) === 0 && (await vmOf()).alerts === 0);

await page.locator('.scan-btn').click();
await page.waitForSelector('.ev-ufoDetected', { timeout: 5000 });
check('비행체 탐지 카드: 요격기 출격(기본)·추적만', (await page.locator('.ev-opt.primary[data-action="openIntercept"]').isEnabled()) && (await page.locator('.ev-opt[data-action="dismiss"]').isVisible()));
check('비행체 카드에 비행체 정보(위치·접촉 가능 시간)', (await page.locator('.ev-facts').textContent()).includes('서유럽'));
check('비행체 신호가 지도에 표시', (await page.locator('.geo-ufo[data-contact="ufo-1"]').count()) === 1);
// 홀로그램 상황판(결정 57): 평소 푸른빛, 위험 경보 카드가 떠 있는 동안만 붉은빛
const mapTint = () =>
  ev(() => {
    const c = document.querySelector('.geo-canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let r = 0;
    let b = 0;
    for (let i = 0; i < d.length; i += 16) {
      r += d[i];
      b += d[i + 2];
    }
    return { r, b };
  });
const modalOnTop = await ev(() => {
  const box = document.querySelector('.focus-card.region-box');
  if (!box) return 'no-box';
  const r = box.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return hit?.closest('.cmd-modal') ? 'modal' : hit?.className;
});
check('경보 창이 지역 상세 카드 위에 덮임', modalOnTop === 'modal', String(modalOnTop));
const redTint = await mapTint();
check('비행체 경보 → 지도 붉은 배색(.alarm)', (await page.locator('.command.alarm').count()) === 1 && redTint.r > redTint.b, JSON.stringify(redTint));
await shot('5-ufo-detected');
await page.locator('.ev-opt[data-action="openIntercept"]').click();
const blueTint = await mapTint();
check('경보 카드 닫힘 → 푸른 배색으로 돌아옴', (await page.locator('.command.alarm').count()) === 0 && blueTint.b > blueTint.r * 1.5, JSON.stringify(blueTint));
check('act(openIntercept) → 기록, 신호 사라지고 추락지 핀', JSON.stringify(await cmd(() => window.__slCommand.state.intercepts)) === '["ufo-1"]' && (await page.locator('.geo-ufo').count()) === 0 && (await page.locator('.geo-pin[data-pin="pin-crash-ufo-1"]').count()) === 1);

const next = async () => {
  await cmd(() => window.__slCommand.screen.advanceBy(2000));
  return (await vmOf()).alert;
};
check('연구 완료 카드', (await next()) === 'researchDone');
await page.locator('.ev-opt[data-action="openResearch"]').click();
check('연구실로 이동 → lab', (await cmd(() => window.__slCommand.state.opened.at(-1))) === 'lab');

check('납치 3곳 동시 발생 카드', (await next()) === 'abduction');
check('납치 카드 3장(보상·시한·미대응 공포 예고)', (await page.locator('.ev-mission').count()) === 3 && (await page.locator('.ev-mission .penalty').count()) === 3);
await shot('6-missions');
await page.locator('.ev-opt[data-action="openAbduction"]').click();
check('작전실로 이동 → ops', (await cmd(() => window.__slCommand.state.opened.at(-1))) === 'ops');
check('납치 핀 3개가 지도에 표시(남은 시간)', (await page.locator('.geo-pin.pin-abduction').count()) === 3 && (await page.locator('.geo-pin.pin-abduction .until').first().textContent()).length > 0);
const clock0 = await page.locator('[data-live="time"]').textContent();
await cmd(() => window.__slCommand.screen.advanceBy(5));
const clock1 = await page.locator('[data-live="time"]').textContent();
const pinLeft = await page.locator('.geo-pin.pin-abduction .until').first().textContent();
check('시간 진행 → 시계·남은 시간 글자만 갱신', clock0 !== clock1 && pinLeft.includes('19시간'), `${clock0} → ${clock1}, ${pinLeft}`);
await page.locator('.geo-pin[data-pin="pin-abd-2"]').click();
const brief = page.locator('.focus-card.brief[data-brief="pin-abd-2"]');
const briefText = (await brief.count()) ? await brief.textContent() : '';
check('핀 클릭 → 작전 브리핑(지역·목표·위험도·남은 시간·보상·방치)', ['북아프리카', '목표', '위험도', '남은 시간', '예상 보상', '방치하면', '공포'].every((t) => briefText.includes(t)), briefText.slice(0, 120));
await shot('7-map-pins');
await page.keyboard.press('Escape');
check('Esc → 브리핑 닫힘, 지역 상세(북아프리카)', (await page.locator('.focus-card.brief').count()) === 0 && (await regionName()) === '북아프리카');
await page.locator('.alert-btn[data-mission="pin-abd-2"]').click();
check('목록에서 고르면 같은 브리핑', (await page.locator('.focus-card.brief[data-brief="pin-abd-2"]').count()) === 1 && (await page.locator('.alert-item.focused').count()) === 1 && (await page.locator('.geo-pin.focused[data-pin="pin-abd-2"]').count()) === 1);
await page.keyboard.press('Enter');
check('브리핑 Enter → 출격 준비로 (openMission)', (await cmd(() => window.__slCommand.state.opened.at(-1))) === 'launch:pin-abd-2' && (await page.locator('.focus-card.brief').count()) === 0);
await page.locator('[data-filter="story"]').click();
const storyOnly = await page.locator('.cmd-left .alert-btn').evaluateAll((ns) => ns.map((n) => n.dataset.mission ?? n.dataset.contact));
check('거르개 "스토리" → 스토리 작전만', JSON.stringify(storyOnly) === '["pin-story-2"]', JSON.stringify(storyOnly));
await page.locator('[data-filter="all"]').click();
await page.locator('.geo-pin[data-pin="pin-story-2"]').click();
check('스토리 브리핑: 장 번호·시한 없음·본부 아닌 지역(북유럽)', /2장/.test(await page.locator('.focus-card.brief').textContent()) && /시한 없음/.test(await page.locator('.focus-card.brief').textContent()) && /북유럽/.test(await page.locator('.focus-card.brief').textContent()));
await page.locator('.focus-close').click();
await page.locator('[data-list-tab="queue"]').click();
check('예정 탭 → 예정 사건 목록', (await page.locator('.cmd-left .q-item').count()) >= 1);
await page.locator('[data-list-tab="ops"]').click();

await page.locator('.sc-btn[data-shortcut="barracks"]').click();
check('바로가기(병영) → openFacility(barracks)', (await cmd(() => window.__slCommand.state.opened.at(-1))) === 'barracks');

// 납치는 방치하고 월말까지 진행 → 공포 상승·이탈·월간 보고
const kinds = [];
for (let i = 0; i < 10; i++) {
  const k = await next();
  if (!k) break;
  kinds.push(k);
  if (k === 'monthlyReport') break;
  await page.locator(k === 'ufoDetected' ? '.ev-opt[data-action="dismiss"]' : '.ev-opt.primary').click();
}
check('제작·회복·비행체·월간 보고 순서', JSON.stringify(kinds) === JSON.stringify(['manufactureDone', 'woundHealed', 'ufoDetected', 'monthlyReport']), JSON.stringify(kinds));
check('월간 보고: 등급 도장·지역 표·이탈 줄 삭제', (await page.locator('.grade-stamp').count()) === 1 && (await page.locator('.report-table tr.left').count()) === 1);
await shot('8-monthly-report');
await page.locator('.ev-opt.primary').click();
check('보고 확인 → 협약 이탈 1/7, 지도에 이탈 도장', (await page.locator('.threat-row b.bad').textContent()) === '1/7' && (await page.locator('.geo-label.left .left-stamp').count()) === 1);

// 위성 발사: 재고 1 → 0, 2일 뒤 가동
await page.locator('.geo-label[data-region="mideast"]').click();
await page.locator('.sat-btn').click();
const launched = await vmOf();
check('위성 발사 → launchSatellite, 재고 0·발사 중 +1', JSON.stringify(await cmd(() => window.__slCommand.state.launches)) === '["mideast"]' && launched.sat.inStock === 0 && launched.sat.launching === 1, JSON.stringify(launched.sat));
await page.locator('[data-list-tab="queue"]').click();
check('대기열에 위성 궤도 진입(2일)', (await page.locator('.q-satellite .until').textContent()) === '2일');
await page.locator('[data-list-tab="ops"]').click();
await page.locator('.geo-label[data-region="af-south"]').click();
check('재고 없음 → 다른 지역 발사 버튼 잠김·이유 표시', (await page.locator('.sat-btn').isDisabled()) && (await page.locator('.sat-launch > small').textContent()).includes('재고 없음'));
await shot('9-after-report');
check('2일 뒤 위성 가동 카드', (await next()) === 'satelliteOnline' && (await vmOf()).hour === 720 + 48);
await page.keyboard.press('Enter');

// 좁은 화면
await page.setViewportSize({ width: 820, height: 900 });
await page.waitForTimeout(200);
const overflow = await ev(() => {
  const c = document.querySelector('.command');
  return c.scrollWidth - c.clientWidth;
});
check('좁은 화면: 가로 넘침 없음', overflow <= 1, `넘침 ${overflow}px`);
await shot('10-narrow');
await page.setViewportSize({ width: 1280, height: 800 });

await page.locator('.cmd-exit').click();
check('타이틀로 → exit, 화면 닫힘', (await cmd(() => window.__slCommand.state.exits)) === 1 && (await page.locator('.command-screen.hidden').count()) === 1);

const external = await ev(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => !n.startsWith(location.origin) && !n.startsWith('data:')));
check('외부 리소스(글꼴·이미지) 요청 없음', external.length === 0, external.join(', '));
check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
