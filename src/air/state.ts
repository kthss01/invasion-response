// 공중전 런 상태 정의. 지상 RunState 와 섞지 않는 별도 시뮬레이션이다 (04 문서 4.12).
// 이 폴더는 DOM·Canvas·실시간 시계·Math.random 을 쓰지 않는다. 같은 시드 + 같은 입력 → 같은 상태.
import { AIR_CONTROL, AIR_MODULES, AIR_WEAPONS, HULLS, type AirCardId, type AirWeaponDef } from '../content/aircraft';
import { AIR_RUN, UFOS, type BossPatternId, type EscortKind, type UfoDef } from '../content/airWaves';
import { Rng } from '../core/rng';
import { SpatialHash } from '../core/spatialHash';
import type { AirLaunch, AirOutcome, AirReport } from '../squad/contract';

/**
 * 위협 단계 (결정 41): 모선 HP 로 정한다. 교전(HP 66% 초과) → 격화 → 최후(33% 이하).
 * 단계가 오를수록 출격구 발진이 거세진다. 음악 강도도 이 값을 쓴다.
 */
export type AirStage = 'engage' | 'escalate' | 'final';

/** 시뮬레이션 진행 단계. 일시정지는 앱 계층이 스텝을 멈추는 방식으로 처리한다 */
export type AirPhase = 'playing' | 'levelup' | 'ended';

/** 요격기 (편대 확장을 위해 배열로 다룬다. 지금은 길이 1) */
export interface Craft {
  id: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 기수 방향(rad). 속도 방향으로 선회한다 */
  heading: number;
  radius: number;
  hull: number;
  hullMax: number;
  /** 기록상 기본 능력치 (카드·모듈 반영 전) */
  baseSpeed: number;
  baseAgility: number;
  invuln: number;
  /** 회피 기동(롤) 남은 시간과 방향 */
  dashLeft: number;
  dashX: number;
  dashY: number;
  /** 회피 기동 남은 횟수·최대, 다음 1회 충전까지 */
  rollCharges: number;
  rollMax: number;
  rollTimer: number;
  /** 부스트 게이지 0~1, 사용 중인가, 회복 대기 */
  boost: number;
  boosting: boolean;
  boostDelay: number;
  /** 무장 재발사까지 남은 시간 */
  weaponCooldown: number;
  alive: boolean;
}

export interface Escort {
  id: number;
  kind: EscortKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  turnRate: number;
  contactDamage: number;
  xp: number;
  alive: boolean;
  hitFlash: number;
  /** 사격정: 발사 타이머, 조준 중이면 aimLeft > 0 과 고정 방향 */
  fireTimer: number;
  aimLeft: number;
  aimAngle: number;
  /** 기뢰: 점화 남은 시간 (-1 = 미점화) */
  fuse: number;
  /** 방패정: 보스 호위 중이면 궤도 각도 */
  orbitAngle: number;
  guarding: boolean;
  /** 궤도 드론에 다시 맞을 수 있을 때까지 */
  droneReady: number;
}

/** 진행 중인 보스 탄막 */
export interface BossAttack {
  pattern: BossPatternId;
  /** 예고 시작부터 경과 시간 */
  t: number;
  /** 고정 조준 각 */
  angle: number;
  /** 이미 쏜 발사 횟수 */
  fired: number;
}

/** 모선 (탐지된 큰 비행체). 출격 직후부터 전장에 있고, 격추하면 승리한다 */
export interface Boss {
  x: number;
  y: number;
  /** 지난 틱 이동 속도 (조준 예측용) */
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** 0부터. 페이즈 수는 UfoDef.phases.length */
  phase: number;
  attack: BossAttack | null;
  /** 다음 패턴까지 남은 시간 */
  gap: number;
  /** 페이즈 안 패턴 순번 */
  patternIndex: number;
  /** 흔들림 위상 */
  sway: number;
  /** 요격기 주위를 도는 각도 */
  orbitAngle: number;
  /** 출격구 수 */
  hangars: number;
  /** 다음 발진 예고까지 남은 시간 */
  launchTimer: number;
  /** 발진 예고 중이면 남은 시간 (-1 = 아님) */
  launchOpen: number;
  /** 예고 중인 출격구 번호와 내보낼 수 */
  launchHangar: number;
  launchCount: number;
  /** 포탑: 다음 연사까지, 연사 중 남은 발 수와 다음 발까지 */
  turretTimer: number;
  turretBurstLeft: number;
  turretBurstTimer: number;
  /** 아직 전개하지 않은 방패정 수 */
  shieldPending: number;
  hitFlash: number;
  /** 방패정이 살아 있어 피해가 막히는가 */
  shielded: boolean;
  /** 이탈 중 남은 시간 (-1 = 아님) */
  escapeLeft: number;
  /** 격추 연출 남은 시간 (-1 = 아님) */
  dyingLeft: number;
  alive: boolean;
}

