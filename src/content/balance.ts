// 게임 밸런스 수치 데이터.
// 출처: docs/design/00-design-brief.md (DRAFT) 의 시드값.
// "[보충]" 표시는 기획 초안에 없어 Claude Code 가 잠정으로 정한 값이다 (docs/worklogs/2026-12-18-claude-dev.md 3절).
// 수치만 수정해서 HP, 속도, 공격 주기, 생성 시간표, 레벨 요구 XP 등을 조정할 수 있어야 한다.

export type EnemyKind = 'chaser' | 'runner' | 'brute';
/**
 * 원거리 사격 개체 ID. 표시는 baseKind 의 외형을 빌리고(표시 데이터는 테마 계층 소유), 행동·수치만 따로 둔다.
 * 생성 가중치 표에서는 EnemyKind 와 같은 자리에 쓴다.
 */
export type RangedKind = 'spitter';
export type SpawnKind = EnemyKind | RangedKind;
export type WeaponId = 'projectile' | 'orbit' | 'pulse';
export type PassiveId = 'speed' | 'maxHp' | 'might';
export type UpgradeId = WeaponId | PassiveId;

export interface EnemyStats {
  hp: number;
  speed: number; // wu/s
  contactDamage: number;
  xp: number;
  radius: number; // [보충]
}

export interface SpawnSegment {
  from: number; // 초 (포함)
  to: number; // 초 (미포함)
  rate: number; // 초당 생성 수
  weights: Partial<Record<SpawnKind, number>>;
}

/** 원거리 사격 개체 수치. 접근 → (사거리 안에서 주기마다) 조준 예고(정지, 방향 고정) → 발사 */
export interface RangedStats extends EnemyStats {
  baseKind: EnemyKind; // 외형을 빌릴 일반 적
  holdDistance: number; // 이 거리 안으로는 더 접근하지 않는다
  fireRange: number; // 이 거리 안에서만 조준을 시작한다
  fireInterval: number; // 조준 시작 간격(초)
  telegraphTime: number; // 조준 예고 시간(초). 이 동안 정지하고 방향이 고정된다
  shotSpeed: number;
  shotDamage: number;
  shotRadius: number;
  shotRange: number; // 탄 최대 이동 거리
}

export const BALANCE = {
  world: {
    viewWidth: 1280, // [보충] 논리 화면 크기
    viewHeight: 720,
    spawnDistanceMin: 780, // [보충] 화면 밖 생성 거리
    spawnDistanceMax: 880,
    separationStrength: 0.5, // [보충] 적끼리 겹침 해소 비율
    despawnDistance: 1600, // [보충] 너무 멀어진 일반 적은 플레이어 주변으로 재배치
  },
  run: {
    fixedDt: 1 / 60,
    bossTime: 300, // 보스 등장 시각
    timeLimit: 360, // 이 시각까지 보스 미처치 시 패배
  },
  player: {
    maxHp: 100,
    speed: 220,
    radius: 14, // [보충]
    invulnTime: 0.75,
    pickupRadius: 28,
    // [잠정 조정] 자석 반경 안의 XP 는 플레이어 쪽으로 끌려온다(실제 획득은 pickupRadius).
    // 밸런스 시뮬레이션에서 수거 지연이 승리 불가의 주원인으로 확인되어 추가. 0 이면 비활성.
    magnetRadius: 110,
    magnetSpeed: 380, // wu/s
    startWeapon: 'projectile' as WeaponId,
  },
  enemies: {
    chaser: { hp: 25, speed: 75, contactDamage: 8, xp: 1, radius: 12 },
    runner: { hp: 15, speed: 150, contactDamage: 6, xp: 1, radius: 10 },
    brute: { hp: 90, speed: 50, contactDamage: 16, xp: 3, radius: 18 },
  } as Record<EnemyKind, EnemyStats>,
  // [잠정] 챕터 2부터 등장하는 원거리 사격 개체. 챕터 1 생성 일정에는 없다.
  ranged: {
    spitter: {
      baseKind: 'chaser',
      hp: 22,
      speed: 70,
      contactDamage: 5,
      xp: 2,
      radius: 12,
      holdDistance: 260,
      fireRange: 420,
      fireInterval: 3,
      telegraphTime: 0.6,
      shotSpeed: 260,
      shotDamage: 7,
      shotRadius: 6,
      shotRange: 640,
    },
  } as Record<RangedKind, RangedStats>,
  enemyShots: {
    maxActive: 120, // [잠정] 적 탄 동시 상한. 넘으면 발사를 건너뛴다
  },
  boss: {
    hp: 1200,
    speed: 65,
    contactDamage: 20,
    radius: 40, // [보충]
    dashInterval: 4, // 돌진 시도 간격
    telegraphTime: 0.8, // 사전 예고
    dashSpeed: 620, // [보충]
    dashDistance: 420, // [보충]
  },
  xp: {
    // 다음 레벨 필요 XP = base + perLevel × (현재 레벨 - 1)
    base: 6,
    perLevel: 3,
  },
  levelUp: {
    choices: 3,
    fallbackHeal: 10, // 모든 강화가 최대 레벨일 때 회복량
    inputGuard: 0.15, // [보충] 레벨업 창 진입 직후 입력 무시 시간(초)
  },
  spawn: {
    maxActive: 250, // 일반 적 동시 활성 상한 (보스 별도)
    schedule: [
      { from: 0, to: 60, rate: 1, weights: { chaser: 1 } },
      { from: 60, to: 120, rate: 2, weights: { chaser: 3, runner: 1 } },
      { from: 120, to: 180, rate: 3, weights: { chaser: 3, runner: 2, brute: 1 } },
      { from: 180, to: 240, rate: 4, weights: { chaser: 3, runner: 2, brute: 1.5 } },
      { from: 240, to: 300, rate: 5, weights: { chaser: 3, runner: 2, brute: 2 } },
      { from: 300, to: 360, rate: 3, weights: { chaser: 3, runner: 2, brute: 2 } },
    ] as SpawnSegment[],
  },
  weapons: {
    projectile: {
      maxLevel: 3,
      cooldown: 0.85,
      damage: [15, 24, 35],
      range: 400,
      speed: 640, // [보충]
      radius: 5, // [보충]
    },
    orbit: {
      maxLevel: 3,
      orbitRadius: 65,
      damage: [8, 13, 20],
      rehitInterval: 0.5, // 적별 최소 재피격 간격
      blades: [2, 2, 3], // [보충]
      angularSpeed: 3.2, // [보충] rad/s
      bladeRadius: 12, // [보충]
    },
    pulse: {
      maxLevel: 3,
      cooldown: 3,
      radius: [80, 105, 130],
      damage: [15, 25, 40],
    },
  },
  passives: {
    speed: { maxLevel: 3, perLevel: 0.08 }, // 기본 이동 속도 대비 비율
    maxHp: { maxLevel: 3, perLevel: 15 }, // 최대 HP 및 현재 HP 증가량
    might: { maxLevel: 3, perLevel: 0.1 }, // 기본 피해 대비 비율
  },
};

export type Balance = typeof BALANCE;

/** 현재 레벨에서 다음 레벨까지 필요한 XP */
export function xpToNext(level: number, b: Balance = BALANCE): number {
  return b.xp.base + b.xp.perLevel * (level - 1);
}
