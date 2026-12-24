// 요격기: 파생 능력치, 관성 이동·회피 기동·부스트(결정 42), 보조 모듈 사용, 피격 처리.
import { AIR_CONTROL, AIR_FLARE, AIR_MODULES, AIR_WING, PILOT_SKILL_EFFECT as PS } from '../content/aircraft';
import { AIR_RUN } from '../content/airWaves';
import { PERK_FX } from '../content/pilotPerks';
import { flareRecharge, hasPerk } from './perks';
import { orderCover } from './orders';
import type { AirState, Craft } from './state';

function moduleOf(c: Craft, id: string) {
  return c.modules.find((m) => m.id === id) ?? null;
}

/** 최고 속도 (기체 기록 × 증강 추진기) */
export function craftMaxSpeed(_state: AirState, c: Craft): number {
  const thruster = moduleOf(c, 'mod-thruster') ? (AIR_MODULES['mod-thruster'].speedMul ?? 1) : 1;
  return c.baseSpeed * thruster;
}

/** 기동 0~100 (기체 + 증강 추진기 + 파일럿 기동 숙련) */
export function craftAgility(_state: AirState, c: Craft): number {
  const thruster = moduleOf(c, 'mod-thruster') ? (AIR_MODULES['mod-thruster'].agilityAdd ?? 0) : 0;
  return Math.min(100, c.baseAgility + thruster + PS.maneuverAgility * c.skills.maneuver);
}

/** 받는 피해 감소 비율 (장갑판 + 파일럿 침착 숙련), 상한 60% */
export function damageReduction(state: AirState, c: Craft = state.craft[0]): number {
  const plating = moduleOf(c, 'mod-plating') ? (AIR_MODULES['mod-plating'].damageReduction ?? 0) : 0;
  return Math.min(0.6, plating + PS.composureReduction * c.skills.composure);
}

/** 조준 보정기 효과 중인가 */
export function aimAssistActive(state: AirState, c: Craft = state.craft[0]): boolean {
  const m = moduleOf(c, 'mod-aim');
  return m !== null && m.activeLeft > 0;
}

/** 회피 기동 재사용 대기 (회피 장치·파일럿 기동 숙련 반영) */
export function rollCooldown(state: AirState, c: Craft = state.craft[0]): number {
  const dodge = moduleOf(c, 'mod-dodge') ? (AIR_MODULES['mod-dodge'].rollCooldownMul ?? 1) : 1;
  return AIR_CONTROL.rollCooldown * dodge * Math.max(0.4, 1 - PS.maneuverRoll * c.skills.maneuver);
}

/** 회피 기동 무적 시간 (회피 장치·파일럿 침착 숙련 반영) */
export function rollInvuln(state: AirState, c: Craft = state.craft[0]): number {
  const dodge = moduleOf(c, 'mod-dodge') ? (AIR_MODULES['mod-dodge'].rollInvulnAdd ?? 0) : 0;
  return AIR_CONTROL.rollInvuln + dodge + PS.composureInvuln * c.skills.composure;
}

/**
 * 관성 이동 (결정 42). 입력 방향 최고 속도로 빠르게 가감속하고, 반대 방향 입력은 더 세게 꺾는다.
 * 입력이 없으면 기수 방향으로 아주 천천히 표류한다(제자리 유지에 가깝다). 부스트 중에는 최고 속도·가속이 오른다.
 * 회피 기동 중에는 정해진 방향으로 빠르게 미끄러진다.
 */
