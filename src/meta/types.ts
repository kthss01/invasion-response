// 캠페인(기지) 상태 타입. 저장 대상이므로 JSON 으로 직렬화할 수 있는 값만 둔다.
// 공통 계약(src/squad/contract.ts)의 타입을 그대로 쓴다.
import type { SquadBenefit, SquadGrowth } from './squads';
import type { BaseEvent, BaseLayout, BaseShortage } from './facilities';
import type { AptitudeId } from '../content/rescue';
import { SQUAD_ROSTER, type SquadEmblemId } from '../content/squads';
import type { SquadSpecialtyId } from '../content/squadSpecialties';
import type { StrategyEvent, StrategyState } from './strategy/types';
import type {
  ClassId,
  CreditCategory,
  EnhanceKind,
  GeneSlot,
  InterceptorRecord,
  MaterialId,
  MissionOffer,
  MissionReport,
  PilotRecord,
  RankIndex,
  ResearchId,
  ResearchStaffing,
  UfoClass,
  SoldierEnhance,
  SoldierRecord,
} from '../squad/contract';

/** 추모 명단 항목. 전사한 대원은 명단에서 빠지고 이 기록만 남는다. */
export interface MemorialEntry {
  id: string;
  name: string;
  nickname?: string;
  classId: ClassId;
  rank: RankIndex;
  /** 장교(소위 이상)였는가. 추모 명단에 특별히 표시한다 (설계 3.2) */
  officer: boolean;
  kills: number;
  /** 전사한 작전을 포함한 출격 수 */
  missions: number;
  /** 전사한 작전 */
  missionId: string;
  missionTitle: string;
  /** 캠페인에서 몇 번째 작전이었는가 (1부터) */
  missionNumber: number;
  /** 전사할 때의 강화 상태. 강화가 없었거나 이 필드가 생기기 전의 기록이면 없다 */
  enhance?: SoldierEnhance;
}

/** 연구 진행 상태 (docs/design/05-research.md 9.2) */
export interface ResearchProgress {
  /** 진행 중 연구 (0~1개) */
  active: ResearchId | null;
  /** 예약 대기열 (최대 RESEARCH_QUEUE_MAX). 진행 중 연구가 끝나면 앞에서부터 자동으로 시작한다 */
  queue: ResearchId[];
  /** 착수(재료 지불)한 연구의 누적 연구량. 전환해도 남는다 */
  started: Record<ResearchId, number>;
  /** 끝낸 연구 (끝낸 순서) */
  done: ResearchId[];
  /** 심문으로 얻은 연구 크레딧 (같은 분야 중복 가능) */
  credits: CreditCategory[];
}

/** 출격 중인 작전. 결과 보고를 한 번만 반영하기 위해 저장한다. */
export interface ActiveMission {
  offer: MissionOffer;
  squadIds: string[];
  /** 이 작전을 고르느라 포기한 곳 (결정 74). 귀환 결과로 넘긴다 */
  leftBehind?: LeftBehind[];
}

/** 고르지 않아 미대응이 된 곳과 그때 실제로 오른 공포 (지역 → 변화) */
export interface LeftBehind {
  missionId: string;
  origin: 'abduction' | 'terror' | 'council' | 'landed';
  regionId: string;
  panic: Record<string, number>;
}

/** 구조한 사람. 영입하거나 귀향시킬 때까지 남는다 (결정 50, 규칙은 src/meta/rescue.ts) */
export interface RescueCandidate {
  /** 영입하면 그대로 대원 ID 가 된다. 초상은 ID 로 그리므로 얼굴이 바뀌지 않는다 */
  id: string;
  name: string;
  /** 배경·적성 ID (src/content/rescue.ts) */
  background: string;
  aptitude: AptitudeId;
  /** 입대 의사. false 면 영입할 수 없다 */
  willing: boolean;
  /** 적성 보정을 더한 신병 능력치 */
  aim: number;
  maxHp: number;
  mobility: number;
  will: number;
  missionId: string;
  missionTitle: string;
  /** 구조한 협약 지역 */
  regionId?: string;
  rescuedDay: number;
  /** 같은 작전의 다른 사람이 돌아가 지역 공포를 이미 낮췄는가 */
  calmed: boolean;
}

