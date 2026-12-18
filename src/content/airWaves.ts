// 공중전 적 데이터: 외계 요격정, 메인 우주선(보스) 등급별 런 구성, 보스 탄막 패턴, 런 공통 수치.
// 설계: docs/design/04-strategy-layer.md 4.4·4.5·4.8. 모든 명칭과 수치는 [잠정]이다.
// 외계 비행체 이름·외형은 자체 제작이며 원작 비행체를 모사하지 않는다. 순수 데이터다.
import type { UfoClass } from '../squad/contract';

// ─── 외계 요격정 (4.5) ───

/**
 * - rusher 돌격정: 요격기를 향해 돌진, 접촉 피해. 선회가 느려 지나쳐 간다
 * - gunship 사격정: 거리를 두고 느린 탄을 쏜다 (조준 예고 후 발사)
 * - swarm 군집 드론: 작고 빠르다. 떼로 원형 포위
 * - shield 방패정: 정예. 보스 단계에서 보스에 보호막을 친다. 모두 잡아야 보스에 피해가 들어간다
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
  /** 처치 시 떨어뜨리는 에너지 */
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
  rusher: { kind: 'rusher', name: '돌격정', hp: 18, speed: 210, radius: 11, contactDamage: 10, xp: 1, turnRate: 2.2 },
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
    fireInterval: 2.4,
    aimTime: 0.5,
    shotSpeed: 210,
    shotDamage: 8,
    shotRadius: 6,
  },
  swarm: { kind: 'swarm', name: '군집 드론', hp: 7, speed: 175, radius: 7, contactDamage: 5, xp: 1, turnRate: 5 },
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
  line3: { id: 'line3', name: '직선 3연발', telegraph: 0.7, duration: 0.4, volleys: 3, shots: 1, spreadDeg: 0, spinDeg: 0, aim: 'locked', shotSpeed: 330, shotRadius: 7, damage: 10 },
  fan5: { id: 'fan5', name: '부채꼴 5발', telegraph: 0.7, duration: 0, volleys: 1, shots: 5, spreadDeg: 60, spinDeg: 0, aim: 'locked', shotSpeed: 260, shotRadius: 7, damage: 9 },
  ring: { id: 'ring', name: '회전 원형 탄', telegraph: 0.8, duration: 0.9, volleys: 3, shots: 16, spreadDeg: 360, spinDeg: 11, aim: 'none', shotSpeed: 175, shotRadius: 7, damage: 8 },
  bigSlow: { id: 'bigSlow', name: '느린 대형 탄', telegraph: 0.9, duration: 0.8, volleys: 2, shots: 3, spreadDeg: 40, spinDeg: 0, aim: 'locked', shotSpeed: 140, shotRadius: 15, damage: 16 },
  spiral: { id: 'spiral', name: '나선', telegraph: 0.6, duration: 2.0, volleys: 20, shots: 3, spreadDeg: 360, spinDeg: 14, aim: 'none', shotSpeed: 200, shotRadius: 6, damage: 7 },
  aimed: { id: 'aimed', name: '조준탄', telegraph: 0.5, duration: 0.6, volleys: 3, shots: 1, spreadDeg: 0, spinDeg: 0, aim: 'track', shotSpeed: 380, shotRadius: 6, damage: 9 },
  rapid: { id: 'rapid', name: '직선 연사', telegraph: 0.6, duration: 1.2, volleys: 8, shots: 1, spreadDeg: 0, spinDeg: 0, aim: 'locked', shotSpeed: 360, shotRadius: 6, damage: 6 },
};

// ─── 메인 우주선 등급별 런 구성 (4.5) ───

export interface WaveSegment {
  /** 초당 생성 수 */
  rate: number;
  weights: Partial<Record<EscortKind, number>>;
}

export interface UfoDef {
  id: UfoClass;
  name: string;
  /** 전체 런 목표 길이(초). 접근·돌파 = runSec − contactSec */
  runSec: number;
  /** 보스 단계 접촉 시간(초) */
  contactSec: number;
  bossHp: number;
  bossRadius: number;
  /** 보스가 받는 피해 감소 비율 */
  bossDamageReduction: number;
  /** 보스 좌우 흔들림 속도 배율 (지휘함은 매우 빠름) */
  bossAgility: number;
  /** 보스 단계에 함께 나오는 방패정 수 */
  shieldCraft: number;
  /** 페이즈별 탄막 패턴 목록 (길이 = 페이즈 수, HP 구간을 똑같이 나눈다) */
  phases: BossPatternId[][];
  /** 패턴 사이 쉬는 시간(초), 페이즈가 오를 때마다 15% 줄어든다 */
  patternGap: number;
  approach: WaveSegment;
  breach: WaveSegment;
  /** 보스 단계의 호위 요격정 */
  bossEscorts: WaveSegment;
  /** 군집 드론 떼 등장 시점 (추격 거리 비율) */
  swarms: number[];
  /** 사격정 편대 등장 시점 (추격 거리 비율) */
  formations: number[];
  /** 기뢰 지대 등장 시점 (추격 거리 비율) */
  mineFields: number[];
  /** 에너지 배율 (긴 런은 낮춰 레벨업 횟수를 3~6회로 맞춘다) */
  xpScale: number;
}

