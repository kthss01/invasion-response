// 적 생성(시간표 + 예산 + 활성 상한), 추적 이동, 겹침 해소, 접촉 피해.
import type { EnemyKind, SpawnSegment } from '../content/balance';
import { distSq } from '../core/math';
import { damagePlayer } from './combat';
import type { Enemy, RunState } from './state';

const scratch: Enemy[] = [];

export function currentSegment(state: RunState): SpawnSegment | null {
  const schedule = state.balance.spawn.schedule;
  for (const seg of schedule) {
    if (state.time >= seg.from && state.time < seg.to) return seg;
  }
  return null;
}

/** 플레이어로부터 화면 밖 거리의 무작위 위치 */
export function spawnPoint(state: RunState): { x: number; y: number } {
  const w = state.balance.world;
  const angle = state.rng.range(0, Math.PI * 2);
  const dist = state.rng.range(w.spawnDistanceMin, w.spawnDistanceMax);
  return {
    x: state.player.x + Math.cos(angle) * dist,
    y: state.player.y + Math.sin(angle) * dist,
  };
}

export function createEnemy(state: RunState, kind: EnemyKind, x: number, y: number): Enemy {
  const s = state.balance.enemies[kind];
  const enemy: Enemy = {
    id: state.nextId++,
    kind,
    x,
    y,
    radius: s.radius,
    hp: s.hp,
    maxHp: s.hp,
    speed: s.speed,
    contactDamage: s.contactDamage,
    xp: s.xp,
    alive: true,
    hitFlash: 0,
    orbitReady: 0,
    brain: null,
    captureHp: 0,
    suppressed: false,
  };
  state.enemies.push(enemy);
  return enemy;
}

export function countNormalAlive(state: RunState): number {
  let n = 0;
  for (const e of state.enemies) if (e.alive && e.kind !== 'boss') n++;
  return n;
}

/** 생성 예산을 누적하고, 상한에 도달하면 생성을 건너뛴다(누적 폭발 방지). */
export function updateSpawning(state: RunState, dt: number): void {
  const seg = currentSegment(state);
  if (!seg) return;
  state.spawnBudget += seg.rate * dt;
  if (state.spawnBudget < 1) return;
  let alive = countNormalAlive(state);
  const max = state.balance.spawn.maxActive;
  while (state.spawnBudget >= 1) {
    state.spawnBudget -= 1;
    if (alive >= max) {
      state.stats.spawnSkipped += 1;
      continue;
    }
    const kind = state.rng.weighted<EnemyKind>(seg.weights);
    const pt = spawnPoint(state);
    createEnemy(state, kind, pt.x, pt.y);
    alive++;
  }
}

/** 일반 적 추적 이동. 보스는 boss.ts 에서 이동한다. */
export function moveEnemies(state: RunState, dt: number): void {
  const p = state.player;
  const far = state.balance.world.despawnDistance;
  const farSq = far * far;
  for (const e of state.enemies) {
    if (!e.alive) continue;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.orbitReady > 0) e.orbitReady -= dt;
    if (e.kind === 'boss' || e.suppressed) continue; // 제압된 포획 대상은 제자리에 남는다(재배치도 하지 않음)
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy);
    // 너무 멀어진 일반 적은 플레이어 주변 생성 위치로 옮겨 압력을 유지한다.
    if (d * d > farSq) {
      const pt = spawnPoint(state);
      e.x = pt.x;
      e.y = pt.y;
      continue;
    }
    if (d > 1e-6) {
      const step = Math.min(e.speed * dt, d);
      e.x += (dx / d) * step;
      e.y += (dy / d) * step;
    }
  }
}

/** 공간 해시를 현재 위치로 재구성한다. */
export function rebuildHash(state: RunState): void {
  state.hash.clear();
  for (const e of state.enemies) if (e.alive) state.hash.insert(e);
}

/** 적끼리 겹침을 가볍게 밀어낸다. 보스는 밀리지 않는다. */
export function separateEnemies(state: RunState): void {
  const strength = state.balance.world.separationStrength;
  const maxR = state.balance.boss.radius;
  for (const a of state.enemies) {
    if (!a.alive) continue;
    state.hash.query(a.x, a.y, a.radius, scratch, maxR);
    for (const b of scratch) {
      if (b.id <= a.id || !b.alive) continue; // 한 쌍은 한 번만 처리
      const rr = a.radius + b.radius;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dSq = dx * dx + dy * dy;
      if (dSq >= rr * rr) continue;
      let d = Math.sqrt(dSq);
      let nx: number;
      let ny: number;
      if (d < 1e-6) {
        // 완전히 겹친 경우 id 기반 결정적 방향
        const ang = (a.id * 2.399963) % (Math.PI * 2);
        nx = Math.cos(ang);
        ny = Math.sin(ang);
        d = 0;
      } else {
        nx = dx / d;
        ny = dy / d;
      }
      const push = (rr - d) * strength;
      // 보스와 제압된 포획 대상은 밀리지 않는다.
      const aFixed = a.kind === 'boss' || a.suppressed;
      const bFixed = b.kind === 'boss' || b.suppressed;
      if (aFixed && bFixed) {
        continue;
      } else if (aFixed) {
        b.x += nx * push;
        b.y += ny * push;
      } else if (bFixed) {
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

/** 플레이어와 닿은 적 중 가장 높은 접촉 피해를 1회 적용한다. */
export function applyContactDamage(state: RunState): void {
  const p = state.player;
  if (p.invuln > 0) return;
  state.hash.query(p.x, p.y, p.radius, scratch, state.balance.boss.radius);
  let maxDamage = 0;
  for (const e of scratch) {
    if (!e.alive) continue;
    const rr = p.radius + e.radius;
    if (distSq(p.x, p.y, e.x, e.y) < rr * rr && e.contactDamage > maxDamage) {
      maxDamage = e.contactDamage;
    }
  }
  if (maxDamage > 0) damagePlayer(state, maxDamage);
}
