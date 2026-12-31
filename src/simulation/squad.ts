// 분대: 대원 생성(병과·장비·능력 → 수치), 대형 이동, 피격, 쓰러짐 → 업기 → 전사, 의무병 안정화.
// 설계: docs/design/02-squad-system.md 2·3·6절. 수치는 balance.squad·classes·abilities [잠정].
import { commandingIndex, commandShare, orderCovers, orderHolds } from './commandOrder';
import { mindMoveMul } from './controllers';
import { createGear, gearDamageMul, gearShieldBlocks, gearSoftens, onGearHurt, type HitSource } from './gear';
import { commandBonus, findAbility, withGranted, type CombatClassId } from '../content/classes';
import { findItem } from '../content/items';
import { lineMastery, mastered, MASTERY_FX, type SoldierMastery } from '../content/lineMastery';
import { shiftArmorMul, shiftBleedMul, shiftMoveMul } from './shift';
import { onSkillHurt } from './squadSkill';
import type { SoldierMods } from '../content/balance';
import { clamp, distSq } from '../core/math';
import { CLASS_DEFAULT_GUN, CLASS_DEFAULT_TARGET, OFFICER_MIN_RANK, type DeployedSoldier, type RankIndex } from '../squad/contract';
import { gunFamily, gunKind, squadGunStats } from './gunStats';
import { FOUNDRY_PROJECTS } from '../content/foundry';
import {
  bleedMul,
  createAbilityStates,
  createSoldierFx,
  foundryOn,
  incomingDamageMul,
  masterCooldowns,
  shockAround,
  squadFxSpeedMul,
  tryHoldOn,
  cooldownReady,
  triggerAbility,
} from './abilities';
import { applyGeneStats, carriesFreely, createSoldierGenes, onGeneHurt, startSecondHeart } from './genes';
import { createSoldierPsi, psiAbilityStates } from './psi';
import { shieldSlot } from './shield';
import { attachMech, mechDamageMul, mechDeployed, mechSlot, moveMechDash, inSuit, onMechHit, updateDownedMech } from './mech';
import { cellsOn, fitCells, takeCellHit } from './healthCells';
import { onSquadHit } from './classActs';

/** 조준경 개량 조준 가산 (foundry.ts effect.scopeAimBonus) */
const SCOPE_PLUS_AIM = FOUNDRY_PROJECTS.find((p) => p.id === 'foundry:scope-plus')?.effect.scopeAimBonus ?? 0;
import { rivalSlowMul } from './rival/branches';
import type { ItemCooldown, RunState, Soldier } from './state';
import { pullSlot, regroupDirection } from './walls';
import { blockByWreck } from './wreckBlock';

const BASE_MODS: SoldierMods = {
  damageMul: 1,
  cooldownMul: 1,
  rangeMul: 1,
  spreadMul: 1,
  coneMul: 1,
  pellets: 0,
  pierce: 0,
  shots: 0,
  aim: 0,
  maxHp: 0,
  damageReduction: 0,
  invulnMul: 1,
  rocketRadiusMul: 1,
  rockets: 0,
  healMul: 1,
  healIntervalMul: 1,
  speedBonus: 0,
  closeDamageMul: 1,
  eliteDamageMul: 1,
  killReload: 0,
  reloadMul: 1,
  magazineMul: 1,
};

/** 곱셈 항목 (나머지는 덧셈) */
const MUL_KEYS = new Set<keyof SoldierMods>([
  'reloadMul',
  'magazineMul',
  'damageMul',
  'cooldownMul',
  'rangeMul',
  'spreadMul',
  'coneMul',
  'invulnMul',
  'rocketRadiusMul',
  'healMul',
  'healIntervalMul',
  'eliteDamageMul',
  'closeDamageMul',
]);

/** 능력 효과를 합친다. 모르는 능력 ID 는 무시한다(후속 구현). */
export function computeMods(state: RunState, abilities: readonly string[]): SoldierMods {
  const mods: SoldierMods = { ...BASE_MODS };
  for (const id of abilities) {
    const eff = state.balance.abilities[id];
    if (!eff) continue;
    for (const k of Object.keys(eff) as (keyof SoldierMods)[]) {
      const v = eff[k] ?? 0;
      mods[k] = MUL_KEYS.has(k) ? mods[k] * v : mods[k] + v;
    }
  }
  mods.damageReduction = clamp(mods.damageReduction, 0, 0.8);
  mods.killReload = clamp(mods.killReload, 0, 1);
  return mods;
}

