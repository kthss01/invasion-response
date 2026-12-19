// 요격기 무장: 장착 부품별 발사 방식, 탄·광선 이동과 명중, 보조 화기(후방 기관총·궤도 드론).
import { AIR_CARD_VALUES as CV, AIR_CONTROL, AIR_MODULES } from '../content/aircraft';
import { AIR_RUN } from '../content/airWaves';
import { aimAssistActive } from './craft';
import { damageBoss, damageEscort } from './combat';
import type { AirShot, AirShotKind, AirState, Craft, Escort } from './state';

const DEG = Math.PI / 180;

function lvl(state: AirState, id: keyof AirState['cards']): number {
  return state.cards[id] ?? 0;
}

/** 무장 피해 배율 (화력 카드 × 조준 보정기) */
export function damageMul(state: AirState): number {
  const aim = aimAssistActive(state) ? (AIR_MODULES['mod-aim'].damageMul ?? 1) : 1;
  return (1 + CV.firepowerPerLevel * lvl(state, 'firepower')) * aim;
}

/** 무장 발사 간격 (사격 통제기, 융합 창 충전 카드 반영) */
export function weaponInterval(state: AirState): number {
  const w = state.weapon;
  let t = w.interval;
  if (state.modules.some((m) => m.id === 'mod-fcs')) t *= AIR_MODULES['mod-fcs'].intervalMul ?? 1;
  if (w.mode === 'lance') t *= 1 - CV.weapon.lanceCharge * lvl(state, 'weapon');
  return t;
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

function bossTargetable(state: AirState): boolean {
  const b = state.boss;
  return b !== null && b.alive && b.dyingLeft < 0 && b.escapeLeft < 0;
}

/** 보호막이 켜져 있으면 보스 대신 호위 방패정을 노린다 (관통 무장은 보스 그대로) */
function bossShieldedFor(state: AirState): boolean {
  return state.boss !== null && state.boss.shielded && state.weapon.mode !== 'lance';
}

/**
 * 사거리 안의 대상. 기본은 가장 가까운 적이고, 보스가 사거리 안이면
 * bossFirst 이거나 보스 단계에서 가까운 위협(SELF_DEFENSE 안의 요격정)이 없을 때 보스를 고른다.
 * filter 로 방향 조건(정면·후방)을 줄 수 있다.
 */
const SELF_DEFENSE = 180;
/** 유도탄: 이 거리 안에 작은 비행체가 있으면 한 발은 그쪽으로 나눠 쏜다 */
const MISSILE_SPLIT = 320;

function findTarget(
  state: AirState,
  c: Craft,
  range: number,
  bossFirst: boolean,
  filter?: (angle: number) => boolean,
): Target | null {
  let best: Target | null = null;
  for (const e of state.escorts) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y) - e.radius;
    if (d > range || (best && d >= best.dist)) continue;
    if (filter && !filter(Math.atan2(e.y - c.y, e.x - c.x))) continue;
    best = { escort: e, boss: false, x: e.x, y: e.y, dist: d };
  }
  if (bossShieldedFor(state)) {
    // 방패정 우선: 가까운 위협이 없으면 가장 가까운 방패정
    if (!best || best.dist > SELF_DEFENSE) {
      let guard: Target | null = null;
      for (const e of state.escorts) {
        if (!e.alive || !e.guarding) continue;
        const d = Math.hypot(e.x - c.x, e.y - c.y) - e.radius;
        if (d > range || (guard && d >= guard.dist)) continue;
        if (filter && !filter(Math.atan2(e.y - c.y, e.x - c.x))) continue;
        guard = { escort: e, boss: false, x: e.x, y: e.y, dist: d };
      }
      if (guard) return guard;
    }
  } else if (bossTargetable(state)) {
    const b = state.boss!;
    const d = Math.max(0, Math.hypot(b.x - c.x, b.y - c.y) - b.radius);
    if (d <= range && (!filter || filter(Math.atan2(b.y - c.y, b.x - c.x)))) {
      const preferBoss = bossFirst || !best || best.dist > SELF_DEFENSE;
      if (preferBoss || !best || d < best.dist) return { escort: null, boss: true, x: b.x, y: b.y, dist: d };
    }
  }
  return best;
}

/**
 * 유도탄용 대상 n 개: 가까운 순서의 요격정, 보스 단계면 보스를 앞에 둔다
 * (가까운 위협이 있으면 첫 발은 그 위협, 다음 발이 보스).
 */
