// 요격기: 파생 능력치, 관성 이동·회피 기동·부스트(결정 42), 보조 모듈 사용, 피격 처리.
import { AIR_CARD_VALUES as CV, AIR_CONTROL, AIR_MODULES } from '../content/aircraft';
import { AIR_RUN } from '../content/airWaves';
import type { AirState, Craft } from './state';

function moduleOf(state: AirState, id: string) {
  return state.modules.find((m) => m.id === id) ?? null;
}

function lvl(state: AirState, id: keyof AirState['cards']): number {
  return state.cards[id] ?? 0;
}

/** 최고 속도 (기체 기록 × 카드 × 증강 추진기) */
export function craftMaxSpeed(state: AirState, c: Craft): number {
  const thruster = moduleOf(state, 'mod-thruster') ? (AIR_MODULES['mod-thruster'].speedMul ?? 1) : 1;
  return c.baseSpeed * (1 + CV.speedPerLevel * lvl(state, 'speed')) * thruster;
}

/** 기동 0~100 */
export function craftAgility(state: AirState, c: Craft): number {
  const thruster = moduleOf(state, 'mod-thruster') ? (AIR_MODULES['mod-thruster'].agilityAdd ?? 0) : 0;
  return Math.min(100, c.baseAgility + CV.agilityPerLevel * lvl(state, 'agility') + thruster);
}

export function magnetRadius(state: AirState): number {
  return AIR_RUN.magnetRadius * (1 + CV.magnetPerLevel * lvl(state, 'magnet'));
}

/** 받는 피해 감소 비율 (장갑판 + 카드), 상한 60% */
export function damageReduction(state: AirState): number {
  if (!moduleOf(state, 'mod-plating')) return 0;
  const base = AIR_MODULES['mod-plating'].damageReduction ?? 0;
  return Math.min(0.6, base + CV.module.platingReduction * lvl(state, 'mod-plating'));
}

/** 조준 보정기 효과 중인가 */
export function aimAssistActive(state: AirState): boolean {
  const m = moduleOf(state, 'mod-aim');
  return m !== null && m.activeLeft > 0;
}

/** 회피 기동 재사용 대기 (회피 장치·카드 반영) */
export function rollCooldown(state: AirState): number {
  const dodge = moduleOf(state, 'mod-dodge') ? (AIR_MODULES['mod-dodge'].rollCooldownMul ?? 1) : 1;
  return AIR_CONTROL.rollCooldown * dodge * Math.max(0.4, 1 - CV.module.dodgeCooldown * lvl(state, 'mod-dodge'));
}

/** 회피 기동 무적 시간 */
function rollInvuln(state: AirState): number {
  return AIR_CONTROL.rollInvuln + (moduleOf(state, 'mod-dodge') ? (AIR_MODULES['mod-dodge'].rollInvulnAdd ?? 0) : 0);
}

/**
 * 관성 이동 (결정 42). 입력 방향 최고 속도로 빠르게 가감속하고, 반대 방향 입력은 더 세게 꺾는다.
 * 입력이 없으면 기수 방향으로 아주 천천히 표류한다(제자리 유지에 가깝다). 부스트 중에는 최고 속도·가속이 오른다.
 * 회피 기동 중에는 정해진 방향으로 빠르게 미끄러진다.
 */
export function updateCraft(state: AirState, dt: number): void {
  for (const m of state.modules) {
    if (m.cooldown > 0) m.cooldown = Math.max(0, m.cooldown - dt);
    if (m.activeLeft > 0) m.activeLeft = Math.max(0, m.activeLeft - dt);
  }
  const K = AIR_CONTROL;
  for (const c of state.craft) {
    if (!c.alive) continue;
    if (c.invuln > 0) c.invuln = Math.max(0, c.invuln - dt);
    // 회피 기동 충전
    if (c.rollCharges < c.rollMax) {
      c.rollTimer -= dt;
      if (c.rollTimer <= 0) {
        c.rollCharges += 1;
        c.rollTimer = c.rollCharges < c.rollMax ? rollCooldown(state) : 0;
      }
    }
    // 부스트 게이지
    const moving = state.moveX !== 0 || state.moveY !== 0;
    const wantBoost = state.boostHeld && moving && c.dashLeft <= 0;
    if (c.boosting && (!wantBoost || c.boost <= 0)) {
      c.boosting = false;
      c.boostDelay = K.boostRegenDelay;
      state.events.push({ type: 'boost', on: false });
    } else if (!c.boosting && wantBoost && c.boost >= K.boostMin) {
      c.boosting = true;
      state.events.push({ type: 'boost', on: true });
    }
    if (c.boosting) c.boost = Math.max(0, c.boost - K.boostDrain * dt);
    else if (c.boostDelay > 0) c.boostDelay = Math.max(0, c.boostDelay - dt);
    else c.boost = Math.min(1, c.boost + K.boostRegen * dt);

    const baseMax = craftMaxSpeed(state, c);
    const maxSpeed = c.boosting ? baseMax * K.boostMul : baseMax;
    const agility = craftAgility(state, c);
    if (c.dashLeft > 0) {
      c.dashLeft = Math.max(0, c.dashLeft - dt);
      const dashSpeed = baseMax * K.rollSpeedMul;
      c.vx = c.dashX * dashSpeed;
      c.vy = c.dashY * dashSpeed;
      // 회피가 끝나면 최고 속도로 이어 간다 (튀어 나가지 않게)
      if (c.dashLeft <= 0) {
        c.vx = c.dashX * baseMax;
        c.vy = c.dashY * baseMax;
      }
    } else {
      let tx: number;
      let ty: number;
      if (moving) {
        tx = state.moveX * maxSpeed;
        ty = state.moveY * maxSpeed;
      } else {
        tx = Math.cos(c.heading) * baseMax * AIR_RUN.driftFrac;
        ty = Math.sin(c.heading) * baseMax * AIR_RUN.driftFrac;
      }
      let accel = maxSpeed * (K.accelBase + agility / K.accelPerAgility) * dt;
      if (c.boosting) accel *= K.boostAccelMul;
      // 반대 방향 입력(현재 속도와 둔각)이면 더 세게 꺾는다
      if (moving && c.vx * state.moveX + c.vy * state.moveY < 0) accel *= K.counterSteer;
      const dx = tx - c.vx;
      const dy = ty - c.vy;
      const d = Math.hypot(dx, dy);
      if (d <= accel) {
        c.vx = tx;
        c.vy = ty;
      } else {
        c.vx += (dx / d) * accel;
        c.vy += (dy / d) * accel;
      }
    }
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    // 기수 선회: 이동 방향을 따른다 (조준은 기수와 따로 움직인다)
    const sp = Math.hypot(c.vx, c.vy);
    if (sp > 20) {
      const want = Math.atan2(c.vy, c.vx);
      let diff = want - c.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const turn = (K.turnBase + agility / K.turnPerAgility) * dt;
      c.heading += Math.max(-turn, Math.min(turn, diff));
    }
  }
}

