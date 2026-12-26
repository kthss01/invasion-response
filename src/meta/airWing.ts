// 편대 자리와 편대 짜기 (19 문서 8절, 04 문서 4.15): 열린 자리와 여는 조건, 자리를 못 채우는 까닭, 격납고에서 미리 짜 둔 편대.
// 몇 기까지 나가는지는 air.ts 의 squadronLimit 하나가 정한다. 화면(격납고·연구실·요격 창)은 이 파일을 함께 쓴다.
import { AIR_WING } from '../content/aircraft';
import { INTERCEPTOR_HANGAR_MAX, INTERCEPTOR_ORDERS, STARTING_INTERCEPTORS } from '../content/ufos';
import type { InterceptorRecord } from '../squad/contract';
import { squadronLimit } from './air';
import { canLaunch, pilotOf } from './pilots';
import type { CampaignState, MetaResult } from './types';

/** 셋째 자리를 여는 연구 (squadronLimit 과 같은 조건) */
export const WING_RESEARCH = 'analysis:craft';

export interface WingSlot {
  /** 1 = 편대장 자리 */
  no: number;
  open: boolean;
  /** 여는 조건. 처음부터 열린 자리는 null */
  need: 'firstKill' | 'research' | null;
  /** 조건 글 */
  needText: string;
}

/** 편대 자리 셋. 화면마다 같은 그림을 그린다 */
export function wingSlots(c: CampaignState): WingSlot[] {
  const limit = squadronLimit(c);
  return Array.from({ length: AIR_WING.maxCraft }, (_, i): WingSlot => {
    const need = i === 0 ? null : i === 1 ? 'firstKill' : 'research';
    return { no: i + 1, open: i < limit, need, needText: need === 'firstKill' ? '모선을 처음 격추하면 열린다' : need === 'research' ? '비행체 기술 분석을 마치면 열린다' : '' };
  });
}

/** 전후를 견주어 새로 열린 자리 가운데 가장 뒤의 번호 (없으면 null) */
export function openedWingSlot(before: CampaignState, after: CampaignState): number | null {
  const n = squadronLimit(after);
  return n > squadronLimit(before) ? n : null;
}

// ─── 편대 짜기 ───────────────────────────────────────────

/**
 * 짜 둔 편대: 격납고에서 고른 차례(첫 번째가 편대장)대로 열린 자리만큼. 고르지 않았거나 잃은 기체의 자리는
 * 바로 나갈 수 있는 기체부터 채운다. 정비 중인 기체도 자리에 남아 며칠 뒤 나갈 수 있는지 보인다
 */
export function wingPlan(c: CampaignState): InterceptorRecord[] {
  const picked = (c.wingPlan ?? []).flatMap((id) => c.interceptors.find((i) => i.id === id) ?? []);
  const rest = c.interceptors.filter((i) => !picked.includes(i)).sort((a, b) => Number(canLaunch(c, b)) - Number(canLaunch(c, a)));
  return [...picked, ...rest].slice(0, squadronLimit(c));
}

/** 지금 나갈 편대: 짜 둔 편대에서 나갈 수 있는 기체만, 모자라면 다른 기체로 채운다 (요격 창의 처음 편성) */
export function launchWing(c: CampaignState): InterceptorRecord[] {
  const plan = wingPlan(c);
  return [...plan, ...c.interceptors.filter((i) => !plan.includes(i))].filter((i) => canLaunch(c, i)).slice(0, squadronLimit(c));
}

/** 자리 하나에 기체를 놓는다. 이미 다른 자리에 있으면 서로 바꾼다. seat 는 0부터 (0 = 편대장) */
export function setWingSeat(campaign: CampaignState, seat: number, interceptorId: string): MetaResult<object> {
  if (!campaign.interceptors.some((i) => i.id === interceptorId)) return { ok: false, error: 'unknown_interceptor' };
  const ids = wingPlan(campaign).map((i) => i.id);
  if (!Number.isInteger(seat) || seat < 0 || seat >= squadronLimit(campaign) || seat > ids.length) return { ok: false, error: 'squadron_limit' };
  const from = ids.indexOf(interceptorId);
  if (from >= 0 && seat < ids.length) ids[from] = ids[seat];
  if (from < 0 || seat < ids.length) ids[seat] = interceptorId;
  const c = structuredClone(campaign);
  c.wingPlan = ids;
  return { ok: true, campaign: c };
}

// ─── 모자란 것 ───────────────────────────────────────────

/** 열린 자리를 다 채워 나가지 못하는 까닭 한 줄과 할 수 있는 일 */
export interface WingGap {
  /** craft 기체가 모자라다 · order 만드는 중 · repair 정비 중 · pilot 조종사가 없다 · rest 조종사가 쉰다 */
  kind: 'craft' | 'order' | 'repair' | 'pilot' | 'rest';
  text: string;
  /** 어디서 어떻게 푸는가 */
  fix: string;
  /** 저절로 풀리는 날 수 */
  daysLeft?: number;
  craftId?: string;
}

/** 열린 자리만큼 바로 나갈 수 있으면 빈 목록 */
export function wingGaps(c: CampaignState): WingGap[] {
  const limit = squadronLimit(c);
  if (c.interceptors.filter((i) => canLaunch(c, i)).length >= limit) return [];
  const out: WingGap[] = [];
  const orders = [...(c.interceptorOrders ?? [])].sort((a, b) => a.daysLeft - b.daysLeft);
  const short = limit - c.interceptors.length - orders.length;
  if (short > 0) {
    const def = INTERCEPTOR_ORDERS[STARTING_INTERCEPTORS.hullType];
    const room = INTERCEPTOR_HANGAR_MAX - c.interceptors.length - orders.length;
    out.push({ kind: 'craft', text: `요격기 ${short}대가 모자라다`, fix: `격납고의 빈칸 ${room}곳에서 주문한다. ${def.days}일 뒤 조종사와 함께 온다` });
  }
  for (const o of orders) if (c.interceptors.length < limit) out.push({ kind: 'order', text: '새 요격기를 만드는 중이다', fix: `${o.daysLeft}일 뒤 도착한다. 태울 조종사가 없으면 조종사도 함께 온다`, daysLeft: o.daysLeft });
  const spare = c.pilots.filter((p) => p.status === 'ready' && (p.interceptorId === null || !c.interceptors.some((i) => i.id === p.interceptorId && i.status === 'ready')));
  for (const i of c.interceptors) {
    if (canLaunch(c, i)) continue;
    const p = pilotOf(c, i.id);
    if (i.status !== 'ready') out.push({ kind: 'repair', craftId: i.id, daysLeft: Math.max(1, i.repairDays), text: `${i.name} ${i.status === 'rearming' ? '재무장' : '수리'} ${Math.max(1, i.repairDays)}일`, fix: '기다리거나 격납고에서 합금으로 바로 고친다' });
    else if (!p) out.push({ kind: 'pilot', craftId: i.id, text: `${i.name}에 조종사가 없다`, fix: spare.length > 0 ? `쉬지 않는 조종사 ${spare[0].callsign}를 태운다` : '다른 조종사가 회복하면 태운다. 새 요격기를 주문하면 조종사도 함께 온다' });
    else out.push({ kind: 'rest', craftId: i.id, daysLeft: Math.max(1, p.restDays), text: `${i.name}의 ${p.callsign} ${p.status === 'wounded' ? '부상' : '휴식'} ${Math.max(1, p.restDays)}일`, fix: spare.length > 0 ? `기다리거나 다른 조종사 ${spare[0].callsign}를 태운다` : '회복할 때까지 기다린다' });
  }
  return out;
}