export function updateCraft(state: AirState, dt: number): void {
  const K = AIR_CONTROL;
  for (const c of state.craft) {
    if (!c.alive) continue;
    for (const m of c.modules) {
      if (m.cooldown > 0) m.cooldown = Math.max(0, m.cooldown - dt);
      if (m.activeLeft > 0) m.activeLeft = Math.max(0, m.activeLeft - dt);
    }
    // 편대장은 플레이어 입력, 동료는 wing.ts 가 정한 입력을 쓴다
    const lead = c === state.craft[0];
    const moveX = lead ? state.moveX : c.moveX;
    const moveY = lead ? state.moveY : c.moveY;
    const boostHeld = lead ? state.boostHeld : c.wantBoost;
    if (c.counterLeft > 0) c.counterLeft = Math.max(0, c.counterLeft - dt);
    if (c.flares < c.flareMax) {
      c.flareTimer -= dt;
      if (c.flareTimer <= 0) {
        c.flares += 1;
        c.flareTimer = flareRecharge(c);
      }
    }
    if (c.missileWarn > 0) c.missileWarn = Math.max(0, c.missileWarn - dt);
    if (c.invuln > 0) c.invuln = Math.max(0, c.invuln - dt);
    // 회피 기동 충전
    if (c.rollCharges < c.rollMax) {
      c.rollTimer -= dt;
      if (c.rollTimer <= 0) {
        c.rollCharges += 1;
        c.rollTimer = c.rollCharges < c.rollMax ? rollCooldown(state, c) : 0;
      }
    }
    // 부스트 게이지
    const moving = moveX !== 0 || moveY !== 0;
    const wantBoost = boostHeld && moving && c.dashLeft <= 0;
    if (c.boosting && (!wantBoost || c.boost <= 0)) {
      c.boosting = false;
      c.boostDelay = K.boostRegenDelay;
      if (lead) state.events.push({ type: 'boost', on: false });
    } else if (!c.boosting && wantBoost && c.boost >= K.boostMin) {
      c.boosting = true;
      if (lead) state.events.push({ type: 'boost', on: true });
    }
    const thrifty = hasPerk(c, 'thrust-control');
    if (c.boosting) c.boost = Math.max(0, c.boost - K.boostDrain * (thrifty ? PERK_FX.boostDrain : 1) * dt);
    else if (c.boostDelay > 0) c.boostDelay = Math.max(0, c.boostDelay - dt);
    else c.boost = Math.min(1, c.boost + K.boostRegen * (thrifty ? PERK_FX.boostRegen : 1) * dt);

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
        tx = moveX * maxSpeed;
        ty = moveY * maxSpeed;
      } else {
        tx = Math.cos(c.heading) * baseMax * AIR_RUN.driftFrac;
        ty = Math.sin(c.heading) * baseMax * AIR_RUN.driftFrac;
      }
      let accel = maxSpeed * (K.accelBase + agility / K.accelPerAgility) * dt;
      if (c.boosting) accel *= K.boostAccelMul;
      // 반대 방향 입력(현재 속도와 둔각)이면 더 세게 꺾는다
      if (moving && c.vx * moveX + c.vy * moveY < 0) accel *= K.counterSteer;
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
  return rollCraft(state, state.craft[0], state.moveX, state.moveY);
}

/** 기체 하나의 회피 기동 (동료도 쓴다). 나를 쫓는 미사일이 가까우면 유인탄이 함께 나온다 (4.14.6) */
export function rollCraft(state: AirState, c: Craft, dx: number, dy: number): boolean {
  if (state.phase !== 'playing' || state.outcome) return false;
  if (!c?.alive || c.dashLeft > 0 || c.rollCharges <= 0) return false;
  if (dx === 0 && dy === 0) {
    dx = Math.cos(c.heading);
    dy = Math.sin(c.heading);
  }
  const len = Math.hypot(dx, dy) || 1;
  c.dashX = dx / len;
  c.dashY = dy / len;
  c.dashLeft = AIR_CONTROL.rollTime;
  c.invuln = Math.max(c.invuln, rollInvuln(state, c));
  if (c.rollCharges === c.rollMax) c.rollTimer = rollCooldown(state, c);
  c.rollCharges -= 1;
  if (hasPerk(c, 'roll-counter')) c.counterLeft = PERK_FX.counterTime;
  const wing = c !== state.craft[0];
  state.events.push(wing ? { type: 'roll', x: c.x, y: c.y, wing } : { type: 'roll', x: c.x, y: c.y });
  dropFlare(state, c, wing, c);
  return true;
}

