// 기술병의 설치물 (19 문서 2.3절): 자동 포탑과 중포탑, 어깨 포탑, 폭약과 지뢰, 탄약 상자, 방벽, 줄폭약.
// 수치는 content/classActs.ts [잠정]. 난수를 쓰지 않는다. 설치물은 적에게 부서지지 않고 시간이 다하면 사라진다.
import { mastered, MASTERY_FX } from '../content/lineMastery';
import { distSq } from '../core/math';
import { cooldownReady, durationOf, hasAbility, triggerAbility } from './abilities';
import { actDamage, actsOf, crowdAngle, crowdedNear, inCone, lateBlast, pushFrom } from './classActs';
import { damageEnemy } from './combat';
import { inReach } from './shiftTactics';
import type { Enemy, RunState, Soldier } from './state';
import { hitsWall } from './walls';
import { bestCluster, explode, nearestTo } from './weapons';

/** 세워 둔 포탑 (표시층은 읽기만 한다) */
export interface Turret {
  id: number;
  owner: number;
  kind: 'gun' | 'heavy';
  x: number;
  y: number;
  /** 포신이 향하는 각도(rad) */
  angle: number;
  left: number;
  total: number;
  fireLeft: number;
  rocketLeft: number;
  /** 마지막으로 쏜 뒤 지난 시간 (표시용) */
  shotAge: number;
  /** 걷는 포탑: 분대 한가운데에서 본 자기 자리 */
  walk?: { x: number; y: number; moving: boolean };
}

/** 심어 둔 폭약과 지뢰 */
export interface Charge {
  id: number;
  owner: number;
  kind: 'claymore' | 'mine';
  x: number;
  y: number;
  /** 폭약이 터지는 쪽 */
  angle: number;
  /** 밟아도 터지지 않는 남은 시간 */
  arm: number;
}

export interface AmmoCrate {
  x: number;
  y: number;
  left: number;
  total: number;
  uses: number;
}

export type TurretEvent =
  /** 포탑을 세웠다 / 다했다 */
  | { type: 'turretPlaced'; id: number; kind: Turret['kind']; x: number; y: number }
  | { type: 'turretGone'; id: number; kind: Turret['kind']; x: number; y: number }
  /** 포탑(source 'gun'·'heavy'·'rocket')이나 어깨 포탑('shoulder')이 (tx, ty)를 쏘았다 */
  | { type: 'turretFired'; source: 'gun' | 'heavy' | 'rocket' | 'shoulder'; index: number; x: number; y: number; tx: number; ty: number }
  | { type: 'chargePlaced'; kind: Charge['kind'] | 'line'; x: number; y: number }
  /** 폭약이 angle 쪽 부채꼴로 터졌다 */
  | { type: 'claymoreBlast'; x: number; y: number; angle: number; reach: number; half: number }
  | { type: 'cratePlaced'; x: number; y: number }
  /** 탄약 상자 덕분에 장전을 바로 끝냈다 */
  | { type: 'crateUsed'; index: number; x: number; y: number };

const scratch: Enemy[] = [];

const reachMul = (s: Soldier): number => (mastered(s, 'engineer', 1, 1) ? MASTERY_FX.sapper.radiusMul : 1);
const gunMul = (s: Soldier): number => (mastered(s, 'engineer', 0, 1) ? MASTERY_FX.gunsmith.damageMul : 1);
const turretDamage = (state: RunState, s: Soldier, base: number): number => actDamage(state, s, base * gunMul(s));

/** 벽에 막히지 않는 자리: 막히면 대원 쪽으로 당긴다 */
function openSpot(state: RunState, s: Soldier, a: number, dist: number): { x: number; y: number } {
  for (let d = dist; d > 0; d -= 12) {
    const at = { x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d };
    if (!hitsWall(state, at.x, at.y)) return at;
  }
  return { x: s.x, y: s.y };
}

function placeTurret(state: RunState, s: Soldier, kind: Turret['kind'], at: { x: number; y: number }, angle: number, sec: number): void {
  const f = actsOf(state);
  const left = sec + (mastered(s, 'engineer', 0, 2) ? MASTERY_FX.gunsmith.lifeSec : 0);
  const c = state.balance.acts;
  const walk = kind === 'gun' && hasAbility(s, 'engineer_walking_turret');
  const [ox, oy] = [at.x - state.player.x, at.y - state.player.y];
  const d = Math.hypot(ox, oy) || 1;
  const id = f.nextId++;
  f.turrets.push({
    id, owner: s.index, kind, ...at, angle, left, total: left, fireLeft: 0.4, rocketLeft: c.turretRocket.gap * 0.5, shotAge: 9,
    ...(walk ? { walk: { x: (ox / d) * c.turret.follow, y: (oy / d) * c.turret.follow, moving: false } } : {}),
  });
  state.events.push({ type: 'turretPlaced', id, kind, ...at });
}

