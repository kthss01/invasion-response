// 공중전 런 상태 정의. 지상 RunState 와 섞지 않는 별도 시뮬레이션이다 (04 문서 4.12).
// 이 폴더는 DOM·Canvas·실시간 시계·Math.random 을 쓰지 않는다. 같은 시드 + 같은 입력 → 같은 상태.
import {
  AIR_CONTROL,
  AIR_MISSILES,
  AIR_MODULES,
  AIR_WEAPONS,
  AIR_WING,
  HULLS,
  PILOT_SKILL_EFFECT,
  airFoundryDamageMul,
  resolveLoadout,
  type AirMissileDef,
  type AirWeaponDef,
  type WingOrder,
} from '../content/aircraft';
import { AIR_RUN, BOSS_PARTS, ENEMY_MISSILE, UFOS, type BossPatternId, type EscortKind, type UfoDef } from '../content/airWaves';
import { Rng } from '../core/rng';
import { findPerk } from '../content/pilotPerks';
import type { FallKind } from './crash';
import { flareMax } from './perks';
import { SpatialHash } from '../core/spatialHash';
import type { AirLaunch, AirOutcome, AirReport, InterceptorRecord, PilotRecord, PilotSkills } from '../squad/contract';

/**
 * 위협 단계 (결정 41): 모선 HP 로 정한다. 교전(HP 66% 초과) → 격화 → 최후(33% 이하).
 * 단계가 오를수록 출격구 발진이 거세진다. 음악 강도도 이 값을 쓴다.
 */
export type AirStage = 'engage' | 'escalate' | 'final';

/**
 * 시뮬레이션 진행 단계. 일시정지는 앱 계층이 스텝을 멈추는 방식으로 처리한다.
 * 런 안 레벨업(결정 41까지의 'levelup' 단계)은 결정 47로 없어졌다: 출격 전 장비·파일럿 숙련만으로 싸운다.
 */
export type AirPhase = 'playing' | 'ended';

/** 무장이 노리는 대상: 작은 비행체(escort) 또는 모선(boss, part 는 부위 번호, -1 = 본체) */
export interface AirTarget {
  escort: Escort | null;
  boss: boolean;
  part: number;
}

/** 미사일 조준 고정 진행 (4.14.4) */
export interface MissileSeek {
  /** 발마다 배정한 표적 (같은 표적이 여러 번 나올 수 있다). 첫 원소가 표시 기준 */
  targets: AirTarget[];
  /** 고정까지 남은 시간 (0 = 고정 완료) */
  left: number;
  total: number;
}

/** 기체별 전과 (편대 기여 표시·보고) */
export interface CraftStats {
  escortKills: number;
  escortDamage: number;
  bossDamage: number;
  damageTaken: number;
}

/**
 * 요격기. state.craft[0] 이 언제나 지금 플레이어가 모는 편대장기이고 나머지는 동료다.
 * 편대장이 격추되면 배열 순서를 바꿔 조종을 넘긴다. slot 은 출격 때의 자리라 바뀌지 않는다.
 */
export interface Craft {
  id: string;
  name: string;
  /** 출격 때의 자리 0(편대장)·1·2 */
  slot: number;
  hullType: string;
  /** 주무장과 미사일 (결정 56) */
  weapon: AirWeaponDef;
  missile: AirMissileDef | null;
  /** 미사일 재장전 남은 시간 */
  missileCooldown: number;
  /** 고정 중이거나 고정된 표적 */
  seek: MissileSeek | null;
  /** 직접 발사 미사일: 발사 키를 기억하는 남은 시간 */
  fireQueued: number;
  modules: ModuleState[];
  /** 파일럿 숙련 (결정 47). 파일럿이 없으면 모두 0 */
  skills: PilotSkills;
  /** 비행 특기 (결정 89). 효과는 perks.ts */
  perks: readonly string[];
  /** 회피 반격이 남은 시간 */
  counterLeft: number;
  /** 버티기를 이미 썼는가 */
  stood: boolean;
  /** 파일럿 표시 정보 (HUD). 없으면 null */
  pilot: PilotInfo | null;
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
  /** 유인탄 남은 수와 다음 충전까지 */
  flares: number;
  flareMax: number;
  flareTimer: number;
  /** 적 미사일이 이 기체를 노리고 곧 발사한다 (경고 남은 시간, 0 = 없음) */
  missileWarn: number;
  /** 내구 경고를 이미 보냈는가 */
  warned: boolean;
  /** 동료 기체의 조종 입력 (편대장은 state 의 입력을 쓴다) */
  moveX: number;
  moveY: number;
  wantBoost: boolean;
  /** 동료: 다음 판단까지 남은 시간 (반응 지연) */
  think: number;
  /** 미사일 요격 기총의 다음 발사까지 (호위기 처리 명령의 동료만 쓴다) */
  pointTimer: number;
  /** 마지막으로 주무장이 노린 대상 위치 (표시 전용) */
  lock: { x: number; y: number; boss: boolean; age: number } | null;
  stats: CraftStats;
  alive: boolean;
}