/** 방어구·소형 장비 효과 합 (items.ts). 모르는 장비 ID 는 무시한다. */
function gearEffects(d: DeployedSoldier) {
  const out = { maxHp: 0, damageReduction: 0, aim: 0, rangeMul: 1, mobility: 0, magazineMul: 1, cooldowns: {} as Record<string, ItemCooldown> };
  for (const id of [d.loadout.armor, ...d.loadout.items]) {
    const e = findItem(id)?.effect;
    if (!e) continue;
    out.maxHp += e.maxHp ?? 0;
    out.damageReduction += e.damageReduction ?? 0;
    out.aim += e.aim ?? 0;
    out.rangeMul *= e.rangeMul ?? 1;
    out.mobility += e.mobility ?? 0;
    out.magazineMul *= e.magazineMul ?? 1;
    if (e.cooldown) out.cooldowns[id] = { left: 0, max: 0 }; // 작전을 시작할 때는 모두 준비돼 있다
  }
  return out;
}

/**
 * 분대장 (분대 설계 3.2, 07 3.4, 18 4.1): 임명한 장교(leaderId)가 있으면 그 대원, 없으면 계급이 가장 높은 장교(OFFICER_MIN_RANK 이상).
 * 동률이면 출격 순서가 앞선 대원(메타 musterLeader 와 같은 규칙). 장교가 없으면 -1. 런 동안 바뀌지 않는다.
 */
export function findCommandLeader(squad: readonly { id?: string; rank: RankIndex }[], leaderId?: string): number {
  const named = leaderId === undefined ? -1 : squad.findIndex((s) => s.id === leaderId && s.rank >= OFFICER_MIN_RANK);
  if (named >= 0) return named;
  let best = -1;
  squad.forEach((s, i) => {
    if (s.rank >= OFFICER_MIN_RANK && (best < 0 || s.rank > squad[best].rank)) best = i;
  });
  return best;
}

/** 이 계급의 대원이 지금 지휘하면 분대가 받는 보너스 (classes.ts commandBonus). 지휘 대행이면 일부만 받는다. 장교가 아니면 null. HUD 도 이 값을 보인다 */
export function rankBonus(state: RunState, rank: RankIndex): { aim: number; bleedOutSec: number; will: number } | null {
  const b = commandBonus(rank);
  const mul = (state.launch.campaignMods?.commandBonusMul ?? 1) * commandShare(state); // 개량 공방 지휘 체계 분석, 지휘 대행
  return b && mul !== 1 ? { aim: b.aim * mul, bleedOutSec: b.bleedOutSec * mul, will: b.will * mul } : b;
}

/** 지금 적용 중인 지휘 보너스: 지휘하는 대원이 활동 중일 때만 */
export function activeCommand(state: RunState): { aim: number; bleedOutSec: number; will: number } | null {
  const leader = state.squad[commandingIndex(state)];
  return leader && leader.state === 'active' ? rankBonus(state, leader.rank) : null;
}

