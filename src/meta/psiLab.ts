// 감응 시험실 (강화 병사 09 6절) [잠정]: 여러 명을 한 번에 시험하고, 단계가 오른 감응병의 능력을 고른다.
import { findPsiAbility, PSI_TEST } from '../content/psi';
import type { SoldierRecord } from '../squad/contract';
import { beginEnhance, enhanceBlock } from './enhance';
import { isPsiSoldier, pendingPsiLevels, psiChance } from './psiTalent';
import type { CampaignState, MetaError, MetaResult } from './types';

/** 지금 비어 있는 시험 자리 */
export function psiSlotsLeft(c: CampaignState): number {
  return Math.max(0, PSI_TEST.slots - c.enhanceJobs.filter((j) => j.kind === 'psi').length);
}

/** 이 대원을 시험할 수 없는 이유. 없으면 null. 떨어진 대원은 다시 시험할 수 있다 */
export function psiBlock(c: CampaignState, s: SoldierRecord): MetaError | null {
  if (isPsiSoldier(s)) return 'psi_gifted';
  return enhanceBlock(c, s, 'psi') ?? (psiSlotsLeft(c) < 1 ? 'psi_slots_full' : null);
}

/** 고른 대원을 함께 시험한다. 한 명이라도 안 되면 아무도 시작하지 않는다 */
export function beginPsiTests(campaign: CampaignState, soldierIds: readonly string[]): MetaResult<{ started: string[] }> {
  const ids = [...new Set(soldierIds)];
  if (ids.length === 0) return { ok: false, error: 'unknown_soldier' };
  if (ids.length > psiSlotsLeft(campaign)) return { ok: false, error: 'psi_slots_full' };
  let c = campaign;
  for (const id of ids) {
    const s = c.roster.find((x) => x.id === id);
    if (!s) return { ok: false, error: 'unknown_soldier' };
    const block = psiBlock(c, s);
    if (block) return { ok: false, error: block };
    const r = beginEnhance(c, id, { kind: 'psi', days: PSI_TEST.days, chance: psiChance(c, s) }, {});
    if (!r.ok) return r;
    c = r.campaign;
  }
  return { ok: true, campaign: c, started: ids };
}

/** 2·3단계의 2택에서 하나를 고른다. 한 번 고르면 바꾸지 않는다 */
export function choosePsiAbility(campaign: CampaignState, soldierId: string, abilityId: string): MetaResult {
  const src = campaign.roster.find((x) => x.id === soldierId);
  if (!src) return { ok: false, error: 'unknown_soldier' };
  const def = findPsiAbility(abilityId);
  if (!def || !pendingPsiLevels(src).some((l) => l === def.level)) return { ok: false, error: 'invalid_psi_choice' };
  const c = structuredClone(campaign);
  c.roster.find((x) => x.id === soldierId)!.enhance!.psi!.picks.push(def.id);
  return { ok: true, campaign: c };
}
