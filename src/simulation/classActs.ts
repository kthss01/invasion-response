// 병과 능력의 새 행동 (19 문서 2.3절): 돌격병·보병·로켓병·기관총병·저격병, 그리고 늦게 터지는 폭발과 구역.
// 기술병의 설치물은 turrets.ts, 의무병의 드론은 medicDrones.ts 에 있다. 수치는 content/classActs.ts [잠정].
// 난수를 쓰지 않는다. 상태는 처음 쓸 때 만드는 RunState.acts 와 Soldier.fx 에 둔다.
import { mastered, MASTERY_FX } from '../content/lineMastery';
import { distSq } from '../core/math';
import { abilityState, classFx, cooldownReady, durationOf, enemyFx, hasAbility, isHighValue, shockAround, triggerAbility } from './abilities';
import { damageEnemy, scaledDamage } from './combat';
import { pushWeight, stunEnemy } from './crowdControl';
import { isAirborne } from './gliders';
import { updateMedicDrones, type MedicDrone } from './medicDrones';
import { crowdAngles, crowdSpots, inReach } from './shiftTactics';
import type { Enemy, ExplodeSpec, Projectile, RunState, Soldier } from './state';
import { updateEngineers, type AmmoCrate, type Charge, type Turret } from './turrets';
import { sees, shove } from './walls';
import { bestCluster, explode, extraShot, nearestTo, weaponRange } from './weapons';

type Point = { x: number; y: number };

/** 늦게 터지는 폭발: 이중 탄두, 확산탄, 상공 강습, 중포탑, 줄폭약, 화력 요청 */
export interface LateBlast extends Point {
  left: number;
  total: number;
  spec: ExplodeSpec;
  owner: number;
  /** 머리 위에서 떨어지거나 땅에서 예고하는 것의 그림 */
  look?: 'top' | 'shell' | 'line' | 'order';
  /** 이 적을 따라간다 (떨어지기 직전까지) */
  follow?: number;
}

/** 조명탄이 밝힌 구역 */
export interface FlareZone extends Point {
  radius: number;
  left: number;
  total: number;
}

/** 저지선: (x, y) 를 지나 (ux, uy) 방향으로 길게 누운 선. (nx, ny) 는 적이 오는 쪽 */
export interface HoldLine extends Point {
  owner: number;
  ux: number;
  uy: number;
  nx: number;
  ny: number;
  half: number;
  left: number;
  total: number;
  /** 이미 멈춘 적과 다음에 쏠 수 있을 때까지 */
  hit: number[];
  rest: number;
}

export interface ActsField {
  late: LateBlast[];
  flares: FlareZone[];
  lines: HoldLine[];
  turrets: Turret[];
  charges: Charge[];
  crates: AmmoCrate[];
  drones: MedicDrone[];
  /** 요새: 분대가 거치한 듯 세게 쏘는 남은 시간 */
  fortLeft: number;
  nextId: number;
}

/** 잇달아 쏘는 사격 하나 (근접 제압, 벌집 로켓, 전방위 사격, 숨 멎기, 감시 구역) */
export interface Volley {
  id: string;
  left: number;
  total: number;
  timer: number;
  gap: number;
  angle: number;
  /** 이미 고른 적 (벌집 로켓) */
  used?: number[];
}

const scratch: Enemy[] = [];
const near: Enemy[] = [];

export function actsOf(state: RunState): ActsField {
  return (state.acts ??= { late: [], flares: [], lines: [], turrets: [], charges: [], crates: [], drones: [], fortLeft: 0, nextId: 1 });
}

/** 능력이 주는 피해: 무기 단계와 분대 배율 */
export function actDamage(state: RunState, s: Soldier, base: number): number {
  return scaledDamage(state, base * state.balance.weaponTiers[s.tier].damageMul);
}

/** (dx, dy)와 각도 a 의 차이 (0~π) */
function offAngle(dx: number, dy: number, a: number): number {
  const d = Math.atan2(dy, dx) - a;
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
}

/** 부채꼴 안의 적 (맞힐 수 있는 것만) */
export function inCone(state: RunState, at: Point, angle: number, reach: number, half: number): Enemy[] {
  return inReach(state, at.x, at.y, reach, near).filter((e) => distSq(at.x, at.y, e.x, e.y) < 1 || offAngle(e.x - at.x, e.y - at.y, angle) <= half);
}

/** 적을 at 에서 바깥으로 민다. 무거운 적은 덜 밀리고 보스는 밀리지 않는다 */
export function pushFrom(state: RunState, e: Enemy, at: Point, dist: number): void {
  const p = dist * pushWeight(state, e);
  if (p <= 0) return;
  const d = Math.hypot(e.x - at.x, e.y - at.y);
  shove(state, e, d > 1e-6 ? ((e.x - at.x) / d) * p : p, d > 1e-6 ? ((e.y - at.y) / d) * p : 0);
}

