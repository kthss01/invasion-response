// 지구 상황판 요약 (지휘소 뷰 모델 04 7.7 의 재료). 상태를 바꾸지 않는 순수 함수다.
// 화면 모양(CommandViewModel)으로의 변환은 앱 어댑터(src/app/commandAdapter.ts)가 한다.
import { itemName } from '../../content/content';
import { DEFECTION, SATELLITE, STRATEGY_AREAS, STRATEGY_REGIONS, findStrategyRegion, type StrategyAreaId, type StrategyDifficulty } from '../../content/strategy';
import { bagCount } from '../campaign';
import { totalEngineers } from '../foundry';
import type { MissionOffer } from '../../squad/contract';
import type { CampaignState } from '../types';
import { previewPanic } from './panic';
import { fundingPreview } from './report';
import { areaBonusActive, areaOf, isCovered, regionState, regionsInArea, regionsLeft, satelliteCapacity, strategyAlienStage } from './state';
import { requestBlock, type RequestBlock } from './requests';
import type { CouncilRequest, MonthlyReport, SatelliteOrder, SatelliteStatus } from './types';

/** 협약 요청 표시 (정비소 "협약 요청" 탭, 지휘소 카드) */
export interface CouncilRequestView {
  id: string;
  regionId: string;
  regionName: string;
  kind: CouncilRequest['kind'];
  /** item 일 때 재료 키 */
  key?: string;
  /** 예: "외계 합금 20", "정찰 위성 1기 (이 지역 상공에 발사)" */
  label: string;
  quantity: number;
  /** 보유 수량 (위성 요청이면 위성 재고) */
  have: number;
  rewardFunds: number;
  rewardStaff: CouncilRequest['rewardStaff'];
  /** 예: "자금 +56 · 기술자 +1 · 공포 −1" */
  rewardText: string;
  daysLeft: number;
  /** 납품할 수 없는 이유 (가능하면 null) */
  block: RequestBlock | null;
}

/** 위성 제작 주문 표시 (정비소 위성 제작 버튼) */
export interface SatelliteOrderView {
  costEach: number;
  buildDays: number;
  minEngineers: number;
  engineers: number;
  funds: number;
  /** 지금 주문할 수 있는 최대 수량 (0 이면 버튼을 막는다) */
  maxQuantity: number;
  /** 주문할 수 없는 이유 (가능하면 null) */
  block: 'not_enough_engineers' | 'not_enough_materials' | null;
}

export function councilRequestViews(c: CampaignState): CouncilRequestView[] {
  return c.strategy.requests.map((r) => {
    const regionName = findStrategyRegion(r.regionId)?.name ?? r.regionId;
    const staff = r.rewardStaff.kind === 'scientists' ? '과학자' : '기술자';
    const v: CouncilRequestView = {
      id: r.id,
      regionId: r.regionId,
      regionName,
      kind: r.kind,
      label: r.kind === 'item' ? `${itemName(r.key!)} ${r.quantity}` : `정찰 위성 ${r.quantity}기 (${regionName} 상공에 발사)`,
      quantity: r.quantity,
      have: r.kind === 'item' ? bagCount(c, r.key!) : c.strategy.satelliteStock,
      rewardFunds: r.rewardFunds,
      rewardStaff: { ...r.rewardStaff },
      rewardText: `자금 +${r.rewardFunds} · ${staff} +${r.rewardStaff.count} · 공포 −1`,
      daysLeft: Math.max(0, r.expiresDay - c.day),
      block: requestBlock(c, r.id),
    };
    if (r.key) v.key = r.key;
    return v;
  });
}

export function satelliteOrderView(c: CampaignState): SatelliteOrderView {
  const engineers = totalEngineers(c);
  const funds = c.materials.sample;
  const maxQuantity = engineers < SATELLITE.minEngineers ? 0 : Math.floor(funds / SATELLITE.cost);
  return {
    costEach: SATELLITE.cost,
    buildDays: SATELLITE.buildDays,
    minEngineers: SATELLITE.minEngineers,
    engineers,
    funds,
    maxQuantity,
    block: engineers < SATELLITE.minEngineers ? 'not_enough_engineers' : maxQuantity < 1 ? 'not_enough_materials' : null,
  };
}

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
  difficulty: StrategyDifficulty;
  requests: CouncilRequestView[];
  satelliteOrder: SatelliteOrderView;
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
    difficulty: s.difficulty,
    requests: councilRequestViews(c),
    satelliteOrder: satelliteOrderView(c),
  };
}

/** 이 미션에 대응하지 않을 때의 공포 변화 미리보기 (납치: 지역 +2·권역 +1, 테러: 권역 +2 와 지역 이탈) */
export function panicIfIgnored(c: CampaignState, offer: MissionOffer): Record<string, number> {
  if (!offer.regionId) return {};
  if (offer.origin === 'abduction') return previewPanic(c.strategy, { kind: 'abductionIgnored', regionId: offer.regionId });
  if (offer.origin === 'terror') return previewPanic(c.strategy, { kind: 'terrorLost', regionId: offer.regionId });
  if (offer.origin === 'council') return previewPanic(c.strategy, { kind: 'councilIgnored', regionId: offer.regionId });
  if (offer.origin === 'landed') return previewPanic(c.strategy, { kind: 'landedLost', regionId: offer.regionId });
  return {};
}
