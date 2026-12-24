// 기지 화면이 읽는 표시용 상태(뷰 모델)와 순수 규칙 함수. DOM 을 쓰지 않아 단위 테스트할 수 있다.
// 캠페인 상태(작업 B, src/meta)는 아직 없으므로 공통 계약(src/squad/contract.ts) 타입으로만 구성한다.
// 메타 쪽이 올라오면 "캠페인 상태 → BaseViewModel" 변환 함수 하나만 만들면 화면을 그대로 쓸 수 있다.
// 장착·제작·연구의 실제 규칙 판정은 메타 쪽 책임이다. 여기서는 표시와 출격 입력 조립만 한다.
import { cellRules, everyNth } from '../../content/cellText';
import type { SquadEmblemId } from '../../content/squads';
import type { HubAlert } from './hubSummary';
import type { MissionIntelView } from './missionIntel';
import type { MechBayView } from './mechView';
import type { WeaponKind } from '../../content/visuals';
import type { FacilityId } from '../../content/facilities';
import { findResearch } from '../../content/research';
import type { BaseBuildViewModel } from '../basebuild/model';
import type { FoundryShortage, FoundryView } from '../../meta/foundry';
import type { ResourceShortage } from '../../meta/shortages';
import type { CampaignState } from '../../meta/types';
import { canDeploy } from '../../meta/enhance';
import { defaultSquadId, squadSlots } from '../squads/model';
import { gunDisplayName, type GunStatsView } from '../../content/guns';
import type { EnhanceView } from '../enhance/model';
import type { CombatClassId } from '../../content/classes';
import {
  CLASS_DEFAULT_GUN,
  CLASS_DEFAULT_TARGET,
  OFFICER_MIN_RANK,
  type GunId,
  type TargetPriority,
  SQUAD_SIZE,
  type ClassId,
  type DeployedSoldier,
  type MaterialId,
  type MissionOffer,
  type RankIndex,
  type RunLaunch,
  type SoldierRecord,
  type WeaponTier,
} from '../../squad/contract';

export type BaseTab = 'hub' | 'ops' | 'barracks' | 'engineering' | 'lab' | 'training' | 'hangar' | 'squads' | 'launch';

export type Cost = Partial<Record<MaterialId, number>>;

/** 방어구·소형 장비 재고 한 줄 */
export interface GearView {
  id: string;
  name: string;
  desc: string;
  /** 보유 수량 (방어구 기본형처럼 무제한이면 null) */
  owned: number | null;
}

/** 정비소 제작 항목 */
export interface CraftView {
  id: string;
  name: string;
  desc: string;
  cost: Cost;
  /** 연구로 해금되었는가 */
  unlocked: boolean;
  /** 재고 상한 (진입 열쇠처럼 1개만 들고 있는 제작품). 없으면 제한 없음 */
  max?: number;
  /** 지금 재고 (장착한 것은 빼고 센다) */
  owned?: number;
  /** 정비소 목록의 묶음 (결정 57). 없으면 소형 장비로 본다 */
  group?: CraftGroup;
  /** 만들면 좋아지는 수치. 예: ["최대 HP +20", "받는 피해 −10%"] */
  effects?: string[];
  /** 총기 수치 칸: 그 병과가 지금 쓰는 총(없으면 기본 총)과 비교한 ▲▼ */
  chips?: GunStatChip[];
  /** chips 의 비교 기준. 예: "저격병이 지금 쓰는 재래식 저격총" */
  versus?: string;
  /** 어디에 쓰는가 (결정 68). 예: "출격 준비에서 주무기로 장착" */
  use?: string;
  /** 같은 칸에 지금 끼고 있는 것. 예: "기본 방탄복 4명 · 강화 방호복 2명" */
  now?: string;
  /** 쓸 수 있는 병과 이름. 모두 쓸 수 있으면 없음 */
  classes?: string[];
  /** 잠겨 있을 때 끝내야 할 연구 이름 */
  research?: string[];
  /** 다음 스토리 작전의 조건인가 */
  story?: boolean;
}

/** 정비소 제작 목록의 묶음 */
export type CraftGroup = 'weapon' | 'armor' | 'item' | 'artifact';

/** 조건 한 줄: 무엇이 필요하고 지금 채웠는가 */
export interface RequirementView {
  text: string;
  met: boolean;
  /** 채운 사람이나 지금 상태. 예: "한도윤 소위", "가장 높은 계급 상병" */
  detail?: string;
}

/** 다음 스토리 작전의 관문 (결정 57: 연구실에서 스토리에 필요한 연구를 눈에 띄게) */
export interface StoryGateView {
  /** 챕터 번호 */
  chapter: number;
  title: string;
  needs: (RequirementView & { kind: 'research' | 'facility' | 'item' | 'strategy'; id?: string })[];
}

/** 재고 상한에 닿은 제작품 */
export function craftAtMax(c: CraftView): boolean {
  return c.max !== undefined && (c.owned ?? 0) >= c.max;
}

export type ResearchState = 'locked' | 'available' | 'active' | 'done';

