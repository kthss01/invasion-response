// 발동형 능력 (대원 육성 설계 docs/design/07-soldier-progression.md 4·9·10절, 결정 31).
// 쿨다운·작전당 횟수·지속 시간은 classes.ts ABILITIES 의 trigger 에서, 효과 크기는 balance.abilityFx 에서 읽는다.
// 수치 보정형 패시브는 squad.ts computeMods 가 맡고, 여기서는 조건 판정·발동·지속 효과·HUD 상태(abilityStates)를 맡는다.
// 같은 틱 안에서는 대원 index 순서로 판정하고 난수를 쓰지 않는다(결정적).
// 무기 쪽 발동(로켓·회복·강화 사격·근접 경계·연쇄·일제 포격 발사)은 weapons.ts 가 이 파일의 도우미로 처리한다.
import { findAbility, hudAbilities } from '../content/classes';
import type { SoldierMods } from '../content/balance';
import { MASTERY_FX, mastered } from '../content/lineMastery';
import { clamp, distSq } from '../core/math';
import type { AbilityHudState } from '../squad/contract';
import { damageEnemy, scaledDamage } from './combat';
import { onOrderHit, orderDamageMul, orderFireRate } from './commandOrder';
import { onGeneKill, rushDamageMul, sensingSkinMul } from './genes';
import { squadGunStats } from './gunStats';
import type { Enemy, EnemyFx, RunState, Soldier, SoldierFx, SquadFx } from './state';
import { castWard, cellsOn, gritKill, healSoldier, mendInSmoke } from './healthCells';
import { fortified, onActKill } from './classActs';
import { controlSpeedMul, pushWeight, stunEnemy } from './crowdControl';
import { isAirborne } from './gliders';
import { fearDamageMul, wardSpeedMul } from './psiCrowd';
import { skillDamageMul } from './squadSkill';
import { shove } from './walls';

/**
 * 병과 능력이 보이는 순간 (18 문서 1절). 그림과 소리가 무엇이 어디서 일어났는지 읽는다. 규칙은 이 이벤트를 쓰지 않는다.
 * (x, y)는 능력을 쓴 대원, (tx, ty)는 일어난 자리, radius 는 (tx, ty) 둘레의 반경이다 (없으면 0).
 *   blast     근접 제압의 한 발: (tx, ty) 쪽으로 반쪽 각도 arc 의 부채꼴. radius 는 밀어내는 거리다
 *   slug      관통 산탄: (tx, ty)까지 곧은 줄. radius 는 줄의 반폭
 *   breath    소이 산탄: (tx, ty) 쪽 부채꼴(반쪽 각도 arc)이 sec 동안 탄다
 *   guardian  수호: 맞은 동료 (tx, ty) 둘레의 적을 밀어낸다
 *   holdOn    버티기: 대원 둘레를 크게 밀어낸다
 *   counter   반격 충격: 대원 둘레의 적을 밀어낸다
 *   burst     돌파 전문 2단계: 근접 제압이 끝날 때 둘레의 적을 밀어낸다
 *   nextRocket 예비 로켓의 두 번째 로켓이 향하는 밀집 지점과 폭발 반경
 *   sweep     탄막과 집중 사격 시작: (tx, ty) 쪽을 가운데 두고 좌우로 arc(rad)씩 sec 동안 훑는다. radius 는 대원에게서 잰 사거리다
 *   precision 정밀 사수의 강화 사격: (tx, ty)의 적 enemy 를 겨눠 쏜다. radius 는 그 적의 몸 반지름
 *   stagger   경직탄이 처음 맞은 자리: 둘레의 적이 sec 동안 멈춘다
 *   execute   급소 사격에 쓰러진 적 enemy 의 자리. radius 는 그 적의 몸 반지름
 *   line      저지선: (tx, ty) 가운데, 적이 오는 각도 arc, 반길이 radius, sec 동안 / lineShot 넘어온 적 enemy 를 쏴 멈췄다
 *   backblast 후폭풍: (tx, ty) 쪽 부채꼴(반쪽 각도 arc)로 뒤를 날린다
 *   topAttack 상공 강습탄: sec 뒤 (tx, ty)에 떨어진다. 그동안 적 enemy 를 따라간다
 *   ring      전방위 사격 시작 / shield 총 방패·요새를 폈다 / cover 사선 엄호: 동료 ally 둘레 radius 를 지킨다
 *   lock      발 묶기: 적 enemy 가 sec 동안 멈췄다 / belt 새 탄띠를 이어 걸었다
 *   breathHold 숨 멎기 시작 / flare 조명탄이 (tx, ty)를 밝힌다 / watch 감시 구역 시작 / overdrive 드론 과부하 시작
 *   ward      의무병이 (tx, ty)의 대원 ally 에게 보호막을 걸었다 (방호 자극제·이중 방호). 두 명이면 두 번 나온다
 */
export type ClassFxKind =
  | 'blast' | 'slug' | 'breath' | 'guardian' | 'holdOn' | 'counter' | 'burst' | 'nextRocket' | 'sweep' | 'precision' | 'stagger' | 'execute' | 'ward'
  | 'line' | 'lineShot' | 'backblast' | 'topAttack' | 'ring' | 'shield' | 'cover' | 'lock' | 'belt' | 'breathHold' | 'flare' | 'watch' | 'overdrive';

export interface ClassFxEvent {
  type: 'classFx';
  kind: ClassFxKind;
  index: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  radius: number;
  sec?: number;
  arc?: number;
  /** 적 id */
  enemy?: number;
  /** 대원 index */
  ally?: number;
}

