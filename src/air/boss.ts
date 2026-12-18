// 메인 우주선(보스): 추격 거리 100% 등장, 접촉 시간, 페이즈별 예고 탄막, 방패정 보호막, 이탈·격추.
import { AIR_RUN, BOSS_PATTERNS, type BossPatternDef } from '../content/airWaves';
import { createEscort, fireEnemyShot } from './escorts';
import type { AirState, Boss } from './state';

const DEG = Math.PI / 180;

/** 추격 거리 진행과 단계 전환. 보스 등장도 여기서 한다 */
export function updatePursuit(state: AirState, dt: number): void {
  if (state.stage === 'intercept') return;
  state.pursuit = Math.min(1, state.pursuit + dt / state.approachSec);
  if (state.stage === 'approach' && state.pursuit >= AIR_RUN.breachAt) {
    state.stage = 'breach';
    state.events.push({ type: 'stageChanged', stage: 'breach' });
  }
  if (state.pursuit >= 1) spawnBoss(state);
}

export function spawnBoss(state: AirState): void {
  if (state.boss) return;
  const c = state.craft[0];
  const u = state.ufo;
  const maxHp = Math.round(u.bossHp * state.stageMul.hp);
  const boss: Boss = {
    x: c.x,
    y: c.y - 760,
    vx: 0,
    vy: 0,
    radius: u.bossRadius,
    hp: Math.max(1, Math.round(maxHp * state.bossHpFracStart)),
    maxHp,
    phase: 0,
    attack: null,
    gap: 2.2, // 진입 후 첫 패턴까지 여유
    patternIndex: 0,
    sway: 0,
    hitFlash: 0,
    shielded: false,
    escapeLeft: -1,
    dyingLeft: -1,
    alive: true,
  };
  boss.phase = phaseFor(state, boss);
  state.boss = boss;
  state.stage = 'intercept';
  state.pursuit = 1;
  state.contactLeft = u.contactSec;
  state.spawnAcc = 0;
  for (let i = 0; i < u.shieldCraft; i++) {
    const a = (i / u.shieldCraft) * Math.PI * 2;
    const e = createEscort(state, 'shield', boss.x + Math.cos(a) * AIR_RUN.shieldOrbit, boss.y + Math.sin(a) * AIR_RUN.shieldOrbit);
    if (e) {
      e.guarding = true;
      e.orbitAngle = a;
    }
  }
  boss.shielded = state.escorts.some((e) => e.alive && e.guarding);
  state.events.push({ type: 'stageChanged', stage: 'intercept' });
  state.events.push({ type: 'bossSpawned', x: boss.x, y: boss.y });
}

function phaseFor(state: AirState, b: Boss): number {
  const n = state.ufo.phases.length;
  return Math.min(n - 1, Math.floor((1 - b.hp / b.maxHp) * n));
}

function angleTo(b: Boss, x: number, y: number): number {
  return Math.atan2(y - b.y, x - b.x);
}

/** 한 번 발사 (원형·부채꼴) */
function volley(state: AirState, b: Boss, p: BossPatternDef, base: number): void {
  const speed = p.shotSpeed * state.stageMul.shotSpeed;
  if (p.spreadDeg >= 360) {
    for (let i = 0; i < p.shots; i++) {
      fireEnemyShot(state, b.x, b.y, base + (i / p.shots) * Math.PI * 2, speed, p.shotRadius, p.damage, true);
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
  const c = state.craft[0];
  if (!b.attack) {
    b.gap -= dt;
    if (b.gap > 0) return;
    const list = state.ufo.phases[b.phase];
    const id = list[b.patternIndex % list.length];
    b.patternIndex += 1;
    const p = BOSS_PATTERNS[id];
    const angle = p.aim === 'none' ? state.rng.range(0, Math.PI * 2) : angleTo(b, c.x, c.y);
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

export function updateBoss(state: AirState, dt: number): void {
  const b = state.boss;
  if (!b || !b.alive) return;
  const c = state.craft[0];
  if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
  // 격추 연출: 제자리에서 천천히 떨어진다
  if (b.dyingLeft >= 0) {
    b.dyingLeft -= dt;
    b.y += 40 * dt;
    return;
  }
  // 이탈: 위쪽으로 가속해 빠져나간다
  if (b.escapeLeft >= 0) {
    b.escapeLeft -= dt;
    const t = AIR_RUN.bossEscapeTime - b.escapeLeft;
    b.y -= (200 + 900 * t) * dt;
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
      state.events.push({ type: 'bossEscaping' });
      return;
    }
  }
  // 요격기 위쪽 유지 위치로 좌우로 흔들리며 이동한다 (예고 중에는 느리게)
  b.sway += dt * 0.55 * state.ufo.bossAgility;
  const tx = c.x + Math.sin(b.sway) * AIR_RUN.bossSwayWidth;
  const ty = c.y - AIR_RUN.bossHoldDistance + Math.sin(b.sway * 2.3) * 40;
  const speed = AIR_RUN.bossSpeed * Math.sqrt(state.ufo.bossAgility) * (b.attack && b.attack.t < BOSS_PATTERNS[b.attack.pattern].telegraph ? 0.4 : 1);
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy);
  const stepLen = Math.min(d, speed * dt);
  b.vx = d > 1e-6 ? ((dx / d) * stepLen) / dt : 0;
  b.vy = d > 1e-6 ? ((dy / d) * stepLen) / dt : 0;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // 페이즈
  const ph = phaseFor(state, b);
  if (ph > b.phase) {
    b.phase = ph;
    b.patternIndex = 0;
    state.events.push({ type: 'bossPhase', phase: ph });
  }
  // 방패정 보호막
  const shielded = state.escorts.some((e) => e.alive && e.guarding);
  if (b.shielded && !shielded) state.events.push({ type: 'bossShieldDown' });
  b.shielded = shielded;
  if (!state.outcome) updateAttack(state, b, dt);
}
