// 체력 칸 규칙 (설계: docs/design/17-health-cells.md). RunLaunch.hpCells 가 켜진 런에서만 돈다.
// 켜지면 대원의 hp·maxHp 가 "칸 수"(정수)가 된다. 비율(hp / maxHp)을 보는 코드는 그대로 맞는다.
//
// 다른 규칙에서 쓰는 함수 (꺼진 런에서도 그대로 불러도 된다):
//   cellsOn(state)                칸 규칙이 켜졌는가
//   healSoldier(state, s, hp)     체력 수치로 적힌 회복. 꺼지면 hp 만큼, 켜지면 hpPerCell 이 모일 때마다 1칸
//   healShare(state, s, frac)     최대 체력 비율로 적힌 회복 (0.1 = 10%)
//   healCells(state, s, n)        칸 수로 적힌 회복. 꺼지면 n × hpPerCell 만큼
//   giveShield(state, s, by)      다음 한 번을 막는 보호막 1칸. 꺼졌거나 이미 있으면 false
//   setCells(state, s, max, sh)   몸이 바뀔 때(슈트 등) 최대 칸과 보호막을 새로 정한다. 꺼지면 아무것도 하지 않는다
//   groundDamage(state, s, dt)    바닥처럼 계속 닳는 피해. 켜진 런 전용 (꺼지면 false → 원래 피해를 준다)
//   damageSoldier(…, heavy)       맞는 피해는 모두 squad.ts 의 이 함수로 준다. heavy 면 2칸
import { bodyCellCount, cellFit } from '../content/cellFit';
import { MASTERY_FX, mastered } from '../content/lineMastery';
import { SHIFT } from '../content/survivorShift';
import { distSq } from '../core/math';
import type { DeployedSoldier } from '../squad/contract';
import { classFx, hasAbility, healRadius, quickenSquad, reviveSoldier, triggerAbility, tryHoldOn } from './abilities';
import { orderCovers, orderHolds } from './commandOrder';
import { gearBraceBlocks, gearBreath, gearShieldBlocks, type HitSource } from './gear';
import { isAirborne } from './gliders';
import { surrounded } from './shiftHorde';
import { onSkillHurt } from './squadSkill';
import type { Enemy, Hazard, RunState, Soldier } from './state';
import { shove } from './walls';

/** 대원의 칸 상태 (칸 규칙이 켜진 런에만 있다) */
export interface SoldierCells {
  /** 다음 한 번을 막는 보호막 칸 */
  shield: number;
  /** 보호막 가운데 의무병이 건 것이 있는가 */
  warded: boolean;
  /** 아직 1칸이 안 된 회복 0~1 */
  mend: number;
  /** 피해 감소(%)가 쌓인 양. 1이 되면 한 번을 통째로 막는다 */
  guard: number;
  /** 이번 한 번에만 더 줄어드는 몫 0~1 (shiftHorde.ts softenTouch·softenShot 이 맞기 직전에 적고 takeCellHit 이 쓰고 비운다) */
  soft: number;
  /** 마지막으로 맞은 뒤 지난 시간(초) */
  calm: number;
  /** 숨 고르기까지 맞지 않은 시간(초) */
  breath: number;
  /** 의무병 치료·보호막을 다시 받기까지(초) */
  careRest: number;
  wardRest: number;
  /** 투지: 센 처치 수와 다시 세기까지(초) */
  gritKills: number;
  gritRest: number;
  /** 바닥 피해에 머문 시간(초) */
  ground: number;
  /** 생명선: 쓰러진 동안 받은 치료 수 */
  downCare: number;
  /** 이번 무적의 전체 길이(표시용) */
  invulnFull: number;
  /** 이 작전에서 가장 적게 남았던 칸. 치료받아도 되돌아가지 않는다 (부상 판정) */
  low: number;
}