export interface RescueState {
  candidates: RescueCandidate[];
  /** 다음 구조 요청이 생길 수 있는 날 */
  nextMissionDay: number;
  /** 지금까지 영입한 사람, 귀향한 사람 */
  enlisted: number;
  returned: number;
}

/** 진행 중인 강화 작업 한 건 (유전자 시술·기갑 개조·감응 시험). 끝날 때까지 대원은 'enhancing' 이다. 규칙은 src/meta/enhance.ts */
export interface EnhanceJob {
  soldierId: string;
  kind: EnhanceKind;
  days: number;
  daysLeft: number;
  /** 낸 재료 (취소 환불용, 자금 = 시료) */
  paid: Record<string, number>;
  /** kind 'gene': 넣을 유전자 */
  gene?: { slot: GeneSlot; id: string };
  /** kind 'mech': 끝나면 되는 슈트 단계와 그 단계에서 고른 장비 */
  mech?: { suit: 1 | 2 | 3; pick?: string };
  /** kind 'psi': 시작할 때 화면이 보여 준 확률(%). 결과는 이 값으로 정한다. 없으면(전에 시작한 시험) 끝날 때 계산한다 */
  chance?: number;
}

/** 진행 중인 일반 모집 (결정 84). daysLeft 가 0인데 남아 있으면 명단에 자리가 나기를 기다리는 중이다 */
export interface RecruitOrder {
  days: number;
  daysLeft: number;
}

/** 계속 유지되는 분대 (16 문서). 규칙은 src/meta/squads.ts */
export interface SquadRecord {
  id: string;
  name: string;
  /** 분대 표식 (src/content/squads.ts SQUAD_EMBLEMS). 분대마다 다르다 */
  emblem: SquadEmblemId;
  /** 배속된 대원 (배속한 순서) */
  memberIds: string[];
  /** 이 분대가 주로 나간 작전 수와 그중 성공 수 */
  sorties: number;
  successes: number;
  /** 이 분대 소속으로 올린 처치 수 */
  kills: number;
  /** 이 분대 소속으로 전사한 대원 ID (이름은 추모 명단에서 찾는다) */
  fallenIds: string[];
  /** 분대 특기 (18 문서 2절, content/squadSpecialties.ts). 분대마다 다르다 */
  specialty: SquadSpecialtyId;
  /** 누적 점수 (18 문서 3절). 누적 레벨은 content/squadLevels.ts squadLevel 로 계산한다. 줄지 않는다 */
  points: number;
  /** 임명한 분대장의 대원 ID. 없으면 출격한 장교 가운데 계급이 가장 높은 대원이 맡는다 */
  leaderId?: string;
}

export interface MissionLogEntry {
  missionNumber: number;
  missionId: string;
  title: string;
  story: boolean;
  outcome: MissionReport['outcome'];
  kia: number;
}

