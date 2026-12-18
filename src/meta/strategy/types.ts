// 전략층 상태 타입 (docs/design/04-strategy-layer.md 3절, 8.3). 저장 대상이므로 JSON 으로 직렬화할 수 있는 값만 둔다.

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
}

/** 하루 진행·행동이 만든 전략층 사건 (지휘소 사건 카드의 재료) */
export type StrategyEvent =
  | { kind: 'abduction'; groupId: string; missionIds: string[] }
  | { kind: 'terror'; missionId: string; regionId: string }
  | { kind: 'missionIgnored'; missionId: string; origin: 'abduction' | 'terror'; regionId: string }
  | { kind: 'satelliteBuilt'; quantity: number }
  | { kind: 'satelliteOnline'; regionId: string }
  | { kind: 'satelliteLost'; regionId: string }
  | { kind: 'regionLeft'; regionId: string; cause: 'terror' | 'panic' }
  | { kind: 'monthlyReport'; report: MonthlyReport }
  | { kind: 'campaignLost' };
