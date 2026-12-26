// 작전실: 미션 목록 생성, 출격(chooseMission → RunLaunch), 작전 결과 반영(applyMissionReport).
import { campaignRuleFields } from '../content/campaignRules';
import { grantFinalPsi } from '../content/psi';
import { isOfficerRank } from '../content/classes';
import { GENERAL_EXTRA_REWARDS, STORY_CHAPTER_COUNT, STORY_MISSIONS, storyMissionPlayable } from '../content/missions';
import type { StoryMissionDef } from '../content/missions';
import { MISSION_HOURS, findEnemyResearch, isStoreKey } from '../content/research';
import { RESCUE_SUPPORT } from '../content/rescue';
import { PANIC, RESOURCE_MISSION } from '../content/strategy';
import { GROUND_THREAT } from '../content/ufos';
import { GENE_FX, hasGene } from '../content/genes';
import { gelCansFor } from './gel';
import type { MaterialId, MissionKind, MissionOffer, MissionReport, ResourceBag, RunLaunch, SoldierRunResult } from '../squad/contract';
import { MATERIAL_IDS, addKey, addStock, countedLoadoutItems, gain, toDeployed, trainingEffects } from './campaign';
import { alienStage, crashSalvage } from './air';
import { advanceCampaignHours } from './base';
import { canDeploy } from './enhance';
import { squadSeats } from './mech';
import { fatigueStage } from '../content/fatigue';
import { addSortieFatigue } from './fatigue';
import { foundryMods } from './foundry';
import { recordSortie, squadBenefit, squadPlan } from './squads';
import { squadPerks } from '../content/squadLevels';
import { captiveCount, containmentCapacity, hasFacility } from './research';
import { MISSION_XP, classChoicePending, promoteIfReady } from './promotion';
import { gainPsi } from './psiTalent';
import { nextRng } from './random';
import type { Rng } from '../core/rng';
import { addCandidates, isSupportSoldier, supportCount, supportSquad } from './rescue';
import { applyPanic, createAbductionGroup, ensureRescueMission, ignoreAbductionGroup, missionResultPanic, missionRewards, syncThreat } from './strategy';
import type { StrategyEvent } from './strategy';
import type { CampaignState, LeftBehind, MemorialEntry, MetaResult, MissionDebrief } from './types';


/** 부상 기간(작전 수) [잠정] = 1 + 쓰러진 횟수 + 받은 피해 / damagePerMission, 범위 [min, max] */
export const WOUND = { damagePerMission: 100, min: 1, max: 5 } as const;

/** 작전 기록 보관 개수 (저장 크기 제한) */
export const LOG_LIMIT = 100;

// ─── 목록 ───────────────────────────────────────────────

/** 작전실에 보일 미션 목록 (스토리 미션이 있으면 맨 앞) */
export function listMissions(c: CampaignState): MissionOffer[] {
  return c.missions.slice();
}

/** 스토리 관문 충족 상태 (05 4.6). 화면은 missing 목록으로 "다음 단계"를 안내한다 */
export interface StoryGateStatus {
  gate: number;
  met: boolean;
  missingResearch: string[];
  missingFacilities: string[];
  missingItems: Record<string, number>;
  /** 아직 못 채운 전략층 조건 (G1 첫 격추). 화면 문구 */
  missingStrategy: string[];
  /** 전략층 조건 표시 문구 (판정 조건이 없는 G6 은 표시만) */
  pendingStrategy?: string;
}

export function storyGateStatus(c: CampaignState, def: StoryMissionDef): StoryGateStatus {
  const g = def.gate;
  const missingItems: Record<string, number> = {};
  for (const [id, n] of Object.entries(g.items)) {
    const have = c.inventory[id] ?? 0;
    if (have < n) missingItems[id] = n - have;
  }
  const status: StoryGateStatus = {
    gate: g.gate,
    met: false,
    missingResearch: g.research.filter((id) => !c.research.done.includes(id)),
    missingFacilities: g.facilities.filter((f) => !hasFacility(c, f)),
    missingItems,
    missingStrategy: g.firstShootdown && c.ufosShotDown < 1 ? [g.pendingStrategy ?? '첫 비행체 격추'] : [],
  };
  status.met =
    status.missingResearch.length === 0 && status.missingFacilities.length === 0 && Object.keys(missingItems).length === 0 && status.missingStrategy.length === 0;
  if (g.pendingStrategy !== undefined) status.pendingStrategy = g.pendingStrategy;
  return status;
}

