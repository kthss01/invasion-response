// 의무병의 드론 (19 문서 2.3절): 다친 대원에게 날아가 고치고, 공격 갈래면 적을 쫓아가 쏘고 들이받는다.
// 수치는 content/classActs.ts [잠정]. 난수를 쓰지 않는다. 드론은 맞지 않는다.
import { mastered, MASTERY_FX } from '../content/lineMastery';
import { distSq } from '../core/math';
import { abilityState, classFx, cooldownReady, durationOf, hasAbility, triggerAbility } from './abilities';
import { actDamage, actsOf, crowdedNear } from './classActs';
import { damageEnemy } from './combat';
import { stunEnemy } from './crowdControl';
import { applyCare } from './healthCells';
import { crowdSpots, inReach } from './shiftTactics';
import type { Enemy, RunState, Soldier } from './state';
import { explode, nearestTo } from './weapons';

/** 의무병 곁을 나는 드론 하나 (표시층은 읽기만 한다) */
export interface MedicDrone {
  owner: number;
  /** 0 = 의무 드론(고치기를 맡는다), 1~ = 쌍둥이와 편대 */
  slot: number;
  x: number;
  y: number;
  /** hover 곁에 떠 있기, care 고치러 가기, hunt 적 쫓기, dive 들이받기, spin 과부하 */
  mode: 'hover' | 'care' | 'hunt' | 'dive' | 'spin';
  /** 고칠 대원들 (앞에서부터) */
  errands: Errand[];
  /** 고치는 중인 남은 시간 (표시용 줄기) */
  beamLeft: number;
  /** 겨누는 적 id (-1 = 없음)과 다음 발까지 */
  target: number;
  fireLeft: number;
  shotAge: number;
  /** 들이받을 자리 */
  dive?: { x: number; y: number };
}

export interface Errand {
  ally: number;
  /** 1칸 회복 / 보호막 / 둘 다 */
  shield: boolean;
}

export type DroneEvent =
  /** 드론이 대원 ally 에게 닿아 고치기 시작했다 */
  | { type: 'droneCare'; index: number; ally: number; x: number; y: number }
  | { type: 'droneFired'; index: number; slot: number; x: number; y: number; tx: number; ty: number }
  /** 무리에 들이받았다 */
  | { type: 'droneDive'; index: number; x: number; y: number; radius: number }
  | { type: 'droneEmp'; index: number; x: number; y: number; radius: number; sec: number };

const scratch: Enemy[] = [];

const damageMul = (s: Soldier): number => (mastered(s, 'support', 1, 1) ? MASTERY_FX.pilot.damageMul : 1);

export function droneCount(s: Soldier): number {
  return 1 + (hasAbility(s, 'support_twin_drone') ? 1 : 0) + (hasAbility(s, 'support_drone_wing') ? 1 : 0);
}

/** 이 의무병의 드론들 (없으면 만든다) */
function dronesOf(state: RunState, s: Soldier): MedicDrone[] {
  const f = actsOf(state);
  const mine = f.drones.filter((d) => d.owner === s.index);
  for (let slot = mine.length; slot < droneCount(s); slot++) {
    const d: MedicDrone = { owner: s.index, slot, x: s.x, y: s.y, mode: 'hover', errands: [], beamLeft: 0, target: -1, fireLeft: slot * 0.1, shotAge: 9 };
    f.drones.push(d);
    mine.push(d);
  }
  return mine;
}

/** 의무병 s 의 드론을 대원들에게 보낸다 (healthCells.ts medicCells). 0번 드론이 맡고, 하던 일을 마치는 대로 간다 */
export function sendDrone(state: RunState, s: Soldier, patients: readonly Soldier[], shield: boolean): void {
  const [d] = dronesOf(state, s);
  for (const o of patients) d.errands.push({ ally: o.index, shield });
}