export interface CampaignState {
  /** 캠페인 시드. 모든 무작위(이름, 조준, 병과 배정, 미션 생성)는 이 시드와 rngCounter 로 정해진다. */
  seed: number;
  /** 무작위를 쓸 때마다 1씩 오른다 */
  rngCounter: number;
  /** 대원 ID 일련번호 */
  nextSoldierSerial: number;
  /** 일반 미션 ID 일련번호 */
  nextMissionSerial: number;
  materials: Record<MaterialId, number>;
  roster: SoldierRecord[];
  memorial: MemorialEntry[];
  /** 장착하지 않은 장비 재고 (장비 ID → 수량). 기본 지급 장비는 세지 않는다. */
  inventory: Record<string, number>;
  /**
   * 기본 3종(materials) 밖의 연구 재료 (계약의 ItemKey → 수량): fragment, rare(공명 결정), craft:ufo-power·ufo-nav(비행체 부품),
   * specimen:<enemyId> 유해, captive:<enemyId> 포로, weapon:<enemyId> 노획 무기, artifact:<id> 스토리 노획물.
   */
  stores: Record<string, number>;
  research: ResearchProgress;
  /** 캠페인 날짜 (0부터) */
  day: number;
  /** 그날의 시각 0~23 (04 0.5 시간 단위 시계). 지상 작전 1회는 MISSION_HOURS 시간을 쓴다 */
  hour: number;
  /** 연구 인력. 전략층(04)이 들어오기 전까지 STARTING_STAFFING 으로 고정 */
  staffing: ResearchStaffing;
  /**
   * 기지 건설 상태 (전략층 04 1절, 규칙은 src/meta/facilities). 시설 판정·연구동 수는 여기서 읽는다.
   * staffing.labs·labAdjacency 는 기지에서 다시 계산해 맞춘다(syncStaffing).
   */
  base: BaseLayout;
  /** 개량 공방 과제 (06 6절, 과제 목록 src/content/foundry.ts) */
  foundry: FoundryState;
  /** 탐지된 비행체 접촉 (04 4.2, src/meta/air.ts) */
  contacts: UfoContactState[];
  /** 잃은 요격기 기록 (04 4.9 격납고 추모) */
  interceptorMemorial: InterceptorLoss[];
  /** 격추한 비행체 수 (G1 "첫 격추" 판정용) */
  ufosShotDown: number;
  /** 출격 가능한 분대 인원 (4 → 5 → 6) */
  squadSize: number;
  /** 이수한 장교 훈련 과제 ID (research.ts 의 TRAINING_PROJECTS) */
  training: string[];
  /**
   * 요격기 명단. 공통 계약의 InterceptorRecord 를 담을 자리만 두었다(저장 형식 2).
   * 요격 공중전·격납고 규칙은 전략층 설계(docs/design/04-strategy-layer.md) 이후에 채운다. 지금은 항상 빈 배열이다.
   */
  interceptors: InterceptorRecord[];
  /** 구조한 사람과 구조 요청 일정 (결정 50, 저장 형식 15) */
  rescue: RescueState;
  /** 분대 배속 (16 문서, 저장 형식 17). 어느 분대에도 없는 대원은 예비 인원이다 */
  squads: SquadRecord[];
  /** 분대 ID 일련번호 */
  nextSquadSerial: number;
  /** 진행 중인 일반 모집 한 건 (결정 84, 저장 형식 17). 없으면 null */
  recruitOrder: RecruitOrder | null;
  /** 진행 중인 강화 작업 (강화 병사 09, 저장 형식 16) */
  enhanceJobs: EnhanceJob[];
  /** 제작 중인 요격기 (06 5.3, 결정 56). 선택 — 없으면 주문 없음. 규칙은 src/meta/interceptorOrders.ts */
  interceptorOrders?: InterceptorOrder[];
  /** 격납고에서 짜 둔 편대의 기체 ID, 첫 번째가 편대장 (19 문서 8절). 선택 — 없으면 나갈 수 있는 기체부터 채운다. 규칙은 src/meta/airWing.ts */
  wingPlan?: string[];
  /** 처음 편대로 나갈 때의 편대 명령 안내를 보았다. 선택 — 없으면 아직 보지 않았다 */
  wingBriefed?: true;
  /**
   * 요격기 파일럿 (결정 47·48, 저장 형식 11): 기체와 따로 있는 인물. 배치는 PilotRecord.interceptorId.
   * 규칙은 src/meta/pilots.ts. 기체를 잃어도 파일럿은 탈출해 부상으로 남는다.
   */
  pilots: PilotRecord[];
  /**
   * 전략층 지구 상황판 (04 3절, 저장 형식 7): 지역 공포·위성·이탈·월간 보고. 규칙은 src/meta/strategy.
   */
  strategy: StrategyState;
  /** 첫 조우 연출을 이미 본 적 키 (03 4.2, 표시 계층 FirstSight.key). 선택 — 없으면 아직 아무것도 조우하지 않음 */
  encountered?: string[];
  /**
   * 단일 위협도 [호환]: 전략층 공포 체계로 대체됐다. 기존 화면·저장이 읽도록 legacyThreat(strategy) 로 다시 계산해 둔다
   * (이탈 지역 수 + Σ(공포 − 1) / 3). 규칙은 이 값을 올리거나 내리지 않는다.
   */
  threat: number;
  /** 성공한 스토리 챕터 수 (0~7) */
  storyProgress: number;
  /** 작전실 미션 목록 */
  missions: MissionOffer[];
  activeMission: ActiveMission | null;
  /** 지금까지 치른 작전 수 */
  missionsFlown: number;
  log: MissionLogEntry[];
  /**
   * 불러올 때 알 수 없는 ID 를 지우지 않고 격리한 곳 (ADR-003). 예: "item:old_gun" → 2.
   * 콘텐츠가 바뀌어 사라진 장비·연구를 나중에 매핑할 수 있도록 남긴다.
   */
  quarantine: Record<string, number>;
}

