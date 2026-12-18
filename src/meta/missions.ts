// 작전실: 미션 목록 생성, 출격(chooseMission → RunLaunch), 작전 결과 반영(applyMissionReport).
import { isOfficerRank } from '../content/classes';
import {
  AREAS,
  GENERAL_EXTRA_REWARDS,
  GENERAL_MISSIONS,
  REGIONS,
  OPERATION_NAME_PARTS,
  STORY_CHAPTER_COUNT,
  STORY_MISSIONS,
  THREAT,
  storyMissionPlayable,
} from '../content/missions';
import type { StoryMissionDef } from '../content/missions';
import { DAYS_PER_MISSION, findEnemyResearch, isStoreKey } from '../content/research';
import type { MaterialId, MissionKind, MissionOffer, MissionReport, ResourceBag, RunLaunch, SoldierRunResult } from '../squad/contract';
import { SUPPORTED_MISSION_KINDS } from '../squad/contract';
import { MATERIAL_IDS, addKey, addStock, countedLoadoutItems, gain, toDeployed, trainingEffects } from './campaign';
import { crashSalvage } from './air';
import { advanceCampaignDays } from './base';
import { foundryMods } from './foundry';
import { captiveCount, containmentCapacity, hasFacility } from './research';
import { MISSION_XP, promoteIfReady } from './promotion';
import { nextRng, pick, randInt } from './random';
import type { Rng } from '../core/rng';
import type { CampaignState, MemorialEntry, MetaResult, MissionDebrief } from './types';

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
  /** 전략층이 더할 조건 (지금은 검사하지 않는다) */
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
  };
  status.met = status.missingResearch.length === 0 && status.missingFacilities.length === 0 && Object.keys(missingItems).length === 0;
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

/**
 * 미션 목록을 갱신한다(복사본에만 호출).
 * - 스토리: 다음 챕터가 실행 가능하고 관문이 열렸고 목록에 없으면 넣는다. 챕터 데이터가 아직 없거나 관문이 닫혀 있으면
 *   넣지 않는다(nextStoryMission 으로 "준비 중"·"다음 단계" 표시). 한 번 나온 스토리 미션은 관문 조건이 나중에 깨져도 남는다.
 * - 일반: 남은 일반 미션이 없거나 forceGenerals 이면 2~3개를 새로 만든다.
 */
/** 일반 미션 (스토리도, 추락지 같은 전략층 사건도 아닌 것). 하나를 고르면 나머지가 사라진다 */
function isGeneral(m: MissionOffer): boolean {
  return !m.story && m.origin === undefined;
}

