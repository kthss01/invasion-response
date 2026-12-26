// 런(한 판) 상태 정의. 시뮬레이션은 이 상태만 변경하며 DOM/Canvas 를 알지 못한다.
import { CoverField, createCover } from './cover';
import {
  BALANCE,
  type Balance,
  type EnemyKind,
  type PassiveId,
  type RangedKind,
  type SoldierMods,
  type SquadWeaponKind,
  type UpgradeId,
  type WeaponId,
} from '../content/balance';
import { resolveChapterBalance, type ChapterDef, type ObjectiveLoot } from '../content/chapters';
import type { SoldierMastery } from '../content/lineMastery';
import { Rng } from '../core/rng';
import { SpatialHash } from '../core/spatialHash';
import type { AbilityHudState, ClassId, GunId, Loadout, RankIndex, RunLaunch, TargetPriority, WeaponTier } from '../squad/contract';
import type { ClassFxEvent } from './abilities';
import type { ActsField, Volley } from './classActs';
import type { DroneEvent } from './medicDrones';
import type { TurretEvent } from './turrets';
import { resolveLaunch, resolveMissionBalance } from './launch';
import { createObjectiveRng, createObjectiveState, type ObjectiveState, type RadioState } from './objectives';
import { createCommand, type CommandEvent, type CommandRun } from './commandOrder';
import { createSoldier, findCommandLeader, syncAnchor } from './squad';
import { createSquadSkill, type SquadSkillEvent, type SquadSkillRun } from './squadSkill';
import type { DropshipCause, DropshipState } from './dropship';
import type { ItemAction, ItemBlockReason } from './items';
import type { RunCommand } from './commands';
import type { RivalRole, RivalTeam } from '../content/rival';
import type { RivalAgent, RivalRun } from './rival/cell';
import { createGelRun, type GelRun } from './gel';
import { createLootRng } from './loot';
import type { SoldierGenes } from './genes';
import { createGarrison, type GarrisonState } from './garrison';
import { createPsiRun, type EnemyPsi, type PsiEvent, type PsiRun, type SoldierPsi } from './psi';
import type { BossReliefState } from './bossRelief';
import { applySquadPlan, createShift, shiftEnabled, type ShiftRun } from './shift';
import { openingBudget, shiftBalance } from './shiftHorde';
import type { FieldSupplyEvent } from './fieldSupply';
import type { ComboId, TacticId } from '../content/survivorShift';
import { createMechFx, type MechEvent, type MechFx, type MechState } from './mech';
import { startShields, type CellEvent, type SoldierCells } from './healthCells';
import type { BroodMist, GearEvent, Plate, SoldierGear, Thrust } from './gear';
import type { ShieldEvent } from './shield';
import { createBystanders, type BystanderRun } from './bystanders';
import { wreckSite, type WreckSite } from '../terrain/wreck';
import { createWalls, resolveInterior, type WallsState } from './walls';

/** 시뮬레이션 단계. 일시정지는 앱 계층에서 스텝을 멈추는 방식으로 처리한다. */
export type RunPhase = 'playing' | 'levelup' | 'ended';

/**
 * 분대 중심(앵커). 이동 입력으로 움직이며 대원들은 이 점 둘레의 대형 슬롯을 따라간다.
 * 카메라·적 생성 위치·장치형 무기(드론, 충격파)의 기준이다. hp·maxHp 는 표시용 분대 합계다
 * (활동 중인 대원의 HP 합 / 살아 있는 대원의 최대 HP 합). 이름은 기존 표시 계층과의 호환을 위해 유지한다.
 */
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

/** 대원 상태. 활동 → (HP 0) 쓰러짐 → (업힘) / (출혈 시간 종료) 전사. 탈출하면 extracted */
export type SoldierState = 'active' | 'downed' | 'carried' | 'dead' | 'extracted';

/** 작전 중 대원. 출격 정보(DeployedSoldier)에 런 상태를 더한다. */
export interface Soldier {
  /** 분대 안 순서 (state.squad 인덱스) */
  index: number;
  id: string;
  name: string;
  /** 별명 (DeployedSoldier.nickname, HUD 표시용) */
  nickname?: string;
  classId: ClassId;
  rank: RankIndex;
  /** 장비·능력을 반영한 조준 (0~100) */
  aim: number;
  abilities: string[];
  loadout: Loadout;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** 기동력 (개인 이동 속도 wu/s). 분대 이동 속도는 가장 느린 활동 대원 기준 */
  mobility: number;
  will: number;
  /** 통제체의 정신 교란이 남은 시간(초, controllers.ts). 0 보다 크면 조준 0 취급·기동 감소 */
  mindLeft?: number;
  /** 감응병 (psi.ts, 09 6절). 없으면 감응병이 아니다 */
  psi?: SoldierPsi;
  /** 유전자 강화 (genes.ts, 09 5절). 없으면 강화하지 않은 대원이다 */
  genes?: SoldierGenes;
  /** 투쟁 분비샘으로 북돋운 남은 시간(초). 강화하지 않은 대원도 받는다 */
  rushLeft?: number;
  /** 용기의 파동을 받는 남은 시간(초)과 다시 밀어낼 때까지(초): 정신 교란에 걸리지 않고, 닿은 적을 밀어낸다 */
  steadyLeft?: number;
  steadyPushLeft?: number;
  /** 체력 칸 상태 (healthCells.ts). 있으면 hp·maxHp 는 칸 수다 */
  cells?: SoldierCells;
  /** 들고만 있어도 도는 소형 장비의 상태 (gear.ts, 결정 101). 그런 장비를 든 대원에게만 있다 */
  gear?: SoldierGear;
  invuln: number;
  faceX: number;
  faceY: number;
  state: SoldierState;
  /** 쓰러진 뒤 전사까지 남은 시간(초) */
  bleed: number;
  /** 이 대원의 출혈 시간 최대값(의지 반영) */
  bleedMax: number;
  /** 안정화되면 출혈 시간이 멈춘다 */
  stabilized: boolean;
  /** 업고 있는 대원 index, 없으면 -1 */
  carrying: number;
  /** 이 대원을 업은 대원 index, 없으면 -1 */
  carriedBy: number;
  /** 표시·탄 종류 (총기 계열: 소총·산탄총·기관총·저격총) */
  weapon: SquadWeaponKind;
  /** 든 총기 (결정 35). 사격 방식은 총마다 하나다(결정 81). 수치는 weapons.ts soldierWeapon */
  gun: GunId;
  /** 표적 우선순위 (결정 39, 12.6) */
  targetPriority: TargetPriority;
  /** 지금 겨누는 적 id (-1 = 없음)와 다시 고르기까지 남은 시간(초) */
  targetId: number;
  retargetLeft: number;
  /** 조준 사격: 조준 중인 적 id 와 남은 조준 시간(초) */
  aimTargetId: number;
  aimLeft: number;
  /** 멈춰 선 시간(초): 이번 틱에 움직였으면 0 (이동 중 퍼짐·거치 사격) */
  stillTime: number;
  lastX: number;
  lastY: number;
  tier: WeaponTier;
  mods: SoldierMods;
  fireTimer: number; // 다음 주무기 발사까지 남은 시간
  ammo: number; // 탄창에 남은 발 수
  magazine: number; // 탄창 크기
  reloading: boolean; // 장전 중
  reloadLeft: number; // 장전 완료(한 발씩이면 다음 한 발)까지 남은 시간
  reloadTime: number; // 이번 장전(한 발씩이면 한 발)의 전체 시간. 표시용 진행률 = 1 − reloadLeft / reloadTime
  /** 직접 장전 (결정 73): 명령을 받고 차례를 기다리는 중 / 지금 장전이 명령으로 시작됐는가 */
  reloadQueued: boolean;
  reloadManual: boolean;
  burstLeft: number; // 점사에서 남은 발 수
  burstTimer: number; // 점사 다음 발까지 남은 시간
  heat: number; // 연사 과열 0~1 (기관총 퍼짐 증가)
  /** 기관총 예열 0~1 (12.8): 사격을 이어 가면 오르고 쉬면 식는다. 장전하면 0 */
  spin: number;
  grenadeTimer: number; // 다음 수류탄 판단까지 남은 시간
  firedTick: number; // 마지막 발사 틱 (표시용 총구 섬광), 없으면 -1
  kitTimer: number; // 병과 보조 행동(로켓·회복)까지 남은 시간
  /** 작전 중 쓰는 장비의 쿨타임 (장비 ID → 남은 초와 이번 쿨타임의 전체 길이). left 가 0 이면 준비됐다. 가진 장비만 들어 있다 (결정 94) */
  itemCooldowns: Record<string, ItemCooldown>;
  /** 진행 중인 소형 장비 사용 (구급 키트: 대상에게 달려가는 중·처치 중). 없으면 null (items.ts) */
  itemAction: ItemAction | null;
  /** 소형 장비 사용으로 사격을 멈추는 남은 시간(초) (분대 설계 12.4) */
  itemBusy: number;
  kills: number;
  damageTaken: number;
  downedCount: number;
  /** 쏜 탄 수 / 적에게 맞은 탄 수 (복무 기록의 명중률) */
  shotsFired: number;
  shotsHit: number;
  /** 적에게 준 피해 (보호막 흡수 포함, 남은 HP 를 넘는 몫은 빼고). 병과별 기여 측정용 */
  damageDealt: number;
  /** 능력 실시간 상태 (07 9.2, 계약 AbilityHudState). 가진 능력마다 하나, hudAbilities 순서. HUD 는 읽기만 */
  abilityStates: AbilityHudState[];
  /** 발동형 능력의 내부 상태 (abilities.ts) */
  fx: SoldierFx;
  /** 갈래 전문화 (content/lineMastery.ts, 18 문서 1.2). 한 갈래를 4개 이상 고른 대원에게만 있다 */
  mastery?: SoldierMastery;
  /** 기갑병 슈트 상태 (mech.ts). 기갑병이 아니면 없다 */
  mech?: MechState;
}

