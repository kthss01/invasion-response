// 감응병의 전투 규칙 (docs/design/09-enhanced-soldiers.md 6절, 18-identity-overhaul.md 6절) [잠정].
// 능력은 상황에 맞춰 스스로 발동한다(07 2절과 같은 원칙). 쓴 순간과 이유는 psiCast 이벤트로 알린다.
// - 정신 파열: 강한 적 하나에 피해 + 멈춤, 준비 중이던 공격 끊기
// - 용기의 파동: 정신 교란 해제·면역, 닿은 적 밀어내기 (HP 회복과 화력 강화는 의무병 몫이라 넣지 않는다)
// - 공포의 파동: 주변 무리가 도망친다
// - 방어 구역: 밖에서 오는 탄과 돌진을 막는 고정된 돔
// - 균열: 마지막 작전에서만. 적이 몰린 곳에 넓은 피해
// - 지배: 정예·특수 개체 하나가 잠깐 아군으로 싸운다. 지배 중에는 suppressed 로 두어 분대의 표적과 피해에서 빠진다
// 뱀서 전환을 켠 런은 조건·대상 수·쿨다운이 다르고(crowdOf), 무리에게 거는 새 효과는 psiCrowd.ts 가 맡는다. 끈 런은 예전 규칙 그대로다.
// 적의 의지 판정은 통제체의 정신 교란과 같은 식(psiWill.ts)이고, 전용 난수(state.psi.rng)를 쓴다.
// 감응병이 없는 런은 state.psi 가 없고, 이 파일의 함수는 모두 아무것도 하지 않는다(같은 시드 = 이전과 같은 결과).
import { findPsiAbility, PSI_ENEMY_WILL, psiAbilitiesOf, type PsiAbilityId, type PsiReason } from '../content/psi';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import type { AbilityHudState, PsiLoadout } from '../squad/contract';
import { enemyFx } from './abilities';
import { damageEnemy, enemyStableId, scaledDamage } from './combat';
import { isShoved, isWarded, pushWeight, stunEnemy } from './crowdControl';
import { isPackLeader } from './crowdRoles';
import { isAirborne } from './gliders';
import { beginSpread, castLift, castTurn, foeOf, frighten, isCrowd, liftCrowd, pushAway, updatePsiCrowd, type PsiLift } from './psiCrowd';
import { resistChance } from './psiWill';
import { activeCommand } from './squad';
import type { Enemy, EnemyShot, RunState, Soldier } from './state';
import { sees, shove } from './walls';

/** 감응병의 런 상태 (Soldier.psi) */
export interface SoldierPsi {
  level: number;
  abilities: PsiAbilityId[];
  /** 이번 작전에서 능력을 쓴 횟수 (성장, SoldierRunResult.psiUses) */
  uses: number;
  /** 다음 능력까지 쉬는 남은 시간(초) */
  gapLeft: number;
}

/** 적에게 걸린 감응 (Enemy.psi) */
export interface EnemyPsi {
  /** 도망치는 남은 시간(초) */
  fearLeft: number;
  /** 아군으로 싸우는 남은 시간과 전체 시간(초) */
  dominateLeft: number;
  dominateMax: number;
  /** 지배를 건 대원 index, 없으면 -1 */
  by: number;
  /** 지배 중 다음 공격까지(초) */
  attackLeft: number;
  /** 정신 파열에 떠 있는 남은 시간과 전체 시간(초). 0 이 되는 순간 내리꽂힌다 (psiCrowd.ts) */
  liftLeft?: number;
  liftMax?: number;
  /** 이번 공포를 곁의 무리에게 이미 옮겼는가 */
  fearPassed?: boolean;
  /** 지배 중에 치고 있는 상대와, 다시 고를 때까지(초) */
  foe?: Enemy;
  foeLeft?: number;
}

/** 방어 구역 돔. strength 는 남은 막는 힘 */
export interface PsiWard {
  x: number;
  y: number;
  radius: number;
  left: number;
  max: number;
  strength: number;
  strengthMax: number;
  by: number;
}

export interface PsiRun {
  rng: Rng;
  wards: PsiWard[];
  /** 곧 터질 균열. left = 남은 시간(초) */
  rifts: { x: number; y: number; left: number; by: number }[];
  /** 정신 파열이 띄운 무리 (psiCrowd.ts) */
  lifts: PsiLift[];
  /** 이번 공포의 파동이 더 옮길 수 있는 수와, 다음에 옮길 때까지(초) */
  fearRoom: number;
  fearTimer: number;
}