export function refreshMissions(c: CampaignState, forceGenerals: boolean): void {
  const story = nextStoryMission(c);
  c.missions = c.missions.filter((m) => !m.story || (story !== null && m.chapterId === story.def.chapterId));
  if (story && story.playable && story.gate.met && !c.missions.some((m) => m.story)) {
    c.missions.unshift(createStoryOffer(nextRng(c), story.def));
  }
  if (forceGenerals || !c.missions.some(isGeneral)) {
    c.missions = c.missions.filter((m) => !isGeneral(m)).concat(generateGeneralMissions(c));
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

/** 일반 미션(기본 3개). 종류는 SUPPORTED_MISSION_KINDS 안에서 되도록 겹치지 않게, 지역은 서로 다른 권역에서 고른다. */
export function generateGeneralMissions(c: CampaignState): MissionOffer[] {
  const rng = nextRng(c);
  const [min, max] = GENERAL_MISSIONS.count;
  const count = randInt(rng, min, max);
  const kinds = rng.shuffle(SUPPORTED_MISSION_KINDS);
  const areas = rng.shuffle(AREAS);
  const out: MissionOffer[] = [];
  for (let i = 0; i < count; i++) {
    const kind = kinds[i % kinds.length];
    const difficulty = generalDifficulty(c, rng);
    out.push({
      id: `op_${c.nextMissionSerial}`,
      kind,
      title: `${pick(rng, OPERATION_NAME_PARTS.first)} ${pick(rng, OPERATION_NAME_PARTS.second)} 작전`,
      region: pickRegion(rng, areas[i % areas.length].id, out),
      difficulty,
      story: false,
      rewards: generalRewards(kind, difficulty),
      threatOnIgnore: GENERAL_MISSIONS.threatOnIgnore[difficulty - 1],
      seed: randSeed(rng),
    });
    c.nextMissionSerial += 1;
  }
  return out;
}

/** 권역 안에서 아직 쓰지 않은 지역 하나 (권역이 다 찼으면 전체에서 고른다) */
function pickRegion(rng: Rng, area: string, used: readonly MissionOffer[]): string {
  const free = REGIONS.filter((r) => !used.some((m) => m.region === r.name));
  const inArea = free.filter((r) => r.area === area);
  return pick(rng, inArea.length > 0 ? inArea : free).name;
}

/** 일반 미션 난이도 [잠정]: 스토리 진행 3챕터마다 +1, 30% 확률 +1, 위협도 6 이상이면 +1 (1~3) */
function generalDifficulty(c: CampaignState, rng: Rng): 1 | 2 | 3 {
  let d = 1 + Math.floor(c.storyProgress / 3);
  if (rng.next() < 0.3) d += 1;
  if (c.threat >= 6) d += 1;
  return Math.min(3, Math.max(1, d)) as 1 | 2 | 3;
}

export function generalRewards(kind: MissionKind, difficulty: 1 | 2 | 3): Partial<Record<MaterialId, number>> {
  const base = GENERAL_MISSIONS.rewardsPerDifficulty[kind];
  const out: Partial<Record<MaterialId, number>> = {};
  for (const m of MATERIAL_IDS) {
    const v = base[m];
    if (v) out[m] = v * difficulty;
  }
  if (difficulty >= GENERAL_MISSIONS.coreAtDifficulty && (kind === 'capture' || kind === 'eliminate')) {
    out.core = (out.core ?? 0) + 1;
  }
  return out;
}

/** 미션 성공 시 더 받는 확장 재료 (일반 미션: 종류별 기본값 × 난이도). 스토리 미션의 보장 노획물은 StoryMissionDef.storyLoot */
export function missionExtraRewards(offer: MissionOffer): ResourceBag {
  if (offer.story) return {};
  if (offer.origin === 'crash') return crashSalvage(offer);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(GENERAL_EXTRA_REWARDS[offer.kind])) {
    if (v) out[k] = v * offer.difficulty;
  }
  return out;
}

// ─── 출격 ───────────────────────────────────────────────

/**
 * 미션을 고르고 분대를 출격시킨다. 일반 미션이면 나머지 일반 미션은 사라지고 그 threatOnIgnore 합만큼 위협도가 오른다.
 * 고른 미션은 목록에서 빠지고 activeMission 에 저장된다. 결과는 applyMissionReport 로 반영한다.
 * 분대: 1명 이상 squadSize 이하, 중복 없음, 모두 명단에 있고 출격 가능(ready).
 */
export function chooseMission(
  campaign: CampaignState,
  missionId: string,
  squadIds: readonly string[],
): MetaResult<{ launch: RunLaunch; threatDelta: number }> {
  if (campaign.activeMission) return { ok: false, error: 'mission_in_progress' };
  const offer = campaign.missions.find((m) => m.id === missionId);
  if (!offer) return { ok: false, error: 'unknown_mission' };
  if (squadIds.length < 1 || squadIds.length > campaign.squadSize || new Set(squadIds).size !== squadIds.length) {
    return { ok: false, error: 'invalid_squad' };
  }
  for (const id of squadIds) {
    const s = campaign.roster.find((x) => x.id === id);
    if (!s) return { ok: false, error: 'unknown_soldier' };
    if (s.status !== 'ready') return { ok: false, error: 'soldier_unavailable' };
  }
  const c = structuredClone(campaign);
  let threatDelta = 0;
  if (isGeneral(offer)) {
    const ignored = c.missions.filter((m) => isGeneral(m) && m.id !== missionId);
    threatDelta = ignored.reduce((sum, m) => sum + m.threatOnIgnore, 0);
    c.threat += threatDelta;
    c.missions = c.missions.filter((m) => !isGeneral(m));
  } else {
    c.missions = c.missions.filter((m) => m.id !== missionId);
  }
  c.activeMission = { offer: structuredClone(offer), squadIds: squadIds.slice() };
  const launch: RunLaunch = {
    mission: structuredClone(offer),
    squad: squadIds.map((id) => toDeployed(c.roster.find((s) => s.id === id)!)),
    threat: c.threat,
  };
  // 훈련 과제·개량 공방 보정은 값이 있을 때만 넣는다 (선택 필드)
  const mods = foundryMods(c);
  const bleed = trainingEffects(c).bleedOutBonusSec + (mods.bleedOutBonusSec ?? 0);
  if (bleed > 0) mods.bleedOutBonusSec = bleed;
  if (Object.keys(mods).length > 0) launch.campaignMods = mods;
  return { ok: true, campaign: c, launch, threatDelta };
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

// ─── 결과 반영 ───────────────────────────────────────────

function cleanCount(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

/** 부상 기간. reduction 은 훈련 과제(야전 재활)의 단축량이며 최소 WOUND.min 은 남는다 */
export function woundDuration(r: SoldierRunResult, reduction = 0): number {
  const raw = 1 + cleanCount(r.downedCount) + Math.floor(cleanCount(r.damageTaken) / WOUND.damagePerMission) - reduction;
  return Math.min(WOUND.max, Math.max(WOUND.min, raw));
}

/**
 * 작전 결과를 캠페인에 반영한다. 같은 보고는 한 번만 반영된다(activeMission 이 비워진다).
 * - 출격하지 않은 부상 대원은 회복이 1 진행된다.
 * - 전사(kia): 명단에서 삭제(경험치·계급·능력 소실), 추모 명단 등록(장교 표시), 장착 장비 분실.
 * - 생존: 출격 수·처치 수·사격·명중 수, 경험치(처치 상한 + 결과 보너스), 부상 기간, 진급(작전당 1계급).
 * - 자원: 성공이면 미션 보상 + 수거 자원, 철수면 수거 자원만, 전멸이면 없음.
 * - 연구 재료(applyLoot): 전멸이 아니면 런 노획 보고(유해·포로·노획 무기·맵 재료), 성공이면 확장 재료 보상과 스토리 보장 노획물.
 * - 위협도: 철수·전멸 시 상승, 일반 미션 성공 시 감소. 스토리 미션 성공이면 스토리 진행.
 * - 연구: DAYS_PER_MISSION 일 진행. 미션 목록 갱신(관문 판정).
 */
export function applyMissionReport(campaign: CampaignState, report: MissionReport): MetaResult<{ debrief: MissionDebrief }> {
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
  const debrief: MissionDebrief = {
    missionId: offer.id,
    title: offer.title,
    outcome: report.outcome,
    xpGained: {},
    promotions: [],
    kia: [],
    wounded: [],
    recovered: [],
    materials: {},
    lostItems: [],
    loot: {},
    items: {},
    captivesConverted: [],
    researchCompleted: [],
    baseEvents: [],
    foundryCompleted: [],
    newContacts: [],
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
    const xp =
      Math.min(kills, MISSION_XP.killCap + training.killXpCapBonus) * MISSION_XP.perKill +
      MISSION_XP.bonus[report.outcome] +
      (report.outcome === 'success' && offer.story ? MISSION_XP.storySuccess : 0) +
      (report.outcome === 'success' && debrief.kia.length === 0 ? MISSION_XP.noLoss : 0);
    s.xp += xp;
    debrief.xpGained[s.id] = xp;
    if (r.outcome === 'wounded') {
      s.status = 'wounded';
      s.woundMissions = woundDuration(r, training.woundReduction);
      debrief.wounded.push({ soldierId: s.id, missions: s.woundMissions });
    }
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

  // 5) 위협도 (0 미만으로 내려가지 않는다)
  const rawDelta =
    report.outcome === 'aborted' ? THREAT.onAborted
    : report.outcome === 'failed' ? THREAT.onFailed
    : offer.story ? 0
    : THREAT.onGeneralSuccess;
  const before = c.threat;
  c.threat = Math.max(0, c.threat + rawDelta);
  debrief.threatDelta = c.threat - before;

  // 6) 스토리
  if (offer.story && report.outcome === 'success') {
    const def = STORY_MISSIONS.find((d) => d.chapterId === offer.chapterId);
    if (def && def.number > c.storyProgress) {
      c.storyProgress = def.number;
      debrief.storyAdvanced = true;
    }
  }

  // 7) 연구(작전 1회 = DAYS_PER_MISSION 일), 기록, 목록
  const days = advanceCampaignDays(c, DAYS_PER_MISSION);
  debrief.researchCompleted = days.researchCompleted;
  debrief.baseEvents = days.baseEvents;
  debrief.foundryCompleted = days.foundryCompleted;
  debrief.newContacts = days.newContacts;
  c.log.push({ missionNumber, missionId: offer.id, title: offer.title, story: offer.story, outcome: report.outcome, kia: debrief.kia.length });
  if (c.log.length > LOG_LIMIT) c.log.splice(0, c.log.length - LOG_LIMIT);
  c.activeMission = null;
  refreshMissions(c, false);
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
