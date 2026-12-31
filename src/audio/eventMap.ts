// 게임 이벤트 → 소리 매핑. 소리와 이벤트를 잇는 곳은 이 파일 하나다.
// 시뮬레이션 타입에 직접 묶이지 않도록 구조적 타입(RunView)으로 읽는다. 현재 main 의 단일 요원 런과
// 분대 시뮬레이션(soldierFired·soldierDowned 등)을 모두 받는다.
// Web Audio 를 모르는 순수 로직이라 단위 테스트로 검증한다.
import { blastSize, type HitMaterial } from './impact';
import type { TrackId } from './music';
import { SOUNDS, WEAPON_SOUND, isSoundId, type SoundId } from './sounds';
import { SHOUT_LIFE, SHOUT_MAX_ON_SCREEN, SHOUT_REPEAT_GAP } from '../presentation/tactical/reloadShout';

/** 소리 매핑에 필요한 이벤트 필드만 읽는다 (GameEvent 의 각 형태가 그대로 들어온다) */
export interface AudioEventLike {
  readonly type: string;
  readonly x?: number;
  readonly y?: number;
  readonly kind?: string;
  readonly index?: number;
  /** 지상: { result, reason }, 공중전: 'shotDown' 같은 문자열 */
  readonly outcome?: { readonly result: string; readonly reason?: string } | string;
  /** 전리품 재료 키 (ItemKey: 'alloy', 'fragment', 'specimen:<적 ID>' …) */
  readonly item?: string;
  readonly material?: string;
  /** 공중전 무장 부품 ID */
  readonly weapon?: string;
  /** 공중전 동료 기체의 일이면 true (결정 56) */
  readonly wing?: boolean;
  /** 공중전 모선이 불시착했다 (폭발 없이 내려앉음) */
  readonly soft?: true;
  /** 적 03 안정 ID (원거리·역할 포함, chapter-system 054be3a). 재질은 이것을 먼저 본다 */
  readonly stableId?: string;
  /** 챕터 보스 행동 (bossAction: brood·volley·link·pulse·wardCharge·ward·summon·ringCharge·ring·phase) */
  readonly action?: string;
  /** 공중전 편대 명령 (wingOrder: focus·escort·guard) */
  readonly order?: string;
  /** 장전 시간(초). 있으면 장전음 재생 배율을 맞춘다 */
  readonly duration?: number;
  /** 장전 이벤트의 대원 ID (index 가 없을 때 squad 에서 찾는다) */
  readonly soldierId?: string;
  /** 장전 시작 사유: 탄창이 비었으면 빈 격발음을 먼저 낸다. tactical 이면 내지 않는다 */
  readonly empty?: boolean;
  readonly tactical?: boolean;
  readonly reason?: string; // mindCancelled: damage·smoke·target
  /** 장전 끝: 쓰러짐·업기 등으로 끊겼으면 true */
  readonly interrupted?: boolean;
  readonly cancelled?: boolean;
  /** 한 발씩 넣는 총인가. false 면 산탄총 계열도 탄창 교체음을 낸다 (자동 산탄총) */
  readonly perShell?: boolean;
  /** 산탄총: 넣을 탄 수 (duration 과 함께 오면 한 발 간격을 계산한다) */
  readonly shells?: number;
  /** 공중전 폭발 원인 (shell·mine·boss·craft) */
  readonly source?: string;
  /** 기관총 예광탄 발 (결정 44) */
  readonly tracer?: boolean;
  /** 폭발 반경 */
  readonly radius?: number;
  /** 전술 폭발의 출처 (tacticBlast: chain·shell·mine·missile·well·drill·fire·droneShell·bomb) */
  readonly src?: string;
  /** 쏘아 올린 전술 ID (tacticLaunch) */
  readonly id?: string | number;
  /** 정예 적 (착탄·처치음, 결정 52) */
  readonly elite?: boolean;
  /** 보호막에 막힌 착탄 */
  readonly shielded?: boolean;
  /** 공중전 부스트(결정 42)·미사일 보류 켜짐·꺼짐 */
  readonly on?: boolean;
  /** 격추한 모선이 떨어지는 방식 (bossDestroyed: crash·breakup) */
  readonly fall?: string;
  /** 능력 발동 이벤트의 능력 ID (결정 31) */
  readonly abilityId?: string;
  /** 소형 장비 사용 이벤트의 장비 ID (결정 36) */
  readonly itemId?: string;
  /** 후송 호출 사유 (objective·abort·timeout), 연결선 끊긴 까닭 (linkBroken: source·smoke·target) */
  readonly cause?: string;
  /** 탑승 때 업고 탄 대원 index, 없으면 -1 */
  readonly carried?: number;
  /** 연달아 나가는 것의 몇 번째인가 (mechGrenade, 1부터)와 모두 몇 개인가 */
  readonly shot?: number;
  readonly of?: number;
  /** 지휘를 이어받은 대원 index, 없으면 -1. 원래 분대장이 돌아왔으면 back (commandHandover) */
  readonly to?: number;
  readonly back?: boolean;
  /** 막아서기에 모인 힘과 그 끝 (mechBlock) */
  readonly charge?: number;
  readonly chargeMax?: number;
  /** 무엇이 막았는가 (cellBlocked: shield·guard·cover). 다른 이벤트에서는 대원 index 다 */
  readonly by?: string | number;
  /** 한쪽으로 터지는 폭발 (기갑병의 기뢰) */
  readonly cone?: object;
  /** 감응이 걸린 적의 수 (psiCast) */
  readonly targets?: number;
  /** 통제체가 노린 대원 index 와 버텼는가 (mindStruck. psiCast 에서는 버틴 적의 수다) */
  readonly target?: number;
  readonly resisted?: boolean | number;
  /** 돔이 돌진을 막았으면 true, 탄이면 false (psiWardBlocked) */
  readonly dash?: boolean;
  /** 돔이 힘이 다해 깨졌으면 true, 때가 되어 걷혔으면 false (psiWardEnded) */
  readonly broken?: boolean;
}

export interface SoldierView {
  readonly x: number;
  readonly y: number;
  readonly state: string;
  readonly bleed: number;
  readonly stabilized?: boolean;
  readonly tier?: string;
  readonly id?: string;
  readonly weapon?: string;
  /** 든 총 (content/guns.ts GunId). 같은 계열이라도 총마다 소리 높이와 크기가 다르다 */
  readonly gun?: string;
  /** 장전 상태 (분대 시뮬레이션 18cf998). 있으면 끝 이벤트 없이도 상태로 장전을 따라간다 */
  readonly reloading?: boolean;
  readonly ammo?: number;
  readonly magazine?: number;
  /** 이번 장전(한 발씩이면 한 발)의 전체 시간 */
  readonly reloadTime?: number;
  /** 업고 있는 대원 index, 없으면 -1 (업는 동안 장전이 멈춘다) */
  readonly carrying?: number;
  /** 기관총 예열 0~1 (결정 44) */
  readonly spin?: number;
  /** 기갑병의 전투복 (18 문서 5절). lost = 부서져 조종사만 남았다, flameLeft = 방사기가 뿜는 남은 시간, dash = 돌격 주먹으로 나아가는 중 */
  readonly mech?: { readonly lost: boolean; readonly flameLeft: number; readonly dash: object | null };
  /** 멈춰 선 시간(초). 0 이면 걷는 중 */
  readonly stillTime?: number;
}

/** RunState 를 그대로 넘길 수 있는 읽기 전용 모양 */
export interface RunView {
  readonly events: readonly AudioEventLike[];
  readonly phase: string;
  readonly time?: number;
  readonly player?: { readonly x: number; readonly y: number };
  readonly squad?: readonly SoldierView[];
  readonly enemies?: { readonly length: number };
  /** 보스 체력으로 단계(1·2·3)를 나눠 음악 층과 전환음을 낸다 (결정 52) */
  readonly boss?: { readonly alive: boolean; readonly hp?: number; readonly maxHp?: number } | null;
  readonly balance?: { readonly run?: { readonly bossTime?: number; readonly fixedDt?: number } };
  /** 수송기 탈출 (결정 33): 접근·착륙 대기 중이면 음악을 긴급하게, 탑승 마감(waitUntilTick)이 가까우면 더 (결정 52) */
  readonly dropship?: { readonly phase: string; readonly waitUntilTick?: number } | null;
  /** 시뮬레이션 틱 (탑승 마감까지 남은 시간) */
  readonly tick?: number;
  /** 작전 장소 ID (전장 지형과 같은 이름, 환경음) */
  readonly site?: string;
  /** 지휘 (18 문서 4절): 지금 지휘하는 대원 index(공백이면 -1), 공백이 끝나기까지 남은 시간(초) */
  readonly command?: { readonly index: number; readonly handover: number } | null;
}

export interface SoundRequest {
  id: SoundId;
  pan?: number;
  gain?: number;
  variant?: number;
  /** 재생 배율 (연속 줍기 음높이, 장전 시간 맞춤) */
  rate?: number;
  /** 지정 시 이 key 로 도중에 끊을 수 있다 (DirectorOutput.stops) */
  key?: string;
  /** 지정 시 반복음 유지 키 (기관총) */
  sustain?: string;
  /** 거리 0~1 (멀수록 고역을 깎는다) */
  far?: number;
}

export interface DirectorOutput {
  sounds: SoundRequest[];
  music: TrackId | null;
  intensity: number;
  /** 긴급도 0~1 (탈출 시계 층). 없으면 0 */
  urgency?: number;
  /** 끊을 소리의 key (장전 중단) */
  stops?: string[];
}

type Placer = (x?: number, y?: number) => { pan?: number; gain?: number };

/** 화면 가로 절반(월드 단위). 이 거리에서 좌우로 최대한 치우친다 [잠정] */
const PAN_RANGE = 640;
const PAN_MAX = 0.7;
/** 이 거리 밖 소리는 최소 음량까지 줄어든다 */
const FAR = 1400;
const FAR_MIN_GAIN = 0.35;