export interface PilotInfo {
  id: string;
  name: string;
  callsign: string;
  rank: number;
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
  /** 쫓는 기체 (편대면 여러 기체로 나뉜다) */
  target: Craft;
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

/** 모선 부위 (결정 56): 부수면 그 포탑은 사격을, 그 출격구는 발진을 멈춘다 */
export interface BossPart {
  kind: 'turret' | 'hangar';
  /** 같은 종류 안의 번호 (turretPos·hangarPos 의 i) */
  index: number;
  hp: number;
  maxHp: number;
  radius: number;
  hitFlash: number;
  alive: boolean;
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
  /** 이번에 함께 여는 출격구 (편대 규모만큼, launchHangar 포함) */
  launchHangars: number[];
  parts: BossPart[];
  /** 다음 유도 미사일까지, 경고 중이면 남은 시간 (-1 = 아님), 경고한 표적들 */
  missileTimer: number;
  missileOpen: number;
  missileMarks: Craft[];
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
  /** 떨어지는 방식 (격추된 순간에 정한다, crash.ts fallKind) */
  fall?: FallKind;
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
  /** 이 탄을 쏜 무장·미사일 ID (교란포 격추 판정, 그림 구분) */
  weapon: string;
  /** 쏜 기체 (전과 기록) */
  owner: Craft;
  /** 유도 대상 (없으면 직진). targetBoss 면 보스를 쫓는다 */
  target: Escort | null;
  targetBoss: boolean;
  /** 노리는 모선 부위 (-1 = 본체) */
  part: number;
  turnRate: number;
  /** 지금까지 날아간 거리 */
  flown: number;
  /** 미사일: 점화까지 남은 시간, 점화 뒤 최고 속도, 표적을 다시 찾을 수 있는가 */
  ignite: number;
  topSpeed: number;
  retarget: boolean;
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
  owner: Craft;
  weapon: string;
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
  /** 선체 포탑 탄 (측정용 출처 구분) */
  turret?: boolean;
  /** 쏜 시각(초). 맞을 때까지 걸린 시간 = 피할 수 있던 시간 (측정용) */
  bornAt?: number;
}

/** 적 유도 미사일 (4.14.6) */
export interface EnemyMissile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  speed: number;
  radius: number;
  hp: number;
  damage: number;
  life: number;
  /** 쫓는 기체. 유인탄에 속으면 null 이고 flare 를 쫓는다 */
  target: Craft | null;
  flare: Flare | null;
  alive: boolean;
}

/** 유인탄 */
export interface Flare {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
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
  /** wing: 동료 기체의 일이면 true (소리·화면이 편대장과 구분한다) */
  | { type: 'craftHit'; x: number; y: number; amount: number; wing?: boolean }
  | { type: 'hullWarning'; wing?: boolean }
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
  /** 격추. fall: 이어지는 연출이 추락인가 불시착인가 공중 폭파인가 */
  | { type: 'bossDestroyed'; x: number; y: number; fall: FallKind }
  /** 추락한 모선이 지면에 닿음 (결정 48 추락 연출) */
  | { type: 'bossCrashed'; x: number; y: number; radius: number; soft?: true }
  /** 공중 폭파: 선체가 부서져 잔해만 남음 (한 번) */
  | { type: 'bossBrokeUp'; x: number; y: number; radius: number }
  /** 추락·폭파 연출 건너뜀 */
  | { type: 'crashSkipped' }
  | { type: 'explosion'; x: number; y: number; radius: number; source: 'shell' | 'mine' | 'boss' | 'craft' | 'missile' }
  | { type: 'mineArmed'; x: number; y: number }
  | { type: 'moduleUsed'; module: string }
  | { type: 'craftLost'; x: number; y: number; wing?: boolean; slot?: number }
  // ── 무장·편대 (결정 56) ──
  /** 미사일 조준 고정 완료 (편대장기만) */
  | { type: 'missileLocked'; weapon: string; x: number; y: number }
  /** 미사일 발사 (한 번에 count 발) */
  | { type: 'missileFired'; weapon: string; x: number; y: number; count: number; wing?: boolean }
  /** 미사일 착탄 (대형은 explosion source 'missile' 이 함께 나간다) */
  | { type: 'missileHit'; weapon: string; x: number; y: number }
  /** 미사일 보류 켜짐·꺼짐 (편대 전체) */
  | { type: 'missileHold'; on: boolean }
  /** 모선 부위 파괴 */
  | { type: 'partDestroyed'; part: 'turret' | 'hangar'; x: number; y: number }
  /** 적 유도 미사일: 경고(발사 전) → 발사 → 요격·소멸 */
  | { type: 'enemyMissileWarn'; x: number; y: number; wing?: boolean }
  | { type: 'enemyMissileFired'; x: number; y: number }
  | { type: 'enemyMissileDown'; x: number; y: number }
  /** 유인탄 사출 */
  | { type: 'flare'; x: number; y: number; wing?: boolean }
  /** 편대 명령 변경 */
  | { type: 'wingOrder'; order: WingOrder }
  /** 편대장 격추로 조종이 다른 기체로 넘어감 */
  | { type: 'leadChanged'; name: string; slot: number; x: number; y: number }
  /** 회피 기동 (결정 42) */
  | { type: 'roll'; x: number; y: number; wing?: boolean }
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
  /** 부순 모선 부위 수 */
  partsDestroyed: number;
  /** 무장·미사일별 피해 (편대 합계): 소형기·모선·초과 피해(남은 HP 보다 더 준 몫) */
  byWeapon: Record<string, { escort: number; boss: number; overkill: number }>;
  /**
   * 받은 피해 출처별 (결정 71 측정): 실제로 깎인 내구, 맞은 횟수, 탄이면 쏜 뒤 맞기까지 걸린 시간 합.
   * 출처: pattern(모선 탄막)·turret(포탑)·gunship(사격정 탄)·rusher·swarm·shield(몸통 충돌)·missile(적 미사일)·mine(기뢰)
   */
  hitBy: Record<string, { damage: number; hits: number; age: number }>;
}