export interface ResearchView {
  id: string;
  name: string;
  desc: string;
  cost: Cost;
  state: ResearchState;
  /** 진행 중이면 0~1 */
  progress?: number;
  /** 잠김 이유나 해금 조건 */
  note?: string;
  /** 기본 3종 밖의 재료 비용 (유해·포로·파편 등 ItemKey → 수량) */
  costItems?: [string, number][];
  /** 해금됐지만 재료가 부족하다 (기본 3종 밖 재료 포함 판정, 메타가 정함) */
  blocked?: boolean;
  /** 끝나면 열리는 것. 예: ["외계 합금 장갑 제작", "개량: 정밀 회수 기법"] */
  unlocks?: string[];
  /** 다음 스토리 작전과의 관계: gate = 직접 조건, path = 조건 연구의 선행 */
  story?: 'gate' | 'path';
  /** 지금 속도로 걸리는 일수 (진행 중이면 남은 일수). 연구 인력이 없으면 null */
  days?: number | null;
  /** 대기열 위치 (1부터) */
  queuePos?: number;
  /** 그림으로 쓸 연구 ID (없으면 id). 목업처럼 id 가 실제 연구가 아닐 때만 넣는다 */
  art?: string;
  /** 아직 만나지 못한 적의 연구: 그림을 실루엣으로 가린다 */
  masked?: boolean;
  /** 연구 종류 이름 (해부, 심문, 기술 분석 …) */
  kindName?: string;
  /** 먼저 끝내야 할 연구. any = 묶음 가운데 하나면 된다 */
  prereqs?: ResearchPrereqView[];
  /** 이 연구를 끝내야 할 수 있는 다음 연구 (끝난 것은 뺀다) */
  next?: ResearchPrereqView[];
  /** 끝나면 열리는 것과 그 그림 (unlocks 와 같은 순서) */
  unlockItems?: UnlockItemView[];
  /** 기본 3종 밖 재료의 보유량 (costItems 의 키) */
  itemHave?: Record<string, number>;
  /** 끝난 연구의 보고서 */
  report?: string[];
}

export interface ResearchPrereqView {
  id: string;
  name: string;
  done: boolean;
  any?: boolean;
  masked?: boolean;
}

/** 연구가 여는 것 하나: 품목 그림(item) 또는 시설 그림(facility). 둘 다 없으면 글만 */
export interface UnlockItemView {
  text: string;
  /** 어디서 무엇에 쓰는지. 예: "정비소 · 최대 HP +15" */
  use?: string;
  item?: string;
  facility?: FacilityId;
  /** 능력 아이콘 ID (유전자 강화) */
  icon?: string;
}

export interface AbilityView {
  id: string;
  name: string;
  desc: string;
}

/** 진급 대기: 이번 계급에서 고를 두 능력 */
export interface PromotionView {
  soldierId: string;
  rank: RankIndex;
  /** 이번 진급에서 병과가 배정되었으면 (신병 → 병과) */
  newClass?: ClassId;
  choices: [AbilityView, AbilityView];
  aimGain: number;
}

export interface MemorialEntry {
  name: string;
  classId: ClassId;
  rank: RankIndex;
  missions: number;
  kills: number;
  /** 전사한 작전 이름 */
  lostIn: string;
}

export interface SquadUpgradeView {
  /** 확장 후 분대 크기 */
  size: number;
  name: string;
  cost: Cost;
  /** 조건 설명 (예: "상병 이상 대원 1명") */
  requirement: string;
  requirementMet: boolean;
  done: boolean;
  /** 조건을 하나씩 (결정 57). 없으면 requirement 한 줄만 보인다 */
  needs?: RequirementView[];
}

/**
 * 기지 단면도 격자 (전략층 설계 04 1.2절): 7열 × 4층, 가운데 열(3)은 승강 통로.
 * 지상 고정 방은 격자 밖(단면도 맨 위 줄)이다. 기지 건설 규칙(작업 B·전략층)이 붙으면 이 형태로 넘긴다.
 */
export const BASE_GRID = { cols: 7, floors: 4, shaftCol: 3 } as const;

export type FacilityCellState = 'rock' | 'digging' | 'empty' | 'building' | 'built';

export interface FacilityCellView {
  /** 1~4층 */
  floor: number;
  /** 0~6열 (3 = 승강 통로) */
  col: number;
  state: FacilityCellState;
  /** 시설 이름 (건설 중·완료) */
  name?: string;
  /** 지열 분출 칸 */
  steam?: boolean;
  /** 굴착·건설 남은 일수 */
  daysLeft?: number;
  /** 누르면 열 화면 (예: 장교 훈련 시설 → training) */
  tab?: BaseTab;
}

export interface BaseLayoutView {
  cells: FacilityCellView[];
  /** 전력 사용 / 공급 */
  power?: { used: number; supply: number };
}

/** 구조한 사람 한 명 (결정 50, 메타 RescueCandidate → 표시 문구) */
export interface RescueRow {
  id: string;
  name: string;
  background: string;
  region: string;
  aptitude: string;
  aptitudeText: string;
  /** 어울리는 병과 이름 */
  suggests?: string;
  willing: boolean;
  stats: [string, number | string][];
  /** 영입할 수 없는 사유. 없으면 null */
  enlistBlock: string | null;
  /** 귀향 보상 문구 */
  returnText: string;
}

