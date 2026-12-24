// 뱀서 전환 데이터 (docs/design/15-survivor-shift.md, 결정 79·100): 전술 16종과 조합 7개, 분대 레벨, 많은 적.
// 이름과 수치는 모두 [잠정]이다. 규칙은 src/simulation/shift.ts(레벨·조각·전술)와 shiftHorde.ts(많은 적)에 있다.

/** 전술 ID. 저장하지 않는다 (전투가 끝나면 사라진다) */
export type TacticId =
  | 'pierce' | 'chainBlast' | 'escortDrone' | 'shockwave' | 'rapidReload' | 'fieldAid'
  | 'barrage' | 'flameRing' | 'arcBolt' | 'lanceBeam' | 'mineTrail' | 'seekers' | 'cryoField' | 'gravityWell' | 'jointFire' | 'gearCycle';

export const TACTIC_IDS: readonly TacticId[] = [
  'pierce', 'chainBlast', 'escortDrone', 'shockwave', 'rapidReload', 'fieldAid',
  'barrage', 'flameRing', 'arcBolt', 'lanceBeam', 'mineTrail', 'seekers', 'cryoField', 'gravityWell', 'jointFire', 'gearCycle',
];

/** 전술 단계 상한 */
export const TACTIC_MAX_RANK = 3;

/** 한 전투에서 가질 수 있는 전술 종류. 다 차면 가진 전술의 단계만 고른다 [잠정] */
export const TACTIC_SLOTS = 6;

export interface TacticInfo {
  name: string;
  /** 단계별 한 줄 설명 (0번 = 1단계). 고르는 카드에는 고르면 얻을 단계의 줄을 쓴다 */
  ranks: readonly [string, string, string];
  /** 스스로 넓은 곳을 쓸어버리는 전술인가. 첫 고르기에는 이런 전술이 적어도 하나 나온다 */
  sweep?: true;
}

/** 전술 이름과 설명 [잠정] */
export const TACTICS: Record<TacticId, TacticInfo> = {
  pierce: { name: '관통탄', ranks: ['탄이 적 하나를 더 뚫는다', '탄이 적 둘을 더 뚫는다', '탄이 적 넷을 더 뚫는다'] },
  chainBlast: { name: '연쇄 폭발', ranks: ['처치한 적이 가끔 터진다', '터지는 범위가 넓어진다', '더 자주, 더 길게 이어 터진다'], sweep: true },
  escortDrone: { name: '호위 드론', ranks: ['드론 하나가 분대를 돈다', '드론이 둘로 는다', '드론이 셋으로 는다'] },
  shockwave: { name: '충격파', ranks: ['일정 시간마다 주변 적을 밀어낸다', '밀어내는 범위가 넓어진다', '밀린 적이 잠깐 멈춘다'] },
  rapidReload: { name: '급속 장전', ranks: ['장전이 빨라진다', '처치하면 가끔 탄이 한 발 돌아온다', '장전을 마치면 잠깐 빠르게 쏜다'] },
  fieldAid: { name: '전장 응급', ranks: ['레벨이 오를 때 회복한다', '회복량이 늘어난다', '쓰러진 대원의 출혈이 느려진다'] },
  barrage: { name: '포격 요청', ranks: ['적이 몰린 곳에 포탄 셋이 떨어진다', '포탄이 다섯으로 는다', '포탄 여덟이 화면을 뒤덮는다'], sweep: true },
  flameRing: { name: '화염 고리', ranks: ['불줄기 하나가 분대 둘레를 돈다', '불줄기가 둘로 는다', '불줄기 셋이 더 멀리 닿는다'], sweep: true },
  arcBolt: { name: '연쇄 번개', ranks: ['번개가 적 다섯에게 옮겨 붙는다', '여덟에게 옮겨 붙는다', '두 갈래가 열둘씩 옮겨 붙는다'], sweep: true },
  lanceBeam: { name: '관통 광선', ranks: ['적이 많은 쪽을 광선이 꿰뚫는다', '광선이 굵어진다', '세 방향으로 한꺼번에 쏜다'], sweep: true },
  mineTrail: { name: '지뢰 살포', ranks: ['지나간 자리에 지뢰를 남긴다', '더 자주, 더 많이 남긴다', '폭발이 크게 넓어진다'], sweep: true },
  seekers: { name: '추적 미사일', ranks: ['미사일 셋이 적을 쫓는다', '미사일이 다섯으로 는다', '미사일이 아홉으로 는다'], sweep: true },
  cryoField: { name: '냉각 장막', ranks: ['가까운 적이 느려진다', '장막이 넓어진다', '언 적이 피해를 더 받는다'] },
  gravityWell: { name: '중력 덫', ranks: ['적을 한곳에 끌어모아 터뜨린다', '더 넓게 끌어모은다', '덫을 두 곳에 놓는다'], sweep: true },
  jointFire: { name: '합동 사격', ranks: ['대원마다 병과 특기를 한 발 더 쓴다', '더 자주 쓴다', '더 자주, 더 세게 쓴다'], sweep: true },
  gearCycle: { name: '장비 순환', ranks: ['소형 장비의 대기 시간이 빨리 찬다', '더 빨리 찬다', '장비를 쓰면 분대가 잠깐 빠르게 쏜다'] },
};