/** 적이 가장 몰린 방향: 가장 붐비는 칸을 고른 뒤 그 둘레 적들의 평균 방향으로 다듬는다. 적이 없으면 undefined */
function densest(state: RunState, at: Point, reach: number): number | undefined {
  const [a] = crowdAngles(state, at.x, at.y, reach, 1);
  if (a === undefined) return undefined;
  let [x, y] = [0, 0];
  for (const e of inCone(state, at, a, reach, 0.25)) {
    const d = Math.hypot(e.x - at.x, e.y - at.y) || 1;
    x += (e.x - at.x) / d;
    y += (e.y - at.y) / d;
  }
  return x === 0 && y === 0 ? a : Math.atan2(y, x);
}

/** 적이 가장 몰린 방향. 없으면 보는 쪽 */
export function crowdAngle(state: RunState, at: Point & { faceX: number; faceY: number }, reach: number): number {
  return densest(state, at, reach) ?? Math.atan2(at.faceY, at.faceX);
}

function countNear(state: RunState, at: Point, r: number): number {
  return inReach(state, at.x, at.y, r, scratch).length;
}

export function crowdedNear(state: RunState, at: Point): boolean {
  const fx = state.balance.abilityFx;
  return countNear(state, at, fx.enemiesNearRadius) >= fx.enemiesNearCount;
}

export function lateBlast(state: RunState, b: Omit<LateBlast, 'total'>): void {
  actsOf(state).late.push({ ...b, total: b.left });
}

// ─── 폭발에 실리는 능력 ───

/** 로켓병의 폭발에 실을 능력: 부식, 충격, 불길, 이중 탄두 */
export function rocketSpec(state: RunState, s: Soldier, radius: number, damage: number): ExplodeSpec {
  const push = hasAbility(s, 'heavy_shockwave') ? state.balance.abilityFx.shockwave.push : 0;
  const [corrode, fire] = [hasAbility(s, 'heavy_corrode'), hasAbility(s, 'heavy_firestorm')];
  const { tandem } = state.balance.acts;
  return {
    radius,
    damage: actDamage(state, s, damage),
    ...(corrode || push > 0 || fire ? { rocket: { corrode, push, fire } } : {}),
    ...(hasAbility(s, 'rocketeer_tandem') ? { again: { delay: tandem.delay, mul: tandem.mul } } : {}),
  };
}

function grenadeSpec(state: RunState, s: Soldier): ExplodeSpec {
  const g = state.balance.acts.grenade;
  const hot = hasAbility(s, 'infantry_thermobaric');
  const radius = g.radius * (hot ? state.balance.acts.thermobaric.radiusMul : 1) * (mastered(s, 'infantry', 1, 1) ? MASTERY_FX.grenadier.radiusMul : 1);
  return {
    radius,
    damage: actDamage(state, s, g.damage),
    push: g.push,
    ...(hot ? { rocket: { corrode: false, push: 0, fire: true } } : {}),
    ...(hasAbility(s, 'infantry_cluster_shell') ? { cluster: actDamage(state, s, state.balance.acts.cluster.damage) } : {}),
  };
}

/** 폭발 뒤에 이어지는 것 (weapons.ts explode 가 부른다): 확산탄과 이중 탄두 */
export function onExploded(state: RunState, x: number, y: number, spec: ExplodeSpec, owner: number): void {
  if (spec.cluster) {
    const c = state.balance.acts.cluster;
    for (let i = 0; i < c.count; i++) {
      const a = ((i + 0.5) / c.count) * Math.PI * 2;
      lateBlast(state, { x: x + Math.cos(a) * c.spread, y: y + Math.sin(a) * c.spread, left: c.delay + i * 0.03, spec: { radius: c.radius, damage: spec.cluster }, owner });
    }
  }
  if (spec.again) lateBlast(state, { x, y, left: spec.again.delay, spec: { ...spec, damage: Math.round(spec.damage * spec.again.mul), again: undefined }, owner });
}

function fly(s: Soldier, at: Point, speed: number, more: Pick<Projectile, 'kind' | 'explode' | 'travelLeft'> & Partial<Projectile>): Projectile {
  const d = Math.max(1e-6, Math.hypot(at.x - s.x, at.y - s.y));
  return {
    x: s.x,
    y: s.y,
    vx: ((at.x - s.x) / d) * speed,
    vy: ((at.y - s.y) / d) * speed,
    radius: 5,
    damage: 0,
    alive: true,
    tier: s.tier,
    owner: s.index,
    pierceLeft: 0,
    hitIds: [],
    eliteMul: 1,
    counted: true,
    ...more,
  };
}

/** 유탄을 at 에 떨어뜨린다. 날아가는 동안은 적에게 막히지 않는다 */
function lob(state: RunState, s: Soldier, at: Point, spec: ExplodeSpec): void {
  state.projectiles.push(fly(s, at, state.balance.acts.grenade.speed, { kind: 'grenade', explode: spec, travelLeft: Math.hypot(at.x - s.x, at.y - s.y), act: 'shell' }));
  state.events.push({ type: 'soldierFired', index: s.index, x: s.x, y: s.y, dirX: s.faceX, dirY: s.faceY, kind: 'grenade' });
}

