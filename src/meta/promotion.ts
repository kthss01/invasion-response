// 진급: 경험치 → 계급(이등병~병장 + 장교 4계급). 첫 진급(일병)은 플레이어가 병과를 고를 때 이뤄진다(결정 37, chooseClass) + 병과 기본 능력,
// 상병~대위는 능력 2택 1, 소령은 최종 능력, 진급마다 능력치(조준·체력·의지·기동력) 상승, 병장이 되면 별명.
import {
  COMBAT_CLASSES,
  MAX_RANK,
  NICKNAMES,
  NICKNAME_RANK,
  RANK_XP,
  STAT_CAP,
  FIXED_ABILITY_RANKS,
  abilityOptions,
  classRule,
} from '../content/classes';
import type { AbilityDef, CombatClassId } from '../content/classes';
import { findTraining } from '../content/research';
import type { ClassId, RankIndex, SoldierRecord } from '../squad/contract';
import { CLASS_DEFAULT_GUN, CLASS_DEFAULT_TARGET } from '../squad/contract';
import { findGun, fitFireMode, gunAllowed, gunStockItem } from '../content/guns';
import { addStock, loadoutGun } from './campaign';
import { nextRng, pick, randInt } from './random';
import type { CampaignState, MetaResult, PromotionNotice } from './types';

/**
 * 작전 경험치 [잠정] (결정 26, 육성 설계 07 3.1: 경험치의 유일한 출처). 원작처럼 처치한 대원이 처치 경험치를 갖고,
 * 살아 돌아온 대원은 작전 결과별 완료 보너스를 받는다. 전사자는 받지 않는다.
 * 뱀서 전투는 처치 수가 많으므로 처치 경험치에 상한을 둔다. 한 작전 최대: 일반 45, 스토리 60.
 */
export const MISSION_XP = {
  perKill: 1,
  killCap: 25,
  /** 작전 결과별 완료 보너스 (생환 대원) */
  bonus: { success: 15, aborted: 5, failed: 0 },
  /** 스토리 미션 성공 추가 보너스 (원작: 스토리 미션 완료가 일반의 2배) */
  storySuccess: 15,
  /** 성공했고 전사자가 없으면 생환 대원 추가 보너스 (원작의 전사자 없음 보너스) */
  noLoss: 5,
} as const;

/** 한 작전에서 오를 수 있는 최대 계급 수 [잠정]. 남은 경험치는 다음 작전 뒤 진급에 쓰인다. */
export const MAX_PROMOTIONS_PER_MISSION = 1;

/** 다음 계급까지 필요한 누적 경험치. 최고 계급이면 null */
export function nextRankXp(s: SoldierRecord): number | null {
  return s.rank >= MAX_RANK ? null : RANK_XP[s.rank + 1];
}

/** 아직 고르지 않은 2택 계급 목록 (낮은 계급부터). 고정 능력 계급은 진급 때 자동으로 얻으므로 들어가지 않는다. */
export function pendingAbilityRanks(s: SoldierRecord): RankIndex[] {
  const out: RankIndex[] = [];
  if (s.enhance?.mech) return out; // 기갑병은 병과 능력을 쓰지 않는다 (09 4절)
  for (let r = 1; r <= s.rank; r++) {
    const options = abilityOptions(s.classId, r as RankIndex);
    if (FIXED_ABILITY_RANKS.includes(r as RankIndex)) continue;
    if (options.length >= 2 && !options.some((a) => s.abilities.includes(a.id))) out.push(r as RankIndex);
  }
  return out;
}

/** 지금 고를 수 있는 능력 2개 (가장 낮은 미선택 계급). 고를 것이 없으면 빈 배열 */
export function pendingAbilityChoices(s: SoldierRecord): AbilityDef[] {
  const [rank] = pendingAbilityRanks(s);
  return rank === undefined ? [] : abilityOptions(s.classId, rank);
}

/** 가장 낮은 미선택 계급의 능력을 고른다. 그 계급의 2택 중 하나만 허용한다. */
export function chooseAbility(campaign: CampaignState, soldierId: string, abilityId: string): MetaResult {
  const s = campaign.roster.find((x) => x.id === soldierId);
  if (!s) return { ok: false, error: 'unknown_soldier' };
  const options = pendingAbilityChoices(s);
  if (options.length === 0) return { ok: false, error: 'no_pending_ability' };
  if (!options.some((a) => a.id === abilityId)) return { ok: false, error: 'invalid_ability' };
  const c = structuredClone(campaign);
  c.roster.find((x) => x.id === soldierId)!.abilities.push(abilityId);
  return { ok: true, campaign: c };
}

