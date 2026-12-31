// 개량 공방 규칙 (장비 제작 설계 06 6.2, 과제 목록은 05 5.2 → src/content/foundry.ts). 결정적이며 무작위를 쓰지 않는다.
// - 조건: 해금 키(연구), 개량 공방 완공, 최소 기술자(소모하지 않고 공유), 자금·재료. 동시 진행 제한 없음.
// - 기간: 시작 순간 기술자·크레딧으로 계산해 고정한다. 하루 단위로 연구·기지 공사와 함께 진행한다(src/meta/base.ts).
// - 비용: 시작할 때 모두 낸다(자금 = 시료 1:1 [잠정]). 완료하면 공작동 인접 환급, 취소하면 자금·재료 50% 환불.
// - 효과: 완료 후 개량 공방이 있을 때만 켜진다. 공방을 철거하면 진행도 멈춘다(06 6.2, 04 1.2).
import {
  FOUNDRY_CANCEL_REFUND,
  FOUNDRY_PROJECTS,
  FOUNDRY_TIME,
  findFoundryProject,
  foundryFunds,
} from '../content/foundry';
import type { FoundryProjectDef } from '../content/foundry';
import type { CampaignMods, ResourceBag } from '../squad/contract';
import { addKey, bagCount, payBag, resolveBag } from './campaign';
import { facilityEffects, workshopRefund } from './facilities';
import { hasFacility, isUnlocked } from './research';
import type { CampaignState, FoundryJob, MetaResult } from './types';

/** 06 임시 규칙: 전략층 인력이 들어오기 전 기술자 수 = 5 + 4 × 스토리 진행 [잠정] */
export function staffEngineers(c: CampaignState): number {
  // 06 임시 규칙 + 전략층 월간 보고로 받은 기술자(권역 위성 보상, 04 3.4 ⑥)
  return 5 + 4 * c.storyProgress + (c.strategy?.engineersGained ?? 0);
}

/** 보유 기술자 총수 (공작동 보너스 포함) */
export function totalEngineers(c: CampaignState): number {
  return staffEngineers(c) + facilityEffects(c.base).engineersBonus;
}

/** 이 과제에 적용되는 연구 크레딧 수 */
export function foundryCredits(c: CampaignState, def: FoundryProjectDef): number {
  return c.research.credits.filter((k) => k === 'all' || def.creditTags.includes(k)).length;
}

/** 기간(일) = ceil(기본 × max(0.25, 0.5^크레딧) × max(0.5, 1 − 0.02 × (기술자 − 최소))) */
export function foundryDays(c: CampaignState, def: FoundryProjectDef, engineers = totalEngineers(c)): number {
  const credit = Math.max(FOUNDRY_TIME.creditFloor, FOUNDRY_TIME.creditFactor ** foundryCredits(c, def));
  const staff = Math.max(FOUNDRY_TIME.staffFloor, 1 - FOUNDRY_TIME.perExtraEngineer * Math.max(0, engineers - def.minEngineers));
  return Math.max(1, Math.ceil(Math.round(def.baseDays * credit * staff * 1000) / 1000));
}

/** 시작할 때 내는 묶음 (자금을 시료로 합친 것) */
export function foundryBag(def: FoundryProjectDef): ResourceBag {
  return { ...def.cost, sample: (def.cost.sample ?? 0) + foundryFunds(def) };
}

/** 과제를 시작할 수 없는 사유. 화면은 kind 별 문구를 만든다 */
export type FoundryShortage =
  | { kind: 'done' }
  | { kind: 'active' }
  | { kind: 'research'; unlock: string; prereq: string }
  | { kind: 'facility' }
  | { kind: 'engineers'; need: number; have: number }
  | { kind: 'funds'; need: number; have: number }
  | { kind: 'material'; key: string; need: number; have: number };

export type FoundryStatus = 'done' | 'active' | 'available' | 'blocked' | 'locked';