/** 출혈 경고: 남은 시간이 이 값 이하면 위급 박동 */
export const BLEED_URGENT = 10;
/** 출혈 경고 박동 간격(초): 보통 / 위급 */
export const BLEED_INTERVAL = { normal: 1.5, urgent: 0.6 } as const;
/** 연속 수집으로 보는 간격(초) */
const XP_COMBO_GAP = 0.35;
/** 전리품 연속 줍기 간격(초) [잠정] */
const LOOT_COMBO_GAP = 0.6;
/** 뱀서 전환 [잠정]: 조각 줍기와 연쇄 폭발 소리의 최소 간격(초) */
const SHARD_GAP = 0.06;
const TACTIC_BLAST_GAP = 0.12;
/** 본부 지원 (19 문서 4절): 무전 신호와 다가오는 소리. 폭발·기총·상자는 아래의 이벤트가 따로 낸다 */
export const SQUAD_SKILL_SOUND: Readonly<Record<string, SoundId>> = {
  battery: 'squad_battery',
  breach: 'squad_breach',
  storm: 'squad_storm',
  sapper: 'squad_sapper',
  frost: 'squad_frost',
  drill: 'squad_drill',
};
/** 본부 지원의 폭발마다의 소리와 음높이 [잠정]. 공중 폭탄은 낮고 크게, 드론과 로켓은 가볍게 */
const SUPPORT_BLAST: Readonly<Record<string, readonly [SoundId, number, number]>> = {
  bomb: ['squad_shell', 0.82, 1.2],
  shell: ['squad_shell', 1, 1],
  rocket: ['squad_shell', 1.3, 0.75],
  drone: ['squad_mine', 1.15, 0.9],
  mine: ['squad_mine', 1, 1],
};
/** 지휘 명령 (18 문서 4절) */
export const ORDER_SOUND: Readonly<Record<string, SoundId>> = {
  order_charge: 'order_charge',
  order_advance: 'order_advance',
  order_barrage: 'order_barrage',
  order_fire: 'order_fire',
  order_focus: 'order_focus',
  order_hold: 'order_hold',
  order_fortify: 'order_fortify',
  order_cover: 'order_cover',
  order_link: 'order_link',
};
/** 기갑병의 발이 땅에 닿는 횟수(초당). 그림의 걸음(presentation/soldier/mechView.ts WALK_RATE 1.15바퀴, 한 바퀴에 두 걸음)과 맞춘다 */
const MECH_STEPS = 2.3;
/** 내 뒤로: 곁의 대원 몫까지 받아 낸 한 대는 더 낮고 크게 [잠정] */
const COVER_BLOCK = { rate: 0.8, gain: 1.3 } as const;
/** 막아서기의 힘이 다 모인 한 대는 조금 크게 [잠정] */
const FULL_BLOCK_GAIN = 1.2;
/** 전투복에서 조종사가 튀어나옴: 격납고 문이 열리는 압축 공기 소리를 높게 빌린다 [잠정] */
const EJECT_RATE = 1.35;
/** 감응 능력을 쓴 순간 (psiCast, 18 문서 6절) */
export const PSI_SOUND: Readonly<Record<string, SoundId>> = {
  psi_rupture: 'psi_rupture', // 떠 있던 무리가 떨어지는 순간은 psiSlam
  psi_courage: 'psi_courage',
  psi_dread: 'psi_dread', // 번지는 공포는 psiFearSpread
  psi_ward: 'psi_ward',
  psi_dominate: 'psi_dominate',
  psi_rift: 'psi_rift',
};
/** 여럿이 한꺼번에 또는 잇달아 오는 감응의 순간을 솎는 간격(초) [잠정] */
const PSI_GAP = { resist: 0.5, release: 0.5, spread: 0.24, push: 0.4 } as const;
/** 돔이 돌진을 막으면 탄보다 낮고 크게 [잠정] */
const DASH_BLOCK = { rate: 0.62, gain: 1.6 } as const;
/** 용기의 파동이 붙은 적을 밀어냄: 돔의 경계보다 조금 높고 작게 [잠정] */
const STEADY_PUSH = { rate: 1.19, gain: 0.85 } as const;
/**
 * 병과 스킬의 순간(classFx) → 소리 (18 문서 1절). null 은 같은 틱의 다른 이벤트가 이미 소리를 낸다.
 * nextRocket·sweep·stagger·ward 는 새 소리, burst 는 있는 소리를 쓴다.
 */
export const CLASS_FX_SOUND: Readonly<Record<string, { id: SoundId; rate?: number; gain?: number } | null>> = {
  blast: null, // 한 발마다 산탄 소리(soldierFired)가 난다
  slug: null, // 능력 발동(assault_slug)이 낸다
  breath: null, // 능력 발동(assault_dragon_breath)이 낸다
  guardian: { id: 'ability_counter', rate: 0.9 },
  holdOn: { id: 'ability_counter', rate: 0.7, gain: 1.1 },
  counter: null, // 능력 발동(assault_counter)이 낸다
  burst: { id: 'ability_counter', rate: 0.8, gain: 1.1 }, // 돌파 전문의 충격: 반격 충격과 같은 물리라 같은 소리를 낮고 크게
  nextRocket: { id: 'class_rocket' },
  sweep: { id: 'class_sweep' },
  precision: null, // 능력 발동(sniper_marksman)이 낸다
  stagger: { id: 'class_stagger' },
  execute: null, // 능력 발동(sniper_execute)이 낸다
  line: null, // 아래의 여럿은 능력 발동(ABILITY_SOUND)이 낸다
  lineShot: { id: 'class_stagger', rate: 1.2 },
  backblast: { id: 'smoke_pop', rate: 0.8 },
  topAttack: null,
  ring: null,
  shield: null,
  cover: null,
  lock: { id: 'class_stagger', rate: 0.8 },
  belt: null, // 능력 발동(heavy_ammo_belt)이 낸다
  breathHold: null,
  flare: null,
  watch: null,
  overdrive: null,
  ward: { id: 'class_ward' }, // 한 틱에 하나만. 두 명이 받으면 두 번 켜지는 변형
};
/** 전술을 쏘아 올리는 소리 (결정 100) */
const TACTIC_LAUNCH: Record<string, SoundId> = { barrage: 'tactic_call', seekers: 'tactic_launch', gravityWell: 'tactic_well', cryoField: 'tactic_smoke' };
/** 무겁게 터지는 폭발. 나머지는 가볍게 이어 터지는 소리다 */
const HEAVY_BLASTS: ReadonlySet<string> = new Set(['shell', 'well', 'drill', 'bomb']);
/** 무장 드론의 총성 간격(초)과 크기: 분대의 총소리를 덮지 않는다 */
const DRONE_SHOT = { gap: 0.14, gain: 0.3 };
/** 맵에서 주운 물건 (19 문서 5.2절). 응급 키트와 탄약 상자는 줍는 소리만 난다 */
const SUPPLY_USE: Record<string, SoundId> = { beacon: 'supply_rush', radio: 'supply_strike' };
/** 조각을 이어 주울 때 xp_pickup 변형의 순서. 끝없이 주워도 최고음에 붙지 않게 음계를 오르내린다 */
const SHARD_RUN = [0, 1, 2, 3, 4, 3, 2, 1] as const;

const TIERS = new Set(['conventional', 'laser', 'pulse']);

/** 이벤트 종류 → 고정 소리 (위치만 반영) */
const SIMPLE: Record<string, SoundId> = {
  playerHurt: 'soldier_hurt',
  soldierHurt: 'soldier_hurt',
  soldierDowned: 'soldier_downed',
  soldierPickedUp: 'carry',
  soldierDropped: 'drop',
  soldierStabilized: 'stabilized',
  soldierKilled: 'kia',
  squadHeal: 'squad_heal',
  fallbackHeal: 'squad_heal',
  pulse: 'pulse_wave',
  hordeShock: 'pulse_wave', // 보스 둘레의 무리가 밀려난다 (결정 98)
  levelUp: 'level_up',
  bossSpawned: 'boss_spawn',
  bossTelegraph: 'boss_telegraph',
  // 챕터 7 1부 → 2부 (chapter-system 054be3a)
  stageCleared: 'stage_change',
  // 연결선 (연결체 → 대상). 위치가 없어 화면 중앙에서 작게 낸다
  linkFormed: 'link_formed',
  bossDash: 'boss_dash',
  radio: 'radio',
  enemyAim: 'enemy_aim',
  enemyShot: 'enemy_shot',
  debrisCollected: 'debris',
  // 확산 저지: 전용 소리가 생기기 전까지 비슷한 소리를 빌린다 [잠정]
  nodeCut: 'debris',
  coreStopped: 'elite_suppressed',
  defuseFailed: 'shield_break',
  // 호송 [잠정]: 차량 피격은 자주 일어나 소리를 내지 않는다
  blockCleared: 'debris',
  vehicleArrived: 'elite_suppressed',
  vehicleDestroyed: 'shield_break',
  // 기지 방어전 [잠정]
  breachWarning: 'enemy_aim',
  breachOpened: 'stage_change',
  deviceLost: 'shield_break',
  allyArrived: 'radio',
  allyGroupLost: 'shield_break',
  // 실내 문 [잠정]: 벽에 맞은 탄은 자주 나와 소리를 내지 않는다
  doorMoved: 'debris',
  // 비행체 돌입 [잠정]
  hatchOpened: 'stage_change',
  consoleCut: 'debris',
  leaderEngaged: 'elite_spawn',
  leaderDown: 'elite_suppressed',
  doorBroken: 'shield_break',
  // 비밀 작전 [잠정]: 비슷한 소리를 빌린다
  covertAgent: 'debris',
  dataTaken: 'elite_suppressed',
  relayLost: 'shield_break',
  extractionOpen: 'extraction_open',
  eliteSpawned: 'elite_spawn',
  eliteSuppressed: 'elite_suppressed',
  shieldBroken: 'shield_break',
  cellBlocked: 'shield_break', // 체력 칸 규칙 (설계 17): 보호막이 한 번을 막음 [잠정]
  gearBlocked: 'shield_break', // 소형 장비가 한 번을 막음 (결정 101) [잠정]
  plateBroken: 'shield_break',
  shieldDown: 'shield_break', // 들고 선 방패 (19 문서 6절). 막을 때마다 나는 소리는 잦아서 내지 않는다 [잠정]
  shieldUp: 'item_ready',
  mistDeployed: 'smoke_pop',
  eliteSummon: 'elite_summon',
  critHit: 'crit_hit',
  soldierRevived: 'revive',
  smokeDeployed: 'smoke_pop',
  flashBurst: 'flash_bang',
  orderHeld: 'order_held', // 버텨라: 쓰러질 공격을 버텼다
  // 기갑병 (18 문서 5절)
  mechSlam: 'mech_slam',
  mechPunch: 'mech_punch',
  mechMist: 'mech_mist',
  mechShock: 'mech_shock',
  // 기술병의 설치물과 의무병의 드론 (19 문서 2.3) [잠정]
  turretPlaced: 'mine_armed',
  chargePlaced: 'mine_armed',
  claymoreBlast: 'explosion',
  crateUsed: 'reload_mag_in',
  turretFired: 'bot_shot',
  droneFired: 'bot_shot',
  droneCare: 'stabilized',
  droneEmp: 'mech_shock',
  psiSlam: 'psi_slam', // 떠 있던 무리가 내리꽂힘 (18 문서 6절)
  // 수송기 탈출 (결정 33, e57a766). 이륙은 기존 후송 완료(엔진 상승)음
  dropshipInbound: 'dropship_inbound',
  dropshipLanded: 'dropship_land',
};