/** 다음 스토리 미션 정의, 실행 가능 여부(챕터 데이터), 관문 상태. 캠페인을 다 끝냈으면 null */
export function nextStoryMission(c: CampaignState): { def: StoryMissionDef; playable: boolean; gate: StoryGateStatus } | null {
  const def = STORY_MISSIONS[c.storyProgress];
  return def ? { def, playable: storyMissionPlayable(def), gate: storyGateStatus(c, def) } : null;
}

export function campaignComplete(c: CampaignState): boolean {
  return c.storyProgress >= STORY_CHAPTER_COUNT;
}

/** 전략층 이전의 일반 미션 (저장 형식 6 이하에서 넘어온 것). 하나를 고르면 나머지가 사라진다 */
function isLegacyGeneral(m: MissionOffer): boolean {
  return !m.story && m.origin === undefined;
}

/**
 * 미션 목록을 갱신한다(복사본에만 호출).
 * - 스토리: 다음 챕터가 실행 가능하고 관문이 열렸고 목록에 없으면 넣는다. 챕터 데이터가 아직 없거나 관문이 닫혀 있으면
 *   넣지 않는다(nextStoryMission 으로 "준비 중"·"다음 단계" 표시). 한 번 나온 스토리 미션은 관문 조건이 나중에 깨져도 남는다.
 * - 납치: forceGenerals 이면(새 캠페인) 첫 납치 3곳 묶음을 만든다. 그 밖의 납치·테러는 전략층 일정(월 2회·짝수 달)으로만 생긴다
 *   (04 3.6, src/meta/strategy). 전략층 이전처럼 "남은 일반 미션이 없으면 새로 만든다"는 규칙은 없앴다.
 */
export function refreshMissions(c: CampaignState, forceGenerals: boolean): void {
  const story = nextStoryMission(c);
  c.missions = c.missions.filter((m) => !m.story || (story !== null && m.chapterId === story.def.chapterId));
  if (story && story.playable && story.gate.met && !c.missions.some((m) => m.story)) {
    c.missions.unshift(createStoryOffer(nextRng(c), story.def));
  }
  if (forceGenerals) {
    c.missions = c.missions.filter((m) => !isLegacyGeneral(m) && m.origin !== 'abduction').concat(generateGeneralMissions(c));
  }
}

function createStoryOffer(rng: Rng, def: StoryMissionDef): MissionOffer {
  return {
    id: `story_${def.number}`,
    kind: def.kind,
    title: def.title,
    region: def.region,
    difficulty: def.difficulty,
    story: true,
    chapterId: def.chapterId,
    rewards: { ...def.rewards },
    threatOnIgnore: 0,
    seed: randSeed(rng),
  };
}

function randSeed(rng: Rng): number {
  return Math.floor(rng.next() * 4294967296) >>> 0;
}

/** 납치 3곳 묶음 (전략층 04 3.6). 위성 없는 지역 중 서로 다른 권역의 3곳, 종류는 SUPPORTED_MISSION_KINDS 안에서 겹치지 않게 */
export function generateGeneralMissions(c: CampaignState): MissionOffer[] {
  return createAbductionGroup(c);
}

/** 지상 미션 보상 (종류별 기본값 × 난이도). 규칙 본체는 전략층 missionRewards */
export function generalRewards(kind: MissionKind, difficulty: 1 | 2 | 3): Partial<Record<MaterialId, number>> {
  return missionRewards(kind, difficulty);
}

/** 지상 작전에 넣는 진척: GROUND_THREAT.fullUntil 단계를 넘으면 완만하게 오른다 (소수가 될 수 있다) */
export function groundStage(stage: number): number {
  const g = GROUND_THREAT;
  return Math.min(stage, g.fullUntil) + Math.max(0, stage - g.fullUntil) * g.slopeAfter;
}

