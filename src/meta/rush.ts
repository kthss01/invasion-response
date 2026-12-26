// 서둘러 끝내기 (결정 118, 19 문서 9절): 남은 날에 비례한 자금을 내면 공사·연구·제작이 바로 끝난다. 요격기의 긴급 수리(hangar.ts rushRepair)와 같은 모양이다.
// - 이미 시작한 일만 된다. 재료는 시작할 때 다 냈으므로 줄지 않고, 기다리는 일(대기열)과 멈춘 일은 서두를 수 없다.
// - 사람 몸의 일(부상·유전자·기갑·감응)과 훈련은 돈으로 당기지 않는다.
// - 끝난 결과는 하루가 지나 끝난 것과 같은 모양(RushDone)으로 돌려주어, 화면이 같은 완료 보고를 쓴다.
import { excavationCost } from './facilities';
import { findResearch } from '../content/research';
import { facilityDef } from '../content/facilities';
import { INTERCEPTOR_ORDERS } from '../content/ufos';
import { RUSH } from '../content/rush';
import type { ResearchId } from '../squad/contract';
import { campaignFunds, finishBaseJobNow } from './base';
import type { BaseEvent } from './facilities';
import { finishFoundryNow } from './foundry';
import { deliverInterceptor } from './interceptorOrders';
import { refreshMissions } from './missions';
import { finishActiveResearch, hasFacility, researchView } from './research';
import type { StrategyEvent } from './strategy';
import { deliverSatellites } from './strategy/satellites';
import type { CampaignState, MetaResult } from './types';

export type RushTarget =
  | { kind: 'base'; id: number }
  | { kind: 'research'; id: string }
  | { kind: 'foundry'; id: string }
  | { kind: 'satellite'; id: number }
  | { kind: 'interceptor'; id: number };

export interface RushQuote {
  /** 내는 자금 */
  cost: number;
  daysLeft: number;
  /** 내고 남는 자금 (모자라면 음수) */
  after: number;
  ok: boolean;
}

/** 바로 끝난 일 (advanceCampaignDays 의 결과와 같은 칸) */
export interface RushDone {
  completed: ResearchId[];
  baseEvents: BaseEvent[];
  foundryCompleted: string[];
  strategyEvents: StrategyEvent[];
}

/** 하루 값과 남은 날. 서두를 수 없는 일이면 null */
function rushRate(c: CampaignState, t: RushTarget): { perDay: number; days: number } | null {
  switch (t.kind) {
    case 'base': {
      const j = c.base.jobs.find((x) => x.id === t.id);
      if (!j?.active) return null;
      const price = j.kind === 'excavate' ? excavationCost(j.floor) : j.facility ? facilityDef(j.facility).funds : 0;
      return { perDay: RUSH.build.base + price * RUSH.build.share, days: j.daysLeft };
    }
    case 'research': {
      const def = findResearch(t.id);
      if (!def || c.research.active !== t.id) return null;
      const days = researchView(c, def).daysLeft;
      return days === null ? null : { perDay: RUSH.research.base + def.baseRp * RUSH.research.perRp, days };
    }
    case 'foundry': {
      const j = c.foundry.active.find((x) => x.id === t.id);
      return j && hasFacility(c, 'foundry') ? { perDay: RUSH.foundry, days: j.daysLeft } : null;
    }
    case 'satellite': {
      const o = c.strategy.satelliteOrders.find((x) => x.id === t.id);
      return o ? { perDay: RUSH.satellite * o.quantity, days: o.daysLeft } : null;
    }
    case 'interceptor': {
      const o = c.interceptorOrders?.find((x) => x.id === t.id);
      return o ? { perDay: RUSH.interceptor.base + (INTERCEPTOR_ORDERS[o.hullType]?.funds ?? 0) * RUSH.interceptor.share, days: o.daysLeft } : null;
    }
  }
}

/** 서두르는 값과 내고 남는 자금 (누르기 전에 보여 준다). 서두를 수 없는 일이면 null */
export function rushQuote(c: CampaignState, t: RushTarget): RushQuote | null {
  const r = rushRate(c, t);
  if (!r) return null;
  const daysLeft = Math.max(1, r.days);
  const cost = Math.ceil(r.perDay * daysLeft);
  const after = campaignFunds(c) - cost;
  return { cost, daysLeft, after, ok: after >= 0 };
}

/** 자금을 내고 바로 끝낸다. 연구·건설로 스토리 관문이 채워지면 스토리 작전도 바로 나온다 */
export function rushFinish(campaign: CampaignState, t: RushTarget): MetaResult<{ cost: number; done: RushDone }> {
  const q = rushQuote(campaign, t);
  if (!q) return { ok: false, error: 'not_queued' };
  if (!q.ok) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  c.materials.sample -= q.cost;
  const done: RushDone = { completed: [], baseEvents: [], foundryCompleted: [], strategyEvents: [] };
  if (t.kind === 'base') done.baseEvents = finishBaseJobNow(c, t.id);
  else if (t.kind === 'research') done.completed = finishActiveResearch(c);
  else if (t.kind === 'foundry') done.foundryCompleted = finishFoundryNow(c, t.id);
  else if (t.kind === 'satellite') deliverSatellites(c, t.id, done.strategyEvents);
  else deliverInterceptor(c, t.id);
  refreshMissions(c, false);
  return { ok: true, campaign: c, cost: q.cost, done };
}
