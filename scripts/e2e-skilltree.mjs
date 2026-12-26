// 스킬 트리 화면 E2E (결정 54, 07 9.3): 실제 캠페인(campaignAdapter)을 띄워 병영 → 스킬 트리 → 능력 고르기(확인 단계),
// 병과 선택(일곱 병과) 미리보기, 귀환 결과에서 트리로 들어가기를 확인하고 1280×720·1920×1080 스크린샷을 남긴다.
// 트리 아래에는 한 계급의 두 능력이 좌우 카드로 서서 함께 움직인다. 카드나 `고르기`를 누르면 한 번 확인한 뒤 고른다.
// 사용법: node scripts/e2e-skilltree.mjs <E2E 빌드 URL> [스크린샷 폴더] [--before]
//   --before: 스킬 트리 연결 전 화면(병영 대원 상세·진급 칸)만 찍는다 (전후 비교용)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4501/invasion-response/';
const shotDir = process.argv[3];
const before = process.argv.includes('--before');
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
const sizes = [
  [1280, 720],
  [1920, 1080],
  [390, 844],
];
async function shots(name) {
  if (!shotDir) return;
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(120);
    await page.screenshot({ path: `${shotDir}/${before ? 'before' : 'after'}-${name}-${w}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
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
  Object.assign(a, { classId: 'sniper', rank: 3, xp: 400, abilities: ['sniper_marksman', 'sniper_mark'] });
  a.loadout = { ...a.loadout, gun: 'sniperRifle' };
  Object.assign(b, { classId: 'rookie', rank: 0, xp: 120, abilities: [] });
  Object.assign(d, { classId: 'assault', rank: 6, xp: 950, abilities: ['assault_close_quarters', 'assault_slug', 'assault_rapid_blast', 'assault_grit', 'assault_buckshot', 'assault_frenzy'] });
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
await page.locator(`${promo} .promo-choice[data-ability="sniper_pierce"]`).click();
const held = await page.evaluate((id) => window.__slCamp.campaign.roster.find((s) => s.id === id).abilities, sniperId);
check('진급 카드를 눌러도 아직 정해지지 않고 확인 줄이 뜬다', !held.includes('sniper_pierce') && (await page.locator(`${promo} .promo-confirm-btn`).isVisible()), JSON.stringify(held));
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
  '저격병 병장 트리: 13칸(일병 1 + 여섯 계급 × 2), 고름 2 · 안 고름 1 · 지금 고를 수 있음 2 · 잠김 8',
  t1.n === 13 && t1.chosen.length === 2 && t1.skipped.join() === 'sniper_close_guard' && t1.available.length === 2 && t1.locked === 8,
  JSON.stringify(t1),
);
check('스킬 트리: 가로 스크롤 없음 (1280)', await noHScroll());
// 고를 차례인 계급의 두 능력이 카드 두 장으로 서고, 두 장면이 함께 움직인다. 갈래마다 다섯 칸 눈금에 별 둘, 창 안에 세로 스크롤 없이 들어온다
await page.waitForFunction(() => window.__slScenes.playingAll().length === 2, null, { timeout: 5000 }).catch(() => undefined);
const pics = await page.evaluate((sel) => {
  const root = document.querySelector(sel);
  return {
    cards: [...root.querySelectorAll('.st-card')].map((c) => c.dataset.ability).join(),
    scenes: root.querySelectorAll('.st-card canvas.scene-pic').length,
    playing: window.__slScenes.playingAll().join(),
    picks: root.querySelectorAll('.st-card .st-pick').length,
    gauges: [...root.querySelectorAll('.st-line .st-gauge')].map((g) => `${g.querySelectorAll('i').length}/${g.querySelectorAll('i.star').length}/${g.querySelectorAll('i.on').length}`).join(),
    fits: root.scrollHeight <= root.clientHeight + 1 && root.getBoundingClientRect().bottom <= innerHeight,
  };
}, tree);
check(
  '견주는 카드 2장(병장의 두 능력)에 장면과 고르기 단추, 두 장면이 함께 움직임, 갈래 눈금 5칸·별 2개(처단 1개 고름), 세로 스크롤 없음',
  pics.cards === 'sniper_pierce,sniper_stagger' && pics.scenes === 2 && pics.playing === pics.cards && pics.picks === 2 && pics.gauges === '5/2/1,5/2/0' && pics.fits,
  JSON.stringify(pics),
);
// 카드: 발동·총기 궁합·바뀌는 수치·전문화 전망
const d1 = await page.evaluate((sel) => document.querySelector(`${sel} .st-card[data-ability="sniper_pierce"]`).textContent, tree);
check('카드: 발동·총기 궁합·관통 변화·전문화 전망', d1.includes('항상 켜짐') && d1.includes('총과 무관') && d1.includes('관통') && d1.includes('→') && d1.includes('이 갈래 2개째'), d1.slice(0, 200));
await shots('skilltree-pick');
// 이미 고른 계급의 칸을 누르면 그 계급의 두 능력을 견준다 (고르기 단추 없음). 일병은 한 장
await page.locator(`${tree} .st-cell[data-ability="sniper_close_guard"]`).click();
const past = await page.evaluate((sel) => ({ cards: [...document.querySelectorAll(`${sel} .st-card`)].map((c) => `${c.dataset.ability}:${c.classList.contains('st-chosen') ? 'chosen' : c.classList.contains('st-skipped') ? 'skipped' : '?'}`).join(), picks: document.querySelectorAll(`${sel} .st-pick`).length }), tree);
check('고른 계급: 고른 쪽과 안 고른 쪽이 나란히, 고르기 단추 없음', past.cards === 'sniper_mark:chosen,sniper_close_guard:skipped' && past.picks === 0, JSON.stringify(past));
await page.locator(`${tree} .st-cell[data-ability="sniper_marksman"]`).click();
check('일병: 카드 한 장', (await page.locator(`${tree} .st-card`).count()) === 1);
await page.locator(`${tree} .st-cell[data-ability="sniper_pierce"]`).click();
// 고르기: 확인 단계 → 확정. 단추를 눌러도, 카드를 눌러도 한 번 묻는다
await page.locator(`${tree} .st-card[data-ability="sniper_pierce"] .st-pick`).click();
check('고르기 전 확인 단계 (되돌릴 수 없음을 알림)', (await page.locator(`${tree} .st-confirm`).isVisible()) && (await page.locator(`${tree} .st-warn`).textContent()).includes('되돌릴 수 없습니다'));
await shots('skilltree-confirm');
await page.keyboard.press('Escape');
check('Esc 는 확인만 취소', (await page.locator(tree).isVisible()) && !(await page.locator(`${tree} .st-confirm`).isVisible()));
await page.locator(`${tree} .st-card[data-ability="sniper_stagger"] .st-effect`).click();
check('카드를 눌러도 확인 단계 (누른 카드 쪽)', (await page.locator(`${tree} .st-card[data-ability="sniper_stagger"] .st-confirm`).isVisible()));
await page.locator(`${tree} .st-card[data-ability="sniper_pierce"] .st-effect`).click();
await page.locator(`${tree} .st-card[data-ability="sniper_pierce"] .st-confirm`).click();
const after1 = await page.evaluate((id) => window.__slCamp.campaign.roster.find((s) => s.id === id).abilities, sniperId);
check('확정 → 메타 chooseAbility (능력 추가)', after1.includes('sniper_pierce') && !after1.includes('sniper_stagger'), JSON.stringify(after1));
const t2 = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .st-cell.st-available`)].length, tree);
check('고른 뒤 트리 갱신 (더 고를 계급 없음)', t2 === 0);
await page.keyboard.press('Escape');
check('Esc 로 닫힘', !(await page.locator('.skilltree-overlay:not(.hidden)').isVisible()));

