// 협약 요청 (04 2.5, 06 7.3). 20 + (0~7)일마다 지역 하나가 물품 또는 위성을 요청하고, 기한(20일) 안에 넘기면
// 자금(기준값 × 1.3~1.5)·인력(과학자 또는 기술자)·그 지역 공포 −1 을 받는다. 기한이 지나면 벌칙 없이 사라진다.
// - 물품 기준값 = 처분가 × 수량 (06 7.3). 위성 기준값 = 위성 제작비, 위성은 소유가 유지되고 그 지역 위에 발사된다.
// - 무작위는 캠페인 시드(nextRng)에서만 만든다.
import { COUNCIL_REQUEST, DISPOSAL_PRICES, SATELLITE, findStrategyRegion } from '../../content/strategy';
import { bagCount, payBag } from '../campaign';
import { nextRng, pick, randInt } from '../random';
import type { CampaignState, MetaResult } from '../types';
import { applyPanic } from './panic';
import { satelliteLaunchBlock, startLaunch } from './satellites';
import type { CouncilRequest, StrategyEvent } from './types';

/** 요청 하나를 만든다(복사본에만). 이탈하지 않은 지역이 없으면 null */
export function createCouncilRequest(c: CampaignState): CouncilRequest | null {
  const s = c.strategy;
  const live = s.regions.filter((r) => !r.left);
  if (live.length === 0) return null;
  const rng = nextRng(c);
  const region = pick(rng, live);
  const mul = COUNCIL_REQUEST.rewardMul[0] + rng.next() * (COUNCIL_REQUEST.rewardMul[1] - COUNCIL_REQUEST.rewardMul[0]);
  const staff = { kind: rng.next() < 0.5 ? ('scientists' as const) : ('engineers' as const), count: COUNCIL_REQUEST.staffReward };
  const base: Omit<CouncilRequest, 'kind' | 'quantity' | 'rewardFunds'> = {
    id: `req_${s.requestSerial++}`,
    regionId: region.id,
    rewardStaff: staff,
    createdDay: c.day,
    expiresDay: c.day + COUNCIL_REQUEST.deadlineDays,
  };
  // 위성 요청: 그 지역에 위성이 없을 때만 (재고·관제 용량은 납품할 때 검사)
  if (region.satellite === 'none' && rng.next() < COUNCIL_REQUEST.satelliteChance) {
    return { ...base, kind: 'satellite', quantity: 1, rewardFunds: Math.ceil(SATELLITE.cost * mul) };
  }
  const item = pick(rng, COUNCIL_REQUEST.items);
  const quantity = randInt(rng, item.min, item.max);
  return { ...base, kind: 'item', key: item.key, quantity, rewardFunds: Math.ceil((DISPOSAL_PRICES[item.key] ?? 1) * quantity * mul) };
}

/** 요청한 지역 표시명 */
export function requestRegionName(r: CouncilRequest): string {
  return findStrategyRegion(r.regionId)?.name ?? r.regionId;
}

export type RequestBlock = 'unknown_request' | 'region_unavailable' | 'not_enough_materials' | 'no_satellite' | 'satellite_capacity';

/** 납품할 수 없는 이유 (화면은 버튼을 막는다). 납품할 수 있으면 null */
export function requestBlock(c: CampaignState, requestId: string): RequestBlock | null {
  const r = c.strategy.requests.find((x) => x.id === requestId);
  if (!r) return 'unknown_request';
  const region = c.strategy.regions.find((x) => x.id === r.regionId);
  if (!region || region.left) return 'region_unavailable';
  if (r.kind === 'item') return bagCount(c, r.key!) >= r.quantity ? null : 'not_enough_materials';
  const b = satelliteLaunchBlock(c, r.regionId);
  if (b === 'no_satellite' || b === 'satellite_capacity') return b;
  return b ? 'region_unavailable' : null;
}

/**
 * 협약 요청 납품: 물품을 재고에서 넘기거나(위성 요청이면 그 지역에 위성 발사) 자금·인력·공포 −1 을 받는다.
 * 기술자 보상은 strategy.engineersGained 에, 과학자 보상은 staffing.scientists 에 더한다(월간 보고와 같다).
 */
export function fulfillCouncilRequest(campaign: CampaignState, requestId: string): MetaResult<{ events: StrategyEvent[]; request: CouncilRequest }> {
  const block = requestBlock(campaign, requestId);
  if (block === 'unknown_request') return { ok: false, error: 'unknown_item' };
  if (block) return { ok: false, error: block };
  const c = structuredClone(campaign);
  const s = c.strategy;
  const request = s.requests.find((x) => x.id === requestId)!;
  const events: StrategyEvent[] = [];
  if (request.kind === 'item') {
    if (!payBag(c, { [request.key!]: request.quantity })) return { ok: false, error: 'not_enough_materials' };
  } else {
    startLaunch(c, request.regionId, events);
  }
  s.requests = s.requests.filter((x) => x.id !== requestId);
  c.materials.sample += request.rewardFunds;
  grantStaff(c, request.rewardStaff, 'request', events);
  applyPanic(c, { kind: 'requestFulfilled', regionId: request.regionId }, events);
  events.push({ kind: 'requestFulfilled', requestId, regionId: request.regionId });
  return { ok: true, campaign: c, events, request };
}

/** 인력 보상 (복사본에만) */
export function grantStaff(c: CampaignState, staff: { kind: 'scientists' | 'engineers'; count: number }, source: 'council' | 'request' | 'mission' | 'incident', events: StrategyEvent[]): void {
  const n = Math.max(0, Math.floor(staff.count));
  if (n === 0) return;
  if (staff.kind === 'scientists') c.staffing.scientists += n;
  else c.strategy.engineersGained += n;
  events.push({ kind: 'staffGained', source, scientists: staff.kind === 'scientists' ? n : 0, engineers: staff.kind === 'engineers' ? n : 0 });
}

/** 하루 진행 (복사본에만, c.day 는 오늘): 기한 지난 요청 정리 → 오늘이 요청 날이면 새 요청 */
export function advanceRequests(c: CampaignState, events: StrategyEvent[]): void {
  const s = c.strategy;
  const expired = s.requests.filter((r) => r.expiresDay <= c.day);
  if (expired.length > 0) {
    s.requests = s.requests.filter((r) => r.expiresDay > c.day);
    for (const r of expired) events.push({ kind: 'requestExpired', requestId: r.id, regionId: r.regionId });
  }
  if (s.lost || c.day < s.nextRequestDay) return;
  const req = createCouncilRequest(c);
  if (req) {
    s.requests.push(req);
    events.push({ kind: 'councilRequest', request: structuredClone(req) });
  }
  const rng = nextRng(c);
  s.nextRequestDay = c.day + COUNCIL_REQUEST.intervalDays + randInt(rng, 0, COUNCIL_REQUEST.jitterDays);
}