/** 알지만 소리를 내지 않는 이벤트: 같은 틱의 다른 이벤트가 소리를 낸다 */
export const SILENT_EVENTS: ReadonlySet<string> = new Set([
  'coverFireStarted', // 같은 틱의 radio 가 소리를 낸다
  'allyDowned', // 아군 방어조: 한 사람씩은 조용히, 조가 무너질 때만 알린다 (allyGroupLost)
  'allyKilled',
  'vehicleHurt', // 호송 차량 피격: 0.5초마다 날 수 있다
  'soldierLeftBehind', // 같은 틱에 soldierKilled → kia
  'gelAppeared', // 같은 틱의 radio 가 소리를 낸다
  'gelSecured', // 같은 틱의 lootPicked 가 소리를 낸다
  'gelBroken', // 전용 소리는 아직 없다
  'gearReady', // 45초마다 날 수 있어 조용히: 고리로만 알린다
  'itemResult', // 장비의 결과: 글로만 알린다
  'shieldBlocked', // 초당 여러 번 날 수 있다
  'shieldShove', // 저절로 미는 것은 잦고, 버튼으로 민 것은 같은 틱의 itemUsed 가 소리를 낸다
  'squadThrust', // 같은 틱의 itemUsed 가 소리를 낸다
  'scanPulse', // 같은 틱의 itemUsed 가 소리를 낸다
  'plateDeployed', // 같은 틱의 itemUsed 가 소리를 낸다
  'geneTriggered', // 예비 심장은 soldierRevived 가 소리를 내고, 나머지는 전용 소리가 아직 없다
  'squadSkillDenied', // 단추 옆의 글로만 알린다
  'orderBlocked', // 같은 틱의 mechBlock 이 더 묵직하게 낸다
  'mechMineLaid', // 다섯이 한 틱에 놓인다: 같은 틱의 능력 발동(mech_mines)이 한 번에 낸다
  'mechRepaired', // 같은 틱의 soldierRevived 가 소리를 낸다
  'turretGone', // 자폭 장치면 explosion 이 낸다
  'cratePlaced', // 같은 틱의 turretPlaced 가 소리를 낸다
  'droneDive', // 같은 틱의 explosion 이 낸다
  'psiAllyStrike', // 지배된 무리가 0.6초마다 친다: 맞은 소리는 같은 틱의 enemyHit 이 낸다. 적의 탄 소리를 내면 위협으로 들린다
]);

/**
 * 소형 장비 사용(itemUsed) → 소리 (결정 36). null 은 다른 이벤트가 소리를 낸다.
 * 수류탄 폭발은 explosion, 연막탄 터짐은 smokeDeployed 가 따로 낸다.
 */
export const ITEM_SOUND: Readonly<Record<string, SoundId | null>> = {
  grenade: 'item_throw',
  alien_grenade: 'item_throw',
  flashbang: 'item_throw',
  stealth_smoke: 'item_throw',
  medkit: null, // 처치 완료 때 squadHeal → squad_heal
  combat_stim: 'item_stim',
  reflex_stim: 'item_stim',
  thrust_pack: 'item_stim',
  stun_device: 'elite_suppressed',
  mimic_sensor: 'ability_mark',
  brood_inhibitor: 'item_throw',
  deploy_plate: 'item_throw',
  riot_shield: 'mech_slam',
  carapace_shield: 'mech_slam',
};

export function itemSound(itemId: string | undefined): SoundId | null {
  if (itemId !== undefined && Object.prototype.hasOwnProperty.call(ITEM_SOUND, itemId)) return ITEM_SOUND[itemId] ?? null;
  return 'ability_generic';
}

// 장전 무전 잡음 제한 — 표현층 장전 외침(reloadShout.ts)과 같은 수치를 그대로 쓴다: 대원당 간격(SHOUT_REPEAT_GAP),
// 동시 개수(SHOUT_MAX_ON_SCREEN), '동시'로 세는 시간 창 = 말풍선 표시 시간(SHOUT_LIFE).
// reloadShout.ts 는 audio 를 가져오지 않는다(대원 음성은 tacticalControls 가 콜백으로 연결). 순환이 생기지 않게 이 관계를 유지한다.
/** 기관총 예열(spin 0~1)에 따른 한 발 재생 배율, 예광탄 발 음량 배율 [잠정] */
const MG_RATE_COLD = 0.92;
const MG_RATE_HOT = 1.04;
const TRACER_GAIN = 1.15;
/** 총마다 다른 총소리 (19 문서 3절): 계열 소리의 재생 배율과 크기. 가벼운 총은 높고 작게, 무거운 총은 낮고 크게 [잠정] */
export const GUN_VOICE: Readonly<Record<string, { rate: number; gain: number }>> = {
  battleRifle: { rate: 0.74, gain: 1.3 },
  carbine: { rate: 1.24, gain: 0.85 },
  pumpShotgun: { rate: 0.94, gain: 1.1 },
  autoShotgun: { rate: 1.22, gain: 0.72 },
  sniperRifle: { rate: 0.94, gain: 1.05 },
  dmr: { rate: 1.24, gain: 0.72 },
  lmg: { rate: 1.12, gain: 0.9 },
  hmg: { rate: 0.88, gain: 1.05 },
};
/** 음악 강도 [잠정]: 쓰러진 대원 1명당 더하는 값과 상한, 수송기 접근·대기 중 최소 강도 */
const CRISIS_PER_DOWNED = 0.15;
const CRISIS_MAX = 0.3;
export const EXTRACTION_INTENSITY = 0.9;
/** 기지 호출이 목표 달성이 아닐 때(철수·시간 초과) 신호음을 낮춘다 */
const EXTRACTION_ALT_RATE = 0.84;
/** 업힌 대원과 함께 타면 발걸음을 무겁게 */
const BOARD_CARRY_RATE = 0.82;

/**
 * 능력 발동(abilityTriggered) → 소리 (결정 31).
 * null 은 같은 순간 다른 이벤트가 이미 소리를 내는 능력이다(겹치지 않게 비워 둔다).
 * 목록에 없는 능력은 ability_generic.
 */
export const ABILITY_SOUND: Readonly<Record<string, SoundId | null>> = {
  heavy_rocket_launcher: null, // 발사마다 soldierFired(rocket) → rocket_launch (740c130)
  // 발동 순간의 발사대 고정·경보음. 6발 발사음은 soldierFired(rocket), 폭발은 explosion
  heavy_barrage: 'ability_barrage',
  support_medic_kit: null, // squadHeal → squad_heal
  support_long_smoke: null, // smokeDeployed → smoke_pop
  support_dense_smoke: null,
  support_rally: null, // soldierRevived → revive
  sniper_marksman: 'ability_focus', // 사격음(soldierFired)에 얹는다
  sniper_close_guard: 'ability_snap',
  sniper_chain_shot: 'ability_chain',
  sniper_mark: 'ability_mark',
  assault_close_quarters: 'ability_surge',
  assault_hold_on: 'ability_hold',
  // 결정 54 (8f52c3b). 자주 오는 투지는 소리 쪽 최소 간격으로 거른다
  assault_counter: 'ability_counter',
  assault_frenzy: 'ability_frenzy',
  assault_grit: 'ability_grit',
  heavy_spin_up: 'ability_spinup',
  sniper_execute: 'ability_execute',
  heavy_suppress: null, // classFx sweep → class_sweep
  support_combat_stim: 'item_stim', // 보호막을 걸었으면 classFx ward → class_ward 가 대신한다
  // 19 문서 2.3절 [잠정]: 있는 소리를 나눠 쓴다. 발사음·폭발음이 따로 나는 것은 null
  assault_slug: 'ability_counter',
  assault_dragon_breath: 'mech_flame_on',
  assault_guardian: null, // classFx guardian
  infantry_focus_fire: null, // classFx sweep → class_sweep
  infantry_cover_fire: 'ability_dash',
  infantry_grenade: null, // 유탄 발사음(soldierFired)과 폭발음
  infantry_finishing_grenade: null,
  infantry_flash_shell: null,
  infantry_grenade_volley: null,
  infantry_hold_line: 'ability_mark',
  infantry_unbroken: 'ability_spinup',
  rocketeer_guided: 'ability_mark',
  rocketeer_swarm: 'tactic_launch',
  rocketeer_top_attack: 'tactic_call',
  heavy_ammo_belt: 'ability_snap',
  heavy_gun_shield: 'ability_hold',
  heavy_ring_fire: 'ability_frenzy',
  heavy_ally_cover: 'ability_mark',
  sniper_finisher: 'ability_focus',
  sniper_flare: 'smoke_pop',
  sniper_breath: 'ability_focus',
  sniper_watch_zone: 'ability_mark',
  support_drone_dive: 'ability_dash',
  support_drone_emp: null, // droneEmp
  support_drone_overdrive: 'ability_surge',
  engineer_turret: null, // turretPlaced
  engineer_heavy_turret: null,
  engineer_claymore: null, // chargePlaced
  engineer_line_charge: null,
  engineer_barricade: null, // plateDeployed
  // 감응병 (18 문서 6절): 같은 틱의 psiCast 가 PSI_SOUND 로 낸다
  psi_rupture: null,
  psi_courage: null,
  psi_dread: null,
  psi_ward: null,
  psi_dominate: null,
  psi_rift: null,
  // 기갑병 (18 문서 5절)
  mech_guard: null, // mechSlam
  mech_charge_punch: 'mech_dash', // 닿는 순간은 mechPunch
  mech_flamer: 'mech_flame_on', // 이어지는 불길은 mechTicks 가 낸다
  mech_grenade: null, // mechGrenade 가 발마다
  mech_repair_mist: null, // mechMist
  mech_mines: 'mech_mines', // 터지는 소리는 explosion
  mech_shock: null, // mechShock
};

