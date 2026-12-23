// 기지 방어전의 아군 방어조 (결정 83) [잠정]: 스스로 장치를 지키며 싸운다. 플레이어가 조작하지 않는다.
// 대원(state.squad)과 따로 둔다: 대형·업기·능력·전멸 판정·작전 보고에 섞이지 않는다. state.garrison 이 없으면 아무 일도 하지 않는다.
import { ALLY, ALLY_STATS, type AllyKind, type GarrisonGroupDef } from '../content/garrison';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import type { DefendDevice, DefendObjectiveState } from './defend';
import { isPsiHeld } from './psi';
import type { Enemy, EnemyShot, RunState } from './state';
import { sees, shove } from './walls';
import { findNearestEnemyFrom } from './weapons';

export interface Ally {
  id: number;
  group: number;
  kind: AllyKind;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  state: 'active' | 'downed' | 'dead';
  invuln: number;
  /** 쓰러진 뒤 전사까지 남은 시간(초). 의무병이 안정화하면 멈춘다 */
  bleed: number;
  stabilized: boolean;
  /** 동료가 일으키는 중인 시간(초) */
  reviveFor: number;
  faceX: number;
  faceY: number;
  moving: boolean;
  target: Enemy | null;
  retargetLeft: number;
  fireLeft: number;
  burstLeft: number;
  ammo: number;
  reloadLeft: number;
  firedTick: number;
}

export interface GarrisonGroup {
  def: GarrisonGroupDef;
  arrived: boolean;
  members: Ally[];
  /** 지키는 자리. key 가 바뀌면 slots 를 새로 정한다 */
  post: { key: string; device: DefendDevice; slots: { x: number; y: number }[] } | null;
}

export interface GarrisonState {
  groups: GarrisonGroup[];
  /** 아군이 쓰러뜨린 적 수 */
  kills: number;
  /** 흩어짐 전용 난수: 아군이 있어도 다른 난수열이 흔들리지 않는다 */
  rng: Rng;
  /** 적마다 마지막으로 고른 아군. 벽 시야 계산이 비싸서 SIGHT_TICKS 마다만 다시 고른다 */
  seen: WeakMap<object, Ally | null>;
}

const SEED_SALT = 0x5bd1e995;
const RETARGET = 0.25;
const YIELD_SPEED = 260;
const NEAR_POST = 120;
const SIGHT_TICKS = 12;
const scratch: Enemy[] = [];
const way = { x: 0, y: 0 };

export function createGarrison(seed: number, defs: readonly GarrisonGroupDef[]): GarrisonState {
  return { groups: defs.map((def) => ({ def, arrived: false, members: [], post: null })), kills: 0, rng: new Rng((seed ^ SEED_SALT) >>> 0), seen: new WeakMap() };
}

/** 조마다 지킬 장치와 막을 침입 지점: 이번 막의 남은 장치에 돌아가며 나누고, 없으면 지휘실로 간다 */
function assignPosts(state: RunState, o: DefendObjectiveState, g: GarrisonState): void {
  const open = o.devices.filter((d) => d.act === o.act && d.hp > 0);
  const devices = open.length > 0 ? open : o.devices.filter((d) => d.key);
  let rank = 0;
  for (const group of g.groups) {
    if (!group.arrived || !group.members.some((a) => a.state === 'active')) continue;
    const device = devices[rank % devices.length];
    const share = Math.floor(rank / devices.length); // 같은 장치를 지키는 몇 번째 조인가
    rank += 1;
    const breaches = o.breaches.filter((b) => b.room === device.room && b.act === o.act && b.state !== 'done');
    const at = breaches.length > 0 ? share % breaches.length : -1;
    const row = breaches.length > 0 ? Math.floor(share / breaches.length) : share;
    const key = `${device.id}/${at}/${row}`;
    if (group.post?.key === key) continue;
    const b = breaches[at];
    const len = b ? Math.hypot(b.x - device.x, b.y - device.y) || 1 : 1;
    const ux = b ? (b.x - device.x) / len : 1;
    const uy = b ? (b.y - device.y) / len : 0;
    const out = Math.min(ALLY.postDistance + row * ALLY.spacing, len * 0.6 + 40);
    const slots = group.members.map((_, i) => {
      const side = (i - (group.members.length - 1) / 2 + (row % 2) * 0.5) * ALLY.spacing;
      return state.walls!.grid.findClear(device.x + ux * out - uy * side, device.y + uy * out + ux * side, ALLY.radius + 4);
    });
    group.post = { key, device, slots };
  }
}

