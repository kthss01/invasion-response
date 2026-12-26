// 테스트 모드(샌드박스, 결정 40) 설정: 형태·기본값·정규화. DOM·저장소를 쓰지 않는 순수 모듈이다.
// 테스트 모드는 캠페인 저장을 읽거나 쓰지 않는다. 설정은 src/sandbox/storage.ts 가 별도 키에만 남긴다.
// 모든 선택지는 콘텐츠 데이터(src/content)에서 읽는다. 연구 해금과 무관하게 "만들어진 것"을 모두 고를 수 있다.
import { abilityOptions, COMBAT_CLASSES, MAX_RANK } from '../content/classes';
import { HULLS, AIR_FOUNDRY_EFFECT, AIR_MISSILES, AIR_WEAPONS, AIR_MODULES, AIR_WING, PILOT_SKILL_EFFECT, resolveLoadout, WING_ORDERS, type WingOrder } from '../content/aircraft';
import { gunAllowed, gunsForClass, isTargetPriority, TIER_ORDER } from '../content/guns';
import { DEFAULT_ARMOR, ITEMS } from '../content/items';
import { FOUNDRY_PROJECTS } from '../content/foundry';
import { CHAPTERS } from '../content/chapters';
import { COVERT_OPERATIONS, type CovertMode } from '../content/covertMissions';
import { RIVAL_CROWD_RATIOS, RIVAL_TEAMS, type RivalTeam } from '../content/rival';
import { SANDBOX_DEFENDS, type SandboxDefendId } from './bases';
import { ALIEN_SKINS, type CrowdFamily } from '../content/visuals';
import { UFO_NAMES, ALIEN_STAGE_MAX } from '../content/ufos';
import { INTERIORS, type InteriorId } from '../content/interiors';
import { SQUAD_LEVEL_MAX } from '../content/squadLevels';
import { SQUAD_SPECIALTY_IDS, type SquadSpecialtyId } from '../content/squadSpecialties';
import { normalizeAugments, type SandboxAugmentPick } from './augments';
import { defaultAirScene, defaultScene, normalizeAirScene, normalizeScene, type SandboxAirScene, type SandboxScene } from './scenes';
import {
  CLASS_DEFAULT_GUN,
  CLASS_DEFAULT_TARGET,
  SQUAD_SIZE,
  type ClassId,
  type GunId,
  type PilotSkills,
  type RankIndex,
  type TargetPriority,
  type UfoClass,
  type WeaponTier,
} from '../squad/contract';

/** 설정 형식 버전 (저장 키와 함께 바뀐다) */
export const SANDBOX_CONFIG_VERSION = 1;

/** 테스트 분대 최대 인원 (캠페인 분대 상한과 같다) */
export const SANDBOX_SQUAD_MAX = SQUAD_SIZE.max;

/** 테스트 대원 한 명의 소형 장비 칸 수 (캠페인 기본 1칸보다 넉넉하게, 장비 조합 시험용) [잠정] */
export const SANDBOX_ITEM_SLOTS = 2;

/** 위협도 입력 범위 [잠정] */
export const SANDBOX_THREAT_MAX = 12;

/** 게임 속도 선택지 (0.5~4배) */
export const SANDBOX_SPEEDS: readonly number[] = [0.5, 1, 2, 3, 4];

export interface SandboxSoldierConfig {
  classId: ClassId;
  rank: RankIndex;
  /** 선택 계급(2~6)에서 고른 능력 ID. 고정 계급(1·7) 능력은 계급만으로 붙는다 */
  picks: string[];
  gun: GunId;
  /** 표적 우선순위 (결정 39) */
  targetPriority: TargetPriority;
  tier: WeaponTier;
  armor: string;
  /** 소형 장비 ID (최대 SANDBOX_ITEM_SLOTS) */
  items: string[];
  /** 강화(감응·기갑 등, augments.ts 에 등록된 것). 없으면 키 자체가 없다 */
  augments?: Record<string, SandboxAugmentPick>;
}

