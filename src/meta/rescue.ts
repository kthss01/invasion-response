// 구조한 사람: 영입 후보 만들기, 대원 영입, 시민 귀향, 협약 지원 대원 (결정 50).
// - 후보는 수송기에 실제로 탄 생존자(MissionReport.rescue.boarded)에게서만 나온다.
// - 무작위는 미션 시드 + 생존자 번호로만 만든다. rngCounter 를 쓰지 않아 다른 사건을 흔들지 않는다.
// - 후보는 만료되지 않는다. 영입에는 비용이 없고, 입대를 원하지 않는 사람은 영입할 수 없다.
import { RANK_XP, RECRUIT, RECRUIT_STATS } from '../content/classes';
import { FAMILY_NAMES, GIVEN_NAMES } from '../content/names';
import { BACKGROUNDS, RESCUE_RULES, RESCUE_SUPPORT, findAptitude } from '../content/rescue';
import { RESCUE_CIVILIANS } from '../content/rescueMission';
import { findStrategyRegion } from '../content/strategy';
import { Rng } from '../core/rng';
import type { DeployedSoldier, MissionOffer, MissionReport, SoldierRecord } from '../squad/contract';
import { gain, rookieRecord, toDeployed, trainingEffects } from './campaign';
import { mixSeed, pick, randInt } from './random';
import { applyPanic, readySoldiers, regionState } from './strategy';
import type { CampaignState, MetaResult, RescueCandidate } from './types';

const CANDIDATE_SALT = 0x5e5d;
const SUPPORT_PREFIX = 'support_';

// ─── 협약 지원 대원 (막힘 방지) ───────────────────────────

/** 이 미션에 나가면 함께 가는 협약 지원 대원 수. 구조 요청에서 출격 가능 대원이 모자랄 때만 있다 */
export function supportCount(c: CampaignState, offer: Pick<MissionOffer, 'origin'>): number {
  return offer.origin === 'rescue' ? Math.max(0, RESCUE_SUPPORT.fillTo - readySoldiers(c)) : 0;
}

export function isSupportSoldier(id: string): boolean {
  return id.startsWith(SUPPORT_PREFIX);
}

const mid = (r: readonly [number, number]): number => Math.round((r[0] + r[1]) / 2);

/** 신병 평균 능력의 지원 대원. 명단에 들어가지 않는다 */
export function supportSquad(n: number): DeployedSoldier[] {
  const stats = { aim: mid(RECRUIT_STATS.aim), maxHp: mid(RECRUIT_STATS.maxHp), mobility: mid(RECRUIT_STATS.mobility), will: mid(RECRUIT_STATS.will) };
  return Array.from({ length: n }, (_, i) => toDeployed(rookieRecord(`${SUPPORT_PREFIX}${i + 1}`, `지원 대원 ${i + 1}`, stats)));
}

// ─── 후보 ────────────────────────────────────────────────

/** 보고에서 믿을 수 있는 생존자 번호만 남긴다: 정수, 범위 안, 중복 없음, 전멸이면 없음 */
export function rescuedIndices(offer: MissionOffer, report: MissionReport): number[] {
  if (offer.story || offer.kind !== 'rescue' || report.outcome === 'failed' || !report.rescue) return [];
  const ok = report.rescue.boarded.filter((i) => Number.isInteger(i) && i >= 0 && i < RESCUE_CIVILIANS);
  return [...new Set(ok)].sort((a, b) => a - b);
}