type FxMore = Partial<Pick<ClassFxEvent, 'sec' | 'arc' | 'enemy' | 'ally'>>;

/** 대원 s 의 능력이 at 에서 일어났다고 화면에 알린다 */
export function classFx(state: RunState, s: Soldier, kind: ClassFxKind, at: { x: number; y: number }, radius = 0, more: FxMore = {}): void {
  state.events.push({ type: 'classFx', kind, index: s.index, x: s.x, y: s.y, tx: at.x, ty: at.y, radius, ...more });
}

const SCRATCH: Enemy[] = [];

/** 쿨다운 능력 가운데 병과 보조 행동(kitTimer)과 같은 것: 그 쿨다운은 kitTimer 를 따른다 */
const KIT_ABILITIES = new Set(['heavy_rocket_launcher', 'support_medic_kit']);

export function hasAbility(s: Soldier, id: string): boolean {
  return s.abilities.includes(id);
}

export function abilityState(s: Soldier, id: string): AbilityHudState | undefined {
  for (const a of s.abilityStates) if (a.id === id) return a;
  return undefined;
}

/** 로켓 쿨다운 (화력 폭풍·폭파 전문이면 줄어든다) */
export function rocketInterval(state: RunState, s: Soldier): number {
  const fs = hasAbility(s, 'heavy_firestorm') ? state.balance.abilityFx.firestorm.cooldownMul : 1;
  return state.balance.classKits.rocket.interval * fs * (mastered(s, 'rocketeer', 0, 2) ? MASTERY_FX.rocket.cooldownMul : 1);
}

export function healInterval(state: RunState, s: Soldier): number {
  const base = cellsOn(state) ? state.balance.hpCells.medic.interval : state.balance.classKits.heal.interval;
  return base * s.mods.healIntervalMul - (mastered(s, 'support', 0, 2) ? MASTERY_FX.rescue.cooldownSec : 0);
}

/** 의무 장비가 닿는 반경 */
export function healRadius(state: RunState, s: Soldier): number {
  return state.balance.classKits.heal.radius * (mastered(s, 'support', 0, 1) ? MASTERY_FX.rescue.radiusMul : 1);
}

/** 갈래 전문화로 빨라지는 쿨다운 (createSoldier 끝). 로켓과 의무 장비는 rocketInterval·healInterval 이 센다 */
export function masterCooldowns(s: Soldier): void {
  const cut = (id: string, sec: number): void => {
    const a = abilityState(s, id);
    if (a) a.cooldownMax -= sec;
  };
  if (mastered(s, 'sniper', 0, 2)) cut('sniper_marksman', MASTERY_FX.marksman.cooldownSec);
  if (mastered(s, 'sniper', 1, 2)) cut('sniper_close_guard', MASTERY_FX.overwatch.cooldownSec);
  if (mastered(s, 'infantry', 0, 2)) cut('infantry_focus_fire', MASTERY_FX.rifleman.cooldownSec);
  if (mastered(s, 'infantry', 1, 2)) for (const id of ['infantry_grenade', 'infantry_flash_shell', 'infantry_grenade_volley']) cut(id, MASTERY_FX.grenadier.cooldownSec);
  if (mastered(s, 'rocketeer', 1, 2)) cut('rocketeer_guided', MASTERY_FX.hunter.cooldownSec);
  if (mastered(s, 'support', 1, 2)) cut('support_drone_dive', MASTERY_FX.pilot.cooldownSec);
  if (mastered(s, 'engineer', 1, 2)) cut('engineer_claymore', MASTERY_FX.sapper.cooldownSec);
}

/** 런 시작 때 능력 상태 (hudAbilities 순서, 모르는 ID 는 뺀다). 쿨다운 능력은 준비된 상태로 시작한다. granted 는 다른 능력이 함께 준 것이라 드물게 나간다 */
export function createAbilityStates(state: RunState, abilities: readonly string[], mods: SoldierMods, granted: readonly string[] = []): AbilityHudState[] {
  return hudAbilities(abilities).map((a) => {
    const t = a.trigger;
    let max = t.kind === 'cooldown' ? t.cooldownSec : 0;
    if (a.id === 'heavy_rocket_launcher') max = state.balance.classKits.rocket.interval * (abilities.includes('heavy_firestorm') ? state.balance.abilityFx.firestorm.cooldownMul : 1);
    if (a.id === 'support_medic_kit') max = state.balance.classKits.heal.interval * mods.healIntervalMul;
    if (granted.includes(a.id)) max *= state.balance.acts.grantedCooldownMul;
    const out: AbilityHudState = { id: a.id, cooldownLeft: 0, cooldownMax: max, activeLeft: 0 };
    if (t.kind === 'perMission') out.usesLeft = t.uses;
    if (a.id === 'heavy_spin_up') out.stacks = 0; // 가속 사격 단계(0~3)
    return out;
  });
}

export function createSoldierFx(abilities: readonly string[], granted: readonly string[] = []): SoldierFx {
  const long = findAbility('support_long_smoke');
  const longUses = long && long.trigger.kind === 'perMission' ? long.trigger.uses : 0;
  const smokeUses = abilities.includes('support_long_smoke') ? longUses : 0;
  return { barrageLeft: 0, barrageTimer: 0, chainPending: 0, chainCount: 0, guardTarget: -1, smokeUses, downedHeal: 0, ...(granted.length > 0 ? { granted } : {}) };
}