/** 발동형 능력 내부 상태 (표시는 abilityStates 를 본다) */
export interface SoldierFx {
  /** 일제 포격: 남은 로켓 수와 다음 발까지 남은 시간 */
  barrageLeft: number;
  barrageTimer: number;
  /** 연쇄 저격: 쏠 차례인 연쇄 발 수, 이번 연쇄에서 쏜 수(일반 사격하면 0) */
  chainPending: number;
  chainCount: number;
  /** 근접 경계: 이번 틱에 바로 응사할 표적 id (-1 = 없음) */
  guardTarget: number;
  /** 연막 남은 사용 횟수 (연막 차장·짙은 연막 합) */
  smokeUses: number;
  /** 생명선: 쓰러진 동안 회복으로 찬 HP */
  downedHeal: number;
  /** 가속 사격 (결정 54): 쉬지 않고 쏜 정도 0~1 */
  sustain?: number;
  /** 탄막 (18 문서 1.1): 훑는 부채꼴의 가운데 방향(rad). 지금 총구가 향하는 곳은 abilities.ts sweepAngle */
  sweep?: number;
  /** 정밀 사수 (18 문서 1.1): 준비된 채로 값진 표적을 기다린 시간(초) */
  marksmanWait?: number;
  // ─── 19 문서 2.3절 (classActs.ts, turrets.ts) ───
  /** 고르지 않았지만 다른 능력이 함께 준 능력 (classes.ts withGranted) */
  granted?: readonly string[];
  /** 잇달아 쏘는 중인 사격 */
  volleys?: Volley[];
  /** 집중 사격을 하던 중인가, 이번에 늘린 시간 */
  focusOn?: boolean;
  focusExtra?: number;
  /** 광란 사격: 최근 처치 시각 */
  killTimes?: number[];
  /** 탄띠 급탄: 다음 장전은 정말로 하는 차례인가 */
  beltUsed?: boolean;
  /** 고폭탄 띠: 쏜 탄 수 */
  heCount?: number;
  /** 사선 엄호: 지키는 동료 index */
  coverAlly?: number;
  /** 어깨 포탑: 다음 발까지, 지뢰밭: 마지막으로 지뢰를 떨군 자리 */
  shoulder?: number;
  mineAt?: { x: number; y: number };
}

/** 로켓병의 로켓 능력 효과 (부식·충격·불길) */
export interface RocketFx {
  corrode: boolean;
  push: number;
  fire: boolean;
}

/** 장비 쿨타임 (items.ts) */
export interface ItemCooldown {
  left: number;
  max: number;
}

/** 분대 자리에 깐 연막 (원거리 피해 감소) */
export interface SmokeZone {
  x: number;
  y: number;
  radius: number;
  left: number;
  reduction: number;
  /** 은폐 연막탄: 무리가 분대를 놓친다 (crowdControl.ts). 능력으로 까는 연막에는 없다 */
  conceal?: true;
  /** 은폐 연막탄의 결과 표시: 던진 대원과 분대를 놓친 적 수 */
  owner?: number;
  got?: number;
}

/** 화력 폭풍 불길 (주기마다 반경 안 적에게 피해) */
export interface FireZone {
  x: number;
  y: number;
  radius: number;
  left: number;
  tickLeft: number;
  damage: number;
  owner: number;
  /** 로켓이 남긴 불이면 폭발 처치로 세어 무기 파편이 부서진다. 화염 방사와 분대 스킬의 불은 아니다 */
  explosive: boolean;
}

/** 분대 전체에 걸리는 능력 효과 */
export interface SquadFx {
  /** 전투 처치: 분대 이동·연사 가속 남은 시간 */
  careLeft: number;
  /** 이동 장비(반응 촉진제·추진 보조 장치)의 남은 시간과 분대 이동 배율 */
  hasteLeft: number;
  hasteMul: number;
  /** 지금 쓰는 가속보다 약하지만 더 오래 남은 가속 (hasteSquad). 센 쪽이 끝나면 이어진다 */
  hasteRest?: { left: number; mul: number }[];
  smokes: SmokeZone[];
  fires: FireZone[];
  /** 전개 장갑판과 번식 억제제 구름 (gear.ts). 처음 쓸 때 만든다 */
  plates?: Plate[];
  mists?: BroodMist[];
  /** 추진 보조 장치로 분대가 튀어 나가는 중 (gear.ts) */
  thrust?: Thrust;
}

