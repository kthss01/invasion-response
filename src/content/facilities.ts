// 기지 시설 정의 (전략층 설계 docs/design/04-strategy-layer.md 1.2~1.4절, 05 4.5·10절 시설 ID, 06 3.3절).
// 명칭은 모두 자체 명칭이다(원작 시설 고유명을 쓰지 않는다, 04 0.3절). ID는 04 8.3절의 kebab-case 를 따른다.
// 수치(비용·일수·유지비·전력·인력 조건)는 모두 [잠정]이다.
// 기간은 결정 118에서 절반 아래로 줄였다: 보통 시설 2~5일(작전 4~10번), 큰 시설 6~8일. 측정은 docs/worklogs/2026-12-26-base-pace.md
import type { ResourceBag, UnlockId } from '../squad/contract';

/** 기지 격자에 짓는 시설 ID (04 8.3절 FacilityId 와 같다) */
export type FacilityId =
  | 'lift'
  | 'lab'
  | 'workshop'
  | 'uplink'
  | 'uplink-large'
  | 'power'
  | 'power-thermal'
  | 'power-crystal'
  | 'officer-school'
  | 'foundry'
  | 'containment'
  | 'psi-lab'
  | 'gene-lab'
  | 'mech-lab'
  | 'signal-decoder'
  | 'gate-chamber';

/** 인접 보너스 묶음: 같은 묶음끼리 상하좌우로 맞닿으면 보너스 (04 1.3절) */
export type AdjacencyGroup = 'lab' | 'workshop' | 'uplink' | 'power';

/** 인력 조건: 같은 종류 시설의 건설 순번(0부터)에 따라 필요 인원이 오른다 */
export interface StaffRequirement {
  kind: 'scientists' | 'engineers';
  /** 순번별 필요 인원. 표 끝을 넘으면 마지막 값 + step × 넘은 수 */
  table: readonly number[];
  step: number;
}

export interface FacilityDef {
  id: FacilityId;
  /** 표시 이름 */
  name: string;
  /** 격자 칸에 들어가는 짧은 이름 (4자 안팎) */
  short: string;
  /** 기능 한 줄 설명 */
  blurb: string;
  /** 건설비: 자금 + 재료 */
  funds: number;
  items?: ResourceBag;
  /** 건설 기간(일) */
  days: number;
  /** 월 유지비 (완공 후부터) */
  upkeep: number;
  /** 전력: 양수 = 공급(발전 시설), 음수 = 소비 */
  power: number;
  adjacency?: AdjacencyGroup;
  /** 기지에 하나만 지을 수 있다 */
  unique?: boolean;
  /** 지열 분출 칸에만 지을 수 있다 */
  thermalOnly?: boolean;
  /** 승강 통로 열에만 지을 수 있다 (승강 통로 전용) */
  shaftOnly?: boolean;
  /** 이 해금(연구 완료 효과 키, 05 10절)이 있어야 목록에 열린다 */
  unlock?: UnlockId;
  staff?: StaffRequirement;
  /** 병장 이상 대원이 있어야 한다 (장교 훈련 시설) */
  needsSergeant?: boolean;
  /** 철거할 수 없다 */
  permanent?: boolean;
  /** 후속 범위 시설 (목록에 보이지만 표시만) */
  later?: boolean;
}

/** 승강 통로 열 (가운데) */
export const SHAFT_COL = 3;
export const GRID_COLS = 7;
export const GRID_FLOORS = 4;

/** 굴착: 층별 비용(1~4층), 기간, 동시 진행 수 (04 1.2절) [잠정] */
export const EXCAVATION = {
  cost: [10, 20, 40, 80] as readonly number[],
  days: 2,
  maxConcurrent: 3,
} as const;

/** 지열 분출 칸: 2~4층에 캠페인 시드로 2~3개 (04 1.2절) [잠정] */
export const THERMAL = { minFloor: 2, count: [2, 3] as const } as const;

