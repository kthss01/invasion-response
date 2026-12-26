// 전략층 지구 상황판 데이터와 수치 (docs/design/04-strategy-layer.md 3절, 5.3). 모든 명칭·수치는 [잠정]이다.
// - 5권역 × 3지역 = 15 협약 지역. 국가 이름은 쓰지 않고 지리 일반명만 쓴다(04 3.2).
// - 권역 보너스 이름은 자체 명칭이다(원작 명칭을 쓰지 않는다).
// - 지역 위치는 경위도로 적고, 지도 정규화는 화면(presentation/command/geo.ts)이 한다.
// - 작전 현장 이름(미션 제목·브리핑)은 기존 src/content/missions.ts 의 REGIONS(도시권 현장)를 그대로 쓴다(04 3.2 안 A).

export type StrategyAreaId = 'area_na' | 'area_sa' | 'area_eu' | 'area_afme' | 'area_apac';

/** 권역 위성이 주는 월간 인력의 종류 (04 3.4 ⑥) */
export type PersonnelKind = 'scientists' | 'engineers';

export interface StrategyAreaDef {
  id: StrategyAreaId;
  name: string;
  bonusName: string;
  bonusDesc: string;
  personnel: PersonnelKind;
}

export interface StrategyRegionDef {
  id: string;
  area: StrategyAreaId;
  name: string;
  /** 위성이 있을 때 받는 월 지원금 (04 3.5 ③: 20~60) */
  funding: number;
  lon: number;
  lat: number;
}

export const STRATEGY_AREAS: readonly StrategyAreaDef[] = [
  { id: 'area_na', name: '북미', bonusName: '공동 연구망', bonusDesc: '연구동·공작동 건설비 50%', personnel: 'scientists' },
  { id: 'area_sa', name: '남미', bonusName: '생체 해석 공조', bonusDesc: '해부·심문 즉시 완료', personnel: 'engineers' },
  { id: 'area_eu', name: '유럽', bonusName: '장교 교류 협정', bonusDesc: '장교 훈련 시설·개량 공방 건설비·훈련 과제 비용 50%', personnel: 'scientists' },
  { id: 'area_afme', name: '아프리카·중동', bonusName: '항공 지원 협정', bonusDesc: '요격기·부품 제작비 50%', personnel: 'engineers' },
  { id: 'area_apac', name: '아시아·태평양', bonusName: '재정 분담 협정', bonusDesc: '월 지원금 +30%', personnel: 'scientists' },
];

export const STRATEGY_REGIONS: readonly StrategyRegionDef[] = [
  { id: 'na-west', area: 'area_na', name: '북미 서부', funding: 40, lon: -114, lat: 46 },
  { id: 'na-east', area: 'area_na', name: '북미 동부', funding: 60, lon: -82, lat: 42 },
  { id: 'central-am', area: 'area_na', name: '중미', funding: 20, lon: -98, lat: 21 },
  { id: 'sa-north', area: 'area_sa', name: '남미 북부', funding: 20, lon: -64, lat: 1 },
  { id: 'sa-east', area: 'area_sa', name: '남미 동부', funding: 40, lon: -45, lat: -12 },
  { id: 'sa-south', area: 'area_sa', name: '남미 남부', funding: 20, lon: -66, lat: -34 },
  { id: 'eu-west', area: 'area_eu', name: '서유럽', funding: 60, lon: 2, lat: 46 },
  { id: 'eu-north', area: 'area_eu', name: '북유럽', funding: 40, lon: 18, lat: 63 },
  { id: 'eu-east', area: 'area_eu', name: '동유럽', funding: 30, lon: 38, lat: 53 },
  { id: 'af-north', area: 'area_afme', name: '북아프리카', funding: 20, lon: 12, lat: 20 },
  { id: 'mideast', area: 'area_afme', name: '중동', funding: 40, lon: 48, lat: 27 },
  { id: 'af-south', area: 'area_afme', name: '남아프리카', funding: 30, lon: 25, lat: -18 },
  { id: 'asia-east', area: 'area_apac', name: '동아시아', funding: 60, lon: 116, lat: 42 },
  { id: 'asia-south', area: 'area_apac', name: '남아시아', funding: 40, lon: 84, lat: 21 },
  { id: 'oceania', area: 'area_apac', name: '오세아니아', funding: 30, lon: 134, lat: -24 },
];

/** 본부 지역 기본값 (시작 권역 선택 화면이 생기기 전까지) [잠정] */
export const DEFAULT_HQ_REGION = 'asia-east';