/**
 * 작전 종류.
 * - story:<chapterId> 스토리 작전 (시뮬레이션에 작전 정의가 있는 챕터만)
 * - general:<kind> 일반 작전 (시뮬레이션이 지원하는 종류만)
 * - covert:<mode> 비밀 작전 (계획 12, 테스트 모드에만 있다)
 * - defend:<표본 기지> 기지 방어전 (결정 65, 테스트 모드 전용)
 * - crash 추락지 회수 (비행체 등급별 승무원)
 * - debris 잔해 회수 (공중 폭파한 비행체의 흩어진 조각)
 * - grounded 불시착 강습 (온전하게 내려앉은 비행체, 19 문서 12절)
 */
export type SandboxMissionId = `story:${string}` | `general:${'recover' | 'capture' | 'eliminate' | 'destroy' | 'defuse' | 'escort' | 'rescue' | 'raid'}` | `covert:${CovertMode}` | `defend:${SandboxDefendId}` | 'crash' | 'debris' | 'grounded';

/** 적 계통 스킨. auto = 캠페인처럼 챕터 진행도(스토리 작전은 그 챕터)를 따른다 */
export type SandboxSkin = 'auto' | CrowdFamily;

/** 응답회 시험 (계획 12 의 1단계): 끔, 또는 함께 나오는 외계 무리 비율(%) */
export type SandboxRival = 'off' | '0' | '40' | '70';
export const SANDBOX_RIVALS: readonly SandboxRival[] = ['off', ...RIVAL_CROWD_RATIOS.map((r) => String(Math.round(r * 100)) as SandboxRival)];

/** 뱀서 전환을 적용할 수 있는 작전인가: 인간 적(응답회 시험·비밀 작전)과 기지 방어전은 빼고. 화면은 아니면 항목을 막는다 */
export function shiftAvailable(g: Pick<SandboxGroundConfig, 'mission' | 'rival'>): boolean {
  return g.rival === 'off' && !g.mission.startsWith('covert:') && !g.mission.startsWith('defend:');
}

/** 고를 수 있는 조 편성과 유인 신호기 수 (계획 12 의 2단계) */
export const SANDBOX_RIVAL_TEAMS = Object.keys(RIVAL_TEAMS) as RivalTeam[];
export const SANDBOX_BEACON_COUNTS: readonly number[] = [0, 2, 3];

/** 실내전 시험 (결정 70): 평소 야외 맵(none) 또는 실내 맵 (content/interiors.ts) */
export type SandboxInterior = 'none' | InteriorId;
export const SANDBOX_INTERIORS: readonly SandboxInterior[] = ['none', ...(Object.keys(INTERIORS) as InteriorId[])];
export const INTERIOR_NAMES: Record<SandboxInterior, string> = {
  none: '야외 (작전 맵 그대로)',
  ship: '내려앉은 비행체 내부',
  ...(Object.fromEntries((Object.keys(UFO_NAMES) as UfoClass[]).map((u) => [`landing:${u}`, `불시착한 ${UFO_NAMES[u]}`])) as Record<Exclude<InteriorId, 'ship'>, string>),
};

/**
 * 야외 전장 장소 (결정 75 보완): auto 면 예전처럼 시드로 고른다('시험장'). 장소는 바닥 그림과 낮은 엄폐물 자리를 정한다(terrain/places.ts).
 * 스토리·추락지·잔해·실내 작전은 자기 장소를 쓰므로 이 값을 보지 않는다
 */
export type SandboxPlace = 'auto' | 'suburb' | 'downtown' | 'industrial' | 'research' | 'forest' | 'farmland';
export const SANDBOX_PLACES: readonly SandboxPlace[] = ['auto', 'suburb', 'downtown', 'industrial', 'research', 'forest', 'farmland'];
export const SANDBOX_PLACE_NAMES: Record<SandboxPlace, string> = {
  auto: '자동 (시드)',
  suburb: '도시 외곽',
  downtown: '도심 주거 구역',
  industrial: '산업 구역',
  research: '연구 단지',
  forest: '산간 숲',
  farmland: '농지',
};

/** 런에 넘길 무리 비율. 끔이면 undefined */
export function rivalCrowdFor(r: SandboxRival): number | undefined {
  return r === 'off' ? undefined : Number(r) / 100;
}

