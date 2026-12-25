// 전략층(04 3절) 공개 API: 지역 공포·납치·테러·협약 특수 임무·착륙지·협약 요청·위성·지원금·월간 보고·이탈 패배·난이도·권역 보너스.
// DOM·Math.random·Date.now 를 쓰지 않는다. 무작위는 캠페인 시드(nextRng 또는 시드·월·ID 혼합)에서만 만든다.
export type { CouncilRequest, MonthlyReport, MonthlyReportRow, RegionState, ReportGrade, SatelliteOrder, SatelliteStatus, StrategyEvent, StrategyState } from './types';
export {
  newStrategyState,
  type NewStrategyOptions,
  parseStrategy,
  currentMonth,
  strategyAlienStage,
  regionState,
  areaOf,
  regionsInArea,
  regionsLeft,
  isCovered,
  isDetected,
  areaFullyCovered,
  areaBonusActive,
  activeAreaBonuses,
  satelliteCapacity,
  satellitesInUse,
  legacyThreat,
  syncThreat,
  campaignLost,
} from './state';
export { applyPanic, previewPanic, clampPanic, leaveRegion } from './panic';
export type { PanicEvent } from './panic';
export { orderSatellites, launchSatellite, startLaunch, satelliteLaunchBlock, satelliteOrderCost, destroySatellite } from './satellites';
export {
  missionRewards,
  missionDifficulty,
  abductionCandidates,
  createAbductionGroup,
  createTerrorMission,
  createCouncilMission,
  createLandedMission,
  strategySchedule,
} from './offers';
export { createCouncilRequest, fulfillCouncilRequest, requestBlock, requestRegionName, advanceRequests, grantStaff } from './requests';
export type { RequestBlock } from './requests';
export { runMonthlyReport, reportGrade, monthlyLeaveCap, monthlyUpkeep, areaPersonnel, fundingPreview } from './report';
export { advanceStrategyDay, expireOffers, isStrategyOffer, placeContact, contactExpired, contactResult, ignoreAbductionGroup, missionResultPanic } from './day';
export { strategyOverview, panicIfIgnored, councilRequestViews, satelliteOrderView } from './overview';
export { facilityFundsMul, instantResearch, trainingCostMul, trainingCost, airCostMul, scaleCost } from './bonuses';
export type { StrategyOverview, StrategyAreaOverview, StrategyRegionOverview, CouncilRequestView, SatelliteOrderView } from './overview';
export { createResourceMission, advanceResourceMissions, isResourceOrigin, resourceMissionKind } from './resources';
export { createRescueMission, advanceRescueMissions, ensureRescueMission, readySoldiers } from './rescues';
export { advanceIncidents, resolveIncident, nextIncidentHour, canPayIncident } from './incidents';
export type { IncidentResult } from './incidents';
export type { IncidentLater, IncidentPending, IncidentState } from './types';
export { ensureFirstScout } from './firstScout';