/** 능력 ID → 소리. null 이면 내지 않는다 */
export function abilitySound(abilityId: string | undefined): SoundId | null {
  if (abilityId === undefined) return 'ability_generic';
  return Object.prototype.hasOwnProperty.call(ABILITY_SOUND, abilityId) ? (ABILITY_SOUND[abilityId] ?? null) : 'ability_generic';
}

/** 표적 지시가 옮겨 갈 때 표적 지정음의 높이 [잠정] */
const ORDER_MOVED_RATE = 1.19;
/** 연쇄 저격이 이 간격(초) 안에 이어지면 음을 한 칸 올린다 */
const CHAIN_COMBO_GAP = 0.6;

/** 전리품 줍기 이벤트 이름 (결정 27, 시뮬레이션 쪽 이름 확정 전이라 후보를 모두 받는다) */
const LOOT_EVENTS = new Set(['lootPicked', 'materialPicked', 'itemPicked']);
/** 장전 시작 / 끝 / 산탄 한 발 (결정 28). reloadStart·reloadEnd 가 기본 이름, 나머지는 예전 후보 */
const RELOAD_EVENTS = new Set(['reloadStart', 'soldierReload', 'reloadStarted']);
const RELOAD_END_EVENTS = new Set(['reloadEnd', 'reloadEnded', 'reloadDone']);
const SHELL_EVENTS = new Set(['soldierShellLoaded', 'shellLoaded']);

/** 산탄총 한 발 간격(초) — 분대 설계 3.5 [잠정]. 장전 시작 후 첫 발까지 조금 띄운다 */
export const SHELL_INTERVAL = 0.4;
const SHELL_FIRST_DELAY = 0.2;
/** 끝 이벤트가 오지 않아도 이 시간이 지나면 장전 추적을 버린다 */
const RELOAD_TIMEOUT = 8;
/** 장전음을 빨리 감는 최대 배율. 카빈 직접 장전(약 1.7배)까지 그림과 맞는다 */
const RELOAD_RATE_MAX = 2;
/** 산탄 자동 박자 최대 수 (펌프 산탄총 10발 × 확장 탄창 1.5 × 대용량 탄창 1.25) */
const SHELL_MAX = 19;

interface ReloadTrack {
  /** squad 인덱스, 모르면 -1 */
  index: number;
  shotgun: boolean;
  energy: boolean;
  started: number;
  next: number;
  interval: number;
  left: number;
  /** 시뮬레이션이 산탄 한 발 이벤트를 직접 보내면 자동 박자를 끈다 */
  explicit: boolean;
  /** 대원 상태(reloading·ammo)로 따라가는 중이면 마지막으로 본 탄 수. 아니면 -1 */
  lastAmmo: number;
}

/** 아군 방어조 총성의 음량 배율 [잠정] */
const ALLY_FIRE_GAIN = 0.35;

/** 이 매핑이 아는 이벤트 종류 (테스트에서 GameEvent 와 대조) */
export const HANDLED_EVENTS: readonly string[] = [
  ...Object.keys(SIMPLE),
  'enemyKilled',
  'enemyHit',
  'explosion',
  'dropshipTakeoff',
  'coverShot',
  'bossPhase',
  'bossAction',
  'linkBroken',
  'soldierFired',
  'allyFired',
  'xpPicked',
  'shardPicked',
  'squadLevelUp',
  'tacticOffered',
  'tacticPicked',
  'tacticBlast',
  'tacticBeam',
  'tacticFan',
  'tacticStrafe',
  'droneShot',
  'tacticLaunch',
  'tacticCombo',
  'propBroken',
  'supplyPicked',
  'airdropCalled',
  'airdropLanded',
  'supplyOpened',
  'squadSkill',
  'squadBlast',
  'squadGun',
  'squadSupply',
  'commandOrder',
  'commandHandover',
  'orderMoved',
  'mechBlock',
  'mechGrenade',
  'mechEjected',
  'mindAim',
  'mindStruck',
  'mindCancelled',
  'psiCast',
  'psiResisted',
  'psiEnded',
  'psiSteadyPush',
  'psiWardBlocked',
  'psiWardEnded',
  'psiFearSpread',
  'psiWardPush',
  'classFx',
  'runEnded',
  'abilityTriggered',
  'extractionCalled',
  'soldierBoarded',
  'itemUsed',
  'itemFailed',
  ...SILENT_EVENTS,
  ...LOOT_EVENTS,
  ...RELOAD_EVENTS,
  ...RELOAD_END_EVENTS,
  ...SHELL_EVENTS,
];

/** 빈 격발음: 에너지 무기는 전지 꺼짐, 재래식은 딸깍 */
export function dryFireSound(tier: string | undefined): SoundId {
  return tier === 'laser' || tier === 'pulse' ? 'dry_fire_cell' : 'dry_fire';
}

/** 재료 키 → 줍기 소리. 'specimen:<적 ID>' 처럼 접두어가 붙은 키는 접두어로 고른다 */
export function lootSound(item: string | undefined): SoundId {
  const key = (item ?? '').split(':')[0];
  switch (key) {
    case 'sample':
    case 'gel':
      return 'loot_sample';
    case 'fragment':
      return 'loot_fragment';
    case 'core':
    case 'craft':
      return 'loot_core';
    case 'rare':
      return 'loot_rare';
    case 'specimen':
    case 'captive':
      return 'loot_specimen';
    case 'weapon':
    case 'artifact':
      return 'loot_heavy';
    default:
      return 'loot_alloy';
  }
}

/**
 * 장전 단계 이벤트 (결정 73, presentation/soldier/reloadSteps.ts 의 ReloadStepEvent 와 같은 모양).
 * audio 가 표현층을 가져오지 않도록 필요한 칸만 적는다.
 */
export interface ReloadStepLike {
  readonly step: string;
  readonly index: number;
  readonly x?: number;
  readonly y?: number;
  /** 'mag'·'sniper'·'belt'·'cell'·'shell' */
  readonly cue: string;
  readonly tier?: string;
  /** 기준 길이보다 몇 배 빠른가. 소리 재생 배율로 쓴다 */
  readonly speed?: number;
}

const CUE_STEP_SOUND: Readonly<Record<string, Partial<Record<string, SoundId>>>> = {
  mag: { release: 'reload_mag_release', out: 'reload_mag_out', in: 'reload_mag_in', rack: 'reload_mag_rack', ready: 'reload_mag_ready' },
  sniper: { release: 'reload_sniper_release', out: 'reload_sniper_out', in: 'reload_sniper_in', rack: 'reload_sniper_rack', ready: 'reload_sniper_ready' },
  belt: { release: 'reload_belt_release', out: 'reload_belt_out', feed: 'reload_belt_feed', in: 'reload_belt_in', rack: 'reload_belt_rack', ready: 'reload_belt_ready' },
  cell: { release: 'reload_cell_release', out: 'reload_cell_out', in: 'reload_cell_in', rack: 'reload_cell_rack', ready: 'reload_cell_ready' },
};
/** 다음 단계까지 이어지는 긴 단계 소리: 장전이 멈추면(stop) 끊을 수 있게 대원 key 를 붙인다 */
const LONG_STEP_SOUNDS = new Set<SoundId>(['reload_belt_feed', 'reload_cell_rack', 'reload_sniper_rack', 'reload_pump']);

/** 장전 단계 → 단계 소리. stop 과 소리 없는 단계는 null. 에너지 산탄총은 밀어 넣기·펌프 대신 한 발 충전음만 낸다 */
export function reloadStepSound(cue: string, step: string, tier: string | undefined): SoundId | null {
  const energy = tier === 'laser' || tier === 'pulse';
  if (cue === 'shell') {
    if (step === 'push') return energy ? null : 'reload_shell_push';
    if (step === 'shell') return energy ? 'reload_cell_shell' : 'reload_shell';
    if (step === 'pump') return energy ? null : 'reload_pump';
    return null;
  }
  return CUE_STEP_SOUND[cue]?.[step] ?? null;
}

/** 장전 시작음. 산탄총은 한 발씩(SHELL_EVENTS) 내므로 시작음이 없다 */
export function reloadSound(weapon: string | undefined, tier: string | undefined, shell: boolean): SoundId | null {
  const energy = tier === 'laser' || tier === 'pulse';
  if (shell) return energy ? 'reload_cell_shell' : 'reload_shell';
  if (weapon === 'shotgun' || weapon === 'rocket' || weapon === 'grenade') return null;
  if (energy) return 'reload_cell';
  if (weapon === 'mg') return 'reload_belt';
  if (weapon === 'sniperRifle') return 'reload_sniper';
  return 'reload_mag';
}

/** 5음 음계(반음): 연속 줍기마다 한 칸씩 올라간다 */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];

/** 연속 줍기 단계 세기. gap 안에 다시 주우면 한 칸 오르고, 아니면 처음으로 */
export class PickupCombo {
  private n = 0;
  private last = -1;
  constructor(
    private readonly gap: number,
    private readonly max: number,
  ) {}
  next(time: number): number {
    this.n = this.last >= 0 && time - this.last <= this.gap ? Math.min(this.max, this.n + 1) : 0;
    this.last = time;
    return this.n;
  }
  reset(): void {
    this.n = 0;
    this.last = -1;
  }
}

/** 단계 → 재생 배율 */
export function comboRate(step: number): number {
  return Math.pow(2, PENTA[Math.min(step, PENTA.length - 1)] / 12);
}

/** 사격 이벤트 → 소리. 무기 종류와 단계로 고른다. 기갑병의 기관포는 기관총(mg)으로 오므로 mech 로 가른다 */
export function fireSound(kind: string | undefined, tier: string | undefined, mech = false): { id: SoundId; loop: boolean } | null {
  if (kind === 'rocket' || kind === 'grenade') return { id: 'rocket_launch', loop: false };
  const prefix = kind === 'mg' && mech ? 'fire_cannon' : kind ? WEAPON_SOUND[kind as keyof typeof WEAPON_SOUND] : undefined;
  if (!prefix) return null;
  const t = tier && TIERS.has(tier) ? tier : 'conventional';
  const id = `${prefix}_${t}`;
  // 반복음(loop)을 쓰는 무기는 지금 없다. 기관총도 예열 박자를 따르도록 한 발씩 낸다 (결정 44)
  return isSoundId(id) ? { id, loop: false } : null;
}

