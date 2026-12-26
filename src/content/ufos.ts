// 전략층 비행체·격납고 데이터 (전략층 설계 04 4.2~4.11, 5.3). 모든 명칭과 수치는 [잠정].
// 공중전 런 안의 비행체 수치(HP·탄막·웨이브)는 공중전 세션의 src/content/airWaves.ts 가 소유한다.
// 여기에는 메타가 쓰는 것만 둔다: 등장 시기, 접촉 생성 빈도, 추락지 보상, 시작 요격기, 호출명.
import type { UfoClass } from '../squad/contract';

/** 1개월 = 30일 (전략층 시계 전 과도기, 04 8.3 CampaignHour 의 1개월 = 720시간과 같다) */
export const DAYS_PER_MONTH = 30;

/** 외계 진척 단계 상한 (04 5.3: 0~8) */
export const ALIEN_STAGE_MAX = 8;

/**
 * 지상 작전 위협도에 넣는 외계 진척 [잠정]: fullUntil 단계까지는 그대로, 넘은 만큼은 × slopeAfter (04 5.3, 08 2절).
 * 4개월째에 새 달·스토리 6장 가산·난이도 3이 겹쳐 위협도가 5~6 → 8 로 뛰던 것을 편다. 공중전은 진척 단계를 그대로 쓴다
 */
export const GROUND_THREAT = { fullUntil: 3, slopeAfter: 0.5 } as const;

/** 비행체 등장 시작 단계 (04 4.5 "등장" 열: 1개월~ = 단계 0). 지휘함(스토리)·위성 사냥선(조건부)은 일반 접촉으로 생기지 않는다 */
export const UFO_FIRST_STAGE: Readonly<Partial<Record<UfoClass, number>>> = {
  scoutSmall: 0,
  scoutLarge: 1,
  abductor: 2,
  transport: 2,
  warship: 4,
};

/** 비행체 표시명 (공중전 airWaves.ts 의 이름과 같다) */
export const UFO_NAMES: Readonly<Record<UfoClass, string>> = {
  scoutSmall: '소형 정찰선',
  scoutLarge: '대형 정찰선',
  abductor: '포획선',
  transport: '수송선',
  warship: '전투함',
  command: '지휘함',
  hunter: '위성 사냥선',
};

/**
 * 접촉 생성 규칙 (04 3.6 "비행체 월 2~4기") [잠정].
 * - 달마다 캠페인 시드와 월 번호로 접촉 수·날짜·등급을 정한다(rngCounter 를 쓰지 않아 다른 무작위와 섞이지 않는다).
 * - 접촉 창: 탐지한 날부터 windowDays 일 동안 요격할 수 있다. 지나면 비행체가 사라지고 위협도가 오른다.
 * - firstDayOfMonth: 달의 처음 며칠은 비워 둔다(캠페인 첫날 바로 접촉하지 않게).
 */
export const UFO_CONTACTS = {
  perMonth: [2, 4] as const,
  firstDayOfMonth: 3,
  windowDays: 1,
  threatOnEscape: 1,
  threatOnShotDown: -1,
} as const;

/** 추락지 회수 미션 (04 4.11): 난이도, 성공 보상 재료, 비행체 부품(보존 100% 기준, salvageFrac 을 곱해 내림) */
export interface CrashSiteDef {
  difficulty: 1 | 2 | 3;
  alloy: number;
  /** 회수 부품 (보존율 salvageFrac 을 곱해 내림). rare(공명 결정)는 결정 51 후속: 관문실·펄스가 같은 희귀를 다퉈 공급 +30% [잠정] */
  parts: Readonly<Record<'craft:ufo-power' | 'craft:ufo-nav' | 'rare', number>>;
}

export const CRASH_SITES: Readonly<Record<UfoClass, CrashSiteDef>> = {
  scoutSmall: { difficulty: 1, alloy: 10, parts: { 'craft:ufo-power': 2, 'craft:ufo-nav': 2, rare: 2 } },
  scoutLarge: { difficulty: 1, alloy: 15, parts: { 'craft:ufo-power': 3, 'craft:ufo-nav': 2, rare: 2 } },
  abductor: { difficulty: 2, alloy: 20, parts: { 'craft:ufo-power': 4, 'craft:ufo-nav': 3, rare: 3 } },
  transport: { difficulty: 2, alloy: 30, parts: { 'craft:ufo-power': 5, 'craft:ufo-nav': 3, rare: 3 } },
  warship: { difficulty: 3, alloy: 35, parts: { 'craft:ufo-power': 6, 'craft:ufo-nav': 4, rare: 4 } },
  command: { difficulty: 3, alloy: 50, parts: { 'craft:ufo-power': 8, 'craft:ufo-nav': 6, rare: 6 } },
  hunter: { difficulty: 2, alloy: 15, parts: { 'craft:ufo-power': 3, 'craft:ufo-nav': 2, rare: 2 } },
};