export type PsiEvent =
  /**
   * 능력을 쓴 순간. (tx, ty) = 대상 위치, radius = 미치는 반경(단일 대상이면 0), targets = 걸린 적 수, resisted = 버틴 적 수.
   * ids = 정신 파열로 뜬 무리, 지배로 편을 바꾼 적(정예가 맨 앞). 뱀서 전환을 켠 런에만 있다
   */
  | { type: 'psiCast'; index: number; abilityId: PsiAbilityId; reason: PsiReason; x: number; y: number; tx: number; ty: number; radius: number; targets: number; resisted: number; ids?: number[] }
  /** 강한 적이 의지로 버팀 ("저항!") */
  | { type: 'psiResisted'; id: number; x: number; y: number }
  | { type: 'psiEnded'; id: number; x: number; y: number; kind: 'fear' | 'dominate' }
  /** 지배된 적이 다른 적을 침. ranged = 쏨 */
  | { type: 'psiAllyStrike'; id: number; x: number; y: number; tx: number; ty: number; ranged: boolean }
  /** 용기의 파동을 받은 대원이 닿은 적을 밀어냄. radius = 붙었다고 보는 거리 (뱀서 전환을 켠 런에만 있다) */
  | { type: 'psiSteadyPush'; index: number; x: number; y: number; targets: number; radius?: number }
  | { type: 'psiWardBlocked'; x: number; y: number; dash: boolean }
  | { type: 'psiWardEnded'; x: number; y: number; radius: number; broken: boolean }
  /** 떠 있던 무리가 내리꽂힘. points = 떨어진 자리 (x, y 를 차례로), radius = 그 무리를 감싸는 반경 */
  | { type: 'psiSlam'; x: number; y: number; radius: number; points: number[] }
  /** 달아나던 무리 from (x, y) 이 곁의 무리 to (tx, ty) 에게 공포를 옮김 */
  | { type: 'psiFearSpread'; from: number; to: number; x: number; y: number; tx: number; ty: number }
  /** 돔 (x, y, radius) 의 경계가 무리를 밀어냄. points = 밀려난 적의 자리 (x, y 를 차례로) */
  | { type: 'psiWardPush'; x: number; y: number; radius: number; points: number[] };

/** 감응 난수 시드 소금 (전투·조준·목표 난수와 다른 난수열) */
const PSI_SEED_SALT = 0x3c6ef372;

const scratch: Enemy[] = [];

// ─── 준비 ───────────────────────────────────────────────

export function createSoldierPsi(p: PsiLoadout | undefined): SoldierPsi | undefined {
  return p ? { level: p.level, abilities: psiAbilitiesOf(p), uses: 0, gapLeft: 0 } : undefined;
}

/** 감응 능력의 HUD 상태. 병과 능력 뒤에 붙인다 */
export function psiAbilityStates(p: SoldierPsi | undefined): AbilityHudState[] {
  return (p?.abilities ?? []).map((id) => ({ id, cooldownLeft: 0, cooldownMax: findPsiAbility(id)!.trigger.cooldownSec, activeLeft: 0 }));
}

/** 감응병이 있을 때만 런 상태를 만든다. 뱀서 전환이 정해진 뒤에 부른다: 켠 런은 쿨다운이 다르다 */
export function createPsiRun(state: RunState): PsiRun | undefined {
  if (!state.squad.some((s) => s.psi)) return undefined;
  for (const s of state.squad) {
    for (const id of s.psi?.abilities ?? []) s.abilityStates.find((a) => a.id === id)!.cooldownMax = timesOf(state, id).cooldownSec;
  }
  return { rng: new Rng((state.seed ^ PSI_SEED_SALT) >>> 0), wards: [], rifts: [], lifts: [], fearRoom: 0, fearTimer: 0 };
}

/** 뱀서 전환 런의 감응 수치. 끈 런이면 undefined 이고 예전 규칙이 그대로 돈다 */
function crowdOf(state: RunState): RunState['balance']['psi']['crowd'] | undefined {
  return state.shift ? state.balance.psi.crowd : undefined;
}

/** 이 런에서 능력의 쿨다운과 지속 시간 */
export function timesOf(state: RunState, id: PsiAbilityId): { cooldownSec: number; durationSec?: number } {
  return crowdOf(state)?.times[id] ?? findPsiAbility(id)!.trigger;
}

