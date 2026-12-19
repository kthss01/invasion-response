// 요격기 콘텐츠 데이터: 기체 등급, 무장 부품, 보조 모듈, 공중전 런 레벨업 카드, 수리 규칙.
// 설계: docs/design/04-strategy-layer.md 4.6~4.9. 모든 명칭과 수치는 [잠정]이다.
// 원작 기체·무장 이름은 쓰지 않는다. 순수 데이터이며 DOM·Canvas 를 사용하지 않는다.
import type { InterceptorRecord, InterceptorStatus, WeaponTier } from '../squad/contract';

// ─── 기체 등급 (4.6) ───

export interface HullDef {
  id: string;
  name: string;
  hullMax: number;
  /** 최고 속도 (wu/s) */
  speed: number;
  /** 기동 0~100: 가속·선회 */
  agility: number;
  /** 보조 모듈 칸 수 (무장 칸은 모두 1) */
  moduleSlots: number;
  /** 공중전 충돌 반지름 */
  radius: number;
}

export const HULLS: Record<string, HullDef> = {
  interceptor: { id: 'interceptor', name: '기본 요격기', hullMax: 100, speed: 300, agility: 55, moduleSlots: 1, radius: 12 },
  'interceptor-adv': { id: 'interceptor-adv', name: '상위 요격기', hullMax: 180, speed: 380, agility: 80, moduleSlots: 2, radius: 13 },
};

// ─── 무장 부품 (4.7) ───

/**
 * 발사 방식
 * - homing: 가장 가까운 적에게 유도탄 (미사일)
 * - cone: 정면 원뿔 고속 연사 (기관포). 정면 가까이에 적이 있을 때만 쏜다
 * - beam: 관통 광선을 일정 시간 유지하며 틱마다 피해 (레이저)
 * - shell: 착탄 시 범위 폭발 (펄스)
 * - priority: 보스 우선 조준 직사탄 (교란포)
 * - lance: 충전 후 직선 관통 일격 (융합 창)
 */
export type AirFireMode = 'homing' | 'cone' | 'beam' | 'shell' | 'priority' | 'lance';

export interface AirWeaponDef {
  id: string;
  name: string;
  /** 무기 단계 (지상 무기와 같은 재래식 → 레이저 → 펄스, 융합 창은 특수) */
  tier: WeaponTier | 'special';
  mode: AirFireMode;
  /** 한 발 피해 (beam 은 틱당 피해) */
  damage: number;
  /** 한 번 발사에 나가는 탄 수 */
  count: number;
  /** 발사 간격(초). lance 는 충전 시간 */
  interval: number;
  /** 사거리(wu): 이 안의 적만 조준한다 */
  range: number;
  shotSpeed: number;
  shotRadius: number;
  /** cone: 퍼짐 각(도) */
  spreadDeg?: number;
  /** cone: 결정 42 이전 기수 사격 각도(도). 지금은 회전 포탑이라 사격에 쓰지 않고 측정 도구만 참고한다 */
  frontDeg?: number;
  /** homing: 선회 속도(rad/s) */
  turnRate?: number;
  /** beam: 틱 수·지속 시간(초)·폭(wu) */
  beamTicks?: number;
  beamDuration?: number;
  beamWidth?: number;
  /** shell: 폭발 반경 */
  blastRadius?: number;
  /** priority: 보스 피해 배율 */
  bossMul?: number;
  /** 관통 (lance) */
  pierce?: boolean;
  /** 상위 요격기 전용 */
  advOnly?: boolean;
  /** 이 무장 전용 레벨업 카드 */
  card: { name: string; desc: string };
  /** 격납고·HUD 설명 */
  desc: string;
}