function grenadeSpot(state: RunState, s: Soldier, minCount: number = state.balance.acts.grenade.minCount): Enemy | null {
  const g = state.balance.acts.grenade;
  return bestCluster(state, s, g.range, g.minDistance, g.radius, minCount);
}

/** 큰 적부터 n 마리 (최대 체력, 가까운 쪽, id) */
export function biggest(state: RunState, at: Point, range: number, n: number, only?: (e: Enemy) => boolean): Enemy[] {
  const list = inReach(state, at.x, at.y, range, []).filter((e) => !only || only(e));
  const value = (e: Enemy): number => (isHighValue(e) ? 1e6 : 0) + e.maxHp;
  return list.sort((a, b) => value(b) - value(a) || distSq(at.x, at.y, a.x, a.y) - distSq(at.x, at.y, b.x, b.y) || a.id - b.id).slice(0, n);
}

/** 쫓아가는 미사일 하나 */
function missile(state: RunState, s: Soldier, e: Enemy, c: { speed: number; turn: number; range: number }, spec: ExplodeSpec, fan: number, small: boolean): void {
  const a = Math.atan2(e.y - s.y, e.x - s.x) + fan;
  const at = { x: s.x + Math.cos(a), y: s.y + Math.sin(a) };
  state.projectiles.push(fly(s, at, c.speed, { kind: 'rocket', explode: spec, travelLeft: c.range * 2, homing: { id: e.id, turn: c.turn, range: c.range }, act: small ? 'swarm' : 'guided' }));
}

/** 미사일이 표적 쪽으로 돈다 (weapons.ts updateProjectiles 가 매 틱 부른다). 표적이 사라지면 곁의 가장 큰 적으로 옮긴다. 표적을 돌려준다 */
export function steer(state: RunState, pr: Projectile, dt: number): Enemy | null {
  const h = pr.homing!;
  let e = state.enemies.find((x) => x.id === h.id && x.alive && !x.suppressed) ?? null;
  if (!e) {
    e = pr.act === 'swarm' ? nearestTo(state, pr.x, pr.y, 200) : (biggest(state, pr, 260, 1)[0] ?? null);
    if (e) h.id = e.id;
  }
  if (!e) return null;
  const speed = Math.hypot(pr.vx, pr.vy);
  const now = Math.atan2(pr.vy, pr.vx);
  const want = Math.atan2(e.y - pr.y, e.x - pr.x);
  const off = Math.atan2(Math.sin(want - now), Math.cos(want - now));
  // 가까워지면 더 급히 꺾어 표적 둘레를 맴돌지 않는다
  const turn = h.turn * dt * (distSq(pr.x, pr.y, e.x, e.y) < 90 * 90 ? 3 : 1);
  const a = now + Math.max(-turn, Math.min(turn, off));
  pr.vx = Math.cos(a) * speed;
  pr.vy = Math.sin(a) * speed;
  return e;
}

/** 후폭풍: 쏘는 쪽의 반대로 뿜는 불길 (weapons.ts launchRockets 도 부른다) */
export function backblast(state: RunState, s: Soldier, at: Point): void {
  if (!hasAbility(s, 'rocketeer_backblast')) return;
  const c = state.balance.acts.backblast;
  const a = Math.atan2(s.y - at.y, s.x - at.x);
  classFx(state, s, 'backblast', { x: s.x + Math.cos(a) * c.reach, y: s.y + Math.sin(a) * c.reach }, c.reach, { arc: c.half });
  const damage = actDamage(state, s, c.damage);
  for (const e of inCone(state, s, a, c.reach, c.half)) {
    pushFrom(state, e, s, c.push);
    damageEnemy(state, e, damage, s.index);
  }
}

// ─── 잇달아 쏘기 ───

function startVolley(s: Soldier, id: string, total: number, gap: number, angle: number, used?: number[]): void {
  (s.fx.volleys ??= []).push({ id, left: total, total, timer: 0, gap, angle, ...(used ? { used } : {}) });
}

/** 근접 제압의 한 발: 산탄과 함께 앞을 밀어낸다 */
function closeBlastShot(state: RunState, s: Soldier, v: Volley): boolean {
  const c = state.balance.acts.closeBlast;
  const target = nearestTo(state, s.x, s.y, 320);
  if (!target) return false;
  const i = v.total - v.left;
  const around = hasAbility(s, 'assault_sweep_blast');
  const spread = v.total > 1 ? (i / (v.total - 1)) * 2 - 1 : 0;
  const a = around ? v.angle + (i / v.total) * Math.PI * 2 : v.angle + spread * c.arc * (i % 2 === 0 ? 1 : -1);
  extraShot(state, s, target, { angle: a });
  classFx(state, s, 'blast', { x: s.x + Math.cos(a) * c.reach, y: s.y + Math.sin(a) * c.reach }, c.reach, { arc: around ? 0.6 : c.half * 0.6 });
  const push = around ? c.sweepPush : i === 0 ? c.push : c.nudge;
  for (const e of inCone(state, s, a, c.reach, around ? 0.7 : c.half)) pushFrom(state, e, s, push);
  if (hasAbility(s, 'assault_spearhead')) {
    const at = { x: s.x + Math.cos(a) * c.reach, y: s.y + Math.sin(a) * c.reach };
    for (const o of state.squad) {
      if (o !== s && o.state === 'active') extraShot(state, o, target, { angle: Math.atan2(at.y - o.y, at.x - o.x), damageMul: state.balance.acts.spearhead.damageMul });
    }
  }
  if (v.left <= 1 && mastered(s, 'assault', 0, 2)) shockAround(state, s, 'burst', MASTERY_FX.breach.burst);
  s.fireTimer = Math.max(s.fireTimer, v.gap);
  return true;
}