export const UFOS: Record<UfoClass, UfoDef> = {
  scoutSmall: {
    id: 'scoutSmall',
    name: '소형 정찰선',
    runSec: 60,
    contactSec: 25,
    bossHp: 500,
    bossRadius: 34,
    bossDamageReduction: 0,
    bossAgility: 1,
    shieldCraft: 0,
    phases: [['line3']],
    patternGap: 1.6,
    approach: { rate: 1.1, weights: { rusher: 1 } },
    breach: { rate: 1.5, weights: { rusher: 1 } },
    bossEscorts: { rate: 0.45, weights: { rusher: 1 } },
    swarms: [0.55],
    formations: [],
    mineFields: [],
    xpScale: 1,
  },
  scoutLarge: {
    id: 'scoutLarge',
    name: '대형 정찰선',
    runSec: 80,
    contactSec: 30,
    bossHp: 900,
    bossRadius: 40,
    bossDamageReduction: 0,
    bossAgility: 1,
    shieldCraft: 0,
    phases: [['fan5', 'line3']],
    patternGap: 1.5,
    approach: { rate: 1.27, weights: { rusher: 3, gunship: 0.5 } },
    breach: { rate: 1.8, weights: { rusher: 3, gunship: 1 } },
    bossEscorts: { rate: 0.54, weights: { rusher: 2, gunship: 1 } },
    swarms: [0.5],
    formations: [0.7],
    mineFields: [],
    xpScale: 0.9,
  },
  abductor: {
    id: 'abductor',
    name: '포획선',
    runSec: 100,
    contactSec: 35,
    bossHp: 1500,
    bossRadius: 46,
    bossDamageReduction: 0,
    bossAgility: 0.9,
    shieldCraft: 2,
    phases: [['ring', 'fan5']],
    patternGap: 1.5,
    approach: { rate: 1.35, weights: { rusher: 3, gunship: 1 } },
    breach: { rate: 1.95, weights: { rusher: 3, gunship: 1.2, shield: 0.15 } },
    bossEscorts: { rate: 0.6, weights: { rusher: 2, gunship: 1 } },
    swarms: [0.35, 0.75],
    formations: [0.6],
    mineFields: [],
    xpScale: 0.8,
  },
  transport: {
    id: 'transport',
    name: '수송선',
    runSec: 110,
    contactSec: 40,
    bossHp: 2000,
    bossRadius: 52,
    bossDamageReduction: 0.3,
    bossAgility: 0.6,
    shieldCraft: 0,
    phases: [['bigSlow']],
    patternGap: 1.8,
    approach: { rate: 1.2, weights: { rusher: 2, gunship: 1.5 } },
    breach: { rate: 1.72, weights: { rusher: 2, gunship: 2, shield: 0.15 } },
    bossEscorts: { rate: 0.6, weights: { gunship: 2, rusher: 1 } },
    swarms: [0.6],
    formations: [0.3, 0.65],
    mineFields: [],
    xpScale: 0.75,
  },
  warship: {
    id: 'warship',
    name: '전투함',
    runSec: 140,
    contactSec: 45,
    bossHp: 2300,
    bossRadius: 56,
    bossDamageReduction: 0.1,
    bossAgility: 0.9,
    shieldCraft: 3,
    phases: [
      ['spiral', 'aimed'],
      ['spiral', 'aimed', 'ring'],
    ],
    patternGap: 1.4,
    approach: { rate: 1.5, weights: { rusher: 3, gunship: 1.5, mine: 0.3 } },
    breach: { rate: 2.1, weights: { rusher: 3, gunship: 2, shield: 0.25, mine: 0.4 } },
    bossEscorts: { rate: 0.72, weights: { rusher: 2, gunship: 1.5 } },
    swarms: [0.3, 0.6, 0.85],
    formations: [0.45, 0.8],
    mineFields: [0.5],
    xpScale: 0.65,
  },
  command: {
    id: 'command',
    name: '지휘함',
    runSec: 170,
    contactSec: 50,
    bossHp: 3600,
    bossRadius: 60,
    bossDamageReduction: 0.15,
    bossAgility: 1.8,
    shieldCraft: 3,
    phases: [
      ['fan5', 'aimed'],
      ['spiral', 'ring', 'aimed'],
      ['spiral', 'aimed', 'bigSlow', 'ring'],
    ],
    patternGap: 1.3,
    approach: { rate: 1.65, weights: { rusher: 3, gunship: 2, mine: 0.4, shield: 0.15 } },
    breach: { rate: 2.25, weights: { rusher: 3, gunship: 2.5, shield: 0.35, mine: 0.5 } },
    bossEscorts: { rate: 0.84, weights: { rusher: 2, gunship: 2 } },
    swarms: [0.25, 0.5, 0.75, 0.9],
    formations: [0.35, 0.6, 0.85],
    mineFields: [0.4, 0.7],
    xpScale: 0.55,
  },
  hunter: {
    id: 'hunter',
    name: '위성 사냥선',
    runSec: 70,
    contactSec: 25,
    bossHp: 700,
    bossRadius: 36,
    bossDamageReduction: 0,
    bossAgility: 1.4,
    shieldCraft: 0,
    phases: [['rapid']],
    patternGap: 1.3,
    approach: { rate: 1.35, weights: { rusher: 2, swarm: 0.6 } },
    breach: { rate: 1.8, weights: { rusher: 2, swarm: 1 } },
    bossEscorts: { rate: 0.54, weights: { rusher: 1, swarm: 1 } },
    swarms: [0.45, 0.8],
    formations: [],
    mineFields: [],
    xpScale: 0.95,
  },
};