/** 파편: 사방으로 튀는 탄 */
function shrapnel(state: RunState, s: Soldier, x: number, y: number): void {
  if (!hasAbility(s, 'engineer_shrapnel')) return;
  const c = state.balance.acts.shrapnel;
  const damage = actDamage(state, s, c.damage);
  for (let i = 0; i < c.count; i++) {
    const a = ((i + 0.5) / c.count) * Math.PI * 2;
    state.projectiles.push({
      x, y, vx: Math.cos(a) * c.speed, vy: Math.sin(a) * c.speed, radius: 4, damage, travelLeft: c.range, alive: true, kind: 'rifle', tier: s.tier, owner: s.index,
      pierceLeft: 1, hitIds: [], explode: null, eliteMul: 1, counted: true, act: 'shard',
    });
  }
}

function retire(state: RunState, t: Turret): void {
  const s = state.squad[t.owner];
  state.events.push({ type: 'turretGone', id: t.id, kind: t.kind, x: t.x, y: t.y });
  if (!s) return;
  if (hasAbility(s, 'engineer_self_destruct')) {
    const c = state.balance.acts.selfDestruct;
    explode(state, t.x, t.y, { radius: c.radius * reachMul(s), damage: actDamage(state, s, c.damage), push: c.push }, t.owner);
  }
  shrapnel(state, s, t.x, t.y);
}

function updateTurret(state: RunState, t: Turret, dt: number): void {
  const s = state.squad[t.owner];
  const c = state.balance.acts;
  t.left -= dt;
  t.shotAge += dt;
  t.fireLeft -= dt;
  t.rocketLeft -= dt;
  if (t.walk) {
    const [dx, dy] = [state.player.x + t.walk.x - t.x, state.player.y + t.walk.y - t.y];
    const d = Math.hypot(dx, dy);
    t.walk.moving = d > (t.walk.moving ? 6 : 26);
    if (t.walk.moving) {
      const go = Math.min(d, c.turret.speed * dt);
      t.x += (dx / d) * go;
      t.y += (dy / d) * go;
    }
  }
  if (t.kind === 'heavy') {
    if (t.fireLeft > 0) return;
    const h = c.heavyTurret;
    const e = bestCluster(state, t, h.range, 0, h.radius, 1);
    if (!e) return;
    t.fireLeft = h.gap;
    t.shotAge = 0;
    t.angle = Math.atan2(e.y - t.y, e.x - t.x);
    state.events.push({ type: 'turretFired', source: 'heavy', index: t.owner, x: t.x, y: t.y, tx: e.x, ty: e.y });
    lateBlast(state, { x: e.x, y: e.y, left: h.flight, spec: { radius: h.radius, damage: turretDamage(state, s, h.damage) }, owner: t.owner, look: 'shell' });
    return;
  }
  if (t.fireLeft <= 0) {
    const e = nearestTo(state, t.x, t.y, c.turret.range);
    if (e) {
      t.fireLeft += c.turret.fireGap;
      if (t.fireLeft < 0) t.fireLeft = 0;
      t.shotAge = 0;
      t.angle = Math.atan2(e.y - t.y, e.x - t.x);
      state.events.push({ type: 'turretFired', source: 'gun', index: t.owner, x: t.x, y: t.y, tx: e.x, ty: e.y });
      damageEnemy(state, e, turretDamage(state, s, c.turret.damage), t.owner);
    } else t.fireLeft = 0.1;
  }
  if (t.rocketLeft <= 0 && hasAbility(s, 'engineer_turret_rocket')) {
    const r = c.turretRocket;
    const e = bestCluster(state, t, r.range, 40, r.radius, r.minCount);
    t.rocketLeft = e ? r.gap : 0.25;
    if (!e) return;
    const d = Math.max(1e-6, Math.hypot(e.x - t.x, e.y - t.y));
    state.events.push({ type: 'turretFired', source: 'rocket', index: t.owner, x: t.x, y: t.y, tx: e.x, ty: e.y });
    state.projectiles.push({
      x: t.x, y: t.y, vx: ((e.x - t.x) / d) * 420, vy: ((e.y - t.y) / d) * 420, radius: 5, damage: 0, travelLeft: d, alive: true, kind: 'rocket', tier: s.tier, owner: t.owner,
      pierceLeft: 0, hitIds: [], explode: { radius: r.radius, damage: turretDamage(state, s, r.damage) }, eliteMul: 1, counted: true, act: 'swarm',
    });
  }
}