/** 조합 ID. 두 전술이 모두 comboRank 단계 이상이면 저절로 켜진다 */
export type ComboId = 'prism' | 'minefield' | 'stormDrone' | 'saturation' | 'firestorm' | 'absoluteZero' | 'drillLine';

export interface ComboInfo {
  name: string;
  pair: readonly [TacticId, TacticId];
  line: string;
}

/** 전술 조합 [잠정] */
export const COMBOS: Record<ComboId, ComboInfo> = {
  prism: { name: '집속 광선', pair: ['pierce', 'lanceBeam'], line: '관통 광선을 두 배로 자주 쏜다' },
  minefield: { name: '연쇄 지뢰밭', pair: ['chainBlast', 'mineTrail'], line: '지뢰에 쓰러진 적은 반드시 터진다' },
  stormDrone: { name: '번개 드론', pair: ['arcBolt', 'escortDrone'], line: '드론마다 번개를 쏜다' },
  saturation: { name: '집중 포화', pair: ['barrage', 'seekers'], line: '포탄과 미사일이 셋씩 는다' },
  firestorm: { name: '화염 파동', pair: ['flameRing', 'shockwave'], line: '충격파가 지나간 땅이 불탄다' },
  absoluteZero: { name: '빙결 덫', pair: ['cryoField', 'gravityWell'], line: '덫에 걸린 적이 얼고 두 배로 터진다' },
  drillLine: { name: '속사 합동', pair: ['rapidReload', 'jointFire'], line: '합동 사격이 훨씬 빨리 돌아온다' },
};
export const COMBO_IDS = Object.keys(COMBOS) as ComboId[];