function swarmShot(state: RunState, s: Soldier, v: Volley): boolean {
  const c = state.balance.acts.swarm;
  const list = inReach(state, s.x, s.y, c.range, []).filter((e) => !v.used!.includes(e.id));
  const pool = list.length > 0 ? list : inReach(state, s.x, s.y, c.range, []);
  if (pool.length === 0) return false;
  pool.sort((a, b) => a.id - b.id);
  const e = pool[Math.floor(((v.total - v.left) / v.total) * pool.length)];
  v.used!.push(e.id);
  missile(state, s, e, c, { radius: c.radius, damage: actDamage(state, s, c.damage) }, ((v.left % 4) - 1.5) * 0.5, true);
  state.events.push({ type: 'soldierFired', index: s.index, x: s.x, y: s.y, dirX: s.faceX, dirY: s.faceY, kind: 'rocket' });
  return true;
}

function ringShot(state: RunState, s: Soldier, v: Volley): boolean {
  const target = nearestTo(state, s.x, s.y, weaponRange(state, s));
  s.fireTimer = Math.max(s.fireTimer, v.gap * 2);
  if (!target) return true;
  const c = state.balance.acts.ringFire;
  extraShot(state, s, target, { angle: v.angle + ((v.total - v.left) / v.total) * Math.PI * 2 * c.turns });
  return true;
}

function breathShot(state: RunState, s: Soldier, v: Volley): boolean {
  const range = weaponRange(state, s);
  const [e] = biggest(state, s, range, 1);
  s.fireTimer = Math.max(s.fireTimer, v.gap);
  if (!e) return false;
  classFx(state, s, 'precision', e, e.radius, { enemy: e.id });
  return extraShot(state, s, e, { precise: true });
}

/** 감시 구역: 분대에 가장 가까운 적부터 */
function watchShot(state: RunState, s: Soldier): boolean {
  const p = state.player;
  const range = weaponRange(state, s);
  const e = nearestTo(state, p.x, p.y, state.balance.acts.watchZone.radius, (o) => distSq(s.x, s.y, o.x, o.y) <= range * range && sees(state, s, o));
  if (e) extraShot(state, s, e, {});
  return true;
}

function updateVolleys(state: RunState, s: Soldier, dt: number): void {
  const list = s.fx.volleys;
  if (!list || list.length === 0) return;
  for (const v of list) {
    v.timer -= dt;
    while (v.left > 0 && v.timer <= 1e-9) {
      const ok =
        v.id === 'assault_close_quarters' ? closeBlastShot(state, s, v)
        : v.id === 'rocketeer_swarm' ? swarmShot(state, s, v)
        : v.id === 'heavy_ring_fire' ? ringShot(state, s, v)
        : v.id === 'sniper_breath' ? breathShot(state, s, v)
        : watchShot(state, s);
      v.left = ok ? v.left - 1 : 0;
      v.timer += v.gap;
    }
  }
  s.fx.volleys = list.filter((v) => v.left > 0);
}

/** 지금 이 능력으로 잇달아 쏘는 중인가 */
export function inVolley(s: Soldier, id: string): boolean {
  return s.fx.volleys?.some((v) => v.id === id) ?? false;
}

// ─── 병과별 발동 ───

function actAssault(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  const crowded = crowdedNear(state, s);
  if (crowded && cooldownReady(s, 'assault_close_quarters')) {
    triggerAbility(state, s, 'assault_close_quarters');
    const shots = hasAbility(s, 'assault_rapid_blast') ? c.closeBlast.rapid : c.closeBlast.shots;
    const near = nearestTo(state, s.x, s.y, state.balance.abilityFx.enemiesNearRadius);
    const angle = near && !hasAbility(s, 'assault_sweep_blast') ? crowdAngle(state, s, state.balance.abilityFx.enemiesNearRadius) : crowdAngle(state, s, 220);
    startVolley(s, 'assault_close_quarters', shots, c.closeBlast.gap, angle);
    abilityState(s, 'assault_close_quarters')!.activeLeft = shots * c.closeBlast.gap;
    return; // 같은 순간에 여러 능력을 쏟지 않는다
  }
  if (cooldownReady(s, 'assault_slug')) {
    const a = densest(state, s, c.slug.range);
    if (a !== undefined && inCone(state, s, a, c.slug.range, 0.2).length >= c.slug.minCount) {
      triggerAbility(state, s, 'assault_slug');
      slug(state, s, a);
      return;
    }
  }
  if (crowded && cooldownReady(s, 'assault_dragon_breath')) {
    triggerAbility(state, s, 'assault_dragon_breath');
    dragonBreath(state, s, crowdAngle(state, s, c.dragonBreath.reach));
  }
}