/** 조가 나타나는 자리: 처음부터 있는 조는 지킬 자리, 나중에 오는 조는 승강 통로(없으면 방 구석) */
function arrive(state: RunState, o: DefendObjectiveState, g: GarrisonState, group: GarrisonGroup): void {
  const { def } = group;
  const s = ALLY_STATS[def.kind];
  const plan = state.launch.defense!;
  const hall = plan.rooms.find((r) => r.kind === 'hall');
  const gate = hall ? { x: (hall.x0 + hall.x1) / 2, y: hall.y0 + 100 } : { x: plan.rooms[0].x0 + 100, y: plan.rooms[0].y0 + 100 };
  group.arrived = true;
  for (let i = 0; i < def.size; i++) {
    const at = state.walls!.grid.findClear(gate.x + (i - (def.size - 1) / 2) * ALLY.spacing, gate.y, ALLY.radius + 4);
    group.members.push({
      id: g.groups.indexOf(group) * 100 + i, group: g.groups.indexOf(group), kind: def.kind, x: at.x, y: at.y, radius: ALLY.radius, hp: s.hp, maxHp: s.hp, state: 'active', invuln: 0,
      bleed: ALLY.bleedTime, stabilized: false, reviveFor: 0, faceX: 1, faceY: 0, moving: false, target: null, retargetLeft: i * 0.06, fireLeft: i * 0.2, burstLeft: 0, ammo: s.magazine, reloadLeft: 0, firedTick: -1,
    });
  }
  assignPosts(state, o, g);
  if (def.arriveSec > 0) state.events.push({ type: 'allyArrived', name: def.name, count: def.size, x: gate.x, y: gate.y });
  else group.members.forEach((a, i) => Object.assign(a, group.post!.slots[i]));
}

/** 플레이어 분대에게 자리를 비켜 준다. 비켜섰으면 true (분대는 아군에게 막히지 않는다) */
function yieldToSquad(state: RunState, a: Ally, dt: number): boolean {
  for (const m of state.squad) {
    if (m.state !== 'active') continue;
    const dx = a.x - m.x;
    const dy = a.y - m.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= ALLY.yieldRadius ** 2) continue;
    const d = Math.sqrt(d2);
    shove(state, a, (d > 1e-6 ? dx / d : 1) * YIELD_SPEED * dt, (d > 1e-6 ? dy / d : 0) * YIELD_SPEED * dt);
    return true;
  }
  return false;
}

function move(state: RunState, group: GarrisonGroup, i: number, dt: number): void {
  const a = group.members[i];
  const { device, slots } = group.post!;
  const slot = slots[i];
  const walls = state.walls!;
  const dx = slot.x - a.x;
  const dy = slot.y - a.y;
  const d = Math.hypot(dx, dy);
  a.moving = false;
  // 자리 근처에서는 분대가 먼저다. 먼 길을 가는 중에는 겹쳐 지나간다 (문 앞에서 서로 기다리지 않는다)
  if (d < NEAR_POST && yieldToSquad(state, a, dt)) return;
  if (d < 2) return;
  const step = Math.min(d, ALLY_STATS[a.kind].speed * dt);
  const clear = walls.grid.clearWide(a.x, a.y, slot.x, slot.y, a.radius);
  const path = !clear && walls.goals.get(device.id)?.field.direction(a.x, a.y, way) ? way : { x: dx / d, y: dy / d };
  const nx = a.x + path.x * step;
  const ny = a.y + path.y * step;
  if (d < NEAR_POST && state.squad.some((m) => m.state === 'active' && distSq(m.x, m.y, nx, ny) < (ALLY.yieldRadius + 4) ** 2)) return;
  a.x = nx;
  a.y = ny;
  a.moving = true;
  if (!a.target) {
    a.faceX = path.x;
    a.faceY = path.y;
  }
  walls.grid.pushOut(a, a.radius);
}