/** 탐지된 비행체 (04 8.3 UfoContact 의 과도기 판: 지역·목적 없이 일 단위) */
export interface UfoContactState {
  id: string;
  ufoClass: UfoClass;
  /** 남은 보스 HP 비율 (재교전 시 이어받음) */
  bossHpFrac: number;
  detectedDay: number;
  /** 이 날까지 요격할 수 있다 (지나면 사라지고 위협도 +1) */
  endsDay: number;
  /** 한 번이라도 교전했는가 */
  engaged: boolean;
  // ─ 전략층 (04 3.4·4.2). 저장 형식 6 접촉에는 없을 수 있다 ─
  /** 비행체가 있는 협약 지역 */
  regionId?: string;
  /** 탐지했는가 (위성 지역·본부 권역). false 면 화면에 보이지 않고, 사라질 때 월말 공포 +1 */
  detected?: boolean;
  /** 비행 목적. 'huntSatellite' 면 놓쳤을 때 그 지역 위성이 파괴되고, 'land' 면 요격하지 않았을 때 착륙지 작전이 생긴다 */
  purpose?: 'scout' | 'huntSatellite' | 'land';
}

/** 잃은 요격기 */
export interface InterceptorLoss {
  id: string;
  name: string;
  hullType: string;
  sorties: number;
  kills: number;
  lostDay: number;
  /** 교전한 비행체 */
  ufoClass: UfoClass;
}

/** 진행 중인 개량 공방 과제 */
export interface FoundryJob {
  /** 과제 ID (예: 'foundry:salvage') */
  id: string;
  /** 시작할 때 고정한 전체 일수 */
  days: number;
  daysLeft: number;
  /** 낸 비용 (자금 = 시료, 재료는 자금 외). 취소 환불·공작동 환급 계산용 */
  paid: { funds: number; items: Record<string, number> };
}

export interface FoundryState {
  active: FoundryJob[];
  /** 완료한 과제 (완료 순서) */
  done: string[];
}

/** 규칙 위반 코드. 화면은 META_ERROR_TEXT 로 한국어 문구를 보여준다. */
/** 요격기 제작 주문 한 건 */
export interface InterceptorOrder {
  id: number;
  hullType: string;
  days: number;
  daysLeft: number;
}

