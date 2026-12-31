// 요격기 콘텐츠 데이터: 기체 등급, 주무장·미사일 부품, 보조 모듈, 편대 규칙, 파일럿 숙련 효과, 수리 규칙.
// 설계: docs/design/04-strategy-layer.md 4.6~4.9, 4.14(무장)·4.15(편대). 모든 명칭과 수치는 [잠정]이다.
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

// ─── 주무장 부품 (4.14) ───

/**
 * 발사 방식
 * - cone: 원뿔 고속 연사 (기관포). 가까울수록 세고 적 미사일을 요격한다
 * - beam: 관통 광선을 일정 시간 유지하며 틱마다 피해 (레이저)
 * - shell: 착탄 시 범위 폭발 (펄스)
 * - priority: 보스 우선 조준 직사탄 (교란포)
 * - lance: 충전 후 직선 관통 일격 (융합 창)
 */
export type AirFireMode = 'cone' | 'beam' | 'shell' | 'priority' | 'lance';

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
  /** 작은 비행체 피해 배율 (융합 창은 모선 전용이라 낮다) */
  escortMul?: number;
  /** 이 거리(wu) 안에서 맞히면 피해 배율 closeMul (기관포 근접 보너스) */
  closeRange?: number;
  closeMul?: number;
  /** 적 유도 미사일을 자동으로 요격한다 (기관포) */
  intercept?: boolean;
  /** 상위 요격기 전용 */
  advOnly?: boolean;
  /** 격납고·HUD 설명 */
  desc: string;
}

export const AIR_WEAPONS: Record<string, AirWeaponDef> = {
  'air-cannon': {
    id: 'air-cannon',
    name: '연속 기관포',
    tier: 'conventional',
    mode: 'cone',
    damage: 5,
    // 쌍열 포신 [잠정]: 런 안 카드(포신 추가)가 없어진 뒤 모선 상대 화력 보전 (결정 47)
    count: 2,
    interval: 0.12,
    range: 260,
    shotSpeed: 900,
    shotRadius: 3,
    spreadDeg: 15,
    frontDeg: 70,
    closeRange: 150,
    closeMul: 1.4,
    intercept: true,
    desc: '회전 포탑 쌍열 고속 연사. 사거리가 짧지만 150 안에서는 피해 +40%, 날아오는 적 미사일을 스스로 요격한다.',
  },
  'air-laser': {
    id: 'air-laser',
    name: '레이저 포',
    tier: 'laser',
    mode: 'beam',
    damage: 21,
    count: 1,
    interval: 1.0,
    range: 450,
    shotSpeed: 0,
    shotRadius: 0,
    beamTicks: 4,
    beamDuration: 0.4,
    beamWidth: 10,
    desc: '가장 가까운 적 쪽으로 관통 광선 0.4초. 줄지어 오는 웨이브에 강하다.',
  },
  'air-pulse': {
    id: 'air-pulse',
    name: '펄스 포',
    tier: 'pulse',
    mode: 'shell',
    damage: 62,
    count: 1,
    interval: 0.6,
    range: 650,
    shotSpeed: 520,
    shotRadius: 7,
    blastRadius: 55,
    desc: '장거리 고피해 탄. 착탄하면 주변이 함께 폭발한다.',
  },
  'air-disruptor': {
    id: 'air-disruptor',
    name: '전자 교란포',
    tier: 'pulse',
    mode: 'priority',
    damage: 58,
    count: 1,
    interval: 0.8,
    range: 450,
    shotSpeed: 600,
    shotRadius: 6,
    bossMul: 1.5,
    desc: '보스를 우선 조준한다. 이 무장으로 격추하면 추락지 자원이 모두 보존된다.',
  },
  'air-lance': {
    id: 'air-lance',
    name: '융합 창',
    tier: 'special',
    mode: 'lance',
    damage: 500,
    count: 1,
    interval: 3.5,
    range: 800,
    shotSpeed: 1400,
    shotRadius: 9,
    pierce: true,
    advOnly: true,
    escortMul: 0.1,
    desc: '충전 후 직선 관통 일격. 모선 전용이라 작은 비행체에는 약하다. 상위 요격기 전용.',
  },
};