function shoot(state: RunState, g: GarrisonState, a: Ally, dt: number): void {
  const s = ALLY_STATS[a.kind];
  a.fireLeft -= dt;
  a.retargetLeft -= dt;
  if (a.reloadLeft > 0) {
    a.reloadLeft -= dt;
    if (a.reloadLeft <= 0) a.ammo = s.magazine;
  }
  const t = a.target;
  if (a.retargetLeft <= 0 || (t && (!t.alive || t.suppressed))) {
    a.target = findNearestEnemyFrom(state, a.x, a.y, s.range);
    a.retargetLeft = RETARGET;
  }
  if (!a.target) {
    a.burstLeft = 0;
    a.fireLeft = Math.max(0, a.fireLeft);
    return;
  }
  const angle = Math.atan2(a.target.y - a.y, a.target.x - a.x);
  a.faceX = Math.cos(angle);
  a.faceY = Math.sin(angle);
  if (a.reloadLeft > 0 || a.fireLeft > 0) return;
  if (a.burstLeft <= 0) a.burstLeft = s.burst;
  // 두 균등 난수의 합: 가운데에 몰리는 흩어짐 (표준편차가 spread)
  const at = angle + (g.rng.next() + g.rng.next() - 1) * s.spread * Math.sqrt(6);
  state.projectiles.push({
    x: a.x, y: a.y, vx: Math.cos(at) * ALLY.shotSpeed, vy: Math.sin(at) * ALLY.shotSpeed, radius: ALLY.shotRadius, damage: s.damage, travelLeft: s.range + a.target.radius, alive: true,
    kind: 'rifle', tier: 'conventional', owner: -1, ally: true, pierceLeft: 0, hitIds: [], explode: null, eliteMul: 1, counted: true,
  });
  a.firedTick = state.tick;
  state.events.push({ type: 'allyFired', x: a.x, y: a.y, dirX: a.faceX, dirY: a.faceY });
  a.burstLeft -= 1;
  a.ammo -= 1;
  a.fireLeft = a.burstLeft > 0 ? s.burstInterval : s.cooldown;
  if (a.ammo > 0) return;
  a.reloadLeft = s.reloadTime;
  a.burstLeft = 0;
}

export function damageAlly(state: RunState, a: Ally, amount: number): void {
  if (a.state !== 'active' || a.invuln > 0 || amount <= 0) return;
  a.invuln = ALLY.invulnTime;
  a.hp = Math.max(0, a.hp - amount);
  if (a.hp > 0) return;
  a.state = 'downed';
  a.moving = false;
  a.target = null;
  state.events.push({ type: 'allyDowned', x: a.x, y: a.y });
  const group = state.garrison!.groups[a.group];
  if (group.members.every((m) => m.state !== 'active')) state.events.push({ type: 'allyGroupLost', name: group.def.name, x: a.x, y: a.y });
}

function touch(state: RunState, a: Ally): void {
  if (a.invuln > 0) return;
  state.hash.query(a.x, a.y, a.radius, scratch, state.balance.boss.radius);
  let most = 0;
  for (const e of scratch) {
    if (!e.alive || e.suppressed || isPsiHeld(e) || e.contactDamage <= most) continue;
    const rr = a.radius + e.radius;
    if (distSq(a.x, a.y, e.x, e.y) < rr * rr) most = e.contactDamage;
  }
  damageAlly(state, a, most);
}

/** 아군 한 틱: 도착 → 자리 → 이동 → 사격 → 접촉 피해 → 출혈. 공간 해시를 만든 뒤, 탄이 움직이기 전에 부른다 */
export function updateGarrison(state: RunState, dt: number): void {
  const g = state.garrison;
  const o = state.objective;
  if (!g || o.kind !== 'defend' || !state.walls) return;
  for (const group of g.groups) if (!group.arrived && state.time >= group.def.arriveSec) arrive(state, o, g, group);
  assignPosts(state, o, g);
  // 쓰러진 아군은 곁에 온 분대가 일으킨다. 숨 고르기(열린 침입 지점이 없는 때)에는 남은 아군도 서로 일으킨다
  const rest = !o.breaches.some((b) => b.state === 'open') && g.groups.some((x) => x.members.some((a) => a.state === 'active'));
  for (const group of g.groups) {
    group.members.forEach((a, i) => {
      if (a.state === 'dead') return;
      if (a.state === 'downed') {
        const helped = rest || state.squad.some((m) => m.state === 'active' && distSq(m.x, m.y, a.x, a.y) < ALLY.helpRadius ** 2);
        a.reviveFor = helped ? a.reviveFor + dt : 0;
        if (a.reviveFor >= ALLY.reviveTime) {
          Object.assign(a, { state: 'active', hp: Math.round(a.maxHp * ALLY.reviveHp), bleed: ALLY.bleedTime, stabilized: false, reviveFor: 0, invuln: ALLY.invulnTime });
          return;
        }
        if (a.stabilized || helped) return;
        a.bleed -= dt;
        if (a.bleed > 0) return;
        a.state = 'dead';
        state.events.push({ type: 'allyKilled', x: a.x, y: a.y });
        return;
      }
      if (a.invuln > 0) a.invuln = Math.max(0, a.invuln - dt);
      move(state, group, i, dt);
      shoot(state, g, a, dt);
      touch(state, a);
    });
  }
}