/** 관통 산탄: 곧은 줄 위의 적을 모두 꿰뚫고 양옆으로 밀친다 */
function slug(state: RunState, s: Soldier, a: number): void {
  const c = state.balance.acts.slug;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  classFx(state, s, 'slug', { x: s.x + dx * c.range, y: s.y + dy * c.range }, c.half);
  const damage = actDamage(state, s, c.damage);
  for (const e of inReach(state, s.x, s.y, c.range, [])) {
    const along = (e.x - s.x) * dx + (e.y - s.y) * dy;
    const across = (e.y - s.y) * dx - (e.x - s.x) * dy;
    if (along < 0 || Math.abs(across) > c.half + e.radius) continue;
    const side = (across >= 0 ? 1 : -1) * c.side * pushWeight(state, e);
    if (side !== 0) shove(state, e, -dy * side, dx * side);
    damageEnemy(state, e, damage, s.index);
  }
  s.faceX = dx;
  s.faceY = dy;
}

function dragonBreath(state: RunState, s: Soldier, a: number): void {
  const c = state.balance.acts.dragonBreath;
  classFx(state, s, 'breath', { x: s.x + Math.cos(a) * c.reach, y: s.y + Math.sin(a) * c.reach }, c.reach, { arc: c.half, sec: c.sec });
  const damage = actDamage(state, s, c.damage);
  for (const e of inCone(state, s, a, c.reach, c.half)) damageEnemy(state, e, damage, s.index);
  const tickSec = state.balance.abilityFx.firestorm.tickSec;
  for (let i = 0; i < c.zones; i++) {
    // 가까운 쪽 둘, 먼 쪽 셋으로 부채꼴을 채운다
    const far = i >= 2;
    const at = a + (far ? i - 3 : i - 0.5) * c.half * (far ? 0.8 : 0.9);
    const d = c.reach * (far ? 0.78 : 0.4);
    state.squadFx.fires.push({ x: s.x + Math.cos(at) * d, y: s.y + Math.sin(at) * d, radius: c.radius, left: c.sec, tickLeft: tickSec, damage: actDamage(state, s, c.dps * tickSec), owner: s.index, explosive: false });
  }
}

function actInfantry(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  if (cooldownReady(s, 'infantry_hold_line') && crowdedNear(state, s)) {
    const a = crowdAngle(state, { ...state.player }, 300);
    triggerAbility(state, s, 'infantry_hold_line');
    const [nx, ny] = [Math.cos(a), Math.sin(a)];
    const at = { x: state.player.x + nx * c.holdLine.ahead, y: state.player.y + ny * c.holdLine.ahead };
    const sec = durationOf('infantry_hold_line', 5);
    actsOf(state).lines.push({ owner: s.index, ...at, ux: -ny, uy: nx, nx, ny, half: c.holdLine.half, left: sec, total: sec, hit: [], rest: 0 });
    classFx(state, s, 'line', at, c.holdLine.half, { arc: a, sec });
  }
  if (cooldownReady(s, 'infantry_flash_shell') && crowdedNear(state, s)) {
    const at = bestCluster(state, s, 260, 40, c.flashShell.radius, 3);
    if (at) {
      triggerAbility(state, s, 'infantry_flash_shell');
      lob(state, s, at, { radius: c.flashShell.radius, damage: 0, flash: true });
      return;
    }
  }
  if (cooldownReady(s, 'infantry_grenade_volley')) {
    const at = grenadeSpot(state, s, 6);
    if (at) {
      triggerAbility(state, s, 'infantry_grenade_volley');
      const a = Math.atan2(at.y - s.y, at.x - s.x);
      const d = Math.max(c.volley.reach * 0.6, Math.min(state.balance.acts.grenade.range, Math.hypot(at.x - s.x, at.y - s.y)));
      for (let i = 0; i < c.volley.count; i++) {
        const b = a + ((i / (c.volley.count - 1)) * 2 - 1) * (c.volley.arc / 2);
        lob(state, s, { x: s.x + Math.cos(b) * d, y: s.y + Math.sin(b) * d }, grenadeSpec(state, s));
      }
      return;
    }
  }
  if (cooldownReady(s, 'infantry_grenade')) {
    const at = grenadeSpot(state, s);
    if (!at) return;
    triggerAbility(state, s, 'infantry_grenade');
    lob(state, s, at, grenadeSpec(state, s));
  }
}

/** 집중 사격이 끝났다: 마무리 유탄 */
function endFocus(state: RunState, s: Soldier): void {
  if (!hasAbility(s, 'infantry_finishing_grenade')) return;
  const at = grenadeSpot(state, s, 1) ?? nearestTo(state, s.x, s.y, state.balance.acts.grenade.range);
  if (!at) return;
  triggerAbility(state, s, 'infantry_finishing_grenade');
  lob(state, s, at, grenadeSpec(state, s));
}