export const AIR_WEAPONS: Record<string, AirWeaponDef> = {
  'air-missile': {
    id: 'air-missile',
    name: '유도 미사일 포드',
    tier: 'conventional',
    mode: 'homing',
    damage: 30,
    count: 2,
    interval: 1.4,
    range: 600,
    shotSpeed: 430,
    shotRadius: 5,
    turnRate: 6.5,
    card: { name: '미사일 증설', desc: '한 번에 나가는 유도탄 +1발' },
    desc: '가장 가까운 적에게 유도탄 2발. 사거리가 길고 느리다.',
  },
  'air-cannon': {
    id: 'air-cannon',
    name: '연속 기관포',
    tier: 'conventional',
    mode: 'cone',
    damage: 5,
    count: 1,
    interval: 0.12,
    range: 260,
    shotSpeed: 900,
    shotRadius: 3,
    spreadDeg: 15,
    frontDeg: 70,
    card: { name: '총열 추가', desc: '확산 사격 +2줄' },
    desc: '회전 포탑에서 15° 원뿔로 고속 연사. 사거리가 짧아 가까이 붙어야 한다.',
  },
  'air-laser': {
    id: 'air-laser',
    name: '레이저 포',
    tier: 'laser',
    mode: 'beam',
    damage: 15,
    count: 1,
    interval: 1.0,
    range: 450,
    shotSpeed: 0,
    shotRadius: 0,
    beamTicks: 4,
    beamDuration: 0.4,
    beamWidth: 10,
    card: { name: '광선 유지', desc: '광선 지속 +30% (틱 수 증가)' },
    desc: '가장 가까운 적 쪽으로 관통 광선 0.4초. 줄지어 오는 웨이브에 강하다.',
  },
  'air-pulse': {
    id: 'air-pulse',
    name: '펄스 포',
    tier: 'pulse',
    mode: 'shell',
    damage: 70,
    count: 1,
    interval: 0.9,
    range: 650,
    shotSpeed: 520,
    shotRadius: 7,
    blastRadius: 40,
    card: { name: '플라스마 압축', desc: '폭발 반경 +30%' },
    desc: '장거리 고피해 탄. 착탄하면 주변이 함께 폭발한다.',
  },
  'air-disruptor': {
    id: 'air-disruptor',
    name: '전자 교란포',
    tier: 'pulse',
    mode: 'priority',
    damage: 45,
    count: 1,
    interval: 0.8,
    range: 450,
    shotSpeed: 600,
    shotRadius: 6,
    bossMul: 1.5,
    card: { name: '교란 주파수 조정', desc: '보스 피해 +15%' },
    desc: '보스를 우선 조준한다. 이 무장으로 격추하면 추락지 자원이 모두 보존된다.',
  },
  'air-lance': {
    id: 'air-lance',
    name: '융합 창',
    tier: 'special',
    mode: 'lance',
    damage: 400,
    count: 1,
    interval: 3.5,
    range: 800,
    shotSpeed: 1400,
    shotRadius: 9,
    pierce: true,
    advOnly: true,
    card: { name: '충전 가속', desc: '충전 시간 −15%' },
    desc: '충전 후 직선 관통 일격. 상위 요격기 전용.',
  },
};

// ─── 보조 모듈 (4.7) ───

export interface AirModuleDef {
  id: string;
  name: string;
  /** active: 키로 사용 (Space, Q 순서), passive: 상시 */
  kind: 'active' | 'passive';
  /** 출격당 사용 횟수 (active, 쿨다운 방식이면 없음) */
  charges?: number;
  /** 재사용 대기(초) (active, 횟수 방식이면 없음) */
  cooldown?: number;
  /** 효과 지속(초) */
  duration?: number;
  /** 모든 탄 유도 (조준 보정기) */
  homingAll?: boolean;
  /** 피해 배율 (조준 보정기 지속 중) */
  damageMul?: number;
  /** 회피 기동 강화 (회피 장치): 재사용 배율, 연속 사용 횟수, 무적 추가(초) */
  rollCooldownMul?: number;
  rollCharges?: number;
  rollInvulnAdd?: number;
  /** 보스 접촉 시간 추가(초) (추적 장치) */
  contactBonus?: number;
  /** 받는 피해 감소 비율 (장갑판) */
  damageReduction?: number;
  /** 최고 속도 배율, 기동 가산 (증강 추진기) */
  speedMul?: number;
  agilityAdd?: number;
  /** 무장 간격 배율 (사격 통제기) */
  intervalMul?: number;
  /** 이 모듈 전용 레벨업 카드 (없으면 카드 없음) */
  card?: { name: string; desc: string };
  desc: string;
}

