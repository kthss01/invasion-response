// 작은 외계 비행체(모선이 내보내는 호위·요격 편대): 생성, 행동, 접촉 피해, 적 탄. 발진은 boss.ts 가 한다.
import { AIR_RUN, ESCORTS, type EscortKind } from '../content/airWaves';
import { damageCraft } from './craft';
import { killEscort } from './combat';
import type { AirState, Craft, Escort } from './state';

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** 새 비행체가 쫓을 기체: 편대면 편대장 절반, 나머지를 동료가 나눠 받는다 */
function pickPrey(state: AirState): Craft {
  const alive = state.craft.filter((c) => c.alive);
  if (alive.length <= 1) return alive[0] ?? state.craft[0];
  const r = state.rng.next() * alive.length;
  return alive[r < alive.length / 2 ? 0 : 1 + Math.min(alive.length - 2, Math.floor(((r - alive.length / 2) / (alive.length / 2)) * (alive.length - 1)))];
}

export function createEscort(state: AirState, kind: EscortKind, x: number, y: number): Escort | null {
  if (state.escorts.length >= AIR_RUN.maxEscorts) return null;
  const d = ESCORTS[kind];
  const c = pickPrey(state);
  const heading = Math.atan2(c.y - y, c.x - x);
  const hp = Math.round(d.hp * state.stageMul.hp);
  const e: Escort = {
    id: state.nextId++,
    kind,
    x,
    y,
    vx: Math.cos(heading) * d.speed,
    vy: Math.sin(heading) * d.speed,
    heading,
    radius: d.radius,
    hp,
    maxHp: hp,
    speed: d.speed,
    turnRate: d.turnRate,
    contactDamage: d.contactDamage,
    xp: d.xp,
    alive: true,
    hitFlash: 0,
    fireTimer: d.fireInterval ? state.rng.range(0.6, d.fireInterval) : 0,
    aimLeft: 0,
    aimAngle: 0,
    fuse: -1,
    orbitAngle: 0,
    guarding: false,
    target: c,
    droneReady: 0,
  };
  state.escorts.push(e);
  return e;
}

function steerToward(e: Escort, tx: number, ty: number, dt: number): void {
  const want = Math.atan2(ty - e.y, tx - e.x);
  const diff = wrapAngle(want - e.heading);
  const turn = e.turnRate * dt;
  e.heading += Math.max(-turn, Math.min(turn, diff));
}

/** 요격정 행동 */
export function moveEscorts(state: AirState, dt: number): void {
  const lead = state.craft[0];
  const b = state.boss;
  const despawn2 = AIR_RUN.despawnDistance * AIR_RUN.despawnDistance;
  for (const e of state.escorts) {
    if (!e.alive) continue;
    // 쫓던 기체가 격추되면 편대장을 쫓는다
    if (!e.target.alive) e.target = lead;
    const c = e.target;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.droneReady > 0) e.droneReady = Math.max(0, e.droneReady - dt);
    const def = ESCORTS[e.kind];
    switch (e.kind) {
      case 'mine': {
        if (state.outcome) break;
        if (e.fuse < 0 && state.craft.some((o) => o.alive && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= (def.triggerRadius ?? 80) ** 2)) {
          e.fuse = def.fuse ?? 0.6;
          state.events.push({ type: 'mineArmed', x: e.x, y: e.y });
        }
        if (e.fuse >= 0) {
          e.fuse -= dt;
          if (e.fuse <= 0) {
            const r = def.blastRadius ?? 80;
            state.events.push({ type: 'explosion', x: e.x, y: e.y, radius: r, source: 'mine' });
            for (const o of state.craft) {
              if (o.alive && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= (r + o.radius) ** 2) {
                const before = o.hull;
                damageCraft(state, o, def.blastDamage ?? 20);
                tallyHit(state, 'mine', before - o.hull, 0);
              }
            }
            killEscort(state, e, false);
          }
        }
        break;
      }
      case 'gunship': {
        const dist = Math.hypot(c.x - e.x, c.y - e.y);
        const keep = def.keepDistance ?? 300;
        if (e.aimLeft > 0) {
          // 조준 예고: 정지하고 방향을 고정한다
          e.vx *= 0.9;
          e.vy *= 0.9;
          e.aimLeft -= dt;
          if (e.aimLeft <= 0 && !state.outcome) {
            const sp = (def.shotSpeed ?? 200) * state.stageMul.shotSpeed;
            fireEnemyShot(state, e.x, e.y, e.aimAngle, sp, def.shotRadius ?? 6, def.shotDamage ?? 8, false);
            e.fireTimer = (def.fireInterval ?? 2.4) * state.rng.range(0.85, 1.15);
          }
        } else {
          steerToward(e, c.x, c.y, dt);
          let sp = e.speed;
          let dir = e.heading;
          if (dist < keep - 50) dir += Math.PI; // 너무 가까우면 물러난다
          else if (dist < keep + 50) {
            dir += Math.PI / 2; // 유지 거리에서는 옆으로 돈다
            sp *= 0.6;
          }
          e.vx = Math.cos(dir) * sp;
          e.vy = Math.sin(dir) * sp;
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && dist < keep + 260 && c.alive) {
            e.aimLeft = def.aimTime ?? 0.5;
            e.aimAngle = Math.atan2(c.y - e.y, c.x - e.x);
          }
        }
        break;
      }
      case 'shield': {
        if (e.guarding && b && b.alive) {
          e.orbitAngle += 1.3 * dt;
          const orbit = b.radius + AIR_RUN.shieldOrbit;
          const tx = b.x + Math.cos(e.orbitAngle) * orbit;
          const ty = b.y + Math.sin(e.orbitAngle) * orbit;
          const k = Math.min(1, 6 * dt);
          e.vx = (tx - e.x) / Math.max(dt, 1e-6) * k;
          e.vy = (ty - e.y) / Math.max(dt, 1e-6) * k;
          e.heading = e.orbitAngle + Math.PI / 2;
        } else {
          e.guarding = false;
          steerToward(e, c.x, c.y, dt);
          e.vx = Math.cos(e.heading) * e.speed;
          e.vy = Math.sin(e.heading) * e.speed;
        }
        break;
      }
      default: {
        // 돌격정·군집 드론: 선회가 제한된 추적이라 빗나가면 크게 돌아온다
        steerToward(e, c.x, c.y, dt);
        e.vx = Math.cos(e.heading) * e.speed;
        e.vy = Math.sin(e.heading) * e.speed;
      }
    }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    // 멀리 벗어난 적은 정리한다 (보상 없음). 보스 호위 방패정은 남긴다
    if (!e.guarding && (e.x - lead.x) ** 2 + (e.y - lead.y) ** 2 > despawn2) {
      e.alive = false;
    }
  }
}