/** 런 보조 기능 가운데 응답회 몫. 끄면 빈 값이라 기존 런과 같다 */
export function rivalRunOptions(g: SandboxGroundConfig): { rivalCrowd?: number; rivalTeam?: RivalTeam; rivalBeacons?: number } {
  return g.rival === 'off' ? {} : { rivalCrowd: rivalCrowdFor(g.rival), rivalTeam: g.rivalTeam, rivalBeacons: g.rivalBeacons };
}

export interface SandboxGroundConfig {
  squad: SandboxSoldierConfig[];
  mission: SandboxMissionId;
  /** 챕터 진행도 1~7 (일반·추락지·잔해 작전의 적 계통 자동 선택에 쓴다, 결정 32 안 A) */
  chapter: number;
  /** 미션 난이도 1~3 */
  difficulty: 1 | 2 | 3;
  threat: number;
  skin: SandboxSkin;
  /** 추락지·잔해 지대의 비행체 등급 */
  ufoClass: UfoClass;
  /** 켤 개량 공방 과제 ID (campaignMods) */
  foundry: string[];
  /** 인간 적 응답회 시험 (결정 58) */
  rival: SandboxRival;
  /** 응답회 조 편성과 유인 신호기 수 */
  rivalTeam: RivalTeam;
  rivalBeacons: number;
  /** 도중 시작 상황 (결정 75). 기본값이면 처음부터 */
  scene: SandboxScene;
  /** 실내 맵 (결정 70). none 이면 작전 맵 그대로 */
  interior: SandboxInterior;
  /** 야외 전장 장소 (auto = 시드) */
  place: SandboxPlace;
  /** 뱀서 전환 (결정 79): 많은 적·분대 레벨·전술. 끄면 지금 방식 */
  survivorShift: boolean;
  /** 체력 칸 규칙 시험 (설계 17). 다른 설정과 따로 켠다 */
  hpCells: boolean;
  /** 분대 특기 (18 문서 2절). 'none' 이면 고유 스킬과 누적 레벨 혜택이 없다. 뱀서 전환을 켠 작전에서만 뜻이 있다 */
  specialty: SquadSpecialtyId | 'none';
  /** 분대 누적 레벨 1~10 (특기를 골랐을 때만 뜻이 있다) */
  squadGrade: number;
  /** 장교의 지휘 명령과 지휘 승계 (18 문서 4절). 장교가 있어야 나간다 */
  commandOrders: boolean;
  /** 전장의 일반인 (결정 85). 사람이 있을 만한 야외 장소에서만 나온다 (content/bystanders.ts) */
  bystanders: boolean;
  /** 기지 방어전: 스스로 싸우는 아군 방어조와 대군 (결정 83) */
  garrison: boolean;
  horde: boolean;
  seed: number;
}

/** 한 기체의 주무장·미사일 */
export interface SandboxArms {
  weaponPart: string;
  missilePart: string;
}

/** 동료 기체: 무장과 조종 파일럿 숙련 (결정 47·56) */
export interface SandboxWingConfig extends SandboxArms {
  skills: PilotSkills;
}

export interface SandboxAirConfig {
  hullType: string;
  /** 주무장 */
  weaponPart: string;
  /** 미사일 ('none' = 비움) */
  missilePart: string;
  moduleParts: string[];
  /** 편대장 파일럿 숙련 (결정 47, 조준·기동·침착 각 0~PILOT_SKILL_MAX) */
  skills: PilotSkills;
  /** 동료 기체 (0~2대). 기체 등급·모듈은 편대장과 같다 (결정 56) */
  wing: SandboxWingConfig[];
  /** 시작할 때의 편대 명령 */
  order: WingOrder;
  /** 편대장의 대형 미사일도 자동 발사 (직접 발사와 비교용) */
  autoHeavy: boolean;
  /** 켠 공중전 개량 공방 과제 (airFoundryIds 안, 05 5.2) */
  foundry: string[];
  ufoClass: UfoClass;
  /** 외계 진척 단계 0~ALIEN_STAGE_MAX */
  alienStage: number;
  /** 도중 시작: 모선 남은 HP·기체 내구 (결정 75) */
  scene: SandboxAirScene;
  seed: number;
}

