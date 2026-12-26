// 분대 시스템 세션 간 공통 계약 (타입 전용)
// 설계: docs/design/02-squad-system.md · 구현 명세: docs/tasks/03-squad-system.md
// 이 파일을 바꾸려면 세 작업(시뮬레이션·메타·기지 UI)에 모두 영향이 가므로 작업 일지에 근거를 남긴다.
// 모든 명칭과 수치는 [잠정]이다.
import type { DefensePlan } from '../arena/plan';
import type { SquadSpecialtyId } from '../content/squadSpecialties';
import type { SquadEmblemId } from '../content/squads';
import type { InteriorLayout } from '../interior/layout';

/** 병과. 신병은 첫 진급 때 일곱 병과 중 하나를 고른다 (결정 109). heavy = 기관총병(옛 중화기병), support = 의무병 */
export type ClassId = 'rookie' | 'assault' | 'infantry' | 'rocketeer' | 'heavy' | 'sniper' | 'support' | 'engineer';

/** 무기 단계: 재래식 → 레이저 → 펄스 */
export type WeaponTier = 'conventional' | 'laser' | 'pulse';

/** 총기 계열 (결정 35, 분대 설계 12.3). 병과마다 쓸 수 있는 계열과 총기가 정해져 있다 */
export type GunFamily = 'rifle' | 'shotgun' | 'sniper' | 'mg';

/**
 * 총기 ID (결정 35, 분대 설계 12.3). 모든 총기는 무기 단계(WeaponTier)를 따로 가진다.
 * 시뮬레이션은 이 ID 로 발사 특성을 찾는다. 기존 4종과의 대응: 소총 rifle → assaultRifle, 산탄총 shotgun → pumpShotgun,
 * 저격총 sniperRifle → sniperRifle, 기관총 mg → lmg (이전 저장의 기관총은 경기관총이 된다).
 */
export type GunId =
  | 'assaultRifle' // 돌격소총 — 신병·보병 (19 문서 2절)
  | 'battleRifle' // 전투소총 — 보병
  | 'carbine' // 카빈 — 신병·로켓·의무·기술
  | 'pumpShotgun' // 펌프 산탄총 — 돌격
  | 'autoShotgun' // 자동 산탄총 — 돌격·기술
  | 'sniperRifle' // 저격총 — 저격
  | 'dmr' // 지정사수 소총 — 저격
  | 'lmg' // 경기관총 — 기관총병 (이동형 대안, 연구 해금)
  | 'hmg' // 중기관총 — 기관총병 (기본, 결정 43)
  | 'rotaryCannon'; // 회전식 기관포 — 기갑병 전용. guns.ts 목록에는 없다 (content/mech.ts)

/**
 * 표적 우선순위 (결정 39, 분대 설계 12.6). 어떤 값이든 근접 위협 반경 안의 적을 먼저 쏘고, 같은 조건이면 가까운 적.
 * nearest 가장 가까운 적 · dangerous 위험한 적(정예·지휘 개체·보스) · ranged 원거리(사격형) 적 · tough 최대 체력이 큰 적 ·
 * finisher 남은 체력이 가장 낮은 적 · cluster 주변 적이 가장 많은 적
 */
export type TargetPriority = 'nearest' | 'dangerous' | 'ranged' | 'tough' | 'finisher' | 'cluster';

/** 병과 기본 표적 우선순위 (12.6). 기존 동작(보스·지휘 개체 우선 조준)은 이 기본값으로 흡수한다 */
export const CLASS_DEFAULT_TARGET: Readonly<Record<ClassId, TargetPriority>> = {
  rookie: 'nearest',
  assault: 'nearest',
  infantry: 'nearest',
  rocketeer: 'tough',
  heavy: 'tough',
  sniper: 'dangerous',
  support: 'ranged',
  engineer: 'nearest',
};

/** 병과 기본 총기. Loadout.gun 이 없으면(이전 데이터) 이 총을 든 것으로 본다 */
export const CLASS_DEFAULT_GUN: Readonly<Record<ClassId, GunId>> = {
  rookie: 'assaultRifle',
  assault: 'pumpShotgun',
  infantry: 'assaultRifle',
  rocketeer: 'carbine',
  heavy: 'hmg', // 결정 43: 기관총병 대표 무기는 중기관총 (결정 35 때는 경기관총)
  sniper: 'sniperRifle',
  support: 'carbine', // 19 문서 2절: 드론을 다루는 짧은 총
  engineer: 'carbine',
};

