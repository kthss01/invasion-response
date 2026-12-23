// 방어 목표 (docs/design/13-base-defense.md 3절) [잠정]: 정해진 침입 지점에서 나오는 적에게서 장치를 지킨다.
// 지휘실 장치(key)를 잃으면 함락, 다른 장치를 잃으면 그 시설만 손상되고 적이 조금 늘어난다.
// 대장이 있으면 대장을 쓰러뜨려야, 없으면 끝까지 버텨야 이긴다. 수송기는 오지 않는다.
import type { DefensePlan } from '../arena/plan';
import type { DefendObjectiveDef } from '../content/chapters';
import { distSq } from '../core/math';
import { createEnemy } from './enemies';
import { allyTarget } from './garrison';
import type { Enemy, EnemyShot, RunState } from './state';
import { sees, setPathGoal } from './walls';

export interface DefendDevice {
  /** 길 찾기 목적지 이름 (Enemy.goal) */
  id: string;
  room: number;
  x: number;
  y: number;
  name: string;
  key: boolean;
  act: number;
  hp: number;
  maxHp: number;
  /** 다시 맞기까지 남은 시간(초) */
  invuln: number;
  /** 마지막으로 맞은 틱 (표시용), 없으면 -1 */
  hitTick: number;
}

export interface DefendBreach {
  room: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  act: number;
  openTick: number;
  closeTick: number;
  state: 'closed' | 'warning' | 'open' | 'done';
}

export interface DefendObjectiveState {
  kind: 'defend';
  def: DefendObjectiveDef;
  /** 지금 막. 숨 고르기 중이면 다음 막 */
  act: number;
  devices: DefendDevice[];
  breaches: DefendBreach[];
  leader: Enemy | null;
  /** 막아 냈다 / 함락됐다 */
  held: boolean;
  fallen: boolean;
}

export const DEVICE_RADIUS = 34;
/** 침입 예고 시간(초) */
export const BREACH_WARN = 5;
const CONTACT_INVULN = 0.5; // 장치는 0.5초마다 한 번 피해를 받는다
const CONTACT_REACH = 4;
const MAX_ATTACKERS = 4; // 한 번에 세는 공격자 수. 무리에 순식간에 녹지 않게 한다
const TURN_RANGE = 130; // 장치를 노리는 적도 이만큼 가까운 대원에게는 덤빈다
const HP_GROWTH = 1.5; // 위협도 피해 배율의 제곱수 (호송 차량과 같다)
const scratch: Enemy[] = [];

export function createDefendState(def: DefendObjectiveDef, plan: DefensePlan | undefined, toTicks: (sec: number) => number, damageMul = 1): DefendObjectiveState {
  if (!plan) throw new Error('방어 목표에는 방어 배치(RunLaunch.defense)가 필요하다');
  const mul = damageMul ** HP_GROWTH;
  return {
    kind: 'defend',
    def,
    act: 0,
    devices: plan.devices.map((d) => {
      const hp = Math.round((d.key ? def.keyHp : def.deviceHp) * mul);
      return { ...d, hp, maxHp: hp, invuln: 0, hitTick: -1 };
    }),
    breaches: plan.breaches.map((b) => {
      const act = def.acts[b.act];
      return { room: b.room, x: b.x, y: b.y, dirX: b.dirX, dirY: b.dirY, act: b.act, openTick: toTicks(act.from + b.delay), closeTick: toTicks(act.to), state: 'closed' as const };
    }),
    leader: null,
    held: false,
    fallen: false,
  };
}

export function defendState(state: RunState): DefendObjectiveState | null {
  return state.objective.kind === 'defend' ? state.objective : null;
}