/** 런 보조 기능 (테스트 모드 런에서만 동작) */
export interface SandboxAssist {
  invincible: boolean;
  /** 게임 속도 배율 */
  speed: number;
  /** 일반 적 생성 정지 (지상 전용) */
  spawnPaused: boolean;
}

export interface SandboxConfig {
  version: typeof SANDBOX_CONFIG_VERSION;
  /** 마지막으로 연 실험실 */
  lab: 'ground' | 'air';
  /** 첫 화면: 상황 카드(cards) 또는 직접 설정(lab) (결정 75) */
  view: 'cards' | 'lab';
  /** 고른 상황 카드 ID (없으면 null). 고른 뒤 바꿔도 남아 "어느 상황에서 왔는지"를 보여 준다 */
  scenario: string | null;
  ground: SandboxGroundConfig;
  air: SandboxAirConfig;
  assist: SandboxAssist;
}

// ─── 선택지 ───────────────────────────────────────────

/** 테스트 모드에서 고를 수 있는 병과 (신병 + 전투 병과) */
export const SANDBOX_CLASSES: readonly ClassId[] = ['rookie', ...COMBAT_CLASSES];

/** 병과별 계급 범위: 신병은 이등병(0)만, 전투 병과는 일병(1)~소령(7) */
export function rankRange(classId: ClassId): { min: RankIndex; max: RankIndex } {
  return classId === 'rookie' ? { min: 0, max: 0 } : { min: 1, max: MAX_RANK };
}

/** 방어구 ID 목록 */
export function armorIds(): string[] {
  return ITEMS.filter((i) => i.slot === 'armor').map((i) => i.id);
}

/** 병과가 달 수 있는 소형 장비 ID 목록 (병과 제한만 본다. 연구 해금은 무시) */
export function itemIdsFor(classId: ClassId): string[] {
  return ITEMS.filter((i) => i.slot === 'item' && (!i.classes || i.classes.includes(classId))).map((i) => i.id);
}

/** 시뮬레이션에 작전 정의가 있는 스토리 챕터 */
export function storyMissionIds(): SandboxMissionId[] {
  return CHAPTERS.map((c) => `story:${c.id}` as const);
}

export const GENERAL_MISSION_IDS: readonly SandboxMissionId[] = ['general:recover', 'general:capture', 'general:eliminate', 'general:destroy', 'general:defuse', 'general:escort', 'general:rescue', 'general:raid'];

/** 비밀 작전 (계획 12 의 3·5단계) */
export const COVERT_MISSION_IDS: readonly SandboxMissionId[] = (Object.keys(COVERT_OPERATIONS) as CovertMode[]).map((m) => `covert:${m}` as const);

export function missionIds(): SandboxMissionId[] {
  return [...storyMissionIds(), ...GENERAL_MISSION_IDS, 'crash', 'debris', 'grounded', ...COVERT_MISSION_IDS, ...SANDBOX_DEFENDS.map((d) => `defend:${d}` as const)];
}

/** 기지 방어전이면 고른 표본 기지, 아니면 null */
export function defendIdOf(mission: SandboxMissionId): SandboxDefendId | null {
  return SANDBOX_DEFENDS.find((d) => mission === `defend:${d}`) ?? null;
}

export const SANDBOX_SKINS: readonly SandboxSkin[] = ['auto', ...ALIEN_SKINS, 'mixed'];

export const UFO_CLASSES = Object.keys(UFO_NAMES) as UfoClass[];

/** 런 효과가 있는 개량 공방 과제 (시뮬레이션·메타가 런 입력으로 넘기는 것. 건설·제작·공중전 과제는 제외) */
export function groundFoundryIds(): string[] {
  return FOUNDRY_PROJECTS.filter((p) => p.appliedBy === 'sim' || p.appliedBy === 'meta').map((p) => p.id);
}

/** 공중전 안에서 효과가 나는 개량 공방 과제 (요격기 무장 개량). 부품 해금·수리 기간 과제는 실험실에 해당 없음 */
export function airFoundryIds(): string[] {
  return FOUNDRY_PROJECTS.filter((p) => p.id in AIR_FOUNDRY_EFFECT).map((p) => p.id);
}