/** 감응이 주는 피해. 뱀서 전환 런에서는 정해진 피해(flat)에 무기 단계를, 모두에 분대 레벨 상승을 곱한다. share = 적의 최대 체력에 비례한 몫 */
export function psiDamage(state: RunState, by: number, flat: number, share = 0): number {
  return state.shift ? scaledDamage(state, flat * state.balance.weaponTiers[state.squad[by].tier].damageMul + share) : Math.round(flat + share);
}

// ─── 적 쪽 판정 ──────────────────────────────────────────

/** 공포·지배로 자기 행동을 못 하는 적: 보통 이동·접촉 피해·사격·특수 공격에서 빠진다 */
export function isPsiHeld(e: Enemy): boolean {
  return e.psi !== undefined && (e.psi.fearLeft > 0 || e.psi.dominateLeft > 0);
}

export function isDominated(e: Enemy): boolean {
  return e.psi !== undefined && e.psi.dominateLeft > 0;
}

export function mindless(e: Enemy): boolean {
  return e.fixed === true || PSI_ENEMY_WILL.mindless.includes(enemyStableId(e));
}

export function enemyWill(e: Enemy): number {
  const base = e.commander ? PSI_ENEMY_WILL.commander : (PSI_ENEMY_WILL.byId[enemyStableId(e)] ?? PSI_ENEMY_WILL.base);
  return base + (e.variant === 'elite' ? PSI_ENEMY_WILL.elite : 0);
}

/** 군중이 아닌 적인가: 버티면 "저항!"을 띄운다 (무리는 수가 많아 띄우지 않는다) */
export function notable(e: Enemy): boolean {
  return e.kind === 'boss' || e.role !== undefined || e.commander === true || e.elite !== null || e.variant === 'elite' || e.kind === 'brute';
}

/** 대원의 감응 세기: 의지 + 분대장 보너스 (통제체의 교란에 버틸 때와 같은 값) */
function strengthOf(state: RunState, s: Soldier): number {
  return s.will + (activeCommand(state)?.will ?? 0);
}

export function resists(state: RunState, s: Soldier, e: Enemy): boolean {
  const hit = state.psi!.rng.next() < resistChance(enemyWill(e), strengthOf(state, s));
  if (hit && notable(e)) state.events.push({ type: 'psiResisted', id: e.id, x: e.x, y: e.y });
  return hit;
}

export function psiOf(e: Enemy): EnemyPsi {
  return (e.psi ??= { fearLeft: 0, dominateLeft: 0, dominateMax: 0, by: -1, attackLeft: 0 });
}

/** 준비 중이거나 진행 중인 공격을 끊는다: 사격 조준, 정신 교란 예고, 돌진, 투척 (섬광탄도 쓴다, crowdControl.ts) */
export function interrupt(state: RunState, e: Enemy): void {
  if (e.ranged?.mode === 'aim') {
    e.ranged.mode = 'move';
    e.ranged.timer = 0;
  }
  if (e.mind?.phase === 'aim') {
    e.mind.phase = 'idle';
    e.mind.timer = state.balance.controller.interval;
    e.mind.target = -1;
    state.events.push({ type: 'mindCancelled', id: e.id, reason: 'damage' });
  }
  if (e.breach && e.breach.phase !== 'walk') {
    e.breach.phase = 'walk';
    e.breach.timer = state.balance.breaker.interval;
  }
  if (e.assault) e.assault.throwCd = Math.max(e.assault.throwCd, 1);
}

function stun(e: Enemy, sec: number): void {
  const fx = enemyFx(e);
  fx.stunLeft = Math.max(fx.stunLeft ?? 0, sec);
  fx.jamLeft = Math.max(fx.jamLeft ?? 0, sec); // 멈춘 동안 새로 조준하지도 않는다
}

/** 공격을 준비 중인가 (정신 파열이 먼저 끊는다) */
function winding(e: Enemy): boolean {
  return e.mind?.phase === 'aim' || (e.breach !== undefined && e.breach.phase !== 'walk');
}

// ─── 발동 ───────────────────────────────────────────────

export interface Cast {
  reason: PsiReason;
  tx: number;
  ty: number;
  radius: number;
  targets: number;
  resisted: number;
  /** 쿨다운 배율 (지배가 막히면 짧게) */
  cooldownMul?: number;
  /** psiCast.ids */
  ids?: number[];
}