/** 기본 지급 주무장 (제작·재고 없이 언제나 달 수 있다) */
export const DEFAULT_AIR_WEAPON = 'air-cannon';

// ─── 미사일 부품 (4.14.4) ───

/**
 * 표적 배분 방식
 * - spread: 서로 다른 작은 비행체에 남은 HP 만큼만 나눠 쏜다 (소형 다연장)
 * - hard: 방패정 → 모선 부위 → 모선 → 사격정 (중형)
 * - heavy: 보호막이 꺼진 모선이나 가장 많이 모인 곳 (대형)
 */
export type AirMissileMode = 'spread' | 'hard' | 'heavy';

export interface AirMissileDef {
  id: string;
  name: string;
  tier: WeaponTier | 'special';
  mode: AirMissileMode;
  damage: number;
  /** 한 번에 쏘는 발 수 */
  count: number;
  /** 재장전(초). 발사 뒤 다시 고정을 시작할 때까지 */
  reload: number;
  /** 조준 고정에 걸리는 시간(초) */
  lockTime: number;
  range: number;
  /** 점화 뒤 최고 속도 */
  shotSpeed: number;
  shotRadius: number;
  turnRate: number;
  /** 착탄 폭발 반경 (0 = 표적만) */
  blastRadius: number;
  /** 모선 본체·부위 피해 배율 */
  bossMul: number;
  /** 플레이어가 직접 발사한다 (R). 동료 기체는 스스로 쏜다 */
  manual: boolean;
  desc: string;
}

export const AIR_MISSILES: Record<string, AirMissileDef> = {
  'air-missile-multi': {
    id: 'air-missile-multi',
    name: '소형 다연장 미사일',
    tier: 'conventional',
    mode: 'spread',
    damage: 14,
    count: 8,
    reload: 3.2,
    lockTime: 0.25,
    range: 420,
    shotSpeed: 620,
    shotRadius: 4,
    turnRate: 9,
    blastRadius: 0,
    bossMul: 0.5,
    manual: false,
    desc: '8발이 서로 다른 작은 비행체를 나눠 쫓는다. 모선에는 피해 절반.',
  },
  // 옛 '유도 미사일 포드'의 부품 ID 를 그대로 잇는다 (기존 저장 호환)
  'air-missile': {
    id: 'air-missile',
    name: '중형 유도 미사일',
    tier: 'conventional',
    mode: 'hard',
    damage: 60,
    count: 2,
    reload: 3.0,
    lockTime: 0.6,
    range: 650,
    shotSpeed: 540,
    shotRadius: 6,
    turnRate: 6.5,
    blastRadius: 0,
    bossMul: 1,
    manual: false,
    desc: '방패정 → 모선의 포탑·출격구 → 모선 순서로 2발. 단단한 표적을 부순다.',
  },
  'air-missile-heavy': {
    id: 'air-missile-heavy',
    name: '대형 대함 미사일',
    tier: 'laser',
    mode: 'heavy',
    damage: 260,
    count: 1,
    reload: 9,
    lockTime: 1.2,
    range: 750,
    shotSpeed: 420,
    shotRadius: 10,
    turnRate: 3.2,
    blastRadius: 110,
    bossMul: 1,
    manual: true,
    desc: '고정이 끝나면 R로 발사. 모선 본체나 뭉친 무리에 큰 폭발.',
  },
};

/** 마지막 일격이면 모선이 공중에서 부서지는 무기 [잠정]: 미사일 모두. 나머지(주무장)는 형체를 지킨 채 떨어뜨린다 (src/air/crash.ts fallKind) */
export const AIR_BREAKUP_WEAPONS: ReadonlySet<string> = new Set(Object.keys(AIR_MISSILES));

