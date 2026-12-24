// 실시간 전체 런 검증: e2e 빌드를 열고 키보드 입력만으로 6분 런을 끝까지 플레이한다.
// 상태는 읽기만 하고(검증 훅 sense/snapshot), 조작은 실제 키 입력으로 한다. 시간 조작 없음.
// 사용법: node scripts/fullrun.mjs <e2e 빌드 URL> [스크린샷 폴더] [--campaign]
//   기본은 예전 단독 런이라 캠페인 규칙(content/campaignRules.ts)을 거치지 않는다.
//   --campaign: 새 캠페인의 첫 스토리 작전을 화면으로 출격해 수송기로 돌아와 귀환 보고가 뜰 때까지 한다. 켜진 캠페인 규칙이 그대로 걸린다.
import { chromium } from 'playwright-core';
import { pinCampaignSeed, startNewCampaign } from './lib/campaign.mjs';

const campaign = process.argv.includes('--campaign');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const base = args[0] ?? 'http://localhost:4174/survivors-lab/';
const url = campaign ? `${base}${base.includes('?') ? '&' : '?'}campaign` : base;
const shotDir = args[1];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => '__sl' in window);
if (campaign) {
  await pinCampaignSeed(page, Number(process.env.SL_SEED ?? 20261224));
  await startNewCampaign(page);
  await page.keyboard.press('KeyG');
  await page.waitForFunction(() => window.__sl.app.mode === 'command');
  await page.locator('.sc-btn[data-shortcut="ops"]').click();
  await page.locator('.mission-card.story').first().click();
  await page.getByRole('button', { name: '출격 준비로' }).last().click();
  await page.locator('.launch-go').click();
  await page.waitForFunction(() => window.__sl.app.mode === 'run');
  await page.evaluate(() => void (window.__run = window.__sl.app.state)); // 귀환 보고로 넘어가면 app.state 가 비므로 잡아 둔다
  console.log('규칙', JSON.stringify(await page.evaluate(() => ({ ...window.__sl.campaignRules, 전술: !!window.__sl.app.state.shift, 칸: window.__sl.app.state.squad.map((m) => (m.cells ? m.maxHp : null)) }))));
} else await page.keyboard.press('Enter');
await page.evaluate(() => window.__sl.startMetrics());

const held = new Set();
async function setKeys(keys) {
  for (const k of held) if (!keys.includes(k)) {
    await page.keyboard.up(k);
    held.delete(k);
  }
  for (const k of keys) if (!held.has(k)) {
    await page.keyboard.down(k);
    held.add(k);
  }
}

const started = Date.now();
let levelUps = 0;
let lastLog = 0;
const heapSamples = [];
while (Date.now() - started < 400_000) {
  const s = await page.evaluate(() => window.__sl.sense());
  if (!s || s.mode === 'result' || s.mode === 'debrief') break;
  if (s.phase === 'levelup') {
    await setKeys([]);
    await page.waitForTimeout(250);
    await page.keyboard.press(['Digit1', 'Digit2', 'Digit3'][levelUps % 3]);
    levelUps++;
    continue;
  }
  // 회피 + XP 수집 + 보스 거리 유지
  let ax = 0;
  let ay = 0;
  for (const [x, y, r] of s.enemies) {
    const d2 = x * x + y * y;
    const rr = 110 + r;
    if (d2 < rr * rr && d2 > 0) {
      ax -= x / d2;
      ay -= y / d2;
    }
  }
  if (s.boss) {
    const d = Math.hypot(s.boss.x, s.boss.y) || 1;
    const radial = (d - 95) / 95;
    ax += (s.boss.x / d) * radial * 0.02 + (-s.boss.y / d) * 0.01;
    ay += (s.boss.y / d) * radial * 0.02 + (s.boss.x / d) * 0.01;
  } else if (ax === 0 && ay === 0 && s.gems.length) {
    let best = s.gems[0];
    for (const g of s.gems) if (g[0] ** 2 + g[1] ** 2 < best[0] ** 2 + best[1] ** 2) best = g;
    ax = best[0];
    ay = best[1];
  }
  // 캠페인: 수송기가 오면 그리로 간다. 내린 뒤에는 피하지 않고 곧장 탄다
  const lz = campaign ? await page.evaluate(() => {
    const { extraction: e, player: p, dropship: d } = window.__sl.app.state;
    return e ? { x: e.x - p.x, y: e.y - p.y, landed: d?.phase === 'landed' } : null;
  }) : null;
  if (lz && !s.boss) {
    const d = Math.hypot(lz.x, lz.y) || 1;
    const l = lz.landed ? 0 : 0.5 / (Math.hypot(ax, ay) || 1);
    ax = d > 20 ? lz.x / d + ax * l : 0;
    ay = d > 20 ? lz.y / d + ay * l : 0;
  }
  const keys = [];
  const l = Math.hypot(ax, ay);
  if (l > 0) {
    if (ax / l > 0.38) keys.push('KeyD');
    if (ax / l < -0.38) keys.push('KeyA');
    if (ay / l > 0.38) keys.push('KeyS');
    if (ay / l < -0.38) keys.push('KeyW');
  }
  await setKeys(keys);
  if (Date.now() - lastLog > 30_000) {
    lastLog = Date.now();
    const snap = await page.evaluate(() => window.__sl.snapshot());
    heapSamples.push(Math.round(s.heap / 1e6));
    console.log(`[${Math.round((Date.now() - started) / 1000)}s] game=${snap.time.toFixed(1)} hp=${Math.round(snap.hp)} lv=${snap.level} kills=${snap.kills} enemies=${snap.enemies} heapMB=${Math.round(s.heap / 1e6)}`);
  }
  await page.waitForTimeout(50);
}
await setKeys([]);
const metrics = await page.evaluate(() => window.__sl.stopMetrics());
const snap = await page.evaluate((c) => {
  if (!c) return window.__sl.snapshot();
  const s = window.__run;
  return { mode: window.__sl.app.mode, time: s.time, kills: s.kills, outcome: s.outcome, level: s.shift?.level, squad: s.squad.map((m) => ({ classId: m.classId, state: m.state, hp: m.hp, maxHp: m.maxHp, low: m.cells?.low, kills: m.kills })) };
}, campaign);
if (shotDir) await page.screenshot({ path: `${shotDir}/fullrun-end.png` });
const result = campaign ? await page.locator('.debrief-row').allTextContents() : await page.locator('.result-title').textContent().catch(() => '');
console.log(JSON.stringify({ realSeconds: Math.round((Date.now() - started) / 1000), result, snap, levelUps, heapSamplesMB: heapSamples, metrics, errors }, null, 2));
await browser.close();
process.exit(errors.length || !snap.outcome ? 1 : 0);
