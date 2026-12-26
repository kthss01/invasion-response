// 뱀서 전환 데이터 (docs/design/19-modern-squad-combat.md 5절, 결정 79·100·113): 지원 화기 11종, 강화 8종, 진화 11개, 분대 레벨, 많은 적.
// 이름과 수치는 모두 [잠정]이다. 규칙은 src/simulation/shift.ts(레벨·조각·고르기), shiftTactics.ts(지원 화기), shiftHorde.ts(많은 적)에 있다.
// "전술"은 지원 화기와 강화를 함께 부르는 말이다. 맵에서 줍는 물건은 fieldSupply.ts 에 있다.

/** 저절로 나가는 무기. ID 는 분대 특기(squadSpecialties.ts)가 쓰던 이름을 그대로 두어 지금의 모습과 다른 것이 있다 (19 문서 5.1절의 표) */
export const SUPPORT_IDS = ['barrage', 'seekers', 'escortDrone', 'mineTrail', 'flameRing', 'lanceBeam', 'arcBolt', 'cryoField', 'shockwave', 'gravityWell', 'jointFire'] as const;
/** 분대를 세게 하는 강화 */
export const BOOST_IDS = ['pierce', 'fireRate', 'mobility', 'recovery', 'rapidReload', 'chainBlast', 'gearCycle', 'fieldAid'] as const;

export type SupportId = (typeof SUPPORT_IDS)[number];
export type BoostId = (typeof BOOST_IDS)[number];
/** 전술 ID. 저장하지 않는다 (전투가 끝나면 사라진다) */
export type TacticId = SupportId | BoostId;
export type TacticKind = 'support' | 'boost';

export const TACTIC_IDS: readonly TacticId[] = [...SUPPORT_IDS, ...BOOST_IDS];

export function tacticKind(id: TacticId): TacticKind {
  return (SUPPORT_IDS as readonly TacticId[]).includes(id) ? 'support' : 'boost';
}

/** 화면에 쓰는 종류 이름 */
export const KIND_NAMES: Record<TacticKind, string> = { support: '지원 화기', boost: '강화' };

/** 전술 단계 상한 */
export const TACTIC_MAX_RANK = 3;

/** 한 전투에서 가질 수 있는 수: 지원 화기와 강화가 저마다 이만큼. 다 차면 가진 것의 단계만 고른다 [잠정] */
export const TACTIC_SLOTS = 6;

export interface TacticInfo {
  name: string;
  /** 단계별 한 줄 설명 (0번 = 1단계). 고르는 카드에는 고르면 얻을 단계의 줄을 쓴다 */
  ranks: readonly [string, string, string];
  /** 스스로 넓은 곳을 쓸어버리는 지원 화기인가. 첫 고르기에는 이런 것이 적어도 하나 나온다 */
  sweep?: true;
}

