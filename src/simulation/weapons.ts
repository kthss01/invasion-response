// 아군 공격: 대원별 병과 주무기(소총·산탄총·기관총·저격총) + 병과 보조 행동(로켓·회복),
// 분대 장치(방어 드론 orbit, 충격파 pulse — 분대 중심 기준), 아군 탄 이동·충돌(관통·폭발).
// 조준 흩어짐은 조준 능력치로 정해지고 aimRng 로 굴린다(설계 3.1절).
import { distSq } from '../core/math';
import { farEyeMul, onShotMissed, takeTrackingSpread } from './genes';
import { damageEnemy, scaledDamage } from './combat';
import { mindAimZero } from './controllers';
import { isPackLeader } from './crowdRoles';
import {
  abilityCooldownMul,
  applyCorrode,
  applyMgSlow,
  isHighValue,
  onProjectileHit,
  updateSpinUp,
  inCombatStim,
  applyPinning,
  classFx,
  closeGuardTarget,
  cooldownReady,
  durationOf,
  foundryOn,
  hasAbility,
  healInterval,
  healRadius,
  ownerDamageMul,
  quickenSquad,
  reviveSoldier,
  rocketInterval,
  staggerAround,
  sweepAngle,
  triggerAbility,
  updateSweep,
  sweepRate,
  frenzied,
} from './abilities';
import { backblast, coverTarget, fortified, onExploded, steer } from './classActs';
import { orderAdvancing, orderFreeAmmo, orderPierce, orderSpreadMul, orderTarget } from './commandOrder';
import { supplyCooldownMul, supplyOn, supplyPierce } from './squadSkill';
import { activeCommand } from './squad';
import { mechSpreadMul } from './mech';
import { squadGunStats } from './gunStats';
import { healAllies } from './garrison';
import { nextManualReloads } from './reload';
import type { SquadWeaponStats } from '../content/balance';
import { COMMAND } from '../content/commandOrders';
import { RIVAL_STATS } from '../content/rival';
import { rivalSmokeSpread, shieldBlocks } from './rival/branches';
import type { Enemy, ExplodeSpec, RocketFx, RunState, Soldier } from './state';
import { shieldCooldownMul } from './shield';
import { onShiftPulse, onShiftReloaded, shiftCooldownMul, shiftPierce, shiftReloadMul } from './shift';
import { crowdPassThrough } from './horde';
import { hordePassThrough } from './shiftHorde';
import { crowdSpots, onShiftPulseFired } from './shiftTactics';
import { reliefTarget, reliefThrough } from './bossRelief';
import { blastPush, dazeEnemy, flashBurst, isShoved } from './crowdControl';
import { hitsWall, sees, shove } from './walls';
import { cellsOn, healSoldier, medicCells } from './healthCells';

const scratch: Enemy[] = [];