export interface RescueView {
  candidates: RescueRow[];
  roster: { count: number; max: number };
  /** 지금 목록에 있는 구조 요청 */
  request: { id: string; title: string } | null;
  /** 구조 요청에 나가면 함께 가는 협약 지원 대원 수 (출격 가능한 대원이 모자랄 때) */
  support: number;
}

/** 분대 하나 (16 문서, 메타 SquadRecord → 표시) */
export interface SquadView {
  id: string;
  name: string;
  emblem: SquadEmblemId;
  memberIds: string[];
  capacity: number;
  sorties: number;
  successes: number;
  kills: number;
  /** 전사자 이름 */
  fallen: string[];
}

/** 느린 일반 모집 (결정 84) */
export interface RecruitmentView {
  /** 도착까지 남은 날. 진행 중이 아니면 null, 0이면 명단에 자리가 나기를 기다리는 중 */
  daysLeft: number | null;
  days: number;
  costText: string;
  /** 신청할 수 없는 까닭. 없으면 null */
  block: string | null;
}

export interface BaseViewModel {
  /** 일반 모집. 목업에는 없을 수 있다 */
  recruitment?: RecruitmentView;
  /** 분대 배속 (결정 80·90). 없으면(목업) 출격 칸을 명단 전체에서 채운다 */
  squads?: SquadView[];
  /** 만들 수 있는 최대 분대 수 */
  maxSquads?: number;
  /** 격납고 요약 (요격기·파일럿 수). 목업에는 없을 수 있다 */
  hangar?: { interceptors: number; pilots: number };
  /** 격납고 메뉴가 그릴 캠페인 (결정 89). 기체·파일럿 규칙을 그대로 쓰므로 통째로 넘긴다. 목업에는 없다 */
  hangarCampaign?: CampaignState;
  baseName: string;
  materials: Record<MaterialId, number>;
  threat: number;
  threatMax: number;
  /** 예: "스토리 2 / 7" */
  storyProgress: string;
  missions: MissionOffer[];
  /** 작전마다 예상 적·보상 재료·고르지 않으면 생기는 일·현지 시각 (작전실 그림 중심). 없으면 글 카드만 */
  missionIntel?: Record<string, MissionIntelView>;
  roster: SoldierRecord[];
  /** 이름 조회용 능력 사전 (대원 상세에 표시) */
  abilities: Record<string, AbilityView>;
  promotions: PromotionView[];
  memorial: MemorialEntry[];
  armors: GearView[];
  items: GearView[];
  crafts: CraftView[];
  research: ResearchView[];
  /** 연구로 해금된 무기 단계 */
  unlockedTiers: WeaponTier[];
  squadSize: number;
  squadUpgrades: SquadUpgradeView[];
  /** 구조 후보와 구조 요청 (결정 50). 신병은 여기서 뽑는다 */
  rescue: RescueView;
  /** 다음 계급까지 필요한 누적 경험치 (계급 i → i+1). 마지막 계급은 없음 */
  rankXp: number[];
  /** 기지 단면도 격자(단순 DOM 격자). base 가 없을 때만 쓴다. 둘 다 없으면 1층 승강 통로만 그린다 */
  layout?: BaseLayoutView;
  /**
   * 기지 건설 상태 (기지 건설 세션 src/meta/facilities, 캠페인 c.base). 있으면 지휘실 지하 격자를
   * 기지 건설 위젯(createHubGrid)으로 그리고, 칸을 누르면 시설 탭이나 기지 건설 화면으로 간다.
   */
  base?: BaseBuildViewModel;
  /** 연구 대기열 최대 길이. 있으면 진행 중에도 다른 연구를 "대기열에 추가"할 수 있다 (05 9.2) */
  researchQueueMax?: number;
  /** 개량 공방 과제 목록 (squad-meta listFoundry, 05 5.2 순서). 없으면 정비소에 공방 칸을 그리지 않는다 */
  foundry?: FoundryView[];
  /** 기갑병 개조와 기갑 작업대 (mechView.ts). 없거나 open 이 false 면 그리지 않는다 */
  mech?: MechBayView;
  /** 보유 기술자 총수 (totalEngineers) */
  engineers?: number;
  /** 기지 복귀 알림 (예: "개량 완료: 정밀 회수 기법", "연구 완료: …"). 지휘실 위에 띄운다 */
  notices?: string[];
  /** 방금 끝난 연구: 지휘실 알림에서 그림을 눌러 보고서를 연다 */
  finishedResearch?: string[];
  /** 부족한 재료와 얻는 곳 (결정 51, 메타 resourceShortages). 없으면 얻는 곳을 적지 않는다 */
  shortages?: ResourceShortage[];
  /** 다음 스토리 작전의 관문 (메타 nextStoryMission). 캠페인을 끝냈으면 없음 */
  storyGate?: StoryGateView;
  /** 장교 훈련 시설이 있는가. 없으면 훈련소가 건설 안내를 보인다 (모르면 없음) */
  officerSchool?: boolean;
  /** 위성 제작 주문 (04 3.4, 06 5.3, 메타 orderSatellites). 없으면 정비소에 위성 칸을 그리지 않는다 */
  satellites?: SatelliteOrderView;
  /** 대원별 총기 선택지 (결정 35, 메타 gunOptions). 없으면 출격 준비 화면이 예전 무기 단계 선택을 그린다 */
  gunOptions?: Record<string, GunOptionView[]>;
  /** 대원별 장비 선택지와 막힌 이유 (결정 67, 메타 equipBlock). 없으면 재고 표시로 만든다(목업) */
  loadouts?: Record<string, SoldierLoadoutView>;
  /** 대원 강화 (강화 병사 09, presentation/enhance/model). 아직 강화를 모르면 없음: 병영에 버튼을 그리지 않는다 */
  enhance?: EnhanceView;
  /** 병과 선택 (결정 37, 메타 pendingClassChoices·chooseClass). 없으면 병과 선택 칸을 그리지 않는다 */
  classChoice?: ClassChoiceView;
  /** 협약 요청 납품 (04 3.6, 메타 councilRequestViews). 없으면 정비소에 요청 칸을 그리지 않는다 */
  councilRequests?: CouncilRequestRow[];
  /** 장교 훈련 과제 (메타 listTraining, 비용은 trainingCost 로 권역 할인 반영). 없으면 훈련소에 과제 칸을 그리지 않는다 */
  trainings?: TrainingRow[];
  /** 대원별 능력 재훈련 (결정 54, 메타 retrainInfo). 스킬 트리가 쓴다. 없으면 재훈련 칸을 그리지 않는다 */
  retrain?: Record<string, RetrainView>;
  /** 지휘실 위기·주의 (결정 52): 전략층 공포·협약 이탈 등 어댑터가 채운다. 위협도·출격 인원은 화면이 더한다 */
  alerts?: HubAlert[];
  /** 무기 종류별 탄창·장전 (결정 28, 분대 설계 3.5). 시뮬레이션 수치(balance)에서 채운다. 없으면 표시하지 않음 */
  weaponStats?: Partial<Record<WeaponKind, WeaponStatView>>;
}