/** 기체 등급이 달 수 있는 무장 (상위 기체 전용 무장은 상위 기체만) */
export function airWeaponIdsFor(hullType: string): string[] {
  const adv = hullType !== 'interceptor';
  return Object.values(AIR_WEAPONS)
    .filter((w) => adv || !w.advOnly)
    .map((w) => w.id);
}

/** 미사일 칸 선택지 ('none' 포함) */
export function airMissileIds(): string[] {
  return [...Object.keys(AIR_MISSILES), 'none'];
}

/** 주무장·미사일 정리. 예전 설정의 주무장 'air-missile' 은 기관포 + 중형으로 푼다 (게임 저장과 같은 규칙) */
function normalizeArms(x: Record<string, unknown>, hullType: string, d: SandboxArms): SandboxArms {
  const old = typeof x.weaponPart === 'string' && x.weaponPart in AIR_MISSILES;
  const load = old ? resolveLoadout({ hullType, weaponPart: x.weaponPart as string }) : null;
  return {
    weaponPart: oneOf(load?.weaponPart ?? x.weaponPart, airWeaponIdsFor(hullType), d.weaponPart),
    missilePart: oneOf(x.missilePart ?? load?.missilePart, airMissileIds(), d.missilePart),
  };
}

/** 파일럿 숙련 상한 (공중전 PILOT_SKILL_EFFECT.max) */
export const PILOT_SKILL_MAX = PILOT_SKILL_EFFECT.max;

/** 파일럿 숙련 빠른 선택: 신임·중견·에이스 [잠정, 실험용] */
export const PILOT_SKILL_PRESETS: readonly { id: string; name: string; value: number }[] = [
  { id: 'rookie', name: '신임 0', value: 0 },
  { id: 'veteran', name: '중견 5', value: 5 },
  { id: 'ace', name: '에이스 10', value: PILOT_SKILL_EFFECT.max },
];

/** 숙련 정리: 각 0~상한 정수, 알 수 없는 값은 0 (공중전 clampSkills 와 같은 규칙) */
export function normalizeSkills(x: unknown): PilotSkills {
  const o = isObj(x) ? x : {};
  const f = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(PILOT_SKILL_MAX, Math.floor(v))) : 0);
  return { aim: f(o.aim), maneuver: f(o.maneuver), composure: f(o.composure) };
}

export function moduleSlotsFor(hullType: string): number {
  return (HULLS[hullType] ?? HULLS.interceptor).moduleSlots;
}

// ─── 기본값 ───────────────────────────────────────────

export function defaultSoldier(classId: ClassId = 'rookie', rank?: RankIndex): SandboxSoldierConfig {
  const r = rankRange(classId);
  return {
    classId,
    rank: rank ?? r.min,
    picks: [],
    gun: CLASS_DEFAULT_GUN[classId],
    targetPriority: CLASS_DEFAULT_TARGET[classId],
    tier: 'conventional',
    armor: DEFAULT_ARMOR,
    items: [],
  };
}

export function defaultConfig(): SandboxConfig {
  return {
    version: SANDBOX_CONFIG_VERSION,
    lab: 'ground',
    view: 'cards',
    scenario: null,
    ground: {
      squad: [defaultSoldier(), defaultSoldier(), defaultSoldier(), defaultSoldier()],
      mission: storyMissionIds()[0] ?? 'general:eliminate',
      chapter: 1,
      difficulty: 1,
      threat: 0,
      skin: 'auto',
      ufoClass: 'scoutSmall',
      foundry: [],
      rival: 'off',
      rivalTeam: 'mixed',
      rivalBeacons: 0,
      scene: defaultScene(),
      interior: 'none',
      place: 'auto',
      survivorShift: false,
      hpCells: false,
      specialty: 'none',
      squadGrade: 1,
      commandOrders: false,
      bystanders: false,
      garrison: true,
      horde: true,
      seed: 1,
    },
    air: { hullType: 'interceptor', weaponPart: 'air-cannon', missilePart: 'air-missile', moduleParts: [], skills: { aim: 0, maneuver: 0, composure: 0 }, wing: [], order: 'escort', autoHeavy: false, foundry: [], ufoClass: 'scoutSmall', alienStage: 0, scene: defaultAirScene(), seed: 1 },
    assist: { invincible: false, speed: 1, spawnPaused: false },
  };
}