/** (x, y)에서 사거리 안 가장 가까운 살아 있는 적(보스 포함). 제압된 포획 대상은 제외 */
export function findNearestEnemyFrom(state: RunState, x: number, y: number, range: number): Enemy | null {
  state.hash.query(x, y, range, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = range * range;
  for (const e of scratch) {
    if (!e.alive || e.suppressed) continue;
    const d = distSq(x, y, e.x, e.y);
    // 거리 동률이면 ID 가 작은 적 (해시 순서와 무관하게 결정적)
    if ((d < bestSq || (d === bestSq && (best === null || e.id < best.id))) && sees(state, { x, y }, e)) {
      bestSq = d;
      best = e;
    }
  }
  return best;
}

/** 반경 안(몸이 닿으면 안) 가장 가까운 맞힐 수 있는 적. 동률이면 id 가 작은 적 */
export function nearestTo(state: RunState, x: number, y: number, r: number, filter?: (e: Enemy) => boolean): Enemy | null {
  state.hash.query(x, y, r, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (const e of scratch) {
    if (!e.alive || e.suppressed) continue;
    const d = distSq(x, y, e.x, e.y);
    if (d > (r + e.radius) ** 2 || d > bestSq || (d === bestSq && best !== null && e.id > best.id)) continue;
    if ((filter && !filter(e)) || !sees(state, { x, y }, e)) continue;
    best = e;
    bestSq = d;
  }
  return best;
}

/** 분대 중심 기준 가장 가까운 적 */
export function findNearestEnemy(state: RunState, range: number): Enemy | null {
  return findNearestEnemyFrom(state, state.player.x, state.player.y, range);
}

/** 대원 주무기 발사 수치: 총기(결정 35). 무기 단계·능력 배율은 쓰는 쪽에서 곱한다 */
export function soldierWeapon(state: RunState, s: Soldier): SquadWeaponStats {
  return squadGunStats(state.balance, s.gun);
}

/** 대원 사거리 (무기 단계와 무관, 총기·능력 반영) */
export function weaponRange(state: RunState, s: Soldier): number {
  return soldierWeapon(state, s).range * s.mods.rangeMul;
}

/** 이번 틱에 움직였는가 (이동 중 퍼짐) */
function isMoving(s: Soldier): boolean {
  return s.stillTime <= 0;
}

/** 거치 사격 중인가 (기관총, 12.3): 멈춘 지 delay 초 뒤부터. 거치 사격 능력이면 걸으면서도 거치한 것과 같다 (18 문서 1.1) */
function isBraced(s: Soldier, w: SquadWeaponStats): boolean {
  if (!w.brace) return false;
  return hasAbility(s, 'heavy_braced') || (!isMoving(s) && s.stillTime >= w.brace.delay);
}

function within(s: Soldier, e: Enemy, range: number): boolean {
  return distSq(s.x, s.y, e.x, e.y) < range * range;
}

/**
 * 지휘 개체가 지금 우선 표적인가 (표시층의 조준 표식용).
 * 활동 중이고 업고 있지 않은 '위험한 적 우선' 대원(저격병 기본값) 중 하나라도 사거리 안에 제압 전 지휘 개체가 있으면 그 개체를 돌려준다.
 */
export function capturePriorityTarget(state: RunState): Enemy | null {
  const o = state.objective;
  if (o.kind !== 'capture') return null;
  const t = o.target;
  if (!t || !t.alive || t.suppressed) return null;
  for (const s of state.squad) {
    if (s.state === 'active' && s.carrying < 0 && s.targetPriority === 'dangerous' && within(s, t, weaponRange(state, s))) return t;
  }
  return null;
}

/** 표준 정규분포 표본 (Box-Muller, aimRng) */
function gaussian(state: RunState): number {
  const u1 = Math.max(1e-12, state.aimRng.next());
  const u2 = state.aimRng.next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** 실제 조준 수치: 대원 조준 + 지휘 보너스(분대장이 활동 중일 때, 분대 설계 3.2), 최대 100 */
export function effectiveAim(state: RunState, s: Soldier): number {
  if (mindAimZero(s)) return 0; // 통제체의 정신 교란 (03 3.6.4)
  return Math.min(100, s.aim + (activeCommand(state)?.aim ?? 0));
}

/** 조준에 따른 흩어짐 표준편차(rad): 기본 흩어짐 × (1 − 조준/100) × 능력 배율 */
export function aimSpread(state: RunState, s: Soldier): number {
  const w = soldierWeapon(state, s);
  const heatMul = 1 + (w.heatSpreadMul - 1) * s.heat;
  const aim = effectiveAim(state, s);
  // 이동 중 퍼짐 (12.3): 걸으면서 하는 거치나 엄호 전진 명령이면 늘지 않는다(줄어드는 총은 그대로). 거치 사격이면 줄어든다
  const braced = isBraced(s, w);
  let moveMul = isMoving(s) ? (w.moveSpreadMul ?? 1) : 1;
  if (braced || orderAdvancing(state)) moveMul = Math.min(1, moveMul);
  const braceMul = braced ? w.brace!.spreadMul : 1;
  return w.spread * (1 - aim / 100) * s.mods.spreadMul * heatMul * moveMul * braceMul * mechSpreadMul(state, s) * orderSpreadMul(state) * (fortified(state) ? state.balance.acts.fortress.spreadMul : 1);
}

/** 특별한 사격 한 번에 얹는 값 (탄막, 병과 능력) */
export interface ShotBoost {
  damageMul?: number;
  spreadMul?: number;
  /** 더 뚫는 적 수 */
  pierce?: number;
  /** 표적까지 닿는다: 총의 사거리보다 멀어도 날아가고, 앞을 막는 무리를 맞히며 지나간다 (보스를 겨눈 탄과 같은 규칙, 결정 98) */
  reach?: true;
  /** 표적 대신 쏘는 방향(rad) */
  angle?: number;
  /** 정밀 사수처럼 빗나가지 않고 무리를 지나 표적까지 날아간다 */
  precise?: true;
}

const NO_BOOST: ShotBoost = {};

/** 장전과 발사 간격에 상관없이 한 번 쏜다. 탄을 쓰지 않는다 (분대 스킬과 병과 능력이 쓴다). 쏠 수 없는 대원이면 false */
export function extraShot(state: RunState, s: Soldier, target: Enemy, shot: ShotBoost): boolean {
  if (s.state !== 'active' || s.carrying >= 0 || !target.alive) return false;
  fireAt(state, s, target, shot.precise === true, shot);
  return true;
}

/** 탄 하나의 피해. boost 는 강화 사격·거치처럼 그때그때 붙는 배율 */
function bulletDamage(state: RunState, s: Soldier, boost = 1): number {
  const b = state.balance;
  const fpLevel = Math.max(1, state.weaponLevels.projectile);
  const firepower = b.squad.firepower[Math.min(fpLevel, b.squad.firepower.length) - 1];
  return scaledDamage(state, soldierWeapon(state, s).damage * b.weaponTiers[s.tier].damageMul * firepower * s.mods.damageMul * boost);
}

/**
 * 한 발(산탄이면 한 번에 나가는 알 전부)을 쏜다. 점사·연사 간격은 호출하는 쪽이 정한다.
 * enhanced: 정밀 사수 강화 사격(퍼짐 0, 피해 배율, 무리를 지나 표적까지 날아간다)
 */
function fireAt(state: RunState, s: Soldier, target: Enemy, enhanced = false, shot: ShotBoost = NO_BOOST): void {
  const w = soldierWeapon(state, s);
  const tier = state.balance.weaponTiers[s.tier];
  const m = s.mods;
  const boost = (enhanced ? state.balance.abilityFx.marksman.damageMul : 1) * (isBraced(s, w) ? w.brace!.damageMul : 1) * (shot.damageMul ?? 1);
  const damage = bulletDamage(state, s, boost);
  const range = Math.max(w.range * m.rangeMul, shot.reach ? Math.hypot(target.x - s.x, target.y - s.y) : 0);
  const speed = w.speed * tier.speedMul;
  const base = shot.angle ?? Math.atan2(target.y - s.y, target.x - s.x);
  const pellets = Math.max(1, w.pellets + m.pellets);
  const cone = pellets > 1 ? w.cone * m.coneMul : 0;
  const sigma = enhanced ? 0 : aimSpread(state, s) * takeTrackingSpread(s) * rivalSmokeSpread(state, target) * (shot.spreadMul ?? 1);
  const shots = 1 + m.shots;
  // 치명타 (저격총, 12.9): 조준에 비례한 확률로 이 발사의 탄 피해 ×critMul. 치명 없는 총은 난수를 굴리지 않는다
  let crit = false;
  if (w.critPerAim) {
    crit = state.aimRng.next() < effectiveAim(state, s) * w.critPerAim;
  }
  const through = shot.reach || enhanced || reliefThrough(state, target) || target === orderTarget(state); // 표적 지시의 탄도 무리를 지나간다
  const shotDamage = crit ? damage * (w.critMul ?? 1) : damage;
  const eliteMul = m.eliteDamageMul * (w.highValueDamageMul ?? 1);
  const he = s.weapon === 'mg' && hasAbility(s, 'heavy_he_rounds');
  const ap = hasAbility(s, 'infantry_ap_rounds');
  for (let k = 0; k < shots; k++) {
    for (let i = 0; i < pellets; i++) {
      const fan = pellets > 1 ? -cone / 2 + (cone * i) / (pellets - 1) : 0;
      const a = base + fan + gaussian(state) * sigma;
      const boom = he && (s.fx.heCount = (s.fx.heCount ?? 0) + 1) % state.balance.acts.heRounds.every === 0;
      state.projectiles.push({
        x: s.x,
        y: s.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: w.radius,
        damage: shotDamage,
        travelLeft: range + target.radius,
        alive: true,
        kind: s.weapon,
        tier: s.tier,
        owner: s.index,
        pierceLeft: w.pierce + m.pierce + shiftPierce(state) + orderPierce(state) + supplyPierce(state) + (shot.pierce ?? 0),
        hitIds: [],
        explode: null,
        eliteMul,
        counted: false,
        ...(through ? { through: 0 } : {}),
        ...(crit ? { crit: true } : {}),
        ...(enhanced && s.abilities.includes('sniper_execute') ? { execute: true } : {}),
        ...(enhanced ? { enhanced } : {}),
        ...(shots > 1 ? { lane: k % 2 === 0 ? -1 : 1 } : {}),
        ...(w.pierceFalloff ? { falloff: w.pierceFalloff } : {}),
        ...(w.hitSlow ? { hitSlow: w.hitSlow } : {}),
        ...(w.hitPush ? { hitPush: w.hitPush } : {}),
        ...(boom ? { he: true as const } : {}),
        ...(ap ? { act: 'ap' as const } : {}),
      });
      s.shotsFired += 1;
    }
  }
  s.firedTick = state.tick;
  if (shot.angle === undefined) face(s, target);
  else {
    s.faceX = Math.cos(shot.angle);
    s.faceY = Math.sin(shot.angle);
  }
  // 예광탄 (기관총, 12.8): tracerEvery 번째 탄마다 표시층이 밝은 선을 그린다
  const tracer = w.tracerEvery ? s.shotsFired % w.tracerEvery === 0 : false;
  state.events.push({ type: 'soldierFired', index: s.index, x: s.x, y: s.y, dirX: s.faceX, dirY: s.faceY, kind: s.weapon, ...(tracer ? { tracer } : {}) });
}

/** 기관총 예열 연사 배율 (12.8): from → to (예열 없는 총은 1) */
export function spinRateMul(w: SquadWeaponStats, s: Soldier): number {
  return w.spinUp ? w.spinUp.from + (w.spinUp.to - w.spinUp.from) * s.spin : 1;
}

/** 보스 말고 반경 안에 있는 가장 가까운 적 (근접 위협) */
function nearestCrowdWithin(state: RunState, s: Soldier, radius: number): Enemy | null {
  state.hash.query(s.x, s.y, radius, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (const e of scratch) {
    if (!e.alive || e.kind === 'boss') continue;
    const rr = radius + e.radius;
    const d = distSq(s.x, s.y, e.x, e.y);
    if (d > rr * rr) continue;
    if ((d < bestSq || (d === bestSq && best !== null && e.id < best.id)) && sees(state, s, e)) {
      bestSq = d;
      best = e;
    }
  }
  return best;
}

/** 보스 우선 조준으로 지금 이 대원이 겨눌 보스 (없으면 null). squad.bossPriority 주석 참고 */
function bossPriorityTarget(state: RunState, s: Soldier, range: number): Enemy | null {
  const q = state.balance.squad;
  const boss = state.boss;
  if (!q.bossPriority || !boss || !boss.alive || !within(s, boss, range) || !sees(state, s, boss)) return null;
  if (s.classId === 'heavy' || s.classId === 'rocketeer') return boss; // 기관총병과 로켓병은 항상
  return nearestCrowdWithin(state, s, q.bossCloseThreatRadius) ? null : boss; // 근접 위협이 있으면 그쪽 먼저
}

/** 표적 후보 (사거리 안, 살아 있고 제압되지 않은 적). 공유 scratch 를 쓰지 않는다 (밀집 판정이 다시 조회한다) */
const candidates: Enemy[] = [];

/** 위험한 적 점수 (12.6): 지휘 개체·포획 대상 > 보스 > 정예 > 원거리 > 나머지 */
function dangerScore(state: RunState, e: Enemy): number {
  const o = state.objective;
  if (e.commander || (o.kind === 'capture' && o.target === e)) return 4;
  if (e.kind === 'boss') return 3;
  if (e.variant === 'elite' || isPackLeader(e) || e.role === 'repair_drone' || e.role === 'controller' || e.role === 'trooper' || e.role === 'breaker') return 2; // 무리장·보수 드론은 정예와 같은 칸 (03 3.6.4)
  if (e.rival) return RIVAL_STATS[e.rival.branch].threat; // 응급수·관측 사수를 먼저
  return e.ranged ? 1 : 0;
}

/** 밀집 점수: 반경 안 다른 적 수 */
function clusterScore(state: RunState, e: Enemy): number {
  const r = state.balance.squad.clusterRadius;
  state.hash.query(e.x, e.y, r, scratch, state.balance.boss.radius);
  let n = 0;
  for (const o of scratch) if (o !== e && o.alive && !o.suppressed && distSq(e.x, e.y, o.x, o.y) <= r * r) n++;
  return n;
}

/**
 * 우선순위 표적 (12.6). 점수가 가장 높은 적, 같으면 가까운 적, 같으면 id 가 작은 적.
 * 가장 가까운 적은 점수가 없어 null (보스 우선 → 가장 가까운 적으로 넘어간다). 위험한 적·원거리 적은 점수 0 만 있으면 null.
 */
function priorityTarget(state: RunState, s: Soldier, range: number): Enemy | null {
  const p = s.targetPriority;
  if (p === 'nearest') return null;
  state.hash.query(s.x, s.y, range, scratch, state.balance.boss.radius);
  candidates.length = 0;
  const rangeSq = range * range;
  for (const e of scratch) if (e.alive && !e.suppressed && distSq(s.x, s.y, e.x, e.y) < rangeSq && sees(state, s, e)) candidates.push(e);
  if (candidates.length === 0) return null;
  // 밀집 지역은 가까운 후보 일부만 본다 (성능)
  if (p === 'cluster') {
    candidates.sort((a, b) => distSq(s.x, s.y, a.x, a.y) - distSq(s.x, s.y, b.x, b.y) || a.id - b.id);
    candidates.length = Math.min(candidates.length, state.balance.squad.clusterCandidates);
  }
  let best: Enemy | null = null;
  let bestScore = -Infinity;
  let bestSq = Infinity;
  for (const e of candidates) {
    let score: number;
    if (p === 'dangerous') score = dangerScore(state, e);
    else if (p === 'ranged') score = e.ranged || e.rival ? 1 : 0;
    else if (p === 'tough') score = e.maxHp;
    else if (p === 'finisher') score = -e.hp;
    else score = clusterScore(state, e);
    const d = distSq(s.x, s.y, e.x, e.y);
    if (score > bestScore || (score === bestScore && (d < bestSq || (d === bestSq && best !== null && e.id < best.id)))) {
      bestScore = score;
      bestSq = d;
      best = e;
    }
  }
  if ((p === 'dangerous' || p === 'ranged') && bestScore <= 0) return null;
  return best;
}

/** 정밀 사수가 아껴 둔 한 발의 값어치 (18 문서 1.1): 지휘 개체 > 보스 > 정예 > 단단한 적(보통 사격 plain 을 맞고도 서 있을 적). 0 이면 그런 표적이 아니다 */
function prizeRank(state: RunState, e: Enemy, plain: number): number {
  const danger = dangerScore(state, e);
  if (danger >= 2 || isHighValue(e)) return Math.max(2, danger);
  return e.hp > plain ? 1 : 0;
}

/** 보통 사격 한 번의 피해 (쌍발이면 두 발) */
function plainShot(state: RunState, s: Soldier): number {
  return bulletDamage(state, s) * (1 + s.mods.shots);
}

/** 정밀 사수가 준비됐을 때 먼저 노릴 표적. 값어치가 같으면 겨누던 적을 지키고(조준이 끊기지 않게), 아니면 체력이 많은 적, id 가 작은 적 */
function precisionTarget(state: RunState, s: Soldier, range: number): Enemy | null {
  if (!cooldownReady(s, 'sniper_marksman')) return null;
  const plain = plainShot(state, s);
  state.hash.query(s.x, s.y, range, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestRank = 1;
  for (const e of scratch) {
    if (!e.alive || e.suppressed || !within(s, e, range)) continue;
    const rank = prizeRank(state, e, plain);
    if (rank < bestRank) continue;
    if (best && rank === bestRank && (best.id === s.targetId || (e.id !== s.targetId && (e.hp < best.hp || (e.hp === best.hp && e.id > best.id))))) continue;
    if (!sees(state, s, e)) continue;
    best = e;
    bestRank = rank;
  }
  return best;
}

/**
 * 새 표적 고르기 (12.6):
 * 0) 저격 장교의 표적 지시가 걸려 있으면 그 표적 (commandOrder.ts).
 * 0) 사선 엄호 중이면 지키는 동료 곁의 적 (classActs.ts).
 * 0) 뱀서 전환의 보스전이면 분대 일부는 보스부터 (bossRelief.ts).
 * 0) 정밀 사수가 준비됐으면 값진 표적부터. 8초에 한 발이라 근접 위협보다 앞선다.
 * 1) 안전 규칙: 근접 위협 반경(squad.bossCloseThreatRadius) 안에 보스 아닌 적이 있으면 가장 가까운 적.
 * 2) 대원 표적 우선순위.
 * 3) 보스 우선 조준(사거리 안 보스) → 가장 가까운 적.
 * 예전 규칙(보스 우선 조준, 저격병 지휘 개체·보스·원거리 우선)은 병과 기본 우선순위로 흡수됐다(가장 가까운 적 = 예전 신병·돌격·지원 동작).
 */
function chooseTarget(state: RunState, s: Soldier, range: number): Enemy | null {
  const q = state.balance.squad;
  const ordered = orderTarget(state);
  if (ordered && within(s, ordered, range) && sees(state, s, ordered)) return ordered;
  const guarded = coverTarget(state, s, range); // 사선 엄호: 맞은 동료 곁의 적부터
  if (guarded) return guarded;
  const lead = reliefTarget(state, s); // 적 떼 속의 보스전: 분대 일부는 무리가 붙어도 보스를 쏜다 (결정 98)
  if (lead && within(s, lead, range) && sees(state, s, lead)) return lead;
  const prize = precisionTarget(state, s, range);
  if (prize) return prize;
  if (nearestCrowdWithin(state, s, q.bossCloseThreatRadius)) return findNearestEnemyFrom(state, s.x, s.y, range);
  const t = priorityTarget(state, s, range);
  if (t) return t;
  const boss = state.boss;
  if (q.bossPriority && boss && boss.alive && within(s, boss, range) && sees(state, s, boss)) return boss;
  return findNearestEnemyFrom(state, s.x, s.y, range);
}

/** 지금 겨누는 적 (표적 id 로 찾는다. 캐시는 표시용 참조일 뿐 결정성에 영향이 없다) */
const targetRef = new WeakMap<Soldier, Enemy>();
function currentTarget(state: RunState, s: Soldier): Enemy | null {
  if (s.targetId < 0) return null;
  let e = targetRef.get(s);
  if (!e || e.id !== s.targetId) {
    e = state.enemies.find((x) => x.id === s.targetId) ?? (state.boss && state.boss.id === s.targetId ? state.boss : undefined);
    if (e) targetRef.set(s, e);
  }
  return e ?? null;
}

/**
 * 표적: retargetInterval(0.25초)마다 다시 고른다(잦은 전환 방지, 12.6). 그 사이 표적이 죽거나 제압되거나 사거리를 벗어나면 바로 다시 고른다.
 */
function pickTarget(state: RunState, s: Soldier): Enemy | null {
  const range = weaponRange(state, s);
  if (s.retargetLeft > 0) {
    const cur = currentTarget(state, s);
    if (cur && cur.alive && !cur.suppressed && within(s, cur, range) && sees(state, s, cur)) return cur;
  }
  const t = chooseTarget(state, s, range);
  s.targetId = t ? t.id : -1;
  if (t) targetRef.set(s, t);
  s.retargetLeft = state.balance.squad.retargetInterval;
  return t;
}

function startReload(state: RunState, s: Soldier): void {
  const w = soldierWeapon(state, s);
  s.reloading = true;
  if (s.weapon === 'mg' && hasAbility(s, 'heavy_ammo_belt')) {
    // 탄띠 급탄: 두 번에 한 번은 새 탄띠를 이어 걸고 멈추지 않는다
    s.fx.beltUsed = !s.fx.beltUsed;
    if (s.fx.beltUsed) {
      s.ammo = s.magazine;
      s.reloadQueued = false;
      triggerAbility(state, s, 'heavy_ammo_belt');
      classFx(state, s, 'belt', s);
      return;
    }
  }
  s.reloadManual = s.reloadQueued; // 명령을 받은 대원이면 직접 장전 (결정 73)
  s.reloadQueued = false;
  s.burstLeft = 0;
  s.spin = 0; // 탄띠 교체: 예열을 처음부터
  s.reloadLeft = w.reloadTime * reloadMul(state, s);
  s.reloadTime = s.reloadLeft;
  const total = w.reloadPerRound ? s.reloadLeft * (s.magazine - s.ammo) : s.reloadLeft;
  state.events.push({ type: 'soldierReload', index: s.index, x: s.x, y: s.y, kind: s.weapon, duration: total, perShell: w.reloadPerRound, manual: s.reloadManual });
}

/** 장전 시간 배율: 대원 능력·장비 × 전투 자극제(12.10) */
function reloadMul(state: RunState, s: Soldier): number {
  let mul = s.mods.reloadMul * shiftReloadMul(state);
  if (s.reloadManual && s.ammo > 0) mul *= state.balance.squad.manualReload.timeMul; // 약실에 한 발이 남은 직접 장전
  if (inCombatStim(state, s)) mul *= state.balance.abilityFx.combatStim.reloadMul;
  if (orderAdvancing(state)) mul *= COMMAND.advance.reloadMul; // 엄호 전진 (지휘 명령)
  return mul;
}

/** 장전 진행. 끝나면 탄창을 채운다(한 발씩이면 한 발). 기관총은 장전하면 가열도 식는다. */
function updateReload(state: RunState, s: Soldier, dt: number): void {
  const w = soldierWeapon(state, s);
  s.reloadLeft -= dt;
  if (s.reloadLeft > 0) return;
  if (w.reloadPerRound) {
    s.ammo = Math.min(s.magazine, s.ammo + 1);
    if (s.ammo < s.magazine) {
      s.reloadTime = w.reloadTime * reloadMul(state, s);
      s.reloadLeft += s.reloadTime;
      return;
    }
  } else s.ammo = s.magazine;
  s.reloading = false;
  s.reloadLeft = 0;
  onShiftReloaded(state, s);
  if (w.heatTime > 0) s.heat = 0;
}

/** 다른 활동 대원이 장전 중인가 (엄호 규칙) */
function someoneElseReloading(state: RunState, s: Soldier): boolean {
  for (const o of state.squad) if (o !== s && o.state === 'active' && o.reloading) return true;
  return false;
}

/** 두 표적: 겨눈 적 말고 가장 가까운 다른 적에게도 한 발 */
function twinShot(state: RunState, s: Soldier, t: Enemy): void {
  const other = nearestTo(state, s.x, s.y, weaponRange(state, s), (e) => e !== t);
  if (!other) return;
  const front = [s.faceX, s.faceY];
  fireAt(state, s, other, false, { damageMul: state.balance.acts.twinTarget.damageMul });
  [s.faceX, s.faceY] = front;
}

/**
 * 한 발 쏘고 탄을 쓴다. 정밀 사수가 준비됐고 값진 표적이면 이 발이 강화 사격이다. 그런 표적이 없으면 waitSec 뒤 아무 표적에나 쓴다.
 * 훑는 동안(탄막, 집중 사격)과 광란 사격 중에는 탄을 쓰지 않는다. 일반 사격은 연쇄 저격 수를 되돌린다
 */
function shoot(state: RunState, s: Soldier, t: Enemy): void {
  const waited = (s.fx.marksmanWait ?? 0) >= state.balance.abilityFx.marksman.waitSec;
  const enhanced = cooldownReady(s, 'sniper_marksman') && (waited || prizeRank(state, t, plainShot(state, s)) > 0);
  if (enhanced) {
    triggerAbility(state, s, 'sniper_marksman');
    s.fx.marksmanWait = 0;
    classFx(state, s, 'precision', t, t.radius, { enemy: t.id });
  }
  const sweep = sweepAngle(state, s);
  fireAt(state, s, t, enhanced, sweep === null ? NO_BOOST : { angle: sweep });
  if (sweep !== null && s.weapon === 'mg' && hasAbility(s, 'heavy_twin_sweep')) {
    const front = [s.faceX, s.faceY];
    fireAt(state, s, t, false, { angle: sweep + Math.PI }); // 겹탄막: 등 뒤로도
    [s.faceX, s.faceY] = front;
  }
  if (hasAbility(s, 'infantry_twin_target')) twinShot(state, s, t);
  if (sweep === null && !orderFreeAmmo(state) && !supplyOn(state) && !frenzied(s)) s.ammo -= 1;
  s.fx.chainCount = 0;
}

/**
 * 대원별 주무기 (설계 3.4 사격, 3.5 장전). 업고 있는 대원과 쓰러진 대원은 쏘지 않는다(점사·장전도 끊긴다).
 * - 점사: 방아쇠마다 burst 발을 burstInterval 간격으로. 과열: 쏘는 동안 heat 가 오르고 쉬면 두 배 빠르게 식는다.
 * - 장전: 탄창이 비면 자동 장전. 표적이 없고 탄이 절반 아래면 미리 장전(전술 장전). 교전 중에도 30% 아래면
 *   일찍 장전하지만, 다른 대원이 장전 중이면 미루고 마지막 탄까지 쏜다(엄호 규칙). 한 발씩 장전하는 무기는
 *   일찍 장전하지 않고, 장전 도중 표적이 있으면 들어간 만큼 바로 쏜다. 장전 중에도 조준 방향은 표적을 따라간다.
 */
function updateSoldierWeapons(state: RunState, dt: number): void {
  const b = state.balance;
  const q = b.squad;
  for (const s of nextManualReloads(state)) startReload(state, s); // 직접 장전 순번 (결정 73)
  for (const s of state.squad) {
    const w = soldierWeapon(state, s);
    // 멈춰 선 시간 (이동 중 퍼짐·거치 사격, 12.3)
    const moved = distSq(s.x, s.y, s.lastX, s.lastY) > 0.01;
    s.stillTime = moved ? 0 : s.stillTime + dt;
    s.lastX = s.x;
    s.lastY = s.y;
    s.retargetLeft -= dt;
    // 소형 장비를 쓰는 동안(itemBusy)도 쏘지 않는다 (분대 설계 12.4)
    if (s.state !== 'active' || s.carrying >= 0 || s.itemBusy > 0) {
      s.burstLeft = 0;
      if (w.heatTime > 0) s.heat = Math.max(0, s.heat - (dt * 2) / w.heatTime);
      continue; // 장전도 멈춘다 (손이 비어 있지 않다)
    }
    s.fireTimer -= dt;
    let firedNow = false;
    if (s.reloading) {
      const t = pickTarget(state, s);
      if (t) face(s, t);
      // 한 발씩 장전: 표적이 있고 들어간 탄이 있으면 장전을 멈추고 쏜다
      // (직접 장전은 적이 가까이 붙었을 때만 멈춘다: 멀리 적이 보일 때마다 끊기면 명령이 소용없다)
      if (w.reloadPerRound && t && s.ammo > 0 && s.fireTimer <= 0 && (!s.reloadManual || within(s, t, q.manualReload.breakRadius))) {
        s.reloading = false;
        s.reloadLeft = 0;
      } else {
        updateReload(state, s, dt);
        if (s.fireTimer < 0) s.fireTimer = 0;
        if (w.heatTime > 0) s.heat = Math.max(0, s.heat - (dt * 2) / w.heatTime);
        continue;
      }
    }
    // 점사 이어 쏘기 (표적이 사라지거나 탄이 떨어지면 남은 발은 버린다)
    if (s.burstLeft > 0) {
      s.burstTimer -= dt;
      if (s.burstTimer <= 0) {
        const t = s.ammo > 0 ? pickTarget(state, s) : null;
        if (t) {
          shoot(state, s, t);
          firedNow = true;
          s.burstLeft -= 1;
          s.burstTimer += w.burstInterval;
        } else s.burstLeft = 0;
      }
    }
    const target = s.burstLeft === 0 ? pickTarget(state, s) : null;
    if (target && s.ammo > 0) updateSweep(state, s, target, dt);
    const sweeping = sweepAngle(state, s) !== null;
    if (s.burstLeft === 0 && !sweeping) {
      const ratio = s.ammo / s.magazine;
      if (s.ammo <= 0) startReload(state, s);
      else if (!target && ratio < q.tacticalReloadBelow) startReload(state, s);
      // 한 발씩 넣는 총은 일찍 장전하지 않고 들어간 만큼 쏜다: 장전을 끊자마자 다시 장전해 한 발도 못 쏘고 멈추던 문제 (결정 97)
      else if (target && !w.reloadPerRound && ratio < q.coverReloadBelow && s.fireTimer <= 0 && !someoneElseReloading(state, s)) startReload(state, s);
    }
    // 조준 사격 (12.5): 새 표적이면 aimTime 동안 겨눈 뒤 쏜다
    if (target && w.aimTime && target.id !== s.aimTargetId) {
      s.aimTargetId = target.id;
      s.aimLeft = w.aimTime;
    } else if (s.aimLeft > 0) s.aimLeft -= dt;
    if (target && s.aimLeft > 0) face(s, target); // 조준 중에도 표적을 본다
    if (!s.reloading && s.fireTimer <= 0 && s.burstLeft === 0 && !(target && s.aimLeft > 0)) {
      if (!target) s.fireTimer = 0; // 적이 들어오면 즉시 발사
      else {
        shoot(state, s, target);
        firedNow = true;
        s.burstLeft = Math.min(w.burst, s.ammo + 1) - 1;
        s.burstTimer = w.burstInterval;
        // 기관총: 예열 배율, 거치하지 않고 걸으며 쏘면 moveRateMul (12.8), 탄막과 집중 사격
        const rate = spinRateMul(w, s) * (isMoving(s) && !isBraced(s, w) ? (w.moveRateMul ?? 1) : 1) * (sweeping ? sweepRate(state, s) : 1);
        s.fireTimer += (w.cooldown * b.weaponTiers[s.tier].cooldownMul * s.mods.cooldownMul * abilityCooldownMul(state, s) * shiftCooldownMul(state, s) * shieldCooldownMul(state, s) * supplyCooldownMul(state)) / rate;
        if (s.fireTimer < 0) s.fireTimer = 0;
      }
    }
    if (s.fireTimer < 0) s.fireTimer = 0;
    if (w.heatTime > 0) {
      // 연사 중(발사 간격 안에 다시 쏜 상태)이면 달아오르고, 쉬면 식는다
      const firing = firedNow || state.tick - s.firedTick <= Math.ceil(w.cooldown / dt) + 1;
      const rise = foundryOn(state, 'foundry:heavy-barrel') ? state.balance.foundrySim.mgHeatRiseMul : 1; // 개량 공방 냉각 총열
      s.heat = firing ? Math.min(1, s.heat + (dt * rise) / w.heatTime) : Math.max(0, s.heat - (dt * 2) / w.heatTime);
    }
    if (s.weapon === 'mg') updateSpinUp(state, s, dt, firedNow); // 가속 사격 (결정 54)
    if (w.spinUp) {
      // 예열: 쏘는 동안(발사 간격 두 배 안에 다시 쏨) 오르고, 쉬면 두 배 빠르게 식는다
      const firing = firedNow || state.tick - s.firedTick <= Math.ceil((w.cooldown * 2) / dt) + 1;
      if (s.reloading) s.spin = 0;
      else s.spin = firing ? Math.min(1, s.spin + dt / w.spinUp.time) : Math.max(0, s.spin - (dt * 2) / w.spinUp.time);
    }
  }
}

function face(s: Soldier, t: Enemy): void {
  const len = Math.hypot(t.x - s.x, t.y - s.y) || 1;
  s.faceX = (t.x - s.x) / len;
  s.faceY = (t.y - s.y) / len;
}

/** 반경 radius 안에 적이 minCount 이상 모인 지점(그 중심 적). 사거리·최소 거리 안 후보 앞쪽 일부만 본다(성능) */
export function bestCluster(state: RunState, s: { x: number; y: number }, range: number, minDistance: number, radius: number, minCount: number): Enemy | null {
  const near = state.hash.query(s.x, s.y, range, [], state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestCount = minCount - 1;
  const minSq = minDistance * minDistance;
  const rangeSq = range * range;
  const limit = Math.min(near.length, 24);
  for (let i = 0; i < limit; i++) {
    const c = near[i];
    if (!c.alive || c.suppressed) continue;
    const dc = distSq(s.x, s.y, c.x, c.y);
    if (dc < minSq || dc > rangeSq || !sees(state, s, c)) continue;
    let n = 0;
    for (const o of near) if (o.alive && !o.suppressed && distSq(c.x, c.y, o.x, o.y) <= radius * radius) n++;
    if (n > bestCount) {
      bestCount = n;
      best = c;
    }
  }
  return best;
}

/** 로켓 표적: 보스 우선(최소 거리 밖) → 밀집 지점(07 조건 cluster) */
function rocketTarget(state: RunState, s: Soldier): Enemy | null {
  const r = state.balance.classKits.rocket;
  const boss = bossPriorityTarget(state, s, r.range);
  if (boss && distSq(s.x, s.y, boss.x, boss.y) >= r.minDistance * r.minDistance) return boss;
  return bestCluster(state, s, r.range, r.minDistance, r.radius * s.mods.rocketRadiusMul, r.minCluster);
}

/** 예비 로켓 (18 문서 1.1): 첫 폭발 밖에서 적이 가장 몰린 자리. 밀집 지점이라 할 만한 곳이 없으면 null */
function nextRocketSpot(state: RunState, s: Soldier, first: Enemy, radius: number): { x: number; y: number } | null {
  const r = state.balance.classKits.rocket;
  const outside = (o: { x: number; y: number }): boolean => distSq(first.x, first.y, o.x, o.y) > radius * radius;
  for (const p of crowdSpots(state, 4, r.range, radius)) {
    const d = Math.sqrt(distSq(s.x, s.y, p.x, p.y));
    if (!outside(p) || d < r.minDistance || d > r.range || !sees(state, s, p)) continue;
    state.hash.query(p.x, p.y, radius, scratch, state.balance.boss.radius);
    let n = 0;
    for (const e of scratch) if (e.alive && !e.suppressed && outside(e) && distSq(p.x, p.y, e.x, e.y) <= radius * radius) n++;
    if (n >= r.minCluster) return p;
  }
  return null;
}

/** 로켓 n 발 발사: 두 번째부터는 다음 밀집 지점으로, 그런 곳이 없으면 나란히(부채꼴). 부식·충격·불길 능력을 폭발에 싣는다 */
function launchRockets(state: RunState, s: Soldier, target: Enemy, n: number): void {
  const r = state.balance.classKits.rocket;
  const fx: RocketFx = {
    corrode: hasAbility(s, 'heavy_corrode'),
    push: hasAbility(s, 'heavy_shockwave') ? state.balance.abilityFx.shockwave.push : 0,
    fire: hasAbility(s, 'heavy_firestorm'),
  };
  const { tandem } = state.balance.acts;
  const radius = r.radius * s.mods.rocketRadiusMul;
  const next = n > 1 ? nextRocketSpot(state, s, target, radius) : null;
  if (next) classFx(state, s, 'nextRocket', next, radius);
  for (let i = 0; i < n; i++) {
    const at = next && i > 0 ? next : target;
    const a = Math.atan2(at.y - s.y, at.x - s.x) + (next ? 0 : (i - (n - 1) / 2) * 0.18);
    state.projectiles.push({
      x: s.x,
      y: s.y,
      vx: Math.cos(a) * r.speed,
      vy: Math.sin(a) * r.speed,
      radius: 6,
      damage: 0,
      travelLeft: Math.sqrt(distSq(s.x, s.y, at.x, at.y)), // 겨냥한 지점에서 터진다 (먼저 닿으면 그 자리에서)
      alive: true,
      kind: 'rocket',
      tier: s.tier,
      owner: s.index,
      pierceLeft: 0,
      hitIds: [],
      explode: {
        radius,
        damage: scaledDamage(state, r.damage * state.balance.weaponTiers[s.tier].damageMul),
        ...(fx.corrode || fx.push > 0 || fx.fire ? { rocket: fx } : {}),
        ...(hasAbility(s, 'rocketeer_tandem') ? { again: { delay: tandem.delay, mul: tandem.mul } } : {}),
      },
      eliteMul: 1,
      counted: false,
    });
  }
  face(s, target);
  backblast(state, s, target);
  // 발사 1회(일제 발사 n 발 묶음)마다 한 번: 발사음·후폭풍 연기. 능력 유무와 관계없이 모든 로켓 발사
  state.events.push({ type: 'soldierFired', index: s.index, x: s.x, y: s.y, dirX: s.faceX, dirY: s.faceY, kind: 'rocket' });
}

/** 반경 안에 다친 대원(활동 중 HP 부족) 또는 쓰러진 대원이 있는가 (07 조건 woundedAllyNear) */
function woundedAllyNear(state: RunState, s: Soldier, radius: number): boolean {
  for (const o of state.squad) {
    if (distSq(s.x, s.y, o.x, o.y) > radius * radius) continue;
    if (o.state === 'active' && o.hp < o.maxHp) return true;
    if (o.state === 'downed' || o.state === 'carried') return true;
  }
  return false;
}

/** 의무 장비: 반경 안 활동 대원 회복, 쓰러진 대원 안정화(생명선이면 HP 가 차고 일정 이상이면 일어난다) */
function medicHeal(state: RunState, s: Soldier): void {
  const r = healRadius(state, s);
  const life = state.balance.abilityFx.lifeline;
  const lifeline = hasAbility(s, 'support_lifeline');
  const amount = state.balance.classKits.heal.amount * s.mods.healMul;
  for (const o of state.squad) {
    if (distSq(s.x, s.y, o.x, o.y) > r * r) continue;
    if (o.state === 'active') healSoldier(state, o, amount);
    else if (o.state === 'downed' || o.state === 'carried') {
      if (!o.stabilized) {
        o.stabilized = true;
        state.events.push({ type: 'soldierStabilized', index: o.index });
      }
      if (lifeline) {
        o.fx.downedHeal += life.downedHeal;
        if (o.fx.downedHeal >= o.maxHp * life.reviveFrac) reviveSoldier(state, o, o.fx.downedHeal);
      }
    }
  }
  healAllies(state, s.x, s.y, r, amount);
  state.events.push({ type: 'squadHeal', index: s.index, x: s.x, y: s.y, radius: r });
  if (hasAbility(s, 'support_medic_kit')) triggerAbility(state, s, 'support_medic_kit');
  quickenSquad(state, s);
}

/**
 * 병과 보조 행동 (07 계급 1 능력과 같은 행동): 로켓병 로켓 발사기(보스 또는 밀집 지점), 의무병 의무 장비(다친 대원이 있을 때).
 * 쿨다운은 kitTimer 이고, 조건이 맞지 않으면 0(준비)에서 기다리며 abilityFx.checkEveryTicks 마다 다시 본다.
 */
function updateClassKits(state: RunState, dt: number): void {
  const every = state.balance.abilityFx.checkEveryTicks;
  for (const s of state.squad) {
    if (s.state !== 'active' || s.carrying >= 0) continue;
    if ((s.classId !== 'rocketeer' && s.classId !== 'support') || s.mech) continue; // 기갑병은 병과 보조 행동을 잃는다
    if (s.kitTimer > 0) {
      s.kitTimer -= dt;
      if (s.kitTimer > 0) continue;
    }
    s.kitTimer = 0;
    if ((state.tick + s.index) % every !== 0) continue;
    if (s.classId === 'rocketeer') {
      const target = rocketTarget(state, s);
      if (!target) continue;
      launchRockets(state, s, target, 1 + s.mods.rockets);
      s.kitTimer = rocketInterval(state, s);
      if (hasAbility(s, 'heavy_rocket_launcher')) triggerAbility(state, s, 'heavy_rocket_launcher', s.kitTimer);
    } else {
      if (cellsOn(state)) {
        if (medicCells(state, s)) s.kitTimer = healInterval(state, s);
        continue;
      }
      if (!woundedAllyNear(state, s, healRadius(state, s))) continue;
      s.kitTimer = healInterval(state, s);
      medicHeal(state, s);
    }
  }
}

/**
 * 무기로 나가는 발동 능력: 근접 경계(즉시 응사, 장전·간격 무시), 연쇄 저격(처치하면 한 발 더), 일제 포격(로켓 연속).
 * 업고 있거나 쓰러진 대원은 쏘지 않는다.
 */
function updateAbilityFire(state: RunState, dt: number): void {
  const fx = state.balance.abilityFx;
  for (const s of state.squad) {
    const f = s.fx;
    if (s.state !== 'active' || s.carrying >= 0) {
      f.guardTarget = -1;
      f.chainPending = 0;
      continue;
    }
    if (f.guardTarget >= 0) {
      const t = closeGuardTarget(state, s);
      f.guardTarget = -1;
      if (t) {
        triggerAbility(state, s, 'sniper_close_guard');
        fireAt(state, s, t);
        const shot = [t.id];
        for (let n = hasAbility(s, 'sniper_all_guard') ? state.balance.acts.allGuard.targets : 1; shot.length < n; ) {
          const more = closeGuardTarget(state, s, shot); // 전방위 경계: 붙은 적 셋까지
          if (!more) break;
          shot.push(more.id);
          fireAt(state, s, more);
        }
      }
    }
    while (f.chainPending > 0) {
      f.chainPending -= 1;
      const t = pickTarget(state, s);
      if (!t) break;
      triggerAbility(state, s, 'sniper_chain_shot');
      fireAt(state, s, t);
    }
    if (f.chainPending > 0) f.chainPending = 0;
    if (f.barrageLeft > 0) {
      f.barrageTimer -= dt;
      if (f.barrageTimer <= 0) {
        f.barrageTimer += Math.max(dt, durationOf('heavy_barrage', 1.5) / fx.barrage.rockets);
        f.barrageLeft -= 1;
        const t = rocketTarget(state, s) ?? findNearestEnemyFrom(state, s.x, s.y, state.balance.classKits.rocket.range);
        if (t) launchRockets(state, s, t, 1);
      }
    }
  }
}

/** 바닥의 불길: tickSec 마다 반경 안 적에게 피해. 화력 폭풍만 폭발 처치로 세고, 화염 방사와 분대 스킬이 남긴 불은 무기 파편을 지킨다 */
function updateFireZones(state: RunState, dt: number): void {
  const f = state.squadFx;
  if (f.fires.length === 0) return;
  const tickSec = state.balance.abilityFx.firestorm.tickSec;
  for (const z of f.fires) {
    z.left -= dt;
    z.tickLeft -= dt;
    if (z.tickLeft > 0) continue;
    z.tickLeft += tickSec;
    const targets = state.hash.query(z.x, z.y, z.radius, [], state.balance.boss.radius);
    for (const e of targets) {
      if (!e.alive) continue;
      const rr = z.radius + e.radius;
      if (distSq(z.x, z.y, e.x, e.y) < rr * rr) damageEnemy(state, e, z.damage, z.owner, z.explosive);
    }
  }
  f.fires = f.fires.filter((z) => z.left > 0);
}

function isEliteLike(e: Enemy): boolean {
  return e.kind === 'boss' || e.elite !== null || e.variant === 'elite';
}

/** 돌파 사격: 사수와 적이 squad.closeFireRadius 안이면 closeDamageMul */
function closeMul(state: RunState, owner: number, e: Enemy): number {
  const s = state.squad[owner];
  if (!s || s.mods.closeDamageMul === 1) return 1;
  const r = state.balance.squad.closeFireRadius;
  return distSq(s.x, s.y, e.x, e.y) <= r * r ? s.mods.closeDamageMul : 1;
}

/** 근거리 약점 (저격총, 12.9): 사수와 적이 closePenalty.radius 안이면 피해 배율 */
function closePenaltyMul(state: RunState, owner: number, e: Enemy): number {
  const s = state.squad[owner];
  if (!s) return 1;
  const cp = soldierWeapon(state, s).closePenalty;
  if (!cp) return 1;
  return distSq(s.x, s.y, e.x, e.y) <= cp.radius * cp.radius ? cp.damageMul : 1;
}

/** 폭발: 반경 안 적에게 피해. 확산탄과 이중 탄두는 이어서 다시 터진다 (classActs.ts onExploded). 로켓 능력이 실려 있으면 부식·밀어내기(보스 제외)·불길을 더한다. 수류탄은 피해 반경보다 넓게 밀어낸다 (결정 94) */
export function explode(state: RunState, x: number, y: number, spec: ExplodeSpec, owner: number): void {
  if (spec.flash) {
    const stopped = flashBurst(state, x, y, spec.radius, spec.stopSec);
    if (spec.itemId) state.events.push({ type: 'itemResult', index: owner, itemId: spec.itemId, x, y, stopped });
    return;
  }
  let kills = 0;
  let pushed = 0;
  const { radius, damage, rocket, push } = spec;
  state.events.push({ type: 'explosion', x, y, radius, ...(push ? { push } : {}) });
  const reach = push ? radius * state.balance.items.pushRadiusMul : radius;
  const targets = state.hash.query(x, y, reach, [], state.balance.boss.radius);
  for (const e of targets) {
    if (!e.alive) continue;
    const d2 = distSq(x, y, e.x, e.y);
    if (d2 >= (reach + e.radius) ** 2 || !sees(state, { x, y }, e)) continue; // 벽 너머로는 폭발이 닿지 않는다
    if (d2 < (radius + e.radius) ** 2 && damageEnemy(state, e, damage, owner, true)) kills++;
    if (push && e.alive) {
      blastPush(state, e, x, y, reach, push);
      if (spec.itemId && dazeEnemy(state, e)) pushed++; // 소형 장비의 폭탄: 밀려난 적이 비틀거려 열린 길이 바로 메워지지 않는다
    }
    if (!rocket || !e.alive) continue;
    if (rocket.corrode) applyCorrode(state, e);
    if (rocket.push > 0 && e.kind !== 'boss' && !e.suppressed) {
      const d = Math.sqrt(d2);
      const ux = d > 1e-6 ? (e.x - x) / d : 1;
      const uy = d > 1e-6 ? (e.y - y) / d : 0;
      shove(state, e, ux * rocket.push, uy * rocket.push);
    }
  }
  if (spec.itemId) state.events.push({ type: 'itemResult', index: owner, itemId: spec.itemId, x, y, kills, pushed });
  if (rocket?.fire) {
    const fs = state.balance.abilityFx.firestorm;
    state.squadFx.fires.push({ x, y, radius, left: fs.sec, tickLeft: fs.tickSec, damage: Math.round(fs.dps * fs.tickSec), owner, explosive: true });
  }
  onExploded(state, x, y, spec, owner);
}

/** 산탄에 맞은 적이 사수 반대쪽으로 밀려난다 (펌프 산탄총, 19 문서 3절). 밀리는 동안은 걷지도 해치지도 못한다. 여러 알에 맞아도 한 번만 밀린다 */
function pushHit(state: RunState, s: Soldier, e: Enemy, spec: { push: number; radius: number }): void {
  if (isShoved(e) || distSq(s.x, s.y, e.x, e.y) > spec.radius * spec.radius) return;
  blastPush(state, e, s.x, s.y, spec.radius, spec.push);
}

/** 아군 탄 이동과 충돌. 관통 탄은 정해진 수만큼 더 지나가고, 폭발 탄은 처음 닿거나 이동이 끝나면 터진다. */
function updateProjectiles(state: RunState, dt: number): void {
  const maxR = state.balance.boss.radius;
  for (const pr of state.projectiles) {
    if (!pr.alive) continue;
    const lock = pr.homing ? steer(state, pr, dt) : null; // 쫓아가는 미사일
    // 빠른 탄이 적을 건너뛰지 않도록 이동을 나누어 검사한다.
    const speed = Math.hypot(pr.vx, pr.vy);
    const dist = Math.min(speed * dt, pr.travelLeft);
    const steps = Math.max(1, Math.ceil(dist / 8));
    const sx = (pr.vx / speed) * (dist / steps);
    const sy = (pr.vy / speed) * (dist / steps);
    for (let i = 0; i < steps && pr.alive; i++) {
      pr.x += sx;
      pr.y += sy;
      if (hitsWall(state, pr.x, pr.y)) {
        // 벽에 닿은 탄은 멈추고, 폭발하는 탄은 벽 앞에서 터진다
        pr.alive = false;
        if (pr.explode) explode(state, pr.x - sx, pr.y - sy, pr.explode, pr.owner);
        else state.events.push({ type: 'wallHit', x: pr.x - sx, y: pr.y - sy, friendly: true });
        break;
      }
      if (pr.kind === 'grenade') continue; // 수류탄은 날아가는 동안 적에게 막히지 않고 떨어진 지점에서 터진다
      state.hash.query(pr.x, pr.y, pr.radius, scratch, maxR);
      let hit: Enemy | null = null;
      let hitSq = Infinity;
      for (const e of scratch) {
        if (!e.alive || e.suppressed) continue; // 제압된 대상은 탄을 막지 않는다
        if (pr.hitIds.length > 0 && pr.hitIds.includes(e.id)) continue;
        if (lock && e !== lock) continue; // 미사일은 앞을 막는 무리를 지나친다
        const rr = pr.radius + e.radius;
        const d = distSq(pr.x, pr.y, e.x, e.y);
        if (d < rr * rr && (d < hitSq || (d === hitSq && hit !== null && e.id < hit.id))) {
          hit = e;
          hitSq = d;
        }
      }
      if (!hit) continue;
      const firstHit = !pr.counted && pr.owner >= 0 && pr.kind !== 'rocket';
      if (firstHit) {
        pr.counted = true;
        const shooter = state.squad[pr.owner];
        if (shooter) shooter.shotsHit += 1;
      }
      if (pr.explode) {
        explode(state, pr.x, pr.y, pr.explode, pr.owner);
        pr.alive = false;
        break;
      }
      if (hit.rival && shieldBlocks(state, hit, pr)) {
        pr.alive = false; // 방패에 막힘 (응답회 방패수)
        break;
      }
      const mul = (isEliteLike(hit) ? pr.eliteMul : 1) * closeMul(state, pr.owner, hit) * ownerDamageMul(state, pr.owner) * closePenaltyMul(state, pr.owner, hit);
      const far = pr.owner >= 0 ? farEyeMul(state, pr.owner, hit, () => soldierWeapon(state, state.squad[pr.owner]).range * state.squad[pr.owner].mods.rangeMul) : 1;
      // 제압 사격: 기관총에 맞은 적 감속과 조준 방해
      if (pr.kind === 'mg' && pr.owner >= 0 && hasAbility(state.squad[pr.owner], 'heavy_pinning_fire')) applyPinning(state, hit);
      if (pr.hitSlow) applyMgSlow(hit, pr.hitSlow); // 기관총 기본 제압 (12.8)
      // 관통 피해 감소 (저격총 −15%/관통, 12.9): 이미 맞힌 적 수만큼
      const falloff = pr.falloff ? (1 - pr.falloff) ** (pr.hitIds.length - (pr.through ?? 0)) : 1;
      let dealt = Math.round(pr.damage * mul * falloff * far);
      // 급소 사격 (결정 54): 고가치 표적이 아니면 남은 HP 를 한 발에
      if (pr.execute && !isHighValue(hit) && dealt < hit.hp) {
        dealt = Math.ceil(hit.hp);
        state.events.push({ type: 'abilityTriggered', index: pr.owner, abilityId: 'sniper_execute', x: hit.x, y: hit.y });
      }
      if (pr.crit || far > 1) state.events.push({ type: 'critHit', index: pr.owner, id: hit.id, x: hit.x, y: hit.y, damage: dealt });
      const killed = damageEnemy(state, hit, dealt, pr.owner);
      if (killed && pr.ally) state.garrison!.kills += 1;
      if (killed && pr.execute && !isHighValue(hit)) classFx(state, state.squad[pr.owner], 'execute', hit, hit.radius, { enemy: hit.id });
      if (pr.owner >= 0 && hit.alive) {
        onProjectileHit(state, pr.owner, hit, pr.kind); // 발 묶기·경직탄
        if (pr.hitPush) pushHit(state, state.squad[pr.owner], hit, pr.hitPush);
      }
      if (pr.he) {
        // 고폭탄 띠: 처음 맞은 자리에서 한 번
        pr.he = undefined;
        const h = state.balance.acts.heRounds;
        explode(state, pr.x, pr.y, { radius: h.radius, damage: scaledDamage(state, h.damage * state.balance.weaponTiers[pr.tier].damageMul) }, pr.owner);
      }
      if (firstHit && pr.kind === 'sniperRifle') staggerAround(state, pr.owner, hit);
      if (pr.through !== undefined && hit.horde) {
        // 보스를 겨눈 탄은 무리를 지나간다 (결정 98). 관통 수와 관통 피해 감소에 세지 않는다
        if (hit.alive) {
          pr.hitIds.push(hit.id);
          pr.through += 1;
        }
        continue;
      }
      if (hordePassThrough(state, pr, hit) || crowdPassThrough(state, pr, hit)) continue; // 많은 적: 쓰러뜨린 무리를 지나간다 (뱀서 전환, 캠페인 결정 82)
      if (pr.pierceLeft > 0) {
        pr.pierceLeft -= 1;
        pr.hitIds.push(hit.id);
      } else {
        pr.alive = false;
      }
    }
    pr.travelLeft -= dist;
    if (pr.alive && pr.travelLeft <= 1e-6) {
      if (pr.explode) explode(state, pr.x, pr.y, pr.explode, pr.owner);
      else if (!pr.counted && pr.owner >= 0) onShotMissed(state, pr.owner);
      pr.alive = false;
    }
  }
}

/** 회전 칼날의 현재 위치 목록 */
export function orbitBladePositions(state: RunState): { x: number; y: number }[] {
  const level = state.weaponLevels.orbit;
  if (level <= 0) return [];
  const cfg = state.balance.weapons.orbit;
  const count = cfg.blades[level - 1];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = state.orbitAngle + (i * Math.PI * 2) / count;
    out.push({
      x: state.player.x + Math.cos(a) * cfg.orbitRadius,
      y: state.player.y + Math.sin(a) * cfg.orbitRadius,
    });
  }
  return out;
}

function updateOrbit(state: RunState, dt: number): void {
  const level = state.weaponLevels.orbit;
  if (level <= 0) return;
  const cfg = state.balance.weapons.orbit;
  state.orbitAngle = (state.orbitAngle + cfg.angularSpeed * dt) % (Math.PI * 2);
  if (state.shift) return; // 무장 드론은 들이받지 않고 쏜다 (shiftTactics.ts updateDrones)
  const damage = scaledDamage(state, cfg.damage[level - 1]);
  const maxR = state.balance.boss.radius;
  for (const b of orbitBladePositions(state)) {
    state.hash.query(b.x, b.y, cfg.bladeRadius, scratch, maxR);
    for (const e of scratch) {
      if (!e.alive || e.orbitReady > 0) continue;
      const rr = cfg.bladeRadius + e.radius;
      if (distSq(b.x, b.y, e.x, e.y) < rr * rr) {
        // 적별 최소 재피격 간격: 여러 칼날이 같은 적을 연속으로 때리지 않는다.
        e.orbitReady = cfg.rehitInterval;
        damageEnemy(state, e, damage);
      }
    }
  }
}

function updatePulse(state: RunState, dt: number): void {
  const level = state.weaponLevels.pulse;
  if (level <= 0) return;
  const cfg = state.balance.weapons.pulse;
  state.weaponTimers.pulse -= dt;
  if (state.weaponTimers.pulse > 0) return;
  state.weaponTimers.pulse += cfg.cooldown;
  if (state.weaponTimers.pulse < 0) state.weaponTimers.pulse = 0;
  const radius = cfg.radius[level - 1];
  const damage = scaledDamage(state, cfg.damage[level - 1]);
  const p = state.player;
  state.events.push({ type: 'pulse', x: p.x, y: p.y, radius });
  onShiftPulseFired(state, p.x, p.y, radius);
  // 발동 1회당 적별 1회. 목록을 먼저 확정한 뒤 피해를 준다.
  const targets = state.hash.query(p.x, p.y, radius, [], state.balance.boss.radius);
  for (const e of targets) {
    if (!e.alive) continue;
    const rr = radius + e.radius;
    if (distSq(p.x, p.y, e.x, e.y) >= rr * rr) continue;
    damageEnemy(state, e, damage);
    onShiftPulse(state, e);
  }
}

export function updateWeapons(state: RunState, dt: number): void {
  updateSoldierWeapons(state, dt);
  updateClassKits(state, dt);
  updateAbilityFire(state, dt);
  updateFireZones(state, dt);
  updateProjectiles(state, dt);
  updateOrbit(state, dt);
  updatePulse(state, dt);
}