export function rebuildHash(state: AirState): void {
  state.hash.clear();
  for (const e of state.escorts) if (e.alive) state.hash.insert(e);
}

const near: Escort[] = [];

/** 요격정 접촉 피해. 돌격정·군집 드론은 부딪히면 함께 부서진다 (처치 보상 없음) */
export function applyContactDamage(state: AirState): void {
  for (const c of state.craft) {
    if (!c.alive || state.outcome) continue;
    state.hash.query(c.x, c.y, c.radius, near, 20);
    for (const e of near) {
      if (!e.alive || e.contactDamage <= 0) continue;
      const r = c.radius + e.radius;
      if ((e.x - c.x) ** 2 + (e.y - c.y) ** 2 > r * r) continue;
      const before = c.hull;
      const hit = damageCraft(state, c, e.contactDamage);
      tallyHit(state, e.kind, before - c.hull, 0);
      if (hit && (e.kind === 'rusher' || e.kind === 'swarm')) {
        state.events.push({ type: 'explosion', x: e.x, y: e.y, radius: e.radius * 2, source: 'craft' });
        killEscort(state, e, false);
      }
      if (!c.alive) break;
    }
  }
}

/** 받은 피해 출처 집계 (측정용, 판정에는 쓰지 않는다). 실제로 깎인 양이 0이면(무적·무시) 세지 않는다 */
export function tallyHit(state: AirState, source: string, damage: number, age: number): void {
  if (damage <= 0) return;
  const t = (state.stats.hitBy[source] ??= { damage: 0, hits: 0, age: 0 });
  t.damage += damage;
  t.hits += 1;
  t.age += age;
}

export function fireEnemyShot(
  state: AirState,
  x: number,
  y: number,
  angle: number,
  speed: number,
  radius: number,
  damage: number,
  boss: boolean,
  turret = false,
): void {
  if (state.enemyShots.length >= AIR_RUN.maxEnemyShots) return;
  state.enemyShots.push({
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius,
    damage,
    travelLeft: 1600,
    alive: true,
    boss,
    turret,
    bornAt: state.time,
  });
}

export function updateEnemyShots(state: AirState, dt: number): void {
  for (const s of state.enemyShots) {
    if (!s.alive) continue;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.travelLeft -= Math.hypot(s.vx, s.vy) * dt;
    if (s.travelLeft <= 0) {
      s.alive = false;
      continue;
    }
    for (const c of state.craft) {
      if (state.outcome) break;
      if (!c.alive || c.invuln > 0) continue; // 무적 중에는 탄이 통과한다
      const r = c.radius * 0.8 + s.radius; // 판정은 기체보다 조금 작게 (탄막 회피 감각)
      if ((s.x - c.x) ** 2 + (s.y - c.y) ** 2 > r * r) continue;
      s.alive = false;
      const before = c.hull;
      damageCraft(state, c, s.damage);
      tallyHit(state, s.turret ? 'turret' : s.boss ? 'pattern' : 'gunship', before - c.hull, state.time - (s.bornAt ?? state.time));
      break;
    }
  }
}