function commit(state: RunState, s: Soldier, id: PsiAbilityId, c: Cast): void {
  const a = s.abilityStates.find((x) => x.id === id)!;
  const sec = timesOf(state, id).durationSec;
  a.cooldownLeft = a.cooldownMax * (c.cooldownMul ?? 1);
  if (sec && c.targets > 0) a.activeLeft = sec;
  if (id !== 'psi_rupture') {
    for (const o of state.squad) {
      const b = o !== s && o.psi ? o.abilityStates.find((x) => x.id === id) : undefined;
      if (b) b.cooldownLeft = Math.max(b.cooldownLeft, b.cooldownMax * state.balance.psi.shareMul);
    }
  }
  s.psi!.uses += 1;
  s.psi!.gapLeft = state.balance.psi.gapSec;
  state.events.push({ type: 'psiCast', index: s.index, abilityId: id, reason: c.reason, x: s.x, y: s.y, tx: c.tx, ty: c.ty, radius: c.radius, targets: c.targets, resisted: c.resisted, ...(c.ids ? { ids: c.ids } : {}) });
  state.events.push({ type: 'abilityTriggered', index: s.index, abilityId: id, x: s.x, y: s.y });
}

/** 반경 안의 맞힐 수 있는 적 (새 배열) */
export function near(state: RunState, x: number, y: number, r: number): Enemy[] {
  state.hash.query(x, y, r, scratch, state.balance.boss.radius);
  return scratch.filter((e) => e.alive && !e.suppressed && !isAirborne(e) && distSq(x, y, e.x, e.y) <= (r + e.radius) ** 2);
}

/**
 * 정신 파열: 공격을 준비 중인 적 > 보스·지휘 개체·정예·특수 개체 > 갑주 돌격체. 같으면 가까운 적. 무리에는 쓰지 않는다.
 * 뱀서 전환 런에서는 강한 적 둘레의 무리도 함께 뜨고, 강한 적이 없으면 가장 몰린 무리를 띄운다. 무리에 섞여 오는 정예 변형과 갑주 돌격체는
 * 늘 곁에 있어서, 띄울 무리가 모이지 않았을 때만 노린다
 */
function castRupture(state: RunState, s: Soldier): Cast | null {
  const c = state.balance.psi.rupture;
  const crowd = crowdOf(state);
  let best: Enemy | null = null;
  let bestRank = 0;
  let bestSq = Infinity;
  for (const e of near(state, s.x, s.y, c.range)) {
    if (mindless(e) || isPsiHeld(e) || isWarded(e) || (e.fx?.stunLeft ?? 0) > 0 || !sees(state, s, e)) continue;
    const variant = e.variant === 'elite';
    const rank = winding(e) ? 3 : e.kind === 'boss' || e.role !== undefined || e.commander || e.elite || e.captureHp > 0 || (variant && !crowd) ? 2 : e.kind === 'brute' || variant ? 1 : 0;
    if (rank === 0) continue;
    const d = distSq(s.x, s.y, e.x, e.y);
    if (rank > bestRank || (rank === bestRank && d < bestSq)) {
      best = e;
      bestRank = rank;
      bestSq = d;
    }
  }
  if (crowd && bestRank < 2) {
    const lifted = castLift(state, s);
    if (lifted) return lifted;
  }
  if (!best) return null;
  const boss = best.kind === 'boss';
  const reason: PsiReason = bestRank === 3 ? 'interrupt' : boss ? 'boss' : 'strong';
  const { x, y } = best;
  // 보스는 피해는 다 받지만 멈추지 않는다
  const held = !boss && !resists(state, s, best);
  const k = held || boss ? 1 : c.resistMul;
  damageEnemy(state, best, psiDamage(state, s.index, c.damage * k, best.maxHp * (boss ? c.bossHpFrac : c.maxHpFrac) * k), s.index);
  if (held && best.alive && !best.suppressed) {
    interrupt(state, best);
    stun(best, c.stunSec);
  }
  const up = crowd ? liftCrowd(state, s, { x, y }, crowd.lift.aroundRadius, crowd.lift.around) : null;
  return { reason, tx: x, ty: y, radius: up?.radius ?? 0, targets: 1 + (up?.enemies.length ?? 0), resisted: held || boss ? 0 : 1, ...(up ? { ids: up.enemies.map((e) => e.id) } : {}) };
}