export type AirShotKind = 'missile' | 'cannon' | 'shell' | 'disruptor' | 'lance' | 'rear';

export interface AirShot {
  kind: AirShotKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  damage: number;
  travelLeft: number;
  /** 이 탄을 쏜 무장 ID (교란포 격추 판정) */
  weapon: string;
  /** 유도 대상 (없으면 직진). targetBoss 면 보스를 쫓는다 */
  target: Escort | null;
  targetBoss: boolean;
  turnRate: number;
  blastRadius: number;
  bossMul: number;
  pierce: boolean;
  /** 관통탄이 이미 맞힌 대상 id (보스 = -1) */
  hitIds: number[] | null;
  /** 폭발탄이 이미 터졌는가 (중복 폭발 방지) */
  exploded: boolean;
  alive: boolean;
}

/** 레이저 광선 (요격기에 붙어 회전하지 않고 발사 순간 방향으로 고정) */
export interface Beam {
  angle: number;
  length: number;
  width: number;
  damage: number;
  ticksLeft: number;
  /** 다음 피해 틱까지 */
  tickTimer: number;
  tickInterval: number;
  life: number;
}

export interface EnemyShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  travelLeft: number;
  alive: boolean;
  /** 보스 탄이면 true (표시 구분) */
  boss: boolean;
}

export interface EnergyShard {
  x: number;
  y: number;
  value: number;
  life: number;
  alive: boolean;
}

export interface ModuleState {
  id: string;
  /** 남은 사용 횟수 (쿨다운 방식이면 Infinity) */
  charges: number;
  cooldown: number;
  /** 효과 남은 시간 */
  activeLeft: number;
  /** 사용 키 순번 (능동 모듈만: 0 = Space, 1 = Q, 수동은 -1) */
  key: number;
}

export type AirEvent =
  | { type: 'weaponFired'; weapon: string; x: number; y: number; angle: number }
  | { type: 'escortHit'; x: number; y: number; amount: number }
  | { type: 'escortKilled'; kind: EscortKind; x: number; y: number }
  | { type: 'craftHit'; x: number; y: number; amount: number }
  | { type: 'hullWarning' }
  | { type: 'shardPicked' }
  | { type: 'levelUp'; level: number }
  | { type: 'stageChanged'; stage: AirStage }
  | { type: 'swarmIncoming' }
  | { type: 'bossSpawned'; x: number; y: number }
  /** 출격구가 열림 (예고, launchTelegraph 초 뒤 발진) */
  | { type: 'hangarOpen'; x: number; y: number; count: number }
  /** 출격구에서 작은 비행체 발진 */
  | { type: 'hangarLaunch'; x: number; y: number; count: number; kind: EscortKind }
  /** 선체 포탑 한 발 */
  | { type: 'turretFire'; x: number; y: number }
  /** 방패정 전개 */
  | { type: 'shieldDeployed'; count: number }
  | { type: 'bossTelegraph'; pattern: BossPatternId; x: number; y: number; angle: number }
  | { type: 'bossFire'; pattern: BossPatternId; x: number; y: number }
  | { type: 'bossHit'; x: number; y: number; amount: number }
  | { type: 'bossShieldBlocked'; x: number; y: number }
  | { type: 'bossShieldDown' }
  | { type: 'bossPhase'; phase: number }
  | { type: 'bossEscaping' }
  | { type: 'bossDestroyed'; x: number; y: number }
  | { type: 'explosion'; x: number; y: number; radius: number; source: 'shell' | 'mine' | 'boss' | 'craft' }
  | { type: 'mineArmed'; x: number; y: number }
  | { type: 'moduleUsed'; module: string }
  | { type: 'chaff'; x: number; y: number; radius: number }
  | { type: 'repair'; amount: number }
  | { type: 'craftLost'; x: number; y: number }
  /** 회피 기동 (결정 42) */
  | { type: 'roll'; x: number; y: number }
  /** 부스트 켜짐·꺼짐 */
  | { type: 'boost'; on: boolean }
  | { type: 'runEnded'; outcome: AirOutcome };

export interface AirStats {
  escortKills: number;
  damageTaken: number;
  shotsFired: number;
  peakEscorts: number;
  peakEnemyShots: number;
  peakPlayerShots: number;
  /** 보스에게 마지막으로 피해를 준 무장 ID */
  lastBossHitBy: string | null;
}