function moveTo(d: MedicDrone, x: number, y: number, step: number): boolean {
  const [dx, dy] = [x - d.x, y - d.y];
  const len = Math.hypot(dx, dy);
  if (len <= step) {
    [d.x, d.y] = [x, y];
    return true;
  }
  d.x += (dx / len) * step;
  d.y += (dy / len) * step;
  return false;
}

/** 곁에 떠 있는 자리: 대원 둘레를 천천히 돈다 */
function hoverSpot(state: RunState, s: Soldier, d: MedicDrone): { x: number; y: number } {
  const a = state.time * 0.8 + d.slot * 2.1 + s.index;
  const r = state.balance.acts.drone.hover;
  return { x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r };
}

function shootAt(state: RunState, s: Soldier, d: MedicDrone, e: Enemy, base: number): void {
  d.target = e.id;
  d.shotAge = 0;
  state.events.push({ type: 'droneFired', index: s.index, slot: d.slot, x: d.x, y: d.y, tx: e.x, ty: e.y });
  damageEnemy(state, e, actDamage(state, s, base * damageMul(s)), s.index);
}

function care(state: RunState, s: Soldier, d: MedicDrone, dt: number): void {
  const c = state.balance.acts.drone;
  const job = d.errands[0];
  const o = state.squad[job.ally];
  d.mode = 'care';
  if (o.state !== 'active') {
    d.errands.shift();
    return;
  }
  if (!moveTo(d, o.x, o.y, c.speed * dt)) return;
  if (d.beamLeft <= 0) {
    d.beamLeft = c.care;
    state.events.push({ type: 'droneCare', index: s.index, ally: o.index, x: o.x, y: o.y });
    applyCare(state, s, o, job.shield);
    return;
  }
  d.beamLeft -= dt;
  if (d.beamLeft <= 0) d.errands.shift();
}

function dive(state: RunState, s: Soldier, d: MedicDrone, dt: number): void {
  const c = state.balance.acts.dive;
  d.mode = 'dive';
  if (!moveTo(d, d.dive!.x, d.dive!.y, c.speed * dt)) return;
  state.events.push({ type: 'droneDive', index: s.index, x: d.x, y: d.y, radius: c.radius });
  explode(state, d.x, d.y, { radius: c.radius, damage: actDamage(state, s, c.damage * damageMul(s)) }, s.index);
  d.dive = undefined;
}

/** 과부하: 의무병 둘레를 빙글빙글 돌며 사방에 쏟아붓는다 */
function spin(state: RunState, s: Soldier, d: MedicDrone, dt: number, count: number): void {
  const c = state.balance.acts.overdrive;
  d.mode = 'spin';
  const a = state.time * c.spin + (d.slot / count) * Math.PI * 2;
  moveTo(d, s.x + Math.cos(a) * c.radius, s.y + Math.sin(a) * c.radius, 900 * dt);
  d.fireLeft -= dt;
  if (d.fireLeft > 0) return;
  const list = inReach(state, d.x, d.y, c.range, scratch);
  d.fireLeft = c.gap;
  if (list.length > 0) shootAt(state, s, d, list.sort((p, q) => p.id - q.id)[(state.tick * 7 + d.slot * 3) % list.length], c.damage);
}

/** 적을 쫓아가 쏜다. 의무병에게서 range 넘게 떨어진 적은 쫓지 않는다 */
function hunt(state: RunState, s: Soldier, d: MedicDrone, dt: number): boolean {
  const c = state.balance.acts.drone;
  const reach = c.range * c.range;
  let e = d.target >= 0 ? (inReach(state, d.x, d.y, c.fireRange, scratch).find((x) => x.id === d.target) ?? null) : null;
  if (!e || distSq(s.x, s.y, e.x, e.y) > reach) e = nearestTo(state, s.x, s.y, c.range);
  if (!e) return false;
  d.mode = 'hunt';
  d.target = e.id;
  const a = state.time * 1.6 + d.slot * 2.1;
  moveTo(d, e.x + Math.cos(a) * c.orbit, e.y + Math.sin(a) * c.orbit, c.speed * 0.7 * dt);
  d.fireLeft -= dt;
  if (d.fireLeft <= 0 && distSq(d.x, d.y, e.x, e.y) <= c.fireRange * c.fireRange) {
    d.fireLeft = c.fireGap;
    shootAt(state, s, d, e, c.damage);
  }
  return true;
}

