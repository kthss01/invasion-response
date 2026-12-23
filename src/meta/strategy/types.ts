// 전략층 상태 타입 (docs/design/04-strategy-layer.md 3절, 8.3). 저장 대상이므로 JSON 으로 직렬화할 수 있는 값만 둔다.

import type { IncidentEffect } from '../../content/incidents';

export type SatelliteStatus = 'none' | 'launching' | 'active';

/** 협약 지역 상태 (04 8.3 RegionState) */
export interface RegionState {
  id: string;
  /** 0~5 */
  panic: number;
  satellite: SatelliteStatus;
  /** launching 이면 가동하는 날 */
  onlineDay?: number;
  /** 위성을 발사한 달 (0부터). 그달에는 납치가 억제되지 않는다(04 3.4 ④) */
  launchedMonth?: number;
  left: boolean;
  /** 방치 표시: 월말 공포 5면 100% 이탈 */
  neglected: boolean;
}

/** 위성 제작 주문 (06 4.2: 한 주문의 수량은 기간을 늘리지 않는다, 주문끼리 병렬) */
export interface SatelliteOrder {
  id: number;
  quantity: number;
  days: number;
  daysLeft: number;
}

/** 협약 요청 (04 2.5, 06 7.3): 지역이 물품 또는 위성을 요청한다. 기한 안에 넘기면 자금·인력·공포 −1 */
export interface CouncilRequest {
  id: string;
  regionId: string;
  /** item = 재고 물품 납품, satellite = 그 지역에 위성 발사(소유 유지) */
  kind: 'item' | 'satellite';
  /** item 일 때 재료 키 (alloy·fragment·rare·core·craft:*) */
  key?: string;
  quantity: number;
  rewardFunds: number;
  rewardStaff: { kind: 'scientists' | 'engineers'; count: number };
  createdDay: number;
  /** 이날 0시에 사라진다 */
  expiresDay: number;
}

export type ReportGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface MonthlyReportRow {
  regionId: string;
  panicBefore: number;
  panicAfter: number;
  /** 이번 달 이 지역에서 들어온 지원금 (위성 없거나 이탈이면 0, 권역 배수 전) */
  funding: number;
  satellite: boolean;
  /** 이번 보고에서 이탈 */
  left: boolean;
}

/** 월간 협약 보고 (04 3.5, 8.3 MonthlyReport) */
export interface MonthlyReport {
  /** 보고한 달 (1부터, 1개월 차 보고 = 1) */
  month: number;
  grade: ReportGrade;
  /** 그달 부정 사건 수 */
  negatives: number;
  baseFunding: number;
  /** Σ 위성 지역 지원금 */
  regionFunding: number;
  /** 권역 보너스·A 등급 배수로 더해진 몫 */
  bonusFunding: number;
  upkeep: number;
  /** 실제로 자금에 더한 값 (적자면 자금은 0 에서 멈춘다) */
  net: number;
  deficit: boolean;
  scientistsGained: number;
  engineersGained: number;
  rows: MonthlyReportRow[];
  leftRegions: string[];
  warnings: string[];
  /** 그달 공포 사건 횟수 (PanicEvent.kind → 횟수, 결정 74). 옛 보고에는 없다 */
  events?: Record<string, number>;
}

/** 캠페인 전략층 상태 (CampaignState.strategy, 저장 형식 7) */
export interface StrategyState {
  version: 1;
  /** 본부 지역. 그 권역 보너스는 늘 켜져 있다 */
  hqRegion: string;
  /** STRATEGY_REGIONS 순서 */
  regions: RegionState[];
  satelliteStock: number;
  satelliteOrders: SatelliteOrder[];
  nextOrderId: number;
  /** 이번 달 부정 사건 수 (평가 등급) */
  negatives: number;
  /** 상황 사건 (결정 74) */
  incidents: IncidentState;
  /** 이번 달 공포 사건 횟수 (종류 → 횟수). 월말 평가의 근거로 보여 준다 (결정 74) */
  monthEvents: Record<string, number>;
  /** 이번 달 탐지하지 못한 비행체 활동 (지역 → 횟수), 월말 공포 +1 */
  undetected: Record<string, number>;
  /** 연속으로 요격하지 않은 탐지 접촉 수 (위성 사냥선 조건) */
  missedStreak: number;
  /** 월간 보고로 받은 기술자 누계 (기술자 총수에 더한다) */
  engineersGained: number;
  /** 지난 보고가 A 등급이면 다음 보고 지원금 ×1.1 */
  gradeBonus: boolean;
  lastReport: MonthlyReport | null;
  /** 이탈 지역이 한계에 닿아 캠페인 패배 */
  lost: boolean;
  /** 납치 묶음 일련번호 */
  abductionSerial: number;
  /** 난이도 (04 3.3: 어려움 = 시작 공포 2 지역 7곳, 한 달 최대 이탈 3) */
  difficulty: 'normal' | 'hard';
  /** 진행 중 협약 요청 */
  requests: CouncilRequest[];
  /** 다음 협약 요청이 생기는 날 */
  nextRequestDay: number;
  requestSerial: number;
  /** 다음 자원 미션(보급품 확보·잔해 수집)이 생길 수 있는 날 (결정 51) */
  nextResourceDay: number;
  /** 첫 격추 보장 정찰선이 다시 나올 수 있는 날 (결정 51의 6) */
  firstScoutRetryDay: number;
}