export interface AirState {
  launch: AirLaunch;
  /** 테스트 모드(결정 40) 보조 기능. 테스트 모드 공중전에서만 있다 (없으면 기존 동작·결정성 그대로) */
  sandbox?: { invincible: boolean };
  ufo: UfoDef;
  /** 편대장기의 주무장 (craft[0] 을 읽는다) */
  readonly weapon: AirWeaponDef;
  /** 출격한 기체 수 (모선 HP·발진 규모의 기준, 격추돼도 줄지 않는다) */
  wingSize: number;
  /** 편대 명령 */
  wingOrder: WingOrder;
  /** 편대장이 멈춰 있던 시간(초). 움직이면 0 */
  leadIdle: number;
  /** 대형 기준 방향 (편대장 기수를 천천히 따라간다) */
  formAngle: number;
  /** 편대장의 대형 미사일도 스스로 쏜다 (측정·비교용, 기본 false) */
  autoHeavy: boolean;
  /** 미사일 보류 중 (missiles.ts toggleMissileHold): 편대의 자동 미사일이 고정도 발사도 하지 않는다. 포로 끝내 추락시키고 싶을 때 쓴다 */
  missileHold: boolean;
  /** 외계 진척 배율 */
  stageMul: { hp: number; shotSpeed: number; spawnRate: number };
  /** 개량 공방 무장 피해 배율 (launch.foundry, 요격기 무장 개량 1.15). 없으면 1 */
  foundryDamageMul: number;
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
  enemyMissiles: EnemyMissile[];
  flares: Flare[];
  /** 편대장기의 모듈·숙련·파일럿 (craft[0] 을 읽는다) */
  readonly modules: ModuleState[];
  readonly skills: PilotSkills;
  readonly pilot: PilotInfo | null;
  /** 남은 교전 시간(초). 0 이 되면 모선이 이탈한다 */
  contactLeft: number;
  /** 아직 발동하지 않은 이벤트 웨이브 (교전 진행도 기준) */
  pendingSwarms: number[];
  pendingFormations: number[];
  pendingMines: number[];
  /** 입력 (편대장기) */
  moveX: number;
  moveY: number;
  /** 수동 조준 각(rad). null 이면 자동 조준 */
  aimAngle: number | null;
  /** 부스트 키를 누르고 있는가 */
  boostHeld: boolean;
  /** 편대장기가 마지막으로 노린 대상 위치 (조준 표시용, craft[0] 을 읽는다) */
  readonly lock: Craft['lock'];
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

/** 파일럿 숙련을 0~상한으로 자른다 (알 수 없는 값은 0) */
export function clampSkills(s: Partial<PilotSkills> | null | undefined): PilotSkills {
  const f = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(PILOT_SKILL_EFFECT.max, Math.floor(v))) : 0);
  return { aim: f(s?.aim), maneuver: f(s?.maneuver), composure: f(s?.composure) };
}