function actRocketeer(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  if (cooldownReady(s, 'rocketeer_top_attack')) {
    const [e] = biggest(state, s, c.topAttack.range, 1, isHighValue);
    if (e) {
      triggerAbility(state, s, 'rocketeer_top_attack');
      classFx(state, s, 'topAttack', e, c.topAttack.radius, { sec: c.topAttack.sec, enemy: e.id });
      lateBlast(state, { x: e.x, y: e.y, left: c.topAttack.sec, spec: rocketSpec(state, s, c.topAttack.radius, c.topAttack.damage), owner: s.index, look: 'top', follow: e.id });
      backblast(state, s, e);
      return;
    }
  }
  if (cooldownReady(s, 'rocketeer_guided')) {
    const own = !(s.fx.granted?.includes('rocketeer_guided') ?? false);
    const n = hasAbility(s, 'rocketeer_triple_guided') && own ? c.guided.count : 1;
    const targets = biggest(state, s, c.guided.range, n);
    if (targets.length > 0) {
      triggerAbility(state, s, 'rocketeer_guided');
      targets.forEach((e, i) => missile(state, s, e, c.guided, rocketSpec(state, s, c.guided.radius, c.guided.damage), (i - (targets.length - 1) / 2) * 0.5, false));
      state.events.push({ type: 'soldierFired', index: s.index, x: s.x, y: s.y, dirX: s.faceX, dirY: s.faceY, kind: 'rocket' });
      backblast(state, s, targets[0]);
      return;
    }
  }
  if (cooldownReady(s, 'rocketeer_swarm') && countNear(state, s, c.swarm.range) >= 4) {
    triggerAbility(state, s, 'rocketeer_swarm');
    startVolley(s, 'rocketeer_swarm', c.swarm.shots, c.swarm.gap, 0, []);
    const e = nearestTo(state, s.x, s.y, c.swarm.range);
    if (e) backblast(state, s, e);
  }
}

/** 둘러싸였는가: 네 쪽 가운데 세 쪽 이상에 적이 있다 */
function ringed(state: RunState, s: Soldier): boolean {
  const c = state.balance.acts.ringFire;
  const list = inReach(state, s.x, s.y, c.radius, scratch);
  if (list.length < c.count) return false;
  const sides = new Set(list.map((e) => Math.floor(((Math.atan2(e.y - s.y, e.x - s.x) + Math.PI) / (Math.PI * 2)) * 4) % 4));
  return sides.size >= c.sides;
}

function actHeavy(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  if (s.weapon === 'mg' && cooldownReady(s, 'heavy_ring_fire') && ringed(state, s)) {
    triggerAbility(state, s, 'heavy_ring_fire');
    const sec = durationOf('heavy_ring_fire', 3);
    startVolley(s, 'heavy_ring_fire', Math.round(sec / c.ringFire.gap), c.ringFire.gap, Math.atan2(s.faceY, s.faceX));
    classFx(state, s, 'ring', s, c.ringFire.radius, { sec });
  }
  if (!cooldownReady(s, 'heavy_gun_shield') || !crowdedNear(state, s)) return;
  triggerAbility(state, s, 'heavy_gun_shield');
  const sec = durationOf('heavy_gun_shield', 4);
  const plates = (state.squadFx.plates ??= []);
  if (hasAbility(s, 'heavy_fortress')) {
    actsOf(state).fortLeft = sec;
    for (let i = 0; i < 3; i++) plates.push({ x: 0, y: 0, ux: 0, uy: 0, left: sec, flash: 0, length: c.fortress.length, look: 'shield', carry: { index: -1, angle: crowdAngle(state, state.player, 240) + (i * Math.PI * 2) / 3, dist: c.fortress.distance } });
  } else plates.push({ x: 0, y: 0, ux: 0, uy: 0, left: sec, flash: 0, length: c.gunShield.length, look: 'shield', carry: { index: s.index, angle: crowdAngle(state, s, 240), dist: c.gunShield.ahead } });
  carryPlates(state, 0);
  classFx(state, s, 'shield', s, 0, { sec });
}

/** 들고 다니는 방탄판: 대원(또는 분대 한가운데)을 따라다니며 적이 몰린 쪽으로 천천히 돈다 */
function carryPlates(state: RunState, dt: number): void {
  for (const p of state.squadFx.plates ?? []) {
    const h = p.carry;
    if (!h) continue;
    const s = h.index >= 0 ? state.squad[h.index] : undefined;
    if (s && s.state !== 'active') {
      p.left = 0;
      continue;
    }
    const at = s ?? state.player;
    if (s && dt > 0 && (state.tick + h.index) % 6 === 0) {
      const off = crowdAngle(state, s, 240) - h.angle;
      const turn = state.balance.acts.gunShield.turnPerSec * dt * 6;
      h.angle += Math.max(-turn, Math.min(turn, Math.atan2(Math.sin(off), Math.cos(off))));
    }
    p.x = at.x + Math.cos(h.angle) * h.dist;
    p.y = at.y + Math.sin(h.angle) * h.dist;
    p.ux = -Math.sin(h.angle);
    p.uy = Math.cos(h.angle);
  }
}