/** 맞은 대상 → 착탄음 (결정 52) */
const HIT_SOUND: Record<HitMaterial, SoundId> = { flesh: 'hit', armor: 'hit_armor', mech: 'hit_mech', shield: 'hit_shield' };
/** 적 종류 → 재질 [잠정]. 표에 없는 종류는 이름으로 기계형을 고르고, 나머지는 살 */
/**
 * 적 재질 [잠정]. 03 안정 ID(stableId)와 표시 외형(kind)을 함께 받는다 (03 문서 기준, chapter-system 확인).
 * 살: 추격·질주·산성 원거리·번식체·번식 모체·연결체(정신 연결 보병)·둥지 통제체(정신 생체)
 * 장갑: 거구·간수·침공 지휘관. 주재체·근원체는 정신 생체지만 보스라 맞는 무게를 위해 장갑으로 둔다(판단)
 * 기계: 거점 구조물·중보행 포대
 */
const ENEMY_MATERIAL: Record<string, HitMaterial> = {
  chaser: 'flesh',
  runner: 'flesh',
  spitter: 'flesh',
  infector: 'flesh',
  brood_mother: 'flesh',
  brute: 'armor',
  boss: 'armor',
  warden: 'armor',
  invasion_leader: 'armor',
  overseer: 'armor',
  origin: 'armor',
  outpost_spire: 'mech',
  walker: 'mech',
  linker: 'flesh',
  nest_controller: 'flesh',
};

export function hitMaterial(ev: AudioEventLike): HitMaterial {
  if (ev.shielded) return 'shield';
  const kind = ev.kind ?? '';
  const m = ENEMY_MATERIAL[ev.stableId ?? ''] ?? ENEMY_MATERIAL[kind];
  if (m) return ev.elite && m === 'flesh' ? 'armor' : m;
  if (/drone|mech|sentry|walker|turret|machine/i.test(kind)) return 'mech';
  return ev.elite ? 'armor' : 'flesh';
}

/**
 * 챕터 보스 행동 → 소리 [잠정]. 준비 자세(…Charge)는 보스 예고(경보 경로), 'phase' 는 bossPhase 가 따로 낸다.
 */
export const BOSS_ACTION_SOUND: Readonly<Record<string, { id: SoundId; rate?: number }>> = {
  brood: { id: 'elite_summon', rate: 0.85 },
  summon: { id: 'elite_summon' },
  volley: { id: 'enemy_shot', rate: 0.8 },
  link: { id: 'boss_link' },
  pulse: { id: 'boss_pulse' },
  wardCharge: { id: 'boss_telegraph' },
  ringCharge: { id: 'boss_telegraph', rate: 0.9 },
  ward: { id: 'shield_deploy' },
  ring: { id: 'boss_pulse', rate: 0.75 },
};

/** 보스 단계 경계 (체력 비율) [잠정]: 66% 이하 2단계, 33% 이하 3단계 */
export const BOSS_PHASE_EDGES = [0.66, 0.33] as const;
/** 보스 단계별 음악 강도: 단계마다 층이 더해진다 (보스 곡 문턱 0.45·0.7·0.92) */
export const BOSS_PHASE_INTENSITY = [0.5, 0.78, 1] as const;

export function bossPhaseOf(boss: RunView['boss']): number {
  if (!boss || !boss.alive) return 0;
  if (!boss.maxHp || boss.hp === undefined) return 1;
  const f = boss.hp / boss.maxHp;
  return f <= BOSS_PHASE_EDGES[1] ? 3 : f <= BOSS_PHASE_EDGES[0] ? 2 : 1;
}

/** 탈출 긴급도 [잠정]: 접근 0.4 · 착륙 대기 0.7 · 탑승 마감 DEADLINE_SEC 초 전부터 1 */
export const URGENCY = { inbound: 0.4, landed: 0.7, deadline: 1 } as const;
export const DEADLINE_SEC = 6;

export function extractionUrgency(run: RunView): number {
  const d = run.dropship;
  if (!d) return 0;
  if (d.phase === 'inbound') return URGENCY.inbound;
  if (d.phase !== 'landed') return 0;
  const dt = run.balance?.run?.fixedDt ?? 1 / 60;
  // 착륙 전 waitUntilTick 은 -1 (chapter-system 054be3a)
  if (d.waitUntilTick !== undefined && d.waitUntilTick >= 0 && run.tick !== undefined && (d.waitUntilTick - run.tick) * dt <= DEADLINE_SEC) return URGENCY.deadline;
  return URGENCY.landed;
}

export function killSound(kind: string | undefined): SoundId {
  if (kind === 'boss') return 'boss_death';
  if (kind === 'brute') return 'enemy_death_big';
  return 'enemy_death';
}

export function endSound(outcome: AudioEventLike['outcome']): SoundId {
  if (typeof outcome === 'string') return outcome === 'shotDown' ? 'victory' : outcome === 'aborted' ? 'radio' : 'defeat';
  if (outcome?.result !== 'victory') return 'defeat';
  return outcome.reason === 'extracted' ? 'extraction_complete' : 'victory';
}

/**
 * 런 한 프레임의 상태를 읽어 낼 소리와 음악을 정한다.
 * 이벤트 외에 상태에서 읽는 것: 쓰러진 대원의 출혈 박동, 레벨업 선택 완료(단계 전환), 음악 곡·강도.
 */
export class RunAudioDirector {
  private lastPhase = '';
  /** 대원 index → 다음 박동을 낼 남은 출혈 시간 */
  private bleedMark = new Map<number, number>();
  private readonly reloads = new Map<string, ReloadTrack>();
  private readonly xp = new PickupCombo(XP_COMBO_GAP, 4);
  private readonly shards = new PickupCombo(XP_COMBO_GAP, Infinity);
  private shardAt = -1;
  private tacticBlastAt = -1;
  private droneShotAt = -1;
  private readonly loot = new PickupCombo(LOOT_COMBO_GAP, PENTA.length - 1);
  private readonly chain = new PickupCombo(CHAIN_COMBO_GAP, 3);
  /** 장전 무전: 대원 index → 마지막 시각, 최근 시작 시각들 */
  private readonly radioLast = new Map<number, number>();
  private radioRecent: number[] = [];
  /** 지난 프레임의 보스 단계 (0 = 보스 없음) */
  private bossPhase = 0;
  /** 시뮬레이션이 bossPhase 이벤트를 낸 적이 있으면 체력으로 추정한 전환음은 끈다 (겹치지 않게) */
  private phaseEvents = false;
  /** 이번 프레임에 장전 단계 이벤트를 받았는가 (받으면 예전 장전음 추정은 쉰다) */
  private stepDriven = false;
  /** 지난 프레임에 지휘하던 대원 index (-1 = 없음). 지휘 공백은 이벤트가 없어 상태에서 읽는다 */
  private commander = -1;
  /** 기갑병 걸음의 지난 박자 */
  private mechBeat = 0;
  /** 솎는 소리마다 마지막으로 낸 시각 (often) */
  private readonly lastAt = new Map<string, number>();

  reset(): void {
    this.lastPhase = '';
    this.bossPhase = 0;
    this.phaseEvents = false;
    this.bleedMark.clear();
    this.reloads.clear();
    this.xp.reset();
    this.shards.reset();
    this.shardAt = this.tacticBlastAt = this.droneShotAt = -1;
    this.loot.reset();
    this.chain.reset();
    this.radioLast.clear();
    this.radioRecent = [];
    this.commander = -1;
    this.lastAt.clear();
    this.mindAims.clear();
  }

  /** 정신 공격을 노리고 있는 통제체의 자리 (예고음을 끊고, 끊긴 소리를 그 자리에서 낸다) */
  private readonly mindAims = new Map<string | number, { x?: number; y?: number }>();

  /** 예고음을 끊고 노리던 자리를 돌려준다. 노리고 있지 않았으면 null */
  private endMindAim(id: string | number | undefined, stops: string[]): { x?: number; y?: number } | null {
    const at = id === undefined ? undefined : this.mindAims.get(id);
    if (id === undefined || !at) return null;
    this.mindAims.delete(id);
    stops.push(`mind:${id}`);
    return at;
  }

  /** key 의 소리를 낸 지 gap 초가 안 됐으면 true. 아니면 지금 낸 것으로 적는다. 여럿이 한 틱에 와도 하나만 낸다 */
  private often(key: string, gap: number, time: number): boolean {
    const last = this.lastAt.get(key);
    if (last !== undefined && time >= last && time - last < gap) return true;
    this.lastAt.set(key, time);
    return false;
  }

  /** 장전 무전 잡음을 낼 수 있는가 (대원당 간격·동시 개수) */
  private radioOk(index: number, time: number): boolean {
    const last = this.radioLast.get(index);
    if (last !== undefined && time - last < SHOUT_REPEAT_GAP && time >= last) return false;
    this.radioRecent = this.radioRecent.filter((t) => time - t < SHOUT_LIFE && time >= t);
    if (this.radioRecent.length >= SHOUT_MAX_ON_SCREEN) return false;
    this.radioLast.set(index, time);
    this.radioRecent.push(time);
    return true;
  }

  /** 듣는 위치: 분대 활동 대원의 중심, 없으면 플레이어 */
  private listener(run: RunView): { x: number; y: number } {
    const squad = run.squad;
    if (squad && squad.length) {
      let x = 0;
      let y = 0;
      let n = 0;
      for (const s of squad) {
        if (s.state === 'active' || s.state === 'carried') {
          x += s.x;
          y += s.y;
          n++;
        }
      }
      if (n) return { x: x / n, y: y / n };
    }
    return run.player ?? { x: 0, y: 0 };
  }