// ─── 정규화 (저장값·화면 입력을 항상 유효한 설정으로) ──────────

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function intIn(x: unknown, min: number, max: number, fallback: number): number {
  const n = typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : fallback;
  return Math.min(max, Math.max(min, n));
}

function oneOf<T>(x: unknown, list: readonly T[], fallback: T): T {
  return list.includes(x as T) ? (x as T) : fallback;
}

function strList(x: unknown): string[] {
  return Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [];
}

/** 시드: 0 이상 2^32 미만 정수 */
export function normalizeSeed(x: unknown, fallback = 1): number {
  const n = typeof x === 'number' && Number.isFinite(x) ? Math.floor(Math.abs(x)) : fallback;
  return n >>> 0;
}

/** 대원 설정 정규화: 병과에 맞는 계급·능력·총기·장비만 남긴다 */
export function normalizeSoldier(x: unknown): SandboxSoldierConfig {
  const o = isObj(x) ? x : {};
  const classId = oneOf<ClassId>(o.classId, SANDBOX_CLASSES, 'rookie');
  const r = rankRange(classId);
  const rank = intIn(o.rank, r.min, r.max, r.min) as RankIndex;
  // 선택 계급마다 고른 능력 하나만 (그 병과·그 계급 이하의 2택 능력)
  const picks: string[] = [];
  const wanted = strList(o.picks);
  for (let k = 1; k <= rank; k++) {
    const opts = abilityOptions(classId, k as RankIndex);
    if (opts.length < 2) continue;
    const hit = opts.find((a) => wanted.includes(a.id));
    if (hit) picks.push(hit.id);
  }
  const gun = typeof o.gun === 'string' && gunAllowed(o.gun as GunId, classId) ? (o.gun as GunId) : CLASS_DEFAULT_GUN[classId];
  // 옛 설정의 fireMode 는 결정 81로 쓰지 않는다 (읽지 않고 버린다)
  const targetPriority = isTargetPriority(o.targetPriority) ? o.targetPriority : CLASS_DEFAULT_TARGET[classId];
  const tier = oneOf<WeaponTier>(o.tier, TIER_ORDER, 'conventional');
  const armor = oneOf(o.armor, armorIds(), DEFAULT_ARMOR);
  const allowed = itemIdsFor(classId);
  const items = strList(o.items)
    .filter((id) => allowed.includes(id))
    .slice(0, SANDBOX_ITEM_SLOTS);
  const augments = normalizeAugments(o.augments, classId, rank);
  return augments ? { classId, rank, picks, gun, targetPriority, tier, armor, items, augments } : { classId, rank, picks, gun, targetPriority, tier, armor, items };
}

export function normalizeGround(x: unknown): SandboxGroundConfig {
  const d = defaultConfig().ground;
  const o = isObj(x) ? x : {};
  const squadRaw = Array.isArray(o.squad) ? o.squad.slice(0, SANDBOX_SQUAD_MAX) : d.squad;
  const squad = squadRaw.map(normalizeSoldier);
  if (squad.length === 0) squad.push(defaultSoldier());
  return {
    squad,
    mission: oneOf(o.mission, missionIds(), d.mission),
    chapter: intIn(o.chapter, 1, 7, d.chapter),
    difficulty: intIn(o.difficulty, 1, 3, d.difficulty) as 1 | 2 | 3,
    threat: intIn(o.threat, 0, SANDBOX_THREAT_MAX, d.threat),
    skin: oneOf(o.skin, SANDBOX_SKINS, d.skin),
    ufoClass: oneOf(o.ufoClass, UFO_CLASSES, d.ufoClass),
    foundry: strList(o.foundry).filter((id, i, a) => groundFoundryIds().includes(id) && a.indexOf(id) === i),
    rival: oneOf(o.rival, SANDBOX_RIVALS, d.rival),
    rivalTeam: oneOf(o.rivalTeam, SANDBOX_RIVAL_TEAMS, d.rivalTeam),
    rivalBeacons: SANDBOX_BEACON_COUNTS.find((n) => n === o.rivalBeacons) ?? d.rivalBeacons,
    scene: normalizeScene(o.scene),
    interior: oneOf(o.interior, SANDBOX_INTERIORS, d.interior),
    place: oneOf(o.place, SANDBOX_PLACES, d.place),
    survivorShift: o.survivorShift === true,
    hpCells: o.hpCells === true,
    specialty: oneOf<SquadSpecialtyId | 'none'>(o.specialty, ['none', ...SQUAD_SPECIALTY_IDS], d.specialty),
    squadGrade: intIn(o.squadGrade, 1, SQUAD_LEVEL_MAX, d.squadGrade),
    commandOrders: o.commandOrders === true,
    bystanders: o.bystanders === true,
    garrison: o.garrison !== false,
    horde: o.horde !== false,
    seed: normalizeSeed(o.seed, d.seed),
  };
}

