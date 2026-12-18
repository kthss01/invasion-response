// 런(한 판) 상태 정의. 시뮬레이션은 이 상태만 변경하며 DOM/Canvas 를 알지 못한다.
import {
  BALANCE,
  type Balance,
  type EnemyKind,
  type PassiveId,
  type RangedKind,
  type UpgradeId,
  type WeaponId,
} from '../content/balance';
import { DEFAULT_CHAPTER, resolveChapterBalance, type ChapterDef } from '../content/chapters';
import { Rng } from '../core/rng';
import { SpatialHash } from '../core/spatialHash';
import { createObjectiveRng, createObjectiveState, type ObjectiveState, type RadioState } from './objectives';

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

/** 원거리 사격 개체의 행동 상태 */
export interface RangedBrain {
  kind: RangedKind;
  mode: 'move' | 'aim'; // aim = 조준 예고(정지, 방향 고정)
  timer: number; // 현재 모드에서 경과 시간 (move 는 음수로 시작해 첫 발사를 엇갈리게 한다)
  dirX: number; // 조준 시작 시 고정한 방향
  dirY: number;
}

/** 엘리트(포획 대상) 전용 상태 */
export interface EliteState {
  shield: number;
  shieldMax: number;
  regenDelay: number;
  regenRate: number;
  sinceHit: number; // 마지막 피격 후 경과 시간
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
  /** 원거리 사격 개체면 행동 상태, 아니면 null */
  ranged: RangedBrain | null;
  /** 엘리트면 보호막·소환 상태, 아니면 null */
  elite: EliteState | null;
  /** 포획 대상이면 제압 HP 임계값(이하가 되면 처치 대신 제압), 일반 적은 0 */
  captureHp: number;
  /** 제압 상태: 정지하고, 피해·접촉 피해·무기 조준 대상에서 빠진다 */
  suppressed: boolean;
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

/** 적이 쏜 탄. 플레이어에 닿으면 사라지며 피해를 준다(무적 중이면 피해 없이 사라진다). */
export interface EnemyShot {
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

/** 승리 사유: boss(생존 목표), extracted(회수 후 후송), captured(포획 확보) */
export type VictoryReason = 'boss' | 'extracted' | 'captured';

export type Outcome =
  | { result: 'victory'; reason: VictoryReason }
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
  | { type: 'radio'; text: string }
  | { type: 'enemyAim'; x: number; y: number }
  | { type: 'enemyShot'; x: number; y: number }
  | { type: 'debrisCollected'; x: number; y: number; remaining: number }
  | { type: 'extractionOpen'; x: number; y: number }
  | { type: 'eliteSpawned'; x: number; y: number }
  | { type: 'eliteSuppressed'; x: number; y: number }
  | { type: 'shieldBroken'; x: number; y: number }
  | { type: 'eliteSummon'; x: number; y: number; count: number }
  | { type: 'runEnded'; outcome: Outcome };

export interface RunState {
  balance: Balance;
  rng: Rng;
  seed: number;
  /** 현재 작전(챕터). 생략 시 챕터 1 */
  chapter: ChapterDef;
  objective: ObjectiveState;
  /** 목표 배치 전용 RNG (전투 RNG 와 분리) */
  objectiveRng: Rng;
  radio: RadioState;
  phase: RunPhase;
  tick: number; // 실제 플레이 중에만 증가하는 정수 틱
  time: number; // tick 에서 계산한 경과 시간(초). 경계 판정 오차를 피하기 위해 tick / 틱레이트로 계산
  player: Player;
  moveX: number; // 정규화된 이동 입력
  moveY: number;
  enemies: Enemy[];
  projectiles: Projectile[];
  enemyShots: EnemyShot[];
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
    enemyShotsSkipped: number; // 적 탄 상한으로 건너뛴 발사 수
  };
}

/** 초 → 틱 (양수 지속시간은 최소 1틱) */
export function ticksPerSecond(balance: Balance): number {
  return Math.round(1 / balance.run.fixedDt);
}

/**
 * 런 상태 생성. chapter 를 생략하면 챕터 1이며, 이때는 현행 v0.1 과 같은 결과를 낸다
 * (챕터 1은 밸런스 덮어쓰기가 없고, 목표 RNG 는 전투 RNG 와 분리되어 있다).
 */
export function createRunState(seed: number, baseBalance: Balance = BALANCE, chapter: ChapterDef = DEFAULT_CHAPTER): RunState {
  const balance = resolveChapterBalance(baseBalance, chapter);
  const p = balance.player;
  const objectiveRng = createObjectiveRng(seed);
  const state: RunState = {
    balance,
    rng: new Rng(seed),
    seed,
    chapter,
    objective: createObjectiveState(chapter, balance, objectiveRng),
    objectiveRng,
    radio: { next: 0, log: [] },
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
    enemyShots: [],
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
    stats: { damageTaken: 0, peakEnemies: 0, spawnSkipped: 0, enemyShotsSkipped: 0 },
  };
  state.weaponLevels[p.startWeapon] = 1;
  return state;
}
