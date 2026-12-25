// 스킬 트리 화면 E2E (결정 54, 07 9.3): 실제 캠페인(campaignAdapter)을 띄워 병영 → 스킬 트리 → 능력 고르기(확인 단계),
// 병과 선택 미리보기, 귀환 결과에서 트리로 들어가기를 확인하고 1366×768·1920×1080 스크린샷을 남긴다.
// 사용법: node scripts/e2e-skilltree.mjs <E2E 빌드 URL> [스크린샷 폴더] [--before]
//   --before: 스킬 트리 연결 전 화면(병영 대원 상세·진급 칸)만 찍는다 (전후 비교용)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4501/invasion-response/';
const shotDir = process.argv[3];
const before = process.argv.includes('--before');
if (shotDir) mkdirSync(shotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const sizes = [
  [1366, 768],
  [1920, 1080],
];
async function shots(name) {
  if (!shotDir) return;
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(120);
    await page.screenshot({ path: `${shotDir}/${before ? 'before' : 'after'}-${name}-${w}.png` });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}
/** 화면 전체 가로 스크롤이 없는가 */
const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
await page.evaluate(() => window.__sl.imagesSettled());
await page.evaluate(() => window.__sl.baseCampaign(2026));
await page.waitForSelector('.base-screen:not(.hidden)');

// 명단 꾸미기: 0번 저격병 병장(3계급 고를 차례), 1번 신병 병과 선택 대기, 2번 돌격병 대위(모두 고름)
await page.evaluate(() => {
  const c = window.__slCamp.campaign;
  const [a, b, d] = c.roster;
  Object.assign(a, { classId: 'sniper', rank: 3, xp: 400, abilities: ['sniper_marksman', 'sniper_pierce'] });
  a.loadout = { ...a.loadout, gun: 'sniperRifle' };
  Object.assign(b, { classId: 'rookie', rank: 0, xp: 120, abilities: [] });
  Object.assign(d, { classId: 'assault', rank: 6, xp: 950, abilities: ['assault_close_quarters', 'assault_breach_fire', 'assault_grit', 'assault_buckshot', 'assault_counter', 'assault_frenzy'] });
  d.loadout = { ...d.loadout, gun: 'pumpShotgun' };
  c.materials.sample += 100;
});
// 꾸민 캠페인으로 화면을 다시 그린다
await page.keyboard.press('3');
await page.evaluate(() => window.__slCamp.refresh());
check('꾸민 명단 반영', (await page.evaluate(() => window.__slCamp.errors.length)) === 0, JSON.stringify(await page.evaluate(() => window.__slCamp.errors)));
const sniperId = await page.evaluate(() => window.__slCamp.campaign.roster[0].id);
const rookieId = await page.evaluate(() => window.__slCamp.campaign.roster[1].id);
const assaultId = await page.evaluate(() => window.__slCamp.campaign.roster[2].id);
await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${sniperId}"]`).click();
await shots('barracks-sniper');

if (before) {
  await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${rookieId}"]`).click();
  await shots('barracks-class-choice');
  console.log(errors.length ? errors.join('\n') : '오류 없음');
  await browser.close();
  process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
}

// ---------- 병영의 진급 띠: 큰 장면 두 장, 누르면 바로 정하지 않고 확인을 거친다 ----------
const promo = '.base-screen:not(.hidden) .promotion';
const band = await page.evaluate((sel) => {
  const root = document.querySelector(sel);
  return { cards: root?.querySelectorAll('.promo-choice').length, scenes: root?.querySelectorAll('.promo-choice canvas.scene-pic:not([data-missing])').length, confirm: root?.querySelector('.promo-confirm')?.hidden };
}, promo);
check('진급 띠: 능력 카드 2장에 장면, 확인 줄은 숨김', band.cards === 2 && band.scenes === 2 && band.confirm === true, JSON.stringify(band));
await page.locator(`${promo} .promo-choice[data-ability="sniper_far_sight"]`).click();
const held = await page.evaluate((id) => window.__slCamp.campaign.roster.find((s) => s.id === id).abilities, sniperId);
check('진급 카드를 눌러도 아직 정해지지 않고 확인 줄이 뜬다', !held.includes('sniper_far_sight') && (await page.locator(`${promo} .promo-confirm-btn`).isVisible()), JSON.stringify(held));
await page.locator(`${promo} .promo-cancel`).click();
check('진급 확인 취소', !(await page.locator(`${promo} .promo-confirm-btn`).isVisible()));

// ---------- 병영 → 스킬 트리 ----------
const tree = '.skilltree-overlay:not(.hidden) .skilltree';
await page.locator('.base-screen:not(.hidden) .open-skilltree').click();
await page.waitForSelector(tree);
const t1 = await page.evaluate((sel) => {
  const root = document.querySelector(sel);
  const cells = [...root.querySelectorAll('.st-cell')];
  const by = (s) => cells.filter((c) => c.classList.contains(`st-${s}`)).map((c) => c.dataset.ability);
  return { n: cells.length, chosen: by('chosen'), skipped: by('skipped'), available: by('available'), locked: by('locked').length };
}, tree);
check(
  '저격병 병장 트리: 12칸, 고름 2 · 안 고름 1 · 지금 고를 수 있음 2 · 잠김 7',
  t1.n === 12 && t1.chosen.length === 2 && t1.skipped.join() === 'sniper_stagger' && t1.available.length === 2 && t1.locked === 7,
  JSON.stringify(t1),
);
check('스킬 트리: 가로 스크롤 없음 (1366)', await noHScroll());
// 칸마다 장면이 있고(18 문서 7절), 갈래마다 다섯 칸 눈금에 별 둘, 창 안에 세로 스크롤 없이 들어온다
const pics = await page.evaluate((sel) => {
  const root = document.querySelector(sel);
  return {
    scenes: root.querySelectorAll('.st-cell canvas.scene-pic:not([data-missing])').length,
    gauges: [...root.querySelectorAll('.st-line .st-gauge')].map((g) => `${g.querySelectorAll('i').length}/${g.querySelectorAll('i.star').length}/${g.querySelectorAll('i.on').length}`).join(),
    fits: root.scrollHeight <= root.clientHeight + 1 && root.getBoundingClientRect().bottom <= innerHeight,
  };
}, tree);
check('트리 칸 12장 모두 장면, 갈래 눈금 5칸·별 2개(한 발 처치 1개 고름), 세로 스크롤 없음', pics.scenes === 12 && pics.gauges === '5/2/1,5/2/0' && pics.fits, JSON.stringify(pics));
// 지금 고를 수 있는 칸 상세: 발동·총기 궁합·바뀌는 수치
await page.locator(`${tree} .st-cell[data-ability="sniper_far_sight"]`).click();
const d1 = await page.evaluate((sel) => document.querySelector(`${sel} .st-detail`).textContent, tree);
check('상세: 발동·총기 궁합·사거리 변화', d1.includes('항상 켜짐') && d1.includes('총과 무관') && d1.includes('사거리') && d1.includes('→'), d1.slice(0, 160));
await shots('skilltree-pick');
// 고르기: 확인 단계 → 확정
await page.locator(`${tree} .st-pick`).click();
check('고르기 전 확인 단계', await page.locator(`${tree} .st-confirm`).isVisible());
await shots('skilltree-confirm');
await page.keyboard.press('Escape');
check('Esc 는 확인만 취소', (await page.locator(tree).isVisible()) && !(await page.locator(`${tree} .st-confirm`).isVisible()));
await page.locator(`${tree} .st-pick`).click();
await page.locator(`${tree} .st-confirm`).click();
const after1 = await page.evaluate((id) => window.__slCamp.campaign.roster.find((s) => s.id === id).abilities, sniperId);
check('확정 → 메타 chooseAbility (능력 추가)', after1.includes('sniper_far_sight'), JSON.stringify(after1));
const t2 = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .st-available`)].length, tree);
check('고른 뒤 트리 갱신 (더 고를 계급 없음)', t2 === 0);
await page.keyboard.press('Escape');
check('Esc 로 닫힘', !(await page.locator('.skilltree-overlay:not(.hidden)').isVisible()));

// 총기 궁합 경고: 돌격병 대위 트리에서 산탄총 능력은 잘 맞음
await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${assaultId}"]`).click();
await page.locator('.base-screen:not(.hidden) .open-skilltree').click();
await page.locator(`${tree} .st-cell[data-ability="assault_buckshot"]`).click();
const fit = await page.evaluate((sel) => document.querySelector(`${sel} .st-fit`).className, tree);
check('돌격병 대구경 산탄: 펌프 산탄총과 잘 맞음', fit.includes('st-fit-good'), fit);
await shots('skilltree-assault');
await page.keyboard.press('Escape');