/** 적에게 걸린 능력 효과 (처음 걸릴 때 만든다) */
export interface EnemyFx {
  /** 제압 사격 감속 남은 시간 */
  slowLeft: number;
  /** 기관총 제압(12.8) 감속 남은 시간과 배율 (중첩 없음) */
  mgSlowLeft?: number;
  mgSlowMul?: number;
  /** 부식 탄두 남은 시간 */
  corrodeLeft: number;
  /** 표적 지정 남은 시간 */
  markLeft: number;
  /** 조명탄의 빛 안 (느려진다. 피해를 더 받는 것은 scanLeft) */
  litLeft?: number;
  /** 발 묶기: 기관총에 맞은 횟수 */
  lockHits?: number;
  /** 경직탄 정지 남은 시간 (저격, 결정 54). 표시층이 멈춘 적 표시에 쓴다 */
  stunLeft?: number;
  /** 제압 사격의 조준 봉쇄 남은 시간 (기관총병). 원거리 적이 조준하지 못한다 */
  jamLeft?: number;
  /** 폭발에 밀려나는 남은 시간과 남은 거리 (결정 94, crowdControl.ts) */
  pushLeft?: number;
  pushX?: number;
  pushY?: number;
  /** 섬광탄: 눈이 멀어 멈춘 시간, 그 뒤까지 느려지는 시간 */
  blindLeft?: number;
  dazeLeft?: number;
  /** 연막탄: 분대를 놓친 남은 시간과 맴도는 연막의 가운데 */
  lostLeft?: number;
  lostX?: number;
  lostY?: number;
  /** 냉각 장막 (뱀서 전환 전술): 이 틱까지 느려지고 피해를 더 받는다 */
  chillUntil?: number;
  chillSlow?: number;
  chillDamage?: number;
  /** 위장 감지기에 걸린 시간, 번식 억제제 구름 안 (gear.ts) */
  scanLeft?: number;
  mistLeft?: number;
  /** 새 스킬에 다시 멈추지 않는 남은 시간 (crowdControl.ts stunEnemy) */
  stunRest?: number;
  /** 분대 스킬 "긴급 냉각"에 얼어붙은 남은 시간: 피해를 더 받는다 (멈춤은 stunLeft) */
  frostLeft?: number;
}

/** 전술 폭발의 출처 (표시와 소리용): 지뢰의 이어 터짐, 포탄, 지뢰, 미사일, 미끼, 소이탄, 건십 드론의 탄, 폭격 요청, 합동 사격, 분대 고유 스킬의 포탄과 지뢰 */
export type TacticBlastSource = 'chain' | 'shell' | 'mine' | 'missile' | 'well' | 'fire' | 'droneShell' | 'bomb' | 'drill' | 'squadShell' | 'squadMine';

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
  /** 능력 효과(감속·부식·표적 지정). 걸린 적 없으면 없음 */
  fx?: EnemyFx;
  /** 감응병이 건 공포·지배 (psi.ts). 지배 중에는 suppressed 도 true 다 */
  psi?: EnemyPsi;
  /** 정예 변형 (적 설계 2.8). 같은 ID, HP·피해 배율과 금색 테두리 */
  variant?: 'elite';
  /** 지휘 개체 (추락지 승무원 지휘관). elite 보호막 상태를 함께 쓴다 */
  commander?: boolean;
  /**
   * 챕터 4~7 역할 (03 의 안정 ID). 외형은 kind 를 빌리고, 연구·노획 보고·표시는 이 ID 를 쓴다.
   * linker·infector·outpost_spire 와 챕터 보스(brood_mother·walker·nest_controller·overseer·origin)
   */
  role?: EnemyRole;
  /** 움직이지 않는 개체 (구조물·번식 모체): 추적·재배치·밀어내기에서 빠진다 */
  fixed?: boolean;
  /** 연결체 연결 상태: 짝 id, 연결 대상 id(-1 이면 아직 없음), 연결까지 남은 시간, 원천 여부, 고정 대상 id(-1 이면 없음) */
  link?: { partnerId: number; targetId: number; delayLeft: number; source: boolean; prefer: number };
  /** 이 적에게 걸린 연결 수 (0 보다 크면 연결받는 중) */
  linkCount?: number;
  /** 챕터 보스 행동 상태 (chapterThreats.ts) */
  ai?: BossAi;
  /** 응답회 조원 상태 (rival/cell.ts, 계획 12). 테스트 모드에서만 있다 */
  rival?: RivalAgent;
  /** 무리 (crowdRoles.ts, 03 3.6.4): 무리장 id(자기 id 면 무리장, -1 이면 무리 해산), 굳음 남은 시간, 무리장 곁 가속 여부 */
  pack?: { leaderId: number; frozen: number; boosted: boolean };
  /** 갑주 파괴 (crowdRoles.ts, 03 3.6.4): 없음 = 갑주 없음, false = 갑주(피해 감소), true = 깨짐(빨라짐) */
  armorBroken?: boolean;
  /** 측면 우회 (crowdRoles.ts, 03 3.6.4): 돌아 들어오는 쪽(1 = 반시계, -1 = 시계). 없으면 곧장 쫓는다 */
  flankSide?: 1 | -1;
  /** 측면 우회 중 실제 이동 방향(라디안, atan2). 표시층이 몸 방향으로 쓴다. 곧장 쫓을 때는 표적 방향과 같다 */
  moveAngle?: number;
  /** 숙주 부화까지 남은 시간(초, infestation.ts). 0 이 되면 터져 번식 유충이 나온다. 표시층은 warnTime 안에서 깜빡인다 */
  hatchLeft?: number;
  /** 번식체가 시민을 붙잡은 뒤 멈춘 남은 시간(초, infestation.ts). 이 동안 움직이지도 감염시키지도 않는다 */
  grabLeft?: number;
  /** 많은 적 배율로 늘어난 무리 (캠페인 horde.ts, 뱀서 전환 shiftHorde.ts): 체력이 낮고 전리품 확률이 낮다 */
  horde?: true;
  /** 늘어난 무리의 전리품 확률 배율 (캠페인 horde.ts) */
  hordeShare?: number;
  /** 분대 대신 향하는 목적지 이름 (실내 맵, walls.ts setPathGoal). 없으면 분대를 노린다 */
  goal?: string;
  /** 실내 맵: 표적까지 곧장 갈 수 없어 길을 따라가는 중 (몇 틱마다 다시 본다) */
  blockedView?: boolean;
  /**
   * 보수 드론 (machineSupport.ts): 집 기계 id, 상태(repair = 기계 곁 수리·대기, hunt = 대원에게 돌진, arming = 자폭 예고),
   * 자폭까지 남은 시간(초, arming 일 때), 지금 고치는 기계 id(-1 이면 없음, 수리 빔 표시용)
   */
  /** 강하체 (gliders.ts): 단계(ground 땅·rise 상승·air 비행·stall 착지 뒤 멈춤), 단계 남은 시간(초, ground 면 다음 강하까지), 착지 지점 */
  glide?: { phase: 'ground' | 'rise' | 'air' | 'stall'; timer: number; tx: number; ty: number };
  /** 통제체 (controllers.ts): 단계(idle 대기·aim 정신 교란 예고), 단계 남은 시간(초), 노리는 대원 index(-1 없음), 예고 시작 때 HP(취소 판정) */
  /** 강습체 (troopers.ts): 다음 투척까지(초), 투척 자세 남은 시간, 포효 남은 시간, 다시 포효할 수 있을 때까지(초) */
  assault?: { throwCd: number; poseLeft: number; roarLeft: number; roarCd: number };
  /**
   * 돌파체 (breakers.ts).
   * - phase: 'walk' 걷기 / 'aim' 돌진 예고(멈춤) / 'dash' 돌진
   * - timer: **남은** 초(줄어든다). walk = 다음 돌진 시도까지, aim = 예고 끝까지(시작 때 balance.breaker.aimTime). dash 에서는 쓰지 않는다
   * - dirX, dirY: aim 시작 때 잠근 돌진 방향(단위 벡터), aim·dash 동안 그대로. left: dash 의 남은 거리(시작 때 dashDistance)
   * - target: 고정한 대원 index, -1 이면 없음(광분 아님). hit: 이번 돌진에 맞은 대원 비트
   */
  breach?: { phase: 'walk' | 'aim' | 'dash'; timer: number; dirX: number; dirY: number; left: number; target: number; hit: number };
  mind?: { phase: 'idle' | 'aim'; timer: number; target: number; hpAtAim: number };
  drone?: { homeId: number; mode: 'repair' | 'hunt' | 'arming'; armLeft: number; repairingId: number };
}

