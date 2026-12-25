// 공중전 적 데이터: 외계 요격정, 모선(탐지된 큰 비행체) 등급별 구성, 모선 탄막 패턴, 런 공통 수치.
// 설계: docs/design/04-strategy-layer.md 4.4·4.5·4.8, 결정 41(모선 격추가 목표). 모든 명칭과 수치는 [잠정]이다.
// 외계 비행체 이름·외형은 자체 제작이며 원작 비행체를 모사하지 않는다. 순수 데이터다.
import type { UfoClass } from '../squad/contract';

// ─── 외계 요격정 (4.5) ───

/**
 * - rusher 돌격정: 요격기를 향해 돌진, 접촉 피해. 선회가 느려 지나쳐 간다
 * - gunship 사격정: 거리를 두고 느린 탄을 쏜다 (조준 예고 후 발사)
 * - swarm 군집 드론: 작고 빠르다. 떼로 원형 포위
 * - shield 방패정: 정예. 모선 둘레를 돌며 보호막을 친다. 모두 잡아야 모선에 피해가 들어간다
 * - mine 기뢰: 제자리에 떠 있다가 근접하면 점화 후 폭발
 */
export type EscortKind = 'rusher' | 'gunship' | 'swarm' | 'shield' | 'mine';

export interface EscortDef {
  kind: EscortKind;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  contactDamage: number;
  /** 처치 전공 (귀환 후 파일럿 경험 계산, 결정 47) */
  xp: number;
  /** 선회 속도(rad/s). 돌격정은 낮아서 지나쳐 간다 */
  turnRate: number;
  /** 사격정: 유지 거리, 발사 간격, 조준 예고, 탄 */
  keepDistance?: number;
  fireInterval?: number;
  aimTime?: number;
  shotSpeed?: number;
  shotDamage?: number;
  shotRadius?: number;
  /** 기뢰: 감지 반경, 점화 시간, 폭발 반경·피해 */
  triggerRadius?: number;
  fuse?: number;
  blastRadius?: number;
  blastDamage?: number;
}

export const ESCORTS: Record<EscortKind, EscortDef> = {
  rusher: { kind: 'rusher', name: '돌격정', hp: 18, speed: 210, radius: 11, contactDamage: 8, xp: 1, turnRate: 2.2 },
  gunship: {
    kind: 'gunship',
    name: '사격정',
    hp: 42,
    speed: 150,
    radius: 13,
    contactDamage: 8,
    xp: 2,
    turnRate: 3,
    keepDistance: 330,
    fireInterval: 2.8,
    aimTime: 0.75,
    shotSpeed: 210,
    shotDamage: 8,
    shotRadius: 6,
  },
  swarm: { kind: 'swarm', name: '군집 드론', hp: 7, speed: 175, radius: 7, contactDamage: 4, xp: 1, turnRate: 5 },
  shield: { kind: 'shield', name: '방패정', hp: 110, speed: 120, radius: 17, contactDamage: 12, xp: 6, turnRate: 2 },
  mine: {
    kind: 'mine',
    name: '기뢰',
    hp: 30,
    speed: 0,
    radius: 10,
    contactDamage: 0,
    xp: 1,
    turnRate: 0,
    triggerRadius: 90,
    fuse: 0.6,
    blastRadius: 85,
    blastDamage: 20,
  },
};

// ─── 보스 탄막 패턴 ───

export type BossPatternId = 'line3' | 'fan5' | 'ring' | 'bigSlow' | 'spiral' | 'aimed' | 'rapid';

export interface BossPatternDef {
  id: BossPatternId;
  name: string;
  /** 예고 시간(초). 예고 중 방향을 고정하고 렌더러가 경고 표시를 그린다 */
  telegraph: number;
  /** 예고 뒤 발사가 이어지는 시간(초) */
  duration: number;
  /** 발사 횟수 (duration 동안 고르게) */
  volleys: number;
  /** 한 번에 나가는 탄 수 */
  shots: number;
  /** 한 번 발사의 퍼짐 각(도). 360 이면 원형 */
  spreadDeg: number;
  /** 발사마다 회전(도). 원형·나선 */
  spinDeg: number;
  /** locked: 예고 시작 때 조준 고정, track: 발사마다 다시 조준, none: 조준 없음(원형) */
  aim: 'locked' | 'track' | 'none';
  shotSpeed: number;
  shotRadius: number;
  damage: number;
}