export interface FoundryView {
  def: FoundryProjectDef;
  /** done: 완료(효과 켜짐 여부는 effectOn), active: 진행 중, available: 시작 가능, blocked: 해금됐지만 조건 부족, locked: 연구 전 */
  status: FoundryStatus;
  /** 효과가 지금 켜져 있는가 (완료 + 개량 공방 있음) */
  effectOn: boolean;
  /** 자금 (시료) */
  funds: number;
  /** 재료 (자금 제외) */
  items: ResourceBag;
  /** 지금 시작하면 걸리는 일수, 진행 중이면 전체 일수 */
  days: number;
  /** 진행 중일 때 남은 일수 */
  daysLeft?: number;
  /** 진행이 멈췄는가 (개량 공방 철거) */
  paused?: boolean;
  shortages: FoundryShortage[];
}

function shortagesOf(c: CampaignState, def: FoundryProjectDef): FoundryShortage[] {
  if (c.foundry.done.includes(def.id)) return [{ kind: 'done' }];
  if (c.foundry.active.some((j) => j.id === def.id)) return [{ kind: 'active' }];
  const out: FoundryShortage[] = [];
  if (!isUnlocked(c, def.id)) out.push({ kind: 'research', unlock: def.id, prereq: def.prereq });
  if (!hasFacility(c, 'foundry')) out.push({ kind: 'facility' });
  const eng = totalEngineers(c);
  if (eng < def.minEngineers) out.push({ kind: 'engineers', need: def.minEngineers, have: eng });
  const funds = foundryFunds(def) + (def.cost.sample ?? 0);
  if (c.materials.sample < funds) out.push({ kind: 'funds', need: funds, have: c.materials.sample });
  for (const [key, n] of Object.entries(def.cost)) {
    if (key === 'sample' || !n) continue;
    const have = key.endsWith(':*') ? 0 : bagCount(c, key);
    if (key.endsWith(':*') ? resolveBag(c, { [key]: n }) === null : have < n) out.push({ kind: 'material', key, need: n, have });
  }
  return out;
}

export function foundryView(c: CampaignState, def: FoundryProjectDef): FoundryView {
  const job = c.foundry.active.find((j) => j.id === def.id);
  const done = c.foundry.done.includes(def.id);
  const shortages = shortagesOf(c, def);
  const items: ResourceBag = { ...def.cost };
  delete items.sample;
  const view: FoundryView = {
    def,
    status: done ? 'done' : job ? 'active' : !isUnlocked(c, def.id) ? 'locked' : shortages.length ? 'blocked' : 'available',
    effectOn: foundryEffectOn(c, def.id),
    funds: foundryFunds(def) + (def.cost.sample ?? 0),
    items,
    days: job ? job.days : foundryDays(c, def),
    shortages,
  };
  if (job) {
    view.daysLeft = job.daysLeft;
    view.paused = !hasFacility(c, 'foundry');
  }
  return view;
}

/** 정비 본부 "개량 공방" 탭 목록 (과제 표 순서) */
export function listFoundry(c: CampaignState): FoundryView[] {
  return FOUNDRY_PROJECTS.map((def) => foundryView(c, def));
}

// ─── 행동 ───────────────────────────────────────────────

export function startFoundry(campaign: CampaignState, projectId: string): MetaResult<{ days: number }> {
  const def = findFoundryProject(projectId);
  if (!def) return { ok: false, error: 'unknown_item' };
  const s = shortagesOf(campaign, def);
  const first = s[0];
  if (first) {
    switch (first.kind) {
      case 'done':
        return { ok: false, error: 'foundry_done' };
      case 'active':
        return { ok: false, error: 'already_queued' };
      case 'research':
        return { ok: false, error: 'locked' };
      case 'facility':
        return { ok: false, error: 'no_facility' };
      case 'engineers':
        return { ok: false, error: 'not_enough_engineers' };
      default:
        return { ok: false, error: 'not_enough_materials' };
    }
  }
  const c = structuredClone(campaign);
  const paidAll = payBag(c, foundryBag(def));
  if (!paidAll) return { ok: false, error: 'not_enough_materials' };
  const funds = foundryFunds(def);
  const items: Record<string, number> = { ...paidAll };
  items.sample -= funds;
  if (items.sample <= 0) delete items.sample;
  const days = foundryDays(campaign, def);
  c.foundry.active.push({ id: def.id, days, daysLeft: days, paid: { funds, items } });
  return { ok: true, campaign: c, days };
}