export type CellEvent =
  /** 칸이 닳았다. left = 남은 칸, heavy = 예고가 있는 큰 공격 */
  | { type: 'cellLost'; index: number; x: number; y: number; cost: number; left: number; heavy: boolean }
  /** 한 번을 막았다: 보호막이 깨짐(shield), 피해 감소가 쌓여 막음(guard), 기갑 장교가 대신 받음(cover, commandOrder.ts) */
  | { type: 'cellBlocked'; index: number; x: number; y: number; by: 'shield' | 'guard' | 'cover' }
  | { type: 'cellHealed'; index: number; x: number; y: number; cells: number }
  | { type: 'shieldGained'; index: number; x: number; y: number };

export function cellsOn(state: RunState): boolean {
  return state.launch.hpCells === true;
}

/** 첫 스토리 작전의 완화가 있는 작전인가 (chapters.ts storyEase) */
export function eased(state: RunState): boolean {
  return state.launch.mission.story === true && state.launch.threat > 0 && state.chapter.storyEase !== undefined;
}

/** 저장된 최대 체력 → 몸의 칸 수 */
export function bodyCells(state: RunState, maxHp: number): number {
  return bodyCellCount(state.balance.hpCells, maxHp);
}

/** 출격: 저장된 체력·방어구·방어(%)를 칸과 보호막으로 바꾼다 (createSoldier 끝) */
export function fitCells(state: RunState, s: Soldier, d: DeployedSoldier): void {
  if (!cellsOn(state)) return;
  const c = state.balance.hpCells;
  // 방어구의 피해 감소는 보호막이 됐다. 병과 방어(%)만 남겨 guard 로 쌓는다
  s.mods.damageReduction = Math.min(0.8, Math.max(0, d.defense / 100));
  s.bleedMax *= c.bleedMul;
  s.bleed = s.bleedMax;
  const fit = cellFit(c, { maxHp: s.mech ? s.mech.pilotHp : d.maxHp + s.mods.maxHp, gear: [d.loadout.armor, ...d.loadout.items], suit: s.mech?.suit });
  setCells(state, s, fit.cells, fit.shield + (eased(state) ? c.ease.shield : 0));
}

export function setCells(state: RunState, s: Soldier, max: number, shield = 0): void {
  if (!cellsOn(state)) return;
  s.maxHp = Math.max(1, Math.round(max));
  s.hp = s.maxHp;
  s.cells = {
    shield: Math.min(state.balance.hpCells.shieldMax, shield),
    warded: false,
    mend: 0,
    guard: 0,
    soft: 0,
    calm: 99,
    breath: 0,
    careRest: 0,
    wardRest: 0,
    gritKills: 0,
    gritRest: 0,
    ground: 0,
    downCare: 0,
    invulnFull: 0,
    low: s.maxHp,
  };
}

// ─── 맞기 ───

/** 맞은 뒤 무적(초) */
function cellInvuln(state: RunState, s: Soldier): number {
  const c = state.balance.hpCells;
  // threatDamageMul 에는 첫 스토리 작전의 피해 완화(chapters.ts storyEase)도 들어 있다
  const threat = Math.max(0.1, state.balance.spawn.threatDamageMul);
  const base = Math.min(c.invulnMax, Math.max(c.invulnMin, c.invuln / threat ** c.threatPow)) * (eased(state) ? c.ease.invulnMul : 1);
  let fallen = 0;
  for (const o of state.squad) if (o.state === 'downed' || o.state === 'carried' || o.state === 'dead') fallen++;
  return Math.min(c.fallenInvulnMax, base * Math.min(c.mulMax, s.mods.invulnMul) * (1 + c.fallenInvuln * fallen));
}