function findTargets(state: AirState, c: Craft, range: number, n: number): Target[] {
  const list: Target[] = [];
  for (const e of state.escorts) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y) - e.radius;
    if (d <= range) list.push({ escort: e, boss: false, x: e.x, y: e.y, dist: d });
  }
  list.sort((a, b) => a.dist - b.dist || a.escort!.id - b.escort!.id);
  if (bossShieldedFor(state)) {
    // 방패정을 앞으로 (가까운 위협 하나는 먼저)
    const guards = list.filter((t) => t.escort!.guarding);
    const rest = list.filter((t) => !t.escort!.guarding);
    const head = rest.length > 0 && rest[0].dist <= SELF_DEFENSE ? [rest.shift()!] : [];
    return [...head, ...guards, ...rest].slice(0, Math.max(1, n));
  }
  const out = list.slice(0, n);
  if (bossTargetable(state)) {
    const b = state.boss!;
    const d = Math.max(0, Math.hypot(b.x - c.x, b.y - c.y) - b.radius);
    if (d <= range) {
      const bt: Target = { escort: null, boss: true, x: b.x, y: b.y, dist: d };
      const threat = out.length > 0 && out[0].dist <= MISSILE_SPLIT;
      // 근처(MISSILE_SPLIT)에 작은 비행체가 있으면 첫 발은 그쪽·나머지는 모선, 없으면 모두 모선
      return threat ? [out[0], bt] : [bt];
    }
  }
  return out.slice(0, Math.max(1, n));
}

