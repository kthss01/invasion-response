// 겹침 풀기(separation.ts)는 빠르게 고친 뒤에도 예전 방식과 한 비트도 다르지 않아야 한다 (시드 결정성)
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { Rng } from '../src/core/rng';
import { SpatialHash } from '../src/core/spatialHash';
import { createEnemy } from '../src/simulation/enemies';
import { isAirborne } from '../src/simulation/gliders';
import { separateEnemies } from '../src/simulation/separation';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';

/** 기준: 공간 해시로 후보를 찾아 객체를 바로 고치던 예전 방식 */
function reference(state: RunState): void {
  const hash = new SpatialHash<Enemy>(64);
  for (const e of state.enemies) if (e.alive && !isAirborne(e)) hash.insert(e);
  const near: Enemy[] = [];
  const fixed = (e: Enemy): boolean => e.kind === 'boss' || e.suppressed || e.fixed === true;
  for (const a of state.enemies) {
    if (!a.alive) continue;
    hash.query(a.x, a.y, a.radius, near, state.balance.boss.radius);
    for (const b of near) {
      if (b.id <= a.id || !b.alive) continue;
      const rr = a.radius + b.radius;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dSq = dx * dx + dy * dy;
      if (dSq >= rr * rr || (fixed(a) && fixed(b))) continue;
      let d = Math.sqrt(dSq);
      const same = d < 1e-6;
      const ang = (a.id * 2.399963) % (Math.PI * 2);
      const nx = same ? Math.cos(ang) : dx / d;
      const ny = same ? Math.sin(ang) : dy / d;
      if (same) d = 0;
      const push = (rr - d) * state.balance.world.separationStrength;
      if (fixed(a)) {
        b.x += nx * push;
        b.y += ny * push;
      } else if (fixed(b)) {
        a.x -= nx * push;
        a.y -= ny * push;
      } else {
        a.x -= nx * push * 0.5;
        a.y -= ny * push * 0.5;
        b.x += nx * push * 0.5;
        b.y += ny * push * 0.5;
      }
    }
  }
}

function crowd(seed: number, n: number, spread: number): RunState {
  const s = createRunState(1, structuredClone(BALANCE));
  const rng = new Rng(seed);
  const kinds = ['chaser', 'runner', 'brute'] as const;
  for (let i = 0; i < n; i++) {
    const e = createEnemy(s, kinds[i % 3], (rng.next() - 0.5) * spread, (rng.next() - 0.5) * spread);
    if (i % 17 === 0) e.fixed = true;
    if (i % 23 === 0) e.suppressed = true;
    if (i % 29 === 0) e.alive = false;
    if (i % 11 === 0 && i > 0) [e.x, e.y] = [s.enemies[i - 1].x, s.enemies[i - 1].y]; // 완전히 겹친 짝
    if (i % 31 === 0) e.glide = { phase: 'air' } as Enemy['glide'];
  }
  return s;
}

const spots = (s: RunState): number[][] => s.enemies.map((e) => [e.x, e.y]);

describe('겹침 풀기', () => {
  it.each([
    [1, 60, 200],
    [2, 500, 700],
    [3, 500, 4000],
    [4, 1, 10],
    [5, 0, 10],
  ])('예전 방식과 값이 똑같다 (시드 %i, 적 %i, 넓이 %i)', (seed, n, spread) => {
    const a = crowd(seed, n, spread);
    const b = crowd(seed, n, spread);
    for (let i = 0; i < 8; i++) {
      reference(a);
      separateEnemies(b);
    }
    expect(spots(b)).toEqual(spots(a));
  });

  it('아주 멀리 떨어진 적이 있어도 겹친 짝을 놓치지 않는다', () => {
    const s = createRunState(1, structuredClone(BALANCE));
    createEnemy(s, 'chaser', -1e6, -1e6);
    const a = createEnemy(s, 'chaser', 1e6, 1e6);
    const b = createEnemy(s, 'chaser', 1e6 + 4, 1e6);
    for (let i = 0; i < 30; i++) separateEnemies(s);
    expect(b.x - a.x).toBeGreaterThan(a.radius + b.radius - 0.5);
  });
});
