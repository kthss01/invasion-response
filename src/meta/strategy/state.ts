// 전략층 상태 만들기·읽기·저장 검증 (04 3.2~3.4). 결정적이며 무작위를 쓰지 않는다.
import {
  DEFAULT_HQ_REGION,
  DEFECTION,
  PANIC,
  SATELLITE,
  STRATEGY_AREAS,
  STRATEGY_REGIONS,
  findStrategyRegion,
  type StrategyAreaId,
} from '../../content/strategy';
import { COUNCIL_REQUEST, RESOURCE_MISSION, type StrategyDifficulty } from '../../content/strategy';
import { DAYS_PER_MONTH, ALIEN_STAGE_MAX } from '../../content/ufos';
import { Rng } from '../../core/rng';
import { mixSeed } from '../random';
import { facilityEffects } from '../facilities';
import { newIncidentState, parseIncidents } from './incidents';
import type { CampaignState } from '../types';
import type { CouncilRequest, MonthlyReport, RegionState, SatelliteOrder, StrategyState } from './types';

const START_SALT = 0x5747;

export interface NewStrategyOptions {
  /** 캠페인 시드: 어려움 시작 공포 지역·첫 협약 요청 날을 정한다 (없으면 0) */
  seed?: number;
  difficulty?: StrategyDifficulty;
}

/**
 * 새 전략층 상태: 모든 지역 공포 1(어려움은 본부 밖 7곳이 2), 본부 지역에 위성 가동, 시작 위성 재고 (04 3.2 시작 권역).
 * 무작위는 시드에서만 만든다(rngCounter 를 쓰지 않는다).
 */
export function newStrategyState(hqRegion: string = DEFAULT_HQ_REGION, options: NewStrategyOptions = {}): StrategyState {
  const hq = findStrategyRegion(hqRegion)?.id ?? DEFAULT_HQ_REGION;
  const difficulty: StrategyDifficulty = options.difficulty === 'hard' ? 'hard' : 'normal';
  const rng = new Rng(mixSeed(options.seed ?? 0, START_SALT));
  const high = new Set(
    difficulty === 'hard'
      ? rng.shuffle(STRATEGY_REGIONS.filter((r) => r.id !== hq).map((r) => r.id)).slice(0, PANIC.hardStartHighRegions)
      : [],
  );
  const firstRequest = COUNCIL_REQUEST.intervalDays + Math.floor(rng.next() * (COUNCIL_REQUEST.jitterDays + 1));
  const state: StrategyState = {
    version: 1,
    hqRegion: hq,
    regions: STRATEGY_REGIONS.map((r) => {
      const s: RegionState = { id: r.id, panic: high.has(r.id) ? PANIC.hardStartHigh : PANIC.start, satellite: 'none', left: false, neglected: false };
      // 본부 위성은 처음부터 가동한다 (발사한 달 예외가 없어 첫 달부터 납치를 막는다)
      if (r.id === hq) s.satellite = 'active';
      return s;
    }),
    satelliteStock: SATELLITE.startingStock,
    satelliteOrders: [],
    nextOrderId: 1,
    negatives: 0,
    monthEvents: {},
    incidents: newIncidentState(),
    undetected: {},
    missedStreak: 0,
    engineersGained: 0,
    gradeBonus: false,
    lastReport: null,
    lost: false,
    abductionSerial: 1,
    difficulty,
    requests: [],
    nextRequestDay: firstRequest,
    requestSerial: 1,
    nextResourceDay: RESOURCE_MISSION.firstDay,
    firstScoutRetryDay: 0,
  };
  return state;
}

/** 지금 달 (0부터) */
export function currentMonth(c: Pick<CampaignState, 'day'>): number {
  return Math.floor(c.day / DAYS_PER_MONTH);
}

/** 외계 진척 단계 = 경과 개월 + 외계 거점 습격(챕터 6) 후 +1, 0~8 (04 5.3) */
export function strategyAlienStage(c: Pick<CampaignState, 'day' | 'storyProgress'>): number {
  return Math.min(ALIEN_STAGE_MAX, currentMonth(c) + (c.storyProgress >= 6 ? 1 : 0));
}

export function regionState(s: StrategyState, id: string | undefined): RegionState | undefined {
  return id === undefined ? undefined : s.regions.find((r) => r.id === id);
}

export function areaOf(regionId: string): StrategyAreaId | undefined {
  return findStrategyRegion(regionId)?.area;
}

/** 권역의 지역 상태 (STRATEGY_REGIONS 순서) */
export function regionsInArea(s: StrategyState, area: StrategyAreaId): RegionState[] {
  return s.regions.filter((r) => areaOf(r.id) === area);
}

export function regionsLeft(s: StrategyState): number {
  return s.regions.filter((r) => r.left).length;
}