/** 기지 자원 */
export type MaterialId = 'sample' | 'alloy' | 'core';

/** 계급 단계: 0 이등병(병과 미배정), 1 일병, 2 상병, 3 병장, 4~7 장교(소위·중위·대위·소령). XCOM 8계급 구조 */
export type RankIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** 이 계급 이상이 장교다 */
export const OFFICER_MIN_RANK = 4;

/** 명단 상태. 전사자는 명단에서 빠지고 추모 명단으로 옮겨진다. enhancing = 강화 시술·개조·시험 중이라 출격할 수 없다 */
export type SoldierStatus = 'ready' | 'wounded' | 'enhancing';

// ─── 강화 병사 (docs/design/09-enhanced-soldiers.md) [잠정] ───

/** 강화 종류: 유전자 강화 · 기갑병 개조 · 감응 시험 */
export type EnhanceKind = 'gene' | 'mech' | 'psi';

/** 유전자 강화 부위. 부위마다 하나만 고른다 (src/content/genes.ts) */
export type GeneSlot = 'brain' | 'eyes' | 'heart' | 'skin' | 'legs';

/** 기갑병. 병과(classId)는 개조 전 병과 그대로이고 병과 능력만 쓰지 않는다. 유전자 강화·감응과 함께 가질 수 없다 */
export interface MechRecord {
  /** 슈트 단계. 0 = 슈트를 잃어 다시 만들어야 한다 */
  suit: 0 | 1 | 2 | 3;
  /** 단계마다 고른 능력 ID (앞에서부터 1·2·3단계) */
  picks: string[];
  /** 전용 기관포 단계. 병과 총(loadout.weaponTier)과 재고 단위가 달라 따로 둔다 */
  weaponTier: WeaponTier;
}

/** 출격하는 기갑병의 슈트 (런에 넘기는 값). 기관포 단계는 출격 데이터의 loadout.weaponTier 로 간다 */
export interface MechBuild {
  suit: 1 | 2 | 3;
  picks: string[];
}

export type PsiLevel = 1 | 2 | 3;

/** 출격하는 감응병의 감응 (런에 넘기는 값) */
export interface PsiLoadout {
  level: PsiLevel;
  /** 2·3단계에서 고른 능력 ID. 아직 고르지 않은 단계의 능력은 없다 */
  picks: string[];
}

/** 감응. 시험을 받았으면 결과와 관계없이 있다 */
export interface PsiRecord {
  /** 재능이 있는가. false 면 시험에서 재능이 나오지 않은 대원 */
  gifted: boolean;
  /** 시험을 받은 횟수 */
  tests: number;
  /** 성장 단계. 재능이 없으면 0 */
  level: 0 | PsiLevel;
  /** 감응을 쓴 횟수 누계 (병과 경험치와 따로) */
  xp: number;
  /** 2·3단계에서 고른 능력 ID */
  picks: string[];
}

/** 대원의 강화 상태. 없는 필드는 그 강화를 받지 않은 것이다 */
export interface SoldierEnhance {
  /** 부위 → 유전자 ID */
  genes?: Partial<Record<GeneSlot, string>>;
  mech?: MechRecord;
  psi?: PsiRecord;
}

export interface Loadout {
  weaponTier: WeaponTier;
  /** 주무기 총기 (결정 35). 없으면 CLASS_DEFAULT_GUN[병과]. 메타가 만드는 출격 데이터에는 항상 들어 있다 */
  gun?: GunId;
  /** 방어구 ID (content 데이터) */
  armor: string;
  /** 소형 장비 ID 목록 (기본 1칸) */
  items: string[];
}

/** 기지 명단의 대원 기록 (저장 대상) */
export interface SoldierRecord {
  id: string;
  name: string;
  classId: ClassId;
  rank: RankIndex;
  /** XCOM식 별명. 일정 계급(병장)에 오르면 붙는다 */
  nickname?: string;
  /** 조준 능력치 (XCOM의 Aim에 해당). 높을수록 발사 각도 흩어짐이 줄어든다. 진급 때 오른다. */
  aim: number;
  /** 최대 체력 */
  maxHp: number;
  /** 기동력: 개인 이동 속도(wu/s). 분대 이동 속도는 가장 느린 활동 대원 기준 [잠정] */
  mobility: number;
  /** 의지: 공포·정신 공격 저항, 쓰러짐 출혈 시간 보정 [잠정] */
  will: number;
  /** 방어: 받는 피해 감소(%) [잠정] */
  defense: number;
  xp: number;
  /** 계급마다 고른 능력 ID */
  abilities: string[];
  kills: number;
  missions: number;
  /** 누적 사격 수 / 명중 수 (복무 기록의 명중률) */
  shotsFired: number;
  shotsHit: number;
  status: SoldierStatus;
  /** 부상 회복까지 남은 작전 수 */
  woundMissions: number;
  loadout: Loadout;
  /** 표적 우선순위 (결정 39). 없으면 CLASS_DEFAULT_TARGET[병과]. 메타는 항상 채운다 */
  targetPriority?: TargetPriority;
  /** 강화 상태 (저장 형식 16). 없으면 강화 없음 */
  enhance?: SoldierEnhance;
  /** 피로 1~100 (저장 형식 17, src/content/fatigue.ts). 없으면 0 */
  fatigue?: number;
}