export const BOSS_PATTERNS: Record<BossPatternId, BossPatternDef> = {
  line3: { id: 'line3', name: '직선 3연발', telegraph: 1.0, duration: 0.5, volleys: 3, shots: 1, spreadDeg: 0, spinDeg: 0, aim: 'locked', shotSpeed: 260, shotRadius: 7, damage: 8 },
  fan5: { id: 'fan5', name: '부채꼴 5발', telegraph: 0.9, duration: 0, volleys: 1, shots: 5, spreadDeg: 60, spinDeg: 0, aim: 'locked', shotSpeed: 230, shotRadius: 7, damage: 7 },
  ring: { id: 'ring', name: '회전 원형 탄', telegraph: 1.0, duration: 0.9, volleys: 3, shots: 12, spreadDeg: 360, spinDeg: 11, aim: 'none', shotSpeed: 175, shotRadius: 7, damage: 8 },
  bigSlow: { id: 'bigSlow', name: '느린 대형 탄', telegraph: 1.1, duration: 0.8, volleys: 2, shots: 3, spreadDeg: 40, spinDeg: 0, aim: 'locked', shotSpeed: 140, shotRadius: 15, damage: 13 },
  spiral: { id: 'spiral', name: '나선', telegraph: 0.9, duration: 2.0, volleys: 16, shots: 3, spreadDeg: 360, spinDeg: 14, aim: 'none', shotSpeed: 200, shotRadius: 6, damage: 7 },
  aimed: { id: 'aimed', name: '조준탄', telegraph: 0.8, duration: 0.6, volleys: 3, shots: 1, spreadDeg: 0, spinDeg: 0, aim: 'track', shotSpeed: 320, shotRadius: 6, damage: 9 },
  rapid: { id: 'rapid', name: '직선 연사', telegraph: 1.1, duration: 1.0, volleys: 5, shots: 1, spreadDeg: 0, spinDeg: 0, aim: 'locked', shotSpeed: 260, shotRadius: 6, damage: 6 },
};

// ─── 모선(탐지된 큰 비행체) 등급별 구성 (4.5, 결정 41) ───
// 출격하면 처음부터 모선이 전장에 있다. 모선은 출격구에서 작은 비행체를 계속 내보내고,
// 포탑과 탄막으로 반격한다. 모선을 격추하면 승리, 교전 시간이 다 되면 이탈(실패)이다.

/** 출격구 발진: interval 초마다 group 대를 내보낸다 (모선 HP 가 줄수록 간격이 짧아진다) */
export interface LaunchDef {
  interval: number;
  group: [number, number];
  weights: Partial<Record<EscortKind, number>>;
}

/** 선체 포탑: 일정 간격으로 요격기를 조준해 짧게 연사한다. 부술 수 있다 (결정 56) */
export interface TurretDef {
  count: number;
  interval: number;
  /** 한 번에 쏘는 발 수 (0.12초 간격) */
  burst: number;
  shotSpeed: number;
  damage: number;
  range: number;
}

/** 유도 미사일 (결정 56, 04 문서 4.14.6): 경고 뒤 서로 다른 기체를 쫓는다 */
export interface UfoMissileDef {
  /** 한 번에 쏘는 수 (편대 기체 수만큼 더 쏜다) */
  count: number;
  interval: number;
  damage: number;
}