/** 위성이 가동 중이고 이탈하지 않은 지역 */
export function isCovered(r: RegionState): boolean {
  return r.satellite === 'active' && !r.left;
}

/** 권역 3지역이 모두 위성으로 덮였는가 (이탈 지역이 하나라도 있으면 아니다) */
export function areaFullyCovered(s: StrategyState, area: StrategyAreaId): boolean {
  const rs = regionsInArea(s, area);
  return rs.length > 0 && rs.every(isCovered);
}

/** 권역 보너스가 켜져 있는가: 본부 권역(영구) 또는 전체 위성 커버 (04 3.2) */
export function areaBonusActive(s: StrategyState, area: StrategyAreaId): boolean {
  return areaOf(s.hqRegion) === area || areaFullyCovered(s, area);
}

/** 켜진 권역 보너스 목록 (기지·연구·개량 규칙이 할인을 적용할 때 읽는다) */
export function activeAreaBonuses(c: Pick<CampaignState, 'strategy'>): StrategyAreaId[] {
  return STRATEGY_AREAS.filter((a) => areaBonusActive(c.strategy, a.id)).map((a) => a.id);
}

/** 비행체를 탐지하는 지역: 위성 지역 + 본부 권역(기지 레이더) [잠정] */
export function isDetected(s: StrategyState, regionId: string): boolean {
  const r = regionState(s, regionId);
  if (!r) return false;
  return isCovered(r) || areaOf(regionId) === areaOf(s.hqRegion);
}

/** 위성 관제 용량 (관제소 2 + 대형 관제소 4 + 인접 쌍 +1, 시설 효과) */
export function satelliteCapacity(c: Pick<CampaignState, 'base'>): number {
  return facilityEffects(c.base).satelliteCapacity;
}

/** 관제 용량을 쓰는 위성 (가동 + 궤도 진입 중, 이탈 지역 제외) */
export function satellitesInUse(s: StrategyState): number {
  return s.regions.filter((r) => r.satellite !== 'none' && !r.left).length;
}

/** 단일 위협도 호환 값 (기존 화면·저장 호환): 이탈 지역 수 + Σ(공포 − 시작값) / 3 (이탈하지 않은 지역) */
export function legacyThreat(s: StrategyState): number {
  let over = 0;
  for (const r of s.regions) if (!r.left) over += Math.max(0, r.panic - PANIC.start);
  return regionsLeft(s) + Math.floor(over / 3);
}

/** c.threat 를 공포 체계에서 다시 계산한다 (복사본에만) */
export function syncThreat(c: CampaignState): void {
  c.threat = legacyThreat(c.strategy);
}

/** 이탈 패배 판정 */
export function campaignLost(c: Pick<CampaignState, 'strategy'>): boolean {
  return c.strategy.lost || regionsLeft(c.strategy) >= DEFECTION.loseAt;
}

// ─── 저장 검증 ───────────────────────────────────────────

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, min = 0): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min ? v : null);

function parseRegion(v: unknown, id: string): RegionState | null {
  if (!isObj(v)) return null;
  const panic = int(v.panic);
  if (panic === null || panic > PANIC.max) return null;
  const sat = v.satellite;
  if (sat !== 'none' && sat !== 'launching' && sat !== 'active') return null;
  if (typeof v.left !== 'boolean' || typeof v.neglected !== 'boolean') return null;
  const r: RegionState = { id, panic, satellite: sat, left: v.left, neglected: v.neglected };
  const online = int(v.onlineDay);
  if (online !== null) r.onlineDay = online;
  else if (sat === 'launching') return null;
  const launched = int(v.launchedMonth);
  if (launched !== null) r.launchedMonth = launched;
  return r;
}

function parseReport(v: unknown): MonthlyReport | null {
  // 보고는 표시용 기록이라 모양만 확인한다 (틀리면 버린다)
  if (!isObj(v) || int(v.month, 1) === null || typeof v.grade !== 'string' || !Array.isArray(v.rows)) return null;
  return structuredClone(v) as unknown as MonthlyReport;
}

/**
 * 저장된 값을 전략층 상태로 읽는다. 지역 목록은 콘텐츠(STRATEGY_REGIONS)를 기준으로 맞춘다:
 * 없는 지역은 새 지역으로 채우고, 모르는 지역은 버린다. 모양이 틀리면 null (저장 검증이 실패로 처리).
 */