/** 용기의 파동: 교란된(교란이 예고된) 대원이 있거나, 대원들에게 적이 붙었을 때 */
function castCourage(state: RunState, s: Soldier): Cast | null {
  const c = crowdOf(state)?.courage ?? state.balance.psi.courage;
  if (state.squad.some((o) => (o.steadyLeft ?? 0) > 0)) return null;
  const active = state.squad.filter((o) => o.state === 'active');
  let reason: PsiReason | null = null;
  if (active.some((o) => (o.mindLeft ?? 0) > 0) || state.enemies.some((e) => e.alive && e.mind?.phase === 'aim')) reason = 'mind';
  else {
    const touching = new Set<number>();
    for (const o of active) for (const e of near(state, o.x, o.y, c.nearRadius)) if (!isPsiHeld(e)) touching.add(e.id);
    if (touching.size >= c.nearCount) reason = 'surrounded';
  }
  if (!reason) return null;
  const sec = timesOf(state, 'psi_courage').durationSec!;
  for (const o of active) {
    o.steadyLeft = sec;
    o.steadyPushLeft = 0;
    if ((o.mindLeft ?? 0) > 0) {
      o.mindLeft = 0;
      state.mindRestLeft = Math.max(state.mindRestLeft ?? 0, state.balance.controller.squadRest); // 스스로 풀린 때와 같은 분대 쉼
    }
  }
  return { reason, tx: s.x, ty: s.y, radius: state.balance.squad.formationSpacing * 2, targets: active.length, resisted: 0 };
}

/** 공포의 파동: 가까이 몰린 무리가 count 이상일 때. 뱀서 전환 런에서는 무리가 버티지 못하고, 공포가 곁으로 번진다 */
function castDread(state: RunState, s: Soldier): Cast | null {
  const crowd = crowdOf(state)?.dread;
  const c = crowd ?? state.balance.psi.dread;
  const can = (e: Enemy): boolean => !mindless(e) && e.kind !== 'boss' && e.captureHp <= 0 && !e.rival && !e.drone && !isPsiHeld(e);
  if (near(state, s.x, s.y, c.checkRadius).filter(can).length < c.count) return null;
  let targets = 0;
  let resisted = 0;
  for (const e of near(state, s.x, s.y, c.radius)) {
    if (!can(e)) continue;
    if (!(crowd && isCrowd(e)) && resists(state, s, e)) {
      resisted++;
      continue;
    }
    interrupt(state, e);
    if (crowd) frighten(e, c.sec);
    else psiOf(e).fearLeft = c.sec;
    targets++;
  }
  if (crowd) beginSpread(state);
  return { reason: 'swarm', tx: s.x, ty: s.y, radius: c.radius, targets, resisted };
}

/** 방어 구역: 탄이 몰리거나, 여러 적이 조준 중이거나, 돌진이 예고됐을 때 분대 자리에 세운다. 뱀서 전환 런에서는 적이 둘레에 몰려도 세운다 */
function castWard(state: RunState, s: Soldier): Cast | null {
  const crowd = crowdOf(state)?.ward;
  const c = crowd ?? state.balance.psi.ward;
  const p = state.player;
  if (state.psi!.wards.length > 0) return null;
  const dashSq = c.dashRange * c.dashRange;
  let reason: PsiReason | null = null;
  const bossDash = state.boss?.alive && state.boss.brain?.mode === 'telegraph' && distSq(p.x, p.y, state.boss.x, state.boss.y) <= dashSq;
  if (bossDash || state.enemies.some((e) => e.alive && !e.suppressed && e.breach?.phase === 'aim' && distSq(p.x, p.y, e.x, e.y) <= dashSq)) reason = 'dash';
  else {
    let shots = 0;
    for (const b of state.enemyShots) if (b.alive && distSq(p.x, p.y, b.x, b.y) <= c.shotRange * c.shotRange && !(distSq(p.x, p.y, b.x, b.y) < c.radius * c.radius)) shots++;
    let aimers = 0;
    for (const e of state.enemies) if (e.alive && !e.suppressed && e.ranged?.mode === 'aim' && distSq(p.x, p.y, e.x, e.y) <= c.aimRange * c.aimRange) aimers++;
    if (shots >= c.shots || aimers >= c.aimers) reason = 'shots';
    else if (crowd && near(state, p.x, p.y, c.radius).length >= crowd.near) reason = 'swarm';
  }
  if (!reason) return null;
  const sec = timesOf(state, 'psi_ward').durationSec!;
  state.psi!.wards.push({ x: p.x, y: p.y, radius: c.radius, left: sec, max: sec, strength: c.strength, strengthMax: c.strength, by: s.index });
  return { reason, tx: p.x, ty: p.y, radius: c.radius, targets: 1, resisted: 0 };
}