/** 출격 대원 → 런 대원 */
export function createSoldier(state: RunState, deployed: DeployedSoldier, index: number): Soldier {
  const b = state.balance;
  const worn = mechDeployed(state, deployed); // 기갑병이면 슈트의 능력·체력으로 바꾼다
  // 갈래 전문화 (18 문서 1.2). 쿨다운·범위·보호막처럼 그때그때 드는 효과는 쓰는 곳에서 mastered 로 본다
  const chosen = worn.mech ? null : lineMastery(worn.classId, worn.abilities);
  const mastery: SoldierMastery | undefined = chosen && chosen.stage !== 0 ? { line: chosen.line, stage: chosen.stage } : undefined;
  const has = (classId: CombatClassId, line: 0 | 1, stage: 1 | 2): boolean => mastered({ classId: worn.classId, mastery }, classId, line, stage);
  const tough = has('assault', 1, 1) ? MASTERY_FX.survival.defense : has('heavy', 1, 1) ? MASTERY_FX.bulwark.defense : 0;
  const kit = withGranted(worn.abilities); // 바탕 없이 고른 소령 능력이 함께 주는 능력 (19 문서 2.3)
  const d = { ...worn, defense: worn.defense + tough, abilities: kit.all };
  // 총기·표적 우선순위 (결정 35·39). 없으면 병과 기본값 (이전 데이터·테스트). 사격 방식은 총마다 하나다(결정 81)
  const gun = d.loadout.gun ?? CLASS_DEFAULT_GUN[d.classId];
  const family = gunFamily(gun);
  // 총이 맞지 않는 능력의 수치는 걸지 않는다: 산탄 능력은 산탄총만, 거치 사격은 기관총만 (classes.ts gunFit)
  const mods = computeMods(state, d.abilities.filter((id) => findAbility(id)?.gunFit?.families.includes(family) ?? true));
  if (has('assault', 0, 1)) mods.closeDamageMul *= MASTERY_FX.breach.closeDamageMul;
  if (has('infantry', 0, 1)) mods.spreadMul *= MASTERY_FX.rifleman.spreadMul;
  if (has('rocketeer', 0, 1)) mods.rocketRadiusMul *= MASTERY_FX.rocket.radiusMul;
  if (has('rocketeer', 1, 1)) mods.eliteDamageMul *= MASTERY_FX.hunter.eliteDamageMul;
  if (has('heavy', 0, 1)) mods.spreadMul *= MASTERY_FX.gunner.spreadMul;
  if (has('heavy', 0, 2)) mods.magazineMul *= MASTERY_FX.gunner.magazineMul;
  if (has('sniper', 0, 1)) mods.eliteDamageMul *= MASTERY_FX.marksman.eliteDamageMul;
  if (has('sniper', 1, 1)) mods.rangeMul *= MASTERY_FX.overwatch.rangeMul;
  const gear = gearEffects(d);
  // 방어(%)와 방어구 피해 감소는 능력 피해 감소와 합산한다.
  mods.damageReduction = clamp(mods.damageReduction + d.defense / 100 + gear.damageReduction, 0, 0.8);
  mods.rangeMul *= gear.rangeMul;
  mods.magazineMul *= gear.magazineMul * (state.launch.campaignMods?.magazineMul ?? 1); // 개량 공방 대용량 탄창
  mods.reloadMul *= state.launch.campaignMods?.reloadMul ?? 1; // 개량 공방 급탄 장치
  // 개량 공방 조준경 개량: 조준경을 단 대원 조준 가산
  if (d.loadout.items.includes('scope') && foundryOn(state, 'foundry:scope-plus')) gear.aim += SCOPE_PLUS_AIM;
  if (foundryOn(state, 'foundry:rocket-plus')) mods.rocketRadiusMul *= state.balance.foundrySim.rocketRadiusMul;
  const small = createGear(b, d.loadout.items); // 들고만 있어도 도는 소형 장비 (결정 101)
  const genes = d.mech ? undefined : createSoldierGenes(d.genes); // 유전자 강화 (09 5절)
  const psi = createSoldierPsi(d.psi); // 감응병 (09 6절): 병과 능력은 그대로, 체력만 조금 낮다
  const maxHp = Math.max(1, psi ? Math.round((d.maxHp + mods.maxHp + gear.maxHp) * b.psi.hpMul) : d.maxHp + mods.maxHp + gear.maxHp);
  // 출혈 시간: 기본 × 의지 배율 + 캠페인 보정(훈련 과제 "출혈 시간 연장" 등, RunLaunch.campaignMods)
  const bleedBonus = state.launch.campaignMods?.bleedOutBonusSec ?? 0;
  const bleedMax = b.squad.bleedTime * Math.max(0.5, 1 + (d.will - 50) * b.squad.bleedPerWill) + bleedBonus;
  const slot = formationOffset(state, index, state.launch.squad.length);
  const magazine = Math.max(1, Math.round(squadGunStats(b, gun).magazine * mods.magazineMul));
  const soldier: Soldier = {
    index,
    id: d.id,
    name: d.name,
    ...(d.nickname ? { nickname: d.nickname } : {}),
    classId: d.classId,
    rank: d.rank,
    aim: clamp(d.aim + mods.aim + gear.aim, 0, 100),
    abilities: d.abilities.slice(),
    loadout: { weaponTier: d.loadout.weaponTier, gun, armor: d.loadout.armor, items: d.loadout.items.slice() },
    x: state.player.x + slot.x,
    y: state.player.y + slot.y,
    radius: b.squad.soldierRadius,
    hp: maxHp,
    maxHp,
    // 개인 기동력: 기본 + 장비(무거운 방어구는 음수), 능력 가산(전력 질주)은 비율로
    mobility: Math.max(1, (d.mobility + gear.mobility) * (1 + mods.speedBonus)),
    will: d.will,
    invuln: 0,
    faceX: 1,
    faceY: 0,
    state: 'active',
    bleed: bleedMax,
    bleedMax,
    stabilized: false,
    carrying: -1,
    carriedBy: -1,
    weapon: gunKind(gun),
    gun,
    targetPriority: d.targetPriority ?? CLASS_DEFAULT_TARGET[d.classId],
    targetId: -1,
    retargetLeft: 0,
    aimTargetId: -1,
    aimLeft: 0,
    stillTime: 0,
    lastX: 0,
    lastY: 0,
    tier: d.loadout.weaponTier,
    mods,
    // 첫 발사를 대원마다 조금씩 엇갈리게 한다(난수 없이 index 기반).
    fireTimer: index * 0.07,
    ammo: 0, // 아래에서 탄창 가득으로 채운다
    magazine: 0,
    reloading: false,
    reloadLeft: 0,
    reloadTime: 0,
    reloadQueued: false,
    reloadManual: false,
    burstLeft: 0,
    burstTimer: 0,
    heat: 0,
    spin: 0,
    grenadeTimer: 1 + index * 0.25,
    firedTick: -1,
    kitTimer: 2 + index * 0.5,
    itemCooldowns: gear.cooldowns,
    itemAction: null,
    itemBusy: 0,
    kills: 0,
    damageTaken: 0,
    downedCount: 0,
    shotsFired: 0,
    shotsHit: 0,
    damageDealt: 0,
    abilityStates: [...createAbilityStates(state, d.abilities, mods, kit.granted), ...psiAbilityStates(psi)],
    ...(psi ? { psi } : {}),
    ...(genes ? { genes } : {}),
    ...(small ? { gear: small } : {}),
    ...(mastery ? { mastery } : {}),
    fx: createSoldierFx(d.abilities, kit.granted),
  };
  masterCooldowns(soldier);
  soldier.lastX = soldier.x;
  soldier.lastY = soldier.y;
  soldier.magazine = magazine;
  soldier.ammo = magazine;
  if (d.mech) attachMech(state, soldier, d.mech);
  if (genes) applyGeneStats(soldier);
  fitCells(state, soldier, d); // 체력 칸 규칙이면 체력·방어구를 칸으로 바꾼다
  return soldier;
}