function angDiff(a: number, b: number): number {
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
function aimFor(state: AirState, c: Craft, range: number, bossFirst: boolean, shotSpeed: number): { t: Target | null; angle: number } | null {
  const aim = state.aimAngle;
  if (aim !== null) {
    if (candidates(state, c, range).length === 0) return null; // 사거리 안에 아무것도 없으면 아끼고 기다린다
    const t = manualTarget(state, c, range, aim, AIR_CONTROL.aimAssistDeg);
    return { t, angle: t ? leadAngle(state, c, t, shotSpeed) : aim };
  }
  const t = findTarget(state, c, range, bossFirst);
  return t ? { t, angle: leadAngle(state, c, t, shotSpeed) } : null;
}

function setLock(state: AirState, t: Target | null): void {
  if (t) state.lock = { x: t.x, y: t.y, boss: t.boss, age: 0 };
}

function spawnShot(
  state: AirState,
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
    weapon: state.weapon.id,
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
    turnRate: 0,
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
function assistHoming(state: AirState, s: AirShot, t: Target | null): void {
  if (!aimAssistActive(state) || s.pierce) return;
  if (s.turnRate < 5) s.turnRate = 5;
  if (t && !s.target && !s.targetBoss) {
    s.target = t.escort;
    s.targetBoss = t.boss;
  }
}

function fireWeapon(state: AirState, c: Craft): boolean {
  const w = state.weapon;
  const mul = damageMul(state);
  const wl = lvl(state, 'weapon');
  const muzzleX = c.x + Math.cos(c.heading) * c.radius;
  const muzzleY = c.y + Math.sin(c.heading) * c.radius;
  switch (w.mode) {
    case 'homing': {
      const n = w.count + CV.weapon.missileExtra * wl;
      let targets = findTargets(state, c, w.range, n);
      if (targets.length === 0) return false;
      const aimA = state.aimAngle;
      if (aimA !== null) {
        // 수동 조준: 조준 방향 가까운 대상부터 (보조 각 안), 나머지는 자동 순서
        const lim = (AIR_CONTROL.aimMissileDeg * Math.PI) / 180;
        const aimed = candidates(state, c, w.range)
          .map((t) => ({ t, d: angDiff(Math.atan2(t.y - c.y, t.x - c.x), aimA) }))
          .filter((x) => x.d <= lim)
          .sort((a, b) => a.d - b.d)
          .map((x) => x.t);
        if (aimed.length > 0) targets = [...aimed, ...targets.filter((t) => !aimed.includes(t))].slice(0, Math.max(1, n));
      }
      setLock(state, targets[0]);
      for (let i = 0; i < n; i++) {
        // 좌우 포드에서 대상 쪽으로 조금 벌어져 나간 뒤 유도된다. 유도탄마다 서로 다른 대상을 고른다
        const t = targets[i % targets.length];
        const side = i % 2 === 0 ? 1 : -1;
        const a = Math.atan2(t.y - c.y, t.x - c.x) + side * (0.3 + 0.12 * Math.floor(i / 2));
        spawnShot(state, 'missile', c.x, c.y, a, w.shotSpeed, w.shotRadius, w.damage * mul, w.range, {
          target: t.escort,
          targetBoss: t.boss,
          turnRate: w.turnRate ?? 4,
        });
      }
      state.events.push({ type: 'weaponFired', weapon: w.id, x: c.x, y: c.y, angle: c.heading });
      return true;
    }
    case 'cone': {
      const assist = aimAssistActive(state);
      // 회전 포탑: 기수와 상관없이 조준 방향(수동) 또는 대상 쪽(자동)으로 연사한다 (결정 42)
      const p = aimFor(state, c, w.range, false, w.shotSpeed);
      if (!p) return false;
      const t = p.t;
      setLock(state, t);
      const lines = 1 + CV.weapon.cannonLines * wl;
      const spread = (w.spreadDeg ?? 15) * DEG;
      const aim = p.angle;
      for (let i = 0; i < lines; i++) {
        const offset = (i - (lines - 1) / 2) * 6 * DEG;
        const a = aim + offset + state.rng.range(-spread / 2, spread / 2);
        const s = spawnShot(state, 'cannon', muzzleX, muzzleY, a, w.shotSpeed, w.shotRadius, w.damage * mul, w.range);
        if (s && assist) assistHoming(state, s, t);
      }
      state.events.push({ type: 'weaponFired', weapon: w.id, x: muzzleX, y: muzzleY, angle: aim });
      return true;
    }
    case 'beam': {
      const p = aimFor(state, c, w.range, false, 1e9);
      if (!p) return false;
      setLock(state, p.t);
      const scale = 1 + CV.weapon.laserDuration * wl;
      const ticks = Math.round((w.beamTicks ?? 4) * scale);
      const dur = (w.beamDuration ?? 0.4) * scale;
      const angle = p.t ? Math.atan2(p.t.y - c.y, p.t.x - c.x) : p.angle;
      state.beams.push({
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
      const p = aimFor(state, c, w.range, w.mode === 'priority', w.shotSpeed);
      if (!p) return false;
      const t = p.t;
      setLock(state, t);
      const angle = p.angle;
      const shell = w.mode === 'shell';
      const s = spawnShot(state, shell ? 'shell' : 'disruptor', muzzleX, muzzleY, angle, w.shotSpeed, w.shotRadius, w.damage * mul, w.range, {
        blastRadius: shell ? (w.blastRadius ?? 40) * (1 + CV.weapon.pulseBlast * wl) : 0,
        bossMul: shell ? 1 : (w.bossMul ?? 1) * (1 + CV.weapon.disruptorBoss * wl),
        target: t ? t.escort : null,
        targetBoss: t ? t.boss : false,
        turnRate: t ? (shell ? 0.8 : 1.5) : 0, // 펄스탄·교란포는 약하게 따라간다 (대상 없이 쏘면 직진)
      });
      if (s) assistHoming(state, s, t);
      state.events.push({ type: 'weaponFired', weapon: w.id, x: muzzleX, y: muzzleY, angle });
      return true;
    }
    case 'lance': {
      const p = aimFor(state, c, w.range, true, w.shotSpeed);
      if (!p) return false;
      setLock(state, p.t);
      const angle = p.angle;
      spawnShot(state, 'lance', muzzleX, muzzleY, angle, w.shotSpeed, w.shotRadius, w.damage * mul, w.range, {
        pierce: true,
        hitIds: [],
      });
      state.events.push({ type: 'weaponFired', weapon: w.id, x: muzzleX, y: muzzleY, angle });
      return true;
    }
  }
}

/** 보조 화기: 후방 기관총 */
function updateRearGun(state: AirState, c: Craft, dt: number): void {
  const l = lvl(state, 'rearGun');
  if (l <= 0) return;
  state.rearTimer -= dt;
  if (state.rearTimer > 0) return;
  const g = CV.rearGun;
  const back = c.heading + Math.PI;
  const t = findTarget(state, c, g.range, false, (a) => Math.abs(Math.atan2(Math.sin(a - back), Math.cos(a - back))) <= Math.PI / 2);
  if (!t) {
    state.rearTimer = 0.1;
    return;
  }
  const angle = leadAngle(state, c, t, g.shotSpeed);
  const s = spawnShot(state, 'rear', c.x, c.y, angle, g.shotSpeed, 3, g.damage * damageMul(state), g.range);
  if (s) s.weapon = 'rearGun';
  state.rearTimer = g.interval * (1 - g.perLevelInterval * (l - 1));
}

/** 궤도 드론 위치 (렌더러도 같은 함수를 쓴다) */
export function droneSlots(state: AirState): { x: number; y: number }[] {
  const l = lvl(state, 'orbitDrone');
  const c = state.craft[0];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < l; i++) {
    const a = state.droneAngle + (i / l) * Math.PI * 2;
    out.push({ x: c.x + Math.cos(a) * CV.orbitDrone.radius, y: c.y + Math.sin(a) * CV.orbitDrone.radius });
  }
  return out;
}

const near: Escort[] = [];

function updateOrbitDrones(state: AirState, dt: number): void {
  const l = lvl(state, 'orbitDrone');
  if (l <= 0) return;
  const g = CV.orbitDrone;
  state.droneAngle += g.angularSpeed * dt;
  const dmg = g.damage * (1 + g.perLevelDamage * (l - 1)) * damageMul(state);
  for (const p of droneSlots(state)) {
    state.hash.query(p.x, p.y, g.droneRadius, near, 20);
    for (const e of near) {
      if (!e.alive || e.droneReady > 0) continue;
      const r = g.droneRadius + e.radius;
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > r * r) continue;
      e.droneReady = g.hitCooldown;
      damageEscort(state, e, dmg);
    }
  }
}

function explode(state: AirState, s: AirShot): void {
  if (s.exploded) return;
  s.exploded = true;
  s.alive = false;
  const r = s.blastRadius;
  state.events.push({ type: 'explosion', x: s.x, y: s.y, radius: r, source: 'shell' });
  state.hash.query(s.x, s.y, r, near, 20);
  for (const e of near) {
    if (!e.alive) continue;
    const rr = r + e.radius;
    if ((e.x - s.x) ** 2 + (e.y - s.y) ** 2 <= rr * rr) damageEscort(state, e, s.damage);
  }
  const b = state.boss;
  if (b && b.alive && (b.x - s.x) ** 2 + (b.y - s.y) ** 2 <= (r + b.radius) ** 2) damageBoss(state, s.damage, s.weapon);
}

function hitShot(state: AirState, s: AirShot, e: Escort | null): void {
  if (s.blastRadius > 0) {
    explode(state, s);
    return;
  }
  if (e) damageEscort(state, e, s.damage);
  else damageBoss(state, s.damage * s.bossMul, s.weapon);
  if (s.pierce) s.hitIds!.push(e ? e.id : -1);
  else s.alive = false;
}

function updateShots(state: AirState, dt: number): void {
  const b = state.boss;
  for (const s of state.shots) {
    if (!s.alive) continue;
    // 유도: 대상이 사라지면 직진
    if (s.turnRate > 0) {
      let tx: number | null = null;
      let ty = 0;
      if (s.targetBoss && bossTargetable(state)) {
        tx = b!.x;
        ty = b!.y;
      } else if (s.target && s.target.alive) {
        tx = s.target.x;
        ty = s.target.y;
      }
      if (tx !== null) {
        const cur = Math.atan2(s.vy, s.vx);
        const want = Math.atan2(ty - s.y, tx - s.x);
        const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        const turn = s.turnRate * dt;
        const a = cur + Math.max(-turn, Math.min(turn, diff));
        s.vx = Math.cos(a) * s.speed;
        s.vy = Math.sin(a) * s.speed;
      }
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.travelLeft -= s.speed * dt;
    if (s.travelLeft <= 0) {
      if (s.blastRadius > 0) explode(state, s);
      s.alive = false;
      continue;
    }
    state.hash.query(s.x, s.y, s.radius, near, 20);
    for (const e of near) {
      if (!e.alive || !s.alive) continue;
      if (s.hitIds && s.hitIds.includes(e.id)) continue;
      const r = s.radius + e.radius;
      if ((e.x - s.x) ** 2 + (e.y - s.y) ** 2 <= r * r) hitShot(state, s, e);
    }
    if (s.alive && b && b.alive && b.dyingLeft < 0 && !(s.hitIds && s.hitIds.includes(-1))) {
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

function updateBeams(state: AirState, c: Craft, dt: number): void {
  for (const bm of state.beams) {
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
        if (e.alive && beamHits(c.x, c.y, bm.angle, bm.length, bm.width / 2, e.x, e.y, e.radius)) damageEscort(state, e, bm.damage);
      }
      const b = state.boss;
      if (b && b.alive && beamHits(c.x, c.y, bm.angle, bm.length, bm.width / 2, b.x, b.y, b.radius)) {
        damageBoss(state, bm.damage, state.weapon.id);
      }
    }
  }
  state.beams = state.beams.filter((bm) => bm.life > 0);
}

/** 무장·보조 화기·탄·광선 갱신 */
export function updateWeapons(state: AirState, dt: number): void {
  const c = state.craft[0];
  if (state.chaffTimer > 0) state.chaffTimer = Math.max(0, state.chaffTimer - dt);
  if (state.lock) {
    state.lock.age += dt;
    if (state.lock.age > 0.6) state.lock = null;
  }
  if (c.alive && !state.outcome) {
    c.weaponCooldown -= dt;
    if (c.weaponCooldown <= 0) {
      // 대상이 없으면 짧게 기다렸다 다시 찾는다 (발사 간격을 소모하지 않음)
      c.weaponCooldown = fireWeapon(state, c) ? weaponInterval(state) : 0.1;
    }
    updateRearGun(state, c, dt);
    updateOrbitDrones(state, dt);
  }
  updateShots(state, dt);
  updateBeams(state, c, dt);
}