export interface UfoDef {
  id: UfoClass;
  name: string;
  /** 교전 시간(초). 다 되면 모선이 이탈한다 */
  timeSec: number;
  bossHp: number;
  bossRadius: number;
  /** 모선이 받는 피해 감소 비율 */
  bossDamageReduction: number;
  /** 모선 기동 배율 (지휘함은 매우 빠름) */
  bossAgility: number;
  /** 출격 직후 전개하는 방패정 수 (모두 잡아야 모선에 피해가 들어간다) */
  shieldCraft: number;
  /** 페이즈가 바뀔 때 방패정을 다시 전개하는가 */
  shieldRedeploy: boolean;
  /** 페이즈별 탄막 패턴 목록 (길이 = 페이즈 수, HP 구간을 똑같이 나눈다) */
  phases: BossPatternId[][];
  /** 패턴 사이 쉬는 시간(초), 페이즈가 오를 때마다 15% 줄어든다 */
  patternGap: number;
  /** 출격구 수 (선체 둘레에 고르게) */
  hangars: number;
  launch: LaunchDef;
  turrets: TurretDef;
  /** 유도 미사일 (없으면 쏘지 않는다) */
  missiles?: UfoMissileDef;
  /** 군집 드론 떼·사격정 편대·기뢰 살포 시점 (교전 진행도 = max(모선 손상, 경과 시간 비율)) */
  swarms: number[];
  formations: number[];
  mineFields: number[];
  /** 작은 비행체 전공 배율 (귀환 후 파일럿 경험 계산, 결정 47. 런 안 레벨업은 없다) */
  xpScale: number;
}

const NO_TURRETS: TurretDef = { count: 0, interval: 99, burst: 0, shotSpeed: 0, damage: 0, range: 0 };