export function normalizeAir(x: unknown): SandboxAirConfig {
  const d = defaultConfig().air;
  const o = isObj(x) ? x : {};
  const hullType = oneOf(o.hullType, Object.keys(HULLS), d.hullType);
  const { weaponPart, missilePart } = normalizeArms(o, hullType, d);
  const wing = (Array.isArray(o.wing) ? o.wing : [])
    .slice(0, AIR_WING.maxCraft - 1)
    .map((w) => ({ ...normalizeArms(isObj(w) ? w : {}, hullType, { weaponPart, missilePart }), skills: normalizeSkills(isObj(w) ? w.skills : null) }));
  const moduleParts = strList(o.moduleParts)
    .filter((id, i, a) => id in AIR_MODULES && a.indexOf(id) === i)
    .slice(0, moduleSlotsFor(hullType));
  return {
    hullType,
    weaponPart,
    missilePart,
    moduleParts,
    skills: normalizeSkills(o.skills),
    wing,
    order: oneOf(o.order, Object.keys(WING_ORDERS) as WingOrder[], d.order),
    autoHeavy: o.autoHeavy === true,
    foundry: strList(o.foundry).filter((id, i, l) => airFoundryIds().includes(id) && l.indexOf(id) === i),
    ufoClass: oneOf(o.ufoClass, UFO_CLASSES, d.ufoClass),
    alienStage: intIn(o.alienStage, 0, ALIEN_STAGE_MAX, d.alienStage),
    scene: normalizeAirScene(o.scene),
    seed: normalizeSeed(o.seed, d.seed),
  };
}

export function normalizeAssist(x: unknown): SandboxAssist {
  const o = isObj(x) ? x : {};
  return {
    invincible: o.invincible === true,
    speed: oneOf(o.speed, SANDBOX_SPEEDS, 1),
    spawnPaused: o.spawnPaused === true,
  };
}

/** 아무 값 → 유효한 설정 (모르는 값은 기본값) */
export function normalizeConfig(x: unknown): SandboxConfig {
  const o = isObj(x) ? x : {};
  return {
    version: SANDBOX_CONFIG_VERSION,
    lab: o.lab === 'air' ? 'air' : 'ground',
    view: o.view === 'lab' ? 'lab' : 'cards',
    scenario: typeof o.scenario === 'string' ? o.scenario : null,
    ground: normalizeGround(o.ground),
    air: normalizeAir(o.air),
    assist: normalizeAssist(o.assist),
  };
}

/** 병과를 바꾼 대원: 계급·총기·장비를 새 병과에 맞춘다 (무기 단계·방어구는 유지) */
export function withClass(s: SandboxSoldierConfig, classId: ClassId): SandboxSoldierConfig {
  const r = rankRange(classId);
  const rank = classId === 'rookie' ? r.min : (Math.max(r.min, s.rank) as RankIndex);
  const keepGun = gunsForClass(classId).some((g) => g.id === s.gun);
  // 병과를 바꾸면 표적 우선순위도 새 병과 기본값으로 (메타 병과 선택과 같다)
  return normalizeSoldier({ ...s, classId, rank, picks: [], gun: keepGun ? s.gun : CLASS_DEFAULT_GUN[classId], targetPriority: CLASS_DEFAULT_TARGET[classId] });
}
