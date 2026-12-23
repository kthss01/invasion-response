// 모선(탐지된 큰 비행체, 결정 41): 출격 직후부터 전장에 있다.
// 요격기 주위를 돌며 반격(포탑·예고 탄막)하고, 출격구에서 작은 비행체를 계속 내보낸다.
// HP 가 줄수록 발진이 거세지고(위협 단계), 교전 시간이 다 되면 이탈한다. 격추하면 승리.
import { AIR_WING } from '../content/aircraft';
import { AIR_RUN, BOSS_PARTS, BOSS_PATTERNS, ESCORTS, type BossPatternDef, type EscortKind } from '../content/airWaves';
import { updateMissileLaunch } from './enemyMissiles';
import { createEscort, fireEnemyShot } from './escorts';
import { hangarPos, liveHangars, turretAlive, turretPos } from './parts';
import { makeMothership, phaseForHp, stageForHp, type AirState, type Boss, type Craft } from './state';
import { updateCrash } from './crash';


const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/**
 * 모선이 없으면 요격기 위쪽에 만든다 (디버그 훅·옛 호출 호환). 이미 있으면 아무것도 하지 않는다.
 * 새 구조에서는 createAirRun 이 모선을 만들므로 보통은 부를 필요가 없다.
 */
export function spawnBoss(state: AirState): void {
  if (state.boss) return;
  const c = state.craft[0];
  const b = makeMothership(state.ufo, state.stageMul.hp * (1 + AIR_WING.bossHpPer * (state.wingSize - 1)), state.bossHpFracStart);
  b.x += c.x;
  b.y += c.y;
  state.boss = b;
  state.events.push({ type: 'bossSpawned', x: b.x, y: b.y });
}

/** 교전 진행도 0~1: 모선 손상과 경과 시간 중 큰 쪽 (군집·편대·기뢰 시점) */
export function engagementProgress(state: AirState): number {
  const b = state.boss;
  const dmg = b ? 1 - b.hp / b.maxHp : 0;
  return Math.max(dmg, 1 - state.contactLeft / state.ufo.timeSec);
}

export { hangarPos, turretPos } from './parts';

function angleTo(b: { x: number; y: number }, x: number, y: number): number {
  return Math.atan2(y - b.y, x - b.x);
}

/** 살아 있는 기체 가운데 i 번째 (편대면 포탑·탄막이 서로 다른 기체를 노린다) */
function preyAt(state: AirState, i: number): Craft {
  if (state.craft.length === 1) return state.craft[0];
  const alive = state.craft.filter((c) => c.alive);
  return alive[i % Math.max(1, alive.length)] ?? state.craft[0];
}

/** 한 번 발사 (원형·부채꼴) */
function volley(state: AirState, b: Boss, p: BossPatternDef, base: number): void {
  const speed = p.shotSpeed * state.stageMul.shotSpeed;
  if (p.spreadDeg >= 360) {
    for (let i = 0; i < p.shots; i++) {
      fireEnemyShot(state, b.x, b.y, base + (i / p.shots) * TAU, speed, p.shotRadius, p.damage, true);
    }
  } else {
    const step = p.shots > 1 ? (p.spreadDeg * DEG) / (p.shots - 1) : 0;
    for (let i = 0; i < p.shots; i++) {
      fireEnemyShot(state, b.x, b.y, base + (i - (p.shots - 1) / 2) * step, speed, p.shotRadius, p.damage, true);
    }
  }
  state.events.push({ type: 'bossFire', pattern: p.id, x: b.x, y: b.y });
}

