// 연구·건설 그림 E2E (결정 68): 연구가 많이 열린 캠페인을 꾸며 연구실 목록 그림·고른 연구의 큰 그림·실루엣·보고서,
// 본부 알림의 연구 완료 그림(시설 화면·지구본), 지구본 연구 완료 카드, 시설 건설 목록 그림을 1366×768 과 1920×1080 에서 확인하고 찍는다.
// 사용법: node scripts/e2e-research-art.mjs <E2E 빌드 URL> [스크린샷 폴더] [접두어(before|after)]
//   접두어가 before 면 그림이 없던 빌드를 같은 상태로 찍기만 하고 검사는 건너뛴다.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:4631/invasion-response/';
const dir = process.argv[3];
const prefix = process.argv[4] ?? 'after';
const checking = prefix !== 'before';
if (dir) mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let failed = 0;
const errors = [];
const check = (name, ok, detail = '') => {
  if (!checking) return;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

/** 연구가 여러 갈래로 열린 중반 캠페인 (저장하지 않는다) */
const midCampaign = () => {
  const h = window.__slCamp;
  const c = h.campaign;
  Object.assign(c.materials, { sample: 200, alloy: 30, core: 1 });
  Object.assign(c.stores, { fragment: 25, rare: 2, 'specimen:brute': 1, 'specimen:spitter': 2, 'specimen:repair_drone': 1, 'captive:spitter': 1, 'craft:ufo-nav': 1, 'artifact:crash-core': 1 });
  c.research.done.push('autopsy:chaser', 'story:signal-analysis', 'analysis:alloy', 'equipment:stun-device');
  c.encountered = ['chaser', 'runner', 'brute', 'spitter'];
  h.refresh();
};

for (const [w, h] of [
  [1366, 768],
  [1920, 1080],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  const drawn = () => page.waitForFunction(() => [...document.querySelectorAll('canvas[data-art]')].every((c) => c.dataset.ready === '1' || c.getClientRects().length === 0), null, { timeout: 20000 });
  const shot = async (n) => {
    await drawn();
    if (!dir) return;
    await page.waitForTimeout(450); // 등장 움직임이 끝난 뒤
    await page.screenshot({ path: `${dir}/${prefix}-${n}-${w}.png` });
  };
  const lab = '.base-screen:not(.hidden)';
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => document.fonts.ready);

  // ---------- 연구실 ----------
  await page.evaluate(() => window.__sl.baseCampaign());
  await page.waitForSelector(lab);
  await page.evaluate(midCampaign);
  await page.click(`${lab} .nav-item[data-tab="lab"]`);
  await shot('lab');
  const rows = await page.evaluate(() => {
    const seen = (n) => n.getClientRects().length > 0;
    const main = document.querySelector('.base-screen:not(.hidden) .base-main');
    const right = main.getBoundingClientRect().right;
    const list = [...main.querySelectorAll('.research-row')];
    const blank = (c) => !c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
    const hero = main.querySelector('.research-detail .art-hero')?.getBoundingClientRect();
    return {
      n: list.length,
      noPic: list.filter((r) => !r.querySelector(':scope > canvas[data-art]')).map((r) => r.dataset.research),
      blank: [...main.querySelectorAll('canvas[data-art]')].filter((c) => seen(c) && blank(c)).map((c) => c.dataset.art),
      overflow: main.scrollWidth - main.clientWidth,
      wide: [...main.querySelectorAll('*')].filter((n) => seen(n) && n.getBoundingClientRect().right > right + 1).length,
      small: [...main.querySelectorAll('.lab *')].filter((n) => seen(n) && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(n).fontSize) < 12).length,
      cut: [...main.querySelectorAll('.research-row strong')].filter((n) => seen(n) && n.scrollWidth > n.clientWidth + 1).length,
      hero: hero ? { w: Math.round(hero.width), h: Math.round(hero.height), inView: hero.bottom <= innerHeight } : null,
      startIn: (main.querySelector('.research-start')?.getBoundingClientRect().bottom ?? 1e9) <= innerHeight,
      primary: [...main.querySelectorAll('.ui-btn.primary')].filter(seen).length,
    };
  });
  check(`${w} 연구 줄마다 그림`, rows.n > 8 && rows.noPic?.length === 0 && rows.blank.length === 0, JSON.stringify(rows));
  check(`${w} 고른 연구의 큰 그림과 시작 단추가 첫 화면에 들어온다`, rows.startIn && rows.hero !== null && rows.hero.w >= 288 && rows.hero.inView);
  check(`${w} 가로 넘침·잘린 이름·작은 글자 없음, 강조 단추 하나`, rows.overflow <= 0 && rows.wide === 0 && rows.cut === 0 && rows.small === 0 && rows.primary === 1);

  if (checking) {
    const pick = async (id) => {
      await page.locator(`${lab} .research-row[data-research="${id}"] .research-info`).click();
      await drawn();
      return page.evaluate(() => {
        const d = document.querySelector('.base-screen:not(.hidden) .research-detail');
        return { id: d.dataset.detail, art: d.querySelector('.art-hero')?.dataset.art, text: d.textContent, pics: [...d.querySelectorAll('li canvas[data-art]')].map((c) => c.dataset.art), hidden: d.querySelector('.art-hero')?.getAttribute('aria-label') };
      });
    };
    const spit = await pick('autopsy:spitter');
    check(`${w} 줄을 누르면 큰 그림이 바뀐다 (해부)`, spit.id === 'autopsy:spitter' && spit.art.startsWith('research|autopsy:spitter') && spit.pics.some((p) => p.includes('specimen:spitter')), JSON.stringify(spit));
    await page.locator(`${lab} [data-fold="lab-locked"] summary`).click();
    const talk = await pick('interrogate:spitter');
    check(`${w} 심문 연구는 포로 그림 (격리 수용실이 없어 잠김)`, talk.art.startsWith('research|interrogate:spitter') && talk.pics.some((p) => p.includes('captive:spitter')), JSON.stringify(talk.pics));
    await shot('lab-interrogate');
    const shield = await pick('equipment:personal-shield');
    check(`${w} 잠긴 연구: 만나지 못한 적은 실루엣`, shield.text.includes('먼저 끝내야 할 연구') && shield.pics.some((p) => p.startsWith('research|autopsy:warden') && p.endsWith('|masked')), JSON.stringify(shield.pics));
    await page.evaluate(() => document.querySelector('.base-screen:not(.hidden) .research-detail').scrollIntoView({ block: 'nearest' }));
    await shot('lab-locked');
    await page.locator(`${lab} [data-fold="lab-done"] summary`).click();
    const done = await pick('analysis:alloy');
    check(`${w} 끝난 연구: 보고서와 열린 것`, done.text.includes('합금은 충격을 넓게') && done.text.includes('이 연구로 열린 것') && done.pics.length >= 3, JSON.stringify(done.pics));
    await page.locator(`${lab} .research-row[data-research="autopsy:brute"]`).focus();
    await page.keyboard.press('Enter');
    check(`${w} 키보드로도 고른다`, (await page.locator(`${lab} .research-detail`).getAttribute('data-detail')) === 'autopsy:brute');

    // ---------- 안내: 알아내는 것 · 쓰는 곳 · 다음 연구 ----------
    const guide = await page.evaluate(() => {
      const root = document.querySelector('.base-screen:not(.hidden) .lab');
      return { intro: root.querySelector('.fac-title .subtitle')?.textContent ?? '', uses: [...root.querySelectorAll('.research-opens li small')].map((n) => n.textContent) };
    });
    check(`${w} "여기서 하는 일" 한 줄과 열리는 것을 쓰는 곳`, guide.intro.startsWith('여기서 하는 일') && guide.uses.length > 0 && guide.uses.every((t) => t.includes(' · ')), JSON.stringify(guide.uses));
    await pick('analysis:alloy');
    await page.locator(`${lab} .research-next [data-link="analysis:core"]`).click();
    check(`${w} 다음에 이어지는 연구를 누르면 그 연구로`, (await page.locator(`${lab} .research-detail`).getAttribute('data-detail')) === 'analysis:core');
    // 오른쪽 칸만 내려도 끝까지 보이고, 줄을 골라도 목록 위치가 처음으로 튀지 않는다
    const scroll = await page.evaluate(async () => {
      const q = (s) => document.querySelector(`.base-screen:not(.hidden) ${s}`);
      const scroller = () => { let n = q('.lab'); while (n && !(n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY))) n = n.parentElement; return n; };
      const s0 = scroller();
      s0.scrollTop = 9999;
      const before = s0.scrollTop;
      q('.research-row[data-research="autopsy:brute"]').click();
      const side = q('.fac-side');
      return { before, after: scroller()?.scrollTop ?? 0, sideFits: side.getBoundingClientRect().height <= innerHeight };
    });
    check(`${w} 줄을 골라도 스크롤 위치 유지, 상세 칸이 화면 높이 안`, Math.abs(scroll.before - scroll.after) < 60 && scroll.sideFits, JSON.stringify(scroll));

    // ---------- 진행 중 연구 ----------
    await page.locator(`${lab} .research-start`).click();
    const active = await page.evaluate(() => {
      const row = document.querySelector('.base-screen:not(.hidden) .research-row.state-active');
      return row && { id: row.dataset.research, bar: row.querySelector('.mini-bar')?.getBoundingClientRect().height, art: row.querySelector('canvas')?.dataset.art };
    });
    check(`${w} 상세의 시작 단추 → 진행 중 줄에 그림과 진행 막대`, active?.id === 'autopsy:brute' && active.bar >= 6 && active.art.includes('autopsy:brute'), JSON.stringify(active));
    await page.evaluate(() => (document.querySelector('.base-screen:not(.hidden) .base-main').scrollTop = 0));
    await shot('lab-active');

    // ---------- 시설 화면 위 알림 (구조한 사람 때문에 병영부터 갈 때) ----------
    await page.evaluate(() => {
      const s = window.__slCamp.screen;
      s.update({ ...s.vm, notices: ['연구 완료: 외계 합금 분석'], finishedResearch: ['analysis:alloy'] });
    });
    await page.click(`${lab} .nav-item[data-tab="barracks"]`);
    await shot('barracks-notice');
    await page.click(`${lab} .notice-research`);
    check(`${w} 시설 화면의 완료 알림 그림 → 연구실 보고서`, (await page.locator(`${lab} .research-detail[data-detail="analysis:alloy"] .research-report`).count()) === 1);
  }
  await page.evaluate(() => window.__slCamp.close());

  // ---------- 시설 건설 목록 ----------
  await page.evaluate(() => window.__sl.baseBuildMock());
  await page.waitForSelector('.bb-canvas');
  const box = await page.locator('.bb-canvas').boundingBox();
  // e2e-basebuild.mjs 와 같은 칸 좌표 (지하 1층 7열)
  await page.mouse.click(box.x + ((14 + 6 * 32 + 15) * 3 * box.width) / 726, box.y + ((44 + 11) * 3 * box.width) / 726);
  await page.waitForSelector('.bb-build');
  await shot('build');
  const build = await page.evaluate(() => {
    const p = document.querySelector('.bb-panel');
    const items = [...document.querySelectorAll('.bb-build')];
    return { n: items.length, noPic: items.filter((i) => !i.querySelector('canvas[data-art^="facility|"]')).map((i) => i.dataset.facility), overflow: p.scrollWidth - p.clientWidth };
  });
  check(`${w} 건설 목록마다 시설 그림, 가로 넘침 없음`, build.n >= 8 && build.noPic.length === 0 && build.overflow <= 0, JSON.stringify(build));

  // ---------- 지구본: 본부 칸의 연구 완료 그림, 연구 완료 카드 ----------
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.commandMock());
  await page.waitForSelector('.command-screen');
  const fin = page.locator('.hq-finished[data-finished="analysis:alloy"]');
  const finArt = await fin.locator('canvas').getAttribute('data-art');
  await shot('globe-hq');
  await fin.click();
  check(`${w} 지구본 본부 칸의 완료 그림 → 연구실 보고서`, !!finArt?.includes('analysis:alloy') && (await page.evaluate(() => window.__slCommand.state.opened.at(-1))) === 'report:analysis:alloy', String(finArt));
  for (let i = 0; i < 12 && (await page.locator('.event-card.ev-researchDone').count()) === 0; i++) {
    const act = page.locator('.event-card .ev-opt').last();
    if (await act.count()) await act.click();
    await page.evaluate(() => window.__slCommand.screen.advanceBy(2000));
  }
  await shot('done-card');
  const card = await page.evaluate(() => {
    const c = document.querySelector('.event-card.ev-researchDone');
    return c && { art: c.querySelector('.art-hero')?.dataset.art, overX: c.scrollWidth - c.clientWidth, overY: c.scrollHeight - c.clientHeight, opens: c.querySelectorAll('.research-opens li').length };
  });
  check(`${w} 연구 완료 카드: 큰 그림·보고서·열린 것, 스크롤 없음`, !!card?.art && card.overX <= 2 && card.overY <= 2 && card.opens >= 3, JSON.stringify(card));
  await page.close();
}
await browser.close();
check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(failed ? `실패 ${failed}건` : checking ? '모두 통과' : '캡처 완료');
process.exit(failed ? 1 : 0);
