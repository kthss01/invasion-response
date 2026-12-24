// 요격기 주무장: 장착 부품별 발사 방식, 탄·광선 이동과 명중. 미사일의 표적 배분·조준 고정은 missiles.ts 가 맡는다.
// 파일럿 조준 숙련이 피해·조준 보조에 더해진다(결정 47). 모든 함수는 기체 하나를 기준으로 계산한다(결정 56 편대).
import { AIR_CONTROL, AIR_MISSILE_FLIGHT, AIR_MODULES, AIR_WEAPONS, AIR_WING, PILOT_SKILL_EFFECT as PS, WING_ORDER_FX } from '../content/aircraft';
import { AIR_RUN } from '../content/airWaves';
import { aimAssistActive } from './craft';
import { perkDamageMul } from './perks';
import { damageBoss, damageEscort } from './combat';
import { leadMoving, orderDamageMul, wingFireMul } from './orders';
import { nearestPart, partPos } from './parts';
import type { AirShot, AirShotKind, AirState, Craft, EnemyMissile, Escort } from './state';

const DEG = Math.PI / 180;
/** 공간 해시 조회 결과 재사용 버퍼 */
const near: Escort[] = [];

/** 무장·미사일 피해 배율 (파일럿 조준 숙련 × 조준 보정기 × 동료 화력 × 개량 공방) */
export function damageMul(state: AirState, c: Craft = state.craft[0]): number {
  const aim = aimAssistActive(state, c) ? (AIR_MODULES['mod-aim'].damageMul ?? 1) : 1;
  const wing = c === state.craft[0] ? 1 : wingFireMul(state);
  return (1 + PS.aimDamage * c.skills.aim) * aim * wing * perkDamageMul(state, c) * state.foundryDamageMul;
}

/** 재발사 간격 배율 (사격 통제기). 주무장 간격과 미사일 재장전에 함께 쓴다 */
export function reloadMul(c: Craft): number {
  return c.modules.some((m) => m.id === 'mod-fcs') ? (AIR_MODULES['mod-fcs'].intervalMul ?? 1) : 1;
}

/** 무장 발사 간격 (사격 통제기 반영) */
export function weaponInterval(state: AirState, c: Craft = state.craft[0]): number {
  return c.weapon.interval * reloadMul(c);
}

/** 수동 조준 보조 각(도): 기본 + 파일럿 조준 숙련 */
export function aimAssistDeg(state: AirState, c: Craft = state.craft[0]): number {
  return AIR_CONTROL.aimAssistDeg + PS.aimAssistDeg * c.skills.aim;
}

/** 수동 조준 각. 동료 기체는 언제나 자동 조준이다 */
export function aimOf(state: AirState, c: Craft): number | null {
  return c === state.craft[0] ? state.aimAngle : null;
}

/**
 * 날아가고 있는 유도탄이 표적마다 줄 예정 피해. 이미 죽을 만큼 배정된 적에게 또 쏘지 않도록
 * 주무장(펄스·교란포)과 미사일이 편대 전체에서 함께 쓴다 (4.14.4 표적 배분).
 */
export function plannedDamage(state: AirState): Map<Escort, number> {
  const m = new Map<Escort, number>();
  for (const s of state.shots) if (s.alive && s.target && s.target.alive) m.set(s.target, (m.get(s.target) ?? 0) + s.damage * orderDamageMul(state, s.owner, 'escort'));
  return m;
}

interface Target {
  escort: Escort | null;
  boss: boolean;
  x: number;
  y: number;
  dist: number;
}

/** 직사탄 예측 조준: 탄이 닿을 시간만큼 대상의 이동을 앞질러 겨눈다 */
function leadAngle(state: AirState, c: Craft, t: Target, shotSpeed: number): number {
  const vx = t.boss ? state.boss!.vx : t.escort!.vx;
  const vy = t.boss ? state.boss!.vy : t.escort!.vy;
  let px = t.x;
  let py = t.y;
  for (let i = 0; i < 2; i++) {
    const time = Math.hypot(px - c.x, py - c.y) / shotSpeed;
    px = t.x + vx * time;
    py = t.y + vy * time;
  }
  return Math.atan2(py - c.y, px - c.x);
}

export function bossTargetable(state: AirState): boolean {
  const b = state.boss;
  return b !== null && b.alive && b.dyingLeft < 0 && b.escapeLeft < 0;
}