/** 출격하는 대원 (런에 넘기는 값, 저장 기록의 부분 집합) */
export interface DeployedSoldier {
  id: string;
  name: string;
  classId: ClassId;
  rank: RankIndex;
  nickname?: string;
  aim: number;
  maxHp: number;
  mobility: number;
  will: number;
  defense: number;
  abilities: string[];
  loadout: Loadout;
  /** 표적 우선순위 (결정 39). 메타가 만드는 출격 데이터에는 항상 들어 있다. 없으면 CLASS_DEFAULT_TARGET[병과] */
  targetPriority?: TargetPriority;
  /** 유전자 강화 (부위 → 유전자 ID). 강화 필드가 모두 없으면 기존 런과 똑같이 돈다 */
  genes?: Partial<Record<GeneSlot, string>>;
  /** 기갑병. 있으면 abilities 는 비어 있고 병과(classId)는 개조 전 병과다 */
  mech?: MechBuild;
  /** 감응병 */
  psi?: PsiLoadout;
  /** 지친 채 출격했다 (초상 표정용). 능력치 불이익은 이미 위 값에 반영돼 있다 */
  tired?: true;
}

export const SQUAD_SIZE = { initial: 4, max: 6 } as const;

/** 미션 종류. 방어 외에는 모두 "목표 → 후송 지점 탈출"로 끝난다. */
export type MissionKind = 'recover' | 'rescue' | 'destroy' | 'capture' | 'eliminate' | 'defend' | 'defuse' | 'escort' | 'raid';

/** 시뮬레이션이 현재 지원하는 미션 종류. 메타 쪽 일반 미션 생성은 이 목록 안에서만 고른다. 시뮬레이션이 종류를 추가하면 여기도 늘린다. */
export const SUPPORTED_MISSION_KINDS: readonly MissionKind[] = ['recover', 'capture', 'eliminate', 'destroy', 'defuse', 'escort', 'rescue', 'raid'];

/** 작전실 미션 목록의 한 항목 */
export interface MissionOffer {
  id: string;
  kind: MissionKind;
  title: string;
  region: string;
  /** 1~3 */
  difficulty: 1 | 2 | 3;
  /** 스토리 미션이면 chapterId 가 있다 (src/content/chapters.ts 의 id) */
  story: boolean;
  chapterId?: string;
  rewards: Partial<Record<MaterialId, number>>;
  /** 이 미션을 고르지 않았을 때 그 지역 공포 상승량 (전략층 이전에는 단일 위협도 상승량이었다, 04 3.6) */
  threatOnIgnore: number;
  /** 런 시드 */
  seed: number;
  // ─ 아래는 전략층 선택 필드 (04 8.3, 추가만 한다. 없으면 기존 일반·스토리 미션) ─
  /**
   * 미션 출처 (04 3.6). 'crash' = 공중전 격추로 생긴 추락지 회수, 'debris' = 공중에서 폭파한 비행체의 흩어진 잔해 회수
   * (자기 작전 정의 src/content/debrisMission.ts 를 쓴다), 'grounded' = 격추했지만 거의 온전하게 불시착한 비행체 강습
   * (src/content/landingMission.ts), 'abduction' = 납치(3곳 묶음), 'terror' = 테러,
   * 'council' = 협약 특수 임무, 'landed' = 요격하지 않은 비행체의 착륙지 강습,
   * 'supply' = 보급품 확보(시료 중심), 'salvage' = 합금 수집(합금 중심) — 자원 미션(결정 51), 시뮬레이션은 회수 목표,
   * 'rescue' = 구조 요청 — 신병 후보를 얻는 구조 작전 (결정 50)
   */
  origin?: 'crash' | 'debris' | 'grounded' | 'abduction' | 'terror' | 'council' | 'landed' | 'supply' | 'salvage' | 'rescue';
  /** 공포 계산에 쓰는 협약 지역 ID (src/content/strategy.ts STRATEGY_REGIONS). region 은 현장 표시명이다 */
  regionId?: string;
  /** 납치 3곳 묶음 ID. 같은 묶음에서 하나를 고르면 나머지는 미대응으로 처리된다 */
  groupId?: string;
  /** 추락지·착륙지·잔해 지대의 비행체 등급 (적 구성과 보상) */
  ufoClass?: UfoClass;
  /** 대응 시한(캠페인 시각, 시간 단위 = 일 × 24). 이 시각이 지나면 목록에서 사라진다 */
  expiresAtHour?: number;
  /** 비행체 부품 보존 비율 (추락지 0.5, 전자 교란포 격추·착륙지 1) */
  salvageFrac?: number;
  /** 성공 시 더 받는 인력 (협약 특수 임무 보상, 04 2.3) */
  staffReward?: { kind: 'scientists' | 'engineers'; count: number };
}