/** 지금 가서 지킬 장치: 이번 막 장치 가운데 맞고 있는 곳 → 뚫리는 곳 → 분대에서 가까운 곳 순서 */
export function urgentDevice(state: RunState, o: DefendObjectiveState): DefendDevice | null {
  if (o.held || o.fallen) return null;
  const recent = 3 / state.balance.run.fixedDt;
  let best: DefendDevice | null = null;
  let score = Infinity;
  for (const d of o.devices) {
    if (d.hp <= 0 || d.act !== o.act) continue;
    const hit = d.hitTick >= 0 && state.tick - d.hitTick < recent;
    const open = o.breaches.some((b) => b.room === d.room && (b.state === 'open' || b.state === 'warning'));
    const s = (hit ? 0 : open ? 1e6 : 2e6) + Math.sqrt(distSq(d.x, d.y, state.player.x, state.player.y));
    if (s < score) {
      score = s;
      best = d;
    }
  }
  return best;
}

/** 침입 지점 상태와 막을 진행하고, 때가 되면 대장을 내보낸다. 적 생성보다 먼저 부른다 */
export function updateDefendSpawn(state: RunState): void {
  const o = defendState(state);
  if (!o) return;
  const toTicks = (sec: number): number => Math.round(sec / state.balance.run.fixedDt);
  if (state.walls && state.walls.goals.size === 0) for (const d of o.devices) setPathGoal(state.walls, d.id, d.x, d.y);
  const acts = o.def.acts;
  while (o.act < acts.length - 1 && state.tick >= toTicks(acts[o.act].to)) o.act += 1;
  for (const b of o.breaches) {
    const was = b.state;
    b.state = state.tick >= b.closeTick ? 'done' : state.tick >= b.openTick ? 'open' : state.tick >= b.openTick - toTicks(BREACH_WARN) ? 'warning' : 'closed';
    if (b.state === was) continue;
    if (b.state === 'warning') state.events.push({ type: 'breachWarning', x: b.x, y: b.y });
    if (b.state === 'open') state.events.push({ type: 'breachOpened', x: b.x, y: b.y });
  }
  assignGoals(state, o);
  const l = o.def.leader;
  if (!l || o.leader || state.tick < toTicks(l.time)) return;
  const b = o.breaches.find((x) => x.act === acts.length - 1)!;
  const e = createEnemy(state, state.balance.commander.baseKind, b.x, b.y);
  const mul = state.balance.spawn.objectiveHpMul;
  e.hp = e.maxHp = Math.round(l.hp * mul);
  e.speed = l.speed;
  e.contactDamage = Math.round(l.contactDamage * state.balance.spawn.threatDamageMul);
  e.radius = l.radius;
  e.xp = 0;
  e.commander = true;
  const shield = Math.round(l.shield.max * mul);
  e.elite = { shield, shieldMax: shield, regenDelay: l.shield.regenDelay, regenRate: l.shield.regenRate, sinceHit: 0 };
  o.leader = e;
}

/** 적이 나올 자리: 열린 침입 지점 가운데 하나. 열린 곳이 없으면 null */
export function breachPoint(state: RunState): { x: number; y: number } | null {
  const o = defendState(state);
  if (!o) return null;
  const open = o.breaches.filter((b) => b.state === 'open');
  if (open.length === 0) return null;
  const b = open[Math.floor(state.rng.next() * open.length)];
  const side = state.rng.range(-70, 70);
  return { x: b.x - b.dirY * side, y: b.y + b.dirX * side };
}

/** 일반 적 생성 배율: 잃은 시설만큼 늘고, 열린 침입 지점이 없으면 0 */
export function defendSpawnMul(state: RunState): number {
  const o = defendState(state);
  if (!o) return 1;
  if (!o.breaches.some((b) => b.state === 'open')) return 0;
  return 1 + o.def.lostRate * o.devices.filter((d) => !d.key && d.hp <= 0).length;
}

/** 이 적이 노릴 장치: 이번 막의 가장 가까운 장치. 숨 고르기 중에는 없다 (남은 적은 대원을 쫓는다) */
function deviceFor(state: RunState, o: DefendObjectiveState, x: number, y: number): DefendDevice | null {
  if (state.time < o.def.acts[o.act].from) return null;
  let best: DefendDevice | null = null;
  let bd = Infinity;
  for (const d of o.devices) {
    if (d.hp <= 0 || d.act !== o.act) continue;
    const dd = distSq(x, y, d.x, d.y);
    if (dd < bd) {
      bd = dd;
      best = d;
    }
  }
  return best;
}

