// 분대 메타(기지·미션·저장) 공개 API. 기지 화면(작업 C)과 app.ts(작업 A 통합)는 이 파일만 가져다 쓴다.
// 규칙 함수는 입력 캠페인을 바꾸지 않고, 성공하면 { ok: true, campaign: 새 상태, ... }, 실패하면 { ok: false, error } 를 돌려준다.
import type { CampaignState } from './types';
import { createCampaignSavePort } from './storage';
import type { CampaignSavePort, SaveResult } from './storage';
import type { LoadResult } from './save';

export type {
  ActiveMission,
  CampaignState,
  MemorialEntry,
  MetaError,
  MetaResult,
  BaseActionResult,
  EnhanceJob,
  FoundryJob,
  UfoContactState,
  InterceptorLoss,
  LeftBehind,
  FoundryState,
  MissionDebrief,
  MissionLogEntry,
  PromotionNotice,
  RescueCandidate,
  RescueState,
  ResearchProgress,
  SquadRecord,
} from './types';
export { META_ERROR_TEXT } from './types';

// 캠페인·명단
export {
  newCampaign,
  dismissSoldier,
  findSoldier,
  toDeployed,
  loadoutGun,
  soldierTargetPriority,
  canAfford,
  effectiveStats,
  countedLoadoutItems,
  squadLeader,
  trainingEffects,
  bagCount,
  canAffordBag,
  MATERIAL_IDS,
} from './campaign';
export type { EffectiveStats, NewCampaignOptions } from './campaign';

// 구조 후보·영입·귀향, 협약 지원 대원 (결정 50)
export { enlistCandidate, returnCandidate, returnReward, candidateRegionName, supportCount, isSupportSoldier } from './rescue';
export type { ReturnReward } from './rescue';

// 진급
export {
  chooseAbility,
  pendingAbilityChoices,
  pendingAbilityRanks,
  nextRankXp,
  classAssignmentWeights,
  adoptClassGun,
  chooseClass,
  classChoicePending,
  pendingClassChoices,
  MISSION_XP,
  MAX_PROMOTIONS_PER_MISSION,
} from './promotion';

// 장비·제작·분대 확장·훈련 과제
export {
  equip,
  equipBlock,
  equippedBy,
  onMission,
  unequipAll,
  craft,
  craftableItems,
  itemUnlocked,
  weaponTierUnlocked,
  gunUnlocked,
  gunOptions,
  setTargetPriority,
  classGuns,
  upgradeSquadSize,
  nextSquadUpgrade,
  squadUpgradeRankMet,
  squadUpgradeRankName,
  hasOfficerSchool,
  listTraining,
  purchaseTraining,
  hasRank,
  retrainableAbilities,
  retrainInfo,
  retrainAbilities,
} from './equipment';
export type { EquipSlot, GunOption, RetrainInfo, TrainingState } from './equipment';

// 연구 (docs/design/05-research.md)
export {
  researchPointsPerDay,
  researchRate,
  requiredRp,
  creditsApplied,
  unlockedSet,
  isUnlocked,
  builtFacilities,
  hasFacility,
  containmentCapacity,
  captiveCount,
  researchVisible,
  researchStatus,
  researchView,
  listResearch,
  startResearch,
  enqueueResearch,
  dequeueResearch,
  currentStaffing,
} from './research';

// 기지 건설 (전략층 04 1절, 규칙 본체는 ./facilities)
export {
  buildContext,
  campaignFunds,
  quoteExcavateCell,
  quoteBuildFacility,
  excavateCell,
  buildFacility,
  cancelBaseJob,
  dismantleFacility,
  advanceCampaignDays,
  advanceCampaignHours,
} from './base';
// 공개 시간 진행은 끝나면 작전 목록을 갱신한다 (스토리 관문이 열리면 바로 스토리 작전)
export { applyAirReport, passDays, passHours } from './flow';
export type { CampaignAdvance } from './base';
export { rushFinish, rushQuote } from './rush';
export type { RushDone, RushQuote, RushTarget } from './rush';
export { nowHour } from './clock';
export { gelCansFor } from './gel';
export { resourceShortages, missionResourceHints, missionGains } from './shortages';
export type { ResourceShortage, ResourceSource, ShortageNeed, MissionResourceHint } from './shortages';

// 개량 공방 (06 6절, 과제 목록 src/content/foundry.ts)
export {
  staffEngineers,
  totalEngineers,
  foundryCredits,
  foundryDays,
  foundryBag,
  foundryView,
  listFoundry,
  startFoundry,
  cancelFoundry,
  foundryEffectOn,
  foundryMods,
  activeFoundryJobs,
} from './foundry';
export type { FoundryShortage, FoundryStatus, FoundryView } from './foundry';

// 분대 배속·혜택 (16 문서)
export { squadOf, squadBenefit, squadPlan, musterLeader, createSquad, renameSquad, setSquadEmblem, setSquadSpecialty, appointSquadLeader, disbandSquad, assignToSquad, fillSquad } from './squads';
export { recruitBlock, requestRecruit } from './recruitment';
export type { SquadBenefit, SquadGrowth } from './squads';
export { pickSortie, restSwaps, type RestSwap } from './sortiePick';
export { restForecast, type RestForecast } from './fatigue';