/** 대형 슬롯 오프셋: 1명은 중심, 2명 이상은 위쪽부터 시계 방향 원형 (4명 = 마름모, 5~6명 = 오각·육각) */
export function formationOffset(state: RunState, slot: number, count: number): { x: number; y: number } {
  if (count <= 1) return { x: 0, y: 0 };
  const r = state.balance.squad.formationSpacing * (count <= 4 ? 1 : 1.2);
  const a = -Math.PI / 2 + (slot * Math.PI * 2) / count;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

export function isActive(s: Soldier): boolean {
  return s.state === 'active';
}

export function activeCount(state: RunState): number {
  let n = 0;
  for (const s of state.squad) if (s.state === 'active') n++;
  return n;
}

/** (x, y)에서 가장 가까운 활동 중 대원. 동률이면 index 가 작은 대원. 없으면 null */
export function nearestActiveSoldier(state: RunState, x: number, y: number): Soldier | null {
  let best: Soldier | null = null;
  let bestSq = Infinity;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const d = distSq(x, y, s.x, s.y);
    if (d < bestSq) {
      bestSq = d;
      best = s;
    }
  }
  return best;
}

/** 분대 이동 속도: 가장 느린 활동 대원의 기동력(능력 가산·발동 효과 포함) × 이동 강화 × 전투 처치 × (1 − 업은 대원 감속) */
export function squadSpeed(state: RunState): number {
  const b = state.balance;
  let slowest = Infinity;
  let slow = 0;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    slowest = Math.min(slowest, s.mobility * firingMoveMul(state, s) * lightGunMul(state, s) * mindMoveMul(state, s)); // 통제체 교란 기동 감소
    if (s.carrying >= 0 && !carriesFreely(s)) slow += b.squad.carrySlow;
  }
  const base = Number.isFinite(slowest) ? slowest : b.squad.speed;
  const passive = 1 + b.passives.speed.perLevel * state.passiveLevels.speed;
  const mul = Math.max(b.squad.minSpeedMul, 1 - slow);
  return base * passive * mul * lightSquadMul(state) * squadFxSpeedMul(state) * rivalSlowMul(state) * shiftMoveMul(state);
}