/** 밟힌 폭약과 지뢰를 터뜨린다. 남아 있으면 true */
function updateCharge(state: RunState, m: Charge, dt: number): boolean {
  m.arm = Math.max(0, m.arm - dt);
  if (m.arm > 0) return true;
  const c = state.balance.acts;
  const s = state.squad[m.owner];
  const mine = m.kind === 'mine';
  if (inReach(state, m.x, m.y, mine ? c.minefield.trigger : c.claymore.trigger, scratch).length === 0) return true;
  if (mine) explode(state, m.x, m.y, { radius: c.minefield.radius * reachMul(s), damage: actDamage(state, s, c.minefield.damage) }, m.owner);
  else {
    const k = c.claymore;
    const reach = k.reach * reachMul(s);
    state.events.push({ type: 'claymoreBlast', x: m.x, y: m.y, angle: m.angle, reach, half: k.half });
    // 발밑까지 온 적도 다치게 조금 뒤에서부터 잰다
    const from = { x: m.x - Math.cos(m.angle) * 24, y: m.y - Math.sin(m.angle) * 24 };
    const damage = actDamage(state, s, k.damage);
    for (const e of inCone(state, from, m.angle, reach + 24, k.half)) {
      pushFrom(state, e, from, 30);
      damageEnemy(state, e, damage, m.owner, true);
    }
  }
  if (!mine) shrapnel(state, s, m.x, m.y);
  return false;
}

/** 탄약 상자: 곁의 대원이 장전을 시작하면 바로 끝낸다 */
function updateCrate(state: RunState, b: AmmoCrate, dt: number): void {
  b.left -= dt;
  const r = state.balance.acts.crate.radius;
  for (const s of state.squad) {
    if (b.uses <= 0) break;
    if (s.state !== 'active' || !s.reloading || distSq(s.x, s.y, b.x, b.y) > r * r) continue;
    s.reloading = false;
    s.reloadLeft = 0;
    s.ammo = s.magazine;
    b.uses -= 1;
    state.events.push({ type: 'crateUsed', index: s.index, x: s.x, y: s.y });
  }
}

function act(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  const f = actsOf(state);
  if (cooldownReady(s, 'engineer_heavy_turret')) {
    const e = bestCluster(state, s, c.heavyTurret.range, 0, 85, 5);
    if (e) {
      triggerAbility(state, s, 'engineer_heavy_turret');
      const a = Math.atan2(e.y - s.y, e.x - s.x);
      placeTurret(state, s, 'heavy', openSpot(state, s, a, c.heavyTurret.ahead), a, durationOf('engineer_heavy_turret', 12));
      return;
    }
  }
  if (cooldownReady(s, 'engineer_turret') && inReach(state, s.x, s.y, c.turret.range, scratch).length > 0) {
    triggerAbility(state, s, 'engineer_turret');
    const a = crowdAngle(state, s, c.turret.range);
    const at = openSpot(state, s, a, c.turret.ahead);
    const sec = durationOf('engineer_turret', 10);
    if (hasAbility(s, 'engineer_twin_turret')) {
      for (const side of [-1, 1]) placeTurret(state, s, 'gun', { x: at.x - Math.sin(a) * c.turret.side * side, y: at.y + Math.cos(a) * c.turret.side * side }, a, sec);
    } else placeTurret(state, s, 'gun', at, a, sec);
    if (hasAbility(s, 'engineer_ammo_crate')) {
      const box = openSpot(state, s, a, 24);
      f.crates.push({ ...box, left: c.crate.sec, total: c.crate.sec, uses: c.crate.uses });
      state.events.push({ type: 'cratePlaced', ...box });
    }
    return;
  }
  if (cooldownReady(s, 'engineer_line_charge')) {
    const e = bestCluster(state, s, c.lineCharge.range, 60, 80, 5);
    if (e) {
      triggerAbility(state, s, 'engineer_line_charge');
      const k = c.lineCharge;
      const a = Math.atan2(e.y - s.y, e.x - s.x);
      for (let i = 0; i < k.count; i++) {
        const at = { x: s.x + Math.cos(a) * (k.first + i * k.step), y: s.y + Math.sin(a) * (k.first + i * k.step) };
        if (hitsWall(state, at.x, at.y)) break;
        state.events.push({ type: 'chargePlaced', kind: 'line', ...at });
        lateBlast(state, { ...at, left: k.delay + i * k.gap, spec: { radius: k.radius * reachMul(s), damage: actDamage(state, s, k.damage) }, owner: s.index, look: 'line' });
      }
      return;
    }
  }
  if (cooldownReady(s, 'engineer_barricade') && crowdedNear(state, s)) {
    triggerAbility(state, s, 'engineer_barricade');
    const a = crowdAngle(state, s, 260);
    const at = openSpot(state, s, a, c.barricade.ahead);
    (state.squadFx.plates ??= []).push({ ...at, ux: -Math.sin(a), uy: Math.cos(a), left: durationOf('engineer_barricade', 8), flash: 0, length: c.barricade.length, look: 'wall' });
    state.events.push({ type: 'plateDeployed', ...at });
    return;
  }
  if (cooldownReady(s, 'engineer_claymore') && f.charges.filter((m) => m.kind === 'claymore' && m.owner === s.index).length < c.claymore.max && inReach(state, s.x, s.y, 320, scratch).length > 0) {
    triggerAbility(state, s, 'engineer_claymore');
    const a = crowdAngle(state, s, 320);
    const at = openSpot(state, s, a, c.claymore.ahead);
    f.charges.push({ id: f.nextId++, owner: s.index, kind: 'claymore', ...at, angle: a, arm: c.claymore.arm });
    state.events.push({ type: 'chargePlaced', kind: 'claymore', ...at });
  }
}