/** 기체 기록 하나를 전장 기체로 만든다. 모르는 부품은 기본 지급품·모듈 없음으로 대신한다 (resolveLoadout) */
function createCraft(rec: InterceptorRecord, pilot: PilotRecord | null | undefined, slot: number): Craft {
  const hullDef = HULLS[rec.hullType] ?? HULLS.interceptor;
  const load = resolveLoadout({ hullType: hullDef.id, weaponPart: rec.weaponPart, missilePart: rec.missilePart });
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
  const perks = (pilot?.perks ?? []).filter((id) => findPerk(id) !== null);
  // 동료는 편대장 뒤쪽 좌우에서 시작한다
  const [side, back] = slot === 0 ? [0, 0] : AIR_WING.formation.escort;
  return {
    id: rec.id,
    name: rec.name,
    slot,
    hullType: hullDef.id,
    weapon: AIR_WEAPONS[load.weaponPart],
    missile: load.missilePart ? AIR_MISSILES[load.missilePart] : null,
    missileCooldown: 0.4,
    seek: null,
    fireQueued: 0,
    modules,
    skills: clampSkills(pilot?.skills),
    perks,
    counterLeft: 0,
    stood: false,
    pilot: pilot ? { id: pilot.id, name: pilot.name, callsign: pilot.callsign, rank: pilot.rank } : null,
    x: slot === 1 ? -side : side,
    y: back,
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
    weaponCooldown: 0.6 + slot * 0.17,
    flares: flareMax(perks),
    flareMax: flareMax(perks),
    flareTimer: 0,
    missileWarn: 0,
    warned: false,
    moveX: 0,
    moveY: 0,
    wantBoost: false,
    think: slot * 0.08,
    pointTimer: 0,
    lock: null,
    stats: { escortKills: 0, escortDamage: 0, bossDamage: 0, damageTaken: 0 },
    alive: true,
  };
}

/** 출격 입력으로 런 상태를 만든다 */
export function createAirRun(launch: AirLaunch): AirState {
  const ufo = UFOS[launch.contact.ufoClass] ?? UFOS.scoutSmall;
  const stage = Math.max(0, launch.alienStage);
  const sc = AIR_RUN.stageScale;
  const craft = [createCraft(launch.interceptor, launch.pilot, 0)];
  for (const w of (launch.wing ?? []).slice(0, AIR_WING.maxCraft - 1)) {
    // 같은 기체를 두 번 넣은 잘못된 입력은 무시한다
    if (!craft.some((c) => c.id === w.interceptor.id)) craft.push(createCraft(w.interceptor, w.pilot, craft.length));
  }
  const wingSize = craft.length;
  const hpFracStart = Math.max(0.05, Math.min(1, launch.contact.bossHpFrac));
  // 편대가 커지면 모선 HP 는 조금만 올리고 나머지는 적의 수와 방향으로 어렵게 한다 (4.15)
  const stageMul = { hp: 1 + sc.hp * stage, shotSpeed: 1 + sc.shotSpeed * stage, spawnRate: 1 + sc.spawnRate * stage };
  const boss = makeMothership(ufo, stageMul.hp * (1 + AIR_WING.bossHpPer * (wingSize - 1)), hpFracStart);
  return {
    launch,
    ufo,
    get weapon() {
      return this.craft[0].weapon;
    },
    wingSize,
    wingOrder: 'escort',
    leadIdle: 0,
    formAngle: -Math.PI / 2,
    autoHeavy: false,
    missileHold: false,
    stageMul,
    foundryDamageMul: airFoundryDamageMul(launch.foundry),
    tick: 0,
    time: 0,
    phase: 'playing',
    stage: stageForHp(boss.hp / boss.maxHp),
    rng: new Rng(launch.seed),
    craft,
    escorts: [],
    boss,
    bossHpFracStart: hpFracStart,
    shots: [],
    beams: [],
    enemyShots: [],
    enemyMissiles: [],
    flares: [],
    get modules() {
      return this.craft[0].modules;
    },
    get skills() {
      return this.craft[0].skills;
    },
    get pilot() {
      return this.craft[0].pilot;
    },
    contactLeft: ufo.timeSec,
    pendingSwarms: ufo.swarms.slice(),
    pendingFormations: ufo.formations.slice(),
    pendingMines: ufo.mineFields.slice(),
    moveX: 0,
    moveY: 0,
    aimAngle: null,
    boostHeld: false,
    get lock() {
      return this.craft[0].lock;
    },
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
      partsDestroyed: 0,
      byWeapon: {},
      hitBy: {},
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
  const parts: BossPart[] = [];
  const addPart = (kind: BossPart['kind'], index: number) => {
    const d = BOSS_PARTS[kind];
    const partHp = Math.round((d.base + ufo.bossHp * d.frac) * hpMul);
    parts.push({ kind, index, hp: partHp, maxHp: partHp, radius: d.radius, hitFlash: 0, alive: true });
  };
  for (let i = 0; i < ufo.turrets.count; i++) addPart('turret', i);
  for (let i = 0; i < ufo.hangars; i++) addPart('hangar', i);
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
    launchHangars: [],
    parts,
    missileTimer: ENEMY_MISSILE.first,
    missileOpen: -1,
    missileMarks: [],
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