function actSniper(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  const range = weaponRange(state, s);
  if (cooldownReady(s, 'sniper_breath')) {
    const [e] = biggest(state, s, range, 1);
    // 큰 적이 있을 때까지 기다리되, 무리가 많으면 그냥 쓴다
    if (e && (isHighValue(e) || countNear(state, s, range) >= 12)) {
      triggerAbility(state, s, 'sniper_breath');
      startVolley(s, 'sniper_breath', c.breath.shots, c.breath.gap, 0);
      classFx(state, s, 'breathHold', e, 0, { sec: c.breath.shots * c.breath.gap });
      return;
    }
  }
  if (cooldownReady(s, 'sniper_finisher')) {
    const [e] = biggest(state, s, range, 1, (o) => isHighValue(o) && o.hp <= o.maxHp * c.finisher.hpBelow);
    if (e) {
      triggerAbility(state, s, 'sniper_finisher');
      classFx(state, s, 'precision', e, e.radius, { enemy: e.id });
      extraShot(state, s, e, { precise: true, damageMul: c.finisher.damageMul });
    }
  }
  if (cooldownReady(s, 'sniper_flare')) {
    const [at] = crowdSpots(state, 1, c.flare.range, c.flare.radius);
    if (at && countNear(state, at, c.flare.radius) >= c.flare.minCount) {
      triggerAbility(state, s, 'sniper_flare');
      const sec = durationOf('sniper_flare', 5);
      actsOf(state).flares.push({ ...at, radius: c.flare.radius, left: sec, total: sec });
      classFx(state, s, 'flare', at, c.flare.radius, { sec });
    }
  }
  if (cooldownReady(s, 'sniper_watch_zone') && crowdedNear(state, s)) {
    triggerAbility(state, s, 'sniper_watch_zone');
    const sec = durationOf('sniper_watch_zone', 6);
    startVolley(s, 'sniper_watch_zone', Math.round(sec / c.watchZone.gap), c.watchZone.gap, 0);
    classFx(state, s, 'watch', state.player, c.watchZone.radius, { sec });
  }
}

// ─── 맞았을 때와 쓰러뜨렸을 때 ───

/** 대원 s 가 맞거나 막았다 (squad.ts damageSoldier): 동료를 지키는 능력 */
export function onSquadHit(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  for (const o of state.squad) {
    if (o === s || o.state !== 'active') continue;
    if (cooldownReady(o, 'assault_guardian')) {
      triggerAbility(state, o, 'assault_guardian');
      shockAround(state, o, 'guardian', c.guardian, s);
    }
    if (o.carrying < 0 && cooldownReady(o, 'heavy_ally_cover')) {
      triggerAbility(state, o, 'heavy_ally_cover');
      o.fx.coverAlly = s.index;
      classFx(state, o, 'cover', s, c.allyCover.radius, { ally: s.index, sec: durationOf('heavy_ally_cover', 5) });
    }
  }
}

/** 사선 엄호: 지키는 동료 곁의 가장 가까운 적 (weapons.ts chooseTarget 이 먼저 본다) */
export function coverTarget(state: RunState, s: Soldier, range: number): Enemy | null {
  if ((abilityState(s, 'heavy_ally_cover')?.activeLeft ?? 0) <= 0) return null;
  const o = state.squad[s.fx.coverAlly ?? -1];
  if (o?.state !== 'active') return null;
  return nearestTo(state, o.x, o.y, state.balance.acts.allyCover.radius, (e) => distSq(s.x, s.y, e.x, e.y) <= range * range && sees(state, s, e));
}

/** 처치 (abilities.ts onSoldierKill): 광란 사격과 끊이지 않는 사격 */
export function onActKill(state: RunState, s: Soldier): void {
  const c = state.balance.acts;
  if (cooldownReady(s, 'assault_frenzy')) {
    const times = (s.fx.killTimes ??= []);
    times.push(state.time);
    while (times.length > 0 && state.time - times[0] > c.frenzy.within) times.shift();
    if (times.length >= c.frenzy.kills) {
      s.fx.killTimes = [];
      triggerAbility(state, s, 'assault_frenzy');
      s.reloading = false;
      s.reloadLeft = 0;
      s.ammo = s.magazine;
    }
  }
  const focus = abilityState(s, 'infantry_focus_fire');
  if (focus && focus.activeLeft > 0 && hasAbility(s, 'infantry_unbroken')) {
    const used = s.fx.focusExtra ?? 0;
    const add = Math.min(c.focus.killSec, c.focus.killMax - used);
    if (add > 0) {
      if (used === 0) state.events.push({ type: 'abilityTriggered', index: s.index, abilityId: 'infantry_unbroken', x: s.x, y: s.y });
      focus.activeLeft += add;
      s.fx.focusExtra = used + add;
    }
  }
}

// ─── 매 틱 ───