/** 이름과 설명 [잠정] */
export const TACTICS: Record<TacticId, TacticInfo> = {
  barrage: { name: '박격포 사격', ranks: ['적이 몰린 곳에 포탄 셋이 떨어진다', '포탄이 다섯으로 는다', '포탄이 여덟으로 는다'], sweep: true },
  seekers: { name: '유도 미사일', ranks: ['미사일 셋이 흩어져 적을 쫓는다', '미사일이 다섯으로 는다', '미사일이 아홉으로 는다'], sweep: true },
  escortDrone: { name: '무장 드론', ranks: ['드론 하나가 분대를 돌며 기총을 쏜다', '드론이 둘로 는다', '드론이 셋으로 는다'] },
  mineTrail: { name: '산포 지뢰', ranks: ['지나온 길에 지뢰를 남긴다', '더 자주, 더 많이 남긴다', '폭발이 크게 넓어진다'], sweep: true },
  flameRing: { name: '소이탄', ranks: ['적이 몰린 자리를 몇 초 동안 불태운다', '두 곳을 불태운다', '세 곳을 더 오래 불태운다'], sweep: true },
  lanceBeam: { name: '지향성 폭약', ranks: ['적이 많은 쪽으로 파편을 부채꼴로 퍼붓는다', '부채꼴이 넓어진다', '등 뒤로도 함께 퍼붓는다'], sweep: true },
  arcBolt: { name: '기총 소사', ranks: ['공격기가 지나가며 긴 띠를 훑는다', '띠가 굵어진다', '두 줄을 나란히 훑는다'], sweep: true },
  cryoField: { name: '최루 연막', ranks: ['구름 속의 적이 느려지고 더 다친다', '두 곳에 깐다', '세 곳에 더 짙게 깐다'] },
  shockwave: { name: '충격 수류탄', ranks: ['둘레에서 터져 적을 밀어낸다', '밀어내는 범위가 넓어진다', '밀린 적이 잠깐 멈춘다'] },
  gravityWell: { name: '미끼 신호기', ranks: ['적을 한곳에 불러 모은 뒤 터진다', '더 멀리서 불러 모은다', '두 곳에 던진다'], sweep: true },
  jointFire: { name: '저격 지원', ranks: ['저격반이 가장 튼튼한 적을 한 발로 끊는다', '한 번에 둘을 끊는다', '한 번에 셋을 끊는다'] },
  pierce: { name: '철갑탄', ranks: ['공격력 +8%. 총탄이 적 하나를 더 뚫는다', '공격력 +16%. 총탄이 적 둘을 더 뚫는다', '공격력 +25%. 총탄이 적 셋을 더 뚫는다'] },
  fireRate: { name: '고속 노리쇠', ranks: ['총을 10% 빠르게 쏜다', '총을 20% 빠르게 쏜다', '총을 30% 빠르게 쏜다'] },
  mobility: { name: '경량 군장', ranks: ['분대가 8% 빨라진다', '분대가 16% 빨라진다', '분대가 25% 빨라진다'] },
  recovery: { name: '회수 장비', ranks: ['조각과 물건을 40% 멀리서 끌어온다', '조각과 물건을 90% 멀리서 끌어온다', '조각과 물건을 160% 멀리서 끌어온다'] },
  rapidReload: { name: '대용량 탄창', ranks: ['탄창 +20%, 장전 시간 −20%', '탄창 +40%, 장전 시간 −32%', '탄창 +60%, 장전 시간 −45%. 장전 뒤 잠깐 빠르게 쏜다'] },
  chainBlast: { name: '고폭 장약', ranks: ['지원 화기의 폭발이 15% 넓어진다', '지원 화기의 폭발이 30% 넓어진다', '지원 화기의 폭발이 50% 넓어진다'] },
  gearCycle: { name: '화력 통제망', ranks: ['지원 화기가 12% 자주 나가고 장비도 빨리 찬다', '지원 화기가 24% 자주 나가고 장비도 빨리 찬다', '지원 화기가 36% 자주 나가고 장비도 빨리 찬다'] },
  fieldAid: { name: '방탄판', ranks: ['받는 피해 −5%. 분대 레벨이 오를 때 회복한다', '받는 피해 −11%. 더 많이 회복한다', '받는 피해 −18%. 쓰러진 대원의 출혈도 느려진다'] },
};

/** 진화 ID. 지원 화기가 최고 단계이고 짝 강화를 가지면 저절로 바뀐다 */
export type ComboId = 'saturation' | 'swarm' | 'stormDrone' | 'minefield' | 'firestorm' | 'prism' | 'crossStrafe' | 'absoluteZero' | 'bulwark' | 'decoy' | 'drillLine';

export interface ComboInfo {
  name: string;
  /** 바뀌는 지원 화기와 짝 강화 */
  pair: readonly [SupportId, BoostId];
  line: string;
}

/** 진화 [잠정]. 지원 화기마다 하나씩이다 */
export const COMBOS: Record<ComboId, ComboInfo> = {
  saturation: { name: '집중 포화', pair: ['barrage', 'chainBlast'], line: '포탄이 두 배로 늘어 화면을 뒤덮는다' },
  swarm: { name: '연속 발사대', pair: ['seekers', 'gearCycle'], line: '미사일을 끊임없이 쏜다' },
  stormDrone: { name: '건십 편대', pair: ['escortDrone', 'fireRate'], line: '드론의 탄이 맞은 자리에서 터진다' },
  minefield: { name: '연쇄 지뢰밭', pair: ['mineTrail', 'chainBlast'], line: '지뢰에 쓰러진 적이 다시 터진다' },
  firestorm: { name: '화염 저지선', pair: ['flameRing', 'mobility'], line: '분대가 지나온 길도 불탄다' },
  prism: { name: '전방위 폭약', pair: ['lanceBeam', 'pierce'], line: '파편이 사방을 모두 덮는다' },
  crossStrafe: { name: '편대 소사', pair: ['arcBolt', 'fireRate'], line: '여러 대가 십자로 훑는다' },
  absoluteZero: { name: '상시 연막', pair: ['cryoField', 'gearCycle'], line: '구름이 끊이지 않고 적이 자꾸 멈춘다' },
  bulwark: { name: '방호 폭압', pair: ['shockwave', 'fieldAid'], line: '터질 때 적의 탄까지 지운다' },
  decoy: { name: '대형 유인기', pair: ['gravityWell', 'recovery'], line: '훨씬 멀리서 모으고 두 배로 터진다' },
  drillLine: { name: '관통 저격', pair: ['jointFire', 'rapidReload'], line: '한 발이 줄지은 적을 모두 뚫는다' },
};
export const COMBO_IDS = Object.keys(COMBOS) as ComboId[];