/**
 * 유인탄: 가까이에서 ward 를 쫓는 적 미사일이 있을 때만 하나 쓰고, 그 미사일들을 모두 속인다.
 * ward 는 보통 자기 자신이고, 모여서 방어 중인 동료는 편대장이다.
 */
export function dropFlare(state: AirState, c: Craft, wing: boolean, ward: Craft): void {
  if (c.flares <= 0) return;
  const r2 = AIR_FLARE.triggerRange * AIR_FLARE.triggerRange;
  const chasing = state.enemyMissiles.filter((m) => m.alive && m.target === ward && (m.x - c.x) ** 2 + (m.y - c.y) ** 2 <= r2);
  if (chasing.length === 0) return;
  if (c.flares === c.flareMax) c.flareTimer = flareRecharge(c);
  c.flares -= 1;
  // 회피 방향 반대쪽으로 떨어진다
  const f = { x: c.x, y: c.y, vx: -c.dashX * 90, vy: -c.dashY * 90, life: AIR_FLARE.life };
  state.flares.push(f);
  for (const m of chasing) {
    m.target = null;
    m.flare = f;
  }
  state.events.push(wing ? { type: 'flare', x: c.x, y: c.y, wing } : { type: 'flare', x: c.x, y: c.y });
}

/**
 * 능동 모듈 사용. key 0 = Q, 1 = E (Space 는 회피 기동). 사용했으면 true.
 * 종료 연출 중에는 쓸 수 없다.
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
    state.contactLeft += def.contactBonus ?? 0;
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
  // 모여서 방어: 곁에 붙은 동료가 편대장의 피해를 덜고, 동료 자신도 덜 받는다
  const cover = orderCover(state, c);
  const dmg = Math.max(1, Math.round(amount * (1 - damageReduction(state, c)) * (1 - cover)));
  c.hull = Math.max(0, c.hull - dmg);
  c.invuln = AIR_RUN.craftInvuln;
  if (c.hull <= 0 && !c.stood && hasPerk(c, 'last-stand')) {
    c.stood = true;
    c.hull = 1;
    c.invuln = PERK_FX.lastStandInvuln;
  }
  state.stats.damageTaken += dmg;
  c.stats.damageTaken += dmg;
  const wing = c !== state.craft[0] ? { wing: true } : {};
  state.events.push({ type: 'craftHit', x: c.x, y: c.y, amount: dmg, ...wing });
  if (!c.warned && c.hull > 0 && c.hull <= c.hullMax * AIR_RUN.hullWarningFrac) {
    c.warned = true;
    state.events.push({ type: 'hullWarning', ...wing });
  }
  if (c.hull <= 0) loseCraft(state, c);
  return true;
}

/**
 * 기체 격추 (4.15). 살아남은 동료가 있으면 전투가 이어지고, 편대장이었다면
 * 내구 비율이 가장 높은 동료가 편대장이 된다. 모두 잃어야 손실(lost)로 끝난다.
 */
function loseCraft(state: AirState, c: Craft): void {
  const wasLead = c === state.craft[0];
  c.alive = false;
  c.seek = null;
  c.boosting = false;
  state.events.push({ type: 'craftLost', x: c.x, y: c.y, ...(wasLead ? {} : { wing: true }), slot: c.slot });
  state.events.push({ type: 'explosion', x: c.x, y: c.y, radius: 60, source: 'craft' });
  const rest = state.craft.filter((x) => x.alive);
  if (rest.length === 0) {
    state.outcome = 'lost';
    state.endingLeft = AIR_RUN.craftLostTime;
    return;
  }
  if (!wasLead) return;
  let next = rest[0];
  for (const x of rest) if (x.hull / x.hullMax > next.hull / next.hullMax) next = x;
  state.craft = [next, ...state.craft.filter((x) => x !== next)];
  next.invuln = Math.max(next.invuln, AIR_WING.successionInvuln);
  next.wantBoost = false;
  state.events.push({ type: 'leadChanged', name: next.name, slot: next.slot, x: next.x, y: next.y });
}