/** 캠페인 진행(훈련 과제·개량)이 런에 주는 보정. 모든 필드는 선택이고 없으면 보정 없음이다. */
export interface CampaignMods {
  /** 쓰러짐 출혈 시간 가산(초). 장교 훈련 과제 "출혈 시간 연장" 등 (분대 설계 3.2) */
  bleedOutBonusSec?: number;
  /**
   * 개량 공방 "정밀 회수 기법"(foundry:salvage)을 마쳤는가. 시뮬레이션은 explosiveDropMultiplier(key, { salvage }) 에 넘긴다
   * (폭발 처치 파편 손실 100% → 50%, 05 5.2·7.1). 없으면 false. 메타는 개량 공방(06)이 들어오면 채운다.
   */
  salvage?: boolean;
  /** 모든 총기 장전 시간 배율 (개량 공방 급탄 장치 0.8). 없으면 1. 소형 장비·능력 배율과 곱한다 */
  reloadMul?: number;
  /** 모든 총기 탄창 배율 (개량 공방 대용량 탄창 1.25). 없으면 1. 소형 장비 확장 탄창(×1.5)과 곱한다 */
  magazineMul?: number;
  /** 분대장 지휘 보너스 배율 (개량 공방 지휘 체계 분석 1.5, 07 3절). 없으면 1 */
  commandBonusMul?: number;
  /**
   * 효과가 켜진 개량 공방 과제 ID 전체 (예: 'foundry:rocket-plus'). 위 숫자 필드로 오지 않는 효과
   * (구급 키트·조준경·냉각 총열·충격기·로켓·산성 코팅)는 이 목록을 보고 시뮬레이션이 적용한다. 효과 정의는 src/content/foundry.ts
   */
  foundry?: string[];
}

/** 기지 → 런 시작 입력 */
export interface RunLaunch {
  mission: MissionOffer;
  squad: DeployedSoldier[];
  /** 캠페인 위협도 (0 이상, 스폰 강도에 반영) */
  threat: number;
  /** 캠페인 보정 (선택 필드라 기존 코드는 그대로 동작한다) */
  campaignMods?: CampaignMods;
  /** false = 다른 분대나 예비 인원이 섞여 분대장 지휘 보너스를 받지 못한다 (16 문서 2절). 없으면 장교가 있을 때 받는다 */
  squadBonus?: false;
  /** 한 분대로만 나갈 때의 특기와 누적 레벨 (18 문서 2·3절). 없으면 고유 스킬과 누적 레벨 혜택이 없다 */
  squadPlan?: SquadPlan;
  /** 임명한 분대장의 대원 ID (18 문서 4.1). 없으면 계급이 가장 높은 장교가 맡는다 */
  leaderId?: string;
  /** 장교의 지휘 명령과 지휘 승계 (18 문서 4절). 없으면 계급 보너스만 있다. 캠페인 출격에는 content/campaignRules.ts 가 켜졌을 때 넣는다 */
  commandOrders?: true;
  /** 실내 맵 (결정 61). 상황마다 다른 맵을 밖에서 지어 넘길 때 쓴다(기지 방어전). 없으면 작전 정의(ChapterDef.interior)를 따른다 */
  interior?: InteriorLayout;
  /** 기지 방어전의 장치와 침입 지점. interior 와 함께 넘기며, 있으면 방어 목표로 싸운다. 지금은 테스트 모드만 쓴다 */
  defense?: DefensePlan;
  /** 뱀서 전환 (결정 79): 많은 적, 분대 레벨, 전술. 없으면 평소 규칙 그대로다. 캠페인 출격에는 content/campaignRules.ts 가 켜졌을 때 넣는다 */
  survivorShift?: SurvivorShiftOptions;
  /** 공생 겔 통 수 (강화 병사 09 3절, meta/gel.ts 가 정한다). 없으면 놓이지 않는다 */
  gelCans?: number;
  /** 체력 칸 규칙 (설계 17). 없으면 지금까지의 체력 수치 그대로다. 캠페인 출격에는 content/campaignRules.ts 가 켜졌을 때 넣는다 */
  hpCells?: true;
  /** 전장의 일반인 (결정 85): 도망치다 일부는 쓰러지는 분위기 역할. 없으면 평소와 똑같다. 지금은 테스트 모드만 켠다 */
  bystanders?: boolean;
}