export interface WeaponStatView {
  magazine: number;
  /** 장전 시간(초). perShell 이면 한 발당 시간 */
  reloadSec: number;
  perShell?: boolean;
}

/** "탄창 6발 · 한 발씩 0.4초" 같은 한 줄 요약 */
export function weaponStatText(stat: WeaponStatView | undefined): string | null {
  if (!stat) return null;
  return `탄창 ${stat.magazine}발 · ${stat.perShell ? `한 발씩 ${stat.reloadSec}초` : `장전 ${stat.reloadSec}초`}`;
}

/** 격자 한 칸 조회: 없는 칸은 암반, 승강 통로 열은 굴착된 통로로 본다 */
export function layoutCell(layout: BaseLayoutView | undefined, floor: number, col: number): FacilityCellView {
  const found = layout?.cells.find((c) => c.floor === floor && c.col === col);
  if (found) return found;
  if (col === BASE_GRID.shaftCol && floor === 1) return { floor, col, state: 'built', name: '승강 통로' };
  return { floor, col, state: 'rock' };
}

/** 장비 교체 요청 (화면 → 메타). 규칙 판정(재고·병과 제한)은 메타 쪽이 한다 */
export type EquipChange =
  | { slot: 'weapon'; tier: WeaponTier; /** 총기 (결정 35). 없으면 지금 총의 단계만 바꾼다 */ gun?: GunId }
  | { slot: 'armor'; id: string }
  | { slot: 'item'; index: number; id: string | null };

/** 장비 선택지 하나 (결정 67). 병영 장비 창과 출격 준비 칸이 같은 목록을 쓴다 */
export interface LoadoutOption {
  /** 총기는 "총기:단계", 방어구·소형 장비는 장비 ID, 비움은 빈 문자열 */
  key: string;
  name: string;
  desc: string;
  /** 창고에 남은 수 (장착한 것은 빼고). 무한 지급이면 null */
  stock: number | null;
  equipped: boolean;
  /** 지금 장착할 수 없는 이유 (메타 equipBlock). 장착할 수 있으면 null */
  block: string | null;
  change: EquipChange;
}

/** 대원 한 명의 장비 선택지 (결정 67) */
export interface SoldierLoadoutView {
  /** 아무것도 바꿀 수 없는 이유 (출격 중). 없으면 null */
  locked: string | null;
  weapon: LoadoutOption[];
  armor: LoadoutOption[];
  item: LoadoutOption[];
  /** 모두 벗기면 창고로 돌아갈 장비 이름. 비어 있으면 벗길 것이 없다 */
  returnable: string[];
}

/** 화면 자체의 선택 상태 (저장하지 않음) */
export interface BaseUiState {
  tab: BaseTab;
  missionId: string | null;
  soldierId: string | null;
  /** 출격 슬롯 (길이 = 분대 크기). null = 빈 칸 */
  slots: (string | null)[];
  showMemorial: boolean;
  /** 병영 구역 (결정 89). 없으면 지상 대원 */
  barracksView?: 'soldiers' | 'pilots';
  /** 출격 준비에서 고른 분대 */
  squadId?: string | null;
  /** 분대 메뉴에서 보고 있는 분대. 출격할 분대와 따로 둔다 */
  viewSquadId?: string | null;
  /** 병과 선택 확인 대기 (선택한 대원에게 고른 병과). 확인을 누르면 chooseClass */
  classPick?: CombatClassId | null;
  /** 지휘실 지하 격자의 모든 층 펼치기 (기본은 파낸 층 + 1층만) */
  hubAllFloors?: boolean;
  /** 정비소 안의 작업대 (기본 제작) */
  engTab?: EngTab;
  /** 정비소에서 고른 제작품 */
  craftId?: string | null;
  /** 연구실에서 고른 연구 */
  researchId?: string | null;
  /** 펼친 접힘 칸 (예: 잠긴 제작품, 끝난 연구) */
  openFolds?: readonly string[];
}

