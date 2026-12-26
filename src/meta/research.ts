// 연구 규칙 (docs/design/05-research.md 3·4·9.2절). 결정적이며 무작위를 쓰지 않는다.
// - 진행 중 연구는 0~1개. 바꿔도 쌓인 연구량은 started 에 남고, 재료는 처음 착수할 때 한 번만 낸다.
// - 예약 대기열 3칸. 진행 중 연구가 없으면 앞에서부터 자동으로 시작하고, 재료가 모자란 항목은 건너뛴다(대기열에 남는다).
// - 하루에 일일 연구량만큼 진행하고, 하루에 하나만 끝난다. 남은 연구량은 다음 연구로 넘긴다.
// - 완료 효과(unlocks)는 끝낸 연구 목록에서 계산한다(저장하지 않는다). 시설은 기지(c.base)에 실제로 지은 것만 있다(연구는 건설을 허가할 뿐이다).
import { CONTAINMENT_CAPACITY, RESEARCH, RESEARCH_CREDIT, RESEARCH_QUEUE_MAX, RESEARCH_RATE, findResearch } from '../content/research';
import type { ResearchDef } from '../content/research';
import type { ResearchId, ResearchStaffing, UnlockId } from '../squad/contract';
import { bagCount, payBag, resolveBag } from './campaign';
import { researchStaffing } from './facilities';
import { instantResearch } from './strategy/bonuses';
import type { CampaignState, MetaResult } from './types';

// ─── 속도와 필요 연구량 ─────────────────────────────────

/** 일일 연구량 = (과학자 + 앞의 10명까지 한 번 더) × (1 + 0.2 × 연구동 + 0.1 × 맞닿은 연구동 쌍) (05 3.2, 04 2.2) */
export function researchPointsPerDay(staff: ResearchStaffing): number {
  const bonus = 1 + RESEARCH_RATE.perLab * staff.labs + RESEARCH_RATE.perAdjacentPair * staff.labAdjacency;
  const n = Math.max(0, staff.scientists);
  return roundRp((n + RESEARCH_RATE.leadBonus * Math.min(n, RESEARCH_RATE.leadScientists)) * bonus);
}

/** 캠페인의 연구 인력: 과학자 수 + 기지의 연구동·인접 쌍 */
export function currentStaffing(c: CampaignState): ResearchStaffing {
  return researchStaffing(c.base, c.staffing.scientists);
}

/** 캠페인의 일일 연구량 */
export function researchRate(c: CampaignState): number {
  return researchPointsPerDay(currentStaffing(c));
}

/** 이 연구에 적용되는 크레딧 수 (같은 분야 또는 'all') */
export function creditsApplied(c: CampaignState, def: ResearchDef): number {
  return c.research.credits.filter((k) => k === 'all' || def.creditTags.includes(k)).length;
}

/** 필요 연구량 = 기본 × 0.5^크레딧 × 다른 연구 보정, 하한 기본의 25%. 진행 중 연구에도 바로 적용된다 */
export function requiredRp(c: CampaignState, def: ResearchDef): number {
  // 생체 해석 공조(남미 권역 보너스): 해부·심문은 즉시 끝난다 (04 3.2)
  if (instantResearch(c, def.kind)) return 0;
  let mult = RESEARCH_CREDIT.factor ** creditsApplied(c, def);
  for (const d of def.rpDiscounts ?? []) {
    if (c.research.done.includes(d.by)) mult *= 1 - d.ratio;
  }
  return roundRp(def.baseRp * Math.max(RESEARCH_CREDIT.floor, mult));
}

/** 부동소수 오차를 없애려고 연구량은 소수 셋째 자리까지만 쓴다 */
function roundRp(v: number): number {
  return Math.round(v * 1000) / 1000;
}

// ─── 해금 ───────────────────────────────────────────────

/** 끝낸 연구가 연 해금 키 전체 */
export function unlockedSet(c: CampaignState): Set<UnlockId> {
  const out = new Set<UnlockId>();
  for (const id of c.research.done) for (const u of findResearch(id)?.unlocks ?? []) out.add(u);
  return out;
}

export function isUnlocked(c: CampaignState, unlock: UnlockId): boolean {
  return c.research.done.some((id) => findResearch(id)?.unlocks.includes(unlock) ?? false);
}

/** 기지에 완공된 시설 (FacilityId, 칸 순서, 중복 없음). 연구의 facility:<id> 해금은 건설 허가일 뿐이다 */
export function builtFacilities(c: CampaignState): string[] {
  const out: string[] = [];
  for (const cell of c.base.cells) if (cell.facility && !out.includes(cell.facility)) out.push(cell.facility);
  return out;
}

