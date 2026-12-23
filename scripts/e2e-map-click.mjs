// 지구 상황판 지도 실제 클릭 검사: 지역 표지·미션 핀·비행체를 합성 이벤트가 아니라 마우스 좌표로 누른다.
// 합성 이벤트(dispatchEvent)는 다른 요소에 가려진 버튼도 눌리므로, 사용자가 실제로 누를 수 있는지는 확인하지 못한다.
// 1) 표시물마다 자기 영역을 격자로 찍어 elementFromPoint 가 자기 자신인 비율(드러난 정도)을 잰다.
// 2) 드러난 점 가운데 중심에 가장 가까운 곳으로 마우스를 옮겨 실제로 누르고, 맞는 지역 상세·작전 브리핑이 뜨는지 본다.
// 결정 74: 지도는 돌려 보는 지구본이다. 표시물마다 그 지역을 앞으로 돌린 상태에서 재고 누른다.
// 뒷면에 있는 작전·비행체는 지구본 가장자리 표시(.geo-edge)가 켜져 있어야 한다.
// 사용법: node scripts/e2e-map-click.mjs <E2E 빌드 URL> [스크린샷 폴더]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { clearCards, pinCampaignSeed, scanUntilCard, startNewCampaign } from './lib/campaign.mjs';
import { mapMarkers, measureFacing } from './lib/map.mjs';

const url = process.argv[2] ?? 'http://localhost:4174/survivors-lab/';
const shotDir = process.argv[3];
if (shotDir) mkdirSync(shotDir, { recursive: true });
/** 자기 영역 중 이만큼은 드러나 있어야 누를 수 있다고 본다 */
const MIN_EXPOSED = 0.4;
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: VIEWPORTS[0] });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

const pct = (v) => `${Math.round(v * 100)}%`;
/** 모든 표시물이 (그 지역을 앞으로 돌렸을 때) 누를 만큼 드러나 있는가. 지금 보기에서 뒷면인 작전·비행체는 가장자리 표시가 켜졌는가 */
async function checkExposed(name) {
  const now = await mapMarkers(page);
  const noEdge = now.filter((m) => m.back && m.kind !== 'region' && !m.edgeOn);
  check(`${name}: 뒷면 작전·비행체 ${now.filter((m) => m.back && m.kind !== 'region').length}개에 가장자리 표시`, noEdge.length === 0, noEdge.map((m) => `${m.kind} ${m.id}`).join(' / '));
  const list = [];
  for (const { kind, id } of now) list.push(await measureFacing(page, kind, id));
  const hidden = list.filter((m) => !m || m.exposed < MIN_EXPOSED);
  check(`${name}: 표시물 ${list.length}개를 모두 누를 수 있음`, list.length >= 15 && hidden.length === 0, hidden.map((m) => `${m.kind} ${m.id} ${pct(m.exposed)}만 드러남 (가림: ${m.blockers.join(', ')})`).join(' / '));
  return list;
}

// ───────── 목업 지휘소: 핀·비행체가 많은 상태 ─────────
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.commandMock());
await page.waitForSelector('.command-screen:not(.hidden) .geo-canvas');
const mock = (fn, arg) => page.evaluate(fn, arg);
/** 사건을 차례로 진행한다. until 종류의 카드까지 가되, 요격은 "추적만" 골라 비행체를 지도에 남긴다 */
async function mockUntil(kind) {
  for (let i = 0; i < 12; i++) {
    await mock(() => window.__slCommand.screen.advanceBy(2000));
    const k = await mock(() => window.__slCommand.vm().alerts[0]?.type ?? null);
    if (k === null) return false;
    await page.locator(k === 'ufoDetected' ? '.ev-opt[data-action="dismiss"]' : '.ev-opt.primary').first().click();
    if (k === kind) return true;
  }
  return false;
}
check('목업: 비행체 추적 상태', await mockUntil('ufoDetected'));
for (const v of VIEWPORTS) {
  await page.setViewportSize(v);
  await page.waitForTimeout(100);
  await checkExposed(`${v.width}×${v.height} 비행체 추적 중`);
}
check('목업: 납치 핀 3개 상태', await mockUntil('abduction'));
for (const v of VIEWPORTS) {
  await page.setViewportSize(v);
  await page.waitForTimeout(100);
  await checkExposed(`${v.width}×${v.height} 납치 발생`);
  if (shotDir) await page.screenshot({ path: `${shotDir}/map-click-${v.width}.png` });
}

// 실제로 하나씩 눌러 본다. 누를 때마다 화면이 다시 그려지므로 좌표를 새로 잰다
await page.setViewportSize(VIEWPORTS[1]);
const names = await mock(() => Object.fromEntries(window.__slCommand.vm().regions.map((r) => [r.id, r.name])));
/** 열린 브리핑을 닫기 단추로 닫는다 (브리핑은 지도 위에 크게 뜬다) */
const closeBrief = async () => {
  if (await page.locator('.focus-card.brief').count()) await page.locator('.focus-card.brief .focus-close').click();
};
const wrong = [];
let clicked = 0;
for (const { kind, id } of await mapMarkers(page)) {
  await closeBrief();
  const target = await measureFacing(page, kind, id);
  if (!target?.at) {
    wrong.push(`${kind} ${id}: 누를 곳 없음 (가림: ${target?.blockers.join(', ')})`);
    continue;
  }
  await page.mouse.click(...target.at);
  clicked++;
  // 지역은 지역 상세, 핀과 비행체는 그 작전의 브리핑이 떠야 한다
  const got = kind === 'region' ? await page.locator('.region-box h2').textContent() : await page.evaluate(() => document.querySelector('.focus-card.brief')?.dataset.brief ?? '브리핑 없음');
  const want = kind === 'region' ? names[id] : id;
  if (got !== want) wrong.push(`${kind} ${id}: ${want} 대신 ${got}`);
}
await closeBrief();
check('마우스로 지역 표지 → 지역 상세, 미션 핀 → 그 작전 브리핑', wrong.length === 0 && clicked >= 18, `${clicked}개 클릭 ${wrong.join(' / ')}`);

// ───────── 실제 캠페인: 비행체를 마우스로 눌러 요격기 선택 창 ─────────
const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}campaign`, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await pinCampaignSeed(page, 20261223);
await startNewCampaign(page);
await page.waitForFunction(() => window.__sl.app.mode === 'base');
await page.keyboard.press('KeyG');
await page.waitForFunction(() => window.__sl.app.mode === 'command');
await checkExposed('실제 캠페인 첫날');
const ufo = await scanUntilCard(page, /비행체 탐지|사냥선 탐지/);
await clearCards(page);
await checkExposed(`실제 캠페인 비행체 탐지 (${ufo.day}일)`);
const firstContact = (await mapMarkers(page)).find((m) => m.kind === 'contact');
const contact = firstContact ? await measureFacing(page, 'contact', firstContact.id) : null;
if (contact?.at) await page.mouse.click(...contact.at);
check('마우스로 비행체를 눌러 비행체 브리핑', (await page.locator(`.focus-card.brief[data-brief="${contact?.id}"]`).count()) === 1);
await page.locator('.brief-go[data-brief-action="intercept"]').click();
check('브리핑의 요격 준비 → 요격기 선택 창', ufo.found && (await page.locator('.intercept-picker').count()) === 1, JSON.stringify(contact ?? null));
if (shotDir) await page.screenshot({ path: `${shotDir}/map-click-live.png` });

check('콘솔/페이지 오류 없음', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
process.exit(failed ? 1 : 0);