export type MetaError =
  | 'unknown_soldier'
  | 'not_enough_materials'
  | 'roster_full'
  | 'no_pending_ability'
  | 'invalid_ability'
  | 'unknown_item'
  | 'wrong_slot'
  | 'out_of_stock'
  /** 모두 벗기기: 창고로 돌릴 장비가 없다 (결정 67) */
  | 'nothing_equipped'
  | 'locked'
  | 'invalid_slot_index'
  | 'research_done'
  | 'queue_full'
  | 'already_queued'
  | 'not_queued'
  | 'class_restricted'
  /** 병과 선택 대기가 아니다 (신병이 아니거나 일병 경험치 전, 결정 37) */
  | 'no_class_choice'
  | 'invalid_target_priority'
  | 'invalid_class'
  | 'training_done'
  | 'squad_size_max'
  | 'rank_requirement'
  | 'unknown_mission'
  | 'mission_in_progress'
  | 'no_active_mission'
  | 'mission_mismatch'
  | 'report_mismatch'
  | 'invalid_squad'
  | 'soldier_unavailable'
  | 'no_facility'
  | 'base_blocked'
  | 'foundry_done'
  | 'not_enough_engineers'
  | 'unknown_contact'
  | 'unknown_interceptor'
  | 'interceptor_unavailable'
  | 'unknown_pilot'
  | 'perk_unavailable'
  | 'pilot_unavailable'
  | 'unknown_part'
  | 'squadron_limit'
  | 'hangar_full'
  | 'invalid_quantity'
  | 'unknown_region'
  | 'region_unavailable'
  | 'no_satellite'
  | 'satellite_capacity'
  /** 능력 재훈련: 전술 재훈련 과정을 이수하지 않았다 (결정 54) */
  | 'retrain_locked'
  /** 능력 재훈련: 비울 2~6계급 선택이 없다 */
  | 'nothing_to_retrain'
  | 'unknown_candidate'
  /** 입대 의사가 없는 시민 (결정 50: 강제로 영입하지 않는다) */
  | 'candidate_unwilling'
  /** 강화 작업 중인 대원 (강화 병사 09) */
  | 'soldier_enhancing'
  | 'enhance_job_missing'
  | 'unknown_gene'
  | 'gene_active'
  /** 기갑병은 유전자 강화·감응을 가질 수 없다 */
  | 'mech_exclusive'
  /** 이미 감응 재능이 확인된 대원 */
  | 'psi_gifted'
  | 'psi_slots_full'
  /** 지금 고를 수 있는 감응 능력이 아니다 */
  | 'invalid_psi_choice'
  /** 이미 기갑병이다 / 기갑병이 아니다 / 슈트나 기관포가 최고 단계다 */
  | 'mech_already'
  | 'not_mech'
  | 'mech_max'
  /** 기갑병은 병과 총·방어구·소형 장비를 끼지 않는다 */
  | 'mech_gear'
  /** 분대 배속 (16 문서) */
  | 'unknown_squad'
  | 'squad_limit'
  | 'squad_full'
  | 'squad_not_empty'
  | 'last_squad'
  | 'invalid_squad_name'
  | 'squad_name_taken'
  | 'invalid_emblem'
  | 'emblem_taken'
  /** 분대 특기와 분대장 (18 문서) */
  | 'invalid_specialty'
  | 'specialty_taken'
  | 'not_officer'
  | 'not_in_squad'
  /** 일반 모집은 한 번에 한 명 (결정 84) */
  | 'recruit_in_progress';

export type MetaResult<T extends object = object> = ({ ok: true; campaign: CampaignState } & T) | { ok: false; error: MetaError };

/** 기지 건설 행동 결과. 막히면 화면이 사유별 문구를 만들 수 있도록 shortages 를 함께 준다 */
export type BaseActionResult = { ok: true; campaign: CampaignState } | { ok: false; error: MetaError; shortages: BaseShortage[] };