/** 정비소 작업대: 제작 · 기갑 · 개량 공방 · 납품과 위성 */
export type EngTab = 'craft' | 'mech' | 'foundry' | 'supply';

export const MATERIAL_ORDER: readonly MaterialId[] = ['sample', 'alloy', 'core'];

export function canAfford(materials: Record<MaterialId, number>, cost: Cost): boolean {
  return MATERIAL_ORDER.every((m) => materials[m] >= (cost[m] ?? 0));
}

/** 능력 재훈련 표시 (결정 54) */
export interface RetrainView {
  /** 비울 2~6계급 선택 수 */
  count: number;
  /** 권역 할인을 반영한 비용 */
  cost: Cost;
  /** 지금 할 수 없는 사유 문구 (자원 부족 포함). 없으면 null */
  block: string | null;
  /** 전술 재훈련 과정을 이수했는가 */
  unlocked: boolean;
}

/** 빈 비용이면 '무료' */
export function costEntries(cost: Cost): [MaterialId, number][] {
  return MATERIAL_ORDER.filter((m) => (cost[m] ?? 0) > 0).map((m) => [m, cost[m]!]);
}

/** 출격 가능한 대원 (부상자 제외) */
export function isDeployable(s: SoldierRecord): boolean {
  return canDeploy(s);
}

/**
 * 출격 슬롯 기본 채우기: 출격 가능한 대원을 계급 높은 순(같으면 명단 순)으로 분대 크기만큼.
 * 이전 선택이 있으면 유효한 대원은 자리를 유지한다.
 */
export function fillSlots(roster: SoldierRecord[], size: number, previous: (string | null)[] = []): (string | null)[] {
  const n = Math.max(0, Math.min(size, SQUAD_SIZE.max));
  const byId = new Map(roster.map((s) => [s.id, s]));
  const slots: (string | null)[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    const id = previous[i] ?? null;
    const s = id ? byId.get(id) : undefined;
    if (s && isDeployable(s) && !used.has(s.id)) {
      slots.push(s.id);
      used.add(s.id);
    } else {
      slots.push(null);
    }
  }
  const candidates = roster
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => isDeployable(s) && !used.has(s.id))
    .sort((a, b) => b.s.rank - a.s.rank || a.i - b.i);
  let c = 0;
  for (let i = 0; i < n && c < candidates.length; i++) {
    if (slots[i] === null) {
      slots[i] = candidates[c].s.id;
      used.add(candidates[c].s.id);
      c++;
    }
  }
  return slots;
}

/** 슬롯 하나 바꾸기. 같은 대원이 다른 슬롯에 있으면 두 슬롯을 맞바꾼다. */
export function setSlot(slots: (string | null)[], index: number, soldierId: string | null): (string | null)[] {
  const next = slots.slice();
  if (index < 0 || index >= next.length) return next;
  if (soldierId !== null) {
    const other = next.indexOf(soldierId);
    if (other >= 0 && other !== index) next[other] = next[index];
  }
  next[index] = soldierId;
  return next;
}

export interface LaunchCheck {
  ok: boolean;
  /** 출격 버튼 옆에 보여 줄 문제 목록 */
  problems: string[];
}

/** 이 작전에 함께 가는 협약 지원 대원 수 (메타 supportCount 와 같은 조건) */
export function launchSupport(vm: BaseViewModel, mission: MissionOffer | undefined): number {
  return mission?.origin === 'rescue' ? vm.rescue.support : 0;
}

export function checkLaunch(vm: BaseViewModel, ui: BaseUiState): LaunchCheck {
  const problems: string[] = [];
  const mission = vm.missions.find((m) => m.id === ui.missionId);
  if (!mission) problems.push('작전실에서 작전을 고르세요');
  const byId = new Map(vm.roster.map((s) => [s.id, s]));
  const chosen = ui.slots.filter((id): id is string => id !== null);
  const support = launchSupport(vm, mission);
  if (chosen.length + support === 0) problems.push('대원을 한 명 이상 배치하세요');
  if (new Set(chosen).size !== chosen.length) problems.push('같은 대원이 두 칸에 있습니다');
  if (chosen.length + support > vm.squadSize) problems.push(`분대 최대 ${vm.squadSize}명${support > 0 ? ` (지원 대원 ${support}명 포함)` : ''}`);
  for (const id of chosen) {
    const s = byId.get(id);
    if (!s) problems.push('명단에 없는 대원이 있습니다');
    else if (!isDeployable(s)) problems.push(`${s.name}: ${s.status === 'enhancing' ? '강화 작업 중' : s.enhance?.mech?.suit === 0 ? '슈트 없음' : '부상 회복 중'}`);
    else if (!vm.unlockedTiers.includes(s.loadout.weaponTier)) problems.push(`${s.name}: 해금되지 않은 무기 단계`);
  }
  return { ok: problems.length === 0, problems };
}

