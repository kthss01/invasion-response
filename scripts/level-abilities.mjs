// 능력별 효과 분석 (결정 53·54). level-sim.mjs --mix-abilities 로 잰 원자료에서 능력 하나하나의 몫을 회귀로 나눈다.
// 실행: node scripts/level-sim.mjs --cells G1 --seeds 300 --mix-abilities --json FILE  →  node scripts/level-abilities.mjs FILE [칸]
// 값은 "그 계급 능력이 없을 때"와의 차이이고 ± 는 표준오차다. 능력이 40개라 |값/오차| 가 3 아래면 우연일 수 있다.
import { readFileSync } from 'node:fs';

const [file, cell] = process.argv.slice(2);
const runs = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.abilities && (!cell || r.key === cell));
const src = readFileSync(new URL('../src/content/classes.ts', import.meta.url), 'utf8');
const defs = [...src.matchAll(/\{ id: '(\w+)', classId: '(\w+)', rank: (\d), line: (\d), name: '([^']+)'/g)].map((m) => ({ id: m[1], cls: m[2], rank: +m[3], line: +m[4], name: m[5] }));
const cells = [...new Set(runs.map((r) => r.key))];
const total = (r) => r.contrib.reduce((a, c) => a + c[1], 0);
const metrics = [
  ['승률(%p)', (r) => (r.win ? 100 : 0)],
  ['전사(명)', (r) => r.dead],
  ['분당 처치', (r) => (r.kills * 60) / r.time],
  ['받은 피해/분(분대HP%)', (r) => (6000 * r.dmg) / r.fullHp / r.time],
];

/** 정규방정식의 역행렬 (가우스-조르당) */
function inverse(m) {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(a[k][i]) > Math.abs(a[p][i])) p = k;
    if (Math.abs(a[p][i]) < 1e-9) throw new Error('시드가 모자라 능력을 나눌 수 없다');
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i];
    for (let j = 0; j < 2 * n; j++) a[i][j] /= d;
    for (let k = 0; k < n; k++) if (k !== i && a[k][i] !== 0) {
      const f = a[k][i];
      for (let j = 0; j < 2 * n; j++) a[k][j] -= f * a[i][j];
    }
  }
  return a.map((row) => row.slice(n));
}

const X = runs.map((r) => [...cells.map((c) => +(r.key === c)), ...defs.map((d) => +r.abilities.includes(d.id))]);
const p = X[0].length;
const inv = inverse(Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => X.reduce((a, x) => a + x[i] * x[j], 0))));
function fit(y) {
  const xy = Array.from({ length: p }, (_, i) => X.reduce((a, x, k) => a + x[i] * y[k], 0));
  const b = inv.map((row) => row.reduce((a, v, j) => a + v * xy[j], 0));
  const s2 = X.reduce((a, x, k) => a + (y[k] - x.reduce((q, v, j) => q + v * b[j], 0)) ** 2, 0) / (X.length - p);
  return { b, se: (i) => Math.sqrt(s2 * inv[i][i]), diff: (i, j) => [b[j] - b[i], Math.sqrt(s2 * (inv[i][i] + inv[j][j] - 2 * inv[i][j]))] };
}
const show = (v, se) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} ±${se.toFixed(1)}${Math.abs(v / se) >= 3 ? ' **' : ''}`;
const fits = metrics.map(([, f]) => fit(runs.map(f)));
const share = new Map([...new Set(defs.map((d) => d.cls))].map((c) => [c, fit(runs.map((r) => (100 * r.contrib.filter((x) => x[0] === c).reduce((a, x) => a + x[1], 0)) / total(r)))]));
console.log(`${cells.join(',')} ${runs.length}판, 평균: ${metrics.map(([n, f]) => `${n} ${(runs.reduce((a, r) => a + f(r), 0) / runs.length).toFixed(1)}`).join(', ')}\n`);
console.log(`| 병과·계급 | 능력 | ${metrics.map(([n]) => n).join(' | ')} | 그 병과 피해 비중(%p) |\n|---|---|${'---|'.repeat(metrics.length + 1)}`);
defs.forEach((d, k) => {
  const i = cells.length + k;
  console.log(`| ${d.cls} ${d.rank} | ${d.name} | ${fits.map((f) => show(f.b[i], f.se(i))).join(' | ')} | ${show(share.get(d.cls).b[i], share.get(d.cls).se(i))} |`);
});
console.log(`\n같은 계급의 갈래 비교 (뒤 − 앞)\n\n| 병과·계급 | 앞 → 뒤 | ${metrics.map(([n]) => n).join(' | ')} |\n|---|---|${'---|'.repeat(metrics.length)}`);
defs.forEach((d, k) => {
  const j = defs.findIndex((e) => e.cls === d.cls && e.rank === d.rank && e.line === 1);
  if (d.line === 0) console.log(`| ${d.cls} ${d.rank} | ${d.name} → ${defs[j].name} | ${fits.map((f) => show(...f.diff(cells.length + k, cells.length + j))).join(' | ')} |`);
});
