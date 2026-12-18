// 진급: 경험치 → 계급, 첫 진급 때 병과 무작위 배정(적은 병과에 가중), 계급마다 능력 2택 1, 진급 때 조준 상승.
import { AIM, COMBAT_CLASSES, MAX_RANK, RANKS, abilityOptions, findClass } from '../content/classes';
import type { AbilityDef, CombatClassId } from '../content/classes';
import type { RankIndex, SoldierRecord } from '../squad/contract';
import { nextRng, randInt } from './random';
import type { CampaignState, MetaResult, PromotionNotice } from './types';

/** 작전 경험치 [잠정]. 뱀서 전투는 처치 수가 많으므로 처치 경험치에 상한을 둔다. */
export const MISSION_XP = {
  perKill: 1,
  killCap: 60,
  /** 작전 결과별 완료 보너스 */
  bonus: { success: 30, aborted: 10, failed: 0 },
} as const;

/** 한 작전에서 오를 수 있는 최대 계급 수 [잠정]. 남은 경험치는 다음 작전 뒤 진급에 쓰인다. */
export const MAX_PROMOTIONS_PER_MISSION = 1;

/** 다음 계급까지 필요한 누적 경험치. 최고 계급이면 null */
export function nextRankXp(s: SoldierRecord): number | null {
  return s.rank >= MAX_RANK ? null : RANKS[s.rank + 1].xp;
}

/** 아직 고르지 않은 능력이 있는 계급 목록 (낮은 계급부터) */
export function pendingAbilityRanks(s: SoldierRecord): RankIndex[] {
  const out: RankIndex[] = [];
  for (let r = s.abilities.length + 1; r <= s.rank; r++) out.push(r as RankIndex);
  return out;
}

/** 지금 고를 수 있는 능력 2개. 고를 것이 없으면 빈 배열 */
export function pendingAbilityChoices(s: SoldierRecord): AbilityDef[] {
  const [rank] = pendingAbilityRanks(s);
  return rank === undefined ? [] : abilityOptions(s.classId, rank);
}

/** 가장 낮은 미선택 계급의 능력을 고른다. 2택 중 하나만 허용한다. */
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
 * 첫 진급 병과 배정 가중치: 명단에 적은 병과일수록 무겁다. weight = 1 / (1 + 그 병과 인원).
 * XCOM: EU 의 "수가 적은 병과에 가중" 규칙을 옮긴 것이다(정확한 원작 공식은 [추정]).
 */
export function classAssignmentWeights(roster: readonly SoldierRecord[], excludeId?: string): Record<CombatClassId, number> {
  const weights = {} as Record<CombatClassId, number>;
  for (const cls of COMBAT_CLASSES) {
    const count = roster.filter((s) => s.id !== excludeId && s.classId === cls).length;
    weights[cls] = 1 / (1 + count);
  }
  return weights;
}

/**
 * 경험치가 다음 계급 기준을 넘었으면 진급시킨다(최대 maxSteps 계급). 캠페인 c 와 대원 s 를 직접 바꾼다(복사본에만 호출).
 * 진급마다 병과의 조준 상승폭만큼 조준이 오르고(상한 AIM.cap), 신병의 첫 진급에서 병과가 배정된다.
 */
export function promoteIfReady(c: CampaignState, s: SoldierRecord, maxSteps = MAX_PROMOTIONS_PER_MISSION): PromotionNotice | null {
  const fromRank = s.rank;
  const fromAim = s.aim;
  let assignedClass: PromotionNotice['assignedClass'];
  let steps = 0;
  while (steps < maxSteps) {
    const need = nextRankXp(s);
    if (need === null || s.xp < need) break;
    const rng = nextRng(c);
    if (s.classId === 'rookie') {
      const cls = rng.weighted(classAssignmentWeights(c.roster, s.id));
      s.classId = cls;
      assignedClass = cls;
    }
    const [lo, hi] = findClass(s.classId).aimGainPerRank;
    s.aim = Math.min(AIM.cap, s.aim + randInt(rng, lo, hi));
    s.rank = (s.rank + 1) as RankIndex;
    steps += 1;
  }
  if (steps === 0) return null;
  const notice: PromotionNotice = { soldierId: s.id, fromRank, toRank: s.rank, aimGain: s.aim - fromAim };
  if (assignedClass) notice.assignedClass = assignedClass;
  return notice;
}
