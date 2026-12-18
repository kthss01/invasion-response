// 전략층(04 3절) 공개 API: 지역 공포·납치·테러·위성·지원금·월간 보고·이탈 패배.
// DOM·Math.random·Date.now 를 쓰지 않는다. 무작위는 캠페인 시드(nextRng 또는 시드·월·ID 혼합)에서만 만든다.
export type { MonthlyReport, MonthlyReportRow, RegionState, ReportGrade, SatelliteOrder, SatelliteStatus, StrategyEvent, StrategyState } from './types';
export {
  newStrategyState,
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
export { orderSatellites, launchSatellite, satelliteLaunchBlock, satelliteOrderCost, destroySatellite } from './satellites';
export { missionRewards, missionDifficulty, abductionCandidates, createAbductionGroup, createTerrorMission, strategySchedule } from './offers';
export { runMonthlyReport, reportGrade, monthlyUpkeep, areaPersonnel, fundingPreview } from './report';
export { advanceStrategyDay, placeContact, contactExpired, contactResult, ignoreAbductionGroup, missionResultPanic } from './day';
export { strategyOverview, panicIfIgnored } from './overview';
export { facilityFundsMul, instantResearch, trainingCostMul, trainingCost, airCostMul, scaleCost } from './bonuses';
export type { StrategyOverview, StrategyAreaOverview, StrategyRegionOverview } from './overview';