/** RunLaunch.threat (스폰 강도) = 지상 작전 진척 + 미션 난이도 (04 5.3) */
export function launchThreat(c: CampaignState, offer: MissionOffer): number {
  return groundStage(alienStage(c)) + offer.difficulty;
}

/** 미션 성공 시 더 받는 확장 재료 (일반 미션: 종류별 기본값 × 난이도). 스토리 미션의 보장 노획물은 StoryMissionDef.storyLoot */
export function missionExtraRewards(offer: MissionOffer): ResourceBag {
  if (offer.story) return {};
  if (offer.origin === 'crash' || offer.origin === 'landed' || offer.origin === 'debris' || offer.origin === 'grounded') return crashSalvage(offer);
  if (offer.origin === 'supply' || offer.origin === 'salvage') return { ...RESOURCE_MISSION.extra[offer.origin] };
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(GENERAL_EXTRA_REWARDS[offer.kind])) {
    if (v) out[k] = v * offer.difficulty;
  }
  return out;
}

// ─── 출격 ───────────────────────────────────────────────

/**
 * 미션을 고르고 분대를 출격시킨다. 납치 묶음의 하나를 고르면 같은 묶음의 나머지는 사라지고 미대응 공포(지역 +2·권역 +1·방치)가
 * 반영된다(04 3.3). 전략층 이전의 일반 미션이면 나머지 일반 미션은 그냥 사라진다. threatDelta 는 위협도 호환 값의 변화다.
 * 고른 미션은 목록에서 빠지고 activeMission 에 저장된다. 결과는 applyMissionReport 로 반영한다.
 * 분대: 1명 이상 squadSize 이하, 중복 없음, 모두 명단에 있고 출격 가능(ready).
 * 구조 요청에서 출격 가능한 대원이 모자라면 협약 지원 대원이 함께 간다(supportCount). 그때는 자기 대원 없이도 나갈 수 있다 (막힘 방지).
 */
export function chooseMission(
  campaign: CampaignState,
  missionId: string,
  squadIds: readonly string[],
): MetaResult<{ launch: RunLaunch; threatDelta: number; strategyEvents: StrategyEvent[] }> {
  if (campaign.activeMission) return { ok: false, error: 'mission_in_progress' };
  const offer = campaign.missions.find((m) => m.id === missionId);
  if (!offer) return { ok: false, error: 'unknown_mission' };
  const support = supportCount(campaign, offer);
  const seats = squadSeats(campaign.roster.filter((s) => squadIds.includes(s.id))); // 기갑병이 쓰는 자리 (09 4절)
  if (squadIds.length + support < 1 || Math.max(squadIds.length, seats) + support > campaign.squadSize || new Set(squadIds).size !== squadIds.length) {
    return { ok: false, error: 'invalid_squad' };
  }
  for (const id of squadIds) {
    const s = campaign.roster.find((x) => x.id === id);
    if (!s) return { ok: false, error: 'unknown_soldier' };
    if (!canDeploy(s)) return { ok: false, error: 'soldier_unavailable' };
  }
  const c = structuredClone(campaign);
  const threatBefore = c.threat;
  const strategyEvents: StrategyEvent[] = [];
  if (isLegacyGeneral(offer)) {
    c.missions = c.missions.filter((m) => !isLegacyGeneral(m));
  } else {
    c.missions = c.missions.filter((m) => m.id !== missionId);
    ignoreAbductionGroup(c, offer, strategyEvents);
  }
  syncThreat(c);
  const threatDelta = c.threat - threatBefore;
  c.activeMission = { offer: structuredClone(offer), squadIds: squadIds.slice() };
  // 고르지 않아 미대응이 된 곳: 돌아왔을 때 무슨 일이 벌어졌는지 보여 준다 (결정 74)
  const leftBehind = leftBehindOf(strategyEvents);
  if (leftBehind.length > 0) c.activeMission.leftBehind = leftBehind;
  const launch: RunLaunch = {
    mission: structuredClone(offer),
    squad: grantFinalPsi([...squadIds.map((id) => toDeployed(c.roster.find((s) => s.id === id)!)), ...supportSquad(support)], offer.story ? offer.chapterId : undefined),
    threat: support > 0 ? Math.min(RESCUE_SUPPORT.threatCap, launchThreat(c, offer)) : launchThreat(c, offer),
    ...campaignRuleFields(), // 뱀서 전환·체력 칸 (결정 91)
  };
  const gelCans = gelCansFor(campaign, offer);
  if (gelCans > 0) launch.gelCans = gelCans;
  // 훈련 과제·개량 공방 보정은 값이 있을 때만 넣는다 (선택 필드)
  const mods = foundryMods(c);
  const bleed = trainingEffects(c).bleedOutBonusSec + (mods.bleedOutBonusSec ?? 0);
  if (bleed > 0) mods.bleedOutBonusSec = bleed;
  if (Object.keys(mods).length > 0) launch.campaignMods = mods;
  // 다른 분대나 예비 인원이 섞이면 지휘 보너스가 없다 (16 문서 2절). 협약 지원 대원은 세지 않는다
  const benefit = squadBenefit(c.squads, squadIds.map((id) => c.roster.find((s) => s.id === id)!));
  if (benefit.status === 'mixed' || benefit.status === 'reserve') launch.squadBonus = false;
  // 특기와 누적 레벨, 임명한 분대장 (18 문서). 섞인 분대는 들고 가지 않는다
  const plan = squadPlan(c.squads, benefit);
  if (plan) launch.squadPlan = plan;
  const appointed = c.squads.find((q) => q.id === benefit.squadId)?.leaderId;
  if (benefit.leaderId !== null && benefit.leaderId === appointed) launch.leaderId = appointed;
  return { ok: true, campaign: c, launch, threatDelta, strategyEvents };
}