export const AIR_MODULES: Record<string, AirModuleDef> = {
  'mod-aim': {
    id: 'mod-aim',
    name: '조준 보정기',
    kind: 'active',
    charges: 2,
    duration: 6,
    homingAll: true,
    damageMul: 1.2,
    card: { name: '보정기 예비 전지', desc: '조준 보정기 사용 +1회' },
    desc: '6초 동안 모든 탄이 유도되고 피해 +20%. 출격당 2회.',
  },
  'mod-dodge': {
    id: 'mod-dodge',
    name: '회피 장치',
    kind: 'passive',
    rollCooldownMul: 0.65,
    rollCharges: 2,
    rollInvulnAdd: 0.25,
    card: { name: '회피 회로 냉각', desc: '회피 기동 재사용 −15%' },
    desc: '회피 기동(Space) 2회 연속, 재사용 −35%, 무적 +0.25초.',
  },
  'mod-track': {
    id: 'mod-track',
    name: '추적 장치',
    kind: 'active',
    charges: 1,
    contactBonus: 10,
    card: { name: '추적 신호 증폭', desc: '추적 장치 접촉 시간 +5초' },
    desc: '모선 교전 시간 +10초. 출격당 1회.',
  },
  'mod-plating': {
    id: 'mod-plating',
    name: '장갑판',
    kind: 'passive',
    damageReduction: 0.15,
    card: { name: '장갑 보강', desc: '장갑판 피해 감소 +10%p' },
    desc: '받는 피해 −15%.',
  },
  'mod-thruster': {
    id: 'mod-thruster',
    name: '증강 추진기',
    kind: 'passive',
    speedMul: 1.12,
    agilityAdd: 10,
    desc: '최고 속도 +12%, 기동 +10.',
  },
  'mod-fcs': {
    id: 'mod-fcs',
    name: '사격 통제기',
    kind: 'passive',
    intervalMul: 0.85,
    desc: '무장 발사 간격 −15%.',
  },
};

// ─── 조종 (결정 42) ───

/**
 * 조종 수치 [잠정]. 비행 슈팅 게임의 관례를 따른다: 반응이 빠른 가감속(반대 방향 입력은 더 세게 꺾는다),
 * 짧은 무적 회피 기동(재사용 대기), 게이지를 쓰는 부스트, 마우스 조준과 조준 보조.
 */
export const AIR_CONTROL = {
  /** 가속 = 최고 속도 × (accelBase + 기동 / accelPerAgility) 초당 */
  accelBase: 2.6,
  accelPerAgility: 20,
  /** 입력이 현재 속도와 반대쪽이면 가속 배율 (빠른 방향 전환) */
  counterSteer: 1.8,
  /** 기수 선회(rad/s) = turnBase + 기동 / turnPerAgility */
  turnBase: 5,
  turnPerAgility: 12,
  /** 회피 기동: 시간, 속도 배율, 무적, 재사용 대기, 기본 연속 횟수 */
  rollTime: 0.2,
  rollSpeedMul: 2.6,
  rollInvuln: 0.35,
  rollCooldown: 2.6,
  rollCharges: 1,
  /** 부스트: 최고 속도·가속 배율, 게이지 소모·회복(초당), 회복 대기, 다시 켤 수 있는 최소 게이지 */
  boostMul: 1.55,
  boostAccelMul: 1.4,
  boostDrain: 0.45,
  boostRegen: 0.3,
  boostRegenDelay: 0.7,
  boostMin: 0.2,
  /** 수동 조준 보조: 조준 방향에서 이 각도 안의 대상을 잡는다(도) */
  aimAssistDeg: 14,
  /** 유도탄은 조준 방향에서 이 각도 안의 대상을 우선한다(도) */
  aimMissileDeg: 50,
} as const;

// ─── 런 안 레벨업 카드 (4.8) ───

export type AirCardId =
  | 'speed'
  | 'agility'
  | 'magnet'
  | 'repair'
  | 'firepower'
  | 'weapon'
  | 'mod-aim'
  | 'mod-dodge'
  | 'mod-track'
  | 'mod-plating'
  | 'rearGun'
  | 'orbitDrone'
  | 'chaff';

export interface AirCardDef {
  id: AirCardId;
  /** weapon·모듈 카드는 부품 데이터의 card 문구를 쓴다 */
  name: string;
  desc: string;
  maxLevel: number;
  /** 등장 조건: weapon = 항상(장착 무장 전용 문구), module = 해당 모듈 장착 시 */
  group: 'common' | 'weapon' | 'module' | 'secondary';
}