/** 지배할 수 있는 적: 정예 변형, 지휘 개체, 강습체·돌파체·통제체, 갑주 돌격체. 보스·포획 대상·무리장·기계는 안 된다 */
export function dominable(e: Enemy): boolean {
  if (e.kind === 'boss' || mindless(e) || e.captureHp > 0 || e.rival || e.drone || e.glide || e.link || (e.linkCount ?? 0) > 0 || isPackLeader(e) || isPsiHeld(e)) return false;
  return e.variant === 'elite' || e.commander === true || e.role === 'trooper' || e.role === 'breaker' || e.role === 'controller' || e.kind === 'brute';
}

/** 지배: 싸울 상대가 곁에 있는 가장 튼튼한 정예 하나. 뱀서 전환 런에서는 둘레의 무리까지 함께 (psiCrowd.ts) */
function castDominate(state: RunState, s: Soldier): Cast | null {
  if (state.shift) return castTurn(state, s);
  const c = state.balance.psi.dominate;
  if (state.enemies.some(isDominated)) return null;
  let best: Enemy | null = null;
  for (const e of near(state, s.x, s.y, c.range)) {
    if (!dominable(e) || !sees(state, s, e)) continue;
    if (!best || e.maxHp > best.maxHp || (e.maxHp === best.maxHp && e.id < best.id)) best = e;
  }
  if (!best || near(state, best.x, best.y, c.crowdRadius).length - 1 < c.crowd) return null;
  const { x, y } = best;
  if (resists(state, s, best)) return { reason: 'elite', tx: x, ty: y, radius: 0, targets: 0, resisted: 1, cooldownMul: c.resistCooldownMul };
  interrupt(state, best);
  const psi = psiOf(best);
  psi.dominateLeft = psi.dominateMax = findPsiAbility('psi_dominate')!.trigger.durationSec!;
  psi.by = s.index;
  psi.attackLeft = c.everySec;
  best.suppressed = true;
  return { reason: 'elite', tx: x, ty: y, radius: 0, targets: 1, resisted: 0 };
}

/** 균열: 사거리 안에서 가장 몰린 적의 자리. 보스가 있으면 수가 적어도 쓴다 */
function castRift(state: RunState, s: Soldier): Cast | null {
  const c = state.balance.psi.rift;
  const seen = near(state, s.x, s.y, c.range).filter((e) => sees(state, s, e));
  const boss = seen.find((e) => e.kind === 'boss');
  const stepBy = Math.max(1, Math.floor(seen.length / c.samples));
  let at = boss;
  let most = boss ? near(state, boss.x, boss.y, c.radius).length : 0;
  if (!boss) {
    for (let i = 0; i < seen.length; i += stepBy) {
      const n = near(state, seen[i].x, seen[i].y, c.radius).length;
      if (n > most) {
        most = n;
        at = seen[i];
      }
    }
  }
  if (!at || (!boss && most < c.count)) return null;
  state.psi!.rifts.push({ x: at.x, y: at.y, left: c.delay, by: s.index });
  return { reason: boss ? 'boss' : 'dense', tx: at.x, ty: at.y, radius: c.radius, targets: most, resisted: 0 };
}

function tickRifts(state: RunState, dt: number): void {
  const run = state.psi!;
  if (run.rifts.length === 0) return;
  const c = state.balance.psi.rift;
  for (const r of run.rifts) {
    r.left -= dt;
    if (r.left > 0) continue;
    for (const e of near(state, r.x, r.y, c.radius).slice()) damageEnemy(state, e, Math.round(c.damage + e.maxHp * (e.kind === 'boss' ? c.bossHpFrac : c.maxHpFrac)), r.by);
  }
  run.rifts = run.rifts.filter((r) => r.left > 0);
}

/** 급한 것부터 본다. 한 번에 하나만 쓴다 */
const CASTS: readonly (readonly [PsiAbilityId, (state: RunState, s: Soldier) => Cast | null])[] = [
  ['psi_courage', castCourage],
  ['psi_ward', castWard],
  ['psi_rift', castRift],
  ['psi_dread', castDread],
  ['psi_dominate', castDominate],
  ['psi_rupture', castRupture],
];