export function findStrategyRegion(id: string | undefined): StrategyRegionDef | undefined {
  return id === undefined ? undefined : STRATEGY_REGIONS.find((r) => r.id === id);
}

export function findStrategyArea(id: string | undefined): StrategyAreaDef | undefined {
  return id === undefined ? undefined : STRATEGY_AREAS.find((a) => a.id === id);
}

/** 공포 (04 3.3) [잠정] */
export const PANIC = {
  max: 5,
  /** 시작값 (보통 난이도) */
  start: 1,
  abductionIgnored: 2,
  /** 같은 권역의 다른 납치에 대응했으면 무시한 지역은 이만큼만 오른다 */
  abductionIgnoredAnswered: 1,
  abductionIgnoredArea: 1,
  abductionSuccess: -2,
  abductionFailed: 1,
  terrorArea: 2,
  /** 테러 성공: 지역·권역 감소 (구조 비율 판정이 시뮬레이션에 없어 [잠정] 중간값 고정) */
  terrorSuccess: -2,
  terrorSuccessArea: -1,
  ufoMissed: 2,
  ufoEscaped: 1,
  ufoShotDown: -1,
  /** 탐지하지 못한 비행체 활동: 월말 그 지역 +1 (04 3.4 ②) */
  ufoUndetected: 1,
  satelliteLost: 2,
  satelliteLostArea: 1,
  satelliteLaunched: -2,
  alienBaseCleared: -2,
  /** 협약 특수 임무 (04 3.3: 미대응·실패 +1~2, 성공 −1~3 → [잠정] 중간값 고정) */
  councilIgnored: 2,
  councilFailed: 1,
  councilSuccess: -2,
  /** 협약 요청 납품 (04 2.5) */
  requestFulfilled: -1,
  /** 구조한 시민의 귀향 (작전마다 한 번, 결정 50) [잠정] */
  civilianReturned: -1,
  /** 구조 요청에 나가 시민을 civiliansLostAt 명 이상 잃었다 (남은 사람으로는 성공할 수 없는 수, 결정 116) [잠정] */
  civiliansLost: 1,
  civiliansLostAt: 3,
  /** 어려움 난이도: 시작 공포 2 인 지역 수 (04 3.3 "절반 지역 2", 본부 제외) */
  hardStartHighRegions: 7,
  hardStartHigh: 2,
  /** 월말 위성 지역 감소 확률 (공포 5 / 4 / 그 외) */
  monthEndDecrease: { 5: 1, 4: 0.5, other: 0.25 },
} as const;

/** 이탈과 패배 (04 3.3) [잠정] */
export const DEFECTION = {
  /** 월말 공포 5 지역 이탈 확률: 방치 표시 있음 / 없음 */
  neglectedChance: 1,
  normalChance: 0.5,
  /** 한 달 최대 이탈 수 (보통 난이도) */
  maxPerMonth: 2,
  /** 한 달 최대 이탈 수 (어려움, 04 3.3) */
  maxPerMonthHard: 3,
  /** 이 수만큼 이탈하면 캠페인 패배 */
  loseAt: 7,
} as const;

/** 위성 (04 3.4, 06 5.3) [잠정] */
export const SATELLITE = {
  cost: 100,
  minEngineers: 5,
  buildDays: 12,
  /** 발사 후 가동까지 */
  onlineDays: 2,
  /**
   * 새 캠페인 재고 [잠정]. 정비소 위성 주문이 앱에 연결되어 2기 → 1기로 줄였다.
   * 시작 관제 용량이 2(본부 위성 1기 사용 중)라 1기면 첫 발사로 용량이 찬다. 더 올리려면 관제소를 늘리고 주문한다.
   */
  startingStock: 1,
  /** 권역 위성 1·2·3번째의 월간 인력 보상 */
  personnelBySatellite: [2, 3, 5] as const,
  /** 위성 사냥선 조건: 연속 미요격 접촉 수 · 최소 위성 수 */
  hunterAfterMissed: 2,
  hunterMinSatellites: 3,
} as const;

/** 월간 보고 (04 3.5) [잠정] */
export const MONTHLY_REPORT = {
  baseFunding: 150,
  interceptorUpkeep: 20,
  /** 재정 분담 협정 (아시아·태평양 보너스) */
  fundingBonusArea: 'area_apac' as StrategyAreaId,
  fundingBonusMul: 1.3,
  /** A 등급이면 다음 달 지원금 배율 */
  gradeAMul: 1.1,
  /** 부정 사건 수 → 등급 상한 (A=0, B=1, C=2~3, D=4~5, F=6+) */
  gradeThresholds: [0, 1, 3, 5] as const,
  /** 이 수 이상 이탈하면 한 등급 더 내린다 */
  gradeDropLeft: 2,
} as const;

