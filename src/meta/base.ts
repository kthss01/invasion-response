// 기지 건설을 캠페인에 잇는 규칙 (전략층 04 1절, 규칙 본체는 src/meta/facilities). 결정적이며 무작위를 쓰지 않는다.
// - 캠페인에 아직 자금이 없으므로 06 문서의 임시 규칙대로 자금 = 에너지 시료 1:1 로 낸다 [잠정].
// - 기술자는 06 임시 규칙(5 + 4 × 스토리 진행) + 공작동 보너스(src/meta/foundry.ts), 과학자는 c.staffing.scientists 를 쓴다.
// - 시간: 하루가 지나면 연구 → 개량 공방 → 요격기·접촉 → 전략층(납치·테러·위성·월간 보고) → 기지 공사 순서로 진행한다(advanceCampaignDays).
//   작전 1회 = 3일.
import type { FacilityId } from '../content/facilities';
import type { ResearchId, ResourceBag, SoldierRecord } from '../squad/contract';
import { MATERIAL_IDS, addKey, isMaterialId } from './campaign';
import {
  advanceDays as advanceBaseDays,
  build,
  cancelJob,
  dismantle,
  excavate,
  cellAt,
  facilityEffects,
  finishJobNow,
  newBaseLayout,
  quoteBuild,
  quoteExcavate,
  researchStaffing,
} from './facilities';
import type { BaseEvent, BaseLayout, BaseQuote, BaseResult, BuildContext } from './facilities';
import { advanceAirDay } from './air';
import { advanceIncidents, advanceStrategyDay, ensureRescueMission, expireOffers, facilityFundsMul, nextIncidentHour } from './strategy';
import { nowHour } from './clock';
import type { StrategyEvent } from './strategy';
import { advanceFoundryDay, totalEngineers } from './foundry';
import { advanceEnhanceDay } from './enhance';
import { advanceRecruitDay } from './recruitment';
import { advanceFatigueDay } from './fatigue';
import { advanceDays as advanceResearchDays, unlockedSet } from './research';
import type { BaseActionResult, CampaignState, EnhanceJob, MetaResult, UfoContactState } from './types';

/** 병장 계급 (장교 훈련 시설 건설 조건, 04 1.3) */
const SERGEANT_RANK = 3;

/** 06 임시 규칙: 자금 = 에너지 시료 1:1 [잠정] */
export function campaignFunds(c: CampaignState): number {
  return c.materials.sample;
}

/** 기지 규칙 함수에 넘길 기지 밖 상태 */
export function buildContext(c: CampaignState): BuildContext {
  const items: ResourceBag = { ...c.stores };
  for (const m of MATERIAL_IDS) items[m] = c.materials[m];
  // 자금을 시료로 내므로, 재료로서의 시료는 자금과 겹치지 않게 뺀다 (시설 재료에 시료는 없다)
  delete items.sample;
  return {
    funds: campaignFunds(c),
    items,
    scientists: c.staffing.scientists,
    engineers: totalEngineers(c),
    unlocks: [...unlockedSet(c)],
    hasSergeant: c.roster.some((s) => s.rank >= SERGEANT_RANK),
    fundsMul: facilityFundsMul(c),
  };
}

/** 연구 인력의 연구동·인접 수를 기지에 맞춘다 */
export function syncStaffing(c: CampaignState): void {
  c.staffing = researchStaffing(c.base, c.staffing.scientists);
}

/** 재료 키 하나를 delta 만큼 바꾼다 (양수 = 받음, 음수 = 냄) */
function adjustKey(c: CampaignState, key: string, delta: number): void {
  if (delta === 0) return;
  if (isMaterialId(key)) {
    c.materials[key] = Math.max(0, c.materials[key] + delta);
    return;
  }
  if (delta > 0) addKey(c, key, delta);
  else {
    const left = (c.stores[key] ?? 0) + delta;
    if (left > 0) c.stores[key] = left;
    else delete c.stores[key];
  }
}

/** 규칙 결과를 캠페인 복사본에 반영한다: 기지 교체, 자금(시료)·재료 지불(양수) 또는 환불(음수) */
function applyBaseResult(campaign: CampaignState, r: BaseResult): BaseActionResult {
  if (!r.ok) return { ok: false, error: 'base_blocked', shortages: r.shortages };
  const c = structuredClone(campaign);
  c.base = r.layout;
  adjustKey(c, 'sample', -r.funds);
  for (const [key, n] of Object.entries(r.items)) adjustKey(c, key, -(n ?? 0));
  syncStaffing(c);
  return { ok: true, campaign: c };
}

// ─── 행동 ───────────────────────────────────────────────

export function quoteExcavateCell(c: CampaignState, floor: number, col: number): BaseQuote {
  return quoteExcavate(c.base, buildContext(c), floor, col);
}