/**
 * 런 도중 새로고침 등으로 결과 보고 없이 기지로 돌아왔을 때 쓴다. 전원 무사 귀환한 철수로 처리한다 [잠정].
 */
export function abandonActiveMission(campaign: CampaignState): MetaResult<{ debrief: MissionDebrief }> {
  const active = campaign.activeMission;
  if (!active) return { ok: false, error: 'no_active_mission' };
  return applyMissionReport(campaign, {
    missionId: active.offer.id,
    outcome: 'aborted',
    soldiers: active.squadIds.map((id) => ({ id, outcome: 'ok', kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0 })),
    materialsGained: {},
    timeSec: 0,
  });
}

/** 출격하며 포기한 곳 (missionIgnored 사건에서) */
function leftBehindOf(events: readonly StrategyEvent[]): LeftBehind[] {
  return events.flatMap((e) => (e.kind === 'missionIgnored' ? [{ missionId: e.missionId, origin: e.origin, regionId: e.regionId, panic: { ...e.panic } }] : []));
}

// ─── 결과 반영 ───────────────────────────────────────────

function cleanCount(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

/** 부상 기간. reduction 은 훈련 과제(야전 재활)의 단축량, mul 은 재생 골수(유전자 강화)의 배율(올림)이며 최소 WOUND.min 은 남는다 */
export function woundDuration(r: SoldierRunResult, reduction = 0, mul = 1): number {
  // 체력 칸 규칙(설계 17)에서는 시뮬레이션이 잃은 칸으로 정한 기간을 쓴다
  const raw = (r.woundMissions !== undefined ? cleanCount(r.woundMissions) : 1 + cleanCount(r.downedCount) + Math.floor(cleanCount(r.damageTaken) / WOUND.damagePerMission)) - reduction;
  return Math.max(WOUND.min, Math.ceil(Math.min(WOUND.max, Math.max(WOUND.min, raw)) * mul));
}

/**
 * 작전 결과를 캠페인에 반영한다. 같은 보고는 한 번만 반영된다(activeMission 이 비워진다).
 * - 출격하지 않은 부상 대원은 회복이 1 진행된다.
 * - 전사(kia): 명단에서 삭제(경험치·계급·능력 소실), 추모 명단 등록(장교 표시), 장착 장비 분실.
 * - 생존: 출격 수·처치 수·사격·명중 수, 경험치(처치 상한 + 결과 보너스), 부상 기간, 진급(작전당 1계급).
 * - 분대 기록과 피로도 (16 문서).
 * - 자원: 성공이면 미션 보상 + 수거 자원, 철수면 수거 자원만, 전멸이면 없음.
 * - 구조(결정 50): 수송기에 실제로 탄 생존자가 영입 후보가 된다. 철수해도 탄 사람은 남고, 전멸이면 없다.
 * - 연구 재료(applyLoot): 전멸이 아니면 런 노획 보고(유해·포로·노획 무기·맵 재료), 성공이면 확장 재료 보상과 스토리 보장 노획물.
 * - 공포(전략층): 납치·테러 결과와 외계 거점 습격 성공을 지역 공포에 반영한다. 위협도는 공포에서 다시 계산한 호환 값이다.
 * - 스토리 미션 성공이면 스토리 진행.
 * - 시간: MISSION_HOURS 시간 진행(자정을 넘으면 연구·제작·사건). 미션 목록 갱신(관문 판정).
 */
export function applyMissionReport(campaign: CampaignState, raw: MissionReport): MetaResult<{ debrief: MissionDebrief }> {
  // 협약 지원 대원은 명단에 없다. 결과를 남기지 않고 돌아간다
  const report: MissionReport = { ...raw, soldiers: raw.soldiers.filter((r) => !isSupportSoldier(r.id)) };
  const active = campaign.activeMission;
  if (!active) return { ok: false, error: 'no_active_mission' };
  if (report.missionId !== active.offer.id) return { ok: false, error: 'mission_mismatch' };
  const reportIds = report.soldiers.map((r) => r.id);
  if (
    reportIds.length !== active.squadIds.length ||
    new Set(reportIds).size !== reportIds.length ||
    !reportIds.every((id) => active.squadIds.includes(id) && campaign.roster.some((s) => s.id === id))
  ) {
    return { ok: false, error: 'report_mismatch' };
  }

  const c = structuredClone(campaign);
  const offer = active.offer;
  const training = trainingEffects(c);
  c.missionsFlown += 1;
  const missionNumber = c.missionsFlown;
  // 교대 근무(누적 레벨 6)는 이 작전에 나갈 때의 레벨로 정한다
  const flownBenefit = squadBenefit(c.squads, report.soldiers.map((r) => c.roster.find((s) => s.id === r.id)!));
  const flownPlan = squadPlan(c.squads, flownBenefit);
  const fatigueMul = flownPlan ? squadPerks(flownPlan.level).fatigueMul : 1;
  const sortie = recordSortie(c, report);
  const debrief: MissionDebrief = {
    missionId: offer.id,
    title: offer.title,
    outcome: report.outcome,
    xpGained: {},
    promotions: [],
    classChoiceReady: [],
    kia: [],
    wounded: [],
    squad: sortie.benefit,
    ...(sortie.growth ? { squadGrowth: sortie.growth } : {}),
    recovered: [],
    materials: {},
    lostItems: [],
    loot: {},
    items: {},
    captivesConverted: [],
    researchCompleted: [],
    baseEvents: [],
    foundryCompleted: [],
    enhanceCompleted: [],
    recruitsArrived: [],
    newContacts: [],
    strategyEvents: [],
    leftBehind: structuredClone(active.leftBehind ?? []),
    threatDelta: 0,
    storyAdvanced: false,
    campaignComplete: false,
  };

  // 1) 출격하지 않은 부상 대원 회복
  for (const s of c.roster) {
    if (active.squadIds.includes(s.id) || s.status !== 'wounded') continue;
    s.woundMissions = Math.max(0, s.woundMissions - 1);
    if (s.woundMissions === 0) {
      s.status = 'ready';
      debrief.recovered.push(s.id);
    }
  }

  // 2) 전사자 먼저 처리한다(이후 병과 배정 가중치가 생존 명단 기준이 되도록)
  for (const r of report.soldiers) {
    if (r.outcome !== 'kia') continue;
    const idx = c.roster.findIndex((s) => s.id === r.id);
    const s = c.roster[idx];
    const entry: MemorialEntry = {
      id: s.id,
      name: s.name,
      classId: s.classId,
      rank: s.rank,
      officer: isOfficerRank(s.rank),
      kills: s.kills + cleanCount(r.kills),
      missions: s.missions + 1,
      missionId: offer.id,
      missionTitle: offer.title,
      missionNumber,
    };
    if (s.nickname !== undefined) entry.nickname = s.nickname;
    if (s.enhance) entry.enhance = s.enhance;
    c.memorial.push(entry);
    debrief.kia.push(entry);
    debrief.lostItems.push(...countedLoadoutItems(s));
    c.roster.splice(idx, 1);
  }

  // 3) 생존자: 기록, 경험치, 부상, 진급
  for (const r of report.soldiers) {
    if (r.outcome === 'kia') continue;
    const s = c.roster.find((x) => x.id === r.id)!;
    const kills = cleanCount(r.kills);
    s.missions += 1;
    s.kills += kills;
    const fired = cleanCount(r.shotsFired);
    s.shotsFired += fired;
    s.shotsHit += Math.min(cleanCount(r.shotsHit), fired);
    if (r.suitLost && s.enhance?.mech) s.enhance.mech.suit = 0; // 슈트를 잃어도 기갑병인 것은 남는다
    if (r.psiUses && gainPsi(s, cleanCount(r.psiUses))) (debrief.psiLevelUps ??= []).push(s.id);
    const xp =
      Math.min(kills, MISSION_XP.killCap + training.killXpCapBonus) * MISSION_XP.perKill +
      MISSION_XP.bonus[report.outcome] +
      (report.outcome === 'success' && offer.story ? MISSION_XP.storySuccess : 0) +
      (report.outcome === 'success' && debrief.kia.length === 0 ? MISSION_XP.noLoss : 0);
    const wasPending = classChoicePending(s);
    s.xp += xp;
    debrief.xpGained[s.id] = xp;
    if (!wasPending && classChoicePending(s)) debrief.classChoiceReady!.push(s.id);
    if (r.outcome === 'wounded') {
      s.status = 'wounded';
      // 탈진한 채 나갔으면 회복이 더 걸린다 (16 문서 3절)
      const wound = woundDuration(r, training.woundReduction, hasGene(s.enhance, 'marrow_legs') ? GENE_FX.marrowLegs.woundMul : 1);
      s.woundMissions = Math.min(WOUND.max, wound + fatigueStage(s.fatigue).woundExtra);
      debrief.wounded.push({ soldierId: s.id, missions: s.woundMissions });
    }
    addSortieFatigue(s, cleanCount(r.downedCount), fatigueMul);
    const promo = promoteIfReady(c, s);
    if (promo) debrief.promotions.push(promo);
  }

  // 4) 자원
  const income: Partial<Record<MaterialId, number>> = {};
  const addIncome = (src: Partial<Record<MaterialId, number>>): void => {
    for (const m of MATERIAL_IDS) {
      const v = cleanCount(src[m] ?? 0);
      if (v > 0) income[m] = (income[m] ?? 0) + v;
    }
  };
  if (report.outcome !== 'failed') addIncome(report.materialsGained);
  if (report.outcome === 'success') addIncome(offer.rewards);
  gain(c, income);
  debrief.materials = income;
  applyLoot(c, report, offer, debrief);
  if (!offer.story && offer.kind === 'rescue' && report.rescue) {
    const candidates = addCandidates(c, offer, report);
    const lost = cleanCount(report.rescue.lost);
    debrief.rescue = { total: cleanCount(report.rescue.total), lost, candidates: structuredClone(candidates) };
    // 구조 요청에 나가 거의 다 잃으면 그 지역이 동요한다. 다른 작전은 자기 결과의 공포가 따로 있다 (결정 116)
    if (offer.origin === 'rescue' && offer.regionId !== undefined && lost >= PANIC.civiliansLostAt) {
      applyPanic(c, { kind: 'civiliansLost', regionId: offer.regionId }, debrief.strategyEvents);
    }
  }

  // 5) 스토리
  const threatBefore = c.threat;
  const storyDef = offer.story ? STORY_MISSIONS.find((d) => d.chapterId === offer.chapterId) : undefined;
  if (offer.story && report.outcome === 'success') {
    if (storyDef && storyDef.number > c.storyProgress) {
      c.storyProgress = storyDef.number;
      debrief.storyAdvanced = true;
    }
  }

  // 6) 공포 (04 3.3): 납치 성공 −2 / 실패 +1, 테러 성공 −2·권역 −1 / 실패 지역 이탈, 외계 거점 습격(챕터 6) 성공 전 지역 −2
  missionResultPanic(c, offer, report.outcome, storyDef?.number ?? null, debrief.strategyEvents);

  // 7) 시간(작전 1회 = MISSION_HOURS 시간: 그사이 자정을 넘으면 연구·제작·사건이 진행), 기록, 목록
  const days = advanceCampaignHours(c, MISSION_HOURS);
  debrief.researchCompleted = days.researchCompleted;
  debrief.baseEvents = days.baseEvents;
  debrief.foundryCompleted = days.foundryCompleted;
  debrief.enhanceCompleted = days.enhanceCompleted;
  debrief.recruitsArrived = days.recruitsArrived;
  debrief.newContacts = days.newContacts;
  debrief.strategyEvents.push(...days.strategyEvents);
  c.log.push({ missionNumber, missionId: offer.id, title: offer.title, story: offer.story, outcome: report.outcome, kia: debrief.kia.length });
  if (c.log.length > LOG_LIMIT) c.log.splice(0, c.log.length - LOG_LIMIT);
  c.activeMission = null;
  refreshMissions(c, false);
  ensureRescueMission(c, debrief.strategyEvents);
  syncThreat(c);
  debrief.threatDelta = c.threat - threatBefore;
  debrief.campaignComplete = campaignComplete(c);
  return { ok: true, campaign: c, debrief };
}

/**
 * 연구 재료 반영 (05 7절 개정 3, 결정 27). 결과를 debrief.loot·items·captivesConverted 에 적는다.
 * - 회수 규칙(성공 = 확보분 + 현장 전부, 철수 = 확보분만, 전멸 = 없음)은 시뮬레이션이 적용해 loot 를 확정해 보낸다.
 *   메타는 보고를 그대로 받는다. 전멸 보고의 loot 는 방어적으로 무시한다.
 * - loot.items: 창고 키(fragment, rare, craft:ufo-*, artifact:*, specimen:*, weapon:*)만 받는다. 포로는 captives 로만 받고,
 *   기본 3종은 materialsGained 로 받는다. 알 수 없는 적 ID·키는 무시한다. killsByEnemy 는 기록용이라 쓰지 않는다.
 * - 포로는 격리 수용실 자리가 남아야 들어오고, 넘치면 유해로 바뀐다. 강습체 생포는 투척탄 2개를 바로 준다.
 * - 성공이면 일반 미션 확장 재료(missionExtraRewards)와 스토리 보장 노획물(모자란 만큼 채움, 포로는 수용 한도와 무관).
 */
function applyLoot(c: CampaignState, report: MissionReport, offer: MissionOffer, debrief: MissionDebrief): void {
  const add = (key: string, n: number): void => {
    if (n <= 0) return;
    addKey(c, key, n);
    debrief.loot[key] = (debrief.loot[key] ?? 0) + n;
  };
  const loot = report.loot;
  if (report.outcome !== 'failed' && loot) {
    for (const id of loot.captives ?? []) {
      const e = findEnemyResearch(id);
      if (!e || !e.capturable) continue;
      if (captiveCount(c) < containmentCapacity(c)) add(`captive:${id}`, 1);
      else {
        debrief.captivesConverted.push(id);
        if (e.autopsy) add(`specimen:${id}`, 1);
      }
      for (const [item, n] of Object.entries(e.captureBonusItems ?? {})) {
        addStock(c, item, n);
        debrief.items[item] = (debrief.items[item] ?? 0) + n;
      }
    }
    for (const [key, n] of Object.entries(loot.items ?? {})) {
      if (!key.startsWith('captive:') && isStoreKey(key)) add(key, cleanCount(n ?? 0));
    }
  }
  if (report.outcome !== 'success') return;
  for (const [key, n] of Object.entries(missionExtraRewards(offer))) add(key, n ?? 0);
  if (offer.story) {
    const def = STORY_MISSIONS.find((d) => d.chapterId === offer.chapterId);
    for (const [key, n] of Object.entries(def?.storyLoot ?? {})) add(key, (n ?? 0) - (debrief.loot[key] ?? 0));
  }
}