export const META_ERROR_TEXT: Readonly<Record<MetaError, string>> = {
  unknown_soldier: '대원을 찾을 수 없습니다.',
  not_enough_materials: '자원이 부족합니다.',
  roster_full: '명단이 가득 찼습니다.',
  unknown_candidate: '구조한 사람을 찾을 수 없습니다.',
  candidate_unwilling: '입대를 원하지 않는 시민입니다.',
  no_pending_ability: '고를 능력이 없습니다.',
  invalid_ability: '이 계급에서 고를 수 없는 능력입니다.',
  unknown_item: '알 수 없는 장비입니다.',
  wrong_slot: '이 칸에 장착할 수 없는 장비입니다.',
  out_of_stock: '재고가 없습니다.',
  nothing_equipped: '창고로 돌릴 장비가 없습니다. 모두 기본 지급 장비입니다.',
  locked: '아직 연구하지 않았거나 조건을 갖추지 못했습니다.',
  invalid_slot_index: '없는 장비 칸입니다.',
  research_done: '이미 완료한 연구입니다.',
  queue_full: '연구 대기열이 가득 찼습니다.',
  already_queued: '이미 진행 중이거나 대기열에 있는 연구입니다.',
  not_queued: '대기열에 없는 연구입니다.',
  class_restricted: '이 병과는 장착할 수 없는 장비입니다.',
  no_class_choice: '병과를 고를 수 있는 대원이 아닙니다. 신병이 일병 경험치를 채우면 고를 수 있습니다.',
  invalid_class: '알 수 없는 병과입니다.',
  invalid_target_priority: '알 수 없는 표적 우선순위입니다.',
  training_done: '이미 이수한 훈련 과제입니다.',
  retrain_locked: '장교 훈련 시설에서 전술 재훈련 과정을 먼저 이수해야 합니다.',
  nothing_to_retrain: '비울 능력 선택이 없습니다 (2~6계급).',
  squad_size_max: '분대가 이미 최대 인원입니다.',
  rank_requirement: '필요한 계급의 대원이 없습니다.',
  unknown_mission: '미션을 찾을 수 없습니다.',
  mission_in_progress: '이미 출격 중인 작전이 있습니다.',
  no_active_mission: '출격 중인 작전이 없습니다.',
  mission_mismatch: '출격한 작전과 결과 보고가 다릅니다.',
  report_mismatch: '결과 보고의 대원이 출격 분대와 다릅니다.',
  invalid_squad: '분대 구성이 올바르지 않습니다.',
  soldier_unavailable: '출격할 수 없는 대원이 있습니다.',
  no_facility: '필요한 시설이 없습니다.',
  base_blocked: '기지 건설 조건을 갖추지 못했습니다.',
  foundry_done: '이미 마친 개량 과제입니다.',
  not_enough_engineers: '기술자가 부족합니다.',
  unknown_contact: '요격할 수 있는 비행체가 아닙니다.',
  unknown_interceptor: '요격기를 찾을 수 없습니다.',
  interceptor_unavailable: '정비 중인 요격기입니다.',
  unknown_pilot: '파일럿을 찾을 수 없습니다.',
  perk_unavailable: '지금은 고를 수 없는 특기입니다.',
  pilot_unavailable: '출격할 수 있는 조종사가 없습니다 (배치 없음·휴식·부상).',
  hangar_full: '격납고에 자리가 없습니다 (주문 중인 기체 포함).',
  squadron_limit: '지금 편대에 넣을 수 있는 기체 수를 넘었거나 같은 기체를 두 번 골랐습니다.',
  unknown_part: '쓸 수 없는 부품입니다 (연구 미완료·알 수 없음·장착 불가).',
  invalid_quantity: '수량이 올바르지 않습니다.',
  unknown_region: '알 수 없는 협약 지역입니다.',
  region_unavailable: '위성을 올릴 수 없는 지역입니다 (이탈 또는 이미 위성 있음).',
  no_satellite: '위성 재고가 없습니다.',
  satellite_capacity: '위성 관제 용량이 부족합니다.',
  soldier_enhancing: '강화 작업을 받는 중인 대원입니다.',
  enhance_job_missing: '진행 중인 강화 작업이 없습니다.',
  unknown_gene: '알 수 없는 유전자 강화입니다.',
  gene_active: '이미 가진 유전자 강화입니다.',
  mech_exclusive: '기갑병은 유전자 강화와 감응을 받을 수 없습니다.',
  psi_gifted: '이미 감응 재능이 확인된 대원입니다.',
  psi_slots_full: '감응 시험실에 빈자리가 없습니다.',
  invalid_psi_choice: '지금 고를 수 있는 감응 능력이 아닙니다.',
  mech_already: '이미 기갑병입니다.',
  not_mech: '기갑병이 아닌 대원입니다.',
  mech_max: '이미 가장 높은 단계입니다.',
  mech_gear: '기갑병은 전용 슈트와 회전식 기관포만 씁니다. 정비소의 기갑 작업대에서 올립니다.',
  unknown_squad: '분대를 찾을 수 없습니다.',
  squad_limit: `분대는 ${SQUAD_ROSTER.maxSquads}개까지 만들 수 있습니다.`,
  squad_full: `분대 정원 ${SQUAD_ROSTER.capacity}명이 가득 찼습니다.`,
  squad_not_empty: '대원이 남아 있는 분대는 해체할 수 없습니다.',
  last_squad: '마지막 분대는 해체할 수 없습니다.',
  invalid_squad_name: `분대 이름은 1~${SQUAD_ROSTER.nameMax}자로 지어야 합니다.`,
  squad_name_taken: '다른 분대가 이미 쓰는 이름입니다.',
  invalid_emblem: '알 수 없는 분대 표식입니다.',
  emblem_taken: '다른 분대가 이미 쓰는 표식입니다.',
  invalid_specialty: '알 수 없는 분대 특기입니다.',
  specialty_taken: '다른 분대가 이미 맡은 특기입니다.',
  not_officer: '분대장은 소위 이상의 장교만 맡을 수 있습니다.',
  not_in_squad: '이 분대에 속한 대원이 아닙니다.',
  recruit_in_progress: '모집은 한 번에 한 명만 진행할 수 있습니다.',
};