/** 사격 중 이동 배율 (기관총 −15%, 12.8): 최근 0.3초 안에 쏜 기관총 사수 */
function firingMoveMul(state: RunState, s: Soldier): number {
  if (s.firedTick < 0 || state.tick - s.firedTick > Math.round(0.3 / state.balance.run.fixedDt)) return 1;
  return squadGunStats(state.balance, s.gun).firingMoveMul ?? 1;
}

/** 가벼운 총을 든 대원의 이동 배율 (카빈, 19 문서 3절) */
function lightGunMul(state: RunState, s: Soldier): number {
  return squadGunStats(state.balance, s.gun).light?.self ?? 1;
}

/** 가벼운 총이 분대에 주는 이동 배율: 분대는 가장 느린 대원에 맞춰 걸으므로, 든 대원이 짐을 나눠 져 한 명마다 분대 전체가 빨라진다 (19 문서 3절) */
export function lightSquadMul(state: RunState): number {
  let n = 0;
  let bonus = 0;
  for (const s of state.squad) {
    if (s.state !== 'active' || n >= state.balance.squad.lightGunMax) continue;
    const light = squadGunStats(state.balance, s.gun).light;
    if (!light) continue;
    n++;
    bonus += light.squad;
  }
  return 1 + bonus;
}

/**
 * 분대 이동: 앵커가 입력대로 움직이고, 활동 대원은 대형 슬롯을 따라간다.
 * 업힌 대원은 업은 대원 위치에, 쓰러진 대원은 제자리에 있다.
 */
export function updateSquadMovement(state: RunState, dt: number): void {
  const p = state.player;
  const walls = state.walls;
  const speed = squadSpeed(state);
  if (state.moveX !== 0 || state.moveY !== 0) {
    p.x += state.moveX * speed * dt;
    p.y += state.moveY * speed * dt;
    walls?.grid.pushOut(p, state.balance.squad.soldierRadius); // 벽을 따라 미끄러진다
    if (state.wreck) blockByWreck(state, p, state.balance.squad.soldierRadius, p.x + state.moveX * 400, p.y + state.moveY * 400, speed * dt);
    p.faceX = state.moveX;
    p.faceY = state.moveY;
  }
  const n = activeCount(state);
  let slot = 0;
  const follow = speed * state.balance.squad.followSpeedMul * dt;
  for (const s of state.squad) {
    if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);
    if (s.state !== 'active') continue;
    const off = formationOffset(state, slot++, n);
    if (s.mech && moveMechDash(state, s, dt)) {
      walls?.grid.pushOut(s, s.radius);
      continue;
    }
    // 구급 키트를 쓰러 가는 대원은 대형 대신 대상에게 간다 (items.ts, 분대 설계 12.4)
    const goal = s.itemAction;
    const slotAt = goal ? { x: goal.goalX, y: goal.goalY } : inSuit(s) ? mechSlot(state, s) : shieldSlot(state, s) ?? { x: p.x + off.x, y: p.y + off.y };
    if (walls && !goal) pullSlot(walls, p, slotAt, s.radius * 0.6);
    const tx = slotAt.x;
    const ty = slotAt.y;
    const dx = tx - s.x;
    const dy = ty - s.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
      const stepLen = Math.min(d, follow * lightGunMul(state, s)); // 개인 이동 보너스는 자리를 따라가는 속도에 건다
      const way = walls && d > 40 && !goal ? regroupDirection(walls, s, tx, ty, s.radius * 0.6) : null;
      s.x += (way ? way.x : dx / d) * stepLen;
      s.y += (way ? way.y : dy / d) * stepLen;
    }
    walls?.grid.pushOut(s, s.radius);
    if (state.wreck) blockByWreck(state, s, s.radius, tx, ty, follow, s.index);
  }
  for (const s of state.squad) {
    if (s.state !== 'carried') continue;
    const c = state.squad[s.carriedBy];
    s.x = c.x;
    s.y = c.y - 6;
  }
}