/**
 * 능력 발동 처리: 쿨다운을 다시 걸고(cooldownOverride 가 있으면 그 값), 작전당 횟수를 하나 쓰고, 지속 시간을 켠 뒤
 * abilityTriggered 이벤트를 낸다. 대원이 그 능력을 갖지 않아도 이벤트는 낸다(병과 보조 행동).
 */
export function triggerAbility(state: RunState, s: Soldier, id: string, cooldownOverride?: number): void {
  const a = abilityState(s, id);
  const t = findAbility(id)?.trigger;
  if (a && t) {
    if (t.kind === 'cooldown') a.cooldownLeft = cooldownOverride ?? a.cooldownMax;
    if (t.kind === 'perMission') a.usesLeft = Math.max(0, (a.usesLeft ?? 0) - 1);
    if (t.kind !== 'passive' && t.durationSec) a.activeLeft = t.durationSec;
  }
  state.events.push({ type: 'abilityTriggered', index: s.index, abilityId: id, x: s.x, y: s.y });
}

/** 쿨다운 능력이 준비됐는가 (그 능력이 없으면 false) */
export function cooldownReady(s: Soldier, id: string): boolean {
  const a = abilityState(s, id);
  return a !== undefined && a.cooldownLeft <= 0;
}

function usesLeft(s: Soldier, id: string): number {
  return abilityState(s, id)?.usesLeft ?? 0;
}

/** 능력 trigger 의 지속 시간 (없으면 fallback) */
export function durationOf(id: string, fallback: number): number {
  const t = findAbility(id)?.trigger;
  return t && t.kind !== 'passive' && t.durationSec ? t.durationSec : fallback;
}

/** 결정 54 능력이 쓰는 적 상태 */
export function enemyFx(e: Enemy): EnemyFx {
  if (!e.fx) e.fx = { slowLeft: 0, corrodeLeft: 0, markLeft: 0 };
  return e.fx;
}

/** 제압 사격: 기관총에 맞은 적을 감속하고, 원거리 적의 조준을 끊는다 (응답회의 예고는 rival/cell.ts 가 끊는다) */
export function applyPinning(state: RunState, e: Enemy): void {
  const fx = enemyFx(e);
  fx.slowLeft = state.balance.abilityFx.pinning.sec;
  if (!e.ranged && !e.rival) return;
  fx.jamLeft = Math.max(fx.jamLeft ?? 0, state.balance.abilityFx.pinning.sec);
  if (e.ranged?.mode === 'aim') {
    e.ranged.mode = 'move';
    e.ranged.timer = 0;
  }
}

/** 부식 탄두: 로켓에 맞은 적이 받는 피해 증가 */
export function applyCorrode(state: RunState, e: Enemy): void {
  enemyFx(e).corrodeLeft = state.balance.abilityFx.corrode.sec;
}

/** 적 이동 속도 배율 (제압 사격 감속) */
export function enemySpeedMul(state: RunState, e: Enemy): number {
  const link = ((e.linkCount ?? 0) > 0 ? state.balance.linker.speedMul : 1) * wardSpeedMul(state, e); // 연결받는 중 (챕터 4~7), 감응병의 돔 안
  if (!e.fx) return link;
  if ((e.fx.stunLeft ?? 0) > 0) return 0; // 경직탄 (결정 54)
  const pin = e.fx.slowLeft > 0 ? state.balance.abilityFx.pinning.slowMul : 1;
  const mg = (e.fx.mgSlowLeft ?? 0) > 0 ? (e.fx.mgSlowMul ?? 1) : 1;
  const chill = (e.fx.chillUntil ?? 0) >= state.tick ? (e.fx.chillSlow ?? 1) : 1; // 냉각 장막 (결정 100)
  const lit = (e.fx.litLeft ?? 0) > 0 ? state.balance.acts.flare.slowMul : 1; // 조명탄
  return Math.min(pin, mg, chill, lit, controlSpeedMul(state, e)) * link; // 제압 사격 능력과 기관총 기본 제압은 겹치지 않고 강한 쪽
}

/** 기관총 제압 (12.8): 맞은 적 감속, 중첩 없이 시간만 다시 건다 */
export function applyMgSlow(e: Enemy, slow: { sec: number; mul: number }): void {
  const fx = enemyFx(e);
  fx.mgSlowLeft = slow.sec;
  fx.mgSlowMul = slow.mul;
}

/** 적이 받는 피해 배율: 부식(모든 피해), 표적 지정(분대가 준 피해만) */
export function enemyDamageTakenMul(state: RunState, e: Enemy, owner: number): number {
  const fx = e.fx;
  if (!fx) return 1;
  let mul = 1;
  if (fx.corrodeLeft > 0) mul *= state.balance.abilityFx.corrode.damageMul;
  // 표적 지정과 위장 감지기는 겹치지 않고 강한 쪽을 쓴다
  if (owner >= 0) mul *= Math.max(fx.markLeft > 0 ? state.balance.abilityFx.mark.damageMul : 1, (fx.scanLeft ?? 0) > 0 ? state.balance.gear.scan.damageMul : 1);
  mul *= fearDamageMul(state, e); // 감응병의 공포에 질린 적
  if ((fx.chillUntil ?? 0) >= state.tick) mul *= fx.chillDamage ?? 1; // 냉각 장막 3단계 (결정 100)
  return mul * skillDamageMul(e) * orderDamageMul(state, e, owner); // 긴급 냉각, 표적 지시 (18 문서)
}

/** 사수 쪽 피해 배율: 요새, 투쟁 분비샘 */
export function ownerDamageMul(state: RunState, owner: number): number {
  const s = state.squad[owner];
  if (!s) return 1;
  return (fortified(state) ? state.balance.acts.fortress.damageMul : 1) * rushDamageMul(s); // 투쟁 분비샘 (09 5절)
}