export const UFOS: Record<UfoClass, UfoDef> = {
  scoutSmall: {
    id: 'scoutSmall',
    name: '소형 정찰선',
    timeSec: 60,
    // 결정 47에서 760. 미사일 칸이 따로 생겨 화력이 늘어난 만큼 올렸다 (결정 56) [잠정]
    bossHp: 1400,
    bossRadius: 34,
    bossDamageReduction: 0,
    bossAgility: 1,
    shieldCraft: 0,
    shieldRedeploy: false,
    phases: [['line3']],
    // 결정 71 [잠정]: 첫 요격은 확실히 여유 있게 (2.0 → 2.8초, 발진 2.6 → 3.4초)
    patternGap: 2.8,
    hangars: 2,
    launch: { interval: 3.4, group: [2, 3], weights: { rusher: 1 } },
    turrets: NO_TURRETS,
    swarms: [0.5],
    formations: [],
    mineFields: [],
    xpScale: 1,
  },
  scoutLarge: {
    id: 'scoutLarge',
    name: '대형 정찰선',
    timeSec: 75,
    // 결정 47에서 1250, 결정 56 재조정 [잠정]
    bossHp: 3100,
    bossRadius: 40,
    bossDamageReduction: 0,
    bossAgility: 1,
    shieldCraft: 0,
    shieldRedeploy: false,
    phases: [['fan5', 'line3']],
    // 결정 71 [잠정]: 초반 등급이라 여유 있게
    patternGap: 2.5,
    hangars: 2,
    launch: { interval: 3.0, group: [2, 4], weights: { rusher: 3, gunship: 1 } },
    turrets: { count: 2, interval: 4, burst: 2, shotSpeed: 260, damage: 6, range: 620 },
    swarms: [0.4],
    formations: [0.65],
    mineFields: [],
    xpScale: 0.9,
  },
  abductor: {
    id: 'abductor',
    name: '포획선',
    timeSec: 90,
    bossHp: 5800,
    bossRadius: 46,
    bossDamageReduction: 0,
    bossAgility: 0.9,
    shieldCraft: 2,
    shieldRedeploy: false,
    phases: [['ring', 'fan5']],
    patternGap: 2.1,
    hangars: 3,
    launch: { interval: 2.7, group: [3, 4], weights: { rusher: 3, gunship: 1 } },
    turrets: { count: 2, interval: 3, burst: 2, shotSpeed: 300, damage: 6, range: 620 },
    swarms: [0.3, 0.7],
    formations: [0.55],
    mineFields: [],
    xpScale: 0.85,
  },
  transport: {
    id: 'transport',
    name: '수송선',
    timeSec: 100,
    bossHp: 6200,
    bossRadius: 52,
    bossDamageReduction: 0.3,
    bossAgility: 0.6,
    shieldCraft: 0,
    shieldRedeploy: false,
    phases: [['bigSlow']],
    patternGap: 2.1,
    hangars: 4,
    // 결정 71 [잠정]: 기본 기체로 만나는 첫 중반 등급이라 발진을 늦춘다 (실수 0.4 봇이 전투함보다 어려웠다)
    launch: { interval: 2.9, group: [3, 5], weights: { gunship: 2, rusher: 1 } },
    turrets: { count: 3, interval: 3, burst: 2, shotSpeed: 280, damage: 6, range: 620 },
    missiles: { count: 1, interval: 10, damage: 13 },
    swarms: [0.6],
    formations: [0.3, 0.65],
    mineFields: [],
    xpScale: 0.8,
  },
  warship: {
    id: 'warship',
    name: '전투함',
    timeSec: 120,
    bossHp: 10000,
    bossRadius: 56,
    bossDamageReduction: 0.1,
    bossAgility: 0.9,
    shieldCraft: 3,
    shieldRedeploy: false,
    phases: [
      ['spiral', 'aimed'],
      ['spiral', 'aimed', 'ring'],
    ],
    patternGap: 1.7,
    hangars: 4,
    launch: { interval: 2.4, group: [3, 5], weights: { rusher: 3, gunship: 2, mine: 0.3 } },
    turrets: { count: 4, interval: 2.8, burst: 3, shotSpeed: 320, damage: 8, range: 650 },
    missiles: { count: 1, interval: 9, damage: 16 },
    swarms: [0.3, 0.6, 0.85],
    formations: [0.45, 0.8],
    mineFields: [0.5],
    xpScale: 0.7,
  },
  command: {
    id: 'command',
    name: '지휘함',
    // 결정 71 [잠정]: 150 → 170초. 1기·2기가 시간 초과로 지는 일이 잦았다 (모선 HP는 그대로)
    timeSec: 170,
    bossHp: 16000,
    bossRadius: 60,
    bossDamageReduction: 0.15,
    bossAgility: 1.8,
    shieldCraft: 3,
    shieldRedeploy: true,
    phases: [
      ['fan5', 'aimed'],
      ['spiral', 'ring', 'aimed'],
      ['spiral', 'aimed', 'bigSlow', 'ring'],
    ],
    patternGap: 1.6,
    hangars: 6,
    launch: { interval: 2.2, group: [3, 5], weights: { rusher: 3, gunship: 2.5, mine: 0.4 } },
    turrets: { count: 4, interval: 2.6, burst: 3, shotSpeed: 340, damage: 9, range: 680 },
    missiles: { count: 2, interval: 10, damage: 16 },
    swarms: [0.25, 0.5, 0.75, 0.9],
    formations: [0.35, 0.6, 0.85],
    mineFields: [0.4, 0.7],
    xpScale: 0.6,
  },
  hunter: {
    id: 'hunter',
    name: '위성 사냥선',
    timeSec: 60,
    bossHp: 2700,
    bossRadius: 36,
    bossDamageReduction: 0,
    bossAgility: 1.4,
    shieldCraft: 0,
    shieldRedeploy: false,
    phases: [['rapid']],
    // 결정 71 [잠정]: 초반에 나오므로 여유 있게
    patternGap: 2.2,
    hangars: 2,
    launch: { interval: 2.8, group: [2, 4], weights: { rusher: 2, swarm: 1 } },
    turrets: { count: 2, interval: 3.2, burst: 2, shotSpeed: 300, damage: 5, range: 640 },
    missiles: { count: 1, interval: 10, damage: 11 },
    swarms: [0.45, 0.8],
    formations: [],
    mineFields: [],
    xpScale: 0.95,
  },
};

export const UFO_ORDER: UfoClass[] = ['scoutSmall', 'scoutLarge', 'abductor', 'transport', 'warship', 'command', 'hunter'];

// ─── 모선 부위와 적 미사일 (결정 56, 04 문서 4.14.5·4.14.6) ───