export function hasFacility(c: CampaignState, facility: string): boolean {
  return c.base.cells.some((cell) => cell.facility === facility);
}

/** 포로를 둘 수 있는 자리 (완공된 격리 수용실 수 × CONTAINMENT_CAPACITY) */
export function containmentCapacity(c: CampaignState): number {
  return c.base.cells.filter((cell) => cell.facility === 'containment').length * CONTAINMENT_CAPACITY;
}

/** 지금 데리고 있는 포로 수 */
export function captiveCount(c: CampaignState): number {
  return Object.entries(c.stores).reduce((sum, [k, n]) => (k.startsWith('captive:') ? sum + n : sum), 0);
}

// ─── 상태와 목록 ─────────────────────────────────────────

export type ResearchStatus = 'done' | 'active' | 'queued' | 'available' | 'blocked' | 'locked';

function prereqsMet(c: CampaignState, def: ResearchDef): boolean {
  const done = c.research.done;
  return def.prereqs.every((p) => done.includes(p)) && (def.prereqsAny ?? []).every((group) => group.some((p) => done.includes(p)));
}

/** 목록에 보이는가: 조건이 없거나, 재료를 가졌거나, 이미 착수·완료했다 */
export function researchVisible(c: CampaignState, def: ResearchDef): boolean {
  if (!def.visibleWhen) return true;
  if (c.research.done.includes(def.id) || def.id in c.research.started) return true;
  return Object.entries(def.visibleWhen.has).every(([k, n]) => bagCount(c, k) >= (n ?? 0));
}

/**
 * 연구 상태. locked = 선행 연구·시설 미충족, blocked = 착수 가능하지만 재료 부족, available = 착수 가능(또는 이미 재료를 낸 연구).
 */
export function researchStatus(c: CampaignState, def: ResearchDef): ResearchStatus {
  const r = c.research;
  if (r.done.includes(def.id)) return 'done';
  if (r.active === def.id) return 'active';
  if (r.queue.includes(def.id)) return 'queued';
  if (!prereqsMet(c, def) || (def.requiresFacility !== undefined && !hasFacility(c, def.requiresFacility))) return 'locked';
  if (def.id in r.started) return 'available';
  return resolveBag(c, def.cost) ? 'available' : 'blocked';
}

export interface ResearchView {
  def: ResearchDef;
  status: ResearchStatus;
  /** 쌓인 연구량 */
  progress: number;
  /** 필요 연구량 (크레딧·보정 반영) */
  required: number;
  /** 지금 속도로 남은 일수 (끝났으면 0, 속도가 0이면 null) */
  daysLeft: number | null;
  /** 적용된 크레딧 수 */
  credits: number;
  /** 재료를 이미 냈는가 */
  paid: boolean;
  /** 대기열 위치 (1부터) */
  queuePos?: number;
}

export function researchView(c: CampaignState, def: ResearchDef): ResearchView {
  const status = researchStatus(c, def);
  const progress = c.research.started[def.id] ?? 0;
  const required = requiredRp(c, def);
  const rate = researchRate(c);
  const left = Math.max(0, required - progress);
  const view: ResearchView = {
    def,
    status,
    progress: status === 'done' ? required : progress,
    required,
    daysLeft: status === 'done' || left === 0 ? 0 : rate > 0 ? Math.ceil(left / rate - 1e-9) : null,
    credits: creditsApplied(c, def),
    paid: status === 'done' || def.id in c.research.started,
  };
  const pos = c.research.queue.indexOf(def.id);
  if (pos >= 0) view.queuePos = pos + 1;
  return view;
}

/** 연구실 목록 (보이는 연구만, 정의 순서) */
export function listResearch(c: CampaignState): ResearchView[] {
  return RESEARCH.filter((def) => researchVisible(c, def)).map((def) => researchView(c, def));
}

// ─── 시작·대기열 ─────────────────────────────────────────

/**
 * 연구를 시작한다(진행 중 연구를 바꾼다). 처음 착수하는 연구면 재료를 낸다.
 * 이전 진행 연구의 연구량은 남고, 이 연구가 대기열에 있었다면 대기열에서 빠진다.
 */