/** 전투 자극제 (12.10): 자극제를 발동 중인 활동 의무병 반경 안인가 */
export function inCombatStim(state: RunState, s: Soldier): boolean {
  const r = state.balance.abilityFx.combatStim.radius;
  for (const o of state.squad) {
    if (o.state !== 'active') continue;
    const a = abilityState(o, 'support_combat_stim');
    if (!a || a.activeLeft <= 0) continue;
    if (distSq(o.x, o.y, s.x, s.y) <= r * r) return true;
  }
  return false;
}

/** 전투 처치·이중 방호: 회복했거나 보호막을 건 뒤 분대가 잠깐 빨라진다 */
export function quickenSquad(state: RunState, s: Soldier): void {
  const a = abilityState(s, 'support_combat_care');
  if (!a) return;
  a.activeLeft = state.squadFx.careLeft = state.balance.abilityFx.combatCare.sec;
}

/** 연사 간격 배율: 광란 사격, 엄호 사격, 사선 엄호, 이중 방호(분대 연사 +10%), 자극제, 가속 사격 */
export function abilityCooldownMul(state: RunState, s: Soldier): number {
  const fx = state.balance.abilityFx;
  let rate = 1;
  const acts = state.balance.acts;
  if (frenzied(s)) rate += acts.frenzy.fireRateBonus;
  if ((abilityState(s, 'heavy_ally_cover')?.activeLeft ?? 0) > 0) rate += acts.allyCover.fireRateBonus;
  if (hasAbility(s, 'infantry_cover_fire') && state.squad.some((o) => o !== s && o.state === 'active' && o.reloading)) {
    rate += acts.coverFire.fireRateBonus;
    refreshActive(state, s, 'infantry_cover_fire', 0.4);
  }
  if (state.squadFx.careLeft > 0) rate += fx.combatCare.fireRateBonus;
  if (inCombatStim(state, s)) rate += fx.combatStim.fireRateBonus;
  if (s.fx.sustain && hasAbility(s, 'heavy_spin_up')) rate += fx.spinUp.maxBonus * s.fx.sustain;
  return 1 / (rate + orderFireRate(state)); // 전탄 발사 (18 문서)
}

/** 광란 사격 중인가: 탄을 쓰지 않고 빠르게 쏜다 */
export function frenzied(s: Soldier): boolean {
  return (abilityState(s, 'assault_frenzy')?.activeLeft ?? 0) > 0;
}

/** at(없으면 대원 자리) 둘레의 적을 밀어내고 피해를 준다 (반격 충격, 버티기, 수호, 돌파 전문). 피해는 × 무기 단계. 무거운 적은 덜 밀리고 보스는 밀리지 않는다. 순서는 적 배열 순(결정적) */
export function shockAround(state: RunState, s: Soldier, kind: ClassFxKind, fx: { radius: number; push: number; damage: number }, at: { x: number; y: number } = s): void {
  const damage = scaledDamage(state, fx.damage * state.balance.weaponTiers[s.tier].damageMul);
  classFx(state, s, kind, at, fx.radius);
  for (const e of state.enemies) {
    if (!e.alive || e.suppressed || isAirborne(e)) continue; // 공중 강하체는 맞지 않는다
    const rr = fx.radius + e.radius;
    const d2 = distSq(at.x, at.y, e.x, e.y);
    if (d2 > rr * rr) continue;
    const push = fx.push * pushWeight(state, e);
    if (push > 0) {
      const d = Math.sqrt(d2);
      shove(state, e, d > 1e-6 ? ((e.x - at.x) / d) * push : push, d > 1e-6 ? ((e.y - at.y) / d) * push : 0);
    }
    damageEnemy(state, e, damage, s.index);
  }
}

/** 분대 이동 배율: 전투 처치 */
export function squadFxSpeedMul(state: RunState): number {
  const care = state.squadFx.careLeft > 0 ? 1 + state.balance.abilityFx.combatCare.speedBonus : 1;
  return state.squadFx.hasteLeft > 0 ? care * state.squadFx.hasteMul : care; // 반응 촉진제·추진 보조 장치 (items.ts)
}

/** 분대 이동을 빠르게 한다 (소형 장비, 지휘 명령, 분대 스킬). 배율은 겹치지 않고 센 쪽을 쓰며, 센 쪽이 끝나면 더 오래 남은 약한 쪽이 이어진다. 세기가 같으면 긴 쪽이 남는다 */
export function hasteSquad(state: RunState, sec: number, mul: number): void {
  const f = state.squadFx;
  const all = [{ left: f.hasteLeft, mul: f.hasteMul }, ...(f.hasteRest ?? []), { left: sec, mul }];
  setHaste(f, all);
}

/** 가속들을 센 순서로 놓는다. 자기보다 세고 오래 가는 가속이 있으면 쓸 일이 없어 버린다 */
function setHaste(f: SquadFx, all: { left: number; mul: number }[]): void {
  const kept: { left: number; mul: number }[] = [];
  for (const h of all.sort((a, b) => b.mul - a.mul || b.left - a.left)) if (h.left > (kept.at(-1)?.left ?? 0)) kept.push(h);
  f.hasteLeft = kept[0]?.left ?? 0;
  if (kept[0]) f.hasteMul = kept[0].mul;
  f.hasteRest = kept.length > 1 ? kept.slice(1) : undefined;
}

