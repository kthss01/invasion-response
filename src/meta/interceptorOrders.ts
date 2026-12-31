// 요격기 제작 주문 (06 5.3, 결정 56): 주문 → 기간이 지나면 새 기체와 조종사가 격납고에 온다. 결정적이다.
// - 잃은 기체를 채우고 3기 편대를 만들 길이다. 격납고 최대 기체 수에는 주문 중인 기체도 넣는다.
// - 기체가 오면 배치가 없는 파일럿(대기 우선)을 태우고, 없으면 새 조종사가 함께 온다 [잠정: 모집 규칙이 따로 생기면 바꾼다].
// - 자금은 06 임시 규칙대로 에너지 시료로 내고, 항공 지원 협정의 할인은 자금에만 곱한다.
import { HULLS } from '../content/aircraft';
import { CALLSIGNS, INTERCEPTOR_HANGAR_MAX, INTERCEPTOR_ORDERS, STARTING_INTERCEPTORS, type InterceptorOrderDef } from '../content/ufos';
import { Rng } from '../core/rng';
import type { InterceptorRecord, ResourceBag } from '../squad/contract';
import { payBag, resolveBag } from './campaign';
import { totalEngineers } from './foundry';
import { newPilot } from './pilots';
import { mixSeed, randInt } from './random';
import { isUnlocked } from './research';
import { airCostMul } from './strategy';
import type { CampaignState, MetaResult } from './types';

const ORDER_SALT = 0x0a1c;

function vary(rng: Rng, base: number): number {
  return Math.round(base * (1 + (rng.next() * 2 - 1) * STARTING_INTERCEPTORS.variance));
}

/** 새 기체 한 대 (개체 편차 ±5%, 04 4.6). 시작 기체와 제작 기체가 함께 쓴다 */
export function rollInterceptor(rng: Rng, serial: number, callsign: string, hullType: string): InterceptorRecord {
  const hull = HULLS[hullType];
  const hullMax = vary(rng, hull.hullMax);
  return {
    id: `icpt_${serial}`,
    name: `${callsign} ${randInt(rng, 1, 9)}`,
    hullType: hull.id,
    hull: hullMax,
    hullMax,
    speed: vary(rng, hull.speed),
    agility: Math.min(100, vary(rng, hull.agility)),
    weaponPart: STARTING_INTERCEPTORS.weaponPart,
    missilePart: STARTING_INTERCEPTORS.missilePart,
    moduleParts: [],
    kills: 0,
    sorties: 0,
    status: 'ready',
    repairDays: 0,
    escortKills: 0,
    damageTaken: 0,
  };
}

/** 제작한 기체: 번호는 잃은 기체까지 통틀어 다음 번호, 호출명은 지금 기체와 겹치지 않게 */
function newInterceptor(c: CampaignState, hullType: string): InterceptorRecord {
  const serial = 1 + Math.max(0, ...[...c.interceptors, ...c.interceptorMemorial].map((i) => Number(i.id.split('_')[1]) || 0));
  const rng = new Rng(mixSeed(c.seed, ORDER_SALT + serial));
  const names = rng.shuffle(CALLSIGNS);
  const free = names.find((n) => !c.interceptors.some((i) => i.name.startsWith(n))) ?? names[0];
  return rollInterceptor(rng, serial, free, hullType);
}

/** 주문 비용 (자금 + 재료) */
export function interceptorOrderCost(c: CampaignState, def: InterceptorOrderDef): ResourceBag {
  return { ...def.cost, sample: Math.ceil(def.funds * airCostMul(c)) };
}

/** 지금 주문할 수 없는 이유 (가능하면 null) */
export function interceptorOrderBlock(c: CampaignState, hullType: string): 'unknown_part' | 'hangar_full' | 'not_enough_engineers' | 'not_enough_materials' | null {
  const def = INTERCEPTOR_ORDERS[hullType];
  if (!def || (def.unlock && !isUnlocked(c, def.unlock))) return 'unknown_part';
  if (c.interceptors.length + (c.interceptorOrders?.length ?? 0) >= INTERCEPTOR_HANGAR_MAX) return 'hangar_full';
  if (totalEngineers(c) < def.minEngineers) return 'not_enough_engineers';
  return resolveBag(c, interceptorOrderCost(c, def)) === null ? 'not_enough_materials' : null;
}

export function orderInterceptor(campaign: CampaignState, hullType: string): MetaResult<object> {
  const block = interceptorOrderBlock(campaign, hullType);
  if (block) return { ok: false, error: block };
  const def = INTERCEPTOR_ORDERS[hullType];
  const c = structuredClone(campaign);
  payBag(c, resolveBag(c, interceptorOrderCost(c, def))!);
  c.interceptorOrders = [...(c.interceptorOrders ?? []), { id: c.strategy.nextOrderId++, hullType, days: def.days, daysLeft: def.days }];
  return { ok: true, campaign: c };
}

/** 하루 진행 (복사본에만). 도착한 기체를 돌려준다 */
export function advanceInterceptorOrders(c: CampaignState): InterceptorRecord[] {
  if (!c.interceptorOrders?.length) return [];
  for (const o of c.interceptorOrders) o.daysLeft -= 1;
  return c.interceptorOrders.filter((o) => o.daysLeft <= 0).flatMap((o) => deliverInterceptor(c, o.id) ?? []);
}

/** 주문 하나를 격납고에 넣고 파일럿을 태운다 (복사본에만). 하루 진행과 서둘러 끝내기(결정 118)가 함께 쓴다 */
export function deliverInterceptor(c: CampaignState, orderId: number): InterceptorRecord | null {
  const o = c.interceptorOrders?.find((x) => x.id === orderId);
  if (!o) return null;
  const icpt = newInterceptor(c, o.hullType);
  c.interceptors.push(icpt);
  const spare = c.pilots.filter((p) => p.interceptorId === null).sort((a, b) => Number(b.status === 'ready') - Number(a.status === 'ready'))[0];
  if (spare) spare.interceptorId = icpt.id;
  else c.pilots.push(newPilot(c, icpt.id));
  c.interceptorOrders = c.interceptorOrders!.filter((x) => x !== o);
  return icpt;
}