  /**
   * steps: 이 프레임의 장전 단계 이벤트 (결정 73). 넘기면 장전음은 단계마다 나고,
   * 예전 방식(장전 시작에 통째 소리, 산탄 한 발·펌프 추정)은 끈다. 빈 탄창 격발음·무전 잡음은 그대로 장전 시작에서 낸다.
   */
  update(run: RunView, steps?: readonly ReloadStepLike[]): DirectorOutput {
    this.stepDriven = steps !== undefined;
    const out: SoundRequest[] = [];
    const stops: string[] = [];
    const ear = this.listener(run);
    const place = (x: number | undefined, y: number | undefined): { pan?: number; gain?: number; far?: number } => {
      if (x === undefined || y === undefined) return {};
      const dx = x - ear.x;
      const dy = y - ear.y;
      const d = Math.hypot(dx, dy);
      return {
        pan: Math.max(-PAN_MAX, Math.min(PAN_MAX, (dx / PAN_RANGE) * PAN_MAX)),
        gain: Math.max(FAR_MIN_GAIN, 1 - d / FAR),
        // 거리감 (결정 52): 멀수록 고역이 깎인다
        far: Math.min(1, d / FAR),
      };
    };
    const soldierAt = (i: number | undefined): SoldierView | undefined => (i === undefined ? undefined : run.squad?.[i]);
    const time = run.time ?? 0;
    // 기갑병이 한 대를 막으면 mechBlock 과 함께 cellBlocked·soldierHurt·playerHurt 가 같은 틱에 온다. 막는 쇳소리 하나만 남긴다
    const guarded = new Set<number | undefined>();
    const covered = new Set<number | undefined>();
    let hurt = false;
    // 의무병이 이번 틱에 건 보호막의 수 (이중 방호는 둘)
    const wards = new Map<number | undefined, number>();
    for (const ev of run.events) {
      if (ev.type === 'classFx' && ev.kind === 'ward') wards.set(ev.index, (wards.get(ev.index) ?? 0) + 1);
      if (ev.type === 'mechBlock') guarded.add(ev.index);
      else if (ev.type === 'orderBlocked') covered.add(ev.index);
      else if (ev.type === 'soldierHurt') hurt = true;
    }

    for (const ev of run.events) {
      if (ev.type === 'playerHurt' && hurt) continue; // 언제나 soldierHurt 와 한 쌍이다
      if ((ev.type === 'soldierHurt' || ev.type === 'cellBlocked') && (guarded.has(ev.index) || ev.by === 'cover')) continue;
      const simple = SIMPLE[ev.type];
      if (simple) {
        const s = soldierAt(ev.index);
        out.push({ id: simple, ...place(ev.x ?? s?.x, ev.y ?? s?.y) });
        if (ev.type === 'soldierDowned' && ev.index !== undefined) this.bleedMark.delete(ev.index);
        continue;
      }
      switch (ev.type) {
        case 'enemyKilled':
          this.endMindAim(ev.id, stops); // 노리던 통제체가 죽으면 예고음도 끊긴다. 죽는 소리가 대신한다
          out.push({ id: ev.elite && ev.kind !== 'boss' ? 'enemy_death_elite' : killSound(ev.kind), ...place(ev.x, ev.y) });
          break;
        case 'linkBroken':
          // 연막으로 끊기면 부드럽게, 연결체·대상이 죽어 끊기면 날카롭게
          out.push({ id: 'link_broken', ...(ev.cause === 'smoke' ? { rate: 0.85, gain: 0.7 } : {}) });
          break;
        case 'bossPhase':
          // 근원체 66%·33% (chapter-system 054be3a)
          this.phaseEvents = true;
          out.push({ id: 'boss_phase', ...place(ev.x, ev.y) });
          break;
        case 'bossAction': {
          const a = BOSS_ACTION_SOUND[ev.action ?? ''];
          if (a) out.push({ id: a.id, ...(a.rate ? { rate: a.rate } : {}), ...place(ev.x, ev.y) });
          break;
        }
        case 'dropshipTakeoff':
          // 엔진 상승음 + 긴장을 푸는 짧은 테마 (결정 52)
          out.push({ id: 'extraction_complete', ...place(ev.x, ev.y) });
          out.push({ id: 'theme_takeoff' });
          break;
        case 'coverShot':
          // 수송기 기관포 (결정 99): 쏘는 동안 반복음 하나를 이어 간다. 한 번 드르륵 쏘고 쉴 때 꼬리가 남는다
          out.push({ id: 'dropship_cannon', sustain: 'cover', ...place(ev.x, ev.y) });
          break;
        case 'enemyHit':
          out.push({ id: HIT_SOUND[hitMaterial(ev)], ...place(ev.x, ev.y) });
          break;
        case 'explosion': {
          if (ev.cone) {
            out.push({ id: 'mech_mine_blast', ...place(ev.x, ev.y) });
            break;
          }
          const size = blastSize(ev.radius);
          out.push({ id: size === 'small' ? 'explosion_small' : size === 'large' ? 'explosion_large' : 'explosion', ...place(ev.x, ev.y) });
          break;
        }
        case 'allyFired': {
          // 아군 방어조의 총성은 작게: 분대의 총소리를 덮지 않는다
          const f = fireSound('rifle', 'conventional');
          const at = place(ev.x, ev.y);
          if (f) out.push({ id: f.id, ...at, gain: (at.gain ?? 1) * ALLY_FIRE_GAIN });
          break;
        }
        case 'soldierFired': {
          const s = soldierAt(ev.index);
          const f = fireSound(ev.kind, s?.tier, s?.mech !== undefined && !s.mech.lost);
          if (!f) break;
          const req: SoundRequest = { id: f.id, ...place(ev.x ?? s?.x, ev.y ?? s?.y) };
          if (f.loop) req.sustain = `mg:${ev.index ?? 0}`;
          // 기관총: 예열될수록 살짝 높게(총열 회전), 예광탄 발은 조금 크게
          if (ev.kind === 'mg' && s?.spin !== undefined) req.rate = MG_RATE_COLD + (MG_RATE_HOT - MG_RATE_COLD) * s.spin;
          if (ev.tracer) req.gain = (req.gain ?? 1) * TRACER_GAIN;
          const voice = s?.mech && !s.mech.lost ? undefined : GUN_VOICE[s?.gun ?? ''];
          if (voice && ev.kind !== 'rocket' && ev.kind !== 'grenade') {
            req.rate = (req.rate ?? 1) * voice.rate;
            req.gain = (req.gain ?? 1) * voice.gain;
          }
          out.push(req);
          break;
        }
        case 'xpPicked': {
          // 연속 수집이면 음계를 한 칸씩 올린다
          out.push({ id: 'xp_pickup', variant: this.xp.next(time) });
          break;
        }
        // 뱀서 전환: 조각은 한 틱에 여러 개를 줍고 폭발도 여럿이 겹치므로 시간 간격으로 솎는다
        case 'shardPicked':
          if (time - this.shardAt < SHARD_GAP && time >= this.shardAt) break;
          this.shardAt = time;
          out.push({ id: 'xp_pickup', variant: SHARD_RUN[this.shards.next(time) % SHARD_RUN.length] });
          break;
        // 분대 레벨 상승. 같은 프레임에 전술 고르기가 열리면 더 큰 전용 소리 하나로 바꾼다
        case 'squadLevelUp':
          out.push({ id: run.events.some((e) => e.type === 'tacticOffered') ? 'level_up_tactic' : 'level_up' });
          break;
        // 고른 순간의 소리는 아래 phase 전환이 낸다. 이어서 또 고르느라 phase 가 'levelup' 에 머물 때만 여기서 낸다
        case 'tacticPicked':
          if (run.phase === 'levelup') out.push({ id: 'card_select' });
          break;
        case 'tacticBlast':
          if (ev.src === 'fire') {
            out.push({ id: 'tactic_flame', ...place(ev.x, ev.y) });
            break;
          }
          if (time - this.tacticBlastAt < TACTIC_BLAST_GAP && time >= this.tacticBlastAt) break;
          this.tacticBlastAt = time;
          out.push({ id: HEAVY_BLASTS.has(ev.src ?? '') ? 'tactic_shell' : 'chain_pop', ...place(ev.x, ev.y) });
          break;
        // 저격과 소사는 한 틱에 여러 개가 나온다. 솎는 일은 소리의 최소 간격이 한다
        case 'tacticBeam':
          out.push({ id: 'tactic_beam', ...place(ev.x, ev.y) });
          break;
        case 'tacticFan':
          out.push({ id: 'tactic_shell', ...place(ev.x, ev.y) });
          break;
        case 'tacticStrafe':
          out.push({ id: 'tactic_arc', ...place(ev.x, ev.y) });
          break;
        case 'droneShot': {
          if (time - this.droneShotAt < DRONE_SHOT.gap && time >= this.droneShotAt) break;
          this.droneShotAt = time;
          const f = fireSound('rifle', 'conventional');
          const at = place(ev.x, ev.y);
          if (f) out.push({ id: f.id, ...at, gain: (at.gain ?? 1) * DRONE_SHOT.gain });
          break;
        }
        // 맵에서 줍는 물건과 공중 투하 (19 문서 5.2절)
        case 'propBroken':
          out.push({ id: 'supply_break', ...place(ev.x, ev.y) });
          break;
        case 'supplyPicked': {
          out.push({ id: 'supply_pick' });
          const id = SUPPLY_USE[String(ev.kind)];
          if (id) out.push({ id });
          break;
        }
        case 'airdropCalled':
          out.push({ id: 'supply_call' });
          break;
        case 'airdropLanded':
          out.push({ id: 'supply_land', ...place(ev.x, ev.y) });
          break;
        case 'supplyOpened':
          out.push({ id: 'supply_open' });
          break;
        case 'tacticLaunch': {
          const id = TACTIC_LAUNCH[String(ev.id)];
          if (id) out.push({ id, ...place(ev.x, ev.y) });
          break;
        }
        case 'tacticCombo':
          out.push({ id: 'tactic_combo' });
          break;
        // 분대 스킬은 분대 한가운데, 곧 듣는 자리에서 난다
        case 'squadSkill': {
          const id = SQUAD_SKILL_SOUND[String(ev.id)];
          if (id) out.push({ id });
          break;
        }
        // 지원의 폭발은 전술 폭발과 간격을 나눠 쓰지 않는다 (묻히지 않게). 상자의 충격은 squadSupply 가 낸다
        case 'squadBlast': {
          const blast = SUPPORT_BLAST[String(ev.src)];
          if (!blast) break;
          const at = place(ev.x, ev.y);
          out.push({ id: blast[0], ...at, rate: blast[1], gain: (at.gain ?? 1) * blast[2] });
          break;
        }
        case 'squadGun':
          out.push({ id: 'squad_gun', ...place(ev.x, ev.y) });
          break;
        case 'squadSupply':
          out.push({ id: 'squad_crate', ...place(ev.x, ev.y) });
          break;
        case 'commandOrder': {
          const id = ORDER_SOUND[String(ev.id)];
          if (id) out.push({ id, ...place(ev.x, ev.y) });
          break;
        }
        // 이어받을 대원이 없으면(to -1) 지휘 공백 소리가 이미 알렸다
        case 'commandHandover':
          if (ev.back) out.push({ id: 'command_back', ...place(ev.x, ev.y) });
          else if ((ev.to ?? -1) >= 0) out.push({ id: 'command_acting', ...place(ev.x, ev.y) });
          break;
        // 막아서기: 힘이 모일수록 음이 오르고, 다 모이면 조금 크게
        case 'mechBlock': {
          const at = place(ev.x, ev.y);
          const cover = covered.has(ev.index) ? COVER_BLOCK : { rate: 1, gain: 1 };
          const full = ev.charge !== undefined && ev.charge === ev.chargeMax ? FULL_BLOCK_GAIN : 1;
          out.push({ id: 'mech_block', ...at, rate: comboRate((ev.charge ?? 1) - 1) * cover.rate, gain: (at.gain ?? 1) * cover.gain * full });
          break;
        }
        case 'mechGrenade':
          out.push({ id: 'mech_grenade', variant: (ev.shot ?? 1) - 1, ...place(ev.x, ev.y) });
          break;
        case 'mechEjected':
          out.push({ id: 'hangar_open', rate: EJECT_RATE, ...place(ev.x, ev.y) });
          break;
        // 통제체의 정신 공격: 예고는 통제체 자리에서, 결과는 맞은 대원 자리에서 난다
        case 'mindAim':
          if (ev.id !== undefined) this.mindAims.set(ev.id, { x: ev.x, y: ev.y });
          out.push({ id: 'mind_aim', key: `mind:${ev.id}`, ...place(ev.x, ev.y) });
          break;
        case 'mindStruck': {
          this.endMindAim(ev.id, stops);
          const s = soldierAt(ev.target);
          out.push({ id: ev.resisted ? 'mind_resisted' : 'mind_struck', ...place(s?.x, s?.y) });
          break;
        }
        case 'mindCancelled': {
          const at = this.endMindAim(ev.id, stops);
          if (ev.reason === 'target') break; // 대원이 쓰러져 멈춘 것은 막아 낸 것이 아니다. 쓰러지는 소리가 난다
          const p = place(at?.x, at?.y);
          out.push({ id: 'mind_cancelled', ...p, ...(ev.reason === 'smoke' ? { rate: 0.85, gain: (p.gain ?? 1) * 0.7 } : {}) });
          break;
        }
        // 아무도 걸리지 않았으면(모두 버팀) 나가는 소리 대신 버티는 소리만 낸다: 붙들었다고 잘못 들리지 않게
        case 'psiCast': {
          if (ev.targets === 0 && ev.abilityId === 'psi_dominate') {
            if (!this.often('psiResist', PSI_GAP.resist, time)) out.push({ id: 'psi_resist', ...place(ev.x, ev.y) });
            break;
          }
          const id = PSI_SOUND[ev.abilityId ?? ''];
          if (id) out.push({ id, ...place(ev.x, ev.y) });
          break;
        }
        case 'psiResisted':
          if (!this.often('psiResist', PSI_GAP.resist, time)) out.push({ id: 'psi_resist', ...place(ev.x, ev.y) });
          break;
        // 지배가 풀리면 적이 다시 적이 되므로 알린다. 공포는 수십 기가 제각각 풀려 알리지 않는다
        case 'psiEnded':
          if (ev.kind === 'dominate' && !this.often('psiRelease', PSI_GAP.release, time)) out.push({ id: 'psi_release', ...place(ev.x, ev.y) });
          break;
        case 'psiFearSpread':
          if (!this.often('psiSpread', PSI_GAP.spread, time)) out.push({ id: 'psi_spread', ...place(ev.x, ev.y) });
          break;
        case 'psiWardPush':
          if (!this.often('psiPush', PSI_GAP.push, time)) out.push({ id: 'psi_push', ...place(ev.x, ev.y) });
          break;
        case 'psiSteadyPush': {
          if (this.often('psiPush', PSI_GAP.push, time)) break;
          const at = place(ev.x, ev.y);
          out.push({ id: 'psi_push', ...at, rate: STEADY_PUSH.rate, gain: (at.gain ?? 1) * STEADY_PUSH.gain });
          break;
        }
        case 'psiWardBlocked': {
          const at = place(ev.x, ev.y);
          out.push({ id: 'psi_block', ...at, ...(ev.dash ? { rate: DASH_BLOCK.rate, gain: (at.gain ?? 1) * DASH_BLOCK.gain } : {}) });
          break;
        }
        case 'psiWardEnded':
          out.push({ id: ev.broken ? 'psi_ward_break' : 'psi_release', ...place(ev.x, ev.y) });
          break;
        // 병과 스킬의 순간: 두 명에게 건 보호막은 한 번으로 묶는다
        case 'classFx': {
          const fx = CLASS_FX_SOUND[ev.kind ?? ''];
          if (!fx) break;
          const at = place(ev.x, ev.y);
          const req: SoundRequest = { id: fx.id, ...at };
          if (fx.rate) req.rate = fx.rate;
          if (fx.gain) req.gain = (at.gain ?? 1) * fx.gain;
          if (ev.kind === 'ward') {
            const n = wards.get(ev.index);
            if (!n) break; // 이번 틱에 이미 냈다
            wards.set(ev.index, 0);
            req.variant = n > 1 ? 1 : 0;
          }
          out.push(req);
          break;
        }
        // 표적 지시가 다음 표적으로 옮겨 감: 저격 표적 지정음을 조금 높게
        case 'orderMoved':
          out.push({ id: 'ability_mark', rate: ORDER_MOVED_RATE });
          break;
        case 'runEnded':
          out.push({ id: endSound(ev.outcome) });
          break;
        case 'extractionCalled':
          out.push({ id: 'extraction_open', ...place(ev.x, ev.y), ...(ev.cause && ev.cause !== 'objective' ? { rate: EXTRACTION_ALT_RATE } : {}) });
          break;
        case 'soldierBoarded': {
          const req: SoundRequest = { id: 'board_step', ...place(ev.x, ev.y) };
          if (ev.carried !== undefined && ev.carried >= 0) req.rate = BOARD_CARRY_RATE;
          out.push(req);
          break;
        }
        case 'itemUsed': {
          const id = itemSound(ev.itemId);
          if (id) out.push({ id, ...place(ev.x, ev.y) });
          break;
        }
        case 'itemFailed':
          // 버튼 거절음: 화면 단말기 소리라 위치 없이
          out.push({ id: 'ui_error' });
          break;
        case 'abilityTriggered': {
          const id = abilitySound(ev.abilityId);
          if (!id || (ev.abilityId === 'support_combat_stim' && wards.has(ev.index))) break;
          const s = soldierAt(ev.index);
          const req: SoundRequest = { id, ...place(ev.x ?? s?.x, ev.y ?? s?.y) };
          if (ev.abilityId === 'sniper_chain_shot') req.rate = comboRate(this.chain.next(time));
          out.push(req);
          break;
        }
        default:
          if (LOOT_EVENTS.has(ev.type)) {
            // 재료 종류별 소리 + 연속 줍기 음높이 상승 (종류가 섞여도 하나의 음계로 이어진다)
            out.push({ id: lootSound(ev.item ?? ev.material ?? ev.kind), rate: comboRate(this.loot.next(time)), ...place(ev.x, ev.y) });
          } else if (RELOAD_EVENTS.has(ev.type)) {
            this.reloadStart(run, ev, out, place, time);
          } else if (RELOAD_END_EVENTS.has(ev.type)) {
            this.reloadEnd(run, ev, out, stops, place);
          } else if (SHELL_EVENTS.has(ev.type)) {
            const { index, key } = this.reloadKey(run, ev);
            const s = run.squad?.[index];
            const r = this.reloads.get(key);
            if (r) r.explicit = true;
            if (this.stepDriven) break;
            const id = reloadSound(ev.kind ?? ev.weapon ?? s?.weapon, s?.tier, true);
            if (id) out.push({ id, ...place(ev.x ?? s?.x, ev.y ?? s?.y) });
          }
          break; // 모르는 이벤트는 조용히 넘긴다
      }
    }

    // 레벨업 선택을 마치고 전투로 돌아오는 순간 (클릭·숫자키 모두)
    if (this.lastPhase === 'levelup' && run.phase === 'playing') out.push({ id: 'card_select' });
    this.lastPhase = run.phase;

    if (run.phase === 'playing') {
      this.bleedTicks(run, out, place);
      this.reloadTicks(run, out, stops, place, time);
      this.mechTicks(run, out, place, time);
    }
    // 지휘 공백: 지휘하던 대원이 쓰러졌다. 수송기에 탄 것이면 남은 시간이 0 이라 알리지 않는다
    if (run.command) {
      if (this.commander >= 0 && run.command.index < 0 && run.command.handover > 0) out.push({ id: 'command_lost' });
      this.commander = run.command.index;
    }
    if (steps) for (const st of steps) this.reloadStep(st, out, stops, place);

    // 보스 단계가 오르면 전환음 (결정 52)
    const phase = bossPhaseOf(run.boss);
    if (!this.phaseEvents && phase > this.bossPhase && this.bossPhase > 0) out.push({ id: 'boss_phase' });
    this.bossPhase = phase;
    return { sounds: out, stops, ...this.musicFor(run) };
  }

