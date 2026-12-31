// 기지 건설 규칙 진입점 (전략층 설계 04 1절). 캠페인 상태와 독립된 BaseLayout 을 다룬다.
// 캠페인 연결 방법은 docs/worklogs/2026-12-19-base-build.md 의 "통합" 절을 본다.
export type { BaseCell, BaseEvent, BaseJob, BaseLayout, BaseQuote, BaseResult, BaseShortage, BuildContext, FacilityEffects, PaidCost } from './types';
export { adjacencyPairList, adjacencyPairs, cellAt, cellIndex, cloneLayout, jobsAt, liftBuilt, neighbors, newBaseLayout, parseBaseLayout, sameGroupNeighborsOf, thermalCells } from './layout';
export { engineeringStaffing, facilityEffects, generatorOutput, powerSupply, powerUsed, researchStaffing, workshopRefund } from './effects';
export {
  advanceDays,
  build,
  buildOptions,
  cancelJob,
  checkDismantle,
  dismantle,
  excavate,
  excavationCost,
  finishJobNow,
  nextCompletionIn,
  quoteBuild,
  quoteExcavate,
  staffNeed,
} from './rules';
