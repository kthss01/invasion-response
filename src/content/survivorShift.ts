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

/**
 * 많은 적: 위협도(출격 데이터의 값)마다 첫 refSec 초(level.refSec) 동안 나올 무리의 총수(시작의 몰려옴은 빼고), 체력·접촉 피해 배율. 사이 값은 곧게 잇는다.
 * 총수로 정하므로 원래 적이 많은 작전은 배율이 낮아져 작전마다 비슷하게 붐빈다
 */
export interface HordeStep {
  threat: number;
  total: number;
  hpMul: number;
  damageMul: number;
}

/** 뱀서 전환 수치 [잠정] */
export const SHIFT = {
  horde: {
    steps: [
      { threat: 1, total: 3700, hpMul: 0.18, damageMul: 0.3 },
      { threat: 3, total: 4400, hpMul: 0.2, damageMul: 0.3 }, // 아직 재래식 무기인 2개월 차 (결정 91 측정)
      { threat: 4, total: 5500, hpMul: 0.25, damageMul: 0.3 },
      { threat: 8, total: 10000, hpMul: 0.35, damageMul: 0.3 },
    ] as HordeStep[],
    /** 시작의 몰려옴: 처음 openSec 초는 무리를 openMul 배 더 내고, 시작하자마자 openBurst 마리가 한꺼번에 온다 */
    openSec: 30,
    openMul: 2,
    openBurst: 16,
    /** 탄 하나가 쓰러뜨린 무리를 지나 더 나아가는 횟수. 약한 무리가 단단한 적 앞에서 탄을 대신 맞아 주지 않게 한다 */
    passThrough: 2,
    /**
     * 체력 칸 규칙(결정 86)과 함께 켰을 때: 몸에 닿으면 이만큼 막기가 쌓이고, 1이 되면 한 번을 막는다. 무리와 그 밖의 적(보스 제외).
     * 차례로 1칸, 2칸, 3칸 이상 남았을 때. 칸이 적을수록 잘 막아서, 다치기는 쉽고 한꺼번에 무너지기는 어렵다.
     * 위협도 사이 값은 곧게 잇는다. 초반은 초보도 버티게 더 막고, 3개월 차에 가장 덜 막고, 무리가 더 많아지는 후반에 다시 올린다 (측정: 17 문서 7절)
     */
    cellGuard: [
      { threat: 1, horde: [0.95, 0.6, 0.3], other: [0.85, 0.5, 0.2] },
      { threat: 3, horde: [0.95, 0.75, 0.4], other: [0.85, 0.5, 0.2] },
      { threat: 6, horde: [0.95, 0.8, 0.6], other: [0.9, 0.6, 0.2] },
    ],
    /** 체력 칸 규칙과 함께 켰을 때 돌파체의 돌진(2칸): 수백 마리 사이에서 예고를 보고 비킬 틈을 준다. 예고와 돌진 간격 (초).
     * 닿았을 때는 cellGuard 의 other 만큼 막기가 쌓인다 (breakers.ts) */
    cellBreaker: { aimTime: 1, interval: 7 },
    /**
     * 적 떼 속의 보스전 (결정 98, simulation/bossRelief.ts). 보스와 챕터 3의 지휘 개체에 걸린다.
     * - focusShare: 무리가 붙어 있어도 보스를 겨누는 대원의 몫 (올림). 0 이면 끔. through: 보스를 겨눈 탄이 무리를 지나간다
     * - spawnMul·holdSpawnMul: 보스가 살아 있는 동안·확보하는 동안 새로 오는 무리의 배율
     * - shock: 보호막 붕괴, 체력 단계(marks), 무력화, 처치 때 보스 둘레의 무리를 밀어내는 충격파. stopSec 동안 멈춘다
     * - hold: 확보하는 동안 되풀이하는 작은 충격파
     */
    boss: {
      focusShare: 0.5,
      through: true,
      spawnMul: 0.5,
      holdSpawnMul: 0.25,
      marks: [0.7, 0.4],
      shock: { radius: 520, push: 170, stopSec: 1.5 },
      hold: { every: 2, radius: 220, push: 90, stopSec: 0.5 },
    },
    /** 일반 적 동시 상한. 벽이 있는 전장은 문과 복도가 막히므로 따로 둔다 */
    cap: 600,
    wallCap: 140,
    /** 벽이 있는 전장의 무리 총수 배율: 문과 복도에서 피할 곳이 없다 */
    wallMul: 0.4,
    /** 목표 종류별 무리 총수 배율: 제한 시간 안에 뚫고 가야 하는 해제, 구조물을 쏘아야 하는 파괴, 기다리는 시민이 먼저 쓰러지는 구조는 덜 막아선다 */
    kindMul: { defuse: 0.4, destroy: 0.35, rescue: 0.45 } as Partial<Record<string, number>>,
  },
  /** 조각: 끌어당기는 거리, 줍는 거리, 끌려오는 속도, 바닥에 두는 최대 수 (넘으면 가장 먼 조각을 새 조각에 합친다) */
  shard: { magnet: 210, pickup: 30, speed: 460, maxField: 160 },
  level: {
    /** 첫 refSec 초 동안 나올 무리 수의 share 만큼 주우면 refLevel 이 되게 필요 경험치를 정한다. 작전마다 적 수가 달라도 고르는 횟수가 비슷하다 */
    refSec: 300,
    /** 목표가 빨리 끝나는 작전은 이 시간을 기준으로 해서 고르는 횟수를 맞춘다 (목표 종류 → 초) */
    refSecByKind: { recover: 190, capture: 140, destroy: 200, defuse: 130, escort: 135, rescue: 140, raid: 140 } as Partial<Record<string, number>>,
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
    shockwave: { cooldown: 5, radius: [130, 190, 190], damage: 6, push: 70, stunSec: [0, 0, 0.8] },
    rapidReload: { reloadMul: [0.7, 0.7, 0.7], refundChance: [0, 0.4, 0.4], surgeSec: 3, surgeRate: [0, 0, 0.5] },
    fieldAid: { healFrac: [0.06, 0.1, 0.1], bleedMul: [1, 1, 0.5] },
  },
};