/**
 * 미사일이 아닌 무장으로 끝냈을 때 형체를 온전히 지킨 채 내려앉을 확률 [잠정] (19 문서 12.3절, 결정 120).
 * 전자 교란포는 계통을 끊어 떨어뜨리므로 더 잦다. 나머지는 추락한다. 캠페인의 첫 격추는 언제나 추락이다
 */
export const AIR_LANDING_CHANCE = { base: 0.25, weapons: { 'air-disruptor': 0.5 } as Readonly<Record<string, number>> } as const;

/** 기본 지급 미사일 */
export const DEFAULT_AIR_MISSILE = 'air-missile';

/** 미사일 비행 연출 겸 규칙 [잠정]: 옆으로 튀어나온 뒤 점화해 가속한다 */
export const AIR_MISSILE_FLIGHT = {
  /** 점화 전 튀어나오는 속도와 시간, 발마다 추가되는 점화 지연(초) */
  ejectSpeed: 150,
  ignite: 0.16,
  igniteStep: 0.04,
  /** 점화 직후 속도와 가속(wu/s²) */
  startSpeed: 180,
  accel: 1100,
  /** 표적을 잃었을 때 새 표적을 한 번 찾는 거리 */
  retargetRange: 280,
  /** 남은 HP 가 이 비율(한 발 피해 대비) 이하면 한 발을 더 보내지 않는다 */
  finishFrac: 0.35,
  /** 대형: 뭉친 무리로 보는 최소 수 (편대장 / 동료·자동) */
  clusterLead: 2,
  clusterAuto: 4,
  /** 고정 전에 발사 키를 누르면 이 시간 동안 기억한다(초) */
  fireBuffer: 1.5,
} as const;

/** 적 유도 미사일 회피용 유인탄 (4.14.6). 회피 기동을 하면 자동으로 나온다 */
export const AIR_FLARE = {
  max: 3,
  recharge: 9,
  /** 이 거리 안에서 나를 쫓는 미사일이 있을 때만 쓴다 */
  triggerRange: 300,
  life: 1.6,
} as const;

/**
 * 기체 기록 → 실제 장착 (기존 저장·옛 호출 호환).
 * - 주무장 칸에 미사일 부품이 있으면(옛 구조) 미사일 칸으로 옮기고 주무장은 기본 지급품을 단다
 * - missilePart 가 없으면(undefined) 기본 지급 미사일, null 이면 비운 것
 * - 모르는 부품·장착할 수 없는 부품은 기본 지급품으로 대신한다
 */
