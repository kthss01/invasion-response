// 기지와 캠페인 화면 다듬기의 앞뒤 캡처: 꾸민 실제 캠페인으로 같은 장면을 세 크기(1024×768, 1366×768, 1920×1080)에서 찍는다.
// 장면마다 가로 스크롤과 잘린 글(말줄임이 걸린 요소)을 세어 함께 알린다.
// 사용법: node scripts/shots-base-polish.mjs <E2E 빌드 URL> <폴더> <접두어(before|after)> [장면,장면…] [폭,폭…]
//   예: npm run build:e2e && node scripts/serve.mjs dist-e2e 4881 & node scripts/shots-base-polish.mjs http://localhost:4881/invasion-response/ shots after launch,squads 1024
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { pinCampaignSeed, startNewCampaign, clearCards } from './lib/campaign.mjs';

const url = process.argv[2] ?? 'http://localhost:4881/invasion-response/';
const dir = process.argv[3] ?? 'shots';
const prefix = process.argv[4] ?? 'shot';
const only = process.argv[5] && process.argv[5] !== 'all' ? new Set(process.argv[5].split(',')) : null;
const widths = process.argv[6] ? new Set(process.argv[6].split(',').map(Number)) : null;
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const report = [];
const want = (name) => !only || only.has(name);
const base = '.base-screen:not(.hidden):not(.debrief-screen)';

/** 가로 스크롤과 말줄임이 걸린 글을 센다 (보이는 요소만) */
const audit = (page) =>
  page.evaluate(() => {
    const cut = [];
    for (const n of document.querySelectorAll('#ui *')) {
      if (n.children.length > 0 || !n.textContent?.trim()) continue;
      const cs = getComputedStyle(n);
      const clamp = cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '';
      if ((cs.textOverflow !== 'ellipsis' && !clamp) || cs.overflow === 'visible') continue;
      const r = n.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // 한 줄 말줄임은 폭으로, 여러 줄 접기는 높이로 넘쳤는지 본다
      if (n.scrollWidth > n.clientWidth + 1 || (clamp && n.scrollHeight > n.clientHeight + 1)) cut.push(`${n.className || n.tagName}: ${n.textContent.trim().slice(0, 24)}`);
    }
    return { hscroll: document.documentElement.scrollWidth > window.innerWidth + 1, cut: [...new Set(cut)].slice(0, 12) };
  });