function parseRequest(v: unknown): CouncilRequest | null {
  if (!isObj(v)) return null;
  const quantity = int(v.quantity, 1);
  const rewardFunds = int(v.rewardFunds);
  const createdDay = int(v.createdDay);
  const expiresDay = int(v.expiresDay);
  const staff = isObj(v.rewardStaff) ? v.rewardStaff : null;
  const staffCount = staff ? int(staff.count) : null;
  if (typeof v.id !== 'string' || typeof v.regionId !== 'string' || !findStrategyRegion(v.regionId)) return null;
  if (v.kind !== 'item' && v.kind !== 'satellite') return null;
  if (v.kind === 'item' && typeof v.key !== 'string') return null;
  if (quantity === null || rewardFunds === null || createdDay === null || expiresDay === null || staffCount === null) return null;
  if (!staff || (staff.kind !== 'scientists' && staff.kind !== 'engineers')) return null;
  const r: CouncilRequest = { id: v.id, regionId: v.regionId, kind: v.kind, quantity, rewardFunds, rewardStaff: { kind: staff.kind, count: staffCount }, createdDay, expiresDay };
  if (v.kind === 'item') r.key = v.key as string;
  return r;
}

/**
 * 저장된 전략층 검증. 지역 목록은 너그럽게(없는 지역 채움·모르는 지역 버림), 나머지 모양이 틀리면 null.
 * day: 협약 요청 필드가 없는 저장(형식 7 초기)의 다음 요청 날을 정할 때 쓴다.
 */
export function parseStrategy(v: unknown, repaired: string[] = [], day = 0): StrategyState | null {
  if (!isObj(v) || v.version !== 1 || !Array.isArray(v.regions)) return null;
  const hq = typeof v.hqRegion === 'string' && findStrategyRegion(v.hqRegion) ? v.hqRegion : null;
  if (hq === null) return null;
  const fresh = newStrategyState(hq);
  const saved = new Map<string, unknown>();
  for (const x of v.regions) if (isObj(x) && typeof x.id === 'string') saved.set(x.id, x);
  const regions: RegionState[] = [];
  for (const def of STRATEGY_REGIONS) {
    if (!saved.has(def.id)) {
      repaired.push(`협약 지역 ${def.id} 상태가 없어 새로 채움`);
      regions.push(fresh.regions.find((r) => r.id === def.id)!);
      continue;
    }
    const r = parseRegion(saved.get(def.id), def.id);
    if (!r) return null;
    regions.push(r);
  }
  for (const id of saved.keys()) if (!findStrategyRegion(id)) repaired.push(`알 수 없는 협약 지역 ${id} 버림`);
  const orders: SatelliteOrder[] = [];
  if (!Array.isArray(v.satelliteOrders)) return null;
  for (const o of v.satelliteOrders) {
    if (!isObj(o)) return null;
    const id = int(o.id, 1);
    const quantity = int(o.quantity, 1);
    const days = int(o.days, 1);
    const daysLeft = int(o.daysLeft);
    if (id === null || quantity === null || days === null || daysLeft === null) return null;
    orders.push({ id, quantity, days, daysLeft });
  }
  const undetected: Record<string, number> = {};
  if (isObj(v.undetected)) {
    for (const [k, n] of Object.entries(v.undetected)) {
      const c = int(n);
      if (c !== null && c > 0 && findStrategyRegion(k)) undetected[k] = c;
    }
  }
  // 형식 7 이후 추가한 필드라 없으면 빈 기록
  const monthEvents: Record<string, number> = {};
  if (isObj(v.monthEvents)) {
    for (const [k, n] of Object.entries(v.monthEvents)) {
      const count = int(n);
      if (count !== null && count > 0) monthEvents[k] = count;
    }
  }
  const nums = ['satelliteStock', 'nextOrderId', 'negatives', 'missedStreak', 'engineersGained', 'abductionSerial'] as const;
  const out = { ...fresh, regions, satelliteOrders: orders, undetected, monthEvents, incidents: parseIncidents(v.incidents) } as StrategyState;
  for (const k of nums) {
    const n = int(v[k]);
    if (n === null) return null;
    out[k] = n;
  }
  if (typeof v.gradeBonus !== 'boolean' || typeof v.lost !== 'boolean') return null;
  out.gradeBonus = v.gradeBonus;
  out.lost = v.lost;
  out.lastReport = v.lastReport === null || v.lastReport === undefined ? null : parseReport(v.lastReport);
  // 아래는 형식 7 이후 추가한 필드: 없으면 기본값(보통 난이도, 요청 없음, 다음 요청은 오늘 + 20일)
  out.difficulty = v.difficulty === 'hard' ? 'hard' : 'normal';
  out.requests = [];
  if (Array.isArray(v.requests)) {
    for (const x of v.requests) {
      const r = parseRequest(x);
      if (r) out.requests.push(r);
      else repaired.push('협약 요청 하나가 손상되어 버림');
    }
  }
  const next = int(v.nextRequestDay);
  out.nextRequestDay = next ?? day + COUNCIL_REQUEST.intervalDays;
  out.requestSerial = int(v.requestSerial, 1) ?? 1;
  out.nextResourceDay = int(v.nextResourceDay) ?? Math.max(day, RESOURCE_MISSION.firstDay);
  out.firstScoutRetryDay = int(v.firstScoutRetryDay) ?? 0;
  return out;
}