export function quoteBuildFacility(c: CampaignState, floor: number, col: number, facility: FacilityId): BaseQuote {
  return quoteBuild(c.base, buildContext(c), floor, col, facility);
}

/** 칸 굴착 (자금 = 시료로 낸다) */
export function excavateCell(c: CampaignState, floor: number, col: number): BaseActionResult {
  return applyBaseResult(c, excavate(c.base, buildContext(c), floor, col));
}

/** 시설 착공 (자금·재료를 내고 공사 대기열에 넣는다) */
export function buildFacility(c: CampaignState, floor: number, col: number, facility: FacilityId): BaseActionResult {
  return applyBaseResult(c, build(c.base, buildContext(c), floor, col, facility));
}

/** 공사 취소 (낸 비용 전액 환불, 연쇄 취소 포함) */
export function cancelBaseJob(c: CampaignState, jobId: number): BaseActionResult {
  return applyBaseResult(c, cancelJob(c.base, jobId));
}

/** 시설 철거 (비용은 돌려받지 않는다) */
export function dismantleFacility(c: CampaignState, floor: number, col: number): BaseActionResult {
  return applyBaseResult(c, dismantle(c.base, floor, col));
}

/** 공사 하나를 지금 끝낸다 (복사본에만 호출, 값은 rush.ts 가 받는다) */
export function finishBaseJobNow(c: CampaignState, jobId: number): BaseEvent[] {
  const r = finishJobNow(c.base, jobId);
  c.base = r.layout;
  adjustKey(c, 'sample', r.refund);
  syncStaffing(c);
  return r.events;
}

// ─── 저장 형식 4 마이그레이션 ─────────────────────────────

/** 기존 칸 시설 배치 순서: 1층 빈 칸(4~6열) → 2층(승강 통로를 함께 놓는다) */
const LEGACY_SLOTS: readonly { floor: number; col: number }[] = [
  { floor: 1, col: 4 },
  { floor: 1, col: 5 },
  { floor: 1, col: 6 },
  { floor: 2, col: 2 },
  { floor: 2, col: 4 },
  { floor: 2, col: 1 },
  { floor: 2, col: 5 },
];

/** 2층 나머지 칸 (전력 보충용, 승강 통로 열 제외) */
const FLOOR2_COLS: readonly number[] = [2, 4, 1, 5, 0, 6];

/**
 * 기지 건설 이전 저장용 기지: 새 기지에 이미 쓰던 시설을 완공 상태로 놓는다.
 * 과도기 규칙(연구가 시설을 열면 바로 있음)으로 진행한 캠페인이 관문·훈련에서 막히지 않게 하려는 것이다.
 * 놓은 뒤 여유 전력이 음수면, 남은 칸에 발전실(지열 칸이면 지열 발전소)을 더 놓아 0 이상으로 맞춘다.
 * 자리가 모자라면 나머지는 놓지 않는다.
 */
export function legacyBaseLayout(seed: number, facilities: readonly FacilityId[]): BaseLayout {
  const layout = newBaseLayout(seed);
  const place = (floor: number, col: number, id: FacilityId): void => {
    if (floor === 2) {
      const lift = cellAt(layout, 2, 3)!;
      lift.excavated = true;
      lift.facility = 'lift';
    }
    const cell = cellAt(layout, floor, col)!;
    cell.excavated = true;
    cell.facility = id;
  };
  const slots = LEGACY_SLOTS.filter((s) => !cellAt(layout, s.floor, s.col)?.thermal);
  facilities.forEach((id, i) => {
    const slot = slots[i];
    if (slot) place(slot.floor, slot.col, id);
  });
  // 전력 보충: 1층 남은 칸 → 2층 남은 칸 순서
  const spare = [...LEGACY_SLOTS.filter((s) => s.floor === 1), ...FLOOR2_COLS.map((col) => ({ floor: 2, col }))];
  for (const s of spare) {
    if (facilities.length === 0 || facilityEffects(layout).powerFree >= 0) break;
    const cell = cellAt(layout, s.floor, s.col)!;
    if (cell.facility) continue;
    place(s.floor, s.col, cell.thermal ? 'power-thermal' : 'power');
  }
  return layout;
}

// ─── 시간 ───────────────────────────────────────────────

/**
 * days 일 동안 연구와 기지 공사를 진행한다(복사본에만 호출). 날마다 연구 → 공사 순서로 처리해,
 * 그날 완공된 연구동은 다음 날 연구량부터 반영된다. 공작동 인접 환급은 자금(시료)으로 돌려받는다.
 */
