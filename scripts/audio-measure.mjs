// 사운드 오프라인 측정 (결정 52): 장면별 음량(LUFS)·최대치·대역 분포·반복 주기·경보가 들리는 정도와
// 효과음별 특성을 재서 JSON 으로 남긴다. 사람이 듣지 않고도 개선 전후를 비교하려는 도구다.
// 사용법: npx vite build --mode e2e --outDir dist-audio
//         node scripts/audio-measure.mjs <결과.json> [장면ID,…] [--port 4451] [--compare 이전.json]
// 서버는 이 스크립트가 직접 띄우고 끈다 (포트 4451, 사운드 세션 대역 4451~4459).
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const outPath = args[0] && !args[0].startsWith('--') ? args[0] : 'audio-measure.json';
const sceneArg = args[1] && !args[1].startsWith('--') ? args[1].split(',') : undefined;
const port = Number(opt('--port', '4451'));
const compare = opt('--compare', null);
const dir = opt('--dir', 'dist-audio');

const server = spawn(process.execPath, ['scripts/serve.mjs', dir, String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));

let result;
try {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`http://localhost:${port}/invasion-response/`, { waitUntil: 'load' });
  await page.waitForFunction(() => '__slAudio' in window);
  const t0 = Date.now();
  result = await page.evaluate(async (ids) => {
    const lab = await window.__slAudio.lab();
    const all = await lab.measureAll(ids);
    const sfx = await lab.measureSfx();
    return { ...all, sfx };
  }, sceneArg);
  result.ms = Date.now() - t0;
  result.errors = errors;
  await browser.close();
} finally {
  server.kill();
}

await writeFile(outPath, JSON.stringify(result, null, 1));

// ─── 표 출력 ───
const pct = (v) => `${Math.round(v * 100)}`;
const before = compare ? JSON.parse(await readFile(compare, 'utf8')) : null;
const prev = (id) => before?.scenes.find((s) => s.id === id);
const fmt = (a, b) => (b === undefined || b === null ? `${a}` : `${b} → ${a}`);
console.log('| 장면 | LUFS | 최대 순간 | 최대치 dBFS | 저/저중/중/존재/고 % | 반복 주기(상관) | 경보 들림 dB |');
console.log('|---|---|---|---|---|---|---|');
for (const s of result.scenes) {
  const p = prev(s.id);
  const b = s.m.bands;
  const bands = [b.sub, b.low, b.mid, b.presence, b.high].map(pct).join('/');
  const pb = p ? [p.m.bands.sub, p.m.bands.low, p.m.bands.mid, p.m.bands.presence, p.m.bands.high].map(pct).join('/') : null;
  const rep = (r) => (r.period ? `${r.period}초(${r.corr})` : `없음(${r.corr})`);
  const alerts = s.alerts.map(([n, d], i) => `${n} ${p?.alerts[i] ? `${p.alerts[i][1]}→` : ''}${d}`).join(', ') || '-';
  console.log(
    `| ${s.label} | ${fmt(s.m.lufs, p?.m.lufs)} | ${fmt(s.m.maxMomentary, p?.m.maxMomentary)} | ${fmt(s.m.peak, p?.m.peak)} | ${fmt(bands, pb)} | ${fmt(rep(s.m.repetition), p ? rep(p.m.repetition) : null)} | ${alerts} |`,
  );
}
console.log('\n곡 한 바퀴(초):', JSON.stringify(result.cycles), before ? `(이전 ${JSON.stringify(before.cycles)})` : '');
console.log(`측정 ${result.ms}ms, 오류 ${result.errors.length}`, result.errors.slice(0, 3));