/** 출격하는 분대가 작전에 들고 가는 것 (18 문서 2·3절). 이름과 표식은 화면에 쓴다 */
export interface SquadPlan {
  squadId: string;
  name: string;
  emblem: SquadEmblemId;
  specialty: SquadSpecialtyId;
  /** 누적 레벨 1~10 (content/squadLevels.ts) */
  level: number;
}

/** 뱀서 전환에서 켤 것. 빈 객체면 모두 켠다 (하나씩 끄는 것은 비교 측정용) */
export interface SurvivorShiftOptions {
  /** false 면 적 수와 체력을 평소대로 둔다 */
  horde?: boolean;
  /** false 면 분대 레벨·조각·전술이 없다 */
  levels?: boolean;
}

/** 대원별 작전 결과. 남겨진 쓰러진 대원과 전멸 시 쓰러진 대원은 kia 다. */
export type SoldierRunOutcome = 'ok' | 'wounded' | 'kia';

export interface SoldierRunResult {
  id: string;
  outcome: SoldierRunOutcome;
  kills: number;
  damageTaken: number;
  /** 작전 중 쓰러진 횟수 */
  downedCount: number;
  shotsFired: number;
  shotsHit: number;
  /** 기갑병이 슈트를 잃었다 (대원만 빼냈다) */
  suitLost?: boolean;
  /** 이번 작전에서 감응을 쓴 횟수 */
  psiUses?: number;
  /** 체력 칸 규칙: 부상이면 쉬는 작전 수. 있으면 받은 피해로 계산하지 않는다 */
  woundMissions?: number;
}

/** 런 → 기지 결과 보고 */
export interface MissionReport {
  missionId: string;
  /** success: 목표 달성 후 탈출, aborted: 목표 전 철수, failed: 전멸 */
  outcome: 'success' | 'aborted' | 'failed';
  soldiers: SoldierRunResult[];
  /** 작전 중 수거한 자원 (성공 보상과 별도) */
  materialsGained: Partial<Record<MaterialId, number>>;
  timeSec: number;
  /** 이번 작전에서 이른 분대 레벨 (18 문서 3절). 분대 레벨이 없는 작전과 결과 없이 돌아온 작전에는 없다 */
  squadLevel?: number;
  /** 성공하지 못한 까닭: 모두 쓰러짐, 수송기에 아무도 타지 못함, 제한 시간이 지남. 스스로 철수했으면 없다 */
  failure?: 'wiped' | 'missed_ship' | 'timeout';
  /** 연구 재료가 되는 노획 보고 (선택. docs/design/05-research.md 7절) */
  loot?: RunLoot;
  /** 일반 구조 작전의 생존자 보고 (결정 50). 구조 작전이 아니거나 중단된 작전이면 없다 */
  rescue?: RescueReport;
}

/** 일반 구조 작전의 생존자 보고. 번호는 0부터이며 누구인지는 메타가 미션 시드와 번호로 정한다 */
export interface RescueReport {
  /** 현장에 있던 생존자 수 */
  total: number;
  /** 수송기에 실제로 탄 생존자 번호 (탄 순서). 전멸이면 빈 목록 */
  boarded: number[];
  /** 숨진 생존자 수 */
  lost: number;
}

// ─── 연구 (docs/design/05-research.md 9.3, 추가만 한다) ───

/** 연구 종류 */
export type ResearchKind = 'autopsy' | 'interrogation' | 'analysis' | 'equipment' | 'facility' | 'story';