export function advanceCampaignDays(
  c: CampaignState,
  days: number,
): { researchCompleted: ResearchId[]; baseEvents: BaseEvent[]; foundryCompleted: string[]; enhanceCompleted: EnhanceJob[]; recruitsArrived: SoldierRecord[]; newContacts: UfoContactState[]; strategyEvents: StrategyEvent[] } {
  const researchCompleted: ResearchId[] = [];
  const strategyEvents: StrategyEvent[] = [];
  const baseEvents: BaseEvent[] = [];
  const foundryCompleted: string[] = [];
  const enhanceCompleted: EnhanceJob[] = [];
  const recruitsArrived: SoldierRecord[] = [];
  const newContacts: UfoContactState[] = [];
  const n = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  for (let d = 0; d < n; d++) {
    researchCompleted.push(...advanceResearchDays(c, 1));
    foundryCompleted.push(...advanceFoundryDay(c));
    enhanceCompleted.push(...advanceEnhanceDay(c));
    advanceFatigueDay(c);
    recruitsArrived.push(...advanceRecruitDay(c));
    newContacts.push(...advanceAirDay(c, strategyEvents));
    strategyEvents.push(...advanceStrategyDay(c));
    const r = advanceBaseDays(c.base, 1);
    c.base = r.layout;
    baseEvents.push(...r.events);
    adjustKey(c, 'sample', r.refund);
    syncStaffing(c);
  }
  return { researchCompleted, baseEvents, foundryCompleted, enhanceCompleted, recruitsArrived, newContacts, strategyEvents };
}

export type CampaignAdvance = ReturnType<typeof advanceCampaignDays> & { daysPassed: number };

/**
 * 캠페인 시계를 hours 시간 흘린다 (복사본에만). 자정(0시)을 넘을 때마다 하루 진행(advanceCampaignDays 1일)을 돌리고,
 * 그 사이에는 지금 시각으로 미션 시한만 판정한다(시한은 자정이 아니라 그 시각에 끝난다, 결정 51의 5).
 */
export function advanceCampaignHours(c: CampaignState, hours: number): CampaignAdvance {
  const out: CampaignAdvance = { researchCompleted: [], baseEvents: [], foundryCompleted: [], enhanceCompleted: [], recruitsArrived: [], newContacts: [], strategyEvents: [], daysPassed: 0 };
  let left = Number.isFinite(hours) ? Math.max(0, Math.floor(hours)) : 0;
  if (left > 0) out.strategyEvents.push(...advanceIncidents(c));
  while (left > 0) {
    const toMidnight = 24 - c.hour;
    // 상황 사건은 그 시각에 일어난다 (결정 74): 자정 전이면 거기서 한 번 끊는다
    const next = nextIncidentHour(c);
    const step = Math.min(left, next === null ? left : Math.max(1, next - nowHour(c)));
    if (step < toMidnight) {
      c.hour += step;
      left -= step;
      out.strategyEvents.push(...expireOffers(c), ...advanceIncidents(c));
      ensureRescueMission(c, out.strategyEvents); // 구조 요청이 낮에 만료돼도 대원이 모자라면 바로 새로 생긴다 (막힘 방지)
      continue;
    }
    left -= toMidnight;
    c.hour = 0;
    const r = advanceCampaignDays(c, 1);
    out.daysPassed += 1;
    out.researchCompleted.push(...r.researchCompleted);
    out.baseEvents.push(...r.baseEvents);
    out.foundryCompleted.push(...r.foundryCompleted);
    out.enhanceCompleted.push(...r.enhanceCompleted);
    out.recruitsArrived.push(...r.recruitsArrived);
    out.newContacts.push(...r.newContacts);
    out.strategyEvents.push(...r.strategyEvents, ...advanceIncidents(c));
  }
  return out;
}

type PassResult = MetaResult<{ completed: ResearchId[]; baseEvents: BaseEvent[]; foundryCompleted: string[]; enhanceCompleted: EnhanceJob[]; recruitsArrived: SoldierRecord[]; newContacts: UfoContactState[]; strategyEvents: StrategyEvent[]; daysPassed: number }>;

/** 시간을 시간 단위로 흘린다 (지구 상황판 "감시 진행"용 공개 함수) */
export function passHours(campaign: CampaignState, hours: number): PassResult {
  const c = structuredClone(campaign);
  const r = advanceCampaignHours(c, hours);
  return { ok: true, campaign: c, completed: r.researchCompleted, baseEvents: r.baseEvents, foundryCompleted: r.foundryCompleted, enhanceCompleted: r.enhanceCompleted, recruitsArrived: r.recruitsArrived, newContacts: r.newContacts, strategyEvents: r.strategyEvents, daysPassed: r.daysPassed };
}

/** 시간을 일 단위로 흘린다 (= passHours(24 × days): 시각은 그대로, 하루 진행 days 번) */
export function passDays(campaign: CampaignState, days: number): PassResult {
  const n = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  return passHours(campaign, n * 24);
}