function updateLate(state: RunState, f: ActsField, dt: number): void {
  if (f.late.length === 0) return;
  const now = f.late;
  f.late = [];
  for (const b of now) {
    b.left -= dt;
    if (b.follow !== undefined && b.left > state.balance.acts.topAttack.lock) {
      const e = state.enemies.find((x) => x.id === b.follow && x.alive);
      if (e) [b.x, b.y] = [e.x, e.y];
    }
    if (b.left <= 1e-9) explode(state, b.x, b.y, b.spec, b.owner);
    else f.late.push(b);
  }
}

function updateFlares(state: RunState, f: ActsField, dt: number): void {
  if (f.flares.length === 0) return;
  for (const z of f.flares) {
    z.left -= dt;
    for (const e of inReach(state, z.x, z.y, z.radius, scratch)) {
      const fx = enemyFx(e);
      fx.litLeft = 0.1;
      fx.scanLeft = Math.max(fx.scanLeft ?? 0, 0.1);
    }
  }
  f.flares = f.flares.filter((z) => z.left > 0);
}

/** 저지선을 넘어온 적을 하나씩 쏴 멈춘다 */
function updateLines(state: RunState, f: ActsField, dt: number): void {
  if (f.lines.length === 0) return;
  const c = state.balance.acts.holdLine;
  for (const l of f.lines) {
    l.left -= dt;
    l.rest -= dt;
    const s = state.squad[l.owner];
    if (s?.state !== 'active') {
      l.left = 0;
      continue;
    }
    if (l.rest > 0) continue;
    for (const e of state.enemies) {
      if (!e.alive || e.suppressed || isAirborne(e) || l.hit.includes(e.id)) continue;
      const deep = -((e.x - l.x) * l.nx + (e.y - l.y) * l.ny);
      if (deep < 0 || deep > c.depth || Math.abs((e.x - l.x) * l.ux + (e.y - l.y) * l.uy) > l.half || !sees(state, s, e)) continue;
      l.hit.push(e.id);
      l.rest = c.gap;
      classFx(state, s, 'lineShot', e, e.radius, { enemy: e.id });
      damageEnemy(state, e, actDamage(state, s, c.damage), s.index);
      stunEnemy(state, e, c.stunSec);
      break;
    }
  }
  f.lines = f.lines.filter((l) => l.left > 0);
}

/** 화력 요청 (commandOrder.ts): 분대 밖 멀리에서 떨어지는 포격 */
export function callBarrage(state: RunState, m: Soldier, spots: readonly Point[], c: { gapSec: number; radius: number; damage: number }): void {
  spots.forEach((p, i) => lateBlast(state, { x: p.x, y: p.y, left: 0.9 + i * c.gapSec, spec: { radius: c.radius, damage: actDamage(state, m, c.damage) }, owner: m.index, look: 'order' }));
}

/** 진지 구축 (commandOrder.ts): 분대 둘레에 방벽 셋 */
export function raiseWalls(state: RunState, sec: number, distance: number): void {
  const a = crowdAngle(state, state.player, 260);
  for (let i = 0; i < 3; i++) {
    const b = a + (i * Math.PI * 2) / 3;
    const at = { x: state.player.x + Math.cos(b) * distance, y: state.player.y + Math.sin(b) * distance };
    (state.squadFx.plates ??= []).push({ ...at, ux: -Math.sin(b), uy: Math.cos(b), left: sec, flash: 0, look: 'wall' });
    state.events.push({ type: 'plateDeployed', ...at });
  }
}

/** 요새가 펴져 있는가: 분대가 거치한 듯 세게 쏜다 */
export function fortified(state: RunState): boolean {
  return (state.acts?.fortLeft ?? 0) > 0;
}


/** 매 틱 (updateAbilities 뒤, 무기 앞) */
export function updateClassActs(state: RunState, dt: number): void {
  const f = state.acts;
  if (f) {
    f.fortLeft = Math.max(0, f.fortLeft - dt);
    updateLate(state, f, dt);
    updateFlares(state, f, dt);
    updateLines(state, f, dt);
  }
  carryPlates(state, dt);
  const every = state.balance.abilityFx.checkEveryTicks;
  for (const s of state.squad) {
    if (s.state !== 'active' || s.carrying >= 0) {
      if (s.fx.volleys) s.fx.volleys = undefined;
      s.fx.focusOn = false;
      continue;
    }
    updateVolleys(state, s, dt);
    const focusing = (abilityState(s, 'infantry_focus_fire')?.activeLeft ?? 0) > 0;
    if (s.fx.focusOn && !focusing) endFocus(state, s);
    s.fx.focusOn = focusing;
    if (s.mech || s.itemBusy > 0 || (state.tick + s.index) % every !== 0) continue;
    if (s.classId === 'assault') actAssault(state, s);
    else if (s.classId === 'infantry') actInfantry(state, s);
    else if (s.classId === 'rocketeer') actRocketeer(state, s);
    else if (s.classId === 'heavy') actHeavy(state, s);
    else if (s.classId === 'sniper') actSniper(state, s);
  }
  updateEngineers(state, dt);
  updateMedicDrones(state, dt);
}
