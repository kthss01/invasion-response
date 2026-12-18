// 지구 상황판 요약 (지휘소 뷰 모델 04 7.7 의 재료). 상태를 바꾸지 않는 순수 함수다.
// 화면 모양(CommandViewModel)으로의 변환은 앱 어댑터(src/app/commandAdapter.ts)가 한다.
import { DEFECTION, STRATEGY_AREAS, STRATEGY_REGIONS, type StrategyAreaId } from '../../content/strategy';
import type { MissionOffer } from '../../squad/contract';
import type { CampaignState } from '../types';
import { previewPanic } from './panic';
import { fundingPreview } from './report';
import { areaBonusActive, areaOf, isCovered, regionState, regionsInArea, regionsLeft, satelliteCapacity, strategyAlienStage } from './state';
import type { MonthlyReport, SatelliteOrder, SatelliteStatus } from './types';

export interface StrategyAreaOverview {
  id: StrategyAreaId;
  name: string;
  bonusName: string;
  bonusDesc: string;
  covered: number;
  total: number;
  bonusActive: boolean;
  startArea: boolean;
}

export interface StrategyRegionOverview {
  id: string;
  name: string;
  area: StrategyAreaId;
  panic: number;
  satellite: SatelliteStatus;
  /** 궤도 진입 중이면 가동하는 날 */
  onlineDay?: number;
  left: boolean;
  neglected: boolean;
  funding: number;
  lon: number;
  lat: number;
}

export interface StrategyOverview {
  hqRegion: string;
  regionsLeft: number;
  regionsLeftLimit: number;
  alienStage: number;
  satellites: { active: number; launching: number; capacity: number; inStock: number; orders: SatelliteOrder[] };
  areas: StrategyAreaOverview[];
  regions: StrategyRegionOverview[];
  /** 다음 월간 보고의 예상 총 지원금 (유지비 전) */
  fundingPreview: number;
  lastReport: MonthlyReport | null;
  lost: boolean;
}

export function strategyOverview(c: CampaignState): StrategyOverview {
  const s = c.strategy;
  const hqArea = areaOf(s.hqRegion);
  return {
    hqRegion: s.hqRegion,
    regionsLeft: regionsLeft(s),
    regionsLeftLimit: DEFECTION.loseAt,
    alienStage: strategyAlienStage(c),
    satellites: {
      active: s.regions.filter(isCovered).length,
      launching: s.regions.filter((r) => r.satellite === 'launching' && !r.left).length,
      capacity: satelliteCapacity(c),
      inStock: s.satelliteStock,
      orders: s.satelliteOrders.map((o) => ({ ...o })),
    },
    areas: STRATEGY_AREAS.map((a) => {
      const rs = regionsInArea(s, a.id);
      return {
        id: a.id,
        name: a.name,
        bonusName: a.bonusName,
        bonusDesc: a.bonusDesc,
        covered: rs.filter(isCovered).length,
        total: rs.length,
        bonusActive: areaBonusActive(s, a.id),
        startArea: a.id === hqArea,
      };
    }),
    regions: STRATEGY_REGIONS.map((def) => {
      const r = regionState(s, def.id)!;
      const out: StrategyRegionOverview = {
        id: def.id,
        name: def.name,
        area: def.area,
        panic: r.panic,
        satellite: r.left ? 'none' : r.satellite,
        left: r.left,
        neglected: r.neglected,
        funding: def.funding,
        lon: def.lon,
        lat: def.lat,
      };
      if (r.onlineDay !== undefined) out.onlineDay = r.onlineDay;
      return out;
    }),
    fundingPreview: fundingPreview(c),
    lastReport: s.lastReport ? structuredClone(s.lastReport) : null,
    lost: s.lost,
  };
}

/** 이 미션에 대응하지 않을 때의 공포 변화 미리보기 (납치: 지역 +2·권역 +1, 테러: 권역 +2 와 지역 이탈) */
export function panicIfIgnored(c: CampaignState, offer: MissionOffer): Record<string, number> {
  if (!offer.regionId) return {};
  if (offer.origin === 'abduction') return previewPanic(c.strategy, { kind: 'abductionIgnored', regionId: offer.regionId });
  if (offer.origin === 'terror') return previewPanic(c.strategy, { kind: 'terrorLost', regionId: offer.regionId });
  return {};
}