/** 배율이 mul 이고 sec 초를 넘지 않게 남은 가속을 거둔다 (commandOrder.ts: 지휘관이 쓰러졌을 때 명령의 몫) */
export function cutHaste(state: RunState, sec: number, mul: number): void {
  const f = state.squadFx;
  setHaste(f, [{ left: f.hasteLeft, mul: f.hasteMul }, ...(f.hasteRest ?? [])].filter((h) => h.mul !== mul || h.left > sec));
}

/** 개량 공방 과제가 켜져 있는가 (launch.campaignMods.foundry, 예: 'foundry:rocket-plus') */
export function foundryOn(state: RunState, id: string): boolean {
  return state.launch.campaignMods?.foundry?.includes(id) ?? false;
}

/** 대원이 받을 피해 배율: 테스트 모드 무적(결정 40)이면 0, 원거리 피해는 연막 안에서 감소, 플라스마 분산 코팅(개량 공방)이면 감소 */
export function incomingDamageMul(state: RunState, s: Soldier, ranged: boolean): number {
  if (state.sandbox?.invincible) return 0; // 테스트 모드 무적 (결정 40)
  const f = state.squadFx;
  const skin = sensingSkinMul(s, ranged); // 감지 피부 (09 5절)
  if (!ranged) return skin;
  let best = 0;
  for (const z of f.smokes) {
    if (z.left > 0 && distSq(z.x, z.y, s.x, s.y) <= z.radius * z.radius) best = Math.max(best, z.reduction);
  }
  const acid = foundryOn(state, 'foundry:acid-coating') ? state.balance.foundrySim.rangedDamageReduction : 0;
  return (1 - best) * (1 - acid) * skin;
}

/** 버티기: 쓰러질 피해를 받을 때 남은 횟수가 있으면 HP 1로 버티고 둘레를 크게 밀어낸다. 맞은 뒤의 무적에 2초를 더한다. 발동했으면 true */
export function tryHoldOn(state: RunState, s: Soldier): boolean {
  if (usesLeft(s, 'assault_hold_on') <= 0) return false;
  triggerAbility(state, s, 'assault_hold_on');
  s.invuln += durationOf('assault_hold_on', 2);
  if (s.cells) s.cells.invulnFull = s.invuln;
  shockAround(state, s, 'holdOn', state.balance.acts.holdOn);
  return true;
}

/** 생명선: 활동 중인 대원 가운데 생명선이 있으면 분대 출혈 시간 배율 */
export function bleedMul(state: RunState): number {
  for (const s of state.squad) if (s.state === 'active' && hasAbility(s, 'support_lifeline')) return state.balance.abilityFx.lifeline.bleedMul;
  return 1;
}

/** 지속 효과를 켠다. 꺼져 있다가 켜질 때만 abilityTriggered 를 낸다 (같은 효과가 이어질 때 이벤트가 쏟아지지 않게) */
function refreshActive(state: RunState, s: Soldier, id: string, sec: number): void {
  const a = abilityState(s, id);
  if (!a) return;
  if (a.activeLeft <= 0) state.events.push({ type: 'abilityTriggered', index: s.index, abilityId: id, x: s.x, y: s.y });
  a.activeLeft = Math.max(a.activeLeft, sec);
}

/** 처치 기록 뒤 호출: 투지, 연쇄 저격, 광란 사격·끊이지 않는 사격(classActs.ts). e 는 처치된 적 */
export function onSoldierKill(state: RunState, s: Soldier, e?: Enemy): void {
  const fx = state.balance.abilityFx;
  if (s.state === 'active') {
    if (e && hasAbility(s, 'assault_grit') && s.hp < s.maxHp && distSq(s.x, s.y, e.x, e.y) <= fx.grit.radius * fx.grit.radius) {
      const healed = cellsOn(state) ? gritKill(state, s) : healSoldier(state, s, fx.grit.heal) >= 0;
      if (healed) state.events.push({ type: 'abilityTriggered', index: s.index, abilityId: 'assault_grit', x: s.x, y: s.y });
    }
    onActKill(state, s);
  }
  onGeneKill(state, s);
  if (hasAbility(s, 'sniper_chain_shot') && s.state === 'active' && s.fx.chainCount < fx.chain.max) {
    s.fx.chainPending += 1;
    s.fx.chainCount += 1;
  }
}

/** 쓰러진(업힌) 대원을 일으킨다: 재기·생명선 */
export function reviveSoldier(state: RunState, d: Soldier, hp: number): void {
  if (d.mech?.lost) return; // 슈트에서 빼낸 대원은 이번 작전에 다시 싸우지 못한다
  if (d.state === 'carried') {
    const c = state.squad[d.carriedBy];
    if (c) c.carrying = -1;
  }
  d.carriedBy = -1;
  d.state = 'active';
  d.hp = Math.max(1, Math.min(d.maxHp, Math.round(hp)));
  d.stabilized = false;
  d.fx.downedHeal = 0;
  d.invuln = Math.max(d.invuln, state.balance.abilityFx.rally.invuln);
  state.events.push({ type: 'soldierRevived', index: d.index, x: d.x, y: d.y });
}

/** 활동 대원 HP 합 / 최대 합 (07 10절 squadHpLow). 활동 대원이 없으면 0 */
export function squadHpFrac(state: RunState): number {
  let hp = 0;
  let max = 0;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    hp += s.hp;
    max += s.maxHp;
  }
  return max > 0 ? hp / max : 0;
}

/** 대원 사거리 (주무기) */
export function weaponRange(state: RunState, s: Soldier): number {
  return squadGunStats(state.balance, s.gun).range * s.mods.rangeMul;
}