/** 연구 ID. 접두사로 종류를 구분한다: autopsy:<enemyId>, interrogate:<enemyId>, analysis:*, tier:*, armor:*, equipment:*, story:* */
export type ResearchId = string;

/** 연구 크레딧 분야 (심문으로 얻음, 관련 연구 50% 단축) */
export type CreditCategory = 'laser' | 'pulse' | 'armor' | 'aero' | 'bio' | 'all';

/** 기본 3종 외 확장 재료. gel = 공생 겔 (강화 병사 09 3절) [잠정] */
export type ExtraMaterialId = 'fragment' | 'rare' | 'gel';

/** 재료 키: 기본·확장 재료, 또는 적·노획물별 키 (specimen:<enemyId> 유해, captive:<enemyId> 포로, weapon:<enemyId> 노획 무기, craft:<partId> 비행체 부품 ufo-power·ufo-nav, artifact:<id> 스토리 노획물). enemyId 는 03 문서의 안정 ID */
export type ItemKey = MaterialId | ExtraMaterialId | `${'specimen' | 'captive' | 'weapon' | 'craft' | 'artifact'}:${string}`;

export type ResourceBag = Partial<Record<ItemKey, number>>;

/** 연구 완료 효과 키: tier:<WeaponTier> | gun:<gunId 케밥 표기, 예 gun:auto-shotgun> | craft:<id> | foundry:<id> | facility:<id> | part:<id> | codex:<enemyId> | chapter:<chapterId> */
export type UnlockId = string;

/** 연구 속도 입력 (전략층이 제공) */
export interface ResearchStaffing {
  scientists: number;
  labs: number;
  /** 서로 맞닿은 연구동 쌍의 수 */
  labAdjacency: number;
}

/** 런 → 기지: 연구 재료가 되는 노획 보고. 적 ID 는 적 설계(docs/design/03-enemies.md 3.3)의 안정 ID 다. */
export interface RunLoot {
  /** 처치한 적 ID별 수 (기록·외계체 기록용. 유해는 items 의 specimen:* 로 온다) */
  killsByEnemy: Record<string, number>;
  /** 마지막 피해가 폭발이었던 처치 수 (적 ID별). 파편 판정은 런 안에서 이미 끝났고 기록용이다 */
  explosiveKillsByEnemy: Record<string, number>;
  /** 가져온 포로 적 ID 목록 (성공: 각성 전 제압된 적 전부, 철수: 업고 나온 것만) */
  captives: string[];
  /** 회수한 연구 재료 (성공: 확보분 + 현장 전리품 전부, 철수: 확보분만, 결정 27). fragment, rare, craft:<partId>, artifact:<id>, 유해 specimen:<enemyId>, 노획 무기 weapon:<enemyId>. 기본 3종은 materialsGained 로 보낸다 */
  items: ResourceBag;
}

// ─── 요격기 (공중전, 사용자 결정 2026-12-18) ───
// 요격기도 대원처럼 개별 이름·능력치·이력을 가진다. 부품(무장·보조 모듈)을 교체할 수 있다.
// 요격기 편대(여러 대 동시 출격)는 후속 범위다. 지금은 한 번에 한 대가 출격한다.

export type InterceptorStatus = 'ready' | 'repairing' | 'rearming';

export interface InterceptorRecord {
  id: string;
  /** 기체 이름(호출명) */
  name: string;
  /** 기체 등급 ID (content 데이터: 기본 요격기 → 상위 기체) */
  hullType: string;
  /** 현재 / 최대 기체 내구도 */
  hull: number;
  hullMax: number;
  /** 비행 속도 */
  speed: number;
  /** 선회·회피 성능 */
  agility: number;
  /** 장착 무장 부품 ID (교체 가능). 결정 56부터 주무장 칸이다 */
  weaponPart: string;
  /** 미사일 칸 부품 ID (결정 56). null = 비움, 없으면 기본 지급 미사일 (src/content/aircraft.ts resolveLoadout) */
  missilePart?: string | null;
  /** 보조 모듈 부품 ID 목록 (교체 가능, 기체 등급별 칸 수) */
  moduleParts: string[];
  kills: number;
  sorties: number;
  status: InterceptorStatus;
  /** 수리·재무장 완료까지 남은 일수 */
  repairDays: number;
  /** 요격정 처치 누계 (복무 기록 04 4.10, 선택 필드) */
  escortKills?: number;
  /** 받은 피해 누계 (복무 기록, 선택 필드) */
  damageTaken?: number;
}