/** 탄막 패턴 진행: 예고(방향 고정) → 발사 → 휴식 */
function updateAttack(state: AirState, b: Boss, dt: number): void {
  // 조준 탄막은 세 번에 한 번 동료를 노린다
  const c = preyAt(state, b.patternIndex % 3 === 2 ? 1 : 0);
  if (!b.attack) {
    b.gap -= dt;
    if (b.gap > 0) return;
    const list = state.ufo.phases[b.phase];
    const id = list[b.patternIndex % list.length];
    b.patternIndex += 1;
    const p = BOSS_PATTERNS[id];
    const angle = p.aim === 'none' ? state.rng.range(0, TAU) : angleTo(b, c.x, c.y);
    b.attack = { pattern: id, t: 0, angle, fired: 0 };
    state.events.push({ type: 'bossTelegraph', pattern: id, x: b.x, y: b.y, angle });
    return;
  }
  const a = b.attack;
  const p = BOSS_PATTERNS[a.pattern];
  a.t += dt;
  while (a.fired < p.volleys) {
    const at = p.telegraph + (p.volleys > 1 ? (a.fired * p.duration) / (p.volleys - 1) : 0);
    if (a.t < at) break;
    let base = a.angle;
    if (p.aim === 'track') base = angleTo(b, c.x, c.y);
    else if (p.aim === 'none') base = a.angle + a.fired * p.spinDeg * DEG;
    volley(state, b, p, base);
    a.fired += 1;
  }
  if (a.fired >= p.volleys && a.t >= p.telegraph + p.duration) {
    b.attack = null;
    b.gap = state.ufo.patternGap * Math.pow(0.85, b.phase);
  }
}

/** 선체 포탑: 사거리 안이면 요격기를 조준해 짧게 연사 */
function updateTurrets(state: AirState, b: Boss, dt: number): void {
  const t = state.ufo.turrets;
  if (t.count <= 0) return;
  if (b.turretBurstLeft > 0) {
    b.turretBurstTimer -= dt;
    while (b.turretBurstLeft > 0 && b.turretBurstTimer <= 0) {
      b.turretBurstLeft -= 1;
      b.turretBurstTimer += 0.12;
      const speed = t.shotSpeed * state.stageMul.shotSpeed;
      for (let i = 0; i < t.count; i++) {
        if (!turretAlive(b, i)) continue; // 부서진 포탑은 쏘지 않는다
        const p = turretPos(b, i, t.count);
        const c = preyAt(state, i);
        if (Math.hypot(c.x - p.x, c.y - p.y) > t.range) continue;
        fireEnemyShot(state, p.x, p.y, angleTo(p, c.x, c.y), speed, 5, t.damage, true, true);
        state.events.push({ type: 'turretFire', x: p.x, y: p.y });
      }
    }
    return;
  }
  b.turretTimer -= dt;
  if (b.turretTimer > 0) return;
  b.turretTimer = t.interval * state.rng.range(0.85, 1.15);
  if (!state.craft.some((c) => c.alive && Math.hypot(c.x - b.x, c.y - b.y) <= t.range + b.radius)) return;
  b.turretBurstLeft = t.burst;
  b.turretBurstTimer = 0;
}

/** 발진 간격: HP 가 줄수록 짧아지고(모선이 다급해진다), 출격구를 부술수록 길어진다 */
export function launchInterval(state: AirState, b: Boss): number {
  const dmg = 1 - b.hp / b.maxHp;
  const f = BOSS_PARTS.launchFloor;
  const open = b.hangars > 1 ? f + (1 - f) * ((liveHangars(b).length - 1) / (b.hangars - 1)) : 1;
  return state.ufo.launch.interval / ((1 + AIR_RUN.launchRamp * dmg) * state.stageMul.spawnRate * open);
}

/** 출격구에서 비행체를 내보낸다. 바깥쪽으로 튀어나온 뒤 각자 요격기를 쫓는다 */
function launchFrom(state: AirState, b: Boss, hangar: number, kind: EscortKind, count: number): number {
  const h = hangarPos(b, hangar);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const a = h.angle + (i - (count - 1) / 2) * 0.35;
    const e = createEscort(state, kind, h.x + Math.cos(a) * 6, h.y + Math.sin(a) * 6);
    if (!e) break;
    // 발진 직후는 출격구 바깥 방향으로 나간다
    e.heading = a;
    const sp = Math.max(ESCORTS[kind].speed, 120) * 1.3;
    e.vx = Math.cos(a) * sp;
    e.vy = Math.sin(a) * sp;
    n++;
  }
  return n;
}