/**
 * 대원 피격. 무적·쓰러짐 중이면 무시. 장비·능력 피해 감소를 반영한다.
 * heavy 는 예고가 있는 큰 공격이고 체력 칸 규칙(healthCells.ts)에서만 뜻이 있다.
 * 원거리 피해(ranged)는 연막 안에서 줄어든다. 쓰러질 피해면 버티기를 먼저 본다.
 */
export function damageSoldier(state: RunState, s: Soldier, amount: number, ranged = false, heavy = false, source?: HitSource): void {
  if (amount <= 0 || s.state !== 'active' || s.invuln > 0) return;
  const mul = incomingDamageMul(state, s, ranged) * shiftArmorMul(state);
  if (mul <= 0) {
    if (s.cells) s.cells.soft = 0; // 맞지 않은 공격의 막기가 다음 공격에 남지 않게 한다
    return;
  }
  const suit = mechDamageMul(state, s, ranged);
  if (cooldownReady(s, 'assault_counter')) {
    // 반격 충격 (결정 54, 18 문서 1.1): 막을 공격에도 나간다. 모두가 하는 밀기(pushAway)보다 먼저라야 넓게 밀린다
    triggerAbility(state, s, 'assault_counter');
    shockAround(state, s, 'counter', state.balance.abilityFx.counter);
  }
  onSquadHit(state, s); // 동료를 지키는 능력: 수호, 사선 엄호 (19 문서 2.3)
  if (s.cells && cellsOn(state)) return hitCells(state, s, mul * suit * (1 - s.mods.damageReduction), heavy && !gearSoftens(state, s, source), source);
  const dealt = Math.max(1, Math.round(amount * mul * suit * (1 - s.mods.damageReduction) * gearDamageMul(state, s, source)));
  s.invuln = state.balance.squad.invulnTime * s.mods.invulnMul;
  if (gearShieldBlocks(state, s) || orderCovers(state, s)) return;
  onGearHurt(s);
  if (s.hp - dealt <= 0 && (orderHolds(state, s) || tryHoldOn(state, s))) {
    const kept = s.hp - 1;
    s.hp = 1;
    s.damageTaken += kept;
    state.stats.damageTaken += kept;
    state.events.push({ type: 'soldierHurt', index: s.index, amount: kept });
    state.events.push({ type: 'playerHurt', amount: kept });
    return;
  }
  s.hp = Math.max(0, s.hp - dealt);
  onGeneHurt(s);
  s.damageTaken += dealt;
  state.stats.damageTaken += dealt;
  state.events.push({ type: 'soldierHurt', index: s.index, amount: dealt });
  state.events.push({ type: 'playerHurt', amount: dealt });
  onSkillHurt(state);
  if (s.hp <= 0) {
    downSoldier(state, s);
    return;
  }
  if (inSuit(s)) onMechHit(state, s); // 막아서기 (18 문서 5절)
}

/** 체력 칸 규칙의 피격: 기록·쓰러짐·맞은 뒤 능력은 수치 규칙과 같은 순서로 한다. 막은 공격은 맞은 것으로 치지 않는다 */
function hitCells(state: RunState, s: Soldier, mul: number, heavy: boolean, source?: HitSource): void {
  const { hit, lost } = takeCellHit(state, s, mul, heavy, source);
  if (inSuit(s)) onMechHit(state, s); // 막아서기 (18 문서 5절): 막은 공격도 센다
  if (hit === 'blocked') return;
  onGeneHurt(s);
  s.damageTaken += lost;
  state.stats.damageTaken += lost;
  state.events.push({ type: 'soldierHurt', index: s.index, amount: lost });
  state.events.push({ type: 'playerHurt', amount: lost });
  if (hit === 'down') downSoldier(state, s);
}

/** HP 0 → 쓰러짐. 업고 있던 대원은 그 자리에 떨어지고 남은 출혈 시간부터 다시 흐른다. */
function downSoldier(state: RunState, s: Soldier): void {
  s.state = 'downed';
  s.hp = 0;
  s.downedCount += 1;
  // 지휘 보너스는 쓰러지는 순간 지휘하는 대원이 활동 중일 때 붙는다. 쓰러짐으로 바꾼 뒤에 읽으므로 지휘하던 자신이 쓰러지면 없다
  const cmd = activeCommand(state);
  // 생명선(활동 중인 의무병)이면 분대 출혈 시간이 늘어난다
  s.bleed = (s.bleedMax + (cmd ? cmd.bleedOutSec + state.balance.squad.bleedTime * state.balance.squad.bleedPerWill * cmd.will : 0)) * bleedMul(state);
  s.fx.downedHeal = 0;
  s.stabilized = false;
  state.events.push({ type: 'soldierDowned', index: s.index, x: s.x, y: s.y });
  if (startSecondHeart(state, s)) stabilize(state, s); // 예비 심장 (09 5절)
  if (s.carrying >= 0) {
    const c = state.squad[s.carrying];
    c.state = 'downed';
    c.carriedBy = -1;
    c.x = s.x;
    c.y = s.y;
    s.carrying = -1;
    state.events.push({ type: 'soldierDropped', index: c.index, x: c.x, y: c.y });
  }
}