/** 적의 목적지를 정한다: 약 siegeShare 와 대장은 장치로, 나머지와 가까이 보이는 대원이 있는 적은 대원에게 */
function assignGoals(state: RunState, o: DefendObjectiveState): void {
  for (const e of state.enemies) {
    if (!e.alive) continue;
    const siege = e.commander === true || (e.id % 10) / 10 < o.def.siegeShare;
    const near = siege && (state.squad.some((s) => s.state === 'active' && distSq(e.x, e.y, s.x, s.y) < TURN_RANGE * TURN_RANGE && sees(state, e, s)) || allyTarget(state, e, TURN_RANGE * TURN_RANGE) !== null);
    const d = siege && !near ? deviceFor(state, o, e.x, e.y) : null;
    if (d) e.goal = d.id;
    else delete e.goal;
  }
}

/** 장치 안으로 파고든 적을 가장자리로 밀어낸다 */
function keepOff(state: RunState, d: DefendDevice): void {
  for (const e of state.enemies) {
    if (!e.alive) continue;
    const rr = DEVICE_RADIUS + e.radius;
    const dx = e.x - d.x;
    const dy = e.y - d.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) continue;
    const len = Math.sqrt(d2);
    e.x = d.x + (len > 1e-6 ? dx / len : 1) * rr;
    e.y = d.y + (len > 1e-6 ? dy / len : 0) * rr;
  }
}

function damageDevice(state: RunState, o: DefendObjectiveState, d: DefendDevice, amount: number): void {
  d.hp = Math.max(0, d.hp - amount);
  d.hitTick = state.tick;
  if (d.hp > 0) return;
  state.events.push({ type: 'deviceLost', x: d.x, y: d.y, name: d.name, key: d.key });
  if (d.key) o.fallen = true;
}

/** 적 탄이 장치에 닿았으면 피해를 주고 true (탄은 사라진다) */
export function shotHitsDevice(state: RunState, s: EnemyShot): boolean {
  const o = defendState(state);
  if (!o || o.held || o.fallen) return false;
  for (const d of o.devices) {
    const rr = DEVICE_RADIUS + s.radius;
    if (d.hp <= 0 || distSq(s.x, s.y, d.x, d.y) >= rr * rr) continue;
    damageDevice(state, o, d, s.damage);
    return true;
  }
  return false;
}

export function updateDefend(state: RunState, o: DefendObjectiveState, limitTick: number): void {
  if (o.held || o.fallen) return;
  const dt = state.balance.run.fixedDt;
  for (const d of o.devices) {
    if (d.hp <= 0) continue;
    keepOff(state, d);
    if (d.invuln > 0) {
      d.invuln -= dt;
      continue;
    }
    state.hash.query(d.x, d.y, DEVICE_RADIUS + CONTACT_REACH, scratch, state.balance.boss.radius);
    const hits: number[] = [];
    for (const e of scratch) {
      if (!e.alive || e.suppressed || e.contactDamage <= 0) continue;
      const rr = DEVICE_RADIUS + CONTACT_REACH + e.radius;
      if (distSq(d.x, d.y, e.x, e.y) < rr * rr) hits.push(e.contactDamage);
    }
    if (hits.length === 0) continue;
    hits.sort((a, b) => b - a);
    d.invuln = CONTACT_INVULN;
    damageDevice(state, o, d, hits.slice(0, MAX_ATTACKERS).reduce((a, b) => a + b, 0));
  }
  if (o.fallen) return;
  if (o.def.leader) {
    if (o.leader && !o.leader.alive) o.held = true;
    else if (state.tick >= limitTick) o.fallen = true;
  } else if (state.tick >= limitTick) o.held = true;
}
