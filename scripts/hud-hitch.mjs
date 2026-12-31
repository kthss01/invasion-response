// 분대 HUD 의 첫 사용 끊김: 새 브라우저(셰이더 캐시 없음)에서 능력 아이콘 상태를 하나씩 처음 켜고, 그 뒤 0.9초의 30ms 넘는 프레임 간격을 적는다.
// 사용법: node scripts/hud-hitch.mjs <e2e 빌드 URL> [상태,상태...] [회차=3]
// 상태: none(대조군), cooldown(쿨다운 시작), active(발동 중), spent(다 씀), downed(쓰러짐), dead(전사), buff(강화 배지)
// 원인을 가릴 때는 뒤에 하나를 붙여 끄고 잰다: -nofilter(CSS 와 연출의 filter 모두), -nostatic(CSS 의 filter 만), -noanim(번쩍이는 연출만), -noshadow(아이콘 그림자)
// 환경 변수 TRACE=1 이면 브라우저 추적을 켜고, 상태를 켠 뒤 5ms 넘게 걸린 GPU·합성 단계를 함께 적는다 (추적 자체가 조금 느리게 만든다)
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:4701/invasion-response/';
const cases = (process.argv[3] ?? 'none,cooldown,active,spent,downed').split(',');
const rounds = Number(process.argv[4] ?? 3);
const result = Object.fromEntries(cases.map((c) => [c, []]));
for (let r = 0; r < rounds; r++) {
  for (const c of r % 2 ? [...cases].reverse() : cases) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.on('pageerror', (e) => console.log(`pageerror: ${e.message}`));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => '__sl' in window);
    const [state, ...offs] = c.split('-');
    const events = [];
    const cdp = process.env.TRACE ? await page.context().newCDPSession(page) : null;
    if (cdp) {
      cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
      await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'gpu,viz,cc,blink.user_timing,skia,skia.shaders,disabled-by-default-skia,disabled-by-default-skia.shaders,disabled-by-default-skia.gpu' });
    }
    const CSS = { nofilter: '.sb-card, .sb-card * { filter: none !important; }', nostatic: '.sb-ab > canvas { filter: none !important; }', nodrop: '.sb-lead, .sb-buff { filter: none !important; }', noshadow: '.sb-ab { box-shadow: none !important; }', noconic: '.sb-ab { background: #456 !important; }', noover: '.sb-ab::after { display: none !important; }' };
    for (const off of offs) {
      if (CSS[off]) await page.addStyleTag({ content: CSS[off] });
      if (off === 'noanim') await page.evaluate(() => (Element.prototype.animate = () => ({ cancel() {}, finish() {} })));
      if (off === 'nocard') await page.addStyleTag({ content: '.sb-card { visibility: hidden !important; }' });
      if (off === 'hidden') await page.addStyleTag({ content: '#ui { visibility: hidden !important; }' });
    }
    result[c].push(await page.evaluate(async (what) => {
      const sl = window.__sl;
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      await sl.imagesSettled();
      sl.app.startRun(42);
      const launch = structuredClone(sl.app.state.launch);
      Object.assign(launch.squad[0], { classId: 'assault', abilities: ['assault_close_quarters', 'assault_frenzy'] });
      Object.assign(launch.squad[1], { classId: 'heavy', abilities: ['heavy_rocket_launcher', 'heavy_barrage'] });
      for (const m of launch.squad) m.loadout = { ...m.loadout, items: ['grenade'] }; // 전사하면 장비 칸도 막힌다
      Object.assign(launch.squad[2], { classId: 'support', abilities: ['support_medic_kit', 'support_long_smoke'] });
      sl.app.startCampaignRun(launch, 42);
      const s = sl.app.state;
      s.balance = structuredClone(s.balance);
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      for (const m of s.squad) m.hp = m.maxHp = 1e9;
      sl.fastForward(6);
      for (const e of s.enemies) e.alive = false;
      await wait(1800);
      const gaps = [];
      let last = 0;
      let on = true;
      const tick = (n) => { if (last && n - last > 30) gaps.push(Math.round(n - last)); last = n; if (on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      await wait(300);
      const early = gaps.splice(0).length;
      performance.mark('hud-on');
      const each = (fn) => { for (const m of s.squad) for (const a of m.abilityStates) fn(a); };
      if (what === 'cooldown') each((a) => { if (a.cooldownMax > 0) a.cooldownLeft = 6; });
      if (what === 'active') each((a) => { if (a.cooldownMax > 0) a.activeLeft = 6; });
      if (what === 'spent') each((a) => { if (a.usesLeft !== undefined) a.usesLeft = 0; });
      if (what === 'downed') s.squad[0].state = 'downed';
      if (what === 'dead') s.squad[0].state = 'dead';
      if (what === 'buff') s.squad[0].stimLeft = 6;
      await wait(900);
      on = false;
      const cls = [...document.querySelectorAll('.sb-ab')].map((n) => n.className.replace('sb-ab', '').trim()).join('/');
      return { gaps, early, cls };
    }, state));
    if (cdp) {
      const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok));
      await cdp.send('Tracing.end');
      await done;
      const t0 = events.find((e) => e.name === 'hud-on')?.ts ?? 0;
      const slow = events.filter((e) => e.ts >= t0 && e.dur > 5000 && !/^(ThreadControllerImpl|RunTask|Scheduler::)/.test(e.name)).sort((x, y) => x.ts - y.ts);
      for (const e of slow.slice(0, 40)) console.log(`  ${c} +${Math.round((e.ts - t0) / 1000)}ms ${(e.dur / 1000).toFixed(1)}ms ${e.name} ${JSON.stringify(e.args ?? {}).slice(0, 160)}`);
      if (process.env.TRACE.length > 1) writeFileSync(process.env.TRACE, JSON.stringify(events.filter((e) => e.ts >= t0)));
    }
    await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 1000))]);
  }
}
for (const c of cases) console.log(`${c.padEnd(20)} 끊김 ${result[c].map((x) => (x.gaps.join('+') || '없음') + (x.early ? '(켜기 전에도)' : '')).join(' / ')}  [${result[c][0].cls}]`);
process.exit(0);
