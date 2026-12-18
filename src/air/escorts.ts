// 외계 요격정: 웨이브 생성, 이벤트 웨이브(군집·편대·기뢰), 행동, 접촉 피해, 적 탄.
import { AIR_RUN, ESCORTS, type EscortKind, type WaveSegment } from '../content/airWaves';
import { damageCraft } from './craft';
import { killEscort } from './combat';
import type { AirState, Escort } from './state';

const TAU = Math.PI * 2;
/** 화면 대각선 절반 + 여백: 이 거리에서 생성하면 화면 밖이다 */
const SPAWN_DIST = Math.hypot(AIR_RUN.viewWidth / 2, AIR_RUN.viewHeight / 2) + AIR_RUN.spawnMargin;

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function createEscort(state: AirState, kind: EscortKind, x: number, y: number): Escort | null {
  if (state.escorts.length >= AIR_RUN.maxEscorts) return null;
  const d = ESCORTS[kind];
  const c = state.craft[0];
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
    droneReady: 0,
  };
  state.escorts.push(e);
  return e;
}

/** 요격기 주변 화면 밖 무작위 지점. 60% 는 진행 방향(위쪽) 반원에서 온다 */
function spawnPoint(state: AirState): { x: number; y: number } {
  const c = state.craft[0];
  const front = state.rng.next() < 0.6;
  const a = front ? -Math.PI / 2 + state.rng.range(-Math.PI / 2, Math.PI / 2) : state.rng.range(0, TAU);
  return { x: c.x + Math.cos(a) * SPAWN_DIST, y: c.y + Math.sin(a) * SPAWN_DIST };
}

function currentSegment(state: AirState): WaveSegment | null {
  const b = state.boss;
  if (state.stage === 'approach') return state.ufo.approach;
  if (state.stage === 'breach') return state.ufo.breach;
  if (b && b.alive && b.escapeLeft < 0 && b.dyingLeft < 0) return state.ufo.bossEscorts;
  return null;
}

/** 일반 웨이브 생성과 추격 거리 기준 이벤트 웨이브 */
export function updateSpawning(state: AirState, dt: number): void {
  const seg = currentSegment(state);
  if (seg) {
    state.spawnAcc += seg.rate * state.stageMul.spawnRate * dt;
    while (state.spawnAcc >= 1) {
      state.spawnAcc -= 1;
      const kind = state.rng.weighted(seg.weights);
      const p = spawnPoint(state);
      createEscort(state, kind, p.x, p.y);
    }
  }
  if (state.stage === 'intercept') return;
  const c = state.craft[0];
  while (state.pendingSwarms.length > 0 && state.pursuit >= state.pendingSwarms[0]) {
    state.pendingSwarms.shift();
    const [lo, hi] = AIR_RUN.swarmSize;
    const n = Math.round(state.rng.range(lo, hi));
    const a0 = state.rng.range(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU;
      createEscort(state, 'swarm', c.x + Math.cos(a) * AIR_RUN.swarmRadius, c.y + Math.sin(a) * AIR_RUN.swarmRadius);
    }
    state.events.push({ type: 'swarmIncoming' });
  }
  while (state.pendingFormations.length > 0 && state.pursuit >= state.pendingFormations[0]) {
    state.pendingFormations.shift();
    const n = AIR_RUN.formationSize;
    for (let i = 0; i < n; i++) {
      createEscort(state, 'gunship', c.x + (i - (n - 1) / 2) * 90, c.y - SPAWN_DIST * 0.75);
    }
  }
  while (state.pendingMines.length > 0 && state.pursuit >= state.pendingMines[0]) {
    state.pendingMines.shift();
    for (let i = 0; i < AIR_RUN.mineFieldSize; i++) {
      const a = -Math.PI / 2 + state.rng.range(-1.1, 1.1);
      const d = state.rng.range(380, 680);
      createEscort(state, 'mine', c.x + Math.cos(a) * d, c.y + Math.sin(a) * d);
    }
  }
}

function steerToward(e: Escort, tx: number, ty: number, dt: number): void {
  const want = Math.atan2(ty - e.y, tx - e.x);
  const diff = wrapAngle(want - e.heading);
  const turn = e.turnRate * dt;
  e.heading += Math.max(-turn, Math.min(turn, diff));
}

/** 요격정 행동 */
export function moveEscorts(state: AirState, dt: number): void {
  const c = state.craft[0];
  const b = state.boss;
  const despawn2 = AIR_RUN.despawnDistance * AIR_RUN.despawnDistance;
  for (const e of state.escorts) {
    if (!e.alive) continue;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.droneReady > 0) e.droneReady = Math.max(0, e.droneReady - dt);
    const def = ESCORTS[e.kind];
    switch (e.kind) {
      case 'mine': {
        if (state.outcome) break;
        const d2 = (c.x - e.x) ** 2 + (c.y - e.y) ** 2;
        if (e.fuse < 0 && c.alive && d2 <= (def.triggerRadius ?? 80) ** 2) {
          e.fuse = def.fuse ?? 0.6;
          state.events.push({ type: 'mineArmed', x: e.x, y: e.y });
        }
        if (e.fuse >= 0) {
          e.fuse -= dt;
          if (e.fuse <= 0) {
            const r = def.blastRadius ?? 80;
            state.events.push({ type: 'explosion', x: e.x, y: e.y, radius: r, source: 'mine' });
            if (c.alive && (c.x - e.x) ** 2 + (c.y - e.y) ** 2 <= (r + c.radius) ** 2) damageCraft(state, c, def.blastDamage ?? 20);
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
          const tx = b.x + Math.cos(e.orbitAngle) * AIR_RUN.shieldOrbit;
          const ty = b.y + Math.sin(e.orbitAngle) * AIR_RUN.shieldOrbit;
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
    if (!e.guarding && (e.x - c.x) ** 2 + (e.y - c.y) ** 2 > despawn2) {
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
      if (damageCraft(state, c, e.contactDamage) && (e.kind === 'rusher' || e.kind === 'swarm')) {
        state.events.push({ type: 'explosion', x: e.x, y: e.y, radius: e.radius * 2, source: 'craft' });
        killEscort(state, e, false);
      }
      if (!c.alive) break;
    }
  }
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
  });
}

export function updateEnemyShots(state: AirState, dt: number): void {
  const c = state.craft[0];
  for (const s of state.enemyShots) {
    if (!s.alive) continue;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.travelLeft -= Math.hypot(s.vx, s.vy) * dt;
    if (s.travelLeft <= 0) {
      s.alive = false;
      continue;
    }
    if (!c.alive || state.outcome) continue;
    const r = c.radius * 0.8 + s.radius; // 판정은 기체보다 조금 작게 (탄막 회피 감각)
    if ((s.x - c.x) ** 2 + (s.y - c.y) ** 2 <= r * r) {
      if (c.invuln > 0) continue; // 무적 중에는 탄이 통과한다
      s.alive = false;
      damageCraft(state, c, s.damage);
    }
  }
}