function stabilize(state: RunState, s: Soldier): void {
  if (s.stabilized) return;
  s.stabilized = true;
  state.events.push({ type: 'soldierStabilized', index: s.index });
}

/**
 * 쓰러진 대원 처리: 의무병 안정화 → 업기(닿은 활동 대원 중 가장 가까운 대원) → 출혈 → 전사.
 * 피해 처리 뒤에 호출한다.
 */
export function updateSquadStatus(state: RunState, dt: number): void {
  const b = state.balance.squad;
  for (const d of state.squad) {
    if (d.state !== 'downed') continue;
    if (updateDownedMech(state, d, dt)) continue; // 슈트를 입은 기갑병은 업지 못한다
    // 의무병 안정화
    if (!d.stabilized) {
      for (const s of state.squad) {
        if (s.state !== 'active' || s.classId !== 'support' || s.mech) continue;
        const reach = b.stabilizeReach;
        if (distSq(s.x, s.y, d.x, d.y) <= reach * reach) {
          stabilize(state, d);
          break;
        }
      }
    }
    // 업기: 아무도 업고 있지 않은 활동 대원 중 닿은 가장 가까운 대원
    let carrier: Soldier | null = null;
    let bestSq = Infinity;
    for (const s of state.squad) {
      if (s.state !== 'active' || s.carrying >= 0) continue;
      const reach = s.radius + d.radius + b.carryReach;
      const dd = distSq(s.x, s.y, d.x, d.y);
      if (dd <= reach * reach && dd < bestSq) {
        bestSq = dd;
        carrier = s;
      }
    }
    if (carrier) {
      carrier.carrying = d.index;
      d.carriedBy = carrier.index;
      d.state = 'carried';
      state.events.push({ type: 'soldierPickedUp', index: d.index, by: carrier.index });
      continue;
    }
    if (d.stabilized) continue;
    d.bleed = Math.max(0, d.bleed - dt * shiftBleedMul(state));
    if (d.bleed <= 0) {
      d.state = 'dead';
      state.events.push({ type: 'soldierKilled', index: d.index, x: d.x, y: d.y });
    }
  }
}

/** 앵커의 표시용 HP 합계를 갱신한다 */
export function syncAnchor(state: RunState): void {
  let hp = 0;
  let maxHp = 0;
  for (const s of state.squad) {
    if (s.state === 'dead') continue;
    maxHp += s.maxHp;
    if (s.state === 'active') hp += s.hp;
  }
  state.player.hp = hp;
  state.player.maxHp = maxHp;
}

/**
 * 작전 종료 시 대원 처리 (설계 6·12.1절).
 * - 수송기로 탄 대원은 이미 귀환(extracted)이다. 이륙 때 남은 대원은 dropship.ts 가 전사로 처리했다.
 * - 아직 남은 대원(수송기 없이 끝난 경우): 전멸(wiped)이면 모두 전사, 아니면 활동·업힌 대원 귀환, 쓰러진 대원 전사.
 */
export function finalizeSquad(state: RunState, wiped: boolean): void {
  let survivors = 0;
  let left = state.dropship?.leftBehind.length ?? 0;
  for (const s of state.squad) {
    if (s.state === 'dead') continue;
    if (s.state === 'extracted') {
      survivors++;
      continue;
    }
    const home = !wiped && (s.state === 'active' || s.state === 'carried');
    if (home) {
      s.state = 'extracted';
      survivors++;
    } else {
      s.state = 'dead';
      s.hp = 0;
      left++;
      state.events.push({ type: 'soldierKilled', index: s.index, x: s.x, y: s.y });
    }
    s.carrying = -1;
    s.carriedBy = -1;
  }
  if (!wiped) state.events.push({ type: 'squadExtracted', survivors, left });
}