/** 구한 사람을 후보로 더한다 (복사본에만). 더한 후보를 돌려준다 */
export function addCandidates(c: CampaignState, offer: MissionOffer, report: MissionReport): RescueCandidate[] {
  const used = new Set([...c.roster, ...c.memorial, ...c.rescue.candidates].map((p) => p.name));
  const added = rescuedIndices(offer, report).map((index): RescueCandidate => {
    const rng = new Rng(mixSeed(mixSeed(offer.seed, CANDIDATE_SALT), index));
    let name = '';
    for (let tries = 0; tries < 8; tries++) {
      name = pick(rng, FAMILY_NAMES) + pick(rng, GIVEN_NAMES);
      if (!used.has(name)) break;
    }
    used.add(name);
    const background = pick(rng, BACKGROUNDS);
    const bonus = findAptitude(background.aptitude)!.bonus;
    const candidate: RescueCandidate = {
      id: `s${c.nextSoldierSerial}`,
      name,
      background: background.id,
      aptitude: background.aptitude,
      willing: rng.next() < RESCUE_RULES.willingChance,
      aim: randInt(rng, ...RECRUIT_STATS.aim) + (bonus.aim ?? 0),
      maxHp: randInt(rng, ...RECRUIT_STATS.maxHp) + (bonus.maxHp ?? 0),
      mobility: randInt(rng, ...RECRUIT_STATS.mobility) + (bonus.mobility ?? 0),
      will: randInt(rng, ...RECRUIT_STATS.will) + (bonus.will ?? 0),
      missionId: offer.id,
      missionTitle: offer.title,
      rescuedDay: c.day,
      calmed: false,
      ...(offer.regionId !== undefined ? { regionId: offer.regionId } : {}),
    };
    c.nextSoldierSerial += 1;
    return candidate;
  });
  // 명단이 바닥났는데 아무도 원하지 않으면 다시 막힌다. 첫 사람은 돕겠다고 나선다
  if (added.length > 0 && c.roster.length < RESCUE_RULES.sureVolunteerBelow && !added.some((x) => x.willing)) added[0].willing = true;
  c.rescue.candidates.push(...added);
  return added;
}

/** 후보를 대원으로 영입한다. 비용은 없다. 명단이 가득 차면 후보는 그대로 남는다 */
export function enlistCandidate(campaign: CampaignState, candidateId: string): MetaResult<{ soldier: SoldierRecord }> {
  const found = campaign.rescue.candidates.find((x) => x.id === candidateId);
  if (!found) return { ok: false, error: 'unknown_candidate' };
  if (!found.willing) return { ok: false, error: 'candidate_unwilling' };
  if (campaign.roster.length >= RECRUIT.rosterMax) return { ok: false, error: 'roster_full' };
  const c = structuredClone(campaign);
  c.rescue.candidates = c.rescue.candidates.filter((x) => x.id !== candidateId);
  c.rescue.enlisted += 1;
  const soldier = rookieRecord(found.id, found.name, found);
  // 선발 입대 과정: 일병 경험치로 입대한다. 병영에서 바로 병과를 골라 일병이 된다 (결정 37)
  if (trainingEffects(c).recruitRank1) soldier.xp = RANK_XP[1];
  c.roster.push(soldier);
  return { ok: true, campaign: c, soldier: structuredClone(soldier) };
}

/** 귀향 보상: 지역 공포 −1 또는 시료 */
export type ReturnReward = { kind: 'panic'; regionId: string } | { kind: 'sample'; amount: number };

/** 지금 귀향시키면 받을 보상 (화면 미리보기와 규칙이 같은 함수를 쓴다) */
export function returnReward(c: CampaignState, candidate: RescueCandidate): ReturnReward {
  const r = candidate.regionId && !candidate.calmed ? regionState(c.strategy, candidate.regionId) : undefined;
  if (r && !r.left && r.panic > 0) return { kind: 'panic', regionId: r.id };
  return { kind: 'sample', amount: RESCUE_RULES.returnSample };
}

/** 후보를 시민으로 돌려보낸다. 지역 공포는 작전마다 한 번만 낮아지고, 그 밖에는 가족이 모은 시료를 받는다 */
export function returnCandidate(campaign: CampaignState, candidateId: string): MetaResult<{ name: string; reward: ReturnReward }> {
  const found = campaign.rescue.candidates.find((x) => x.id === candidateId);
  if (!found) return { ok: false, error: 'unknown_candidate' };
  const c = structuredClone(campaign);
  const reward = returnReward(c, found);
  c.rescue.candidates = c.rescue.candidates.filter((x) => x.id !== candidateId);
  c.rescue.returned += 1;
  if (reward.kind === 'panic') {
    applyPanic(c, { kind: 'civilianReturned', regionId: reward.regionId });
    for (const x of c.rescue.candidates) if (x.missionId === found.missionId) x.calmed = true;
  } else gain(c, { sample: reward.amount });
  return { ok: true, campaign: c, name: found.name, reward };
}

export function candidateRegionName(candidate: Pick<RescueCandidate, 'regionId'>): string {
  return (candidate.regionId && findStrategyRegion(candidate.regionId)?.name) || '지역 미상';
}