export type EnemyRole = 'linker' | 'infector' | 'outpost_spire' | 'brood_mother' | 'walker' | 'nest_controller' | 'overseer' | 'origin' | 'host' | 'repair_drone' | 'glider' | 'controller' | 'trooper' | 'breaker' | RivalRole;

/** 챕터 보스 행동 상태. 타이머는 초, phase 는 근원체 단계(0~2) */
export interface BossAi {
  timerA: number;
  timerB: number;
  timerC: number;
  /** 흰빛 막 남은 시간 (주재체) */
  wardLeft: number;
  /** 공격 준비 동작(예고) 중인 공격과 남은 시간 (03 2.7): 주재체 흰빛 막 'ward', 근원체 방사 탄 'ring' */
  charge?: 'ward' | 'ring' | null;
  chargeLeft?: number;
  phase: number;
}

/**
 * 예고 뒤 터지는 구역 피해 (포격·정신 파동, 03 2.7 예고 원칙). delay 동안 표시만 하고, 0 이 되는 틱에
 * 반경 안 활동 대원에게 피해를 준 뒤 사라진다. 고리형(inner > 0)은 inner 밖·radius 안만 맞는다
 */
export interface Hazard {
  x: number;
  y: number;
  radius: number;
  inner: number;
  delayLeft: number;
  delayMax: number;
  damage: number;
  kind: 'artillery' | 'pulse' | 'selfDestruct' | 'landing' | 'grenade';
}

/** 폭발 탄의 효과. push 는 밀어내는 거리(폭심 기준), flash 는 피해 없이 눈을 멀게 한다 */
export interface ExplodeSpec {
  radius: number;
  damage: number;
  rocket?: RocketFx;
  push?: number;
  flash?: true;
  /** 확산탄: 작은 탄 넷으로 갈라져 다시 터진다. 값은 작은 탄 하나의 피해 */
  cluster?: number;
  /** 이중 탄두: delay 초 뒤 같은 자리에서 피해 × mul 로 한 번 더 */
  again?: { delay: number; mul: number };
  /** 섬광이 멈추는 시간(초). 없으면 balance 값 */
  stopSec?: number;
  /** 던진 소형 장비: 터진 뒤 결과(itemResult)를 알린다 */
  itemId?: string;
}

/** 아군 탄 종류 (표시 구분용) */
export type ProjectileKind = SquadWeaponKind | 'rocket' | 'grenade';

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  travelLeft: number;
  alive: boolean;
  kind: ProjectileKind;
  tier: WeaponTier;
  /** 쏜 대원 index (처치 기록용), 없으면 -1 */
  owner: number;
  /** 앞으로 더 관통할 수 있는 적 수 */
  pierceLeft: number;
  /** 이미 맞힌 적 id (관통 탄이 같은 적을 두 번 맞히지 않게) */
  hitIds: number[];
  /** 폭발 탄이면 반경·피해 (처음 닿거나 이동이 끝나면 터진다) */
  explode: ExplodeSpec | null;
  /** 소형 장비로 던진 것이면 장비 ID (그림·소리 구분) */
  itemId?: string;
  /** 지휘 개체·엘리트·보스에게 주는 피해 배율 */
  eliteMul: number;
  /** 명중 기록 여부 (탄 하나는 한 번만 명중으로 센다) */
  counted: boolean;
  /** 아군 방어조가 쏜 탄 (garrison.ts, 처치 집계용) */
  ally?: true;
  /** 치명타 탄 (저격총, 12.9): 맞으면 critHit 이벤트 */
  crit?: boolean;
  /** 급소 사격 탄 (결정 54): 엘리트·지휘·보스가 아닌 적은 한 발에 처치 */
  execute?: boolean;
  /** 표시용 (18 문서 1.1): 정밀 사수의 강화 사격 탄 / 쌍발의 두 줄 가운데 어느 쪽인가. 두 탄은 거의 같은 자리를 날아 비켜 그려야 보인다 */
  enhanced?: true;
  lane?: 1 | -1;
  /** 관통할 때마다 피해 감소 비율 (저격총, 12.9) */
  falloff?: number;
  /** 맞은 적 감속 (기관총 제압, 12.8) */
  hitSlow?: { sec: number; mul: number };
  /** 맞은 적을 밀어내는 산탄 (펌프 산탄총) */
  hitPush?: { push: number; radius: number };
  /** 쫓아가는 미사일 (classActs.ts steer): 표적 id, 초당 도는 각도(rad), 쏠 수 있는 거리. 표적이 아닌 적은 지나친다 */
  homing?: { id: number; turn: number; range: number };
  /** 고폭탄 띠: 맞은 자리에서 작게 터진다 */
  he?: true;
  /** 표시용: 유도탄, 벌집·포탑 로켓, 유탄, 파편, 철갑탄 */
  act?: 'guided' | 'swarm' | 'shell' | 'shard' | 'ap';
  /** 뱀서 전환: 쓰러뜨린 무리를 지나간 횟수 (shiftHorde.ts) */
  passed?: number;
  /** 보스를 겨눈 탄 (결정 98): 무리를 다치게 하며 지나간다. 값은 지나간 산 무리의 수 */
  through?: number;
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
  /** 쏜 쪽 (표시 색 구분용). 없으면 외계인 */
  source?: 'rival' | 'boss';
  /** 엄폐물 안에서 쏜 탄: 처음 빠져나올 때까지는 막히지 않는다. 첫 이동 때 정한다 */
  leavingCover?: boolean;
  /** 예고가 있는 큰 한 발 (체력 칸 규칙에서 2칸) */
  heavy?: true;
}

/** 현장 전리품 (결정 27). key: 재료 키(sample, alloy, core, fragment, rare) 또는 specimen:<적 ID> */
export interface LootDrop {
  id: number;
  x: number;
  y: number;
  key: string;
  amount: number;
  alive: boolean;
  /** 떨어진 틱 (표시 연출용) */
  tick: number;
}

export interface LootState {
  drops: LootDrop[];
  /** 대원이 주워 확보한 양 (재료 키별) */
  secured: Record<string, number>;
  /** 유해를 이미 떨어뜨린 적 종류 */
  specimens: Record<string, true>;
  nextId: number;
}

/** 지상 작전에서는 쓰지 않는다(결정 26: 경험치 보석 폐지). 공용 진행 코드와 시험용으로 남긴다. */
export interface XpGem {
  x: number;
  y: number;
  value: number;
  alive: boolean;
}

/** 승리 사유: boss(생존 목표), extracted(회수 후 후송), captured(포획 확보) */
export type VictoryReason = 'boss' | 'extracted' | 'captured' | 'rescued' | 'destroyed' | 'defused' | 'delivered' | 'covert' | 'held' | 'raided';

/** 패배 사유: overrun(지휘실 함락), death(전멸), timeout(제한 시간 초과, 생존 대원은 강제 후송), aborted(목표 전 철수 후 탈출) */
export type DefeatReason = 'death' | 'timeout' | 'aborted' | 'overrun';