/** 진급 알림 (디브리핑용) */
export interface PromotionNotice {
  soldierId: string;
  fromRank: RankIndex;
  toRank: RankIndex;
  /** statGains.aim 과 같다 (진급 알림의 조준 상승분) */
  aimGain: number;
  /** 진급으로 오른 능력치 합계 (첫 진급이면 병과 특성 포함) */
  statGains: { aim: number; maxHp: number; will: number; mobility: number };
  /** 일병 진급 때 고른 병과 (chooseClass, 결정 37) */
  assignedClass?: ClassId;
  /** 자동으로 얻은 고정 능력 (일병 기본 능력, 소령 최종 능력) */
  grantedAbilities: string[];
  /** 병장 진급으로 붙은 별명 */
  nickname?: string;
}

/** applyMissionReport 가 함께 돌려주는 디브리핑 요약 */
export interface MissionDebrief {
  missionId: string;
  title: string;
  outcome: MissionReport['outcome'];
  /** 대원별 얻은 경험치 (생존자만) */
  xpGained: Record<string, number>;
  promotions: PromotionNotice[];
  /** 이번 작전으로 일병 경험치에 닿아 병과 선택을 기다리게 된 신병 (결정 37, 병영에서 chooseClass) */
  classChoiceReady?: string[];
  /** 이번 작전으로 감응 단계가 오른 대원 (강화 병사 09 6절, 병영에서 choosePsiAbility) */
  psiLevelUps?: string[];
  /** 이번 작전의 전사자 */
  kia: MemorialEntry[];
  /** 부상으로 귀환한 대원과 회복까지 남은 작전 수 */
  wounded: { soldierId: string; missions: number }[];
  /** 출격한 분대와 혜택 여부 (16 문서) */
  squad: SquadBenefit;
  /** 이번 작전으로 늘어난 누적 점수와 레벨 (18 문서 3절). 점수를 받은 분대가 없으면 없다 */
  squadGrowth?: SquadGrowth;
  /** 이번에 회복한 대원 */
  recovered: string[];
  /** 기지에 들어온 자원 합계 (성공 보상 + 수거 자원) */
  materials: Partial<Record<MaterialId, number>>;
  /** 잃은 장비 (전사자 장착분). 기본 지급 장비는 포함하지 않는다. */
  lostItems: string[];
  /** 들어온 연구 재료 (ItemKey → 수량): 확장 재료, 유해, 포로, 노획 무기, 스토리 노획물 */
  loot: Record<string, number>;
  /** 받은 장비 재고 (생포 보너스 등, 장비 ID → 수량) */
  items: Record<string, number>;
  /** 격리 수용실이 없거나 가득 차서 유해로 바뀐 포로 (적 ID) */
  captivesConverted: string[];
  /** 이번 작전 기간(DAYS_PER_MISSION 일)에 끝난 연구 */
  researchCompleted: ResearchId[];
  /** 같은 기간 기지 굴착·건설 사건 (완공 등) */
  baseEvents: BaseEvent[];
  /** 같은 기간 끝난 개량 공방 과제 */
  foundryCompleted: string[];
  /** 같은 기간 끝난 강화 작업 */
  enhanceCompleted: EnhanceJob[];
  /** 같은 기간 일반 모집으로 도착한 신병 */
  recruitsArrived: SoldierRecord[];
  /** 같은 기간 새로 탐지된 비행체 */
  newContacts: UfoContactState[];
  /** 구조 작전 결과 (일반 구조 작전만): 현장 인원, 후보가 된 사람 */
  rescue?: { total: number; lost: number; candidates: RescueCandidate[]; };
  /** 같은 기간·작전 결과로 생긴 전략층 사건 (공포 이탈·월간 보고·새 납치 등) */
  strategyEvents: StrategyEvent[];
  /** 이 작전에 나가느라 포기한 곳과 그때 오른 공포 (결정 74). 없으면 빈 배열 */
  leftBehind: LeftBehind[];
  /** 단일 위협도 호환 값의 변화 (공포 체계에서 다시 계산한 값의 차) */
  threatDelta: number;
  storyAdvanced: boolean;
  campaignComplete: boolean;
}