export function toDeployed(s: SoldierRecord): DeployedSoldier {
  return {
    id: s.id,
    name: s.name,
    classId: s.classId,
    rank: s.rank,
    nickname: s.nickname,
    aim: s.aim,
    maxHp: s.maxHp,
    mobility: s.mobility,
    will: s.will,
    defense: s.defense,
    abilities: s.abilities.slice(),
    loadout: { weaponTier: s.loadout.weaponTier, armor: s.loadout.armor, items: s.loadout.items.slice() },
  };
}

/** 출격 입력 조립. 확인에 실패하면 null. 슬롯 순서가 분대 대형 순서다. */
export function buildLaunch(vm: BaseViewModel, ui: BaseUiState): RunLaunch | null {
  if (!checkLaunch(vm, ui).ok) return null;
  const mission = vm.missions.find((m) => m.id === ui.missionId)!;
  const byId = new Map(vm.roster.map((s) => [s.id, s]));
  const squad = ui.slots.filter((id): id is string => id !== null).map((id) => toDeployed(byId.get(id)!));
  return { mission, squad, threat: vm.threat };
}

/** 소형 장비·방어구의 남은 수량 (보유 − 다른 대원 장착). owned 가 null 이면 무제한 */
export function gearAvailable(vm: BaseViewModel, gearId: string, exceptSoldierId: string | null): number {
  const g = vm.armors.find((a) => a.id === gearId) ?? vm.items.find((i) => i.id === gearId);
  if (!g) return 0;
  if (g.owned === null) return Infinity;
  let used = 0;
  for (const s of vm.roster) {
    if (s.id === exceptSoldierId) continue;
    if (s.loadout.armor === gearId) used++;
    for (const it of s.loadout.items) if (it === gearId) used++;
  }
  return g.owned - used;
}

/** 경험치 막대: 현재 계급 구간에서의 비율 (마지막 계급이면 1) */
export function rankProgress(vm: BaseViewModel, s: SoldierRecord): { ratio: number; next: number | null } {
  const next = vm.rankXp[s.rank];
  if (next === undefined) return { ratio: 1, next: null };
  const prev = s.rank > 0 ? (vm.rankXp[s.rank - 1] ?? 0) : 0;
  return { ratio: Math.max(0, Math.min(1, (s.xp - prev) / Math.max(1, next - prev))), next };
}

/** 분대장: 출격 슬롯에서 계급이 가장 높은 장교(같으면 앞 칸). 장교가 없으면 null (분대 설계 3.2절) */
export function squadLeaderId(roster: SoldierRecord[], slots: (string | null)[]): string | null {
  const byId = new Map(roster.map((s) => [s.id, s]));
  let best: SoldierRecord | null = null;
  for (const id of slots) {
    const s = id ? byId.get(id) : undefined;
    if (s && s.rank >= OFFICER_MIN_RANK && (!best || s.rank > best.rank)) best = s;
  }
  return best?.id ?? null;
}

export function isOfficer(rank: RankIndex): boolean {
  return rank >= OFFICER_MIN_RANK;
}

export function initialUiState(vm: BaseViewModel): BaseUiState {
  const squadId = defaultSquadId(vm);
  return {
    tab: 'hub',
    missionId: null,
    soldierId: vm.roster[0]?.id ?? null,
    slots: squadId ? squadSlots(vm, squadId) : fillSlots(vm.roster, vm.squadSize),
    showMemorial: false,
    squadId,
  };
}

/** 연구 ID → 표시명 (모르면 ID 그대로) */
export function researchName(id: string): string {
  return findResearch(id)?.name ?? id;
}

/** 개량 공방 과제를 시작할 수 없는 사유 문구 */
export function foundryShortageText(s: FoundryShortage, itemName: (key: string) => string): string {
  switch (s.kind) {
    case 'done':
      return '완료';
    case 'active':
      return '진행 중';
    case 'research':
      return `연구 필요: ${researchName(s.prereq)}`;
    case 'facility':
      return '개량 공방이 없다 (기지 건설)';
    case 'engineers':
      return `기술자 ${s.need}명 필요 (보유 ${s.have})`;
    case 'funds':
      return `에너지 시료 ${s.need} 필요 (보유 ${s.have})`;
    case 'material':
      return `${itemName(s.key)} ${s.need} 필요 (보유 ${s.have})`;
  }
}

// ---------- 위성 제작 주문 (정비소) ----------

export interface SatelliteOrderView {
  /** 창고에 있는 위성 (발사 대기) */
  stock: number;
  /** 궤도에 올린 위성 수 / 위성 통신소 용량 */
  inUse: number;
  capacity: number;
  /** 제작 중인 주문 */
  orders: { id: number; quantity: number; daysLeft: number; days: number }[];
  /** 한 기당 자금(에너지 시료) */
  unitCost: number;
  minEngineers: number;
  /** 제작 일수 (수량과 무관) */
  days: number;
  /** 지금 기술자 수와 자금 (막힌 이유 계산용) */
  engineers: number;
  funds: number;
}