export type Outcome =
  | { result: 'victory'; reason: VictoryReason }
  | { result: 'defeat'; reason: DefeatReason };

/** 후송 지점 (모든 미션 공통). open 이후 분대 중심이 반경 안에 들어가면 탈출한다. */
export interface ExtractionState {
  x: number;
  y: number;
  radius: number;
  /** 'objective' = 목표 달성으로 열림, 'abort' = 철수(탈출) 요청으로 열림, 'timeout' = 제한 시간으로 수송기 자동 출발 */
  cause: DropshipCause;
  openTick: number;
}

/** 충격파의 까닭: 보호막 붕괴, 체력 단계, 무력화, 확보 중, 처치 */
export type HordeShockCause = 'shield' | 'wound' | 'suppressed' | 'hold' | 'killed';

export type GameEvent =
  | PsiEvent // 감응병 (psi.ts)
  /** 기갑병 (mech.ts) */
  | MechEvent
  | SquadSkillEvent // 분대 고유 스킬 (squadSkill.ts)
  | CommandEvent // 장교의 지휘 명령과 승계 (commandOrder.ts)
  /** 유전자 강화가 발동 (genes.ts): mind_recoil 은 되받은 적의 자리, second_heart 는 쓰러진 자리, battle_rush 는 북돋운 대원의 자리 */
  | { type: 'geneTriggered'; index: number; geneId: string; x: number; y: number }
  | CellEvent // 체력 칸 (healthCells.ts)
  | GearEvent // 소형 장비 (gear.ts)
  | TurretEvent // 기술병의 설치물 (turrets.ts)
  | DroneEvent // 의무병의 드론 (medicDrones.ts)
  | ShieldEvent // 들고 서는 방패 (shield.ts)
  /**
   * 적 피격. id = Enemy.id (fx 가 적별로 피해 숫자를 합친다), kind = 표시 외형, stableId = 03 안정 ID(원거리·역할 포함),
   * elite = 정예, shielded = 피해가 전부 보호막(정예 보호막·흰빛 막)에 막혔다 (amount 0 일 수 있다).
   * 시뮬레이션은 항상 채운다. 선택 필드인 것은 표시 계층 테스트의 손으로 만든 이벤트를 깨지 않기 위해서다
   */
  | { type: 'enemyHit'; id?: number; kind?: EnemyKind | 'boss'; stableId?: string; x: number; y: number; amount: number; elite?: true; shielded?: true }
  /** 적 처치. explosive = 폭발 처치(파편·전리품 손실). id·stableId·explosive 는 시뮬레이션이 항상 채운다 */
  | { type: 'enemyKilled'; id?: number; kind: EnemyKind | 'boss'; stableId?: string; x: number; y: number; explosive?: boolean; elite?: true }
  | { type: 'playerHurt'; amount: number }
  | { type: 'soldierHurt'; index: number; amount: number }
  | { type: 'soldierDowned'; index: number; x: number; y: number }
  | { type: 'soldierPickedUp'; index: number; by: number }
  | { type: 'soldierDropped'; index: number; x: number; y: number }
  | { type: 'soldierStabilized'; index: number }
  | { type: 'soldierKilled'; index: number; x: number; y: number }
  | { type: 'lootPicked'; item: string; amount: number; x: number; y: number; index: number }
  /** perShell = 한 발씩 넣는 총(펌프 산탄총), manual = 플레이어가 명령한 장전 (결정 73) */
  | { type: 'soldierReload'; index: number; x: number; y: number; kind: SquadWeaponKind; duration: number; perShell?: boolean; manual?: boolean }
  | { type: 'soldierFired'; index: number; x: number; y: number; dirX: number; dirY: number; kind: ProjectileKind; tracer?: boolean }
  /** 저격총 치명타 명중 ("치명!" 표시·전용 소리, 12.9) */
  | { type: 'critHit'; index: number; id?: number; x: number; y: number; damage: number }
  /** cone = 한쪽으로 터진 폭발 (기갑병의 기뢰): (dirX, dirY) 쪽으로 길이 length, 반각 half(rad)의 부채꼴에도 파편이 튄다 */
  | { type: 'explosion'; x: number; y: number; radius: number; push?: number; cone?: { dirX: number; dirY: number; length: number; half: number } }
  /** 섬광탄이 터졌다 (결정 94) */
  | { type: 'flashBurst'; x: number; y: number; radius: number; targets: number }
  | { type: 'squadHeal'; index: number; x: number; y: number; radius: number }
  | { type: 'xpPicked'; value: number }
  /** 공생 겔 통이 나타남 / 확보됨(lootPicked 도 함께 나온다) / 시간이 다 되어 부서짐 (simulation/gel.ts) */
  | { type: 'gelAppeared'; x: number; y: number; amount: number }
  | { type: 'gelSecured'; x: number; y: number; amount: number }
  | { type: 'gelBroken'; x: number; y: number }
  | { type: 'levelUp'; level: number }
  | { type: 'pulse'; x: number; y: number; radius: number }
  /** 보스·지휘 개체가 흔들려 둘레의 무리가 밀려난다 (결정 98, bossRelief.ts) */
  | { type: 'hordeShock'; x: number; y: number; radius: number; cause: HordeShockCause }
  | { type: 'bossSpawned' }
  | { type: 'bossTelegraph' }
  | { type: 'bossDash' }
  | { type: 'fallbackHeal'; amount: number }
  | { type: 'radio'; text: string }
  | { type: 'enemyAim'; x: number; y: number }
  | { type: 'enemyShot'; x: number; y: number }
  /** 적 탄이 낮은 엄폐물에 막힘 (결정 62) */
  | { type: 'coverHit'; x: number; y: number }
  /** 탄이 실내 벽이나 닫힌 문에 막힘 (결정 61). friendly = 아군 탄 */
  | { type: 'wallHit'; x: number; y: number; friendly: boolean }
  /** 실내 문이 열리거나 닫힘 / 적이 두드려 부숨 */
  | { type: 'doorMoved'; id: string; open: boolean; x: number; y: number }
  | { type: 'doorBroken'; id: string; x: number; y: number }
  /** 잔해를 주움. remaining = 수송기를 부르기까지 남은 수, extra = 필요한 수를 넘긴 추가 조각의 전리품, bonus = 전부 모은 덤 (둘 다 lootPicked 도 함께 나온다) */
  | { type: 'debrisCollected'; x: number; y: number; remaining: number; extra?: ObjectiveLoot; bonus?: ObjectiveLoot }
  | { type: 'extractionOpen'; x: number; y: number }
  | { type: 'eliteSpawned'; x: number; y: number }
  | { type: 'eliteSuppressed'; x: number; y: number }
  | { type: 'shieldBroken'; x: number; y: number }
  /** 무리장 등장 / 처치로 무리가 굳음 (crowdRoles.ts). members = 함께 나온·굳은 무리원 수 */
  | { type: 'packSpawned'; id: number; x: number; y: number; members: number }
  | { type: 'packBroken'; id: number; x: number; y: number; members: number }
  /** 갑주 돌격체의 등껍질이 깨짐 (crowdRoles.ts): 흰빛 1프레임·파편·깨지는 소리 */
  | { type: 'armorBroken'; id: number; x: number; y: number }
  | { type: 'eliteSummon'; x: number; y: number; count: number }
  /** 연결체 연결선이 이어짐 / 끊김(원천 사망·연막·대상 사망) */
  | { type: 'linkFormed'; sourceId: number; targetId: number }
  | { type: 'linkBroken'; sourceId: number; targetId: number; cause: 'source' | 'smoke' | 'target' }
  /** 구역 피해 예고 시작 / 폭발 */
  | { type: 'grenadeThrown'; id: number; x: number; y: number; tx: number; ty: number }
  | { type: 'trooperRoar'; id: number; x: number; y: number }
  | { type: 'breakerLock'; id: number; target: number }
  | { type: 'breakerAim'; id: number; x: number; y: number; dirX: number; dirY: number; length: number }
  | { type: 'breakerDash'; id: number }
  | { type: 'breakerHit'; id: number; target: number; x: number; y: number }
  | { type: 'mindAim'; id: number; x: number; y: number; target: number }
  | { type: 'mindCancelled'; id: number; reason: 'damage' | 'smoke' | 'target' }
  | { type: 'mindStruck'; id: number; target: number; duration: number; resisted: boolean }
  | { type: 'gliderRise'; id: number; x: number; y: number }
  | { type: 'gliderLanded'; id: number; x: number; y: number }
  | { type: 'hazardArmed'; x: number; y: number; radius: number; kind: Hazard['kind'] }
  | { type: 'hazardBlast'; x: number; y: number; radius: number; kind: Hazard['kind'] }
  /** 챕터 보스 행동: 번식·포격·연결체 호출·정신 파동·흰빛 막·소환·근원체 단계 */
  | { type: 'bossAction'; role: EnemyRole; action: 'brood' | 'volley' | 'link' | 'pulse' | 'wardCharge' | 'ward' | 'summon' | 'ringCharge' | 'ring' | 'phase'; x: number; y: number }
  /** 보스 단계 전환 (근원체 HP 66%·33% 아래: phase 1·2). 2부 작전의 보스 교대는 stageCleared */
  | { type: 'bossPhase'; role: EnemyRole; phase: number; x: number; y: number }
  /** 2부 연속 작전: 주재체가 쓰러짐 → 근원체 등장 예고 */
  | { type: 'stageCleared'; stage: number }
  /** 구조 목표: 시민 발견(따라오기 시작)·사망 / 파괴 목표: 구조물 파괴 */
  | { type: 'civilianFound'; x: number; y: number }
  | { type: 'civilianLost'; x: number; y: number; alive: number }
  /** 따라오던 시민이 맞았다 (civilians.ts). hp = 남은 칸 */
  | { type: 'civilianHurt'; x: number; y: number; hp: number }
  /** 번식체가 시민을 숙주로 바꿈 / 숙주가 터져 유충이 나옴 (infestation.ts) */
  | { type: 'civilianInfected'; id: number; x: number; y: number }
  | { type: 'hostHatched'; id: number; x: number; y: number; larvae: number }
  /** 시민이 수송기에 탔다 (일반 구조 작전). boarded = 지금까지 탄 시민 수 */
  | { type: 'civilianBoarded'; index: number; x: number; y: number; boarded: number }
  /** 수송기가 떠날 때 타지 못한 살아 있는 시민 수 (일반 구조 작전, 0 이면 보내지 않는다) */
  | { type: 'civiliansLeft'; count: number }
  | { type: 'structureDestroyed'; x: number; y: number; remaining: number }
  /** 확산 저지: 전원 장치를 끔(남은 수, 늘어난 초) / 본체 정지 / 시간 초과로 확산 */
  | { type: 'nodeCut'; x: number; y: number; remaining: number; addSec: number }
  | { type: 'coreStopped'; x: number; y: number }
  | { type: 'defuseFailed'; x: number; y: number }
  /** 호송: 차량 피격·파괴·도착, 막힌 길을 치움(남은 곳 수) */
  | { type: 'vehicleHurt'; x: number; y: number; amount: number }
  | { type: 'vehicleDestroyed'; x: number; y: number }
  | { type: 'vehicleArrived'; x: number; y: number }
  | { type: 'blockCleared'; x: number; y: number; remaining: number }
  /** 비밀 작전: 요원 합류·들킴·전사 / 자료를 뺐거나 구역을 끝냄(남은 곳) / 중계 장치를 잃음 */
  | { type: 'covertAgent'; status: 'joined' | 'exposed' | 'lost'; x: number; y: number }
  | { type: 'dataTaken'; x: number; y: number; remaining: number }
  | { type: 'relayLost'; x: number; y: number; last: boolean }
  /** 기지 방어전: 침입 예고·개방, 장치를 잃음 (key = 지휘실) */
  | { type: 'breachWarning'; x: number; y: number }
  | { type: 'breachOpened'; x: number; y: number }
  /** 아군 방어조 (garrison.ts): 지원 도착, 발사, 쓰러짐, 전사, 한 조에 움직이는 사람이 없음 */
  | { type: 'allyArrived'; name: string; count: number; x: number; y: number }
  | { type: 'allyFired'; x: number; y: number; dirX: number; dirY: number }
  | { type: 'allyDowned'; x: number; y: number }
  | { type: 'allyKilled'; x: number; y: number }
  | { type: 'allyGroupLost'; name: string; x: number; y: number }
  | { type: 'deviceLost'; x: number; y: number; name: string; key: boolean }
  /** 비행체 돌입: 제어반을 끔(남은 수) / 조종실에 지휘 개체 등장 / 자리를 떠나 싸우기 시작 / 처치 */
  | { type: 'consoleCut'; x: number; y: number; remaining: number }
  /** 불시착한 비행체: 바깥 출입구를 엶 */
  | { type: 'hatchOpened'; x: number; y: number }
  | { type: 'leaderSpawned'; x: number; y: number }
  | { type: 'leaderEngaged'; x: number; y: number }
  | { type: 'leaderDown'; x: number; y: number }
  | { type: 'runEnded'; outcome: Outcome }
  | { type: 'extractionCalled'; x: number; y: number; cause: DropshipCause }
  /** 수송기 출발 (분대 설계 12.1). arriveIn = 착륙까지 남은 초 */
  | { type: 'dropshipInbound'; x: number; y: number; cause: DropshipCause; arriveIn: number }
  /** 수송기 엄호 사격 (결정 99): 쏘기 시작 / 한 발. gun = 0 왼쪽·1 오른쪽 포, (x, y) = 착탄점 */
  | { type: 'coverFireStarted'; x: number; y: number }
  | { type: 'coverShot'; gun: 0 | 1; x: number; y: number }
  /** 수송기 착륙·램프 개방 (탑승 시작) */
  | { type: 'dropshipLanded'; x: number; y: number }
  /** 대원 탑승. carried = 함께 태운 업힌 대원 index, 없으면 -1 */
  | { type: 'soldierBoarded'; index: number; x: number; y: number; carried: number }
  /** 수송기 이륙 (boarded = 탑승 대원 수, left = 두고 간 대원 수) */
  | { type: 'dropshipTakeoff'; x: number; y: number; boarded: number; left: number }
  /** 이륙 때 구역 밖에 남은 대원 (downed: 쓰러진 채 = 전사, 아니면 실종 = 전사와 같은 처리) */
  | { type: 'soldierLeftBehind'; index: number; x: number; y: number; downed: boolean }
  /** 소형 장비 사용 (분대 설계 12.4). (tx, ty) = 투척 지점·치료 대상 위치 */
  | { type: 'itemUsed'; index: number; itemId: string; slot: number; x: number; y: number; tx: number; ty: number }
  /** 소형 장비 명령을 실행하지 못함 (사유는 UI 툴팁·알림용) */
  | { type: 'itemFailed'; index: number; slot: number; reason: ItemBlockReason }
  | { type: 'squadExtracted'; survivors: number; left: number }
  /** 능력 발동 (07 9.2). HUD 는 카드를 번쩍이고, 사운드는 능력별 소리를 낸다 */
  | { type: 'abilityTriggered'; index: number; abilityId: string; x: number; y: number }
  | ClassFxEvent // 병과 능력이 보이는 순간의 자리·방향·반경 (abilities.ts)
  /** 재기·생명선으로 쓰러진 대원이 일어남 */
  | { type: 'soldierRevived'; index: number; x: number; y: number }
  /** 연막 전개 (표시용) */
  | { type: 'smokeDeployed'; x: number; y: number; radius: number; duration: number; conceal?: true }
  /** 뱀서 전환 (결정 79, shift.ts): 조각을 주움 / 분대 레벨이 오름 (x, y = 분대 중심) */
  | { type: 'shardPicked'; x: number; y: number; value: number; index: number }
  | { type: 'squadLevelUp'; level: number; x: number; y: number }
  /** 전술 고르기 시작 (이때부터 고를 때까지 phase 는 'levelup') / 고름 (rank = 새 단계) */
  | { type: 'tacticOffered'; level: number; choices: TacticId[]; reroll?: true }
  | { type: 'tacticPicked'; id: TacticId; rank: number }
  /** 연쇄 폭발이 터짐 / 전장 응급 회복 (amount = 분대가 실제로 회복한 HP 합). 충격파는 기존 'pulse', 드론은 weapons.ts orbitBladePositions */
  | { type: 'tacticBlast'; x: number; y: number; radius: number; src: TacticBlastSource }
  /** 지원 화기 (shiftTactics.ts): 저격 (x, y → x2, y2, 표적은 tx, ty), 지향성 폭약의 부채꼴 (half = 반각, π 면 한 바퀴), 기총 소사 한 줄 (delay 초 뒤 (x, y)에서 시작해 sec 초 동안 훑는다), 드론의 한 발 */
  | { type: 'tacticBeam'; x: number; y: number; x2: number; y2: number; width: number; tx: number; ty: number }
  | { type: 'tacticFan'; x: number; y: number; angle: number; half: number; length: number }
  | { type: 'tacticStrafe'; x: number; y: number; dirX: number; dirY: number; length: number; width: number; delay: number; sec: number }
  | { type: 'droneShot'; x: number; y: number; x2: number; y2: number; drone: number }
  /** 포격·미사일·소이탄을 쏘아 올림(분대 자리), 미끼·연막이 놓임(그 자리), 지원 화기가 진화함 */
  | { type: 'tacticLaunch'; id: TacticId; x: number; y: number }
  | { type: 'tacticCombo'; id: ComboId; x: number; y: number }
  | { type: 'tacticHeal'; x: number; y: number; amount: number }
  | FieldSupplyEvent; // 맵에서 줍는 물건 (fieldSupply.ts)