// 총기 궁합 경고: 돌격병 대위 트리에서 산탄총 능력은 잘 맞음
await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${assaultId}"]`).click();
await page.locator('.base-screen:not(.hidden) .open-skilltree').click();
await page.locator(`${tree} .st-cell[data-ability="assault_buckshot"]`).click();
const fit = await page.evaluate((sel) => document.querySelector(`${sel} .st-card[data-ability="assault_buckshot"] .st-fit`).className, tree);
check('돌격병 대구경 산탄: 펌프 산탄총과 잘 맞음', fit.includes('st-fit-good'), fit);
await shots('skilltree-assault');
await page.keyboard.press('Escape');

// ---------- 병과 선택 미리보기 ----------
await page.locator(`.base-screen:not(.hidden) .soldier-row[data-soldier="${rookieId}"]`).click();
const classes = await page.evaluate(() => {
  const box = document.querySelector('.base-screen:not(.hidden) .class-choice');
  return { cards: [...box.querySelectorAll('.class-card')].map((c) => c.dataset.class).join(), scenes: box.querySelectorAll('.class-card canvas.scene-pic').length, wide: box.scrollWidth <= box.clientWidth + 1 };
});
check('병과 선택: 일곱 병과 카드에 일병 행동 장면, 옆으로 넘치지 않음', classes.cards === 'assault,infantry,rocketeer,heavy,sniper,support,engineer' && classes.scenes === 7 && classes.wide, JSON.stringify(classes));
await shots('barracks-class-choice');
// 병과 카드를 누르면 마지막 칸에 두 갈래와 미리보기, 확정이 나온다
await page.locator('.base-screen:not(.hidden) .class-card[data-class="heavy"]').click();
check('병과 카드 → 확인 칸 (두 갈래, 확정 단추)', (await page.locator('.base-screen:not(.hidden) .class-confirm .class-line').count()) === 2 && (await page.locator('.base-screen:not(.hidden) .class-confirm-btn').isVisible()));
await shots('barracks-class-confirm');
await page.locator('.base-screen:not(.hidden) .class-preview-tree[data-class="heavy"]').click();
await page.waitForSelector(tree);
const pv = await page.evaluate((sel) => ({
  title: document.querySelector(`${sel} h2`).textContent,
  locked: document.querySelectorAll(`${sel} .st-cell.st-locked`).length,
  pick: document.querySelectorAll(`${sel} .st-pick`).length,
}), tree);
check('병과 선택 미리보기: 기관총병 트리, 모두 잠김, 고르기 버튼 없음', pv.title.includes('기관총병') && pv.locked === 13 && pv.pick === 0, JSON.stringify(pv));
await shots('skilltree-preview');
await page.keyboard.press('Escape');
await page.locator('.base-screen:not(.hidden) .class-cancel').click();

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
const rtTree = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .st-cell.st-available`)].map((c) => c.dataset.ability), tree);
check(
  '재훈련 → 고른 능력을 모두 비움(일병 능력만 남음), 비용 50, 상병 칸 다시 고를 수 있음',
  rt.abilities.join() === 'assault_close_quarters' && sample0 - rt.sample === 50 && rtTree.join() === 'assault_slug,assault_counter',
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
const db = await page.evaluate((sel) => document.querySelectorAll(`${sel} .st-cell.st-available`).length, tree);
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