  /** 기갑병의 발소리와 방사기의 불길: 이벤트가 없어 대원 상태에서 읽는다 */
  private mechTicks(run: RunView, out: SoundRequest[], place: Placer, time: number): void {
    const beat = Math.floor(time * MECH_STEPS);
    const step = beat !== this.mechBeat;
    this.mechBeat = beat;
    run.squad?.forEach((s, i) => {
      if (!s.mech || s.mech.lost || s.state !== 'active') return;
      if (s.mech.flameLeft > 0) out.push({ id: 'mech_flame', sustain: `flame:${i}`, ...place(s.x, s.y) });
      if (step && s.stillTime === 0 && !s.mech.dash) out.push({ id: 'mech_step', variant: beat % 2, ...place(s.x, s.y) });
    });
  }

  /** 장전 이벤트의 대원 위치와 추적 key. index 가 없으면 soldierId 로 squad 에서 찾는다 */
  private reloadKey(run: RunView, ev: AudioEventLike): { index: number; key: string } {
    let index = ev.index ?? -1;
    if (index < 0 && ev.soldierId !== undefined && run.squad) index = run.squad.findIndex((s) => s.id === ev.soldierId);
    return { index, key: `reload:${index >= 0 ? index : (ev.soldierId ?? '?')}` };
  }

