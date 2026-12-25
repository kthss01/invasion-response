// 감응 시험실 화면의 표시 데이터 (강화 병사 09 6절). 기지 규칙(src/meta/psiLab.ts, psiTalent.ts)을 읽어 화면이 쓰는 값만 만든다.
import { findPsiAbility, PSI_TEST, psiAbilitiesOf, psiOptions } from '../../content/psi';
import { enhanceJobOf, hasFacility, META_ERROR_TEXT, nextPsiXp, pendingPsiLevels, psiBlock, psiChance, psiSlotsLeft, type CampaignState } from '../../meta';
import type { SoldierRecord } from '../../squad/contract';

export interface PsiAbilityLine {
  id: string;
  name: string;
  desc: string;
}

export interface PsiLabView {
  /** 감응 시험실이 있는가. 없으면 안내만 보여 준다 */
  built: boolean;
  slots: number;
  slotsLeft: number;
  days: number;
  /** 시험 받을 수 있는 대원 (확률 높은 순). block = 지금 안 되는 이유 */
  candidates: { soldier: SoldierRecord; chance: number; failed: number; block: string | null }[];
  running: { soldier: SoldierRecord; days: number; daysLeft: number }[];
  gifted: {
    soldier: SoldierRecord;
    level: number;
    xp: number;
    /** 다음 단계에 필요한 누계 횟수. 최고 단계면 null */
    next: number | null;
    abilities: PsiAbilityLine[];
    /** 골라야 할 2택 (낮은 단계부터) */
    choices: { level: number; options: PsiAbilityLine[] }[];
  }[];
}

const line = (id: string): PsiAbilityLine => {
  const a = findPsiAbility(id)!;
  return { id, name: a.name, desc: a.description };
};

export function buildPsiLab(c: CampaignState): PsiLabView {
  const testing = (s: SoldierRecord): boolean => enhanceJobOf(c, s.id)?.kind === 'psi';
  return {
    built: hasFacility(c, 'psi-lab'),
    slots: PSI_TEST.slots,
    slotsLeft: psiSlotsLeft(c),
    days: PSI_TEST.days,
    candidates: c.roster
      .filter((s) => !s.enhance?.mech && !s.enhance?.psi?.gifted && !testing(s))
      .map((s) => {
        const e = psiBlock(c, s);
        return { soldier: s, chance: psiChance(c, s), failed: s.enhance?.psi?.tests ?? 0, block: e ? META_ERROR_TEXT[e] : null };
      })
      .sort((a, b) => Number(a.block !== null) - Number(b.block !== null) || b.chance - a.chance),
    running: c.enhanceJobs.filter((j) => j.kind === 'psi').flatMap((j) => {
      const soldier = c.roster.find((s) => s.id === j.soldierId);
      return soldier ? [{ soldier, days: j.days, daysLeft: j.daysLeft }] : [];
    }),
    gifted: c.roster.flatMap((s) => {
      const p = s.enhance?.psi;
      if (!p?.gifted) return [];
      return [{ soldier: s, level: p.level, xp: p.xp, next: nextPsiXp(s), abilities: psiAbilitiesOf(p).map(line), choices: pendingPsiLevels(s).map((l) => ({ level: l, options: psiOptions(l).map((a) => line(a.id)) })) }];
    }),
  };
}

/** 감응을 알고 있는가: 감응 신호 분석을 시작했거나, 시험실이 있거나, 시험을 받아 본 대원이 있다 */
export function psiKnown(c: CampaignState): boolean {
  return c.research.done.includes('analysis:psi') || c.research.started['analysis:psi'] !== undefined || hasFacility(c, 'psi-lab') || c.roster.some((s) => s.enhance?.psi !== undefined);
}

/** 고른 대원 가운데 한 명이라도 재능이 나올 확률(%) */
export function anyChance(chances: readonly number[]): number {
  return Math.round((1 - chances.reduce((a, p) => a * (1 - p / 100), 1)) * 100);
}