/** 런 안 카드 레벨 */
export type CardLevels = Partial<Record<AirCardId, number>>;

export interface AirState {
  launch: AirLaunch;
  /** 테스트 모드(결정 40) 보조 기능. 테스트 모드 공중전에서만 있다 (없으면 기존 동작·결정성 그대로) */
  sandbox?: { invincible: boolean };
  ufo: UfoDef;
  weapon: AirWeaponDef;
  /** 외계 진척 배율 */
  stageMul: { hp: number; shotSpeed: number; spawnRate: number };
  tick: number;
  time: number;
  phase: AirPhase;
  stage: AirStage;
  rng: Rng;
  craft: Craft[];
  escorts: Escort[];
  /** 모선. 출격 시점부터 있다 (null 은 옛 저장·디버그 호환용) */
  boss: Boss | null;
  /** 출격 시 모선 HP 비율 (재교전 이어받기) */
  bossHpFracStart: number;
  shots: AirShot[];
  beams: Beam[];
  enemyShots: EnemyShot[];
  shards: EnergyShard[];
  modules: ModuleState[];
  cards: CardLevels;
  /** 레벨업 대기 중 선택지 */
  levelUpChoices: AirCardId[];
  pendingLevelUps: number;
  level: number;
  xp: number;
  xpToNext: number;
  /** 남은 교전 시간(초). 0 이 되면 모선이 이탈한다 */
  contactLeft: number;
  /** 아직 발동하지 않은 이벤트 웨이브 (교전 진행도 기준) */
  pendingSwarms: number[];
  pendingFormations: number[];
  pendingMines: number[];
  /** 보조 화기 상태 */
  rearTimer: number;
  droneAngle: number;
  chaffTimer: number;
  /** 긴급 수리 사용 횟수 */
  repairsUsed: number;
  /** 내구 경고를 이미 보냈는가 */
  warned: boolean;
  /** 입력 */
  moveX: number;
  moveY: number;
  /** 수동 조준 각(rad). null 이면 자동 조준 */
  aimAngle: number | null;
  /** 부스트 키를 누르고 있는가 */
  boostHeld: boolean;
  /** 마지막으로 무장이 노린 대상 위치 (조준 표시용, 표시 전용) */
  lock: { x: number; y: number; boss: boolean; age: number } | null;
  /** 결과 (종료 시) */
  outcome: AirOutcome | null;
  /** 종료 연출 남은 시간 (-1 = 없음). 0 이 되면 phase = ended */
  endingLeft: number;
  nextId: number;
  stats: AirStats;
  events: AirEvent[];
  /** 충돌 검사용 */
  hash: SpatialHash<Escort>;
  /** 캐시된 보고 (종료 후) */
  report: AirReport | null;
}

export function ticksPerSecond(): number {
  return Math.round(1 / AIR_RUN.fixedDt);
}

/** 레벨 n → n+1 필요 에너지 */
export function xpForLevel(level: number): number {
  return AIR_RUN.xpBase + AIR_RUN.xpPerLevel * level;
}