/** 드론을 쓰는 발동 능력: 급강하, 교란 전파, 과부하 */
function act(state: RunState, s: Soldier, drones: MedicDrone[]): void {
  const c = state.balance.acts;
  if (cooldownReady(s, 'support_drone_overdrive') && crowdedNear(state, s)) {
    triggerAbility(state, s, 'support_drone_overdrive');
    classFx(state, s, 'overdrive', s, c.overdrive.radius, { sec: durationOf('support_drone_overdrive', 6) });
    return;
  }
  if ((abilityState(s, 'support_drone_overdrive')?.activeLeft ?? 0) > 0) return;
  if (cooldownReady(s, 'support_drone_emp') && crowdedNear(state, s)) {
    const [at] = crowdSpots(state, 1, 200, c.emp.radius);
    if (at) {
      triggerAbility(state, s, 'support_drone_emp');
      const d = drones[drones.length - 1];
      if (d.errands.length === 0) [d.x, d.y] = [d.x + (at.x - d.x) * 0.6, d.y + (at.y - d.y) * 0.6];
      state.events.push({ type: 'droneEmp', index: s.index, x: at.x, y: at.y, radius: c.emp.radius, sec: c.emp.sec });
      for (const e of inReach(state, at.x, at.y, c.emp.radius, [])) stunEnemy(state, e, c.emp.sec, true);
      return;
    }
  }
  if (cooldownReady(s, 'support_drone_dive')) {
    const free = drones.filter((d) => d.errands.length === 0 && !d.dive);
    const [at] = free.length > 0 ? crowdSpots(state, 1, c.dive.range, c.dive.radius) : [];
    if (!at || inReach(state, at.x, at.y, c.dive.radius, scratch).length < c.dive.minCount) return;
    triggerAbility(state, s, 'support_drone_dive');
    // 편대면 모두가 한 표적에 함께 떨어진다. 아니면 맨 뒤 드론 하나
    for (const d of hasAbility(s, 'support_drone_wing') ? free : free.slice(-1)) d.dive = { x: at.x + Math.cos(d.slot * 2.1) * d.slot * 14, y: at.y + Math.sin(d.slot * 2.1) * d.slot * 14 };
  }
}

/** 매 틱 (classActs.ts updateClassActs 가 부른다) */
export function updateMedicDrones(state: RunState, dt: number): void {
  for (const s of state.squad) {
    if (s.classId !== 'support' || s.mech || s.state === 'extracted' || s.state === 'dead') continue;
    const drones = dronesOf(state, s);
    const up = s.state === 'active' && s.carrying < 0;
    if (up && s.itemBusy <= 0 && (state.tick + s.index) % state.balance.abilityFx.checkEveryTicks === 0) act(state, s, drones);
    const over = (abilityState(s, 'support_drone_overdrive')?.activeLeft ?? 0) > 0;
    const fights = hasAbility(s, 'support_attack_drone');
    for (const d of drones) {
      d.shotAge += dt;
      if (d.dive) dive(state, s, d, dt);
      else if (d.errands.length > 0) care(state, s, d, dt);
      else {
        d.beamLeft = 0;
        if (up && over) spin(state, s, d, dt, drones.length);
        else if (!(up && fights && hunt(state, s, d, dt))) {
          d.mode = 'hover';
          d.target = -1;
          const at = hoverSpot(state, s, d);
          moveTo(d, at.x, at.y, state.balance.acts.drone.speed * 0.8 * dt);
        }
      }
    }
  }
  const f = state.acts;
  if (f && f.drones.some((d) => ['extracted', 'dead'].includes(state.squad[d.owner].state))) f.drones = f.drones.filter((d) => !['extracted', 'dead'].includes(state.squad[d.owner].state));
}
