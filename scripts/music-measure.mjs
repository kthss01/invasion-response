// 배경음 오프라인 측정 (결정 72): 곡마다 이전 판(v1)과 새 판(v2)을 렌더해 음량·대역·좌우 넓이·렌더 부하·예약 시간을 비교한다.
// 사람이 듣지 않고도 바뀐 정도와 부하를 수치로 남기려는 도구다. 귀로 들은 평가를 대신하지 않는다.
// 사용법: npx vite build --mode e2e --outDir dist-audio
//         node scripts/music-measure.mjs <결과.json> [--port 4452] [--seconds 40] [--quality full,lite]
// 서버는 이 스크립트가 직접 띄우고 끈다 (사운드 세션 포트 대역 4451~4459).
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const outPath = args[0] && !args[0].startsWith('--') ? args[0] : 'music-measure.json';
const port = Number(opt('--port', '4452'));
const seconds = Number(opt('--seconds', '40'));
const qualities = opt('--quality', 'full').split(',');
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
  const tracks = await page.evaluate(
    async ({ seconds, qualities }) => {
      const lab = await window.__slAudio.lab();
      return lab.measureTracks({ seconds, qualities });
    },
    { seconds, qualities },
  );
  result = { tracks, ms: Date.now() - t0, errors };
  await browser.close();
} finally {
  server.kill();
}

await writeFile(outPath, JSON.stringify(result, null, 1));

const pct = (v) => `${Math.round(v * 100)}`;
const key = (t) => `${t.id}@${t.intensity}@${t.quality}`;
const v1 = new Map(result.tracks.filter((t) => t.score === 'v1').map((t) => [key(t), t]));
console.log('| 곡 | 강도 | 품질 | LUFS (이전 → 새) | 저/저중/중/존재/고 % (이전 → 새) | 좌우 넓이 dB | 평균 동시 발음 | 초당 시작 | 렌더 ms/초 | 예약 ms/초 | 한 바퀴 초 |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const t of result.tracks.filter((x) => x.score === 'v2')) {
  const p = v1.get(key(t));
  const bands = (m) => [m.bands.sub, m.bands.low, m.bands.mid, m.bands.presence, m.bands.high].map(pct).join('/');
  const two = (a, b) => (b === undefined ? `${a}` : `${b} → ${a}`);
  console.log(`| ${t.id} | ${t.intensity} | ${t.quality} | ${two(t.m.lufs, p?.m.lufs)} | ${two(bands(t.m), p && bands(p.m))} | ${two(t.widthDb, p?.widthDb)} | ${two(t.voices, p?.voices)} | ${two(t.startsPerSec, p?.startsPerSec)} | ${two(t.renderMsPerSec, p?.renderMsPerSec)} | ${two(t.scheduleMsPerSec, p?.scheduleMsPerSec)} | ${two(t.cycleSec, p?.cycleSec)} |`);
}
if (result.errors.length) console.log('\n오류:', result.errors);
console.log(`\n측정 ${Math.round(result.ms / 1000)}초`);