export function resolveLoadout(rec: Pick<InterceptorRecord, 'hullType' | 'weaponPart' | 'missilePart'>): { weaponPart: string; missilePart: string | null } {
  let weaponPart = rec.weaponPart;
  let missilePart = rec.missilePart;
  if (AIR_MISSILES[weaponPart]) {
    if (missilePart === undefined) missilePart = weaponPart;
    weaponPart = DEFAULT_AIR_WEAPON;
  }
  const w = AIR_WEAPONS[weaponPart];
  if (!w || (w.advOnly && rec.hullType !== 'interceptor-adv')) weaponPart = DEFAULT_AIR_WEAPON;
  if (missilePart === undefined || (missilePart !== null && !AIR_MISSILES[missilePart])) missilePart = DEFAULT_AIR_MISSILE;
  return { weaponPart, missilePart };
}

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
    desc: '6초 동안 모든 탄이 유도되고 피해 +20%. 출격당 2회.',
  },
  'mod-dodge': {
    id: 'mod-dodge',
    name: '회피 장치',
    kind: 'passive',
    rollCooldownMul: 0.65,
    rollCharges: 2,
    rollInvulnAdd: 0.25,
    desc: '회피 기동(Space) 2회 연속, 재사용 −35%, 무적 +0.25초.',
  },
  'mod-track': {
    id: 'mod-track',
    name: '추적 장치',
    kind: 'active',
    charges: 1,
    contactBonus: 10,
    desc: '모선 교전 시간 +10초. 출격당 1회.',
  },
  'mod-plating': {
    id: 'mod-plating',
    name: '장갑판',
    kind: 'passive',
    damageReduction: 0.15,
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

// ─── 파일럿 숙련 (결정 47) ───

/**
 * 파일럿 숙련이 공중전 능력치에 주는 효과 (숙련 1점당) [잠정].
 * 런 안 레벨업 카드(결정 41까지)를 대신한다. 숙련은 귀환 후 계급이 오를 때만 늘어난다(src/meta/pilots.ts).
 */
export const PILOT_SKILL_EFFECT = {
  /** 조준: 무장 피해 +4%, 수동 조준 보조 각 +1° */
  aimDamage: 0.04,
  aimAssistDeg: 1,
  /** 기동: 기동 +3, 회피 기동 재사용 −4% */
  maneuverAgility: 3,
  maneuverRoll: 0.04,
  /** 침착: 받는 피해 −2.5%, 회피 무적 +0.02초 */
  composureReduction: 0.025,
  composureInvuln: 0.02,
  /** 숙련 상한 */
  max: 10,
} as const;

// ─── 개량 공방 (05 5.2) ───

/**
 * 공중전 안에서 효과가 나는 개량 공방 과제 → 효과 [잠정]. 출격 입력 AirLaunch.foundry 로 넘어온다.
 * damageMul 은 편대 모든 기체의 주무장·미사일 피해에 곱한다.
 * 사격 통제(foundry:fire-control)·연속 기관포(foundry:autocannon)는 부품 제작 해금,
 * 격납고 정비 교범(foundry:air-repair)은 귀환 뒤 수리 기간이라 여기 없다.
 */
export const AIR_FOUNDRY_EFFECT: Readonly<Record<string, { damageMul: number }>> = {
  /** 요격기 무장 개량: 무장 피해 +15% */
  'foundry:interceptor-guns': { damageMul: 1.15 },
};

/** 켠 과제 목록 → 무장 피해 배율 (모르는 ID 는 무시, 같은 ID 두 번은 한 번) */
export function airFoundryDamageMul(ids: readonly string[] | undefined): number {
  let mul = 1;
  for (const id of new Set(ids ?? [])) mul *= AIR_FOUNDRY_EFFECT[id]?.damageMul ?? 1;
  return mul;
}

// ─── 편대 (4.15, 결정 56) ───

/** 편대 명령: 모선 집중 · 호위기 처리(기본) · 모여서 방어 */
export type WingOrder = 'focus' | 'escort' | 'guard';

export const WING_ORDERS: Record<WingOrder, { key: number; name: string; desc: string }> = {
  focus: { key: 1, name: '모선 집중', desc: '모선만 노린다. 모선 피해가 크지만 작은 비행체는 못 막는다' },
  escort: { key: 2, name: '호위기 처리', desc: '멀리까지 나가 작은 비행체를 잡는다. 모선 피해는 작다' },
  guard: { key: 3, name: '모여서 방어', desc: '앞을 막아서서 움직이는 편대장의 피해와 미사일을 막는다. 화력이 준다' },
};

export interface WingOrderFx {
  /** 동료의 모선·작은 비행체 피해 배율 */
  boss: number;
  escort: number;
  /** 곁에 붙은 동료 1기마다 편대장이 받는 피해 감소 비율 */
  cover: number;
  /** 동료 자신이 받는 피해 감소 비율 */
  armor: number;
  /** 회피에 쓰는 힘. 낮으면 피격을 무릅쓰고 자리를 지킨다 */
  dodge: number;
  /** 편대장에게서 이 거리 안의 작은 비행체를 쫓는다 (0 = 쫓지 않는다) */
  hunt: number;
  /** 동료가 기총으로 편대를 쫓는 적 미사일을 떨어뜨린다 */
  pointDefense: boolean;
}

/** 명령의 효과 [잠정]: 명령마다 얻는 것과 내주는 것이 다르다. 동료에게만 걸린다 */
export const WING_ORDER_FX: Record<WingOrder, WingOrderFx> = {
  focus: { boss: 1.3, escort: 0.5, cover: 0, armor: 0, dodge: 0.55, hunt: 0, pointDefense: false },
  escort: { boss: 1, escort: 1.6, cover: 0, armor: 0, dodge: 1, hunt: 480, pointDefense: true },
  guard: { boss: 0.6, escort: 0.8, cover: 0.4, armor: 0.5, dodge: 0.35, hunt: 0, pointDefense: false },
};

/** 명령 효과를 한 줄로 (HUD·안내용). 수치에서 만들어 규칙과 어긋나지 않는다 */
export function wingOrderEffect(order: WingOrder): string {
  const fx = WING_ORDER_FX[order];
  const pct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`;
  if (order === 'focus') return `모선 피해 ${pct(fx.boss - 1)} · 소형기 ${pct(fx.escort - 1)} · 잘 맞음`;
  if (order === 'escort') return `소형기 피해 ${pct(fx.escort - 1)} · 적 미사일 요격`;
  return `편대장 피해 1기당 ${pct(-fx.cover)} · 모선 피해 ${pct(fx.boss - 1)}`;
}

/** 편대 규칙 [잠정] */
export const AIR_WING = {
  /** 편대 최대 기체 수 (편대장 포함) */
  maxCraft: 3,
  /** 동료 기체 화력 배율 (편대장이 바뀌면 새 편대장은 1) */
  fireMul: 0.6,
  /** 동료 반응 지연(초): 이 간격으로만 판단을 바꾼다 */
  react: 0.25,
  /** 편대장이 격추돼 조종이 넘어갈 때 새 편대장의 무적(초) */
  successionInvuln: 1.2,
  /** 기체 1대가 늘 때마다: 모선 HP, 발진 수 */
  bossHpPer: 0.1,
  launchPer: 0.35,
  /** 대형: 명령별 옆 간격·뒤 간격 */
  formation: { focus: [130, -20], escort: [100, 55], guard: [58, 34] } as Record<WingOrder, [number, number]>,
  /** 편대장에게서 이 거리보다 멀어지지 않는다 */
  leash: { focus: 430, escort: 420, guard: 130 } as Record<WingOrder, number>,
  /** 모여서 방어: 이 거리 안에 붙은 동료만 편대장을 막아 준다 */
  coverRange: 190,
  /** 편대장이 이 속력보다 느리면 명령의 이득(피해 증가·막기·미사일 요격)이 없다 (가만히 서서 이기지 않게) */
  orderMinSpeed: 60,
  /** 편대장이 idleAfter 초 넘게 멈춰 있으면 동료 화력에 idleFireMul 을 더 곱한다. 움직이면 바로 돌아온다 */
  idleAfter: 2,
  idleFireMul: 0.1,
  /** 모여서 방어: 편대장에게서 모선 쪽으로 이만큼 앞, 이 각도(라디안)만큼 벌려 선다 */
  screen: { dist: 62, angle: 0.4 },
  /** 호위기 처리: 동료의 미사일 요격 기총 (사거리, 간격, 탄속). 한 발이 적 미사일 하나를 떨어뜨린다 */
  pointDefense: { range: 330, interval: 0.45, speed: 900 },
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
  weapon = DEFAULT_AIR_WEAPON,
  moduleParts: string[] = [],
  missile?: string | null,
): InterceptorRecord {
  const h = HULLS[hullType] ?? HULLS.interceptor;
  // 옛 호출처럼 주무장 자리에 미사일 부품을 주면 미사일 칸에 단다
  const { weaponPart, missilePart } = resolveLoadout({ hullType: h.id, weaponPart: weapon, missilePart: missile });
  return {
    id,
    name,
    hullType: h.id,
    hull: h.hullMax,
    hullMax: h.hullMax,
    speed: h.speed,
    agility: h.agility,
    weaponPart,
    missilePart,
    moduleParts: moduleParts.slice(0, h.moduleSlots),
    kills: 0,
    sorties: 0,
    status: 'ready',
    repairDays: 0,
  };
}