/** 수량 qty 주문을 막는 이유 (없으면 빈 배열). 메타 orderSatellites 의 검사 순서와 같다 */
export function satelliteOrderBlocks(s: SatelliteOrderView, qty: number): string[] {
  const out: string[] = [];
  if (s.engineers < s.minEngineers) out.push(`기술자 부족 (${s.engineers}/${s.minEngineers}명)`);
  const cost = s.unitCost * qty;
  if (s.funds < cost) out.push(`자금 부족 (에너지 시료 ${s.funds}/${cost})`);
  return out;
}

// ---------- 총기 선택 (결정 35) ----------

/** 출격 준비 화면의 총기 × 단계 한 줄 */
export interface GunOptionView {
  gun: GunId;
  tier: WeaponTier;
  /** 예: "레이저 지정사수 소총" */
  name: string;
  /** 성격 한 줄 */
  desc: string;
  /** 재고 (무한 지급이면 null) */
  stock: number | null;
  /** 총기·단계 모두 해금 */
  unlocked: boolean;
  equipped: boolean;
  stats: GunStatsView;
  /** 한 발씩 장전 (펌프 산탄총). 장전 시간은 한 발당 */
  perShell?: boolean;
}

/** 대원이 들고 있는 총 (없으면 병과 기본 총) */
export function soldierGun(s: SoldierRecord): GunId {
  return s.loadout.gun ?? CLASS_DEFAULT_GUN[s.classId];
}

/** 대원이 들고 있는 총의 표시 이름. 예: "재래식 돌격소총" */
export function soldierGunName(s: SoldierRecord): string {
  return gunDisplayName(soldierGun(s), s.loadout.weaponTier);
}

/** 총기 선택지 표시 문구: 잠김·재고 없음 사유를 붙인다 */
export function gunOptionLabel(o: GunOptionView): string {
  if (!o.unlocked) return `${o.name} (연구 필요)`;
  if (o.stock === null || o.equipped) return o.name;
  return o.stock > 0 ? `${o.name} (재고 ${o.stock})` : `${o.name} (재고 없음)`;
}

/** 고를 수 없는 총인가 (들고 있는 총은 항상 고를 수 있다) */
export function gunOptionBlocked(o: GunOptionView): boolean {
  if (o.equipped) return false;
  return !o.unlocked || (o.stock !== null && o.stock <= 0);
}

/** 총기 수치 한 줄. 예: "피해 12 · 간격 0.45초 ×3 · 탄창 30 · 장전 2초 · 사거리 320" */
export function gunStatsText(st: GunStatsView, perShell = false): string {
  const parts = [
    `피해 ${st.damage}${st.pellets > 1 ? `×${st.pellets}` : ''}`,
    `간격 ${st.fireInterval}초${st.burst > 1 ? ` ${st.burst}점사` : ''}`,
    `탄창 ${st.magazine}`,
    perShell ? `한 발씩 ${st.reloadTime}초` : `장전 ${st.reloadTime}초`,
    `사거리 ${st.range}`,
  ];
  if (st.pierce > 0) parts.push(`관통 ${st.pierce}`);
  return parts.join(' · ');
}

/** 총기 수치 한 칸 (결정 52: 장비는 비교 수치로). delta 는 비교 기준보다 나으면 up, 못하면 down */
export interface GunStatChip {
  key: 'damage' | 'interval' | 'magazine' | 'reload' | 'range' | 'pierce';
  text: string;
  delta: 'up' | 'down' | null;
}

/**
 * 총기 수치를 칸으로. base(병과 기본 총)를 주면 나은 쪽·못한 쪽을 표시한다.
 * 피해는 한 번 쏠 때의 총피해(피해 × 산탄 알)로 비교하고, 간격·장전은 짧을수록 낫다.
 */
export function gunStatChips(st: GunStatsView, perShell = false, base?: GunStatsView): GunStatChip[] {
  const cmp = (a: number, b: number | undefined, higherBetter: boolean): GunStatChip['delta'] => {
    if (b === undefined || Math.abs(a - b) < 1e-9) return null;
    return a > b === higherBetter ? 'up' : 'down';
  };
  const chips: GunStatChip[] = [
    { key: 'damage', text: `피해 ${st.damage}${st.pellets > 1 ? `×${st.pellets}` : ''}`, delta: cmp(st.damage * st.pellets, base && base.damage * base.pellets, true) },
    { key: 'interval', text: `간격 ${st.fireInterval}초${st.burst > 1 ? ` ${st.burst}점사` : ''}`, delta: cmp(st.fireInterval / Math.max(1, st.burst), base && base.fireInterval / Math.max(1, base.burst), false) },
    { key: 'magazine', text: `탄창 ${st.magazine}`, delta: cmp(st.magazine, base?.magazine, true) },
    { key: 'reload', text: perShell ? `한 발씩 ${st.reloadTime}초` : `장전 ${st.reloadTime}초`, delta: cmp(st.reloadTime, base?.reloadTime, false) },
    { key: 'range', text: `사거리 ${st.range}`, delta: cmp(st.range, base?.range, true) },
  ];
  if (st.pierce > 0 || (base && base.pierce > 0)) chips.push({ key: 'pierce', text: `관통 ${st.pierce}`, delta: cmp(st.pierce, base?.pierce, true) });
  return chips;
}