/**
 * 병과가 정해질 때 총기를 맞춘다 (결정 35). 신병 기본 총(재래식 돌격소총)이면 새 병과 기본 총으로 바꾸고,
 * 새 병과가 쓸 수 없는 총이면 재고로 돌리고 새 병과 기본 총(재래식)을 든다. 쓸 수 있는 제작 총은 그대로 든다.
 */
export function adoptClassGun(c: CampaignState, s: SoldierRecord, classId: ClassId): void {
  const gun = loadoutGun(s);
  const keep = gunAllowed(gun, classId) && !(findGun(gun)?.standard && s.loadout.weaponTier === 'conventional');
  if (keep) {
    s.loadout.gun = gun;
    s.loadout.fireMode = fitFireMode(gun, s.loadout.fireMode);
    return;
  }
  const stock = gunStockItem(gun, s.loadout.weaponTier);
  if (stock) addStock(c, stock);
  const next = CLASS_DEFAULT_GUN[classId];
  // 사격 방식은 같은 방식을 쓸 수 있으면 유지, 아니면 새 총의 기본 방식 (결정 38)
  s.loadout.fireMode = gun === next ? fitFireMode(next, s.loadout.fireMode) : fitFireMode(next, undefined);
  s.loadout.gun = next;
  s.loadout.weaponTier = 'conventional';
}

/**
 * 병과 인원 가중치: 명단에 적은 병과일수록 무겁다. weight = 1 / (1 + 그 병과 인원).
 * 결정 37 이전에는 첫 진급 무작위 배정에 썼다. 지금은 병과 선택 화면의 "부족한 병과" 추천 표시용이다.
 */
export function classAssignmentWeights(roster: readonly SoldierRecord[], excludeId?: string): Record<CombatClassId, number> {
  const weights = {} as Record<CombatClassId, number>;
  for (const cls of COMBAT_CLASSES) {
    const count = roster.filter((s) => s.id !== excludeId && s.classId === cls).length;
    weights[cls] = 1 / (1 + count);
  }
  return weights;
}

/** 병과 선택 대기 (결정 37): 신병이 일병 경험치에 닿았다. 병영에서 chooseClass 로 병과를 고르면 일병이 된다 */
export function classChoicePending(s: SoldierRecord): boolean {
  return s.classId === 'rookie' && s.rank === 0 && s.xp >= RANK_XP[1];
}

/** 병과 선택을 기다리는 대원 ID (명단 순서) */
export function pendingClassChoices(c: CampaignState): string[] {
  return c.roster.filter(classChoicePending).map((s) => s.id);
}

/**
 * 일병 진급 때 병과를 고른다 (결정 37, 원작의 무작위 배정 대체). 병과 특성·첫 진급 능력치·기본 능력을 얻고 총을 맞춘다.
 * 출격 중인 대원은 고를 수 없다. 남은 경험치로 다음 계급이 되는 것은 다음 작전 뒤다(작전당 1계급).
 */
export function chooseClass(campaign: CampaignState, soldierId: string, classId: CombatClassId): MetaResult<{ notice: PromotionNotice }> {
  const src = campaign.roster.find((x) => x.id === soldierId);
  if (!src) return { ok: false, error: 'unknown_soldier' };
  if (!(COMBAT_CLASSES as readonly string[]).includes(classId)) return { ok: false, error: 'invalid_class' };
  if (!classChoicePending(src)) return { ok: false, error: 'no_class_choice' };
  if (campaign.activeMission?.squadIds.includes(soldierId)) return { ok: false, error: 'mission_in_progress' };
  const c = structuredClone(campaign);
  const s = c.roster.find((x) => x.id === soldierId)!;
  const notice = newNotice(s);
  const from = statSnapshot(s);
  adoptClassGun(c, s, classId);
  // 표적 우선순위: 신병 때 바꾸지 않았으면 병과 기본값을 채운다 (결정 39)
  if ((s.targetPriority ?? CLASS_DEFAULT_TARGET.rookie) === CLASS_DEFAULT_TARGET.rookie) s.targetPriority = CLASS_DEFAULT_TARGET[classId];
  s.classId = classId;
  notice.assignedClass = classId;
  const trait = classRule(classId).trait;
  s.maxHp += trait.maxHp;
  s.mobility += trait.mobility;
  s.defense += trait.defense;
  promoteOneRank(c, s, notice);
  finishNotice(notice, s, from);
  return { ok: true, campaign: c, notice };
}