/** 모선 부위 [잠정]: 포탑·출격구는 부술 수 있다. 부위 HP = base + 모선 기본 HP × frac */
export const BOSS_PARTS = {
  turret: { base: 60, frac: 0.02, radius: 11 },
  hangar: { base: 90, frac: 0.03, radius: 13 },
  /** 부위를 겨눈 탄이 본체에도 주는 피해 비율, 본체를 맞힌 탄이 가까운 부위에도 주는 피해 비율 */
  coreFrac: 0.5,
  strayFrac: 0.5,
  /** 부위가 부서지면 유폭으로 모선이 잃는 최대 HP 비율 */
  blastFrac: 0.025,
  /** 출격구가 모두 살아 있을 때 대비, 하나만 남았을 때의 발진 빈도 */
  launchFloor: 0.45,
} as const;

/** 적 유도 미사일 [잠정]. 요격기보다 느리게 돌고 수명이 있어 급선회로 뿌리칠 수 있다 */
export const ENEMY_MISSILE = {
  warn: 1.2,
  speed: 270,
  turnRate: 1.6,
  life: 5.5,
  hp: 10,
  radius: 7,
  first: 7,
  max: 12,
} as const;

// ─── 런 공통 수치 ───

export const AIR_RUN = {
  fixedDt: 1 / 60,
  viewWidth: 1280,
  viewHeight: 720,
  /** 동시 개체 상한 (성능, docs/architecture/04) */
  maxEscorts: 160,
  maxPlayerShots: 400,
  maxEnemyShots: 500,
  /** 화면 대각선 반 + 이 거리 밖 적은 정리 (기뢰 제외) */
  despawnDistance: 1400,
  /** 군집 드론 떼 크기 */
  swarmSize: [16, 26] as [number, number],
  /** 사격정 편대 크기 */
  formationSize: 4,
  mineFieldSize: 7,
  /** 피격 후 무적(초) */
  craftInvuln: 0.5,
  /** 무입력 시 표류 속도 (최고 속도 대비) */
  driftFrac: 0.08,
  /** 내구 경고 기준 */
  hullWarningFrac: 0.25,
  /** 모선 출현 위치 (요격기 기준 위쪽 거리) */
  bossStartDistance: 520,
  /** 모선이 요격기 주위를 도는 거리와 흔들림 폭 */
  bossOrbitDistance: 340,
  bossOrbitSwing: 70,
  /** 모선 이동 속도 상한 (요격기보다 느려 따라잡을 수 있다) */
  bossSpeed: 170,
  /** 출격구 발진 예고(초): 출격구가 열리고 빛난 뒤 비행체가 나온다 */
  launchTelegraph: 0.9,
  /** 모선 HP 가 줄수록 발진 간격 단축: 간격 / (1 + launchRamp × 손상 비율) */
  launchRamp: 1.2,
  /** 위협 단계 경계 (모선 HP 비율): 교전 → 격화 → 최후 */
  stageAt: [0.66, 0.33] as [number, number],
  /** 첫 발진·첫 탄막까지 여유(초) */
  firstLaunchAt: 1.6,
  firstPatternAt: 3.0,
  /** 방패정 전개 시각(초) */
  shieldDeployAt: 0.6,
  /** 접촉 시간이 끝난 뒤 이탈 연출 시간 */
  bossEscapeTime: 2.5,
  /** 격추 연출 시간 (그 뒤 런 종료) */
  /** 격추 → 추락 연출 시간(초): 기울어짐·연기·고도 하강·지면 충돌 (결정 48) [잠정]. 공중 폭파도 같은 시간을 쓴다. 건너뛸 수 있다 */
  bossDeathTime: 3.8,
  /** 요격기 격추 연출 시간 */
  craftLostTime: 1.2,
  /** 방패정이 모선 주위를 도는 반경 (모선 반지름에 더한다) */
  shieldOrbit: 50,
  /** 추락지 회수 미션 대응 시한(시간) */
  crashExpiresHours: 48,
  /** 잔해 회수 미션 대응 시한(시간) [잠정]: 공중 폭파로 생긴다. 넓게 흩어져 놈들도 거두는 데 오래 걸린다 */
  debrisExpiresHours: 72,
  /** 외계 진척 단계당 증가율 */
  stageScale: { hp: 0.12, shotSpeed: 0.05, spawnRate: 0.08 },
} as const;