/** 이 전술이 드는 진화 (지원 화기는 하나, 강화는 하나나 둘) */
export function combosOf(id: TacticId): ComboId[] {
  return COMBO_IDS.filter((c) => (COMBOS[c].pair as readonly TacticId[]).includes(id));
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
      { threat: 4, total: 5500, hpMul: 0.27, damageMul: 0.3 },
      { threat: 8, total: 12000, hpMul: 0.8, damageMul: 0.3 }, // 병과·총·본부 지원까지 합친 분대에 맞춤 (작업 일지 2026-12-26-modern-squad-merge)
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
      { threat: 6, horde: [0.9, 0.62, 0.4], other: [0.86, 0.52, 0.2] },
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
    /** 레벨당 자동 상승: 피해, 연사, 장전 시간 감소, 이동, 조각을 끌어당기는 거리. 나머지 몫은 고르는 강화로 옮겼다 (결정 113) */
    damage: 0.012,
    fireRate: 0.007,
    reload: 0.005,
    move: 0.002,
    magnet: 0.01,
    /** 보스에게는 레벨의 피해 상승이 이만큼만 든다. 레벨이 빨리 올라도 보스가 전보다 쉽게 녹지 않게 한다 */
    bossShare: 0.25,
    /** 자동 상승이 멈추는 레벨 */
    maxBoostLevel: 26,
    /** 이 레벨까지는 레벨마다, 그 뒤로는 tacticEvery 레벨마다 고른다 */
    everyUntil: 8,
    tacticEvery: 2,
    /** 고르는 창과 창 사이의 최소 시간(초). 그 사이에 밀린 고르기는 다음 창에서 이어서 한다 */
    pickGapSec: 12,
    choices: 3,
    /** 후보가 뽑히는 무게: 고르면 진화하는 것, 가진 것, 진화의 짝, 그 밖 */
    weight: { evolve: 6, owned: 3, partner: 2.5, fresh: 1 },
  },
  /** 수치 (배열은 단계 1~3). 지원 화기의 피해에는 분대의 평균 무기 단계 배율, 레벨 상승, 철갑탄을 곱한다 (장비가 좋을수록 세다) */
  tactics: {
    // ─── 지원 화기 ───
    /** 박격포: 떨어질 자리를 delay 초 전에 표시하고, 포탄마다 stagger 초씩 늦게 떨어진다 */
    barrage: { cooldown: 6.5, count: [3, 5, 8], radius: [75, 80, 92], damage: 22, range: 420, delay: 0.7, stagger: 0.09 },
    seekers: { cooldown: 4, count: [3, 5, 9], speed: 430, turn: 9, range: 480, life: 2.4, radius: [42, 42, 52], damage: 20 },
    /** 무장 드론: 드론마다 range 안의 가장 가까운 적에게 interval 초마다 한 발 */
    escortDrone: { count: [1, 2, 3], orbitRadius: 105, bladeRadius: 16, angularSpeed: 1.7, range: 250, interval: 0.15, damage: 9 },
    /** 지뢰: 앞서 놓은 자리에서 spacing 넘게 움직여야 다음 것을 놓는다. 가만히 서 있으면 늘지 않는다 */
    mineTrail: { interval: [1.4, 1, 0.75], max: [6, 9, 14], spacing: 60, arm: 0.6, trigger: 34, radius: [65, 72, 100], damage: 26 },
    /** 소이탄: delay 초 뒤 떨어져 sec 초 동안 탄다. tick 초마다 피해 */
    flameRing: { cooldown: 5.5, count: [1, 2, 3], radius: [82, 86, 96], sec: [4, 4, 5], delay: 0.55, range: 340, tick: 0.25, damage: 9 },
    /** 지향성 폭약: 반각 half(라디안), 길이 length. 맞은 적은 push 만큼 밀린다. 3단계는 앞뒤 두 방향 */
    lanceBeam: { cooldown: 4.2, length: 290, half: [0.42, 0.66, 0.66], fans: [1, 1, 2], damage: 32, push: 46 },
    /** 기총 소사: 적이 몰린 자리를 지나는 length 길이의 띠를 speed 로 훑는다. 줄 사이는 gap */
    arcBolt: { cooldown: [5.5, 5, 4.6], length: 980, width: [38, 56, 56], lines: [1, 1, 2], gap: 110, speed: 1500, range: 380, damage: 30 },
    /** 최루 연막: sec 초 남는 구름. 느려지는 정도 slow, 더 받는 피해 damageTaken, tick 초마다 약한 피해 */
    cryoField: { cooldown: 7, count: [1, 2, 3], radius: [105, 110, 118], sec: 5.5, range: 300, slow: [0.62, 0.56, 0.5], damageTaken: [1.1, 1.18, 1.3], tick: 0.5, damage: 4 },
    shockwave: { cooldown: 5, radius: [130, 190, 190], damage: 8, push: 70, stunSec: [0, 0, 0.8] },
    /** 미끼: sec 초 동안 radius 안의 적을 pull 속도로 모은 뒤 burst 반경으로 터진다 */
    gravityWell: { cooldown: 9, count: [1, 1, 2], radius: [130, 175, 185], range: 380, sec: 2, pull: 130, burst: [75, 85, 95], damage: 28 },
    /** 저격 지원: 분대에서 range 안의 체력이 가장 많은 적부터 한 발씩. 탄은 reach 밖에서 날아온다 */
    jointFire: { cooldown: [2.8, 2.6, 2.3], shots: [1, 2, 3], range: 560, reach: 760, damage: 60 },
    // ─── 강화 ───
    pierce: { damage: [0.08, 0.16, 0.25], extra: [1, 2, 3] },
    fireRate: { rate: [0.1, 0.2, 0.3] },
    mobility: { move: [0.08, 0.16, 0.25] },
    recovery: { magnet: [0.4, 0.9, 1.6] },
    rapidReload: { reloadMul: [0.8, 0.68, 0.55], magazine: [0.2, 0.4, 0.6], surgeSec: 3, surgeRate: [0, 0, 0.35] },
    chainBlast: { radius: [0.15, 0.3, 0.5] },
    /** extra: 소형 장비의 대기 시간이 1초에 이만큼 더 찬다 */
    gearCycle: { cooldownMul: [0.88, 0.76, 0.64], extra: [0.35, 0.65, 0.9] },
    fieldAid: { damageMul: [0.95, 0.89, 0.82], healFrac: [0.06, 0.1, 0.1], bleedMul: [1, 1, 0.5] },
  },
  /** 진화 수치. 지원 화기가 최고 단계이고 짝 강화가 boostRank 단계 이상이면 켜진다 */
  boostRank: 1,
  combos: {
    saturation: { countMul: 2, stagger: 0.06 },
    swarm: { interval: 0.28 },
    stormDrone: { radius: 40, damageMul: 0.8 },
    /** 지뢰에 쓰러진 적의 폭발. maxDepth 번까지 이어지고 한 틱에 maxPerTick 개만 터진다 */
    minefield: { radius: 72, damage: 14, maxDepth: 2, maxPerTick: 6 },
    /** 지나온 길: spacing 마다 radius 크기의 불을 sec 초 남긴다 */
    firestorm: { spacing: 52, radius: 46, sec: 3 },
    prism: { length: 320 },
    crossStrafe: { angles: 2 },
    absoluteZero: { cooldownMul: 0.7, secMul: 1.4, stunEvery: 1.4, stunSec: 0.5 },
    bulwark: { radiusMul: 1.25, damageMul: 3 },
    decoy: { radiusMul: 1.6, burstMul: 2 },
    drillLine: { width: 14 },
  },
};
