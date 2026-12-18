// 자동 공격 무기 3종: projectile(단일 대상 발사체), orbit(회전 근접), pulse(주기적 범위).
import { distSq } from '../core/math';
import { damageEnemy, scaledDamage } from './combat';
import type { Enemy, RunState } from './state';

const scratch: Enemy[] = [];

/** 사거리 안에서 가장 가까운 살아있는 적(보스 포함) */
export function findNearestEnemy(state: RunState, range: number): Enemy | null {
  const p = state.player;
  state.hash.query(p.x, p.y, range, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = range * range;
  for (const e of scratch) {
    if (!e.alive || e.suppressed) continue; // 제압된 포획 대상은 조준하지 않는다
    const d = distSq(p.x, p.y, e.x, e.y);
    // 거리 동률이면 ID 가 작은 적 (해시 순서와 무관하게 결정적)
    if (d < bestSq || (d === bestSq && (best === null || e.id < best.id))) {
      bestSq = d;
      best = e;
    }
  }
  return best;
}

/**
 * 지휘 개체 우선 조준 (사용자 결정 2026-12-18, 챕터 3 조준 규칙 1안).
 * 포획 목표의 지휘 개체가 살아 있고, 제압 전이며, 펄스 소총 사거리 안에 있으면 그 개체를 돌려준다.
 * 사거리 판정은 findNearestEnemy 와 같게 중심 거리 < 사거리로 한다. 포획 목표가 없는 챕터(1·2)는 항상 null.
 * 표시층(조준 표식)도 같은 판정을 쓰도록 공개한다.
 */
export function capturePriorityTarget(state: RunState): Enemy | null {
  const o = state.objective;
  if (o.kind !== 'capture') return null;
  const t = o.target;
  if (!t || !t.alive || t.suppressed) return null;
  if (state.weaponLevels.projectile <= 0) return null;
  const range = state.balance.weapons.projectile.range;
  const p = state.player;
  return distSq(p.x, p.y, t.x, t.y) < range * range ? t : null;
}

function updateProjectileWeapon(state: RunState, dt: number): void {
  const level = state.weaponLevels.projectile;
  if (level <= 0) return;
  const cfg = state.balance.weapons.projectile;
  state.weaponTimers.projectile -= dt;
  if (state.weaponTimers.projectile > 0) return;
  // 펄스 소총만 지휘 개체를 우선한다. 드론·충격파는 대상 선택이 없거나 범위 판정이라 바꾸지 않는다.
  const target = capturePriorityTarget(state) ?? findNearestEnemy(state, cfg.range);
  if (!target) {
    // 적이 없으면 공격하지 않고 대기한다. 적이 들어오면 즉시 발사.
    state.weaponTimers.projectile = 0;
    return;
  }
  const p = state.player;
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  state.projectiles.push({
    x: p.x,
    y: p.y,
    vx: (dx / d) * cfg.speed,
    vy: (dy / d) * cfg.speed,
    radius: cfg.radius,
    damage: scaledDamage(state, cfg.damage[level - 1]),
    travelLeft: cfg.range + target.radius, // 사거리 경계의 적 가장자리까지 도달
    alive: true,
  });
  p.faceX = dx / d;
  p.faceY = dy / d;
  state.weaponTimers.projectile += cfg.cooldown;
  if (state.weaponTimers.projectile < 0) state.weaponTimers.projectile = 0;
}

/** 발사체 이동과 충돌. 첫 번째로 닿은 적에게 피해를 주고 사라진다. */
function updateProjectiles(state: RunState, dt: number): void {
  const maxR = state.balance.boss.radius;
  for (const pr of state.projectiles) {
    if (!pr.alive) continue;
    // 빠른 탄이 적을 건너뛰지 않도록 이동을 나누어 검사한다.
    const speed = Math.hypot(pr.vx, pr.vy);
    const dist = Math.min(speed * dt, pr.travelLeft);
    const steps = Math.max(1, Math.ceil(dist / 8));
    const sx = (pr.vx / speed) * (dist / steps);
    const sy = (pr.vy / speed) * (dist / steps);
    for (let i = 0; i < steps && pr.alive; i++) {
      pr.x += sx;
      pr.y += sy;
      state.hash.query(pr.x, pr.y, pr.radius, scratch, maxR);
      let hit: Enemy | null = null;
      let hitSq = Infinity;
      for (const e of scratch) {
        if (!e.alive || e.suppressed) continue; // 제압된 대상은 탄을 막지 않는다
        const rr = pr.radius + e.radius;
        const d = distSq(pr.x, pr.y, e.x, e.y);
        if (d < rr * rr && (d < hitSq || (d === hitSq && hit !== null && e.id < hit.id))) {
          hit = e;
          hitSq = d;
        }
      }
      if (hit) {
        damageEnemy(state, hit, pr.damage);
        pr.alive = false;
      }
    }
    pr.travelLeft -= dist;
    if (pr.travelLeft <= 0) pr.alive = false;
  }
}

/** 회전 칼날의 현재 위치 목록 */
export function orbitBladePositions(state: RunState): { x: number; y: number }[] {
  const level = state.weaponLevels.orbit;
  if (level <= 0) return [];
  const cfg = state.balance.weapons.orbit;
  const count = cfg.blades[level - 1];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = state.orbitAngle + (i * Math.PI * 2) / count;
    out.push({
      x: state.player.x + Math.cos(a) * cfg.orbitRadius,
      y: state.player.y + Math.sin(a) * cfg.orbitRadius,
    });
  }
  return out;
}