/** 불시착 강습의 합금은 추락지의 몇 배인가 [잠정]. 부품은 보존율 1 이라 추락지(절반)의 두 배다 */
export const LANDING_ALLOY_MUL = 1.5;

/** 불시착한 비행체 강습 (19 문서 12.3절): 추락지보다 위험하고 더 많이 얻는다 */
export function landingSite(ufoClass: UfoClass): CrashSiteDef {
  const d = CRASH_SITES[ufoClass];
  return { ...d, alloy: Math.round(d.alloy * LANDING_ALLOY_MUL) };
}

/**
 * 잔해 지대 회수 미션 [잠정]: 미사일로 공중에서 폭파한 비행체. 추락지보다 쉽고 합금이 많지만, 선체째 남지 않아 부품은 적다.
 * 공중에서 이미 부서졌으므로 보존율을 곱하지 않고 부품을 그대로 받는다.
 */
export interface DebrisFieldDef {
  difficulty: 1 | 2 | 3;
  alloy: number;
  parts: Readonly<Partial<Record<'craft:ufo-power' | 'craft:ufo-nav' | 'rare', number>>>;
}

export const DEBRIS_FIELDS: Readonly<Record<UfoClass, DebrisFieldDef>> = {
  scoutSmall: { difficulty: 1, alloy: 15, parts: {} },
  scoutLarge: { difficulty: 1, alloy: 22, parts: { 'craft:ufo-power': 1 } },
  abductor: { difficulty: 1, alloy: 30, parts: { 'craft:ufo-power': 1, 'craft:ufo-nav': 1 } },
  transport: { difficulty: 2, alloy: 45, parts: { 'craft:ufo-power': 1, 'craft:ufo-nav': 1, rare: 1 } },
  warship: { difficulty: 2, alloy: 52, parts: { 'craft:ufo-power': 2, 'craft:ufo-nav': 1, rare: 1 } },
  command: { difficulty: 3, alloy: 75, parts: { 'craft:ufo-power': 3, 'craft:ufo-nav': 2, rare: 2 } },
  hunter: { difficulty: 1, alloy: 22, parts: { 'craft:ufo-power': 1 } },
};

/** 시작 요격기 (04 4.3: 본부 격납고에 기본 요격기 2기, 4.6: 개체 편차 ±5%) */
export const STARTING_INTERCEPTORS = { count: 2, hullType: 'interceptor', weaponPart: 'air-cannon', missilePart: 'air-missile', variance: 0.05 } as const;

/** 요격기 제작 (06 5.3). 자금은 에너지 시료로 낸다. unlock 이 없으면 처음부터 주문할 수 있다 */
export interface InterceptorOrderDef {
  hullType: string;
  unlock: string | null;
  minEngineers: number;
  funds: number;
  /** 자금을 뺀 재료 */
  cost: Readonly<Record<string, number>>;
  days: number;
}

export const INTERCEPTOR_ORDERS: Readonly<Record<string, InterceptorOrderDef>> = {
  interceptor: { hullType: 'interceptor', unlock: null, minEngineers: 5, funds: 60, cost: {}, days: 7 },
  'interceptor-adv': { hullType: 'interceptor-adv', unlock: 'part:interceptor-adv', minEngineers: 20, funds: 200, cost: { alloy: 40, rare: 20, 'craft:ufo-power': 1, 'craft:ufo-nav': 2 }, days: 10 },
};

/** 본부 격납고 최대 기체 수, 주문 중 포함 (04 4.3) */
export const INTERCEPTOR_HANGAR_MAX = 4;

/** 개량 공방 "격납고 정비 교범"(foundry:air-repair) 수리 기간 배율 (05 5.2: −30%) */
export const AIR_REPAIR_FOUNDRY_MUL = 0.7;

/** 요격기 호출명 (자체 목록, 04 4.6. "까마귀 2" 처럼 이름 + 번호) */
export const CALLSIGNS: readonly string[] = ['까마귀', '칼날', '송골매', '번개', '창', '유성', '여우', '늑대', '물수리', '화살'];