/** 인접 보너스 수치 (04 1.3절, 06 3.3절) [잠정] */
export const ADJACENCY_BONUS = {
  /** 연구동 1개당 연구 속도 +20%, 인접 쌍마다 +10% (05 3.2절 공식의 입력) */
  labEach: 0.2,
  labPair: 0.1,
  /** 공작동 인접 쌍마다 제작 환급 7%, 상한 35% (06 3.3절) */
  workshopPair: 0.07,
  workshopCap: 0.35,
  /** 공작동 1개당 기술자 +5 */
  workshopEngineers: 5,
  /** 관제소 인접 쌍마다 위성 용량 +1 */
  uplinkPair: 1,
  /** 발전 시설은 맞닿은 발전 시설 하나마다 +2 */
  powerNeighbor: 2,
} as const;

/** 위성 용량: 관제소 2, 대형 관제소 4 (04 3.4절) */
export const SATELLITE_CAPACITY: Partial<Record<FacilityId, number>> = { uplink: 2, 'uplink-large': 4 };

export const FACILITIES: readonly FacilityDef[] = [
  {
    id: 'lift',
    name: '승강 통로',
    short: '승강',
    blurb: '아래층을 굴착할 수 있게 한다. 층마다 하나.',
    funds: 50,
    days: 2,
    upkeep: 10,
    power: -2,
    shaftOnly: true,
    permanent: true,
  },
  {
    id: 'lab',
    name: '연구동',
    short: '연구동',
    blurb: '연구 속도 +20%. 맞닿은 연구동 쌍마다 +10%.',
    funds: 120,
    days: 4,
    upkeep: 24,
    power: -3,
    adjacency: 'lab',
    staff: { kind: 'scientists', table: [6, 10], step: 5 },
  },
  {
    id: 'workshop',
    name: '공작동',
    short: '공작동',
    blurb: '기술자 +5. 맞닿은 공작동 쌍마다 제작 환급 7%(상한 35%).',
    funds: 130,
    days: 4,
    upkeep: 26,
    power: -3,
    adjacency: 'workshop',
    staff: { kind: 'engineers', table: [6, 15], step: 10 },
  },
  {
    id: 'uplink',
    name: '위성 관제소',
    short: '관제소',
    blurb: '정찰 위성 2기 운용. 맞닿은 관제소 쌍마다 +1.',
    funds: 150,
    days: 5,
    upkeep: 15,
    power: -5,
    adjacency: 'uplink',
    // 기술자 5 + 기존 관제소(대형 포함)당 10
    staff: { kind: 'engineers', table: [5], step: 10 },
  },
  {
    id: 'uplink-large',
    name: '대형 관제소',
    short: '대형관제',
    blurb: '정찰 위성 4기 운용. 관제소와 인접 규칙을 함께 쓴다.',
    funds: 300,
    items: { alloy: 25, 'craft:ufo-nav': 2 },
    days: 8,
    upkeep: 26,
    power: -8,
    adjacency: 'uplink',
    unlock: 'facility:uplink-large',
  },
  {
    id: 'power',
    name: '발전실',
    short: '발전실',
    blurb: '전력 +6. 맞닿은 발전 시설마다 +2.',
    funds: 60,
    days: 2,
    upkeep: 11,
    power: 6,
    adjacency: 'power',
  },
  {
    id: 'power-thermal',
    name: '지열 발전실',
    short: '지열발전',
    blurb: '전력 +20. 지열 분출 칸에만 지을 수 있다.',
    funds: 200,
    days: 3,
    upkeep: 23,
    power: 20,
    adjacency: 'power',
    thermalOnly: true,
  },
  {
    id: 'power-crystal',
    name: '결정 발전실',
    short: '결정발전',
    blurb: '전력 +30. 공명 결정으로 돌린다.',
    funds: 275,
    items: { rare: 30, alloy: 40, 'craft:ufo-power': 2 },
    days: 6,
    upkeep: 29,
    power: 30,
    adjacency: 'power',
    unlock: 'facility:power-crystal',
  },
  {
    id: 'officer-school',
    name: '장교 훈련 시설',
    short: '훈련소',
    blurb: '장교 훈련 과제(분대 확장 등)를 연다.',
    funds: 125,
    days: 3,
    upkeep: 20,
    power: -3,
    unique: true,
    needsSergeant: true,
  },
  {
    id: 'foundry',
    name: '개량 공방',
    short: '공방',
    blurb: '장비·요격기 개량 과제를 연다.',
    funds: 150,
    days: 4,
    upkeep: 20,
    power: -3,
    unique: true,
  },
  {
    id: 'containment',
    name: '격리 수용실',
    short: '수용실',
    blurb: '포로를 수용한다. 포획 작전의 조건.',
    funds: 85,
    days: 3,
    upkeep: 18,
    power: -5,
    unique: true,
    unlock: 'facility:containment',
  },
  {
    id: 'psi-lab',
    name: '감응 시험실',
    short: '감응실',
    blurb: '대원 세 명까지 함께 감응 재능을 시험한다.',
    funds: 200,
    // 희귀 20 → 5 [잠정]: 희귀 재료는 150일 공급(약 25)이 펄스와 진입 관문실 수요와 거의 같아, 시험실이 이야기 진행을 늦추지 않게 줄였다
    items: { rare: 5, alloy: 20 },
    days: 5,
    upkeep: 30,
    power: -3,
    unique: true,
    unlock: 'facility:psi-lab',
  },
  {
    id: 'gene-lab',
    name: '유전자 연구실',
    short: '유전자실',
    blurb: '공생 겔로 대원의 뇌·눈·심장·피부·다리를 강화한다.',
    funds: 150,
    items: { alloy: 15 },
    days: 4,
    upkeep: 20,
    power: -3,
    unique: true,
    unlock: 'facility:gene-lab',
  },
  {
    id: 'mech-lab',
    name: '기갑 연구실',
    short: '기갑실',
    blurb: '공생 겔로 대원을 기갑병으로 개조하고 슈트를 만든다.',
    funds: 200,
    items: { alloy: 30, core: 1 },
    days: 4,
    upkeep: 25,
    power: -4,
    unique: true,
    unlock: 'facility:mech-lab',
  },
  {
    id: 'signal-decoder',
    name: '통신 해독실',
    short: '해독실',
    blurb: '외계 통신 해독 연구의 조건.',
    funds: 175,
    items: { alloy: 10 },
    days: 5,
    upkeep: 30,
    power: -4,
    unique: true,
    unlock: 'facility:signal-decoder',
  },
  {
    id: 'gate-chamber',
    name: '진입 관문실',
    short: '관문실',
    blurb: '최종 작전을 연다. 철거할 수 없다.',
    funds: 200,
    items: { rare: 10, alloy: 10, 'artifact:nest-device': 1 },
    days: 8,
    upkeep: 100,
    power: -5,
    unique: true,
    unlock: 'facility:gate-chamber',
    permanent: true,
  },
];

const BY_ID = new Map(FACILITIES.map((f) => [f.id, f]));

export function findFacility(id: string): FacilityDef | undefined {
  return BY_ID.get(id as FacilityId);
}

export function facilityDef(id: FacilityId): FacilityDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`알 수 없는 시설: ${id}`);
  return def;
}

/** 재료 키 표시명 (건설 메뉴의 부족 사유용). 모르는 키는 키 그대로 */
export const FACILITY_ITEM_NAMES: Readonly<Record<string, string>> = {
  sample: '에너지 시료',
  alloy: '외계 합금',
  core: '핵심 부품',
  fragment: '무기 파편',
  rare: '공명 결정',
  gel: '공생 겔',
  'craft:ufo-power': '비행체 동력 장치',
  'craft:ufo-nav': '비행체 항법 장치',
  'artifact:nest-device': '둥지 통제 장치',
};