for (const [w, h] of [
  [1024, 768],
  [1366, 768],
  [1920, 1080],
]) {
  if (widths && !widths.has(w)) continue;
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  const shot = async (name) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}/${prefix}-${name}-${w}.png` });
    const a = await audit(page);
    if (a.hscroll || a.cut.length) report.push(`${name}-${w}: ${a.hscroll ? '가로 스크롤 ' : ''}${a.cut.join(' | ')}`);
  };
  const flow = (fn, arg) => page.evaluate(([src, a]) => new Function('f', 'a', `return (${src})(f, a)`)(window.__sl.app.flow, a), [fn.toString(), arg]);
  const toBase = (tab, missionId) => flow((f, [t, m]) => f.toBase(t, [], m ?? undefined), [tab, missionId ?? null]);

  await page.goto(`${url}${url.includes('?') ? '&' : '?'}campaign`, { waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => '__sl' in window);
  await page.evaluate(() => window.__sl.imagesSettled());
  await pinCampaignSeed(page, 20261225);

  // ---------- 새 캠페인 설정 ----------
  await page.getByRole('button', { name: /새 캠페인/ }).click();
  await page.waitForFunction(() => window.__sl.app.mode === 'command' || document.querySelector('.title-screen:not(.hidden) .setup-start'));
  if (want('setup') && (await page.locator('.title-screen:not(.hidden) .setup-start').count())) await shot('setup');
  await page.getByRole('button', { name: /타이틀|뒤로|취소/ }).first().click().catch(() => {});
  await page.waitForTimeout(200);
  if ((await page.evaluate(() => window.__sl.app.mode)) !== 'command') await startNewCampaign(page);
  await clearCards(page);

  // ---------- 캠페인을 꾸민다: 병과·계급·전문화·기갑병·진급 대기·시설 ----------
  const ids = await flow((f) => {
    const c = f.campaign;
    const r = c.roster;
    Object.assign(r[0], { name: '남궁민서연', classId: 'heavy', rank: 6, xp: 1200, abilities: ['heavy_rocket_launcher', 'heavy_wide_blast', 'heavy_extra_rocket', 'heavy_corrode', 'heavy_shockwave', 'heavy_barrage'] });
    r[0].loadout = { ...r[0].loadout, gun: 'hmg' };
    Object.assign(r[1], { classId: 'sniper', rank: 6, xp: 1200, abilities: ['sniper_marksman', 'sniper_pierce', 'sniper_steady_hand', 'sniper_priority', 'sniper_execute', 'sniper_finisher'] });
    r[1].loadout = { ...r[1].loadout, gun: 'sniperRifle' };
    Object.assign(r[2], { classId: 'support', rank: 5, xp: 900, abilities: ['support_medic_kit', 'support_field_command', 'support_combat_stim', 'support_target_share', 'support_ammo_share', 'support_morale'] });
    Object.assign(r[3], { classId: 'assault', rank: 4, xp: 500, abilities: ['assault_close_quarters', 'assault_breach_fire', 'assault_dash'] });
    r[3].loadout = { ...r[3].loadout, gun: 'pumpShotgun' };
    if (r[4]) {
      Object.assign(r[4], { classId: 'heavy', rank: 3, xp: 400, abilities: ['heavy_rocket_launcher', 'heavy_spin_up', 'heavy_pinning_fire'], enhance: { mech: { suit: 3, picks: ['mech_charge_punch'], weaponTier: 'pulse' } } });
      r[4].loadout = { ...r[4].loadout, gun: 'hmg' };
    }
    c.research.done.push('analysis:gel', 'analysis:mech-frame', 'armor:alloy', 'tier:laser', 'tier:pulse');
    Object.assign(c.materials, { sample: 900, alloy: 600, core: 20 });
    c.stores.gel = 200;
    let col = 2;
    for (const facility of ['mech-lab', 'officer-school']) {
      if (c.base.cells.some((x) => x.facility === facility)) continue;
      const cell = c.base.cells.find((x) => x.floor === 2 && x.col >= col && !x.facility);
      if (!cell) continue;
      Object.assign(cell, { excavated: true, facility });
      col = cell.col + 1;
    }
    // 여섯 자리 분대: 다섯이 나가고 한 명은 다쳐서 쉰다 (빈자리 안내가 보인다)
    c.squadSize = 6;
    if (c.squads[0]) Object.assign(c.squads[0], { name: '강철 번개 분대', memberIds: r.slice(0, 6).map((x) => x.id) });
    if (r[5]) Object.assign(r[5], { status: 'wounded', woundMissions: 2 });
    return { mech: r[4]?.id ?? null, master: r[1].id, pending: r[3].id, mission: c.missions.find((m) => !m.story && m.origin !== 'rescue')?.id ?? c.missions[0].id };
  });

  // ---------- 기지의 각 메뉴 ----------
  for (const tab of ['hub', 'barracks', 'training', 'engineering', 'squads']) {
    if (!want(tab)) continue;
    await toBase(tab);
    await page.waitForSelector(base);
    await shot(tab);
    if (tab === 'barracks') {
      await page.locator(`${base} .soldier-row[data-soldier="${ids.master}"]`).click();
      await shot('barracks-master');
      await page.locator(`${base} .soldier-row[data-soldier="${ids.pending}"]`).click();
      await shot('barracks-pending');
    }
    if (tab === 'training') {
      await page.evaluate(() => document.querySelector('.base-screen:not(.hidden) .base-main, .base-screen:not(.hidden) .tab-body')?.scrollTo(0, 99999));
      await page.mouse.wheel(0, 3000);
      await shot('training-bottom');
      // 아직 늘리지 않은 분대: 확장 칸에 조건·비용·단추가 다 나온다
      await flow((f) => ((f.campaign.squadSize = 4), f.toBase('training', [])));
      await shot('training-open');
      await flow((f) => ((f.campaign.squadSize = 6), f.toBase('training', [])));
    }
  }
  if (want('launch')) {
    await toBase('launch', ids.mission);
    await page.waitForSelector(`${base} .launch-go`);
    await shot('launch');
  }
  if (want('skilltree')) {
    await toBase('barracks');
    await page.locator(`${base} .soldier-row[data-soldier="${ids.master}"]`).click();
    await page.locator(`${base} .soldier-detail .open-skilltree, ${base} .open-skilltree`).first().click();
    await page.waitForTimeout(700);
    await shot('skilltree');
    await page.keyboard.press('Escape');
  }
  if (want('mech') && ids.mech) {
    await toBase('engineering');
    await page.locator(`${base} .eng-tab[data-eng="mech"], ${base} [data-eng="mech"]`).first().click().catch(() => {});
    await shot('mech');
  }
  if (want('basebuild')) {
    await toBase('hub');
    await page.evaluate(() => window.__sl.baseBuildMock());
    await page.waitForSelector('.basebuild-screen:not(.hidden)');
    await shot('basebuild');
    await page.evaluate(() => window.__slBaseBuild.close());
  }
  // ---------- 지휘소: 테러·추락지·잔해 카드와 회수 작전 브리핑 ----------
  if (want('cards') || want('briefs')) {
    await flow((f) => {
      const c = f.campaign;
      const hour = (c.day - 1) * 24 + 8;
      const tmpl = c.missions.find((m) => !m.story && m.origin !== 'rescue') ?? c.missions[0];
      const regionId = c.strategy.hqRegion;
      const mk = (o) => c.missions.push({ ...structuredClone(tmpl), story: false, regionId, expiresAtHour: hour + 30, ...o });
      mk({ id: 'shot_terror', kind: 'eliminate', origin: 'terror', title: '테러 진압 — 아시아·태평양', difficulty: 3 });
      mk({ id: 'shot_crash', kind: 'recover', origin: 'crash', title: '추락지 회수 — 전함', region: '추락 지점', ufoClass: 'warship', salvageFrac: 0.8, rewards: { alloy: 30 } });
      mk({ id: 'shot_debris', kind: 'recover', origin: 'debris', title: '잔해 지대 — 전함', region: '잔해 낙하 지대', ufoClass: 'warship', rewards: { alloy: 45 } });
      const acts = (id) => [{ id: 'openMission', label: '작전실로' }, { id: 'launchMission', label: '출격 준비', targetId: id }, { id: 'dismiss', label: '나중에' }];
      f.clock.alerts = [
        { id: 'shot-a1', type: 'terror', title: '테러 공격 — 아시아·태평양', body: ['실패해도 이 지역은 협약을 떠난다.'], regionId, targetId: 'shot_terror', actions: acts('shot_terror') },
        { id: 'shot-a2', type: 'crashSite', title: '비행체 격추 — 추락지 확인', body: ['추락지 회수 — 전함', '회수 작전을 작전실에서 고를 수 있다.', '요격기 1호 귀환 · 정비 2일'], regionId, targetId: 'shot_crash', actions: acts('shot_crash') },
        { id: 'shot-a3', type: 'debrisSite', title: '비행체 공중 폭파 — 잔해 지대 확인', body: ['잔해 지대 — 전함', '흩어진 조각을 거두는 작전을 작전실에서 고를 수 있다. 추락지보다 합금은 많고 부품은 적다.', '요격기 1호 귀환 · 정비 2일'], regionId, targetId: 'shot_debris', actions: acts('shot_debris') },
      ];
      f.toCommand();
    });
    for (const name of ['terror', 'crash', 'debris']) {
      await page.waitForSelector('.command-screen:not(.hidden) .event-card');
      await page.waitForTimeout(3200); // 지구본이 먼저 보여 준 뒤 카드가 선다
      if (want('cards')) await shot(`card-${name}`);
      const before = await flow((f) => f.clock.alerts[0]?.id ?? null);
      await page.locator('.command-screen .event-card .ev-opt').last().click();
      await page.waitForFunction((id) => window.__sl.app.flow.clock.alerts[0]?.id !== id, before);
    }
    await clearCards(page);
    if (want('briefs')) {
      for (const name of ['crash', 'debris']) {
        await flow((f, id) => f.command.focus({ type: 'mission', id }), `shot_${name}`);
        await page.waitForSelector('.command-screen .focus-card.brief');
        await page.waitForTimeout(1200); // 지구본이 돌아 멈춘 뒤
        await shot(`brief-${name}`);
      }
      await flow((f) => f.command.focus(null));
    }
    await flow((f) => void (f.campaign.missions = f.campaign.missions.filter((m) => !m.id.startsWith('shot_'))));
  }
  // ---------- 귀환 결과 (꾸민 상황) ----------
  if (only === null || [...only].some((x) => x.startsWith('debrief'))) await toBase('hub');
  for (const id of ['full', 'debris', 'crash', 'all-back', 'wiped']) {
    if (!want('debrief') && !want(`debrief-${id}`)) continue;
    await page.evaluate((v) => window.__sl.debriefPreview(v), id);
    await page.waitForSelector('.debrief-screen:not(.hidden)');
    await page.waitForTimeout(2600); // 도장과 더미 연출이 끝난 뒤
    await shot(`debrief-${id}`);
    await page.evaluate(() => window.__slDebrief.screen.hide());
  }
  // ---------- 실제 작전을 다녀온 귀환 결과: 밤 현장 그림이 배경으로 깔린다 ----------
  if (want('debrief-night')) {
    await flow((f) => {
      const c = f.campaign;
      const tmpl = c.missions.find((m) => !m.story && m.origin !== 'rescue') ?? c.missions[0];
      // 북미 서부는 캠페인 시각 08시에 현지 자정쯤이다
      c.missions.push({ ...structuredClone(tmpl), id: 'shot_night', story: false, kind: 'recover', origin: 'crash', title: '추락지 회수 — 전함', region: '추락 지점', regionId: 'na-west', ufoClass: 'warship', salvageFrac: 0.8, rewards: { alloy: 30 }, expiresAtHour: (c.day - 1) * 24 + 60 });
      f.toBase('launch', [], 'shot_night');
    });
    await page.locator(`${base} .launch-go`).click();
    await page.waitForFunction(() => window.__sl.app.mode === 'run');
    // 조각 줍기가 한 번에 끝나지 않을 때가 있어 몇 번 더 시킨다
    let done = await page.evaluate(() => window.__sl.completeObjective());
    for (let i = 0; i < 5 && !done.ok; i++) {
      await page.waitForTimeout(500);
      done = await page.evaluate(() => window.__sl.completeObjective());
    }
    if (done.ok) {
      await page.evaluate(() => (window.__sl.tank(), window.__sl.toExtraction()));
      await page.waitForFunction(() => window.__sl.app.mode === 'debrief');
      await page.waitForSelector('.dbs-back [data-ready]').catch(() => {});
      await page.waitForTimeout(2600);
      await shot('debrief-night');
    } else report.push(`debrief-night-${w}: 목표를 달성하지 못했다 ${JSON.stringify(done)}`);
  }
  await ctx.close();
}

await browser.close();
console.log(report.length ? report.join('\n') : '가로 스크롤과 잘린 글 없음');
if (errors.length) console.log('오류:\n' + [...new Set(errors)].join('\n'));