function updateLaunches(state: AirState, b: Boss, dt: number): void {
  if (b.launchOpen >= 0) {
    b.launchOpen -= dt;
    if (b.launchOpen < 0) {
      for (const i of b.launchHangars) {
        if (!liveHangars(b).includes(i)) continue; // 예고 중에 부서지면 나오지 못한다
        const kind = state.rng.weighted(state.ufo.launch.weights);
        const n = launchFrom(state, b, i, kind, b.launchCount);
        const h = hangarPos(b, i);
        if (n > 0) state.events.push({ type: 'hangarLaunch', x: h.x, y: h.y, count: n, kind });
      }
      b.launchTimer = launchInterval(state, b);
    }
    return;
  }
  b.launchTimer -= dt;
  if (b.launchTimer > 0) return;
  const [lo, hi] = state.ufo.launch.group;
  const live = liveHangars(b);
  const first = Math.min(live.length - 1, Math.floor(state.rng.next() * live.length));
  const total = state.rng.range(lo, hi) * (1 + AIR_WING.launchPer * (state.wingSize - 1));
  // 편대가 크면 여러 출격구가 함께 열려 여러 방향에서 온다 (4.15)
  const open = Math.min(live.length, state.wingSize);
  b.launchHangars = [];
  for (let i = 0; i < open; i++) b.launchHangars.push(live[(first + Math.floor((i * live.length) / open)) % live.length]);
  b.launchHangar = b.launchHangars[0];
  b.launchCount = Math.max(1, Math.round(total / open));
  b.launchOpen = AIR_RUN.launchTelegraph;
  for (const i of b.launchHangars) {
    const h = hangarPos(b, i);
    state.events.push({ type: 'hangarOpen', x: h.x, y: h.y, count: b.launchCount });
  }
}

/** 방패정 전개: 모든 출격구에서 하나씩 나와 모선 둘레를 돈다 */
function deployShields(state: AirState, b: Boss, count: number): void {
  let n = 0;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const orbit = b.radius + AIR_RUN.shieldOrbit;
    const e = createEscort(state, 'shield', b.x + Math.cos(a) * orbit * 0.4, b.y + Math.sin(a) * orbit * 0.4);
    if (e) {
      e.guarding = true;
      e.orbitAngle = a;
      n++;
    }
  }
  if (n > 0) {
    b.shielded = true;
    state.events.push({ type: 'shieldDeployed', count: n });
  }
}

