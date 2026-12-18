// 런(한 판) 상태 정의. 시뮬레이션은 이 상태만 변경하며 DOM/Canvas 를 알지 못한다.
import {
  BALANCE,
  type Balance,
  type EnemyKind,
  type PassiveId,
  type UpgradeId,
  type WeaponId,
} from '../content/balance';
import { Rng } from '../core/rng';
import { SpatialHash } from '../core/spatialHash';

/** 시뮬레이션 단계. 일시정지는 앱 계층에서 스텝을 멈추는 방식으로 처리한다. */
export type RunPhase = 'playing' | 'levelup' | 'ended';

export interface Player {
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  invuln: number; // 남은 무적 시간
  faceX: number;
  faceY: number;
}

export type BossMode = 'chase' | 'telegraph' | 'dash';

export interface BossBrain {
  mode: BossMode;
  timer: number; // 현재 모드에서 경과 시간
  dirX: number; // 예고 시점에 고정된 돌진 방향
  dirY: number;
  dashLeft: number; // 남은 돌진 거리
}

export interface Enemy {
  id: number;
  kind: EnemyKind | 'boss';
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  contactDamage: number;
  xp: number;
  alive: boolean;
  hitFlash: number;
  orbitReady: number; // 회전 칼날에 다시 맞을 수 있을 때까지 남은 시간
  brain: BossBrain | null;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  travelLeft: number;
  alive: boolean;
}

export interface XpGem {
  x: number;
  y: number;
  value: number;
  alive: boolean;
}

export type Outcome =
  | { result: 'victory'; reason: 'boss' }
  | { result: 'defeat'; reason: 'death' | 'timeout' };

export type GameEvent =
  | { type: 'enemyHit'; x: number; y: number; amount: number }
  | { type: 'enemyKilled'; kind: EnemyKind | 'boss'; x: number; y: number }
  | { type: 'playerHurt'; amount: number }
  | { type: 'xpPicked'; value: number }
  | { type: 'levelUp'; level: number }
  | { type: 'pulse'; x: number; y: number; radius: number }
  | { type: 'bossSpawned' }
  | { type: 'bossTelegraph' }
  | { type: 'bossDash' }
  | { type: 'fallbackHeal'; amount: number }
  | { type: 'runEnded'; outcome: Outcome };

export interface RunState {
  balance: Balance;
  rng: Rng;
  seed: number;
  phase: RunPhase;
  tick: number; // 실제 플레이 중에만 증가하는 정수 틱
  time: number; // tick 에서 계산한 경과 시간(초). 경계 판정 오차를 피하기 위해 tick / 틱레이트로 계산
  player: Player;
  moveX: number; // 정규화된 이동 입력
  moveY: number;
  enemies: Enemy[];
  projectiles: Projectile[];
  gems: XpGem[];
  weaponLevels: Record<WeaponId, number>; // 0 = 미보유
  weaponTimers: Record<WeaponId, number>; // 다음 발동까지 남은 시간
  orbitAngle: number;
  passiveLevels: Record<PassiveId, number>;
  level: number;
  xp: number;
  pendingLevelUps: number;
  levelUpChoices: UpgradeId[];
  kills: number;
  spawnBudget: number;
  bossSpawned: boolean;
  bossDefeated: boolean;
  boss: Enemy | null;
  outcome: Outcome | null;
  events: GameEvent[];
  nextId: number;
  hash: SpatialHash<Enemy>;
  stats: {
    damageTaken: number;
    peakEnemies: number;
    spawnSkipped: number;
  };
}

/** 초 → 틱 (양수 지속시간은 최소 1틱) */
export function ticksPerSecond(balance: Balance): number {
  return Math.round(1 / balance.run.fixedDt);
}

export function createRunState(seed: number, balance: Balance = BALANCE): RunState {
  const p = balance.player;
  const state: RunState = {
    balance,
    rng: new Rng(seed),
    seed,
    phase: 'playing',
    tick: 0,
    time: 0,
    player: {
      x: 0,
      y: 0,
      radius: p.radius,
      hp: p.maxHp,
      maxHp: p.maxHp,
      invuln: 0,
      faceX: 1,
      faceY: 0,
    },
    moveX: 0,
    moveY: 0,
    enemies: [],
    projectiles: [],
    gems: [],
    weaponLevels: { projectile: 0, orbit: 0, pulse: 0 },
    weaponTimers: { projectile: 0, orbit: 0, pulse: 0 },
    orbitAngle: 0,
    passiveLevels: { speed: 0, maxHp: 0, might: 0 },
    level: 1,
    xp: 0,
    pendingLevelUps: 0,
    levelUpChoices: [],
    kills: 0,
    spawnBudget: 0,
    bossSpawned: false,
    bossDefeated: false,
    boss: null,
    outcome: null,
    events: [],
    nextId: 1,
    hash: new SpatialHash<Enemy>(64),
    stats: { damageTaken: 0, peakEnemies: 0, spawnSkipped: 0 },
  };
  state.weaponLevels[p.startWeapon] = 1;
  return state;
}
