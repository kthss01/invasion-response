// 위성: 제작 주문 → 재고 → 발사(2일 뒤 가동) → 지역 커버, 위성 파괴 (04 3.4, 06 5.3). 결정적이다.
// 자금은 06 임시 규칙대로 에너지 시료(materials.sample)로 낸다.
import { SATELLITE } from '../../content/strategy';
import { totalEngineers } from '../foundry';
import type { CampaignState, MetaResult } from '../types';
import { applyPanic } from './panic';
import { currentMonth, regionState, satelliteCapacity, satellitesInUse } from './state';
import type { StrategyEvent } from './types';

/** 위성 제작 비용 (수량 × 100 자금) */
export function satelliteOrderCost(quantity: number): number {
  return SATELLITE.cost * Math.max(0, Math.floor(quantity));
}

/** 위성 제작 주문: 기술자 5명 이상, 자금 100 × 수량, 12일 (수량과 무관) */
export function orderSatellites(campaign: CampaignState, quantity = 1): MetaResult<{ orderId: number }> {
  const qty = Math.floor(quantity);
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: 'invalid_quantity' };
  if (totalEngineers(campaign) < SATELLITE.minEngineers) return { ok: false, error: 'not_enough_engineers' };
  const cost = satelliteOrderCost(qty);
  if (campaign.materials.sample < cost) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  c.materials.sample -= cost;
  const id = c.strategy.nextOrderId++;
  c.strategy.satelliteOrders.push({ id, quantity: qty, days: SATELLITE.buildDays, daysLeft: SATELLITE.buildDays });
  return { ok: true, campaign: c, orderId: id };
}

/** 발사할 수 없는 이유 (가능하면 null) */
export function satelliteLaunchBlock(c: CampaignState, regionId: string): 'unknown_region' | 'region_unavailable' | 'no_satellite' | 'satellite_capacity' | null {
  const r = regionState(c.strategy, regionId);
  if (!r) return 'unknown_region';
  if (r.left || r.satellite !== 'none') return 'region_unavailable';
  if (c.strategy.satelliteStock <= 0) return 'no_satellite';
  if (satellitesInUse(c.strategy) >= satelliteCapacity(c)) return 'satellite_capacity';
  return null;
}

/** 위성 발사: 재고 −1, 2일 뒤 가동, 즉시 공포 −2·방치 해제 (04 3.3·3.4) */
export function launchSatellite(campaign: CampaignState, regionId: string): MetaResult<{ panicDelta: Record<string, number> }> {
  const block = satelliteLaunchBlock(campaign, regionId);
  if (block) return { ok: false, error: block };
  const c = structuredClone(campaign);
  const panicDelta = startLaunch(c, regionId);
  return { ok: true, campaign: c, panicDelta };
}

/** 발사 본체 (복사본에만, 검사는 호출한 쪽이 satelliteLaunchBlock 으로 한다): 재고 −1, 2일 뒤 가동, 공포 −2·방치 해제 */
export function startLaunch(c: CampaignState, regionId: string, events: StrategyEvent[] = []): Record<string, number> {
  const r = regionState(c.strategy, regionId)!;
  c.strategy.satelliteStock -= 1;
  r.satellite = 'launching';
  r.onlineDay = c.day + SATELLITE.onlineDays;
  r.launchedMonth = currentMonth(c);
  return applyPanic(c, { kind: 'satelliteLaunched', regionId }, events);
}

/** 위성 파괴 (위성 사냥선을 놓쳤을 때): 지역 +2, 권역 +1, 방치 (04 3.3) */
export function destroySatellite(c: CampaignState, regionId: string, events: StrategyEvent[]): boolean {
  const r = regionState(c.strategy, regionId);
  if (!r || r.left || r.satellite === 'none') return false;
  r.satellite = 'none';
  delete r.onlineDay;
  events.push({ kind: 'satelliteLost', regionId });
  applyPanic(c, { kind: 'satelliteLost', regionId }, events);
  return true;
}

/** 제작 주문 하나를 재고로 넣는다 (복사본에만). 하루 진행과 서둘러 끝내기(결정 118)가 함께 쓴다 */
export function deliverSatellites(c: CampaignState, orderId: number, events: StrategyEvent[]): void {
  const s = c.strategy;
  const o = s.satelliteOrders.find((x) => x.id === orderId);
  if (!o) return;
  s.satelliteStock += o.quantity;
  s.satelliteOrders = s.satelliteOrders.filter((x) => x !== o);
  events.push({ kind: 'satelliteBuilt', quantity: o.quantity });
}

/** 하루 진행: 제작 주문 진행 → 재고, 궤도 진입 → 가동 (복사본에만, c.day 는 오늘) */
export function advanceSatellites(c: CampaignState, events: StrategyEvent[]): void {
  const s = c.strategy;
  for (const o of s.satelliteOrders) o.daysLeft = Math.max(0, o.daysLeft - 1);
  for (const o of s.satelliteOrders.filter((x) => x.daysLeft === 0)) deliverSatellites(c, o.id, events);
  for (const r of s.regions) {
    if (r.satellite === 'launching' && r.onlineDay !== undefined && r.onlineDay <= c.day) {
      r.satellite = 'active';
      delete r.onlineDay;
      if (!r.left) events.push({ kind: 'satelliteOnline', regionId: r.id });
    }
  }
}