// ─── 공중전 런 입출력 (공중전 세션 추가, 2026-12-18) ───
// 설계: docs/design/04-strategy-layer.md 4절·8.3. 8.3의 전략층 계약(src/strategy/contract.ts)이 생기기 전이라
// 공중전에 필요한 최소 형태만 여기에 둔다. 전략층의 UfoContact 는 AirContact 의 상위 집합이면 그대로 넘길 수 있다.
// 기존 타입은 바꾸지 않았다. 모든 명칭과 수치는 [잠정]이다.

/** 외계 비행체(공중전 보스) 등급. 04 문서 4.5 표 순서 */
export type UfoClass = 'scoutSmall' | 'scoutLarge' | 'abductor' | 'transport' | 'warship' | 'command' | 'hunter';

/** 공중전이 쓰는 접촉 정보 (04 문서 8.3 UfoContact 의 부분 집합) */
export interface AirContact {
  id: string;
  ufoClass: UfoClass;
  /** 남은 보스 HP 비율 0~1 (재교전 시 이어받음, 첫 교전은 1) */
  bossHpFrac: number;
}

/** 메타 → 공중전 런 시작 입력 */
export interface AirLaunch {
  contact: AirContact;
  /** 편대장기 (플레이어가 모는 기체) */
  interceptor: InterceptorRecord;
  /** 함께 출격하는 동료 기체 최대 2대 (결정 56). 없으면 1기 출격 */
  wing?: AirWingEntry[];
  /** 조종 파일럿 (결정 47). 없으면 숙련 0 (개발 미리보기·옛 호출) */
  pilot?: PilotRecord | null;
  /** 외계 진척 단계 (0부터, 04 문서 5.3). HP·탄속·웨이브를 올린다 */
  alienStage: number;
  /**
   * 효과가 켜진 공중전 개량 공방 과제 ID (예: 'foundry:interceptor-guns', 05 5.2). 없으면 개량 없음.
   * 공중전이 아는 과제만 적용한다 (효과 정의는 src/content/aircraft.ts AIR_FOUNDRY_EFFECT)
   */
  foundry?: string[];
  /** 캠페인의 첫 격추다: 무엇으로 끝내든 추락한다 (챕터 2 "추락 지점"의 현장). 없으면 마지막 일격의 무기로 정한다 */
  firstKill?: true;
  seed: number;
}

/** 편대 동료 한 대: 기체와 조종 파일럿 (결정 56) */
export interface AirWingEntry {
  interceptor: InterceptorRecord;
  pilot?: PilotRecord | null;
}

/**
 * 공중전 결과
 * - shotDown: 메인 우주선 격추 (추락지 회수 또는 잔해 회수 미션 생성, crashSite.breakup)
 * - escaped: 접촉 시간 초과로 비행체 이탈
 * - aborted: 플레이어 철수 (기체 보존, 이탈과 같은 처리)
 * - lost: 출격한 요격기가 모두 격추 (기체·장착 부품 영구 손실). 일부만 잃으면 crew 의 survived 로 구분한다
 */
export type AirOutcome = 'shotDown' | 'escaped' | 'aborted' | 'lost';

/** 격추로 생기는 지상 회수 미션 정보 (04 문서 4.11). 메타가 MissionOffer 로 바꾼다 */
export interface CrashSiteInfo {
  ufoClass: UfoClass;
  /** 지상 미션 종류 (추락지와 잔해 지대 모두 회수) */
  missionKind: MissionKind;
  /** 대응 시한(게임 시간, 시간 단위) */
  expiresInHours: number;
  /** 비행체 부품 보존 비율 (보통 0.5, 전자 교란포 격추 1, 공중 폭파 0) */
  salvageFrac: number;
  /** 미사일로 끝내 공중에서 부서졌다: 추락지 대신 잔해 회수 미션이 생긴다. 없으면 추락 */
  breakup?: true;
  /** 거의 온전하게 내려앉았다: 추락지 대신 불시착 강습(raid) 미션이 생긴다 (19 문서 12절) */
  landing?: true;
}

