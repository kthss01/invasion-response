// 감응 시험실 화면의 표시 데이터 (강화 병사 09 6절). 기지 규칙(src/meta/psiLab.ts, psiTalent.ts)을 읽어 화면이 쓰는 값만 만든다.
import { findPsiAbility, PSI_BALANCE, PSI_LEVEL_XP, PSI_TEST, psiAbilitiesOf, psiOptions } from '../../content/psi';
import { enhanceJobOf, hasFacility, META_ERROR_TEXT, nextPsiXp, pendingPsiLevels, psiBlock, psiChance, psiSlotsLeft, type CampaignState } from '../../meta';
import type { SoldierRecord } from '../../squad/contract';

export interface PsiAbilityLine {
  /** 능력 ID. 장면 그림(presentation/stage)의 ID 이기도 하다 */
  id: string;
  name: string;
  desc: string;
  /** 언제 나가는가 한 줄 (캠페인의 일반 작전 = 뱀서 전환을 켠 런의 값) */
  when: string;
  /** 아이콘 ID (hud/abilityIcons) */
  icon: string;
}

export interface PsiLabView {
  /** 감응 시험실이 있는가. 없으면 안내만 보여 준다 */
  built: boolean;
  slots: number;
  slotsLeft: number;
  days: number;
  /** 떨어진 시험 한 번마다 오르는 확률(%p)과 그 상한(%). searching = 아직 감응병이 없어 모두의 확률이 함께 오른다 */
  stepUp: number;
  maxChance: number;
  searching: boolean;
  /** 시험 받을 수 있는 대원 (확률 높은 순). block = 지금 안 되는 이유. bonus = chance 가운데 떨어진 시험으로 오른 몫 */
  candidates: { soldier: SoldierRecord; chance: number; bonus: number; failed: number; block: string | null }[];
  /** chance = 시작할 때 보여 준 확률 (그 값으로 판정한다) */
  running: { soldier: SoldierRecord; days: number; daysLeft: number; chance: number }[];
  gifted: {
    soldier: SoldierRecord;
    level: number;
    xp: number;
    /** 다음 단계에 필요한 누계 횟수. 최고 단계면 null */
    next: number | null;
    abilities: PsiAbilityLine[];
    /** 골라야 할 2택 (낮은 단계부터) */
    choices: { level: number; options: PsiAbilityLine[] }[];
    /** 1~3단계의 길: 가진 능력(own), 골라야 할 단계(pending), 아직 닫힌 단계(locked). at = 그 단계가 열리는 누계 횟수 */
    path: PsiStepView[];
  }[];
}

export interface PsiStepView {
  level: number;
  at: number;
  state: 'own' | 'pending' | 'locked';
  /** 가진 능력 (own 일 때) */
  ability?: PsiAbilityLine;
  /** 그 단계의 선택지 */
  options: PsiAbilityLine[];
}

function psiPath(p: { level: number; picks: readonly string[] }): PsiStepView[] {
  return ([1, 2, 3] as const).map((level) => {
    const options = psiOptions(level).map((a) => line(a.id));
    const own = options.length === 1 ? options[0] : options.find((o) => p.picks.includes(o.id));
    const at = level === 1 ? 0 : PSI_LEVEL_XP[level];
    if (level > p.level) return { level, at, state: 'locked', options };
    return own ? { level, at, state: 'own', ability: own, options } : { level, at, state: 'pending', options };
  });
}

/** 언제 나가는가: 규칙(simulation/psiCrowd.ts)의 조건을 짧게 옮긴 글 [잠정] */
const C = PSI_BALANCE.crowd;
const PSI_WHEN: Readonly<Record<string, string>> = {
  psi_rupture: `무리 ${C.lift.min}기 이상이 몰리거나 강한 적이 보이면`,
  psi_courage: `대원 곁 ${C.courage.nearRadius} 안에 적 ${C.courage.nearCount}기 이상`,
  psi_dread: `반경 ${C.dread.checkRadius} 안에 무리 ${C.dread.count}기 이상`,
  psi_ward: `탄·돌진이 오거나 둘레에 적 ${C.ward.near}기 이상`,
  psi_dominate: '정예가 보이거나 무리가 많으면',
  psi_rift: '마지막 작전에서만',
};

const line = (id: string): PsiAbilityLine => {
  const a = findPsiAbility(id)!;
  const t = { ...a.trigger, ...C.times[a.id] };
  return { id, name: a.name, desc: a.description, when: `${t.cooldownSec}초마다${t.durationSec ? ` · ${t.durationSec}초 지속` : ''} · ${PSI_WHEN[id] ?? ''}`, icon: a.icon };
};

/** 떨어진 시험이 없을 때의 확률(%): 의지만으로 정해지는 몫 */
const baseChance = (s: SoldierRecord): number => Math.round(Math.min(PSI_TEST.max, Math.max(PSI_TEST.min, s.will + PSI_TEST.willOffset)));

export function buildPsiLab(c: CampaignState): PsiLabView {
  const testing = (s: SoldierRecord): boolean => enhanceJobOf(c, s.id)?.kind === 'psi';
  const searching = !c.roster.some((s) => s.enhance?.psi?.gifted);
  return {
    built: hasFacility(c, 'psi-lab'),
    slots: PSI_TEST.slots,
    slotsLeft: psiSlotsLeft(c),
    days: PSI_TEST.days,
    stepUp: searching ? PSI_TEST.search : PSI_TEST.retry,
    maxChance: PSI_TEST.max,
    searching,
    candidates: c.roster
      .filter((s) => !s.enhance?.mech && !s.enhance?.psi?.gifted && !testing(s))
      .map((s) => {
        const e = psiBlock(c, s);
        const chance = psiChance(c, s);
        return { soldier: s, chance, bonus: Math.max(0, chance - baseChance(s)), failed: s.enhance?.psi?.tests ?? 0, block: e ? META_ERROR_TEXT[e] : null };
      })
      .sort((a, b) => Number(a.block !== null) - Number(b.block !== null) || b.chance - a.chance),
    running: c.enhanceJobs.filter((j) => j.kind === 'psi').flatMap((j) => {
      const soldier = c.roster.find((s) => s.id === j.soldierId);
      return soldier ? [{ soldier, days: j.days, daysLeft: j.daysLeft, chance: j.chance ?? psiChance(c, soldier) }] : [];
    }),
    gifted: c.roster.flatMap((s) => {
      const p = s.enhance?.psi;
      if (!p?.gifted) return [];
      return [{ soldier: s, level: p.level, xp: p.xp, next: nextPsiXp(s), abilities: psiAbilitiesOf(p).map(line), choices: pendingPsiLevels(s).map((l) => ({ level: l, options: psiOptions(l).map((a) => line(a.id)) })), path: psiPath(p) }];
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