/** 하루 진행·행동이 만든 전략층 사건 (지휘소 사건 카드의 재료) */
/** 답을 기다리는 상황 사건 (결정 74, 데이터 src/content/incidents.ts) */
export interface IncidentPending {
  incidentId: string;
  serial: number;
  /** 일어난 시각 (캠페인 시작부터 센 시간) */
  hour: number;
  regionId?: string;
}

/** 며칠 뒤 들어올 후속 소식 */
export interface IncidentLater {
  hour: number;
  incidentId: string;
  optionId: string;
  serial: number;
  regionId?: string;
}

export interface IncidentState {
  /** 다음 사건 시각. 0 = 아직 정하지 않음(처음 시간이 흐를 때 정한다) */
  nextHour: number;
  serial: number;
  pending: IncidentPending | null;
  later: IncidentLater[];
  /** 나온 사건 ID (차례대로) */
  seen: string[];
}

export type StrategyEvent =
  | { kind: 'incident'; incidentId: string; serial: number; regionId?: string }
  /** 며칠 전 선택의 후속 소식 */
  | { kind: 'incidentLater'; incidentId: string; optionId: string; regionId?: string; text: string; effect: IncidentEffect; panic: Record<string, number> }
  | { kind: 'abduction'; groupId: string; missionIds: string[] }
  | { kind: 'terror'; missionId: string; regionId: string }
  /** panic = 실제로 바뀐 공포 (지역 → 변화). 화면의 "고르지 않은 곳에서 벌어진 일" 재료 (결정 74) */
  | { kind: 'missionIgnored'; missionId: string; origin: 'abduction' | 'terror' | 'council' | 'landed'; regionId: string; panic?: Record<string, number> }
  /** 다녀온 지상 작전이 그 지역에 남긴 결과 (결정 74) */
  | { kind: 'missionAftermath'; missionId: string; origin: 'abduction' | 'terror' | 'council' | 'landed'; regionId: string; outcome: 'success' | 'failed' | 'aborted'; panic: Record<string, number> }
  /** 요격하지 않은 비행체가 할 일을 마치고 사라졌다 (결정 74) */
  | { kind: 'contactLost'; contactId: string; regionId: string; panic: Record<string, number> }
  | { kind: 'council'; missionId: string; regionId: string }
  | { kind: 'landed'; missionId: string; regionId: string; contactId: string }
  | { kind: 'councilRequest'; request: CouncilRequest }
  | { kind: 'resourceMission'; missionId: string; origin: 'supply' | 'salvage'; regionId: string }
  /** 구조 요청. urgent = 출격 가능한 대원이 모자라 바로 생겼다 (결정 50) */
  | { kind: 'rescueMission'; missionId: string; regionId: string; urgent: boolean }
  | { kind: 'requestExpired'; requestId: string; regionId: string }
  | { kind: 'requestFulfilled'; requestId: string; regionId: string }
  /** 작전·요청 보상으로 받은 인력 */
  | { kind: 'staffGained'; source: 'council' | 'request' | 'mission' | 'incident'; scientists: number; engineers: number }
  | { kind: 'satelliteBuilt'; quantity: number }
  | { kind: 'satelliteOnline'; regionId: string }
  | { kind: 'satelliteLost'; regionId: string }
  | { kind: 'regionLeft'; regionId: string; cause: 'terror' | 'panic' }
  | { kind: 'monthlyReport'; report: MonthlyReport }
  | { kind: 'campaignLost' };