/**
 * 테스트 모드(결정 40) 보조 기능. 테스트 모드 런에서만 넣는다. 캠페인·예전 흐름 런에는 없어서 기존 동작·결정성이 그대로다.
 * 게임 속도는 앱 루프가 시간 배율로 처리하고, 적 즉시 생성·즉시 탈출은 src/sandbox/tools.ts 가 기존 함수로 한다.
 */
export interface SandboxRunOptions {
  /** 대원이 피해를 받지 않는다 (damageSoldier) */
  invincible: boolean;
  /** 시간표에 따른 일반 적 생성을 멈춘다 (updateSpawning). 지휘 개체·보스·목표 개체는 그대로 */
  spawnPaused: boolean;
  /** 응답회 한 조를 내보낸다. 값은 함께 나오는 외계 무리 비율 (계획 12 의 1단계). 없으면 응답회가 나오지 않는다 */
  rivalCrowd?: number;
  /** 조 편성 (content/rival.ts RIVAL_TEAMS). 없으면 침투원만 */
  rivalTeam?: RivalTeam;
  /** 부술 수 있는 유인 신호기 수. 없으면 0 */
  rivalBeacons?: number;
}

export interface RunState {
  balance: Balance;
  /** 기지 방어전의 아군 방어조 (garrison.ts). 없는 작전에는 없다 */
  garrison?: GarrisonState;
  /** 통제체 분대 쉼 (controllers.ts): 마지막 정신 교란이 풀린 뒤 새 예고를 막는 남은 초. 없으면 0 */
  mindRestLeft?: number;
  /** 감응 (psi.ts): 전용 난수와 방어 구역. 감응병이 없는 런에는 없다 */
  psi?: PsiRun;
  rng: Rng;
  seed: number;
  /** 현재 작전(챕터). 생략 시 챕터 1 */
  chapter: ChapterDef;
  objective: ObjectiveState;
  /** 목표 배치 전용 RNG (전투 RNG 와 분리) */
  objectiveRng: Rng;
  /** 조준 흩어짐 전용 RNG (분대 구성이 바뀌어도 적 생성 난수열이 흔들리지 않도록 분리) */
  aimRng: Rng;
  /** 전리품 드롭 판정 전용 난수 */
  lootRng: Rng;
  /** 처치 전리품 (결정 27) */
  loot: LootState;
  /** 공생 겔 통 (launch.gelCans 가 있을 때만 생긴다) */
  gel?: GelRun;
  /** 출격 정보 (미션, 분대, 위협도) */
  launch: RunLaunch;
  /** 분대원. 순서는 출격 순서 */
  squad: Soldier[];
  radio: RadioState;
  phase: RunPhase;
  tick: number; // 실제 플레이 중에만 증가하는 정수 틱
  time: number; // tick 에서 계산한 경과 시간(초). 경계 판정 오차를 피하기 위해 tick / 틱레이트로 계산
  /** 분대 중심(앵커) */
  player: Player;
  moveX: number; // 정규화된 이동 입력
  moveY: number;
  enemies: Enemy[];
  projectiles: Projectile[];
  enemyShots: EnemyShot[];
  /** 낮은 엄폐물 (결정 62). null 이면 엄폐물 없이 싸운다 (비교 측정·규칙 테스트) */
  cover: CoverField | null;
  /** 실내 맵의 벽·문·길 (결정 61). null 이면 벽 없는 평소 작전 */
  walls: WallsState | null;
  /** 비행체가 떨어진 야외 전장의 자리 (19 문서 12절). 그 밖의 작전은 null */
  wreck: WreckSite | null;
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
  /** 등장한 지휘 개체 수 (balance.spawn.commanderTimes 순서) */
  commandersSpawned: number;
  /** 군중 역할 진행 (crowdRoles.ts): 무리장 시작 뒤 일반 생성된 잿빛 척후체 수. 처음 쓸 때 만든다 */
  crowd?: { chaserSpawns: number };
  /** 많은 적 배율의 남은 소수 몫 (horde.ts) */
  hordeCarry?: number;
  bossSpawned: boolean;
  /** 예고 구역 피해 (챕터 5~7 보스) */
  hazards: Hazard[];
  /** 챕터 4~7 진행: 연결체 다음 생성 틱, 2부 근원체 등장 틱(-1 이면 없음) */
  chapterRun: { linkerTick: number; stageTick: number };
  bossDefeated: boolean;
  boss: Enemy | null;
  outcome: Outcome | null;
  /** 열린 후송 지점 (목표 달성 또는 철수 요청 전에는 null) */
  extraction: ExtractionState | null;
  /** 철수 요청 여부 (명령: requestAbort) */
  abortRequested: boolean;
  /** 수송기 (분대 설계 12.1). 호출 전에는 null (dropship.ts) */
  dropship: DropshipState | null;
  /** 다음 틱 시작에 적용할 플레이어 명령 (commands.ts, 결정적 입력) */
  commands: RunCommand[];
  /** 적용한 명령 기록 (리플레이·결정성 검증용) */
  commandLog: { tick: number; cmd: RunCommand }[];
  /** 분대장 index (임명한 장교, 없으면 출격 분대의 최고 계급 장교, 그것도 없으면 -1). 보너스는 squad.ts activeCommand */
  commandLeader: number;
  /** 지휘 명령과 승계 (RunLaunch.commandOrders 를 켜고 분대장이 있는 런에만, commandOrder.ts) */
  command?: CommandRun;
  /** 병과 능력이 놓은 것과 늦게 터지는 것 (classActs.ts). 처음 쓸 때 만든다 */
  acts?: ActsField;
  /** 분대 고유 스킬 (RunLaunch.squadPlan 이 있고 뱀서 전환을 켠 런에만, squadSkill.ts) */
  squadSkill?: SquadSkillRun;
  /** 분대 전체 능력 효과 (보호 장막·전투 처치·연막·불길) */
  squadFx: SquadFx;
  /** 처치 기록 (적 안정 ID별, MissionReport.loot 용) */
  killLog: { killsByEnemy: Record<string, number>; explosiveKillsByEnemy: Record<string, number> };
  events: GameEvent[];
  nextId: number;
  hash: SpatialHash<Enemy>;
  /** 테스트 모드 보조 기능 (테스트 모드 런에서만 있다) */
  sandbox?: SandboxRunOptions;
  /** 뱀서 전환 진행 (RunLaunch.survivorShift 가 있을 때만 생긴다) */
  shift?: ShiftRun;
  /** 적 떼 속의 보스전 (결정 98). 무리를 늘린 런에서 보스가 나온 뒤에만 있다 */
  bossRelief?: BossReliefState;
  /** 기갑병의 기뢰·수리 안개·앞 방향 (mech.ts). 기갑병이 출격한 작전에만 있다 */
  mechFx?: MechFx;
  /** 전장의 일반인 (RunLaunch.bystanders 를 켠 런에만, bystanders.ts 결정 85) */
  bystanders?: BystanderRun;
  /** 응답회 진행 상태 (sandbox.rivalCrowd 가 있을 때만 생긴다) */
  rival?: RivalRun;
  stats: {
    damageTaken: number;
    peakEnemies: number;
    spawnSkipped: number;
    enemyShotsSkipped: number; // 적 탄 상한으로 건너뛴 발사 수
    coverBlocked: number; // 낮은 엄폐물이 막은 적 탄 수
  };
}

