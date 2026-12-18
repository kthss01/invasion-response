// 전략층 테스트 공용 도우미
import { findStrategyRegion } from '../src/content/strategy';

export { PANIC, DEFECTION, SATELLITE, MONTHLY_REPORT, STRATEGY_REGIONS, STRATEGY_AREAS } from '../src/content/strategy';

/** 지역 ID → 권역 ID */
export function areaOfRegion(id: string): string | undefined {
  return findStrategyRegion(id)?.area;
}