/** 능력 판정과 발동. 쿨다운은 abilities.ts 가 줄인다(abilityStates). 능력 판정 직후에 부른다 */
export function updatePsi(state: RunState, dt: number): void {
  const run = state.psi;
  if (!run) return;
  tickSteady(state, dt);
  if (state.shift) updatePsiCrowd(state, dt);
  tickWards(state, dt);
  tickRifts(state, dt);
  for (const s of state.squad) {
    const p = s.psi;
    if (!p) continue;
    p.gapLeft = Math.max(0, p.gapLeft - dt);
    // 교란된 감응병은 집중하지 못한다. 장비를 쓰는 중에도 쓰지 않는다
    if (s.state !== 'active' || p.gapLeft > 0 || (s.mindLeft ?? 0) > 0 || s.itemBusy > 0 || s.itemAction) continue;
    if ((state.tick + s.index) % state.balance.abilityFx.checkEveryTicks !== 0) continue;
    for (const [id, cast] of CASTS) {
      const a = p.abilities.includes(id) ? s.abilityStates.find((x) => x.id === id) : undefined;
      if (!a || a.cooldownLeft > 0) continue;
      const c = cast(state, s);
      if (!c) continue;
      commit(state, s, id, c);
      break;
    }
  }
}

// ─── 지속 효과 ───────────────────────────────────────────

/** 용기의 파동을 받은 대원: 닿은 적을 밀어내고 잠깐 멈춘다. 뱀서 전환 런에서는 더 멀리 밀기만 한다 */
function tickSteady(state: RunState, dt: number): void {
  const crowd = crowdOf(state)?.courage;
  const c = crowd ?? state.balance.psi.courage;
  for (const s of state.squad) {
    if ((s.steadyLeft ?? 0) <= 0) continue;
    s.steadyLeft = Math.max(0, s.steadyLeft! - dt);
    s.steadyPushLeft = Math.max(0, (s.steadyPushLeft ?? 0) - dt);
    if (s.state !== 'active' || s.steadyPushLeft > 0) continue;
    let n = 0;
    for (const e of near(state, s.x, s.y, s.radius + c.reach)) {
      if (e.kind === 'boss' || e.fixed || isPsiHeld(e)) continue;
      if (crowd) {
        if (isShoved(e) || pushWeight(state, e) <= 0) continue;
        pushAway(state, e, s.x, s.y, c.push);
      } else {
        const d = Math.sqrt(distSq(s.x, s.y, e.x, e.y));
        shove(state, e, d > 1e-6 ? ((e.x - s.x) / d) * c.push : c.push, d > 1e-6 ? ((e.y - s.y) / d) * c.push : 0);
        stun(e, c.stunSec);
      }
      n++;
    }
    if (n === 0) continue;
    s.steadyPushLeft = c.everySec;
    state.events.push({ type: 'psiSteadyPush', index: s.index, x: s.x, y: s.y, targets: n, ...(crowd ? { radius: s.radius + c.reach } : {}) });
  }
}

function tickWards(state: RunState, dt: number): void {
  const run = state.psi!;
  if (run.wards.length === 0) return;
  for (const w of run.wards) {
    w.left -= dt;
    if (w.left > 0 && w.strength > 0) continue;
    const a = state.squad[w.by]?.abilityStates.find((x) => x.id === 'psi_ward');
    if (a) a.activeLeft = 0;
    state.events.push({ type: 'psiWardEnded', x: w.x, y: w.y, radius: w.radius, broken: w.strength <= 0 });
  }
  run.wards = run.wards.filter((w) => w.left > 0 && w.strength > 0);
}

/** 이번에 (px, py) → (x, y) 로 움직여 밖에서 안으로 들어온 돔 */
function enteredWard(state: RunState, px: number, py: number, x: number, y: number, r: number): PsiWard | null {
  for (const w of state.psi?.wards ?? []) {
    const reach = (w.radius + r) ** 2;
    if (w.strength > 0 && distSq(px, py, w.x, w.y) >= reach && distSq(x, y, w.x, w.y) < reach) return w;
  }
  return null;
}

/** 적 탄이 돔에 막혔는가 (ranged.ts 가 탄을 옮길 때마다 부른다) */
export function wardStopsShot(state: RunState, shot: EnemyShot, px: number, py: number): boolean {
  if (!state.psi) return false;
  const w = enteredWard(state, px, py, shot.x, shot.y, 0);
  if (!w) return false;
  w.strength -= 1;
  state.events.push({ type: 'psiWardBlocked', x: shot.x, y: shot.y, dash: false });
  return true;
}

/** 돌진이 돔에 막혔는가 (breakers.ts·boss.ts 가 돌진으로 옮긴 뒤 부른다). 막힌 적은 잠깐 멈춘다 */
export function wardStopsDash(state: RunState, e: Enemy, px: number, py: number): boolean {
  if (!state.psi) return false;
  const w = enteredWard(state, px, py, e.x, e.y, e.radius);
  if (!w) return false;
  const c = state.balance.psi.ward;
  w.strength -= c.dashCost;
  if (e.kind !== 'boss') stun(e, c.dashStunSec);
  state.events.push({ type: 'psiWardBlocked', x: e.x, y: e.y, dash: true });
  return true;
}