/** 진행 중 과제 취소: 진행은 사라지고 자금·재료 50%(내림)를 돌려받는다 */
export function cancelFoundry(campaign: CampaignState, projectId: string): MetaResult<{ refunded: Record<string, number> }> {
  const job = campaign.foundry.active.find((j) => j.id === projectId);
  if (!job) return { ok: false, error: 'not_queued' };
  const c = structuredClone(campaign);
  c.foundry.active = c.foundry.active.filter((j) => j.id !== projectId);
  const refunded: Record<string, number> = {};
  const give = (key: string, n: number): void => {
    const back = Math.floor(n * FOUNDRY_CANCEL_REFUND);
    if (back <= 0) return;
    addKey(c, key, back);
    refunded[key] = (refunded[key] ?? 0) + back;
  };
  give('sample', job.paid.funds);
  for (const [k, n] of Object.entries(job.paid.items)) give(k, n);
  return { ok: true, campaign: c, refunded };
}

// ─── 시간 ───────────────────────────────────────────────

/**
 * 하루 진행 (복사본에만 호출). 개량 공방이 없으면 멈춘다. 끝난 과제 ID 를 돌려주고, 공작동 인접 환급을 시료로 준다.
 */
export function advanceFoundryDay(c: CampaignState): string[] {
  if (!hasFacility(c, 'foundry')) return [];
  for (const job of c.foundry.active) job.daysLeft -= 1;
  return settleFoundry(c);
}

/** 서둘러 끝내기 (결정 118): 과제 하나를 지금 끝낸다 (복사본에만 호출) */
export function finishFoundryNow(c: CampaignState, projectId: string): string[] {
  const job = c.foundry.active.find((j) => j.id === projectId);
  if (job) job.daysLeft = 0;
  return settleFoundry(c);
}

function settleFoundry(c: CampaignState): string[] {
  const finished: string[] = [];
  for (const job of c.foundry.active) {
    if (job.daysLeft > 0) continue;
    finished.push(job.id);
    c.foundry.done.push(job.id);
    const refund = workshopRefund(c.base, job.paid.funds);
    if (refund > 0) addKey(c, 'sample', refund);
  }
  c.foundry.active = c.foundry.active.filter((j) => j.daysLeft > 0);
  return finished;
}

// ─── 효과 ───────────────────────────────────────────────

/** 과제 효과가 켜져 있는가 (완료 + 개량 공방 있음) */
export function foundryEffectOn(c: CampaignState, projectId: string): boolean {
  return c.foundry.done.includes(projectId) && hasFacility(c, 'foundry');
}

/** 켜진 과제 효과를 런 입력(campaignMods) 모양으로 모은다. 효과가 없으면 빈 객체 */
export function foundryMods(c: CampaignState): CampaignMods {
  const on = FOUNDRY_PROJECTS.filter((d) => foundryEffectOn(c, d.id));
  if (on.length === 0) return {};
  const out: CampaignMods = { foundry: on.map((d) => d.id) };
  let reload = 1;
  let magazine = 1;
  let command = 1;
  let bleed = 0;
  for (const d of on) {
    const e = d.effect;
    if (e.salvage) out.salvage = true;
    reload *= e.reloadMul ?? 1;
    magazine *= e.magazineMul ?? 1;
    command *= e.commandBonusMul ?? 1;
    bleed += e.bleedOutBonusSec ?? 0;
  }
  if (reload !== 1) out.reloadMul = reload;
  if (magazine !== 1) out.magazineMul = magazine;
  if (command !== 1) out.commandBonusMul = command;
  if (bleed > 0) out.bleedOutBonusSec = bleed;
  return out;
}

/** 표시용: 진행 중 과제 (남은 일수 순) */
export function activeFoundryJobs(c: CampaignState): FoundryJob[] {
  return [...c.foundry.active].sort((a, b) => a.daysLeft - b.daysLeft || a.id.localeCompare(b.id));
}
