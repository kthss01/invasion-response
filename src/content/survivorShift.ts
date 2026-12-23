// 뱀서 전환 데이터 (docs/design/15-survivor-shift.md, 결정 79): 전술 6종, 분대 레벨, 많은 적.
// 이름과 수치는 모두 [잠정]이다. 규칙은 src/simulation/shift.ts(레벨·조각·전술)와 shiftHorde.ts(많은 적)에 있다.

/** 전술 ID. 저장하지 않는다 (전투가 끝나면 사라진다) */
export type TacticId = 'pierce' | 'chainBlast' | 'escortDrone' | 'shockwave' | 'rapidReload' | 'fieldAid';

export const TACTIC_IDS: readonly TacticId[] = ['pierce', 'chainBlast', 'escortDrone', 'shockwave', 'rapidReload', 'fieldAid'];

/** 전술 단계 상한 */
export const TACTIC_MAX_RANK = 3;

export interface TacticInfo {
  name: string;
  /** 단계별 한 줄 설명 (0번 = 1단계). 고르는 카드에는 고르면 얻을 단계의 줄을 쓴다 */
  ranks: readonly [string, string, string];
}

/** 전술 이름과 설명 [잠정] */
export const TACTICS: Record<TacticId, TacticInfo> = {
  pierce: { name: '관통탄', ranks: ['탄이 적 하나를 더 뚫는다', '탄이 적 둘을 더 뚫는다', '탄이 적 셋을 더 뚫는다'] },
  chainBlast: { name: '연쇄 폭발', ranks: ['처치한 적이 가끔 터진다', '터지는 범위가 넓어진다', '더 자주 터진다'] },
  escortDrone: { name: '호위 드론', ranks: ['드론 하나가 분대를 돈다', '드론이 둘로 는다', '드론이 셋으로 는다'] },
  shockwave: { name: '충격파', ranks: ['일정 시간마다 주변 적을 밀어낸다', '밀어내는 범위가 넓어진다', '밀린 적이 잠깐 멈춘다'] },
  rapidReload: { name: '급속 장전', ranks: ['장전이 빨라진다', '처치하면 가끔 탄이 한 발 돌아온다', '장전을 마치면 잠깐 빠르게 쏜다'] },
  fieldAid: { name: '전장 응급', ranks: ['레벨이 오를 때 회복한다', '회복량이 늘어난다', '쓰러진 대원의 출혈이 느려진다'] },
};

/** 많은 적: 위협도(출격 데이터의 값)마다 무리의 생성·체력·접촉 피해 배율. 사이 값은 곧게 잇는다 */
export interface HordeStep {
  threat: number;
  rateMul: number;
  hpMul: number;
  damageMul: number;
}

/** 뱀서 전환 수치 [잠정] */
export const SHIFT = {
  horde: {
    steps: [
      { threat: 1, rateMul: 6.5, hpMul: 0.23, damageMul: 0.3 },
      { threat: 4, rateMul: 4, hpMul: 0.42, damageMul: 0.8 },
      { threat: 8, rateMul: 3.6, hpMul: 0.65, damageMul: 1 },
    ] as HordeStep[],
    /** 일반 적 동시 상한. 벽이 있는 전장은 문과 복도가 막히므로 따로 둔다 */
    cap: 600,
    wallCap: 200,
  },
  /** 조각: 끌어당기는 거리, 줍는 거리, 끌려오는 속도, 바닥에 두는 최대 수 (넘으면 가장 먼 조각을 새 조각에 합친다) */
  shard: { magnet: 210, pickup: 30, speed: 460, maxField: 160 },
  level: {
    /** 첫 refSec 초 동안 나올 무리 수의 share 만큼 주우면 refLevel 이 되게 필요 경험치를 정한다. 작전마다 적 수가 달라도 고르는 횟수가 비슷하다 */
    refSec: 300,
    refLevel: 12,
    share: 1,
    /** 레벨이 오를 때마다 필요 경험치가 느는 비율 (첫 레벨 기준) */
    growth: 0.5,
    /** 레벨당 자동 상승: 피해, 연사, 장전 시간 감소, 이동 */
    damage: 0.02,
    fireRate: 0.015,
    reload: 0.015,
    move: 0.01,
    /** 자동 상승이 멈추는 레벨 */
    maxBoostLevel: 16,
    /** 이 레벨마다 전술을 고른다 */
    tacticEvery: 3,
    choices: 3,
  },
  /** 전술 수치 (배열은 단계 1~3). 피해에는 분대의 평균 무기 단계 배율과 레벨 상승을 곱한다 (장비가 좋을수록 세다) */
  tactics: {
    pierce: { extra: [1, 2, 3] },
    chainBlast: { chance: [0.12, 0.12, 0.2], radius: [60, 90, 90], damage: 14, maxPerTick: 6, maxDepth: 2 },
    escortDrone: { count: [1, 2, 3], orbitRadius: 95, bladeRadius: 14, damage: 12, rehit: 0.5, angularSpeed: 3.2 },
    shockwave: { cooldown: 6, radius: [130, 190, 190], damage: 6, push: 70, stunSec: [0, 0, 0.8] },
    rapidReload: { reloadMul: [0.8, 0.8, 0.8], refundChance: [0, 0.25, 0.25], surgeSec: 2, surgeRate: [0, 0, 0.3] },
    fieldAid: { healFrac: [0.06, 0.1, 0.1], bleedMul: [1, 1, 0.5] },
  },
};