/** 활동 중인 아군 모두 (없으면 빈 목록) */
export function activeAllies(state: RunState): Ally[] {
  return state.garrison ? state.garrison.groups.flatMap((g) => g.members.filter((a) => a.state === 'active')) : [];
}

/** 적이 노릴 아군: noticeRange 안에서 가장 가깝고 벽에 가리지 않은 아군이 within² 보다 가까우면 그 아군 */
export function allyTarget(state: RunState, e: { x: number; y: number; id?: number }, within: number): Ally | null {
  const g = state.garrison;
  if (!g) return null;
  let best = g.seen.get(e);
  if (best === undefined || (best && best.state !== 'active') || (state.tick + (e.id ?? 0)) % SIGHT_TICKS === 0) {
    best = nearestSeenAlly(state, g, e);
    g.seen.set(e, best);
  }
  return best && distSq(e.x, e.y, best.x, best.y) < within ? best : null;
}

function nearestSeenAlly(state: RunState, g: GarrisonState, e: { x: number; y: number }): Ally | null {
  let best: Ally | null = null;
  let bd = ALLY.noticeRange ** 2;
  for (const group of g.groups) {
    for (const a of group.members) {
      if (a.state !== 'active') continue;
      const d = distSq(e.x, e.y, a.x, a.y);
      if (d >= bd) continue;
      bd = d;
      best = a;
    }
  }
  return best && sees(state, e, best) ? best : null;
}

/** 적 탄이 아군에 닿았으면 피해를 주고 true */
export function shotHitsAlly(state: RunState, s: EnemyShot): boolean {
  if (!state.garrison) return false;
  for (const g of state.garrison.groups) {
    for (const a of g.members) {
      if (a.state !== 'active' || distSq(s.x, s.y, a.x, a.y) >= (a.radius + s.radius) ** 2) continue;
      damageAlly(state, a, s.damage);
      return true;
    }
  }
  return false;
}

/** 의무병의 의무 장비가 곁의 아군에게도 듣는다: 회복, 쓰러진 아군은 안정화 */
export function healAllies(state: RunState, x: number, y: number, radius: number, amount: number): void {
  for (const g of state.garrison?.groups ?? []) {
    for (const a of g.members) {
      if (distSq(x, y, a.x, a.y) > radius * radius) continue;
      if (a.state === 'active') a.hp = Math.min(a.maxHp, a.hp + amount);
      else if (a.state === 'downed') a.stabilized = true;
    }
  }
}

export interface GarrisonCount {
  name: string;
  kind: AllyKind;
  total: number;
  active: number;
  downed: number;
  dead: number;
  arrived: boolean;
  /** 도착까지 남은 시간(초) */
  eta: number;
  /** 지키는 장치 id (움직이는 사람이 없으면 null) */
  device: string | null;
}

/** 조별 인원 (화면과 결과가 함께 쓴다) */
export function garrisonCounts(state: RunState): GarrisonCount[] {
  return (state.garrison?.groups ?? []).map((g) => {
    const n = (s: Ally['state']): number => g.members.filter((a) => a.state === s).length;
    return { name: g.def.name, kind: g.def.kind, total: g.def.size, active: n('active'), downed: n('downed'), dead: n('dead'), arrived: g.arrived, eta: g.arrived ? 0 : Math.max(0, g.def.arriveSec - state.time), device: n('active') > 0 ? (g.post?.device.id ?? null) : null };
  });
}