/** 공포·지배에 걸린 적의 이동과 공격. 보통 적 이동 직후에 부른다 */
export function updatePsiEnemies(state: RunState, dt: number): void {
  if (!state.psi) return;
  for (const e of state.enemies) {
    const p = e.psi;
    if (!e.alive || !p) continue;
    if (p.dominateLeft > 0) updateDominated(state, e, dt);
    else if (p.fearLeft > 0) flee(state, e, dt);
  }
}

function flee(state: RunState, e: Enemy, dt: number): void {
  const p = e.psi!;
  p.fearLeft = Math.max(0, p.fearLeft - dt);
  if (p.fearLeft === 0) state.events.push({ type: 'psiEnded', id: e.id, x: e.x, y: e.y, kind: 'fear' });
  if (state.shift && (e.fx?.stunLeft ?? 0) > 0) return; // 떠 있거나 멈춘 동안에는 달아나지 못한다
  const dx = e.x - state.player.x;
  const dy = e.y - state.player.y;
  const d = Math.hypot(dx, dy);
  const step = e.speed * state.balance.psi.dread.speedMul * dt;
  shove(state, e, d > 1e-6 ? (dx / d) * step : step, d > 1e-6 ? (dy / d) * step : 0);
}

function release(state: RunState, e: Enemy): void {
  const p = e.psi!;
  const a = state.squad[p.by]?.abilityStates.find((x) => x.id === 'psi_dominate');
  if (a) a.activeLeft = 0;
  p.dominateLeft = 0;
  p.by = -1;
  p.foe = undefined;
  e.suppressed = false;
  if (state.shift && isCrowd(e)) stunEnemy(state, e, state.balance.psi.dominate.endStunSec);
  else stun(e, state.balance.psi.dominate.endStunSec);
  state.events.push({ type: 'psiEnded', id: e.id, x: e.x, y: e.y, kind: 'dominate' });
}

/** 지배된 적이 칠 상대: 가장 가까운 다른 적 */
function nearestFoe(state: RunState, e: Enemy): Enemy | null {
  let foe: Enemy | null = null;
  let foeSq = state.balance.psi.dominate.seek ** 2;
  for (const o of state.enemies) {
    if (o === e || !o.alive || o.suppressed || isAirborne(o)) continue;
    const d = distSq(e.x, e.y, o.x, o.y);
    if (d < foeSq && sees(state, e, o)) {
      foe = o;
      foeSq = d;
    }
  }
  return foe;
}

/** 지배된 적: 상대에게 가서 친다(사수면 거리를 두고 쏜다). 상대가 없으면 분대 곁을 지킨다 */
function updateDominated(state: RunState, e: Enemy, dt: number): void {
  const c = crowdOf(state)?.dominate ?? state.balance.psi.dominate;
  const p = e.psi!;
  const caster = state.squad[p.by];
  p.dominateLeft -= dt;
  if (p.dominateLeft <= 0 || caster?.state !== 'active') {
    release(state, e);
    return;
  }
  p.attackLeft = Math.max(0, p.attackLeft - dt);
  const foe = state.shift ? foeOf(state, e, dt) : nearestFoe(state, e);
  const ranged = e.ranged !== null;
  const goal = foe ?? state.player;
  const stop = foe ? (ranged ? c.shotRange * 0.8 : e.radius + foe.radius + 2) : c.hold;
  const dx = goal.x - e.x;
  const dy = goal.y - e.y;
  const d = Math.hypot(dx, dy);
  if (d > stop) {
    const step = Math.min(e.speed * c.speedMul * dt, d - stop);
    shove(state, e, (dx / d) * step, (dy / d) * step);
  }
  if (!foe || p.attackLeft > 0) return;
  const reach = ranged ? c.shotRange : e.radius + foe.radius + c.meleeReach;
  if (d > reach) return;
  p.attackLeft = c.everySec;
  const base = e.ranged ? state.balance.ranged[e.ranged.kind].shotDamage * c.shotMul : e.contactDamage * c.meleeMul;
  state.events.push({ type: 'psiAllyStrike', id: e.id, x: e.x, y: e.y, tx: foe.x, ty: foe.y, ranged });
  damageEnemy(state, foe, psiDamage(state, p.by, base), p.by);
}