export function startResearch(campaign: CampaignState, researchId: string): MetaResult {
  const def = findResearch(researchId);
  if (!def) return { ok: false, error: 'unknown_item' };
  const status = researchStatus(campaign, def);
  if (status === 'done') return { ok: false, error: 'research_done' };
  if (status === 'active') return { ok: true, campaign: structuredClone(campaign) };
  if (status === 'locked' || !researchVisible(campaign, def)) return { ok: false, error: 'locked' };
  const c = structuredClone(campaign);
  if (!(def.id in c.research.started)) {
    if (!payBag(c, def.cost)) return { ok: false, error: 'not_enough_materials' };
    c.research.started[def.id] = 0;
  }
  c.research.queue = c.research.queue.filter((id) => id !== def.id);
  c.research.active = def.id;
  // 즉시 끝나는 연구(권역 보너스)는 바로 완료하고 대기열의 다음 연구를 시작한다
  if (requiredRp(c, def) === 0) {
    complete(c, def);
    autoStart(c);
  }
  return { ok: true, campaign: c };
}

/** 예약 대기열 끝에 넣는다. 재료는 자동 시작할 때 낸다 */
export function enqueueResearch(campaign: CampaignState, researchId: string): MetaResult {
  const def = findResearch(researchId);
  if (!def) return { ok: false, error: 'unknown_item' };
  const status = researchStatus(campaign, def);
  if (status === 'done') return { ok: false, error: 'research_done' };
  if (status === 'active' || status === 'queued') return { ok: false, error: 'already_queued' };
  if (status === 'locked' || !researchVisible(campaign, def)) return { ok: false, error: 'locked' };
  if (campaign.research.queue.length >= RESEARCH_QUEUE_MAX) return { ok: false, error: 'queue_full' };
  const c = structuredClone(campaign);
  c.research.queue.push(def.id);
  return { ok: true, campaign: c };
}

export function dequeueResearch(campaign: CampaignState, researchId: string): MetaResult {
  if (!campaign.research.queue.includes(researchId)) return { ok: false, error: 'not_queued' };
  const c = structuredClone(campaign);
  c.research.queue = c.research.queue.filter((id) => id !== researchId);
  return { ok: true, campaign: c };
}

// ─── 시간 진행 ───────────────────────────────────────────

/** 대기열에서 시작할 수 있는 첫 연구를 시작한다. 끝났거나 잠긴 항목은 지우고, 재료가 모자란 항목은 남겨 둔다 */
function autoStart(c: CampaignState): void {
  const q = c.research.queue;
  for (let i = 0; i < q.length; ) {
    const def = findResearch(q[i]);
    const status = def ? researchStatus(c, def) : 'locked';
    if (!def || status === 'done' || status === 'locked') {
      q.splice(i, 1);
      continue;
    }
    if (!(def.id in c.research.started)) {
      if (!payBag(c, def.cost)) {
        i += 1;
        continue;
      }
      c.research.started[def.id] = 0;
    }
    q.splice(i, 1);
    c.research.active = def.id;
    return;
  }
}

function complete(c: CampaignState, def: ResearchDef): void {
  c.research.done.push(def.id);
  delete c.research.started[def.id];
  c.research.active = null;
  if (def.grantsCredit) c.research.credits.push(def.grantsCredit);
}

/** 진행 중인 연구를 지금 끝내고 대기열의 다음 연구를 시작한다 (복사본에만 호출, 결정 118 서둘러 끝내기) */
export function finishActiveResearch(c: CampaignState): ResearchId[] {
  const def = c.research.active ? findResearch(c.research.active) : undefined;
  if (!def) return [];
  complete(c, def);
  autoStart(c);
  return [def.id];
}

/**
 * days 일 동안 연구를 진행한다(복사본에만 호출). 끝난 연구 ID 를 끝난 순서로 돌려준다.
 * 하루에 하나만 끝나고, 남는 연구량은 다음으로 시작한 연구에 더한다(그날 다시 끝나지는 않는다).
 */
export function advanceDays(c: CampaignState, days: number): ResearchId[] {
  const finished: ResearchId[] = [];
  const n = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  for (let d = 0; d < n; d++) {
    c.day += 1;
    if (!c.research.active) autoStart(c);
    const id = c.research.active;
    if (!id) continue;
    const def = findResearch(id);
    if (!def) {
      c.research.active = null;
      continue;
    }
    const progress = roundRp((c.research.started[id] ?? 0) + researchRate(c));
    c.research.started[id] = progress;
    const need = requiredRp(c, def);
    if (progress < need) continue;
    complete(c, def);
    finished.push(id);
    autoStart(c);
    const next = c.research.active;
    if (next) c.research.started[next] = roundRp((c.research.started[next] ?? 0) + progress - need);
  }
  return finished;
}

