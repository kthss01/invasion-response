// 기지 건설 상태 타입 (전략층 설계 04 1.2~1.4절). 저장 대상이므로 JSON 으로 직렬화할 수 있는 값만 둔다.
// 캠페인 상태(CampaignState)와 독립된 타입이다. 캠페인에 붙이는 일(필드 추가·저장 마이그레이션)은 squad-meta 가 한다.
import type { FacilityId } from '../../content/facilities';
import type { ResourceBag } from '../../squad/contract';

/** 지하 격자 한 칸. floor 1~4, col 0~6 (3 = 승강 통로 열) */
export interface BaseCell {
  floor: number;
  col: number;
  /** 지열 분출 칸 (굴착 전에도 위치가 보인다) */
  thermal: boolean;
  excavated: boolean;
  /** 완공된 시설. 건설 중인 시설은 jobs 에 있다 */
  facility?: FacilityId;
  /** 기지 방어전에서 손상됨 [잠정] (13-base-defense 4.2·7.2절). 효과·인접 보너스가 꺼지고 수리하면 돌아온다 */
  damaged?: true;
}

/** 지불한 비용 (취소 환불·공작동 환급 계산용) */
export interface PaidCost {
  funds: number;
  items: ResourceBag;
}

/** 굴착·건설 작업. id 오름차순이 처리 순서다(결정성) */
export interface BaseJob {
  id: number;
  /** repair: 손상된 시설 수리 [잠정] (13-base-defense 4.2절). 주문 규칙(비용·기간)은 기지 방어전 3단계에서 넣는다 */
  kind: 'excavate' | 'build' | 'repair';
  floor: number;
  col: number;
  /** build 일 때 짓는 시설, repair 일 때 고치는 시설 */
  facility?: FacilityId;
  /** 전체 기간(일) */
  days: number;
  /** 남은 일수 */
  daysLeft: number;
  /** false 면 대기 중: 굴착 동시 진행 한도를 넘었거나, 아직 굴착되지 않은 칸의 건설 */
  active: boolean;
  paid: PaidCost;
}

export interface BaseLayout {
  /** 형식 버전 (마이그레이션용) */
  version: 1;
  /** 층·열 순서(1층 0열, 1층 1열, …)의 4 × 7 = 28칸 */
  cells: BaseCell[];
  jobs: BaseJob[];
  nextJobId: number;
  /** 지금까지 진행한 일수 (표시·디버그용) */
  day: number;
}

/** 규칙 함수가 읽는 기지 밖 상태. 캠페인 상태에서 호출자가 만들어 넘긴다 */
export interface BuildContext {
  funds: number;
  /** 보유 재료 (MaterialId·확장 재료·craft:*·artifact:* 키) */
  items: ResourceBag;
  scientists: number;
  /** 보유 기술자 총수 (공작동 보너스 포함, facilityEffects().engineersBonus 를 더한 값) */
  engineers: number;
  /** 완료한 연구의 해금 키 (예: 'facility:containment') */
  unlocks: readonly string[];
  /** 병장 이상 대원이 명단에 있는가 (장교 훈련 시설 조건) */
  hasSergeant: boolean;
  /** 시설별 건설비(자금) 배수 (전략층 권역 보너스, 04 3.2). 없으면 1. 할인한 값은 올림한다 */
  fundsMul?: Partial<Record<FacilityId, number>>;
}

/** 굴착·건설·철거가 막힌 사유. 화면은 kind 별로 문구를 만든다 (06 10.3절 BuildShortage 와 같은 모양) */
export type BaseShortage =
  | { kind: 'funds'; need: number; have: number }
  | { kind: 'material'; key: string; need: number; have: number }
  | { kind: 'scientists'; need: number; have: number }
  | { kind: 'engineers'; need: number; have: number }
  | { kind: 'power'; need: number; have: number }
  | { kind: 'research'; unlock: string }
  | { kind: 'sergeant' }
  | { kind: 'unique' }
  | { kind: 'thermal' }
  | { kind: 'shaft' }
  | { kind: 'liftAbove'; floor: number }
  | { kind: 'liftExists' }
  | { kind: 'notConnected' }
  | { kind: 'notExcavated' }
  | { kind: 'excavated' }
  | { kind: 'occupied' }
  | { kind: 'busy' }
  | { kind: 'permanent' }
  | { kind: 'powerDrop'; need: number; have: number }
  | { kind: 'later' }
  | { kind: 'noFacility' };

/** 건설·굴착 견적 */
export interface BaseQuote {
  funds: number;
  items: ResourceBag;
  days: number;
  /** 전력 변화 (발전 시설이면 인접 보너스 포함 공급 증가, 아니면 음수) */
  powerDelta: number;
  /** 월 유지비 증가 */
  upkeepDelta: number;
  /** 완공 시 새로 생기는 같은 시설 인접 쌍 수 */
  newPairs: number;
  /** 막힌 사유. 비었으면 가능 */
  shortages: BaseShortage[];
}

/** 규칙 함수 결과. 성공하면 새 기지 상태와 호출자가 캠페인에서 빼거나 더할 자금·재료를 돌려준다 */
export type BaseResult =
  | { ok: true; layout: BaseLayout; /** 지불(양수) 또는 환불(음수) */ funds: number; items: ResourceBag }
  | { ok: false; shortages: BaseShortage[] };

/** 일 진행 중 생긴 사건 */
export type BaseEvent =
  | { kind: 'excavated'; floor: number; col: number; day: number }
  | { kind: 'built'; floor: number; col: number; facility: FacilityId; day: number; /** 공작동 인접 환급 (자금) */ refund: number }
  | { kind: 'started'; jobId: number; floor: number; col: number; day: number }
  | { kind: 'repaired'; floor: number; col: number; facility: FacilityId; day: number };

/** 다른 규칙(연구·제작·위성·분대)이 읽어 가는 시설 효과 */
export interface FacilityEffects {
  /** 완공된 시설 수 (종류별) */
  counts: Partial<Record<FacilityId, number>>;
  labs: number;
  /** 상하좌우로 맞닿은 연구동 쌍 수 (05 ResearchStaffing.labAdjacency) */
  labAdjacency: number;
  /** 연구 속도 배수 = 1 + 0.2 × 연구동 + 0.1 × 인접 쌍 (05 3.2절) */
  researchMultiplier: number;
  workshops: number;
  workshopAdjacency: number;
  /** 공작동 인접 환급률 = min(0.35, 0.07 × 쌍) (06 3.3절) */
  workshopRefundRate: number;
  /** 공작동이 주는 기술자 = 5 × 공작동 */
  engineersBonus: number;
  /** 위성 운용 용량 = 관제소 2 + 대형 4 + 인접 쌍 */
  satelliteCapacity: number;
  uplinkAdjacency: number;
  /** 발전 공급 (인접 보너스 포함, 완공분만) */
  powerSupply: number;
  /** 전력 소비 (완공 + 건설 중·대기 중 예약분) */
  powerUsed: number;
  /** 여유 전력 = 공급 − 소비 */
  powerFree: number;
  /** 월 유지비 합계 (완공분만) */
  upkeep: number;
  officerSchool: boolean;
  foundry: boolean;
  containment: boolean;
  signalDecoder: boolean;
  gateChamber: boolean;
  psiLab: boolean;
  /** 굴착 가능한 가장 깊은 층 (승강 통로가 완공된 마지막 층 + 1, 최대 4) */
  deepestDiggable: number;
}
