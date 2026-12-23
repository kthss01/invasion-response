// 외계인 그림 시트를 PNG 로 뽑는다 (브라우저 없이, 몇 초). 색 시트와 실루엣 시트를 함께 만든다.
// 사용법: node scripts/alien-sheet.mjs <저장 폴더> [--only=id,id] [--scale=3] [--dirs] [--name=접두어]
// --groups 면 군중·특수·보스 세 묶음을 대표 자세만으로 나눠 저장한다 (큰 배율용).
// 기본은 외형마다 한 줄: 앞·대각·옆·뒤 + 이동 4장 + 준비·공격·맞음·쓰러짐. --dirs 면 여덟 방향을 모두 뽑는다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { rolldown } from 'rolldown';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const dir = args.find((a) => !a.startsWith('--')) ?? 'shots';
const scale = Number(opt('scale', 3));
const name = opt('name', 'sheet');
mkdirSync(dir, { recursive: true });

const out = join(tmpdir(), `alien-sheet-${process.pid}.mjs`);
const b = await rolldown({ input: 'src/presentation/aliens/preview.ts', logLevel: 'silent' });
await b.write({ file: out, format: 'esm' });
const sheetModule = await import(pathToFileURL(out).href);

function crc(buf) {
  let c = ~0;
  for (const x of buf) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function png(w, h, rgba) {
  const chunk = (t, d) => {
    const body = Buffer.concat([Buffer.from(t), d]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 3, 0, 0, 0], 8);
  // 색이 256가지를 넘지 않으므로 색인 PNG 로 줄인다
  const src = new Uint32Array(rgba.buffer);
  const index = new Map();
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = src[y * w + x];
      let i = index.get(c);
      if (i === undefined) index.set(c, (i = index.size));
      raw[y * (w + 1) + 1 + x] = i;
    }
  }
  if (index.size > 256) throw new Error(`색이 너무 많습니다: ${index.size}`);
  const palette = Buffer.from([...index.keys()].flatMap((c) => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255]));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', palette), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function enlarge(s, k) {
  const o = new Uint8ClampedArray(s.w * k * s.h * k * 4);
  const src = new Uint32Array(s.data.buffer);
  const dst = new Uint32Array(o.buffer);
  for (let y = 0; y < s.h * k; y++) for (let x = 0; x < s.w * k; x++) dst[y * s.w * k + x] = src[Math.floor(y / k) * s.w + Math.floor(x / k)];
  return { w: s.w * k, h: s.h * k, data: o };
}

const { buildSheet, GROUPS } = sheetModule;
const only = opt('only', '')?.split(',').filter(Boolean);
const t0 = performance.now();
const jobs = args.includes('--groups') ? Object.entries(GROUPS).map(([g, ids]) => [`${name}-${g}`, { only: ids, key: true }, [scale]]) : [[name, { only, allDirs: args.includes('--dirs') }, [1, scale]]];
for (const [label, o, scales] of jobs) {
  for (const kind of ['color', 'silhouette']) {
    const s = buildSheet({ ...o, silhouette: kind === 'silhouette' });
    // 아트 1px 은 게임 1배 화면에서 2px 이다 (1x = 게임에 보이는 크기)
    for (const k of new Set(scales)) {
      const e = enlarge(s, k * 2);
      writeFileSync(join(dir, `${label}-${kind}-${k}x.png`), png(e.w, e.h, e.data));
    }
    console.log(label, kind, s.w, s.h, `${(performance.now() - t0).toFixed(0)}ms`, s.rows.join(' '));
  }
}
process.exit(0);