/** 맞은 대원 둘레의 적을 밀어낸다 (보스·고정 개체·공중 강하체는 그대로) */
export function pushAway(state: RunState, s: { x: number; y: number }, mul = 1, p: { radius: number; dist: number } = state.balance.hpCells.push): void {
  for (const e of state.enemies) {
    if (!e.alive || e.suppressed || e.fixed || e.kind === 'boss' || isAirborne(e)) continue;
    const rr = p.radius + e.radius;
    const d2 = distSq(s.x, s.y, e.x, e.y);
    if (d2 > rr * rr) continue;
    const d = Math.sqrt(d2);
    const k = (p.dist * mul) / (d > 1e-6 ? d : 1);
    shove(state, e, d > 1e-6 ? (e.x - s.x) * k : k, (e.y - s.y) * k);
  }
}

/** 한 번 맞은 결과. blocked = 칸이 닳지 않음, held = 버티기로 1칸에 멈춤 */
export type CellHit = 'blocked' | 'held' | 'hurt' | 'down';

/** 남은 칸에 따라 쌓이는 막기 (모든 공격). 뱀서 전환의 많은 적과 함께 켠 런은 접촉만 따로 막는다 (shiftHorde.ts softenTouch) */
function cellGuard(state: RunState, cells: number): number {
  if (state.shift && state.shift.hordeRate > 1) return 0;
  const { guardByCells, guardByKind } = state.balance.hpCells;
  const i = Math.min(3, Math.max(1, cells)) - 1;
  return guardByCells[i] + (guardByKind[state.objective.kind]?.[i] ?? 0);
}

/**
 * 한 번 맞는다 (damageSoldier 가 무적과 피해 없음을 거른 뒤 부른다). mul = 남은 피해 배율(1 = 그대로).
 * 쓰러뜨리기와 기록은 damageSoldier 가 한다. 잃은 칸은 lost 로 돌려준다
 */
export function takeCellHit(state: RunState, s: Soldier, mul: number, heavy: boolean, source?: HitSource): { hit: CellHit; lost: number } {
  const c = state.balance.hpCells;
  const k = s.cells!;
  const { soft } = k;
  k.soft = 0;
  k.calm = 0;
  k.breath = 0;
  k.invulnFull = cellInvuln(state, s) * (surrounded(state) ? SHIFT.horde.surround.invulnMul : 1);
  s.invuln = k.invulnFull;
  if (orderCovers(state, s)) {
    state.events.push({ type: 'cellBlocked', index: s.index, x: s.x, y: s.y, by: 'cover' });
    pushAway(state, s);
    return { hit: 'blocked', lost: 0 };
  }
  // 피해 감소는 더하지 않고 곱한다: 여럿이 겹쳐도 한 번에 1을 채우지 못해 늘 막는 대원은 없고, 남는 막기가 쌓이지도 않는다
  k.guard += 1 - Math.min(1, mul) * (1 - Math.min(1, soft + cellGuard(state, s.hp)));
  if (k.guard >= 1 - 1e-9) {
    k.guard = Math.max(0, k.guard - 1);
    state.events.push({ type: 'cellBlocked', index: s.index, x: s.x, y: s.y, by: 'guard' });
    pushAway(state, s);
    return { hit: 'blocked', lost: 0 };
  }
  if (gearShieldBlocks(state, s)) return { hit: 'blocked', lost: 0 }; // 개인 보호막은 다시 차므로 한 번뿐인 보호막보다 먼저 쓴다
  if (k.shield > 0) {
    k.shield -= 1;
    const share = k.warded && state.squad.some((m) => m.state === 'active' && hasAbility(m, 'support_target_share'));
    if (k.warded) {
      k.warded = false;
      k.wardRest = c.ward.restSec;
    }
    state.events.push({ type: 'cellBlocked', index: s.index, x: s.x, y: s.y, by: 'shield' });
    onSkillHurt(state);
    pushAway(state, s, share ? c.ward.breakPushMul : 1);
    return { hit: 'blocked', lost: 0 };
  }
  if (gearBraceBlocks(state, s, source)) return { hit: 'blocked', lost: 0 };
  const cost = heavy ? c.heavyCost : 1;
  const before = s.hp;
  const held = before - cost <= 0 && (orderHolds(state, s) || tryHoldOn(state, s));
  s.hp = held ? 1 : Math.max(0, before - cost);
  const lost = before - s.hp;
  k.low = Math.min(k.low, s.hp);
  k.mend = 0;
  if (lost > 0) {
    state.events.push({ type: 'cellLost', index: s.index, x: s.x, y: s.y, cost: lost, left: s.hp, heavy });
    onSkillHurt(state);
  }
  if (s.hp > 0) {
    pushAway(state, s);
    return { hit: held ? 'held' : 'hurt', lost };
  }
  pushAway(state, s, 1, c.downPush);
  for (const o of state.squad) {
    if (o === s || o.state !== 'active' || o.invuln >= c.downPush.squadInvuln) continue;
    o.invuln = c.downPush.squadInvuln;
    o.cells!.invulnFull = 99; // 맞은 것이 아니므로 피격 번쩍임이 나지 않게 한다
  }
  return { hit: 'down', lost };
}