/** 사건 일정 (04 3.6) [잠정]. 사건은 하루 진행(그날 0시)에서 생기고, 시한은 시간 단위로 센다 */
export const STRATEGY_EVENTS = {
  /** 월 2회 납치: 전반·후반 날짜 범위 (달 안의 날, 0부터) */
  abductionDays: [
    [2, 9],
    [16, 23],
  ] as const,
  /** 납치 동시 발생 지역 수 (서로 다른 권역) */
  abductionSites: 3,
  /**
   * 대응 시한(시간). 사건이 생긴 시각부터 센다(하루 진행에서 생기면 그날 0시). 04 3.6 은 납치 24시간·테러 12시간이지만,
   * 지상 작전 1회가 MISSION_HOURS(12시간)를 쓰므로 다른 작전을 하나 다녀와도 대응할 수 있게 작전 1회 + 12시간 이상으로 둔다 [잠정].
   * (예전 과도기 값: 작전 1회 = 3일이라 모두 4일)
   */
  abductionDeadlineHours: 36,
  /**
   * 납치 세 곳의 보상을 서로 다르게 (04 3.6, 결정 74) [잠정]: 재료 = 기본 보상 그대로, 자금 = 기본 보상의 값을 모두 시료로 바꾸고 조금 더,
   * 인력 = 과학자나 기술자 1명과 기본 보상의 4분의 3. 네 가지 가운데 세 곳에 하나씩 놓는다.
   */
  abductionFundsMul: 1.25,
  abductionAlloyValue: 1.5,
  abductionStaff: 1,
  abductionStaffMaterialMul: 0.75,
  terrorDeadlineHours: 24,
  /** 테러 날짜 범위 (달 안의 날) */
  terrorDays: [8, 25] as const,
  /** 협약 특수 임무 날짜 범위 (04 3.6: 13~27일) */
  councilDays: [13, 27] as const,
  /** 협약 특수 임무 수: 외계 거점 습격 전 / 후 */
  councilPerMonth: 1,
  councilPerMonthAfterBase: 2,
  /** 첫 협약 특수 임무 달 (첫 달은 납치·튜토리얼로 바빠서 1개월 차부터 [잠정]) */
  councilFirstMonth: 1,
  /** 협약 특수 임무 대응 시한(시간, 04 48시간) */
  councilDeadlineHours: 48,
  /** 이 공포 이상인 지역을 우선 고른다 */
  councilPreferPanic: 2,
  /** 성공 보상 인력 (과학자 또는 기술자) */
  councilStaffReward: 2,
  /** 착륙: 탐지된 비행체 중 착륙 목적의 비율 [잠정]. 요격하지 않으면 사라질 때 착륙지 작전이 생긴다 */
  landingChance: 0.3,
  /** 착륙지 대응 시한(시간). 04 24시간 → 작전 1회 + 12시간 [잠정] */
  landedDeadlineHours: 36,
  /** 테러 시작 달 (0부터: 2개월 차) */
  terrorFirstMonth: 1,
} as const;

/**
 * 첫 격추 관문(G1) 보장 정찰선 (결정 51의 6) [잠정]. 1장을 끝낸 뒤 아직 격추가 없고 요격할 접촉도 없으면
 * 본부 지역에 작은 정찰선(착륙하지 않음, 늘 탐지됨)이 나온다. 놓치거나 이탈하면 retryDays 일 뒤 다시 나온다.
 */
export const FIRST_SCOUT = {
  afterStory: 1,
  retryDays: 2,
  ufoClass: 'scoutSmall' as const,
} as const;

/** 자원 미션 종류 (결정 51): 보급품 확보 = 시료 중심, 합금 수집 = 합금 중심 ('잔해 수집'이던 이름은 공중 폭파의 잔해 지대와 헷갈려 바꿨다, 결정 107) */
export type ResourceMissionOrigin = 'supply' | 'salvage';

/**
 * 자원 미션 (결정 51) [잠정]. 지상 시뮬레이션은 지금 있는 회수 목표(recover)를 그대로 쓴다.
 * - 무한 반복 방지: 한 번에 하나만 있고, 생기면 다음 것은 시한(3일) + intervalDays + 0~jitterDays 일 뒤에 생긴다(한 달 약 3회).
 * - 방치해도 공포는 오르지 않는다(추락지와 같다). 놓치면 재료만 놓친다.
 * - 종류: 합금이 시료의 shortageRatio 배보다 적으면 합금 수집, 아니면 보급품 확보(모자란 쪽을 채운다).
 * - 보상은 리뷰 7.4 제안(시료 25~35 또는 합금 15~20)의 가운데 값. 성공 보상만 받고 철수·전멸은 현장 회수분만 남는다.
 */