function countEnemies(state: RunState, x: number, y: number, r: number, filter?: (e: Enemy) => boolean): number {
  state.hash.query(x, y, r, SCRATCH, state.balance.boss.radius);
  let n = 0;
  for (const e of SCRATCH) {
    if (!e.alive || e.suppressed) continue;
    const rr = r + e.radius;
    if (distSq(x, y, e.x, e.y) > rr * rr) continue;
    if (!filter || filter(e)) n++;
  }
  return n;
}

/** 가장 가까운 적 (반경 안, 제압된 대상 제외). 동률이면 id 가 작은 적 */
function nearestWithin(state: RunState, x: number, y: number, r: number, filter?: (e: Enemy) => boolean): Enemy | null {
  state.hash.query(x, y, r, SCRATCH, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (const e of SCRATCH) {
    if (!e.alive || e.suppressed || (filter && !filter(e))) continue;
    const rr = r + e.radius;
    const d = distSq(x, y, e.x, e.y);
    if (d > rr * rr) continue;
    if (d < bestSq || (d === bestSq && best !== null && e.id < best.id)) {
      best = e;
      bestSq = d;
    }
  }
  return best;
}

/** 엘리트·지휘 개체·보스 (07 eliteInRange) */
export function isHighValue(e: Enemy): boolean {
  return e.kind === 'boss' || e.elite !== null || e.captureHp > 0 || e.variant === 'elite';
}

/**
 * 엄호 경계 표적 (결정 54): 활동 중인 아무 대원(자기 포함) 반경 enemyCloseRadius 안에 붙은 적 가운데
 * 그 대원에게 가장 가까운 적. 저격병 사거리 밖이면 뺀다. 동률이면 대원 순서가 앞선 쪽, 같은 대원이면 id 가 작은 적
 */
export function closeGuardTarget(state: RunState, s: Soldier, skip: readonly number[] = []): Enemy | null {
  const r = state.balance.abilityFx.enemyCloseRadius;
  const reach = weaponRange(state, s);
  const inReach = (e: Enemy): boolean => !skip.includes(e.id) && distSq(s.x, s.y, e.x, e.y) <= reach * reach;
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (const o of state.squad) {
    if (o.state !== 'active') continue;
    const e = nearestWithin(state, o.x, o.y, r, inReach);
    if (!e) continue;
    const d = distSq(o.x, o.y, e.x, e.y);
    if (d < bestSq) {
      best = e;
      bestSq = d;
    }
  }
  return best;
}

/** 명중 효과: 발 묶기, 경직탄 정지. 적이 살아 있을 때 탄 명중 직후 부른다 */
export function onProjectileHit(state: RunState, owner: number, e: Enemy, kind: string): void {
  const s = state.squad[owner];
  if (!s || !e.alive) return;
  onOrderHit(state, s, e); // 돌격 앞으로 (18 문서)
  const fx = state.balance.abilityFx;
  if (kind === 'mg' && hasAbility(s, 'heavy_lockdown')) {
    const { hits, sec } = state.balance.acts.lockdown;
    const m = enemyFx(e);
    m.lockHits = (m.lockHits ?? 0) + 1;
    if (m.lockHits >= hits) {
      m.lockHits = 0;
      if (stunEnemy(state, e, sec)) classFx(state, s, 'lock', e, e.radius, { sec, enemy: e.id });
    }
  }
  if (kind === 'sniperRifle' && e.kind !== 'boss' && hasAbility(s, 'sniper_stagger')) enemyFx(e).stunLeft = fx.stagger.sec;
}

/** 경직탄 (18 문서 1.1): 저격 탄이 처음 맞은 자리 둘레의 적도 멈춘다. 맞은 적 hit 은 onProjectileHit 이 더 길게 멈춘다 */
export function staggerAround(state: RunState, owner: number, hit: Enemy): void {
  const s = state.squad[owner];
  if (!s || !hasAbility(s, 'sniper_stagger')) return;
  const fx = state.balance.abilityFx.stagger;
  const radius = fx.radius + (mastered(s, 'sniper', 1, 2) ? MASTERY_FX.overwatch.staggerRadius : 0);
  let stopped = hit.alive && hit.kind !== 'boss';
  state.hash.query(hit.x, hit.y, radius, SCRATCH, state.balance.boss.radius);
  for (const e of SCRATCH) {
    if (e === hit || distSq(hit.x, hit.y, e.x, e.y) > (radius + e.radius) ** 2) continue;
    if (stunEnemy(state, e, fx.aroundSec)) stopped = true;
  }
  if (stopped) classFx(state, s, 'stagger', hit, radius, { sec: fx.aroundSec });
}

/** 가속 사격 (결정 54): 기관총을 쉬지 않고 쏘면 sustain 이 rampSec 에 걸쳐 1까지 오른다. 장전·쉼(graceSec)이면 0 */
export function updateSpinUp(state: RunState, s: Soldier, dt: number, firing: boolean): void {
  if (!hasAbility(s, 'heavy_spin_up')) return;
  const fx = state.balance.abilityFx.spinUp;
  const before = s.fx.sustain ?? 0;
  const recent = firing || (state.tick - s.firedTick) * state.balance.run.fixedDt <= fx.graceSec;
  s.fx.sustain = s.reloading || !recent ? 0 : Math.min(1, before + dt / fx.rampSec);
  const a = abilityState(s, 'heavy_spin_up');
  if (a) a.stacks = Math.floor(s.fx.sustain * 3);
  if (before < 1 && s.fx.sustain >= 1) state.events.push({ type: 'abilityTriggered', index: s.index, abilityId: 'heavy_spin_up', x: s.x, y: s.y });
}

/** 훑으며 쏘는 능력: 기관총의 탄막, 보병의 집중 사격 */
export function sweepAbility(s: Soldier): 'heavy_suppress' | 'infantry_focus_fire' | null {
  if (s.weapon === 'mg' && hasAbility(s, 'heavy_suppress')) return 'heavy_suppress';
  return hasAbility(s, 'infantry_focus_fire') ? 'infantry_focus_fire' : null;
}

/** 훑기 (18 문서 1.1, 19 문서 2.3): 준비됐고 표적이 있으면 훑기 시작하고, 훑는 동안 가운데 방향이 표적을 천천히 따라간다. 사격 차례마다 부른다 */
export function updateSweep(state: RunState, s: Soldier, target: Enemy, dt: number): void {
  const id = sweepAbility(s);
  const a = id && abilityState(s, id);
  if (!id || !a) return;
  const fx = id === 'heavy_suppress' ? state.balance.abilityFx.suppress : state.balance.acts.focus;
  const toward = Math.atan2(target.y - s.y, target.x - s.x);
  if (a.activeLeft > 0 && s.fx.sweep !== undefined) {
    const off = Math.atan2(Math.sin(toward - s.fx.sweep), Math.cos(toward - s.fx.sweep));
    s.fx.sweep += clamp(off, -fx.turnPerSec * dt, fx.turnPerSec * dt);
  } else if (a.cooldownLeft <= 0) {
    triggerAbility(state, s, id);
    if (hasAbility(s, 'infantry_long_burst') && id === 'infantry_focus_fire') a.activeLeft = state.balance.acts.focus.longSec;
    s.fx.focusExtra = 0;
    s.fx.sweep = toward;
    classFx(state, s, 'sweep', target, weaponRange(state, s), { arc: fx.arc, sec: a.activeLeft });
  }
}

/** 훑는 중이면 지금 총구가 향하는 각도(rad): 가운데에서 한쪽 끝, 반대쪽 끝을 거쳐 돌아온다. 훑지 않으면 null */
export function sweepAngle(state: RunState, s: Soldier): number | null {
  const id = sweepAbility(s);
  const left = id ? (abilityState(s, id)?.activeLeft ?? 0) : 0;
  if (left <= 0 || s.fx.sweep === undefined) return null;
  if (id === 'infantry_focus_fire') {
    const f = state.balance.acts.focus;
    return s.fx.sweep + Math.sin((2 * Math.PI * state.time) / f.period) * f.arc;
  }
  const sec = durationOf('heavy_suppress', 2);
  return s.fx.sweep + Math.sin((2 * Math.PI * (sec - left)) / sec) * state.balance.abilityFx.suppress.arc;
}

/** 훑는 동안의 연사 배율 */
export function sweepRate(state: RunState, s: Soldier): number {
  return sweepAbility(s) === 'heavy_suppress' ? state.balance.abilityFx.suppress.fireRateMul : state.balance.acts.focus.rateMul;
}

/** 시간 흐름: 쿨다운·지속·중첩, 분대 효과, 적 효과 */
function tickTimers(state: RunState, dt: number): void {
  for (const s of state.squad) {
    for (const a of s.abilityStates) {
      if (KIT_ABILITIES.has(a.id)) {
        // 병과 보조 행동은 kitTimer 가 쿨다운이다 (조건을 기다리는 동안 0 = 준비)
        a.cooldownLeft = Math.max(0, s.kitTimer);
        a.cooldownMax = a.id === 'heavy_rocket_launcher' ? rocketInterval(state, s) : healInterval(state, s);
      } else if (a.cooldownLeft > 0) a.cooldownLeft = Math.max(0, a.cooldownLeft - dt);
      if (a.activeLeft > 0) {
        a.activeLeft = Math.max(0, a.activeLeft - dt);
        if (a.activeLeft === 0 && a.stacks !== undefined) a.stacks = 0;
      }
    }
  }
  const f = state.squadFx;
  f.careLeft = Math.max(0, f.careLeft - dt);
  f.hasteLeft = Math.max(0, f.hasteLeft - dt);
  if (f.hasteRest) setHaste(f, [{ left: f.hasteLeft, mul: f.hasteMul }, ...f.hasteRest.map((h) => ({ left: h.left - dt, mul: h.mul }))]);
  if (f.smokes.length > 0) {
    for (const z of f.smokes) z.left -= dt;
    f.smokes = f.smokes.filter((z) => z.left > 0);
  }
  for (const e of state.enemies) {
    const fx = e.fx;
    if (!fx) continue;
    if (fx.slowLeft > 0) fx.slowLeft = Math.max(0, fx.slowLeft - dt);
    if ((fx.mgSlowLeft ?? 0) > 0) fx.mgSlowLeft = Math.max(0, fx.mgSlowLeft! - dt);
    if (fx.corrodeLeft > 0) fx.corrodeLeft = Math.max(0, fx.corrodeLeft - dt);
    if (fx.markLeft > 0) fx.markLeft = Math.max(0, fx.markLeft - dt);
    if ((fx.stunLeft ?? 0) > 0) fx.stunLeft = Math.max(0, fx.stunLeft! - dt);
    if ((fx.jamLeft ?? 0) > 0) fx.jamLeft = Math.max(0, fx.jamLeft! - dt);
    if ((fx.litLeft ?? 0) > 0) fx.litLeft = Math.max(0, fx.litLeft! - dt);
    if ((fx.blindLeft ?? 0) > 0) fx.blindLeft = Math.max(0, fx.blindLeft! - dt);
    if ((fx.dazeLeft ?? 0) > 0) fx.dazeLeft = Math.max(0, fx.dazeLeft! - dt);
    if ((fx.lostLeft ?? 0) > 0) fx.lostLeft = Math.max(0, fx.lostLeft! - dt);
    if ((fx.scanLeft ?? 0) > 0) fx.scanLeft = Math.max(0, fx.scanLeft! - dt);
    if ((fx.mistLeft ?? 0) > 0) fx.mistLeft = Math.max(0, fx.mistLeft! - dt);
    if ((fx.stunRest ?? 0) > 0) fx.stunRest = Math.max(0, fx.stunRest! - dt);
    if ((fx.frostLeft ?? 0) > 0) fx.frostLeft = Math.max(0, fx.frostLeft! - dt);
  }
}

/**
 * 조건 판정과 발동 (무기와 무관한 능력). 판정은 abilityFx.checkEveryTicks 마다, 대원 index 로 엇갈려 한다.
 * 무기 쪽 능력(로켓·회복·강화 사격·근접 경계·연쇄·일제 포격 발사)은 weapons.ts 가 처리한다.
 */
export function updateAbilities(state: RunState, dt: number): void {
  tickTimers(state, dt);
  const fx = state.balance.abilityFx;
  for (const s of state.squad) {
    if (s.state !== 'active' || s.abilityStates.length === 0) continue;
    // 정밀 사수: 준비된 채로 값진 표적을 기다린 시간 (weapons.ts shoot 이 쓴다)
    if (s.targetId >= 0 && cooldownReady(s, 'sniper_marksman')) s.fx.marksmanWait = (s.fx.marksmanWait ?? 0) + dt;
    // 근접 경계는 즉시 응사라 매 틱 본다
    if (s.fx.guardTarget < 0 && cooldownReady(s, 'sniper_close_guard')) {
      const t = closeGuardTarget(state, s);
      if (t) s.fx.guardTarget = t.id;
    }
    if ((state.tick + s.index) % fx.checkEveryTicks !== 0) continue;
    // 전투 자극제: 반경 안 적 3 이상 (07 10절 enemiesNear, 12.10)
    if (cooldownReady(s, 'support_combat_stim') && countEnemies(state, s.x, s.y, fx.enemiesNearRadius) >= fx.enemiesNearCount) {
      triggerAbility(state, s, 'support_combat_stim');
      castWard(state, s); // 체력 칸 규칙: 보호막
    }
    // 일제 포격: 사거리 안 적 80 이상 또는 보스. 분대가 위태로우면 적 25부터
    if (usesLeft(s, 'heavy_barrage') > 0 && s.fx.barrageLeft <= 0) {
      const r = state.balance.classKits.rocket.range;
      const boss = state.boss;
      const bossNear = boss !== null && boss.alive && distSq(s.x, s.y, boss.x, boss.y) <= r * r;
      if (bossNear || countEnemies(state, s.x, s.y, r) >= (squadHpFrac(state) <= fx.barrage.hpBelow ? fx.barrage.lowCount : fx.massEnemiesCount)) {
        triggerAbility(state, s, 'heavy_barrage');
        s.fx.barrageLeft = fx.barrage.rockets;
        s.fx.barrageTimer = 0;
      }
    }
    // 표적 지정: 엘리트·지휘·보스가 사거리 안
    if (cooldownReady(s, 'sniper_mark')) {
      const t = nearestWithin(state, s.x, s.y, weaponRange(state, s), isHighValue);
      if (t) {
        triggerAbility(state, s, 'sniper_mark');
        enemyFx(t).markLeft = durationOf('sniper_mark', 6);
      }
    }
    // 연막: 분대 HP 50% 이하 또는 사거리 안 원거리 적 3 이상 (연막이 깔려 있으면 기다린다)
    if (s.fx.smokeUses > 0 && state.squadFx.smokes.length === 0) {
      const threat =
        squadHpFrac(state) <= fx.smoke.hpBelow || countEnemies(state, s.x, s.y, weaponRange(state, s), (e) => e.ranged !== null || e.rival !== undefined) >= fx.rangedThreatCount;
      if (threat) deploySmoke(state, s);
    }
    // 재기: 반경 안 안정화된 쓰러진 대원
    if (usesLeft(s, 'support_rally') > 0) {
      const r = fx.woundedAllyRadius;
      for (const d of state.squad) {
        if ((d.state !== 'downed' && d.state !== 'carried') || !d.stabilized || d.mech?.lost) continue;
        if (distSq(s.x, s.y, d.x, d.y) > r * r) continue;
        triggerAbility(state, s, 'support_rally');
        reviveSoldier(state, d, cellsOn(state) ? state.balance.hpCells.medic.rallyCells : d.maxHp * fx.rally.hpFrac);
        break;
      }
    }
  }
}

function deploySmoke(state: RunState, s: Soldier): void {
  const fx = state.balance.abilityFx.smoke;
  const duration = durationOf('support_long_smoke', 6);
  const p = state.player;
  s.fx.smokeUses -= 1;
  state.squadFx.smokes.push({ x: p.x, y: p.y, radius: fx.radius, left: duration, reduction: fx.reduction });
  triggerAbility(state, s, 'support_long_smoke');
  mendInSmoke(state, p.x, p.y, fx.radius); // 체력 칸 규칙: 마지막 칸 회복
  state.events.push({ type: 'smokeDeployed', x: p.x, y: p.y, radius: fx.radius, duration });
}