/** 몸으로 부딪치는 공격이 큰 공격인가: 예고 뒤의 보스 돌진 */
export function isHeavyContact(e: Enemy): boolean {
  return e.kind === 'boss' && e.brain?.mode === 'dash';
}

/** 예고 구역이 큰 공격인가: 포격·정신 파동·자폭. 강하체 착지와 투척탄은 1칸이다 */
export function isHeavyHazard(h: Pick<Hazard, 'kind'>): boolean {
  return h.kind === 'artillery' || h.kind === 'pulse' || h.kind === 'selfDestruct';
}

/** 바닥처럼 계속 닳는 피해. groundSec 을 머물 때마다 한 번 맞은 것으로 센다. 칸 규칙이 꺼졌으면 false */
export function groundDamage(state: RunState, s: Soldier, dt: number, hit: () => void): boolean {
  if (!cellsOn(state) || !s.cells) return false;
  if (s.state !== 'active') return true;
  s.cells.ground += dt * 2; // updateCells 가 매 틱 dt 만큼 식힌다
  if (s.cells.ground >= state.balance.hpCells.groundSec) {
    s.cells.ground = 0;
    s.invuln = 0;
    hit();
  }
  return true;
}

// ─── 회복과 보호막 ───

export function healSoldier(state: RunState, s: Soldier, hp: number): number {
  const before = s.hp;
  if (!cellsOn(state) || !s.cells) {
    s.hp = Math.min(s.maxHp, s.hp + hp);
    return s.hp - before;
  }
  if (s.hp >= s.maxHp) {
    s.cells.mend = 0;
    return 0;
  }
  s.cells.mend += hp / state.balance.hpCells.hpPerCell;
  const n = Math.floor(s.cells.mend + 1e-9);
  if (n <= 0) return 0;
  s.cells.mend -= n;
  return addCells(state, s, n);
}

/** 최대 체력의 비율로 적힌 회복 */
export function healShare(state: RunState, s: Soldier, frac: number): number {
  return healSoldier(state, s, s.maxHp * frac * (cellsOn(state) ? state.balance.hpCells.hpPerCell : 1));
}

export function healCells(state: RunState, s: Soldier, n: number): number {
  if (!cellsOn(state)) return healSoldier(state, s, n * state.balance.hpCells.hpPerCell);
  return addCells(state, s, n);
}

function addCells(state: RunState, s: Soldier, n: number): number {
  const before = s.hp;
  s.hp = Math.min(s.maxHp, s.hp + n);
  const got = s.hp - before;
  if (got > 0) state.events.push({ type: 'cellHealed', index: s.index, x: s.x, y: s.y, cells: got });
  return got;
}

export function giveShield(state: RunState, s: Soldier, by: 'medic' | 'other' = 'other'): boolean {
  const k = s.cells;
  if (!cellsOn(state) || !k || s.state !== 'active' || k.shield > 0) return false;
  k.shield = 1;
  k.warded = by === 'medic';
  state.events.push({ type: 'shieldGained', index: s.index, x: s.x, y: s.y });
  return true;
}