export const RESOURCE_MISSION = {
  firstDay: 2,
  intervalDays: 5,
  jitterDays: 2,
  deadlineHours: 72,
  /** 난이도 [임시값]: RunLaunch.threat = 외계 진척 단계 + 난이도. 레벨 디자인(결정 53)과 맞출 때까지 1 고정 */
  difficulty: 1 as const,
  shortageRatio: 0.5,
  rewards: {
    supply: { sample: 30 },
    salvage: { alloy: 18, sample: 5 },
  } as Readonly<Record<ResourceMissionOrigin, Partial<Record<'sample' | 'alloy' | 'core', number>>>>,
  /** 성공 시 더 받는 연구 재료 (일반 회수의 파편 2·공명 결정 1 대신) */
  extra: {
    supply: { fragment: 1 },
    salvage: { fragment: 2 },
  } as Readonly<Record<ResourceMissionOrigin, Readonly<Record<string, number>>>>,
  titles: { supply: '보급품 확보', salvage: '합금 수집' } as Readonly<Record<ResourceMissionOrigin, string>>,
  sites: { supply: '버려진 보급 창고', salvage: '옛 격전지' } as Readonly<Record<ResourceMissionOrigin, string>>,
} as const;

/**
 * 권역 보너스 효과 (04 3.2 표) [잠정]. 재정 분담(아시아·태평양 월 지원금 +30%)은 MONTHLY_REPORT 에 있다.
 * - 공동 연구망(북미): 연구동·공작동 건설비(자금) 50%
 * - 생체 해석 공조(남미): 해부·심문 연구 즉시 완료
 * - 장교 교류 협정(유럽): 장교 훈련 시설·개량 공방 건설비(자금) 50%, 장교 훈련 과제 비용 50%
 * - 항공 지원 협정(아프리카·중동): 요격기·요격기 부품 제작비(자금) 50% — 메타에 요격기 제작이 생기면 airCostMul 을 곱한다
 * 할인 값은 올림한다(1 자금 단위).
 */
export const AREA_BONUS = {
  facilityFunds: {
    area_na: { facilities: ['lab', 'workshop'], mul: 0.5 },
    area_eu: { facilities: ['officer-school', 'foundry'], mul: 0.5 },
  },
  instantResearchArea: 'area_sa' as StrategyAreaId,
  instantResearchKinds: ['autopsy', 'interrogation'] as const,
  trainingArea: 'area_eu' as StrategyAreaId,
  trainingMul: 0.5,
  airArea: 'area_afme' as StrategyAreaId,
  airMul: 0.5,
} as const;

/** 처분가 (06 7.1). 협약 요청 보상 기준값(06 7.3)에 쓴다. 처분 창구가 생기면 같은 표를 읽는다 [잠정] */
export const DISPOSAL_PRICES: Readonly<Record<string, number>> = {
  sample: 1,
  alloy: 2,
  fragment: 1,
  rare: 3,
  core: 40,
  'craft:ufo-power': 60,
  'craft:ufo-nav': 30,
};

/** 협약 요청 (04 2.5, 06 7.3) [잠정] */
export const COUNCIL_REQUEST = {
  /** 첫 요청 날 = 20 + (0~7), 이후 20 + (0~7)일마다 1건 */
  intervalDays: 20,
  jitterDays: 7,
  /** 기한 (일) */
  deadlineDays: 20,
  /** 자금 보상 = ceil(기준값 × 1.3~1.5) */
  rewardMul: [1.3, 1.5] as const,
  /** 인력 보상 (과학자 또는 기술자) */
  staffReward: 1,
  /** 위성 요청 확률 (그 지역에 위성이 없고 재고·용량과 무관하게 생긴다). 기준값 = 위성 제작비 */
  satelliteChance: 0.2,
  /** 물품 요청 목록: 키, 수량 범위 */
  items: [
    { key: 'alloy', min: 15, max: 30 },
    { key: 'fragment', min: 20, max: 40 },
    { key: 'rare', min: 5, max: 12 },
    { key: 'core', min: 1, max: 2 },
    { key: 'craft:ufo-nav', min: 1, max: 2 },
    { key: 'craft:ufo-power', min: 1, max: 1 },
  ] as const,
} as const;

/** 캠페인 난이도 (04 3.3) */
export type StrategyDifficulty = 'normal' | 'hard';