// 강화 작업 틀 (강화 병사 09): 유전자 시술·기갑 개조·감응 시험
export { ENHANCE_FACILITY, ENHANCE_CANCEL_REFUND, enhanceJobOf, enhanceBlock, beginEnhance, cancelEnhance, canDeploy, geneBlock, beginGene, advanceEnhanceDay, enhanceResultText } from './enhance';
export { gainPsi, isPsiSoldier, nextPsiXp, pendingPsiLevels, psiChance } from './psiTalent';
export { beginPsiTests, choosePsiAbility, psiBlock, psiSlotsLeft } from './psiLab';
export { mechConvertInfo, convertToMech, mechWorkshop, buildSuit, upgradeCannon, squadSeats } from './mech';
export type { MechConvertInfo, MechLoss, MechWork, MechWorkshop } from './mech';

// 요격기·비행체 접촉·공중전 결과 (04 4절)
export {
  startingInterceptors,
  readyInterceptors,
  alienStage,
  metUfoClasses,
  ufoClassesAt,
  ufoSightKey,
  contactSchedule,
  activeContacts,
  airLaunchFor,
  squadronLimit,
  nextSquadronSlotText,
  crashSalvage,
} from './air';
export type { AirDebrief } from './air';
export { WING_RESEARCH, wingSlots, openedWingSlot, wingPlan, launchWing, setWingSeat, wingGaps, type WingSlot, type WingGap } from './airWing';
// 요격기 파일럿 (결정 47·48)
export { pendingPerkRanks, choosePerk, startingPilots, pilotOf, canLaunch, launchBlocker, assignPilot, rankForXp, skillToRaise, crewOf, applyPilotReport, advancePilotDay } from './pilots';
export type { PilotDebrief } from './pilots';
// 요격기 격납고 (결정 47·48)
export { interceptorOrderCost, interceptorOrderBlock, orderInterceptor } from './interceptorOrders';
export { partUnlocked, weaponOptions, missileOptions, moduleOptions, equipWeapon, equipMissile, equipModules, rushRepairCost, rushRepair, interceptorStats, RUSH_REPAIR_ALLOY_PER_DAY } from './hangar';
export type { PartOption, InterceptorStats } from './hangar';
export type { ResearchStatus, ResearchView } from './research';

// 전략층: 지역 공포·납치·테러·협약 특수 임무·착륙지·협약 요청·위성·지원금·월간 보고·이탈 패배·난이도·권역 보너스 (04 3절, 규칙 본체는 ./strategy)
export {
  orderSatellites,
  launchSatellite,
  satelliteLaunchBlock,
  satelliteOrderCost,
  strategyOverview,
  previewPanic,
  resolveIncident,
  nextIncidentHour,
  canPayIncident,
  panicIfIgnored,
  activeAreaBonuses,
  areaBonusActive,
  campaignLost,
  legacyThreat,
  strategySchedule,
  monthlyLeaveCap,
  monthlyUpkeep,
  fundingPreview,
  fulfillCouncilRequest,
  requestBlock,
  councilRequestViews,
  satelliteOrderView,
  trainingCost,
  facilityFundsMul,
  airCostMul,
} from './strategy';
export type {
  MonthlyReport,
  MonthlyReportRow,
  ReportGrade,
  StrategyEvent,
  StrategyOverview,
  StrategyState,
  RegionState,
  CouncilRequest,
  CouncilRequestView,
  SatelliteOrderView,
  RequestBlock,
  IncidentResult,
} from './strategy';

// 미션
export {
  listMissions,
  nextStoryMission,
  storyGateStatus,
  missionExtraRewards,
  campaignComplete,
  chooseMission,
  applyMissionReport,
  abandonActiveMission,
  woundDuration,
  launchThreat,
  WOUND,
} from './missions';
export type { StoryGateStatus } from './missions';

// 저장
export { SCHEMA_VERSION, CONTENT_VERSION, SAVE_KEY, BACKUP_KEY, MIGRATIONS, parseSave, serializeSave, validateCampaign } from './save';
export type { LoadResult, SaveFile } from './save';
export { createCampaignSavePort } from './storage';
export type { CampaignSavePort, SaveResult, SavePortOptions, StorageLike } from './storage';

let defaultPort: CampaignSavePort | null = null;
function port(): CampaignSavePort {
  defaultPort ??= createCampaignSavePort();
  return defaultPort;
}

/** 브라우저 저장소에 캠페인 저장 (작전 결과 반영 직후, 기지 행동 직후에 부른다. 매 프레임 호출 금지) */
export function save(campaign: CampaignState, savePort: CampaignSavePort = port()): SaveResult {
  return savePort.save(campaign);
}

/** 브라우저 저장소에서 캠페인 불러오기. status 별 처리: success / missing(새 캠페인) / invalid·futureVersion(경고 후 선택) / unavailable */
export function load(savePort: CampaignSavePort = port()): LoadResult {
  return savePort.load();
}