/** 투지: 가까운 적을 처치했다. 1칸을 채웠으면 true */
export function gritKill(state: RunState, s: Soldier): boolean {
  const k = s.cells;
  const g = state.balance.hpCells.grit;
  if (!k || k.gritRest > 0) return false;
  k.gritKills += 1;
  if (k.gritKills < g.kills) return false;
  k.gritKills = 0;
  k.gritRest = g.restSec;
  return addCells(state, s, 1) > 0;
}

// ─── 의무병 ───

const near = (a: Soldier, b: Soldier, r: number): boolean => distSq(a.x, a.y, b.x, b.y) <= r * r;

/** 의무 장비 (회복 갈래의 바탕). 할 일이 있어 썼으면 true */
export function medicCells(state: RunState, s: Soldier): boolean {
  const c = state.balance.hpCells.medic;
  const r = healRadius(state, s);
  const lifeline = hasAbility(s, 'support_lifeline');
  const patients = state.squad
    .filter((o) => o.state === 'active' && o.hp < o.maxHp && o.cells!.careRest <= 0 && o.cells!.calm >= c.calmSec && near(s, o, r))
    .sort((a, b) => a.hp - b.hp || a.index - b.index)
    .slice(0, hasAbility(s, 'support_field_care') ? c.fieldCarePatients : 1);
  const fallen = state.squad.filter((o) => (o.state === 'downed' || o.state === 'carried') && near(s, o, r) && (!o.stabilized || (lifeline && o.cells!.careRest <= 0)));
  if (patients.length === 0 && fallen.length === 0) return false;
  for (const o of patients) {
    addCells(state, o, 1);
    o.cells!.careRest = c.restSec;
  }
  if (hasAbility(s, 'support_combat_care')) wardSoldiers(state, s, patients); // 이중 방호: 치료한 대원에게 보호막도
  for (const o of fallen) {
    if (!o.stabilized) {
      o.stabilized = true;
      state.events.push({ type: 'soldierStabilized', index: o.index });
    }
    if (!lifeline) continue;
    o.cells!.downCare += 1;
    if (o.cells!.downCare >= c.lifelineHeals) reviveSoldier(state, o, 1);
  }
  state.events.push({ type: 'squadHeal', index: s.index, x: s.x, y: s.y, radius: r });
  if (hasAbility(s, 'support_medic_kit')) triggerAbility(state, s, 'support_medic_kit');
  return true;
}

/** 방호 자극제 (보호 갈래의 바탕): 보호막이 없는 대원 가운데 칸이 적은 순서로 건다 */
export function castWard(state: RunState, s: Soldier): void {
  if (!cellsOn(state)) return;
  const w = state.balance.hpCells.ward;
  const targets = state.squad
    .filter((o) => o.state === 'active' && o.cells!.shield === 0 && o.cells!.wardRest <= 0 && near(s, o, state.balance.abilityFx.combatStim.radius))
    .sort((a, b) => a.hp - b.hp || a.index - b.index)
    .slice(0, hasAbility(s, 'support_combat_care') ? w.combatCareTargets : 1);
  wardSoldiers(state, s, targets);
}

/** 의무병 s 가 보호막을 건다. 이미 있는 대원은 건너뛴다. 하나라도 걸면 이중 방호가 분대를 잠깐 빠르게 한다 */
function wardSoldiers(state: RunState, s: Soldier, targets: readonly Soldier[]): void {
  const got = targets.filter((o) => giveShield(state, o, 'medic'));
  for (const o of got) classFx(state, s, 'ward', o, o.radius, { ally: o.index });
  if (got.length > 0) quickenSquad(state, s);
}