/** 출격 입력으로 런 상태를 만든다. 알 수 없는 부품 ID 는 기본값(미사일, 모듈 없음)으로 대체한다 */
export function createAirRun(launch: AirLaunch): AirState {
  const rec = launch.interceptor;
  const ufo = UFOS[launch.contact.ufoClass] ?? UFOS.scoutSmall;
  const hullDef = HULLS[rec.hullType] ?? HULLS.interceptor;
  let weapon = AIR_WEAPONS[rec.weaponPart] ?? AIR_WEAPONS['air-missile'];
  if (weapon.advOnly && hullDef.id !== 'interceptor-adv') weapon = AIR_WEAPONS['air-missile'];
  const stage = Math.max(0, launch.alienStage);
  const sc = AIR_RUN.stageScale;
  const modules: ModuleState[] = [];
  let key = 0;
  for (const id of rec.moduleParts.slice(0, hullDef.moduleSlots)) {
    const def = AIR_MODULES[id];
    if (!def || modules.some((m) => m.id === id)) continue; // 같은 모듈 중복 장착 불가
    modules.push({
      id,
      charges: def.kind === 'active' ? (def.charges ?? Infinity) : 0,
      cooldown: 0,
      activeLeft: 0,
      key: def.kind === 'active' ? key++ : -1,
    });
  }
  const dodge = modules.some((m) => m.id === 'mod-dodge') ? AIR_MODULES['mod-dodge'] : null;
  const rollMax = dodge?.rollCharges ?? AIR_CONTROL.rollCharges;
  const craft: Craft = {
    id: rec.id,
    name: rec.name,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    heading: -Math.PI / 2,
    radius: hullDef.radius,
    hull: Math.max(1, Math.min(rec.hull, rec.hullMax)),
    hullMax: rec.hullMax,
    baseSpeed: rec.speed,
    baseAgility: rec.agility,
    invuln: 0,
    dashLeft: 0,
    dashX: 0,
    dashY: 0,
    rollCharges: rollMax,
    rollMax,
    rollTimer: 0,
    boost: 1,
    boosting: false,
    boostDelay: 0,
    weaponCooldown: 0.6,
    alive: true,
  };
  const hpFracStart = Math.max(0.05, Math.min(1, launch.contact.bossHpFrac));
  const stageMul = { hp: 1 + sc.hp * stage, shotSpeed: 1 + sc.shotSpeed * stage, spawnRate: 1 + sc.spawnRate * stage };
  const boss = makeMothership(ufo, stageMul.hp, hpFracStart);
  return {
    launch,
    ufo,
    weapon,
    stageMul,
    tick: 0,
    time: 0,
    phase: 'playing',
    stage: stageForHp(boss.hp / boss.maxHp),
    rng: new Rng(launch.seed),
    craft: [craft],
    escorts: [],
    boss,
    bossHpFracStart: hpFracStart,
    shots: [],
    beams: [],
    enemyShots: [],
    shards: [],
    modules,
    cards: {},
    levelUpChoices: [],
    pendingLevelUps: 0,
    level: 1,
    xp: 0,
    xpToNext: xpForLevel(1),
    contactLeft: ufo.timeSec,
    pendingSwarms: ufo.swarms.slice(),
    pendingFormations: ufo.formations.slice(),
    pendingMines: ufo.mineFields.slice(),
    rearTimer: 0,
    droneAngle: 0,
    chaffTimer: 0,
    repairsUsed: 0,
    warned: false,
    moveX: 0,
    moveY: 0,
    aimAngle: null,
    boostHeld: false,
    lock: null,
    outcome: null,
    endingLeft: -1,
    nextId: 1,
    stats: {
      escortKills: 0,
      damageTaken: 0,
      shotsFired: 0,
      peakEscorts: 0,
      peakEnemyShots: 0,
      peakPlayerShots: 0,
      lastBossHitBy: null,
    },
    // 출격 직후 모선 포착 알림 (화면 배너·경보음)
    events: [{ type: 'bossSpawned', x: boss.x, y: boss.y }],
    hash: new SpatialHash<Escort>(64),
    report: null,
  };
}

/** 모선 HP 비율 → 위협 단계 */
export function stageForHp(frac: number): AirStage {
  const [a, b] = AIR_RUN.stageAt;
  return frac > a ? 'engage' : frac > b ? 'escalate' : 'final';
}

/** 모선 HP 비율 → 탄막 페이즈 (HP 구간을 페이즈 수만큼 똑같이 나눈다) */
export function phaseForHp(ufo: UfoDef, frac: number): number {
  const n = ufo.phases.length;
  return Math.max(0, Math.min(n - 1, Math.floor((1 - frac) * n)));
}

/** 출격 시점의 모선. 요격기(원점) 위쪽 bossStartDistance 에서 시작한다 */
export function makeMothership(ufo: UfoDef, hpMul: number, hpFrac: number): Boss {
  const maxHp = Math.round(ufo.bossHp * hpMul);
  const hp = Math.max(1, Math.round(maxHp * hpFrac));
  return {
    x: 0,
    y: -AIR_RUN.bossStartDistance,
    vx: 0,
    vy: 0,
    radius: ufo.bossRadius,
    hp,
    maxHp,
    phase: phaseForHp(ufo, hp / maxHp),
    attack: null,
    gap: AIR_RUN.firstPatternAt,
    patternIndex: 0,
    sway: 0,
    orbitAngle: -Math.PI / 2,
    hangars: ufo.hangars,
    launchTimer: AIR_RUN.firstLaunchAt,
    launchOpen: -1,
    launchHangar: 0,
    launchCount: 0,
    turretTimer: ufo.turrets.interval,
    turretBurstLeft: 0,
    turretBurstTimer: 0,
    shieldPending: ufo.shieldCraft,
    hitFlash: 0,
    shielded: ufo.shieldCraft > 0,
    escapeLeft: -1,
    dyingLeft: -1,
    alive: true,
  };
}