/**
 * 회피 기동 (Space·우클릭, 결정 42). 이동 입력 방향(없으면 기수 방향)으로 짧게 미끄러지며 무적.
 * 횟수를 다 쓰면 재사용 대기 동안 충전된다. 사용했으면 true.
 */
export function airRoll(state: AirState): boolean {
  if (state.phase !== 'playing' || state.outcome) return false;
  const c = state.craft[0];
  if (!c?.alive || c.dashLeft > 0 || c.rollCharges <= 0) return false;
  let dx = state.moveX;
  let dy = state.moveY;
  if (dx === 0 && dy === 0) {
    dx = Math.cos(c.heading);
    dy = Math.sin(c.heading);
  }
  const len = Math.hypot(dx, dy) || 1;
  c.dashX = dx / len;
  c.dashY = dy / len;
  c.dashLeft = AIR_CONTROL.rollTime;
  c.invuln = Math.max(c.invuln, rollInvuln(state));
  if (c.rollCharges === c.rollMax) c.rollTimer = rollCooldown(state);
  c.rollCharges -= 1;
  state.events.push({ type: 'roll', x: c.x, y: c.y });
  return true;
}

/**
 * 능동 모듈 사용. key 0 = Q, 1 = E (Space 는 회피 기동). 사용했으면 true.
 * 종료 연출 중이거나 레벨업 선택 중에는 쓸 수 없다.
 */
export function useModule(state: AirState, key: number): boolean {
  if (state.phase !== 'playing' || state.outcome) return false;
  const m = state.modules.find((x) => x.key === key);
  const c = state.craft[0];
  if (!m || !c?.alive) return false;
  const def = AIR_MODULES[m.id];
  if (def.kind !== 'active' || m.cooldown > 0 || m.charges <= 0) return false;
  if (m.id === 'mod-track') {
    const b = state.boss;
    if (!b || !b.alive || b.escapeLeft >= 0 || b.dyingLeft >= 0) return false;
    state.contactLeft += (def.contactBonus ?? 0) + CV.module.trackBonus * lvl(state, 'mod-track');
  } else if (m.id === 'mod-aim') {
    m.activeLeft = def.duration ?? 6;
  }
  if (def.cooldown) m.cooldown = def.cooldown;
  if (def.charges !== undefined) m.charges -= 1;
  state.events.push({ type: 'moduleUsed', module: m.id });
  return true;
}

/** 요격기 피격. 무적·종료 연출 중에는 무시한다. 실제로 피해를 받았으면 true */
export function damageCraft(state: AirState, c: Craft, amount: number): boolean {
  if (!c.alive || c.invuln > 0 || state.outcome) return false;
  if (state.sandbox?.invincible) return false; // 테스트 모드 무적 (결정 40)
  const dmg = Math.max(1, Math.round(amount * (1 - damageReduction(state))));
  c.hull = Math.max(0, c.hull - dmg);
  c.invuln = AIR_RUN.craftInvuln;
  state.stats.damageTaken += dmg;
  state.events.push({ type: 'craftHit', x: c.x, y: c.y, amount: dmg });
  // 채프: 피격 시 주변 적 탄 제거
  const chaff = lvl(state, 'chaff');
  if (chaff > 0 && state.chaffTimer <= 0) {
    const r = CV.chaff.radius;
    for (const s of state.enemyShots) {
      if (s.alive && (s.x - c.x) ** 2 + (s.y - c.y) ** 2 <= r * r) s.alive = false;
    }
    state.chaffTimer = CV.chaff.cooldown - CV.chaff.perLevelCooldown * (chaff - 1);
    state.events.push({ type: 'chaff', x: c.x, y: c.y, radius: r });
  }
  if (!state.warned && c.hull > 0 && c.hull <= c.hullMax * AIR_RUN.hullWarningFrac) {
    state.warned = true;
    state.events.push({ type: 'hullWarning' });
  }
  if (c.hull <= 0) {
    c.alive = false;
    state.events.push({ type: 'craftLost', x: c.x, y: c.y });
    state.events.push({ type: 'explosion', x: c.x, y: c.y, radius: 60, source: 'craft' });
    state.outcome = 'lost';
    state.endingLeft = AIR_RUN.craftLostTime;
  }
  return true;
}
