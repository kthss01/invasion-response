// 느린 일반 모집 (결정 84): 재료를 내고 신청하면 정한 날 뒤 평범한 신병 한 명이 예비 인원으로 온다. 한 번에 한 건만 진행한다.
// - 구조 작전(rescue.ts)이 기본이다. 구조한 사람은 바로 합류하고 적성과 생존 경험이 있다.
// - 협약 지원 대원(막힘 방지)과는 따로 논다. 지원 대원은 출격 가능한 대원이 모자랄 때 구조 요청에만 함께 간다.
// - 무작위는 시드 + 대원 일련번호로만 만든다. rngCounter 를 쓰지 않아 다른 사건을 흔들지 않는다.
import { RECRUIT } from '../content/classes';
import { RECRUITMENT } from '../content/recruitment';
import { Rng } from '../core/rng';
import type { SoldierRecord } from '../squad/contract';
import { canAfford, pay, recruitExperience, rollRecruit } from './campaign';
import { mixSeed } from './random';
import type { CampaignState, MetaError, MetaResult } from './types';

const RECRUIT_SALT = 0x5e61;

/** 지금 신청할 수 없는 까닭 (가능하면 null) */
export function recruitBlock(c: CampaignState): MetaError | null {
  if (c.recruitOrder) return 'recruit_in_progress';
  if (c.roster.length >= RECRUIT.rosterMax) return 'roster_full';
  return canAfford(c, RECRUITMENT.cost) ? null : 'not_enough_materials';
}

export function requestRecruit(campaign: CampaignState): MetaResult {
  const block = recruitBlock(campaign);
  if (block) return { ok: false, error: block };
  const c = structuredClone(campaign);
  pay(c, RECRUITMENT.cost);
  c.recruitOrder = { days: RECRUITMENT.days, daysLeft: RECRUITMENT.days };
  return { ok: true, campaign: c };
}

/** 하루 진행 (복사본에만). 도착한 신병을 돌려준다. 그사이 명단이 가득 찼으면 자리가 날 때까지 기다린다 */
export function advanceRecruitDay(c: CampaignState): SoldierRecord[] {
  if (!c.recruitOrder) return [];
  c.recruitOrder.daysLeft = Math.max(0, c.recruitOrder.daysLeft - 1);
  if (c.recruitOrder.daysLeft > 0 || c.roster.length >= RECRUIT.rosterMax) return [];
  const soldier = rollRecruit(c, new Rng(mixSeed(mixSeed(c.seed, RECRUIT_SALT), c.nextSoldierSerial)));
  soldier.xp = recruitExperience(c);
  c.roster.push(soldier);
  c.recruitOrder = null;
  return [structuredClone(soldier)];
}