/** 진행도 기준 이벤트: 군집 드론 떼(모선에서 사방으로 방출), 사격정 편대, 기뢰 살포 */
function updateWaveEvents(state: AirState, b: Boss): void {
  const prog = engagementProgress(state);
  while (state.pendingSwarms.length > 0 && prog >= state.pendingSwarms[0]) {
    state.pendingSwarms.shift();
    const [lo, hi] = AIR_RUN.swarmSize;
    const n = Math.round(state.rng.range(lo, hi));
    const a0 = state.rng.range(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU;
      const e = createEscort(state, 'swarm', b.x + Math.cos(a) * b.radius, b.y + Math.sin(a) * b.radius);
      if (!e) break;
      e.heading = a;
      e.vx = Math.cos(a) * e.speed;
      e.vy = Math.sin(a) * e.speed;
    }
    state.events.push({ type: 'swarmIncoming' });
  }
  while (state.pendingFormations.length > 0 && prog >= state.pendingFormations[0]) {
    state.pendingFormations.shift();
    // 요격기에 가장 가까운 살아 있는 출격구에서 편대가 나온다
    const c = state.craft[0];
    let best = 0;
    let bestD = Infinity;
    for (const i of liveHangars(b)) {
      const h = hangarPos(b, i);
      const d = Math.hypot(h.x - c.x, h.y - c.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const n = launchFrom(state, b, best, 'gunship', AIR_RUN.formationSize);
    const h = hangarPos(b, best);
    if (n > 0) state.events.push({ type: 'hangarLaunch', x: h.x, y: h.y, count: n, kind: 'gunship' });
  }
  while (state.pendingMines.length > 0 && prog >= state.pendingMines[0]) {
    state.pendingMines.shift();
    // 모선 둘레에 기뢰를 뿌린다
    for (let i = 0; i < AIR_RUN.mineFieldSize; i++) {
      const a = state.rng.range(0, TAU);
      const d = b.radius + state.rng.range(90, 260);
      createEscort(state, 'mine', b.x + Math.cos(a) * d, b.y + Math.sin(a) * d);
    }
  }
}

/** 페이즈가 오르면 설정에 따라 방패정을 다시 전개한다 */
function onPhaseUp(state: AirState, b: Boss): void {
  if (state.ufo.shieldRedeploy && state.ufo.shieldCraft > 0) b.shieldPending = state.ufo.shieldCraft;
}

/** 모선 이동: 요격기 주위 일정 거리를 돌며(방향을 가끔 바꾼다) 흔들린다. 속도 상한이 있어 따라잡을 수 있다 */
function moveMothership(state: AirState, b: Boss, dt: number): void {
  const c = state.craft[0];
  const ag = state.ufo.bossAgility;
  b.sway += dt * 0.55 * ag;
  // 도는 방향이 천천히 바뀐다 (sin 의 부호)
  b.orbitAngle += dt * 0.22 * ag * Math.sin(b.sway * 0.37);
  const dist = AIR_RUN.bossOrbitDistance + Math.sin(b.sway * 1.3) * AIR_RUN.bossOrbitSwing;
  const tx = c.x + Math.cos(b.orbitAngle) * dist;
  const ty = c.y + Math.sin(b.orbitAngle) * dist;
  const slow = b.attack && b.attack.t < BOSS_PATTERNS[b.attack.pattern].telegraph ? 0.4 : 1;
  const speed = AIR_RUN.bossSpeed * Math.sqrt(ag) * slow;
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy);
  const stepLen = Math.min(d, speed * dt);
  b.vx = d > 1e-6 ? ((dx / d) * stepLen) / dt : 0;
  b.vy = d > 1e-6 ? ((dy / d) * stepLen) / dt : 0;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
}

export function updateBoss(state: AirState, dt: number): void {
  const b = state.boss;
  if (!b || !b.alive) return;
  const c = state.craft[0];
  if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
  for (const p of b.parts) if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
  // 격추 추락 연출 (결정 48, src/air/crash.ts)
  if (b.dyingLeft >= 0) {
    updateCrash(state, b, dt);
    return;
  }
  // 이탈: 요격기 반대쪽으로 가속해 빠져나간다
  if (b.escapeLeft >= 0) {
    b.escapeLeft -= dt;
    const t = AIR_RUN.bossEscapeTime - b.escapeLeft;
    const away = Math.atan2(b.y - c.y, b.x - c.x);
    const sp = 200 + 900 * t;
    b.x += Math.cos(away) * sp * dt;
    b.y += Math.sin(away) * sp * dt;
    if (b.escapeLeft <= 0 && !state.outcome) {
      state.outcome = 'escaped';
      state.endingLeft = 0;
    }
    return;
  }
  if (!state.outcome) {
    state.contactLeft = Math.max(0, state.contactLeft - dt);
    if (state.contactLeft <= 0) {
      b.escapeLeft = AIR_RUN.bossEscapeTime;
      b.attack = null;
      b.launchOpen = -1;
      b.missileOpen = -1;
      state.events.push({ type: 'bossEscaping' });
      return;
    }
  }
  moveMothership(state, b, dt);
  // 페이즈·위협 단계
  const frac = b.hp / b.maxHp;
  const ph = phaseForHp(state.ufo, frac);
  if (ph > b.phase) {
    b.phase = ph;
    b.patternIndex = 0;
    state.events.push({ type: 'bossPhase', phase: ph });
    onPhaseUp(state, b);
  }
  const stage = stageForHp(frac);
  if (stage !== state.stage) {
    state.stage = stage;
    state.events.push({ type: 'stageChanged', stage });
  }
  // 방패정 전개·보호막
  if (b.shieldPending > 0 && state.time >= AIR_RUN.shieldDeployAt) {
    const n = b.shieldPending;
    b.shieldPending = 0;
    deployShields(state, b, n);
  }
  const shielded = b.shieldPending > 0 || state.escorts.some((e) => e.alive && e.guarding);
  if (b.shielded && !shielded) state.events.push({ type: 'bossShieldDown' });
  b.shielded = shielded;
  if (state.outcome) return;
  updateLaunches(state, b, dt);
  updateWaveEvents(state, b);
  updateTurrets(state, b, dt);
  updateMissileLaunch(state, b, dt);
  updateAttack(state, b, dt);
}