function newNotice(s: SoldierRecord): PromotionNotice {
  return { soldierId: s.id, fromRank: s.rank, toRank: s.rank, aimGain: 0, statGains: { aim: 0, maxHp: 0, will: 0, mobility: 0 }, grantedAbilities: [] };
}

function statSnapshot(s: SoldierRecord): { aim: number; maxHp: number; will: number; mobility: number } {
  return { aim: s.aim, maxHp: s.maxHp, will: s.will, mobility: s.mobility };
}

function finishNotice(notice: PromotionNotice, s: SoldierRecord, from: { aim: number; maxHp: number; will: number; mobility: number }): void {
  notice.toRank = s.rank;
  notice.statGains = { aim: s.aim - from.aim, maxHp: s.maxHp - from.maxHp, will: s.will - from.will, mobility: s.mobility - from.mobility };
  notice.aimGain = notice.statGains.aim;
}

/**
 * 경험치가 다음 계급 기준을 넘었으면 진급시킨다(최대 maxSteps 계급). 캠페인 c 와 대원 s 를 직접 바꾼다(복사본에만 호출).
 * - 신병은 여기서 진급하지 않는다: 일병 경험치에 닿으면 병과 선택 대기(classChoicePending)가 되고 chooseClass 로 진급한다 (결정 37)
 * - 진급마다: 병과 성장 범위만큼 조준·체력·의지·기동력 상승(조준·의지 상한)
 * - 고정 능력 계급(일병·소령): 능력 자동 획득
 * - 병장: 병과 별명 부여
 */
export function promoteIfReady(c: CampaignState, s: SoldierRecord, maxSteps = MAX_PROMOTIONS_PER_MISSION): PromotionNotice | null {
  if (s.classId === 'rookie') return null;
  const from = statSnapshot(s);
  const notice = newNotice(s);
  let steps = 0;
  while (steps < maxSteps) {
    const need = nextRankXp(s);
    if (need === null || s.xp < need) break;
    promoteOneRank(c, s, notice);
    steps += 1;
  }
  if (steps === 0) return null;
  finishNotice(notice, s, from);
  return notice;
}

/** 한 계급 진급 (병과가 정해진 대원): 성장, 고정 능력, 별명 */
function promoteOneRank(c: CampaignState, s: SoldierRecord, notice: PromotionNotice): void {
  const rng = nextRng(c);
  {
    const g = classRule(s.classId).growth;
    // 훈련 "의지 단련 과정": 진급할 때 의지 추가 상승 (07 7절)
    const willBonus = c.training.reduce((n, id) => n + (findTraining(id)?.effect.willGrowthBonus ?? 0), 0);
    s.aim = Math.min(STAT_CAP.aim, s.aim + randInt(rng, g.aim[0], g.aim[1]));
    s.maxHp += randInt(rng, g.maxHp[0], g.maxHp[1]);
    s.will = Math.min(STAT_CAP.will, s.will + randInt(rng, g.will[0], g.will[1]) + willBonus);
    s.mobility += randInt(rng, g.mobility[0], g.mobility[1]);
    s.rank = (s.rank + 1) as RankIndex;
    // 고정 계급(일병·소령)의 능력은 모두 얻는다 (의무병 일병은 의무 장비 + 야전 지휘, 결정 45)
    if (FIXED_ABILITY_RANKS.includes(s.rank) && !s.enhance?.mech) {
      for (const a of abilityOptions(s.classId, s.rank)) {
        if (s.abilities.includes(a.id)) continue;
        s.abilities.push(a.id);
        notice.grantedAbilities.push(a.id);
      }
    }
    // 병과를 고른 뒤에만 진급하므로 여기서는 항상 전투 병과다
    if (s.rank === NICKNAME_RANK && s.nickname === undefined) {
      s.nickname = pick(rng, NICKNAMES[s.classId as CombatClassId]);
      notice.nickname = s.nickname;
    }
  }
}