/** 이 전술과 짝을 이루는 조합 */
export function combosOf(id: TacticId): ComboId[] {
  return COMBO_IDS.filter((c) => COMBOS[c].pair.includes(id));
}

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
    /**
     * 뒤로 갈수록 몰려오는 무리 (결정 100): 전술이 모인 분대가 쓸어버릴 만큼 늘린다. [이 시각(초)부터, 배율].
     * total 은 이 배율을 곱하기 전의 수다. 저절로 끝나는 짧은 작전은 거의 걸리지 않는다
     */
    surge: [[100, 1.4], [150, 1.9], [210, 2.4]] as [number, number][],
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
    /**
     * 포위 (결정 100): 위협도가 threat 이상인 작전에서 분대가 radius 안에 sec 초 넘게 머물면, 몸에 닿거나 탄에 맞을 때 쌓이는 막기가 guardMul 배로, 맞은 뒤의 무적이 invulnMul 배로 준다.
     * 전술이 많이 모인 분대가 가만히 서서 이기지 않게 한다. 수송기를 부른 뒤와 무력화한 대상을 확보하는 동안에는 걸리지 않는다 (그 자리에서 기다려야 하므로)
     */
    surround: { threat: 5.5, radius: 45, sec: 5, guardMul: 0.5, invulnMul: 0.6 },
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
    refLevel: 24,
    /** 위 표의 짧은 작전에서 이르는 레벨 */
    refLevelShort: 16,
    share: 1,
    /** 레벨이 오를 때마다 필요 경험치가 느는 비율 (첫 레벨 기준) */
    growth: 0.22,
    /** 레벨당 자동 상승: 피해, 연사, 장전 시간 감소, 이동, 조각을 끌어당기는 거리 */
    damage: 0.03,
    fireRate: 0.02,
    reload: 0.015,
    move: 0.006,
    magnet: 0.03,
    /** 보스에게는 레벨의 피해 상승이 이만큼만 든다. 레벨이 빨리 올라도 보스가 전보다 쉽게 녹지 않게 한다 */
    bossShare: 0.4,
    /** 자동 상승이 멈추는 레벨 */
    maxBoostLevel: 26,
    /** 이 레벨마다 전술을 고른다 */
    tacticEvery: 2,
    choices: 3,
    /** 후보가 뽑히는 무게: 가진 전술, 켜질 수 있는 조합의 짝, 그 밖 */
    weight: { owned: 3, partner: 2.5, fresh: 1 },
  },
  /** 전술 수치 (배열은 단계 1~3). 피해에는 분대의 평균 무기 단계 배율과 레벨 상승을 곱한다 (장비가 좋을수록 세다) */
  tactics: {
    pierce: { extra: [1, 2, 4] },
    chainBlast: { chance: [0.14, 0.15, 0.2], radius: [60, 85, 90], damage: 14, maxPerTick: 6, maxDepth: [2, 2, 3] },
    escortDrone: { count: [1, 2, 3], orbitRadius: 95, bladeRadius: 16, damage: 14, rehit: 0.4, angularSpeed: 3.6 },
    shockwave: { cooldown: 5, radius: [130, 190, 190], damage: 8, push: 70, stunSec: [0, 0, 0.8] },
    rapidReload: { reloadMul: [0.7, 0.62, 0.55], refundChance: [0, 0.4, 0.5], surgeSec: 3, surgeRate: [0, 0, 0.5] },
    fieldAid: { healFrac: [0.06, 0.1, 0.1], bleedMul: [1, 1, 0.5] },
    /** 포격: 떨어질 자리를 delay 초 전에 표시하고, 포탄마다 stagger 초씩 늦게 떨어진다 */
    barrage: { cooldown: 6.5, count: [3, 5, 8], radius: [75, 80, 92], damage: 22, range: 420, delay: 0.7, stagger: 0.09 },
    /** 불줄기: 분대에서 from~length 사이, 폭 width × 2. tick 초마다 닿은 적에게 피해 */
    flameRing: { arms: [1, 2, 3], from: 34, length: [135, 150, 180], width: 19, damage: 6, tick: 0.1, angularSpeed: 2.4 },
    /** 번개: first 거리 안의 가장 가까운 적부터 hop 거리 안의 다음 적으로 */
    arcBolt: { cooldown: [2.2, 2, 1.7], jumps: [5, 8, 12], strikes: [1, 1, 2], first: 330, hop: 140, damage: 16 },
    lanceBeam: { cooldown: 5, length: 620, width: [20, 32, 32], beams: [1, 1, 3], damage: 34 },
    /** 지뢰: 앞서 놓은 자리에서 spacing 넘게 움직여야 다음 것을 놓는다. 가만히 서 있으면 늘지 않는다 */
    mineTrail: { interval: [1.4, 1, 0.75], max: [6, 9, 14], spacing: 60, arm: 0.6, trigger: 34, radius: [65, 72, 100], damage: 26 },
    seekers: { cooldown: 4, count: [3, 5, 9], speed: 430, turn: 9, range: 480, life: 2.4, radius: [42, 42, 52], damage: 20 },
    cryoField: { radius: [135, 185, 205], slow: [0.72, 0.64, 0.58], damageTaken: [1, 1, 1.25] },
    /** 덫: sec 초 동안 radius 안의 적을 pull 속도로 모은 뒤 burst 반경으로 터진다 */
    gravityWell: { cooldown: 9, count: [1, 1, 2], radius: [130, 175, 185], range: 380, sec: 2, pull: 130, burst: [75, 85, 95], damage: 28 },
    /** 합동 사격: 돌격병·신병은 눈앞 폭발, 중화기병은 큰 포탄, 저격수는 가는 광선, 의무병은 번개 */
    jointFire: { cooldown: [5, 4, 3], damage: [14, 14, 22], blast: 58, shell: 85, reach: 190, beam: 480, beamWidth: 10, jumps: 4 },
    /** 장비 대기 시간이 1초에 이만큼 더 찬다 */
    gearCycle: { extra: [0.35, 0.65, 0.9], surgeSec: 4, surgeRate: 0.35 },
  },
  /** 조합: 두 전술이 모두 이 단계 이상이면 켜진다 */
  comboRank: 2,
  combos: {
    prism: { cooldownMul: 0.5 },
    stormDrone: { cooldown: 1.6, jumps: 4, damage: 12 },
    saturation: { extra: 3 },
    firestorm: { sec: 2.4, tick: 0.4, damage: 7 },
    absoluteZero: { burstMul: 2 },
    drillLine: { cooldownMul: 0.6 },
  },
};