/** 걸어온 자리에 지뢰를 떨군다. 한도를 넘으면 가장 오래된 것부터 걷는다 */
function layMine(state: RunState, s: Soldier): void {
  const c = state.balance.acts.minefield;
  const last = (s.fx.mineAt ??= { x: s.x, y: s.y });
  if (distSq(last.x, last.y, s.x, s.y) < c.every * c.every) return;
  [last.x, last.y] = [s.x, s.y];
  const f = actsOf(state);
  f.charges.push({ id: f.nextId++, owner: s.index, kind: 'mine', x: s.x, y: s.y, angle: 0, arm: c.arm });
  state.events.push({ type: 'chargePlaced', kind: 'mine', x: s.x, y: s.y });
  const mine = f.charges.filter((m) => m.kind === 'mine' && m.owner === s.index);
  if (mine.length > c.max) f.charges.splice(f.charges.indexOf(mine[0]), 1);
}

function shoulderGun(state: RunState, s: Soldier, dt: number): void {
  const c = state.balance.acts.shoulder;
  const left = (s.fx.shoulder ?? 0) - dt;
  s.fx.shoulder = Math.max(0, left);
  if (left > 0) return;
  const e = nearestTo(state, s.x, s.y, c.range);
  if (!e) return;
  s.fx.shoulder = c.gap;
  state.events.push({ type: 'turretFired', source: 'shoulder', index: s.index, x: s.x, y: s.y, tx: e.x, ty: e.y });
  damageEnemy(state, e, turretDamage(state, s, c.damage), s.index);
}

/** 매 틱 (classActs.ts updateClassActs 가 부른다) */
export function updateEngineers(state: RunState, dt: number): void {
  const f = state.acts;
  if (f) {
    if (f.turrets.length > 0) {
      for (const t of f.turrets) updateTurret(state, t, dt);
      const done = f.turrets.filter((t) => t.left <= 1e-9);
      f.turrets = f.turrets.filter((t) => t.left > 1e-9);
      for (const t of done) retire(state, t);
    }
    if (f.charges.length > 0) f.charges = f.charges.filter((m) => updateCharge(state, m, dt));
    if (f.crates.length > 0) {
      for (const b of f.crates) updateCrate(state, b, dt);
      f.crates = f.crates.filter((b) => b.left > 0 && b.uses > 0);
    }
  }
  for (const s of state.squad) {
    if (s.state !== 'active' || s.classId !== 'engineer' || s.mech || s.carrying >= 0) continue;
    if (hasAbility(s, 'engineer_minefield')) layMine(state, s);
    if (hasAbility(s, 'engineer_shoulder_gun')) shoulderGun(state, s, dt);
    if (s.itemBusy <= 0 && (state.tick + s.index) % state.balance.abilityFx.checkEveryTicks === 0) act(state, s);
  }
}