export const AIR_CARDS: Record<AirCardId, AirCardDef> = {
  speed: { id: 'speed', name: '추력 조정', desc: '최고 속도 +8%', maxLevel: 4, group: 'common' },
  agility: { id: 'agility', name: '선회 향상', desc: '기동 +8 (가속·선회)', maxLevel: 4, group: 'common' },
  magnet: { id: 'magnet', name: '수집 장치', desc: '에너지 수집 반경 +25%', maxLevel: 3, group: 'common' },
  repair: { id: 'repair', name: '긴급 수리', desc: '내구 25% 회복 (런당 2회)', maxLevel: 2, group: 'common' },
  firepower: { id: 'firepower', name: '화력 강화', desc: '무장 피해 +15%', maxLevel: 5, group: 'common' },
  weapon: { id: 'weapon', name: '(무장 전용)', desc: '', maxLevel: 4, group: 'weapon' },
  'mod-aim': { id: 'mod-aim', name: '(모듈 전용)', desc: '', maxLevel: 2, group: 'module' },
  'mod-dodge': { id: 'mod-dodge', name: '(모듈 전용)', desc: '', maxLevel: 2, group: 'module' },
  'mod-track': { id: 'mod-track', name: '(모듈 전용)', desc: '', maxLevel: 2, group: 'module' },
  'mod-plating': { id: 'mod-plating', name: '(모듈 전용)', desc: '', maxLevel: 2, group: 'module' },
  rearGun: { id: 'rearGun', name: '후방 기관총', desc: '뒤쪽 가까운 적을 자동 사격', maxLevel: 3, group: 'secondary' },
  orbitDrone: { id: 'orbitDrone', name: '궤도 드론', desc: '기체 주위를 도는 드론이 닿는 적에게 피해', maxLevel: 3, group: 'secondary' },
  chaff: { id: 'chaff', name: '채프', desc: '피격 시 주변 적 탄 제거 (재사용 대기)', maxLevel: 3, group: 'secondary' },
};

/** 보조 화기는 런당 서로 다른 종류 2개까지 */
export const AIR_MAX_SECONDARIES = 2;

/** 카드 수치 [잠정] */
export const AIR_CARD_VALUES = {
  speedPerLevel: 0.08,
  agilityPerLevel: 8,
  magnetPerLevel: 0.25,
  repairFrac: 0.25,
  firepowerPerLevel: 0.15,
  weapon: {
    missileExtra: 1, // 레벨당 유도탄 +1
    cannonLines: 2, // 레벨당 확산 +2줄
    laserDuration: 0.3, // 레벨당 지속(틱 수) +30%
    pulseBlast: 0.3, // 레벨당 폭발 반경 +30%
    disruptorBoss: 0.15, // 레벨당 보스 피해 +15%
    lanceCharge: 0.15, // 레벨당 충전 −15%
  },
  module: {
    aimCharges: 1,
    dodgeCooldown: 0.15, // 레벨당 회피 기동 재사용 −15%
    trackBonus: 5,
    platingReduction: 0.1,
  },
  rearGun: { damage: 8, interval: 0.45, range: 320, shotSpeed: 760, perLevelInterval: 0.2 },
  orbitDrone: { damage: 12, radius: 62, angularSpeed: 3.2, hitCooldown: 0.5, droneRadius: 8, perLevelDamage: 0.35 },
  chaff: { radius: 170, cooldown: 6, perLevelCooldown: 1.5 },
} as const;

// ─── 수리 규칙 (4.9) ───

/**
 * 귀환 후 정비 상태. 피해가 없으면 재무장 1일, 피해가 있으면 수리
 * max(1, ceil(7 × (hullMax − hull) / hullMax)) 일. 메타가 InterceptorRecord 에 반영한다.
 */
export function airRepairAfter(hullAfter: number, hullMax: number): { status: InterceptorStatus; days: number } {
  if (hullAfter >= hullMax) return { status: 'rearming', days: 1 };
  return { status: 'repairing', days: Math.max(1, Math.ceil((7 * (hullMax - Math.max(0, hullAfter))) / hullMax)) };
}

/** 기체 등급 기본값으로 요격기 기록을 만든다 (개발 미리보기·테스트용. 실제 생성은 메타가 편차를 준다) */
export function makeInterceptor(
  id: string,
  name: string,
  hullType = 'interceptor',
  weaponPart = 'air-missile',
  moduleParts: string[] = [],
): InterceptorRecord {
  const h = HULLS[hullType] ?? HULLS.interceptor;
  return {
    id,
    name,
    hullType: h.id,
    hull: h.hullMax,
    hullMax: h.hullMax,
    speed: h.speed,
    agility: h.agility,
    weaponPart,
    moduleParts: moduleParts.slice(0, h.moduleSlots),
    kills: 0,
    sorties: 0,
    status: 'ready',
    repairDays: 0,
  };
}