/** 작전 시작 (18 문서 1.2): 생존 전문 돌격병은 스스로, 지원 전문 의무병은 칸이 가장 적은 대원들에게. 방어구 보호막이 있는 대원에게는 쌓이지 않는다 */
export function startShields(state: RunState): void {
  if (!cellsOn(state)) return;
  for (const s of state.squad) if (mastered(s, 'assault', 1, 2)) giveShield(state, s);
  for (const s of state.squad) {
    if (!mastered(s, 'support', 1, 2)) continue;
    const bare = state.squad.filter((o) => o.cells!.shield === 0).sort((a, b) => a.hp - b.hp || a.index - b.index);
    for (const o of bare.slice(0, MASTERY_FX.backing.shields)) giveShield(state, o, 'medic');
  }
}

/** 사기 진작: 대원이 쓰러지면 보호막이 없는 나머지 대원에게 보호막 */
export function wardSquad(state: RunState): void {
  if (!cellsOn(state)) return;
  for (const o of state.squad) giveShield(state, o, 'medic');
}

/** 치료 연막: 연막 안에서 마지막 1칸인 대원을 1칸 회복 */
export function mendInSmoke(state: RunState, x: number, y: number, radius: number): void {
  if (!cellsOn(state)) return;
  for (const o of state.squad) if (o.state === 'active' && o.hp === 1 && distSq(o.x, o.y, x, y) <= radius * radius) addCells(state, o, 1);
}

/** 일제 처치 (보호 장막 자리): 분대가 절반 이하면 모두 1칸. 칸 규칙이 꺼졌으면 null */
export function massHeal(state: RunState, squadFrac: number): boolean | null {
  if (!cellsOn(state)) return null;
  if (squadFrac > state.balance.hpCells.medic.massHealBelow) return false;
  for (const o of state.squad) if (o.state === 'active') addCells(state, o, 1);
  return true;
}

/** 매 틱: 쉬는 시간과 바닥 피해 식히기 (updateAbilities 뒤) */
export function updateCells(state: RunState, dt: number): void {
  if (!cellsOn(state)) return;
  const w = state.balance.hpCells.ward;
  const faster = state.squad.some((m) => m.state === 'active' && hasAbility(m, 'support_ammo_share'));
  const rest = eased(state) ? state.balance.hpCells.ease : state.balance.hpCells.breather;
  for (const s of state.squad) {
    const k = s.cells;
    if (!k) continue;
    k.calm += dt;
    k.careRest = Math.max(0, k.careRest - dt);
    k.wardRest = Math.max(0, k.wardRest - (faster ? dt / w.ammoShareRestMul : dt));
    k.gritRest = Math.max(0, k.gritRest - dt);
    k.ground = Math.max(0, k.ground - dt);
    if (s.state !== 'active') continue;
    k.downCare = 0;
    const mask = gearBreath(state, s); // 호흡 보호구
    k.breath = s.hp < rest.upTo + mask.extra && s.hp < s.maxHp ? k.breath + dt : 0;
    if (k.breath >= rest.calmSec * mask.mul * (s.psi ? state.balance.hpCells.psiBreathMul : 1)) {
      k.breath = 0;
      addCells(state, s, 1);
    }
  }
}

/** 상황 만들기(테스트 모드)용: 다음 한 번에 쓰러지도록 1칸만 남긴다 */
export function exposeSoldier(s: Soldier): void {
  if (!s.cells) return;
  s.hp = Math.min(s.hp, 1);
  s.cells.low = s.hp;
  s.cells.shield = 0;
  s.cells.guard = 0;
}

/** 작전이 끝났을 때 쉬는 작전 수. 0 이면 바로 출격할 수 있다 (칸 규칙이 켜진 런만) */
export function cellWoundMissions(state: RunState, s: Soldier): number {
  const w = state.balance.hpCells.wound;
  if (s.downedCount > 0) return w.downed + s.downedCount - 1;
  return s.cells && s.cells.low <= w.hurtAt ? w.hurt : 0;
}
