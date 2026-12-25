// 감응 재능과 성장 (강화 병사 09 6절) [잠정]. 시험 확률, 시험 결과, 쓴 만큼 오르는 단계. 결정적이고 화면을 모른다.
// 시험을 시작하고 능력을 고르는 일은 psiLab.ts, 강화 작업의 틀은 enhance.ts 가 맡는다.
import { PSI_LEVEL_XP, PSI_TEST, psiOptions } from '../content/psi';
import type { PsiLevel, SoldierRecord } from '../squad/contract';
import { nextRng } from './random';
import type { CampaignState } from './types';

/** 감응병인가 (재능이 확인된 대원) */
export function isPsiSoldier(s: SoldierRecord): boolean {
  return s.enhance?.psi?.gifted === true;
}

const failedTests = (s: SoldierRecord): number => (s.enhance?.psi && !s.enhance.psi.gifted ? s.enhance.psi.tests : 0);

/**
 * 시험에서 재능이 나올 확률(%). 의지가 높을수록 높다. 명단에 감응병이 아직 없으면 지금 명단의 떨어진 시험마다 모두의 확률이 함께 오르고,
 * 감응병이 있으면 자기가 떨어진 횟수만 든다. 화면이 시험 전에 이 값을 그대로 보여 주고, 시험은 그 값으로 판정한다 (EnhanceJob.chance)
 */
export function psiChance(c: CampaignState, s: SoldierRecord): number {
  const bonus = c.roster.some(isPsiSoldier) ? failedTests(s) * PSI_TEST.retry : c.roster.reduce((n, x) => n + failedTests(x), 0) * PSI_TEST.search;
  return Math.round(Math.min(PSI_TEST.max, Math.max(PSI_TEST.min, s.will + PSI_TEST.willOffset + bonus)));
}

/** 끝난 시험의 결과를 적는다 (복사본에만 호출). 재능이 없어도 시험 횟수만 남고 대원에게 손해는 없다 */
export function finishPsiTest(c: CampaignState, s: SoldierRecord, chance = psiChance(c, s)): boolean {
  if (s.enhance?.mech || isPsiSoldier(s)) return false;
  const gifted = nextRng(c).next() * 100 < chance;
  const tests = (s.enhance?.psi?.tests ?? 0) + 1;
  s.enhance = { ...s.enhance, psi: { gifted, tests, level: gifted ? 1 : 0, xp: 0, picks: [] } };
  return gifted;
}

/** 다음 단계까지 필요한 누계 횟수. 최고 단계거나 감응병이 아니면 null */
export function nextPsiXp(s: SoldierRecord): number | null {
  const level = s.enhance?.psi?.level ?? 0;
  return level === 1 ? PSI_LEVEL_XP[2] : level === 2 ? PSI_LEVEL_XP[3] : null;
}

/** 작전에서 감응을 쓴 만큼 성장시킨다 (복사본에만 호출). 단계가 올랐으면 true. 병과 경험치와 계급은 건드리지 않는다 */
export function gainPsi(s: SoldierRecord, uses: number): boolean {
  const p = s.enhance?.psi;
  if (!p?.gifted || uses <= 0) return false;
  const before = p.level;
  p.xp += uses;
  p.level = p.xp >= PSI_LEVEL_XP[3] ? 3 : p.xp >= PSI_LEVEL_XP[2] ? 2 : 1;
  return p.level > before;
}

/** 아직 고르지 않은 2택 단계 (낮은 단계부터) */
export function pendingPsiLevels(s: SoldierRecord): PsiLevel[] {
  const p = s.enhance?.psi;
  if (!p?.gifted) return [];
  return ([2, 3] as const).filter((l) => l <= p.level && !psiOptions(l).some((a) => p.picks.includes(a.id)));
}