export const UFO_ORDER: UfoClass[] = ['scoutSmall', 'scoutLarge', 'abductor', 'transport', 'warship', 'command', 'hunter'];

// ─── 런 공통 수치 ───

export const AIR_RUN = {
  fixedDt: 1 / 60,
  viewWidth: 1280,
  viewHeight: 720,
  /** 추격 거리 50%부터 돌파 단계 */
  breachAt: 0.5,
  /** 요격정 1기 처치마다 추격 거리 추가 (전체 접근 시간 대비 비율) */
  pursuitPerKill: 0.002,
  /** 레벨 n → n+1 에 필요한 에너지 = base + perLevel × n */
  xpBase: 1,
  xpPerLevel: 3,
  /** 기본 에너지 수집 반경 */
  magnetRadius: 160,
  gemSpeed: 520,
  /** 에너지가 사라지기까지(초) */
  gemLife: 14,
  /** 동시 개체 상한 (성능, docs/architecture/04) */
  maxEscorts: 160,
  maxPlayerShots: 400,
  maxEnemyShots: 500,
  maxGems: 300,
  /** 적은 화면 밖 이 거리에서 생성 */
  spawnMargin: 60,
  /** 화면 대각선 반 + 이 거리 밖 적은 정리 (기뢰 제외) */
  despawnDistance: 1400,
  /** 군집 드론 떼 크기 */
  swarmSize: [16, 30] as [number, number],
  swarmRadius: 520,
  /** 사격정 편대 크기 */
  formationSize: 4,
  mineFieldSize: 7,
  /** 피격 후 무적(초) */
  craftInvuln: 0.5,
  /** 무입력 시 표류 속도 (최고 속도 대비) */
  driftFrac: 0.22,
  /** 내구 경고 기준 */
  hullWarningFrac: 0.25,
  /** 보스 유지 위치 (요격기 기준 위쪽 거리)와 좌우 흔들림 폭 */
  bossHoldDistance: 300,
  bossSwayWidth: 230,
  bossSpeed: 260,
  /** 접촉 시간이 끝난 뒤 이탈 연출 시간 */
  bossEscapeTime: 2.5,
  /** 격추 연출 시간 (그 뒤 런 종료) */
  bossDeathTime: 1.6,
  /** 요격기 격추 연출 시간 */
  craftLostTime: 1.2,
  /** 방패정이 보스 주위를 도는 반경 */
  shieldOrbit: 90,
  /** 추락지 회수 미션 대응 시한(시간) */
  crashExpiresHours: 48,
  /** 외계 진척 단계당 증가율 */
  stageScale: { hp: 0.12, shotSpeed: 0.05, spawnRate: 0.08 },
} as const;