// ---------- 병과 선택 미리보기 ----------
await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${rookieId}"]`).click();
await shots('barracks-class-choice');
await page.locator('.base-screen:not(.hidden) .class-preview-tree[data-class="heavy"]').click();
await page.waitForSelector(tree);
const pv = await page.evaluate((sel) => ({
  title: document.querySelector(`${sel} h2`).textContent,
  locked: document.querySelectorAll(`${sel} .st-locked`).length,
  pick: document.querySelectorAll(`${sel} .st-pick`).length,
}), tree);
check('병과 선택 미리보기: 중화기병 트리, 모두 잠김, 고르기 버튼 없음', pv.title.includes('중화기병') && pv.locked === 12 && pv.pick === 0, JSON.stringify(pv));
await shots('skilltree-preview');
await page.keyboard.press('Escape');

// ---------- 능력 재훈련 (결정 54, 07 11절 4) ----------
// 과정 미이수: 안내만 보인다
await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${assaultId}"]`).click();
await page.locator('.base-screen:not(.hidden) .open-skilltree').click();
check('재훈련 과정 미이수: 안내만, 버튼 없음', (await page.locator(`${tree} .st-retrain-note`).isVisible()) && (await page.locator(`${tree} .st-retrain-ask`).count()) === 0);
await page.keyboard.press('Escape');
// 장교 훈련 시설을 꾸며 넣고 훈련소에서 과정 이수
await page.evaluate(() => {
  const c = window.__slCamp.campaign;
  const cell = c.base.cells.find((x) => x.facility && x.facility !== 'lift');
  cell.facility = 'officer-school';
  c.materials.sample += 300;
  c.materials.alloy += 100;
});
// 꾸민 캠페인으로 화면을 다시 그린다
await page.keyboard.press('3');
await page.evaluate(() => window.__slCamp.refresh());
await page.keyboard.press('6');
await page.locator('.base-screen:not(.hidden) [data-training="training_retrain"] .training-buy').click();
check('훈련소: 전술 재훈련 과정 이수', await page.evaluate(() => window.__slCamp.campaign.training.includes('training_retrain')), JSON.stringify(await page.evaluate(() => window.__slCamp.errors)));
await page.keyboard.press('3');
await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${assaultId}"]`).click();
await page.locator('.base-screen:not(.hidden) .open-skilltree').click();
await shots('skilltree-retrain');
const sample0 = await page.evaluate(() => window.__slCamp.campaign.materials.sample);
await page.locator(`${tree} .st-retrain-ask`).click();
check('재훈련 확인 단계', await page.locator(`${tree} .st-retrain-confirm`).isVisible());
await shots('skilltree-retrain-confirm');
await page.keyboard.press('Escape');
check('Esc 는 재훈련 확인만 취소', (await page.locator(tree).isVisible()) && !(await page.locator(`${tree} .st-retrain-confirm`).isVisible()));
await page.locator(`${tree} .st-retrain-ask`).click();
await page.locator(`${tree} .st-retrain-confirm`).click();
const rt = await page.evaluate((id) => {
  const c = window.__slCamp.campaign;
  return { abilities: c.roster.find((s) => s.id === id).abilities, sample: c.materials.sample };
}, assaultId);
const rtTree = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .st-available`)].map((c) => c.dataset.ability), tree);
check(
  '재훈련 → 2~6계급 비움(일병 능력만 남음), 비용 50, 상병 칸 다시 고를 수 있음',
  rt.abilities.join() === 'assault_close_quarters' && sample0 - rt.sample === 50 && rtTree.join() === 'assault_breach_fire,assault_quick_recover',
  JSON.stringify({ rt, rtTree, sample0 }),
);
await shots('skilltree-after-retrain');
await page.keyboard.press('Escape');

// ---------- 귀환 결과 → 스킬 트리 ----------
await page.evaluate(() => window.__slCamp.close());
await page.evaluate(() => window.__sl.skillTreeDebriefPreview());
await page.waitForSelector('.debrief-screen:not(.hidden) .debrief-skilltree');
await shots('debrief');
await page.locator('.debrief-screen:not(.hidden) .debrief-skilltree').first().click();
await page.waitForSelector(tree);
const db = await page.evaluate((sel) => document.querySelectorAll(`${sel} .st-available`).length, tree);
check('귀환 결과에서 스킬 트리로 (고를 수 있는 칸 있음)', db === 2, String(db));
check('귀환 결과 → 트리: 가로 스크롤 없음', await noHScroll());
await shots('debrief-tree');
// 좁은 화면 (1024×768): 트리 안팎 모두 가로 스크롤 없음
await page.setViewportSize({ width: 1024, height: 768 });
await page.waitForTimeout(120);
const narrow = await page.evaluate(() => {
  const t = document.querySelector('.skilltree');
  return { doc: document.documentElement.scrollWidth, win: innerWidth, tree: t.scrollWidth, treeW: t.clientWidth };
});
check('1024×768: 가로 스크롤 없음', narrow.doc <= narrow.win + 1 && narrow.tree <= narrow.treeW + 1, JSON.stringify(narrow));
if (shotDir) await page.screenshot({ path: `${shotDir}/after-debrief-tree-1024.png` });

console.log(errors.length ? errors.join('\n') : '오류 없음');
await browser.close();
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