/** 초 → 틱 (양수 지속시간은 최소 1틱) */
export function ticksPerSecond(balance: Balance): number {
  return Math.round(1 / balance.run.fixedDt);
}

/** 조준 RNG 시드 소금 (전투·목표 RNG 와 다른 난수열) */
const AIM_SEED_SALT = 0x85ebca6b;

/**
 * 런 상태 생성.
 * - launch 에 RunLaunch(기지 → 런 입력)를 주면 그 미션·분대·위협도로 시작한다.
 * - ChapterDef 만 주면 그 챕터를 스토리 미션으로 보고 기본 분대(신병 4명)로 시작한다(테스트·도구·현재 앱 흐름용).
 * - 생략하면 챕터 1, 기본 분대.
 * - chapterOverride 를 주면 미션의 작전 정의 대신 그 챕터를 쓴다(데이터에 없는 시험용 작전).
 * v0.1 단일 요원 동치성은 분대 전환 결정(docs/decisions/2026-12-18-squad-system.md)으로 폐기했다.
 */
export function createRunState(
  seed: number,
  baseBalance: Balance = BALANCE,
  launch?: RunLaunch | ChapterDef,
  chapterOverride?: ChapterDef,
): RunState {
  const resolved = resolveLaunch(launch, seed);
  const run = resolved.launch;
  const chapter = chapterOverride ?? resolved.chapter;
  const shiftOn = shiftEnabled(run, chapter.objective.kind); // 뱀서 전환 (결정 79)
  const missionBalance = resolveMissionBalance(resolveChapterBalance(baseBalance, chapter), run);
  const balance = shiftOn ? shiftBalance(missionBalance, run, chapter) : missionBalance;
  const p = balance.player;
  const objectiveRng = createObjectiveRng(seed);
  const interior = resolveInterior(run, chapter, seed);
  const cover = interior ? new CoverField({ obstacles: () => interior.covers }) : createCover(run.mission, seed);
  const wreck = interior ? null : wreckSite(run.mission, seed);
  const state: RunState = {
    balance,
    rng: new Rng(seed),
    seed,
    chapter,
    objective: createObjectiveState(chapter, balance, objectiveRng, (x0, y0, x1, y1) => cover.scene.obstacles(x0, y0, x1, y1), run.defense, interior, wreck),
    objectiveRng,
    aimRng: new Rng((seed ^ AIM_SEED_SALT) >>> 0),
    lootRng: createLootRng(seed),
    loot: { drops: [], secured: {}, specimens: {}, nextId: 1 },
    launch: run,
    squad: [],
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
    cover,
    walls: interior ? createWalls(interior) : null,
    wreck,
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
    spawnBudget: shiftOn ? openingBudget(run, balance, interior !== null) : 0,
    commandersSpawned: 0,
    bossSpawned: false,
    hazards: [],
    chapterRun: { linkerTick: -1, stageTick: -1 },
    bossDefeated: false,
    boss: null,
    outcome: null,
    extraction: null,
    abortRequested: false,
    dropship: null,
    commands: [],
    commandLog: [],
    killLog: { killsByEnemy: {}, explosiveKillsByEnemy: {} },
    squadFx: { careLeft: 0, hasteLeft: 0, hasteMul: 1, smokes: [], fires: [] },
    commandLeader: run.squadBonus === false ? -1 : findCommandLeader(run.squad, run.leaderId),
    events: [],
    nextId: 1,
    hash: new SpatialHash<Enemy>(64),
    stats: { damageTaken: 0, peakEnemies: 0, spawnSkipped: 0, enemyShotsSkipped: 0, coverBlocked: 0 },
  };
  // '분대 화기' 단계(weaponLevels.projectile)는 1부터 시작한다. 실제 발사는 대원별 병과 무기가 한다.
  state.weaponLevels[p.startWeapon] = 1;
  if (run.gelCans) state.gel = createGelRun(seed);
  if (run.squad.some((d) => d.mech)) state.mechFx = createMechFx();
  run.squad.forEach((d, i) => state.squad.push(createSoldier(state, d, i)));
  startShields(state);
  if (shiftOn) state.shift = createShift(run, balance, missionBalance, chapter, seed);
  const psi = createPsiRun(state);
  if (psi) state.psi = psi;
  applySquadPlan(state); // 누적 레벨로 들고 시작하는 전술 (18 문서 3절)
  const skill = createSquadSkill(state);
  if (skill) state.squadSkill = skill;
  const command = createCommand(state);
  if (command) state.command = command;
  if (run.defense?.garrison) state.garrison = createGarrison(seed, run.defense.garrison);
  syncAnchor(state);
  const bystanders = createBystanders(state);
  if (bystanders) state.bystanders = bystanders;
  return state;
}