/** 공중전 런 → 메타 결과 보고 */
export interface AirReport {
  contactId: string;
  interceptorId: string;
  outcome: AirOutcome;
  /** 귀환 시 기체 내구도 (lost 면 0). 수리 일수는 hullMax 와 함께 계산한다 */
  hullAfter: number;
  /** 남은 보스 HP 비율 (격추 0, 보스 미등장 시 출격 전 값) */
  bossHpFracAfter: number;
  /** 요격정 처치 수 (복무 기록 escortKills 누계용) */
  escortKills: number;
  /** 이번 출격에서 받은 피해 합계 */
  damageTaken: number;
  /** 마지막 일격의 무장이 전자 교란포였는가 (추락지 자원 보존) */
  disruptorKill: boolean;
  /** 격추 시 생성할 추락지·잔해 회수 미션, 그 외 null */
  crashSite: CrashSiteInfo | null;
  timeSec: number;
  /** 조종한 파일럿 id (결정 47, 없으면 null). 편대가 되면 crew 를 쓴다 */
  pilotId?: string | null;
  /** 기체별 결과 (결정 47·56). 첫 원소가 출격 때의 편대장기, 그 뒤로 동료 기체 */
  crew?: AirCrewResult[];
}

// ─── 능력 HUD 상태 (docs/design/07-soldier-progression.md 9.2, 추가만 한다) ───

/**
 * 작전 중 대원 한 명의 능력 상태 (시뮬레이션이 매 틱 갱신, 초상화 HUD 는 읽기만 한다).
 * 쿨다운 초·횟수·아이콘 같은 정적 데이터는 src/content/classes.ts 의 AbilityDef(trigger, icon)에 있다.
 */
export interface AbilityHudState {
  id: string;
  /** 쿨다운 능력: 남은 초 (0 = 준비). 다른 능력은 0 */
  cooldownLeft: number;
  /** 쿨다운 능력의 전체 초 (원형 진행 = 1 − left / max). 다른 능력은 0 */
  cooldownMax: number;
  /** 작전당 횟수 능력의 남은 횟수 (다른 능력은 없음) */
  usesLeft?: number;
  /** 지속 효과가 켜져 있는 동안 남은 초 (꺼져 있으면 0) */
  activeLeft: number;
  /** 쌓이는 능력(선봉 등)의 현재 중첩 수 */
  stacks?: number;
}

// ─── 파일럿 (결정 47·48, 전략층 설계 04 4.13, 추가만 한다) ───

/** 파일럿 상태: 대기 · 휴식(출격 뒤 하루) · 부상(기체 손실 뒤 비상 탈출) */
export type PilotStatus = 'ready' | 'resting' | 'wounded';

/** 파일럿 숙련 (각 0~10). 귀환 후 계급이 오를 때만 늘어난다 [잠정] */
export interface PilotSkills {
  /** 조준: 무장 피해·조준 보조 각 */
  aim: number;
  /** 기동: 기동(가속·선회)·회피 기동 재사용 */
  maneuver: number;
  /** 침착: 받는 피해 감소·회피 무적 시간 */
  composure: number;
}

/** 파일럿 (기체와 별개의 인물). 초상은 id 를 시드로 대원 초상 생성 코드를 쓴다 */
export interface PilotRecord {
  id: string;
  name: string;
  /** 호출부호 */
  callsign: string;
  /** 계급 0~ (귀환 후 경험으로만 오른다) */
  rank: number;
  /** 누적 경험 */
  xp: number;
  skills: PilotSkills;
  sorties: number;
  /** 모선 격추 수 */
  kills: number;
  escortKills: number;
  status: PilotStatus;
  /** 대기로 돌아오기까지 남은 일수 */
  restDays: number;
  /** 배치된 기체 id (없으면 미배치) */
  interceptorId: string | null;
  /** 고른 비행 특기 (결정 89, content/pilotPerks). 옛 저장에는 없다 */
  perks?: string[];
  /** 최근 출격 기록, 새것이 앞 (결정 89) */
  log?: PilotSortie[];
}

/** 파일럿의 출격 한 번 (복무 기록 화면용, 결정 89) */
export interface PilotSortie {
  day: number;
  ufoClass: UfoClass;
  outcome: AirOutcome;
  /** 몰았던 기체 이름 */
  craft: string;
  escortKills: number;
  xp: number;
  /** 이 출격으로 오른 계급 */
  promotedTo?: number;
  /** 기체를 잃고 탈출했다 */
  bailedOut?: boolean;
}

/** 공중전 기체 한 대의 결과 (편대 확장용) */
export interface AirCrewResult {
  interceptorId: string;
  pilotId: string | null;
  /** 기체가 살아 돌아왔는가 */
  survived: boolean;
  hullAfter: number;
  escortKills: number;
  damageTaken: number;
  /** 모선에 준 피해 (결정 56, 기체별 기여 표시용) */
  bossDamage?: number;
}