/** 보호막이 켜져 있으면 보스 대신 호위 방패정을 노린다 (관통 무장은 보스 그대로) */
function bossShieldedFor(state: AirState, c: Craft): boolean {
  return state.boss !== null && state.boss.shielded && c.weapon.mode !== 'lance';
}

/**
 * 사거리 안의 대상. 기본은 가장 가까운 적이고, 보스가 사거리 안이면
 * bossFirst 이거나 보스 단계에서 가까운 위협(SELF_DEFENSE 안의 요격정)이 없을 때 보스를 고른다.
 * 동료 기체는 편대 명령에 따라 순서가 달라진다 (4.15): 모선 집중은 모선 먼저, 호위기 처리는 작은 비행체 먼저,
 * 모여서 방어는 편대장에게 가까운 적 먼저.
 * planned 를 주면 이미 죽을 만큼 탄이 배정된 적은 건너뛴다(다른 대상이 없을 때만 다시 본다).
 */
const SELF_DEFENSE = 180;

function findTarget(state: AirState, c: Craft, range: number, bossFirst: boolean, planned?: Map<Escort, number>): Target | null {
  const lead = state.craft[0];
  const wing = c !== lead;
  const order = wing ? state.wingOrder : null;
  let best: Target | null = null;
  let bestKey = Infinity;
  for (const e of state.escorts) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y) - e.radius;
    if (d > range) continue;
    if (planned && (planned.get(e) ?? 0) >= e.hp) continue;
    const key = order === 'guard' ? Math.hypot(e.x - lead.x, e.y - lead.y) : d;
    if (key >= bestKey) continue;
    bestKey = key;
    best = { escort: e, boss: false, x: e.x, y: e.y, dist: d };
  }
  if (bossShieldedFor(state, c)) {
    // 방패정 우선: 가까운 위협이 없으면 가장 가까운 방패정
    if (!best || best.dist > SELF_DEFENSE) {
      let guard: Target | null = null;
      for (const e of state.escorts) {
        if (!e.alive || !e.guarding) continue;
        const d = Math.hypot(e.x - c.x, e.y - c.y) - e.radius;
        if (d > range || (guard && d >= guard.dist)) continue;
        guard = { escort: e, boss: false, x: e.x, y: e.y, dist: d };
      }
      if (guard) return guard;
    }
  } else if (bossTargetable(state)) {
    const b = state.boss!;
    const d = Math.max(0, Math.hypot(b.x - c.x, b.y - c.y) - b.radius);
    if (d <= range) {
      const preferBoss =
        order === 'focus' ? true : order === 'escort' || order === 'guard' ? !best : bossFirst || !best || best.dist > SELF_DEFENSE || d < best.dist;
      if (preferBoss) return { escort: null, boss: true, x: b.x, y: b.y, dist: d };
    }
  }
  return best;
}

/** 기관포가 자동으로 떨어뜨릴 적 미사일: 편대를 쫓는 것 중 가장 가까운 것 (수동 조준이면 그 방향 50° 안만) */
function interceptTarget(state: AirState, c: Craft, range: number): EnemyMissile | null {
  const aim = aimOf(state, c);
  const limit = AIR_CONTROL.aimMissileDeg * DEG;
  let best: EnemyMissile | null = null;
  let bestD = range;
  for (const m of state.enemyMissiles) {
    if (!m.alive || !m.target) continue;
    const d = Math.hypot(m.x - c.x, m.y - c.y);
    if (d >= bestD) continue;
    if (aim !== null && angDiff(Math.atan2(m.y - c.y, m.x - c.x), aim) > limit) continue;
    bestD = d;
    best = m;
  }
  return best;
}

export function angDiff(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

/** 사거리 안 후보 (작은 비행체 + 노릴 수 있는 모선) */
function candidates(state: AirState, c: Craft, range: number): Target[] {
  const out: Target[] = [];
  for (const e of state.escorts) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y) - e.radius;
    if (d <= range) out.push({ escort: e, boss: false, x: e.x, y: e.y, dist: d });
  }
  if (bossTargetable(state)) {
    const b = state.boss!;
    const d = Math.max(0, Math.hypot(b.x - c.x, b.y - c.y) - b.radius);
    if (d <= range) out.push({ escort: null, boss: true, x: b.x, y: b.y, dist: d });
  }
  return out;
}

/**
 * 수동 조준(결정 42): 조준 방향에서 보조 각도(대상 크기만큼 넓힘) 안의 대상 중 각도 차가 가장 작은 것.
 * 없으면 null (조준 방향으로 그냥 쏜다).
 */
