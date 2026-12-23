// 실내 맵의 프레임 비용: 일반 적이 가장 많은 조건(350)에서 시뮬레이션 한 틱에 걸리는 시간.
// 같은 적, 같은 이동 입력으로 벽 없음 / 비행체 / 가장 큰 기지 크기를 번갈아 돌려 다른 프로그램의 부하가 고르게 걸리게 한다.
// 실행: node scripts/interior-sim.mjs perf [틱 수]
import { createSpawn } from '../../src/simulation/enemies';
import { setMoveInput, step } from '../../src/simulation/simulation';
import { createRunState, type RunState } from '../../src/simulation/state';
import { PathField } from '../../src/interior/field';
import { WallGrid } from '../../src/interior/grid';
import type { InteriorLayout } from '../../src/interior/layout';
import { findStage, stageLaunch } from '../level/stages';
import { perfLayouts } from './layouts';

// 적은 죽지 않게 두고 분대도 무적이다. 재배치도 끈다
const ticks = Number(process.argv[2] ?? 1200);
const cases = perfLayouts();
const runs = Object.entries(cases).map(([name, layout]) => {
  const launch = stageLaunch(findStage('E'), 2, 7);
  const s = createRunState(7, undefined, layout ? { ...launch, interior: layout } : launch);
  s.sandbox = { invincible: true, spawnPaused: true };
  s.balance.world.despawnDistance = 1e9;
  const kinds = ['chaser', 'chaser', 'runner', 'brute', 'spitter'] as const;
  for (let i = 0; i < 350; i++) {
    const p = placeAt(s, i, layout);
    const e = createSpawn(s, kinds[i % kinds.length], p.x, p.y);
    e.hp = e.maxHp = 1e9;
  }
  return { name, s, ms: [] as number[] };
});
for (let t = 0; t < ticks; t++) {
  for (const r of runs) {
    setMoveInput(r.s, Math.cos(t / 140), Math.sin(t / 140) * 0.6); // 고리를 그리며 계속 다른 칸으로 간다
    const t0 = process.hrtime.bigint();
    step(r.s);
    r.ms.push(Number(process.hrtime.bigint() - t0) / 1e6);
    r.s.events.length = 0;
  }
}
for (const r of runs) {
  const v = r.ms.slice(120).sort((a, b) => a - b);
  const q = (p: number): string => v[Math.floor((v.length - 1) * p)].toFixed(2);
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  console.log(`${r.name.padEnd(28)} 평균 ${mean.toFixed(2)}ms  중앙 ${q(0.5)}  상위5% ${q(0.95)}  상위1% ${q(0.99)}  최대 ${q(1)}  적 ${r.s.enemies.length}  길 계산 ${r.s.walls?.squadField.builds ?? 0}회`);
}

// 길 계산 한 번의 비용 (분대가 다른 칸으로 갈 때마다 한 번)
for (const [name, layout] of Object.entries(cases)) {
  if (!layout) continue;
  const f = new PathField(new WallGrid(layout));
  const ms: number[] = [];
  for (let i = 0; i < 300; i++) {
    const t0 = process.hrtime.bigint();
    f.update(i % 2 ? 60 : 0, 0);
    ms.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  ms.splice(0, 50);
  ms.sort((a, b) => a - b);
  console.log(`${name.padEnd(28)} 길 계산 1회 중앙 ${ms[125].toFixed(2)}ms  상위5% ${ms[237].toFixed(2)}ms`);
}

function placeAt(s: RunState, i: number, layout: InteriorLayout | null): { x: number; y: number } {
  const a = i * 2.399963;
  const r = 200 + Math.sqrt(i / 350) * 1100;
  if (!layout || !s.walls) return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  // 맵 전체 바닥에 고르게 뿌린다
  const floor: number[] = [];
  layout.cells.forEach((row, y) => [...row].forEach((c, x) => c === '.' && floor.push(y * layout.cols + x)));
  const c = floor[(i * 7919) % floor.length];
  return s.walls.grid.findClear(layout.originX + ((c % layout.cols) + 0.5) * 40, layout.originY + (((c / layout.cols) | 0) + 0.5) * 40, 20);
}