function updateOrbit(state: RunState, dt: number): void {
  const level = state.weaponLevels.orbit;
  if (level <= 0) return;
  const cfg = state.balance.weapons.orbit;
  state.orbitAngle = (state.orbitAngle + cfg.angularSpeed * dt) % (Math.PI * 2);
  const damage = scaledDamage(state, cfg.damage[level - 1]);
  const maxR = state.balance.boss.radius;
  for (const b of orbitBladePositions(state)) {
    state.hash.query(b.x, b.y, cfg.bladeRadius, scratch, maxR);
    for (const e of scratch) {
      if (!e.alive || e.orbitReady > 0) continue;
      const rr = cfg.bladeRadius + e.radius;
      if (distSq(b.x, b.y, e.x, e.y) < rr * rr) {
        // 적별 최소 재피격 간격: 여러 칼날이 같은 적을 연속으로 때리지 않는다.
        e.orbitReady = cfg.rehitInterval;
        damageEnemy(state, e, damage);
      }
    }
  }
}

function updatePulse(state: RunState, dt: number): void {
  const level = state.weaponLevels.pulse;
  if (level <= 0) return;
  const cfg = state.balance.weapons.pulse;
  state.weaponTimers.pulse -= dt;
  if (state.weaponTimers.pulse > 0) return;
  state.weaponTimers.pulse += cfg.cooldown;
  if (state.weaponTimers.pulse < 0) state.weaponTimers.pulse = 0;
  const radius = cfg.radius[level - 1];
  const damage = scaledDamage(state, cfg.damage[level - 1]);
  const p = state.player;
  state.events.push({ type: 'pulse', x: p.x, y: p.y, radius });
  // 발동 1회당 적별 1회. 목록을 먼저 확정한 뒤 피해를 준다.
  const targets = state.hash.query(p.x, p.y, radius, [], state.balance.boss.radius);
  for (const e of targets) {
    if (!e.alive) continue;
    const rr = radius + e.radius;
    if (distSq(p.x, p.y, e.x, e.y) < rr * rr) damageEnemy(state, e, damage);
  }
}

export function updateWeapons(state: RunState, dt: number): void {
  updateProjectileWeapon(state, dt);
  updateProjectiles(state, dt);
  updateOrbit(state, dt);
  updatePulse(state, dt);
}