function manualTarget(state: AirState, c: Craft, range: number, aim: number, coneDeg: number): Target | null {
  let best: Target | null = null;
  let bestScore = Infinity;
  for (const t of candidates(state, c, range)) {
    const r = t.boss ? state.boss!.radius : t.escort!.radius;
    const dist = Math.max(1, t.dist + r);
    const allow = (coneDeg * Math.PI) / 180 + Math.atan(r / dist);
    const diff = angDiff(Math.atan2(t.y - c.y, t.x - c.x), aim);
    if (diff > allow) continue;
    const score = diff + t.dist * 1e-4;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/**
 * 무장 한 발의 조준: 수동 조준이면 조준 방향(보조 각 안 대상이 있으면 그 대상),
 * 자동이면 findTarget 규칙. 쏠 것이 없으면 null.
 */
function aimFor(state: AirState, c: Craft, range: number, bossFirst: boolean, shotSpeed: number, planned?: Map<Escort, number>): { t: Target | null; angle: number } | null {
  const aim = aimOf(state, c);
  if (aim !== null) {
    if (candidates(state, c, range).length === 0) return null; // 사거리 안에 아무것도 없으면 아끼고 기다린다
    const t = manualTarget(state, c, range, aim, aimAssistDeg(state, c));
    return { t, angle: t ? leadAngle(state, c, t, shotSpeed) : aim };
  }
  // 배정이 끝난 적만 남았으면 한 번 더 전체에서 찾는다
  const t = findTarget(state, c, range, bossFirst, planned) ?? (planned ? findTarget(state, c, range, bossFirst) : null);
  return t ? { t, angle: leadAngle(state, c, t, shotSpeed) } : null;
}

function setLock(c: Craft, t: Target | null): void {
  if (t) c.lock = { x: t.x, y: t.y, boss: t.boss, age: 0 };
}

export function spawnShot(
  state: AirState,
  c: Craft,
  weapon: string,
  kind: AirShotKind,
  x: number,
  y: number,
  angle: number,
  speed: number,
  radius: number,
  damage: number,
  range: number,
  extra: Partial<AirShot> = {},
): AirShot | null {
  if (state.shots.length >= AIR_RUN.maxPlayerShots) return null;
  const s: AirShot = {
    kind,
    weapon,
    owner: c,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    speed,
    radius,
    damage,
    travelLeft: range * 1.15,
    target: null,
    targetBoss: false,
    part: -1,
    turnRate: 0,
    flown: 0,
    ignite: 0,
    topSpeed: speed,
    retarget: false,
    blastRadius: 0,
    bossMul: 1,
    pierce: false,
    hitIds: null,
    exploded: false,
    alive: true,
    ...extra,
  };
  state.shots.push(s);
  state.stats.shotsFired += 1;
  return s;
}

/** 조준 보정기 유도: 대상이 없는 탄에 가장 가까운 대상을 붙인다 */
function assistHoming(state: AirState, c: Craft, s: AirShot, t: Target | null): void {
  if (!aimAssistActive(state, c) || s.pierce) return;
  if (s.turnRate < 5) s.turnRate = 5;
  if (t && !s.target && !s.targetBoss) {
    s.target = t.escort;
    s.targetBoss = t.boss;
  }
}

/** 적 미사일의 앞쪽을 겨눈다 */
function interceptAngle(c: Craft, m: EnemyMissile, speed: number): number {
  const t = Math.hypot(m.x - c.x, m.y - c.y) / speed;
  return Math.atan2(m.y + m.vy * t - c.y, m.x + m.vx * t - c.x);
}

/** 호위기 처리: 동료가 주무장과 따로 기총을 쏘아 편대를 쫓는 미사일을 떨어뜨린다 (무장과 상관없이 같다) */
export function updatePointDefense(state: AirState, dt: number): void {
  if (state.outcome || !WING_ORDER_FX[state.wingOrder].pointDefense || !leadMoving(state)) return;
  const pd = AIR_WING.pointDefense;
  for (let i = 1; i < state.craft.length; i++) {
    const c = state.craft[i];
    if (!c.alive) continue;
    c.pointTimer = Math.max(0, c.pointTimer - dt);
    if (c.pointTimer > 0) continue;
    const m = interceptTarget(state, c, pd.range);
    if (!m) continue;
    c.pointTimer = pd.interval;
    const w = AIR_WEAPONS['air-cannon'];
    const angle = interceptAngle(c, m, pd.speed);
    spawnShot(state, c, w.id, 'cannon', c.x, c.y, angle, pd.speed, w.shotRadius, m.hp, pd.range);
    state.events.push({ type: 'weaponFired', weapon: w.id, x: c.x, y: c.y, angle });
  }
}

function fireWeapon(state: AirState, c: Craft): boolean {
  const w = c.weapon;
  const mul = damageMul(state, c);
  const muzzleX = c.x + Math.cos(c.heading) * c.radius;
  const muzzleY = c.y + Math.sin(c.heading) * c.radius;
  switch (w.mode) {
    case 'cone': {
      const assist = aimAssistActive(state, c);
      // 회전 포탑: 기수와 상관없이 조준 방향(수동) 또는 대상 쪽(자동)으로 연사한다 (결정 42)
      // 날아오는 적 미사일이 있으면 먼저 떨어뜨린다 (4.14.5)
      const im = w.intercept ? interceptTarget(state, c, w.range) : null;
      const p = im ? { t: null, angle: interceptAngle(c, im, w.shotSpeed) } : aimFor(state, c, w.range, false, w.shotSpeed);
      if (!p) return false;
      const t = p.t;
      setLock(c, t);
      const lines = Math.max(1, w.count); // 포신 수 (결정 47 이후 기본 2줄, 런 안 카드 대신)
      const spread = (w.spreadDeg ?? 15) * DEG;
      const aim = p.angle;
      for (let i = 0; i < lines; i++) {
        const offset = (i - (lines - 1) / 2) * 6 * DEG;
        const a = aim + offset + state.rng.range(-spread / 2, spread / 2);
        const s = spawnShot(state, c, w.id, 'cannon', muzzleX, muzzleY, a, w.shotSpeed, w.shotRadius, w.damage * mul, w.range);
        if (s && assist) assistHoming(state, c, s, t);
      }
      state.events.push({ type: 'weaponFired', weapon: w.id, x: muzzleX, y: muzzleY, angle: aim });
      return true;
    }
    case 'beam': {
      const p = aimFor(state, c, w.range, false, 1e9);
      if (!p) return false;
      setLock(c, p.t);
      const ticks = w.beamTicks ?? 4;
      const dur = w.beamDuration ?? 0.4;
      const angle = p.t ? Math.atan2(p.t.y - c.y, p.t.x - c.x) : p.angle;
      state.beams.push({
        owner: c,
        weapon: w.id,
        angle,
        length: w.range,
        width: w.beamWidth ?? 10,
        damage: w.damage * mul,
        ticksLeft: ticks,
        tickTimer: 0,
        tickInterval: dur / ticks,
        life: dur,
      });
      state.stats.shotsFired += 1;
      state.events.push({ type: 'weaponFired', weapon: w.id, x: c.x, y: c.y, angle });
      return true;
    }
    case 'shell':
    case 'priority': {
      const p = aimFor(state, c, w.range, w.mode === 'priority', w.shotSpeed, plannedDamage(state));
      if (!p) return false;
      const t = p.t;
      setLock(c, t);
      const angle = p.angle;
      const shell = w.mode === 'shell';
      const s = spawnShot(state, c, w.id, shell ? 'shell' : 'disruptor', muzzleX, muzzleY, angle, w.shotSpeed, w.shotRadius, w.damage * mul, w.range, {
        blastRadius: shell ? (w.blastRadius ?? 40) : 0,
        bossMul: shell ? 1 : (w.bossMul ?? 1),
        target: t ? t.escort : null,
        targetBoss: t ? t.boss : false,
        turnRate: t ? (shell ? 0.8 : 1.5) : 0, // 펄스탄·교란포는 약하게 따라간다 (대상 없이 쏘면 직진)
      });
      if (s) assistHoming(state, c, s, t);
      state.events.push({ type: 'weaponFired', weapon: w.id, x: muzzleX, y: muzzleY, angle });
      return true;
    }
    case 'lance': {
      const p = aimFor(state, c, w.range, true, w.shotSpeed);
      if (!p) return false;
      setLock(c, p.t);
      const angle = p.angle;
      spawnShot(state, c, w.id, 'lance', muzzleX, muzzleY, angle, w.shotSpeed, w.shotRadius, w.damage * mul, w.range, {
        pierce: true,
        hitIds: [],
      });
      state.events.push({ type: 'weaponFired', weapon: w.id, x: muzzleX, y: muzzleY, angle });
      return true;
    }
  }
}


function explode(state: AirState, s: AirShot): void {
  if (s.exploded) return;
  s.exploded = true;
  s.alive = false;
  const r = s.blastRadius;
  state.events.push({ type: 'explosion', x: s.x, y: s.y, radius: r, source: s.kind === 'missile' ? 'missile' : 'shell' });
  state.hash.query(s.x, s.y, r, near, 20);
  for (const e of near) {
    if (!e.alive) continue;
    const rr = r + e.radius;
    if ((e.x - s.x) ** 2 + (e.y - s.y) ** 2 <= rr * rr) damageEscort(state, e, s.damage, s.owner, s.weapon);
  }
  const b = state.boss;
  if (b && b.alive && (b.x - s.x) ** 2 + (b.y - s.y) ** 2 <= (r + b.radius) ** 2) hitBoss(state, s);
}

/** 모선 명중: 겨눈 부위가 살아 있으면 그 부위, 아니면 착탄점에서 가까운 부위가 함께 맞는다 */
function hitBoss(state: AirState, s: AirShot): void {
  const b = state.boss!;
  const aimed = s.part >= 0 && b.parts[s.part]?.alive === true;
  const part = aimed ? s.part : nearestPart(state, b, s.x, s.y);
  damageBoss(state, s.damage * s.bossMul * closeMul(s), s.weapon, s.owner, part, aimed);
}

/** 근접 보너스 (기관포): 가까이에서 맞힐수록 세다 */
function closeMul(s: AirShot): number {
  const w = AIR_WEAPONS[s.weapon];
  return w?.closeRange && s.flown <= w.closeRange ? (w.closeMul ?? 1) : 1;
}

function hitShot(state: AirState, s: AirShot, e: Escort | null): void {
  if (s.kind === 'missile') state.events.push({ type: 'missileHit', weapon: s.weapon, x: s.x, y: s.y });
  if (s.blastRadius > 0) {
    explode(state, s);
    return;
  }
  if (e) damageEscort(state, e, s.damage * closeMul(s) * (AIR_WEAPONS[s.weapon]?.escortMul ?? 1), s.owner, s.weapon);
  else hitBoss(state, s);
  if (s.pierce) s.hitIds!.push(e ? e.id : -1);
  else s.alive = false;
}

/** 유도 대상의 지금 위치. 대상이 없거나 사라졌으면 null */
function homingPoint(state: AirState, s: AirShot): { x: number; y: number } | null {
  if (s.targetBoss) {
    if (!bossTargetable(state)) return null;
    const b = state.boss!;
    return s.part >= 0 && b.parts[s.part]?.alive ? partPos(state, b, s.part) : b;
  }
  return s.target && s.target.alive ? s.target : null;
}

/** 표적을 잃은 미사일: 가까운 새 표적을 한 번만 찾는다 */
function retarget(state: AirState, s: AirShot): void {
  s.retarget = false;
  s.target = null;
  s.targetBoss = false;
  const planned = plannedDamage(state);
  let bestD: number = AIR_MISSILE_FLIGHT.retargetRange;
  for (const e of state.escorts) {
    if (!e.alive || (planned.get(e) ?? 0) >= e.hp) continue;
    const d = Math.hypot(e.x - s.x, e.y - s.y);
    if (d < bestD) {
      bestD = d;
      s.target = e;
    }
  }
  if (!s.target && bossTargetable(state)) s.targetBoss = true;
}

function updateShots(state: AirState, dt: number): void {
  const b = state.boss;
  for (const s of state.shots) {
    if (!s.alive) continue;
    if (s.ignite > 0) {
      // 점화 전: 튀어나온 방향으로 밀려나기만 한다
      s.ignite -= dt;
      if (s.ignite <= 0) s.speed = AIR_MISSILE_FLIGHT.startSpeed;
    } else {
      if (s.speed < s.topSpeed) s.speed = Math.min(s.topSpeed, s.speed + AIR_MISSILE_FLIGHT.accel * dt);
      if (s.turnRate > 0) {
        let to = homingPoint(state, s);
        if (!to && s.retarget) {
          retarget(state, s);
          to = homingPoint(state, s);
        }
        const cur = Math.atan2(s.vy, s.vx);
        let a = cur;
        if (to) {
          const want = Math.atan2(to.y - s.y, to.x - s.x);
          const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
          const turn = s.turnRate * dt;
          a = cur + Math.max(-turn, Math.min(turn, diff));
        }
        s.vx = Math.cos(a) * s.speed;
        s.vy = Math.sin(a) * s.speed;
      }
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.travelLeft -= s.speed * dt;
    s.flown += s.speed * dt;
    if (s.travelLeft <= 0) {
      if (s.blastRadius > 0) explode(state, s);
      s.alive = false;
      continue;
    }
    if (s.kind === 'cannon' && state.enemyMissiles.length > 0) {
      for (const m of state.enemyMissiles) {
        if (!m.alive || (m.x - s.x) ** 2 + (m.y - s.y) ** 2 > (m.radius + s.radius + 5) ** 2) continue;
        s.alive = false;
        m.hp -= s.damage;
        if (m.hp <= 0) {
          m.alive = false;
          state.events.push({ type: 'enemyMissileDown', x: m.x, y: m.y });
        }
        break;
      }
      if (!s.alive) continue;
    }
    // 표적이 있는 미사일은 길을 막은 다른 소형기를 지나쳐 표적만 맞힌다
    const only = s.kind === 'missile' && homingPoint(state, s) !== null;
    if (!only || !s.targetBoss) {
      state.hash.query(s.x, s.y, s.radius, near, 20);
      for (const e of near) {
        if (!e.alive || !s.alive || (only && e !== s.target)) continue;
        if (s.hitIds && s.hitIds.includes(e.id)) continue;
        const r = s.radius + e.radius;
        if ((e.x - s.x) ** 2 + (e.y - s.y) ** 2 <= r * r) hitShot(state, s, e);
      }
    }
    if (s.alive && b && b.alive && b.dyingLeft < 0 && !(only && !s.targetBoss) && !(s.hitIds && s.hitIds.includes(-1))) {
      const r = s.radius + b.radius;
      if ((b.x - s.x) ** 2 + (b.y - s.y) ** 2 <= r * r) hitShot(state, s, null);
    }
  }
}

/** 선분(원점 c, 각 angle, 길이 len)과 원의 거리 판정 */
function beamHits(cx: number, cy: number, angle: number, len: number, halfWidth: number, x: number, y: number, r: number): boolean {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const px = x - cx;
  const py = y - cy;
  const along = px * dx + py * dy;
  if (along < -r || along > len + r) return false;
  const perp = Math.abs(px * dy - py * dx);
  return perp <= halfWidth + r;
}

function updateBeams(state: AirState, dt: number): void {
  for (const bm of state.beams) {
    const c = bm.owner;
    bm.life -= dt;
    bm.tickTimer -= dt;
    while (bm.ticksLeft > 0 && bm.tickTimer <= 0) {
      bm.ticksLeft -= 1;
      bm.tickTimer += bm.tickInterval;
      // 광선은 기체를 따라 움직이고 방향은 고정이다
      const mx = (c.x + Math.cos(bm.angle) * bm.length) / 2 + c.x / 2;
      const my = (c.y + Math.sin(bm.angle) * bm.length) / 2 + c.y / 2;
      state.hash.query(mx, my, bm.length / 2 + bm.width, near, 20);
      for (const e of near) {
        if (e.alive && beamHits(c.x, c.y, bm.angle, bm.length, bm.width / 2, e.x, e.y, e.radius)) damageEscort(state, e, bm.damage, c, bm.weapon);
      }
      const b = state.boss;
      if (b && b.alive && beamHits(c.x, c.y, bm.angle, bm.length, bm.width / 2, b.x, b.y, b.radius)) {
        // 광선이 선체에 닿는 지점에서 가까운 부위도 함께 지진다
        const d = Math.max(0, Math.hypot(b.x - c.x, b.y - c.y) - b.radius);
        const part = nearestPart(state, b, c.x + Math.cos(bm.angle) * d, c.y + Math.sin(bm.angle) * d);
        damageBoss(state, bm.damage, bm.weapon, c, part);
      }
    }
  }
  state.beams = state.beams.filter((bm) => bm.life > 0 && bm.owner.alive);
}

/** 주무장 발사 (기체마다) */
export function updateGuns(state: AirState, dt: number): void {
  for (const c of state.craft) {
    if (c.lock) {
      c.lock.age += dt;
      if (c.lock.age > 0.6) c.lock = null;
    }
    if (!c.alive || state.outcome) continue;
    c.weaponCooldown -= dt;
    if (c.weaponCooldown <= 0) {
      // 대상이 없으면 짧게 기다렸다 다시 찾는다 (발사 간격을 소모하지 않음)
      c.weaponCooldown = fireWeapon(state, c) ? weaponInterval(state, c) : 0.1;
    }
  }
}

/** 탄·광선 이동과 명중 */
export function updateProjectiles(state: AirState, dt: number): void {
  updateShots(state, dt);
  updateBeams(state, dt);
}