  private reloadStart(run: RunView, ev: AudioEventLike, out: SoundRequest[], place: Placer, time: number): void {
    const { index, key } = this.reloadKey(run, ev);
    const s = index >= 0 ? run.squad?.[index] : undefined;
    const weapon = ev.weapon ?? ev.kind ?? s?.weapon;
    const tier = s?.tier;
    const at = place(ev.x ?? s?.x, ev.y ?? s?.y);
    // 사유가 이벤트에 없으면 대원의 남은 탄으로 판단한다 (0발이면 탄창이 빈 장전)
    const tactical =
      ev.tactical === true || ev.reason === 'tactical' || ev.empty === false || (ev.empty === undefined && s?.ammo !== undefined && s.ammo > 0);
    // 탄창이 비어서 하는 장전이면 빈 격발음이 먼저 난다
    if (!tactical) out.push({ id: dryFireSound(tier), ...at });
    // 장전 외침에 붙는 무전 잡음 (말풍선은 표현층)
    if (this.radioOk(index, time)) out.push({ id: 'reload_radio', ...at });
    const shotgun = weapon === 'shotgun' && ev.perShell !== false; // 자동 산탄총은 상자 탄창을 통째로 간다
    const shells = ev.shells && ev.shells > 0 ? Math.min(SHELL_MAX, ev.shells) : SHELL_MAX;
    const interval = ev.shells && ev.duration ? Math.max(0.15, ev.duration / ev.shells) : SHELL_INTERVAL;
    this.reloads.set(key, {
      index,
      shotgun,
      energy: tier === 'laser' || tier === 'pulse',
      started: time,
      next: time + SHELL_FIRST_DELAY,
      interval,
      left: shells,
      explicit: false,
      lastAmmo: s?.reloading !== undefined && s.ammo !== undefined ? s.ammo : -1,
    });
    if (shotgun || this.stepDriven) return; // 산탄총은 한 발씩 reloadTicks 가, 단계 이벤트가 있으면 reloadStep 이 낸다
    const id = reloadSound(weapon === 'shotgun' ? 'rifle' : weapon, tier, false);
    if (!id) return;
    const req: SoundRequest = { id, key, ...at };
    const duration = ev.duration ?? s?.reloadTime;
    if (duration && duration > 0) req.rate = Math.min(RELOAD_RATE_MAX, Math.max(0.6, SOUNDS[id].dur / duration));
    out.push(req);
  }

  /** 장전 단계 하나 → 단계 소리. stop 이면 그 대원의 이어지던 소리를 끊는다 */
  private reloadStep(st: ReloadStepLike, out: SoundRequest[], stops: string[], place: Placer): void {
    const key = `reload:${st.index}`;
    if (st.step === 'stop') {
      stops.push(key);
      return;
    }
    const id = reloadStepSound(st.cue, st.step, st.tier);
    if (!id) return;
    const req: SoundRequest = { id, ...place(st.x, st.y) };
    // 단계 사이 간격이 speed 배로 줄므로 소리도 같은 배율로 줄인다. 펌프는 장전 시간과 상관없이 PUMP_TIME 그대로
    if (id !== 'reload_pump' && st.speed && st.speed > 0) req.rate = Math.min(RELOAD_RATE_MAX, Math.max(0.6, st.speed));
    if (LONG_STEP_SOUNDS.has(id)) req.key = key;
    out.push(req);
  }

  private reloadEnd(run: RunView, ev: AudioEventLike, out: SoundRequest[], stops: string[], place: Placer): void {
    const { index, key } = this.reloadKey(run, ev);
    const r = this.reloads.get(key);
    this.reloads.delete(key);
    if (ev.interrupted || ev.cancelled) {
      stops.push(key);
      return;
    }
    const s = index >= 0 ? run.squad?.[index] : undefined;
    // 산탄총은 마지막에 펌프를 당긴다 (에너지 단계는 한 발 충전음으로 끝)
    if (this.stepDriven) return;
    if ((r?.shotgun ?? (ev.weapon ?? ev.kind) === 'shotgun') && !r?.energy) out.push({ id: 'reload_pump', ...place(ev.x ?? s?.x, ev.y ?? s?.y) });
  }

  /** 산탄총 한 발씩 장전 박자, 쓰러짐·전사로 끊긴 장전 정리 */
  private reloadTicks(run: RunView, out: SoundRequest[], stops: string[], place: Placer, time: number): void {
    for (const [key, r] of this.reloads) {
      const s = r.index >= 0 ? run.squad?.[r.index] : undefined;
      // 쓰러짐·전사·업기로 손이 비지 않으면 장전이 끊긴다
      const halted = s !== undefined && (s.state !== 'active' || (s.carrying ?? -1) >= 0);
      if (halted || time - r.started > RELOAD_TIMEOUT) {
        if (halted) stops.push(key);
        this.reloads.delete(key);
        continue;
      }
      if (s && r.lastAmmo >= 0) {
        // 상태 추적: 산탄은 탄이 한 발 늘 때마다, 장전이 끝나면(reloading=false) 정리한다
        const ammo = s.ammo ?? r.lastAmmo;
        if (r.shotgun && !r.explicit && !this.stepDriven && ammo > r.lastAmmo) out.push({ id: r.energy ? 'reload_cell_shell' : 'reload_shell', ...place(s.x, s.y) });
        r.lastAmmo = ammo;
        if (s.reloading === false) {
          this.reloads.delete(key);
          const full = s.magazine === undefined || ammo >= s.magazine;
          // 산탄총이 끝까지 채웠으면 펌프. 표적이 붙어 중간에 쏘기 시작했으면 펌프 없이 바로 사격
          if (r.shotgun && full && !r.energy && !this.stepDriven) out.push({ id: 'reload_pump', ...place(s.x, s.y) });
          if (!r.shotgun && !full) stops.push(key);
        }
        continue;
      }
      if (!r.shotgun || r.explicit || this.stepDriven || r.left <= 0 || time < r.next) continue;
      out.push({ id: r.energy ? 'reload_cell_shell' : 'reload_shell', ...place(s?.x, s?.y) });
      r.next += r.interval;
      r.left--;
    }
  }

  /** 지금 추적 중인 장전 수 (검증용) */
  get reloadingCount(): number {
    return this.reloads.size;
  }

  /** 쓰러진(업히지 않고 안정화되지 않은) 대원마다 출혈 박동. 한 프레임에 가장 위급한 하나만 낸다. */
  private bleedTicks(run: RunView, out: SoundRequest[], place: (x?: number, y?: number) => { pan?: number; gain?: number }): void {
    const squad = run.squad;
    if (!squad) return;
    let pick: SoldierView | null = null;
    for (let i = 0; i < squad.length; i++) {
      const s = squad[i];
      if (s.state !== 'downed' || s.stabilized) {
        this.bleedMark.delete(i);
        continue;
      }
      const mark = this.bleedMark.get(i);
      if (mark === undefined || s.bleed <= mark) {
        const urgent = s.bleed <= BLEED_URGENT;
        this.bleedMark.set(i, s.bleed - (urgent ? BLEED_INTERVAL.urgent : BLEED_INTERVAL.normal));
        // 쓰러진 순간에는 soldier_downed 가 이미 울리므로 첫 박동은 한 간격 뒤로 미룬다
        if (mark === undefined) continue;
        if (!pick || s.bleed < pick.bleed) pick = s;
      }
    }
    if (pick) out.push({ id: pick.bleed <= BLEED_URGENT ? 'bleed_tick_urgent' : 'bleed_tick', ...place(pick.x, pick.y) });
  }

  private musicFor(run: RunView): { music: TrackId | null; intensity: number; urgency: number } {
    if (run.phase === 'ended') return { music: null, intensity: 0, urgency: 0 };
    if (run.boss && run.boss.alive) return { music: 'boss', intensity: BOSS_PHASE_INTENSITY[bossPhaseOf(run.boss) - 1], urgency: 0 };
    const enemies = run.enemies?.length ?? 0;
    const bossTime = run.balance?.run?.bossTime ?? 600;
    const t = Math.min(1, (run.time ?? 0) / bossTime);
    // 적 밀도와 경과 시간으로 긴장도를 올린다 [잠정]
    const density = (enemies / 200) * 0.7 + t * 0.5;
    // 위기: 쓰러진(업힌) 대원마다 올린다
    let downed = 0;
    for (const s of run.squad ?? []) if (s.state === 'downed' || s.state === 'carried') downed++;
    const crisis = Math.min(CRISIS_MAX, downed * CRISIS_PER_DOWNED);
    // 탈출: 수송기가 오는 중이거나 착륙해 기다리는 동안은 긴급 층(북 연타·금속 타격)까지 켠다
    const phase = run.dropship?.phase;
    // 이륙하면 긴장을 푼다 (결정 52): 지휘소 곡으로 넘어가며 해소 테마가 겹친다
    if (phase === 'departing' || phase === 'gone') return { music: 'base', intensity: 0, urgency: 0 };
    const floor = phase === 'inbound' || phase === 'landed' ? EXTRACTION_INTENSITY : 0;
    return { music: 'combat', intensity: Math.min(1, Math.max(density + crisis, floor)), urgency: extractionUrgency(run) };
  }
}

/** 앱 화면 상태 → 음악. 런 중에는 RunAudioDirector·AirAudioDirector 가 정한다. */
export function sceneMusic(mode: string): TrackId | null | 'run' {
  // 결과 화면은 음악을 멈추고 결과 소리만 남긴다
  if (/result/i.test(mode)) return null;
  // 지상 런(run)·공중전(air…)과 그 일시정지(…paused)는 런 쪽 연출이 곡을 정한다
  if (/^(run|air)/i.test(mode) || /paused/i.test(mode)) return 'run';
  // 결정 72: 타이틀·엔딩은 주제곡, 지휘소·작전 선택·브리핑은 감시하는 지휘소 곡, 나머지(기지·귀환 보고·패배)는 기지 곡
  if (/^(title|ending)/i.test(mode)) return 'title';
  if (/^(command|select|briefing)/i.test(mode)) return 'command';
  return 'base';
}