// ---------- 병과 선택 (결정 37) ----------

export interface ClassChoiceOption {
  classId: CombatClassId;
  /** 병과 특성 보정 한 줄. 예: "체력 +10 · 기동 +15" */
  trait: string;
  /** 일병 고정 능력 (의무병은 의무 장비 + 야전 지휘 2개, 결정 45) */
  abilities: AbilityView[];
  /** 쓸 수 있는 총기 이름 */
  guns: string[];
  /** 명단에 적은 병과 (추천) */
  recommended: boolean;
}

export interface ClassChoiceView {
  /** 병과 선택을 기다리는 대원 ID */
  pending: string[];
  options: ClassChoiceOption[];
}

/** 병과 특성 보정 문구 (0 은 빼고, 모두 0 이면 "보정 없음") */
export function classTraitText(t: { maxHp: number; mobility: number; defense: number }): string {
  const sign = (n: number): string => (n > 0 ? `+${n}` : String(n));
  const parts: string[] = [];
  // 칸 규칙에서는 체력 10이 칸 하나가 되지 않는다. 진급하며 칸이 느는 때가 당겨지거나 밀릴 뿐이다
  const cells = cellRules();
  if (t.maxHp) parts.push(cells ? `체력 칸이 ${t.maxHp > 0 ? '빨리' : '늦게'} 는다` : `체력 ${sign(t.maxHp)}`);
  if (t.mobility) parts.push(`기동 ${sign(t.mobility)}`);
  if (t.defense) parts.push(cells ? `맞을 공격을 ${everyNth(t.defense / 100)} 막는다` : `방어 ${sign(t.defense)}%`);
  return parts.length ? parts.join(' · ') : '보정 없음';
}

/** 가중치(클수록 부족)가 가장 큰 병과들. 모두 같으면 추천 없음 */
export function recommendedClasses<K extends string>(weights: Record<K, number>): K[] {
  const keys = Object.keys(weights) as K[];
  const max = Math.max(...keys.map((k) => weights[k]));
  const top = keys.filter((k) => weights[k] === max);
  return top.length === keys.length ? [] : top;
}

// ---------- 협약 요청 납품 (정비소, 04 3.6) ----------

export interface CouncilRequestRow {
  id: string;
  regionName: string;
  /** 예: "외계 합금 20", "정찰 위성 1기 (중동 상공에 발사)" */
  label: string;
  quantity: number;
  have: number;
  /** 예: "자금 +56 · 기술자 +1 · 공포 −1" */
  rewardText: string;
  daysLeft: number;
  /** 그림 키: 재료·노획물 ItemKey 또는 'satellite' (결정 68) */
  item?: string;
  /** 납품할 수 없는 이유 문구 (가능하면 null) */
  block: string | null;
}

// ---------- 장교 훈련 과제 ----------

export interface TrainingRow {
  id: string;
  name: string;
  desc: string;
  state: 'done' | 'available' | 'locked';
  /** 실제로 낼 비용 (권역 할인 반영) */
  cost: Cost;
  /** 할인 전 비용 (할인이 없으면 없음) */
  baseCost?: Cost;
  /** 예: "중위 이상 장교 1명 · 장교 훈련 시설" */
  requirement: string;
  /** 조건을 하나씩 (결정 57) */
  needs?: RequirementView[];
  /** 효과를 받는 대원. 예: { label: "부상 대원", names: ["배준호"] } */
  target?: TrainingTarget;
}

export interface TrainingTarget {
  label: string;
  /** 지금 해당하는 대원 이름. 앞으로 생길 대상이면 빈 배열 */
  names: string[];
}

// ---------- 표적 우선순위 (결정 39) ----------

/** 대원의 표적 우선순위 (없으면 병과 기본값) */
export function soldierTarget(s: SoldierRecord): TargetPriority {
  return s.targetPriority ?? CLASS_DEFAULT_TARGET[s.classId];
}

// ---------- 시설 화면 공용 (결정 57) ----------

/** 비용에서 모자란 재료. 예: [["alloy", 5]] = 외계 합금 5 더 필요 */
export function costShort(materials: Record<MaterialId, number>, cost: Cost): [MaterialId, number][] {
  return costEntries(cost)
    .filter(([m, n]) => materials[m] < n)
    .map(([m, n]) => [m, n - materials[m]]);
}

/** 이 재료를 얻는 곳 (최대 max 곳). 모르면 빈 배열. 지금 지도에 있는 작전에는 남은 시간을 붙인다 */
export function sourceTexts(vm: Pick<BaseViewModel, 'shortages'>, key: string, max = 2): string[] {
  const found = vm.shortages?.find((s) => s.key === key);
  return (found?.sources ?? []).slice(0, max).map((x) => {
    if (x.kind !== 'mission') return x.label;
    const left = x.hoursLeft === null || x.hoursLeft === undefined ? '' : `, ${Math.ceil(x.hoursLeft)}시간 남음`;
    return `작전 「${x.label}」${x.amount ? ` (+${x.amount}${left})` : ''}`;
  });
}
