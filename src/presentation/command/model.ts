// 지휘소(지구 상황판) 화면이 읽는 표시용 상태(뷰 모델)와 순수 함수. DOM 을 쓰지 않아 단위 테스트할 수 있다.
// 기준: docs/design/04-strategy-layer.md 7.7절 "지휘소 화면 데이터(뷰 모델)" [제안]. 타입 이름과 필드는 7.7을 그대로 따른다.
// 7.7에 없는 것은 "확장"으로 표시하고 모두 선택 필드로 둔다(메타 변환 함수가 채우지 않아도 화면이 동작한다).
// 전략층 공통 계약(8.3)에 아직 없는 ID·종류 타입은 여기서 정의한다. 계약에 생기면 그쪽에서 가져온다(UfoClass·AirContact 는 이미 squad/contract).
// 수치·명칭은 모두 [잠정]이다.
import type { WingSeatView } from '../hangar/model';
import type { SpeakerId } from '../../content/commandLines';
import type { AirContact, MissionKind, UfoClass } from '../../squad/contract';
import type { MissionIntelView } from '../base/missionIntel';
import type { ProgressView } from '../progress/model';

/** 1일 = 24시간, 1개월 = 30일 (04 문서 0.5) */
export const HOURS_PER_DAY = 24;
export const DAYS_PER_MONTH = 30;
export const HOURS_PER_MONTH = HOURS_PER_DAY * DAYS_PER_MONTH;

/** 감시 진행 속도: 실시간 1초에 흐르는 게임 시간. 기본(가운데)은 7.7의 6시간 [잠정] */
export const SCAN_SPEEDS = [2, 6, 24] as const;
export type ScanSpeedIndex = 0 | 1 | 2;

// ---------- 8.3 계약 제안의 타입 (계약 파일이 생기면 교체) ----------
export type AreaId = string;
export type RegionId = string;
/** 캠페인 시각: 1개월 차 1일 0시부터 센 누적 시간 */
export type CampaignHour = number;
/**
 * 미션 출처. 7.7의 7종 + 결정 49 확장: 'general'(지역 없는 일반 작전), 'rescue'(구조, 결정 50), 'supply'(자원 수급, 결정 51).
 * 구조·자원 미션은 다른 세션이 만드는 중이라 표시만 준비해 둔다. 'debris' = 공중에서 폭파한 비행체의 잔해 지대, 'grounded' = 격추했지만 온전하게 내려앉은 비행체.
 */
export type MissionOrigin = 'story' | 'abduction' | 'terror' | 'crash' | 'debris' | 'grounded' | 'landed' | 'council' | 'alienBase' | 'general' | 'rescue' | 'supply';
export type { UfoClass };
export type PanicLevel = 0 | 1 | 2 | 3 | 4 | 5;
export const PANIC_MAX = 5;

// ---------- 7.7 뷰 모델 ----------

/** 지휘소(지구 상황판) 화면이 읽는 표시용 상태 */
export interface CommandViewModel {
  clock: {
    hour: CampaignHour;
    month: number;
    dayOfMonth: number;
    /** 예: "3개월 차 12일 14:00" */
    label: string;
    /** 월간 협약 보고까지 남은 시간 */
    hoursToReport: number;
  };
  /** 감시 진행 중인가 (사건 카드가 뜨면 false 로 멈춘다) */
  running: boolean;
  funds: number;
  scientists: number;
  engineers: number;
  satellites: { active: number; launching: number; capacity: number; inStock: number };
  /** 이탈 지역 수 / 패배 기준 (3.3: 7) */
  regionsLeft: number;
  regionsLeftLimit: number;
  alienStage: number;
  areas: AreaView[];
  regions: RegionView[];
  contacts: ContactView[];
  missions: MissionPinView[];
  /** 지금 띄울 사건 카드 (맨 앞이 현재 카드). 비어 있으면 감시 진행 가능 */
  alerts: AlertView[];
  /** 시간을 멈추지 않는 소식 (새것부터, 결정 74). 잠깐 떠오르고 왼쪽 '소식'에 남는다 */
  news?: NewsView[];
  /** 왼쪽 대기열: 진행 중인 작업과 예정된 완료·도착 (남은 시간 순, 멈춘 것은 뒤에) */
  scheduled: ScheduledView[];
  /** 진행 상황 (결정 118): 진행 중인 일·놀고 있는 자리·막 끝난 일. 지구본의 진행 띠가 쓴다 */
  progress?: ProgressView;
  /** 왼쪽 '본부' 칸: 본부 알림·다음에 할 일·위기 (결정 93) */
  hq?: HqView;

  // ---- 확장 (7.7 밖, 선택) ----
  /** 조직명 [잠정, 04 문서 9절 결정 5] */
  orgName?: string;
  baseName?: string;
  /** 본부 지역 (지도 표장, 처음 선택 지역) */
  hqRegionId?: RegionId;
  /** 외계 진척 단계 최댓값 (눈금 수) */
  alienStageMax?: number;
  /** 기지 시설 바로가기와 상태 꼬리표. 없으면 기본 목록 */
  shortcuts?: ShortcutView[];
  /** 월간 보고 상세 (monthlyReport 카드에 서류로 보여 준다) */
  report?: MonthlyReportView | null;
  /** 편대 자리 (wingSlotOpen 카드의 그림) */
  wingSeats?: readonly WingSeatView[];
}

export interface AreaView {
  id: AreaId;
  name: string;
  bonusName: string;
  bonusDesc: string;
  covered: number;
  total: number;
  bonusActive: boolean;
  startArea: boolean;
}

export type SatelliteState = 'none' | 'launching' | 'active';

export interface RegionView {
  id: RegionId;
  name: string;
  area: AreaId;
  panic: PanicLevel;
  satellite: SatelliteState;
  left: boolean;
  /** 방치 표시: 월말 이탈 확률이 100%다. 한 달 상한과 위성은 따로 본다 (meta/strategy/report.ts) */
  neglected: boolean;
  /** 위성이 있을 때 받는 월 지원금 */
  funding: number;
  /** 지도 위치: 0~1 정규화 좌표 (평면 도법). 변환은 geo.ts lonLatToMap 참고 */
  mapX: number;
  mapY: number;
}

export type UfoPurpose = 'scout' | 'land' | 'huntSatellite' | 'story';

export interface ContactView {
  id: string;
  ufoClass: UfoClass;
  /** 예: "대형 정찰선" */
  ufoName: string;
  regionId: RegionId;
  purpose: UfoPurpose;
  /** 접촉 종료까지 */
  hoursLeft: number;
  /** 재교전 시 남은 HP 비율 */
  bossHpFrac: number;
  /** 그 권역 격납고에 출격 가능한 요격기가 있는가 */
  interceptable: boolean;
  /** 진행 방향(라디안), 꼬리 그리기용 */
  heading: number;
  /** 이 급의 비행체와 마주친 적이 있는가. 없으면 그림은 검은 윤곽만 보인다 (모르는 것을 그림이 먼저 알려 주지 않는다) */
  identified?: boolean;
}

export interface MissionPinView {
  id: string;
  origin: MissionOrigin;
  kind: MissionKind;
  title: string;
  regionId: RegionId;
  /** null = 시한 없음 (스토리) */
  hoursLeft: number | null;
  /** 예: ["과학자 +3", "합금 20"] */
  rewardsText: string[];
  /** 납치 3곳 묶음 ID. 같은 묶음 중 하나만 고를 수 있다 */
  groupId?: string;
  /** 대응하지 않을 때의 공포 변화 미리보기 (3.3) */
  panicIfIgnored: Partial<Record<RegionId, number>>;
  // ---- 확장 (결정 49 브리핑, 선택) ----
  /** 작전 현장 이름 (예: "도시 외곽") */
  site?: string;
  /** 위험도 1~3 */
  difficulty?: 1 | 2 | 3;
  /** 스토리 장 번호 (1~7) */
  chapter?: number;
  /** 브리핑에 덧붙일 줄 (관문 조건 등) */
  notes?: string[];
  /** 재료별 예상 획득과 지금 모자란 재료를 채우는지 (결정 51). 있으면 브리핑 보상 칸이 rewardsText 대신 이것과 staffText 를 쓴다 */
  gains?: MissionGainView[];
  /** 인력 보상 문구 (예: "과학자 +2") */
  staffText?: string;
  /** 예상되는 적·보상 재료 그림·현지 시각 (작전실과 같은 정보). 있으면 브리핑에 그림으로 보인다 */
  intel?: MissionIntelView;
}

/** 브리핑 보상 한 줄: 재료 이름·양, 모자란가·받으면 막힌 것이 열리는가·스토리 관문인가 */
export interface MissionGainView {
  name: string;
  amount: number;
  short: boolean;
  unlocks: boolean;
  story: boolean;
}

export type CommandAlertType =
  | 'ufoDetected'
  | 'ufoLanded'
  /** 격추한 비행체가 추락했다 (추락지 회수 작전) */
  | 'crashSite'
  /** 격추한 비행체가 공중에서 폭파했다 (잔해 회수 작전) */
  | 'debrisSite'
  /** 격추한 비행체가 불시착했다 (강습 작전) */
  | 'landingSite'
  | 'abduction'
  | 'terror'
  | 'councilMission'
  | 'storyMission'
  | 'resourceMission'
  | 'rescueMission'
  | 'missionLost'
  /** 다녀온 작전과 고르지 않은 곳의 결과 (결정 74) */
  | 'missionAftermath'
  /** 스토리 작전 뒤의 상황 글 (결정 74) */
  | 'storyBrief'
  /** 월말 평가 전 이탈 위험 경고 (결정 74) */
  | 'panicWarning'
  /** 선택을 묻는 상황 사건과 그 결과 (결정 74) */
  | 'incident'
  | 'incidentResult'
  | 'councilRequest'
  | 'researchDone'
  | 'manufactureDone'
  /** 유전자 시술·기갑 개조·감응 시험이 끝남 (강화 병사 09) */
  | 'enhanceDone'
  /** 일반 모집 신병 도착 (결정 84) */
  | 'recruitArrived'
  /** 편대 자리가 하나 더 열렸다 (19 문서 8절) */
  | 'wingSlotOpen'
  | 'facilityDone'
  | 'excavationDone'
  /** 같이 끝난 기지 일을 한 장으로 묶은 보고 (결정 74) */
  | 'baseReport'
  | 'satelliteOnline'
  | 'satelliteLost'
  | 'interceptorReady'
  | 'interceptorArrived'
  | 'recruitsArrived'
  | 'woundHealed'
  | 'monthlyReport'
  | 'regionLeft'
  | 'campaignLost';

export type CommandActionId =
  | 'openIntercept'
  | 'openAbduction'
  | 'openMission'
  | 'openResearch'
  | 'openEngineering'
  | 'openHangar'
  | 'openBarracks'
  | 'openBase'
  | 'openReport'
  /** 카드에서 고른 작전의 출격 준비로 (targetId = missionId, 결정 74) */
  | 'launchMission'
  /** 카드에서 바로 다음 연구를 시작 (targetId = 연구 ID, 결정 74) */
  | 'startResearch'
  /** 상황 사건의 선택 (targetId = 선택지 ID, 결정 74) */
  | 'chooseIncident'
  | 'dismiss';

/** 카드에 그리는 지역 공포 변화 한 줄 (결정 74) */
export interface PanicShiftView {
  regionId: RegionId;
  name: string;
  before: PanicLevel;
  after: PanicLevel;
  /** 이 변화로(또는 이미) 협약을 떠났다 */
  left?: boolean;
}

/** 카드 안의 소식 한 덩이: 글 + 공포 변화 (결정 74) */
export interface AlertNewsView {
  tone: 'good' | 'bad' | 'note';
  text: string;
  shifts: PanicShiftView[];
}

/** 시간을 멈추지 않는 소식 한 건 (결정 74) */
export interface NewsView {
  id: string;
  type: CommandAlertType;
  title: string;
  text: string;
  /** 들어온 시각 글. 예: "4일 12:00" */
  when: string;
  regionId?: RegionId;
  actionId?: CommandActionId;
  /** 이 소식을 전한 기지 사람 (알림에 얼굴을 보인다) */
  speaker?: SpeakerId;
}

/** 카드에서 바로 고를 수 있는 다음 일 (연구 등) */
export interface AlertPickView {
  actionId: CommandActionId;
  targetId: string;
  label: string;
  note: string;
}

/** 카드 아래 버튼. hint = 고르면 생기는 일(대가), targetId = 고른 대상 */
export interface AlertActionView {
  id: CommandActionId;
  label: string;
  hint?: string;
  tone?: 'good' | 'bad';
  targetId?: string;
  disabled?: boolean;
}

export interface AlertView {
  id: string;
  type: CommandAlertType;
  title: string;
  /** 2~3줄 */
  body: string[];
  /** 있으면 지도에서 그 지역을 강조 */
  regionId?: RegionId;
  /** 맨 앞 행동이 기본(Enter) 행동이다 */
  actions: AlertActionView[];
  // ---- 확장 ----
  /** 행동 대상: openIntercept 면 contactId, openAbduction 이면 groupId, openMission 이면 missionId, researchDone 이면 연구 ID(그림·보고서) */
  targetId?: string;
  /** 여러 지역이 걸린 사건: 걸린 지역 모두 (맨 앞 = regionId, 결정 74) */
  regionIds?: RegionId[];
  /** 공중전 결과 카드: 지구본이 격추·이탈·귀환을 먼저 짧게 보여 준다 (결정 88) */
  airOutcome?: 'shotDown' | 'escaped' | 'aborted' | 'lost';
  /** 기지 사람의 한마디 (직책 + 말, 결정 74) */
  voice?: { who: string; line: string; id?: SpeakerId };
  /** 카드 머리의 장면 그림 열쇠 (eventArt.ts): 상황 사건 id, 이야기 브리핑은 `story-<장>`. 그림이 없으면 글만 보인다 */
  art?: string;
  /** 이미 끝났거나 놓친 작전의 현장 그림 (작전 id). 목록에서 사라진 작전이라 targetId 와 따로 둔다 */
  sceneId?: string;
  /** 머리 오른쪽의 작은 그림: `item:<품목>`, `facility:<시설>`, `soldier:<대원 id>` */
  pics?: string[];
  /** 소식과 공포 변화 (결정 74) */
  news?: AlertNewsView[];
  /** 짧은 꼬리표 목록 (열린 것 등) */
  tags?: { title: string; items: string[] };
  /** 묶은 보고의 줄 (baseReport) */
  lines?: { title: string; text: string }[];
  /** 결정할 것이 없어 시간을 멈추지 않아도 되는 보고 (소유자가 소식으로 돌린다) */
  quiet?: boolean;
  /** 월말 평가에서 떠난 지역 (월말 평가 카드에 합친다) */
  monthEnd?: boolean;
  /** 카드에서 바로 고르는 다음 일. 화면을 그릴 때의 상태로 채운다 */
  picks?: AlertPickView[];
  /** 지금 상태 한 줄 (예: 진행 중인 연구). 화면을 그릴 때 채운다 */
  status?: string;
}

export type ScheduledKind = 'research' | 'manufacture' | 'facility' | 'excavation' | 'satellite' | 'transfer' | 'repair' | 'recruit' | 'report';

export interface ScheduledView {
  id: string;
  kind: ScheduledKind;
  label: string;
  /** 남은 시간. null = 아직 시작하지 않았거나 멈춰 있다 (note 가 이유를 적는다) */
  hoursLeft: number | null;
  /** 진행률 0~1 (연구·개량·공사·제작) */
  frac?: number;
  /** 덧붙이는 말. 예: "대기", "대기열 2" */
  note?: string;
  /** 누르면 열 시설 */
  go?: ShortcutId;
}

/** '본부' 칸의 한 줄. go 가 있으면 그 시설, regionId 가 있으면 그 지역으로 간다 */
export interface HqItemView {
  id: string;
  text: string;
  detail?: string;
  tone?: 'risk' | 'caution';
  /** 부족 자원 (결정 51) */
  shortage?: boolean;
  go?: ShortcutId;
  regionId?: RegionId;
}

/** 지구본 '본부' 칸 (결정 93). 예전 지휘실 첫 화면의 요약 */
export interface HqView {
  notices: string[];
  /** 방금 끝난 연구. 누르면 연구실에서 보고서를 연다 */
  finished: { id: string; name: string }[];
  todos: HqItemView[];
  alerts: HqItemView[];
}

// ---------- 확장 타입 ----------

export type ShortcutId = 'build' | 'ops' | 'barracks' | 'engineering' | 'lab' | 'training' | 'hangar' | 'squads';

export interface ShortcutView {
  id: ShortcutId;
  label: string;
  /** 짧은 상태 꼬리표 (예: "진급 2") */
  note?: string;
  /** 확인할 일이 있으면 강조 */
  alert?: boolean;
  disabled?: boolean;
}

/** 순서 = 숫자 키 1~8. 시설 화면의 왼쪽 메뉴와 같은 번호다 (결정 93) */
export const DEFAULT_SHORTCUTS: readonly ShortcutView[] = [
  { id: 'build', label: '기지 건설' },
  { id: 'ops', label: '작전실' },
  { id: 'barracks', label: '병영' },
  { id: 'engineering', label: '정비소' },
  { id: 'lab', label: '연구실' },
  { id: 'training', label: '장교 훈련소' },
  { id: 'hangar', label: '격납고' },
  { id: 'squads', label: '분대' },
];

export interface MonthlyReportRow {
  regionId: RegionId;
  panicBefore: PanicLevel;
  panicAfter: PanicLevel;
  /** 이번 달 들어온 지원금 (위성 없으면 0) */
  funding: number;
  satellite: boolean;
  /** 이번 보고에서 이탈 */
  left: boolean;
}

export type ReportGrade = 'A' | 'B' | 'C' | 'D' | 'F';

/** 월간 협약 보고 상세 (3.5, 7.6). 8.3 MonthlyReport 를 표로 보여 주기 위한 화면용 모양 */
export interface MonthlyReportView {
  month: number;
  grade: ReportGrade;
  baseFunding: number;
  upkeep: number;
  scientistsGained: number;
  engineersGained: number;
  rows: MonthlyReportRow[];
  /** 다음 달 경고 (공포 4 이상 지역 등) */
  warnings: string[];
  /** 그달의 일 (결정 74): 잘한 일, 평가를 깎은 일, 평가와 무관한 일 */
  deeds?: { tone: 'good' | 'bad' | 'note'; label: string; count: number }[];
  /** 협약 연락관의 말 */
  comment?: string;
}

/** 브리핑 대상: 작전 핀 또는 비행체 신호 */
export interface CommandFocus {
  type: 'mission' | 'contact';
  id: string;
}

/** 작전 목록 거르개: 전체 / 스토리 / 그 밖(랜덤) */
export type MissionFilter = 'all' | 'story' | 'other';

/** 왼쪽 목록 탭 */
export type ListTab = 'hq' | 'ops' | 'queue' | 'news';

/** 화면 선택 상태 (캠페인 상태가 아니다) */
export interface CommandUiState {
  speed: ScanSpeedIndex;
  selectedRegionId: RegionId | null;
  /** 열린 브리핑 (없으면 지역 상세) */
  focus: CommandFocus | null;
  filter: MissionFilter;
  listTab: ListTab;
  /** '소식' 목록에서 마지막으로 본 소식 ID (안 읽은 수를 센다) */
  readNewsId?: string;
}

/** 아직 '소식' 목록에서 보지 않은 소식 수 */
export function unreadNews(vm: CommandViewModel, ui: CommandUiState): number {
  const news = vm.news ?? [];
  const i = news.findIndex((n) => n.id === ui.readNewsId);
  return i < 0 ? news.length : i;
}

/** '본부' 칸에 보일 것의 수 */
export function hqCount(vm: CommandViewModel): number {
  const h = vm.hq;
  return h ? h.notices.length + h.finished.length + h.todos.length + h.alerts.length : 0;
}

export function initialCommandUi(vm: CommandViewModel): CommandUiState {
  return { speed: 1, selectedRegionId: vm.hqRegionId ?? vm.regions[0]?.id ?? null, focus: null, filter: 'all', listTab: hqCount(vm) > 0 ? 'hq' : 'ops' };
}

/** 브리핑 대상이 아직 있는가 (작전이 끝나거나 접촉이 사라지면 닫는다) */
export function focusAlive(vm: CommandViewModel, f: CommandFocus | null): boolean {
  if (!f) return false;
  return f.type === 'mission' ? vm.missions.some((m) => m.id === f.id) : vm.contacts.some((c) => c.id === f.id);
}

// ---------- 시계 ----------

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 누적 시각 → 7.7 clock 값 (메타 변환 함수와 목업이 같이 쓴다) */
export function makeClock(hour: CampaignHour): CommandViewModel['clock'] {
  const totalMin = Math.max(0, Math.floor(hour * 60 + 1e-6));
  const h = Math.floor(totalMin / 60);
  const month = Math.floor(h / HOURS_PER_MONTH) + 1;
  const dayOfMonth = Math.floor((h % HOURS_PER_MONTH) / HOURS_PER_DAY) + 1;
  const hh = h % HOURS_PER_DAY;
  const mm = totalMin % 60;
  return {
    hour,
    month,
    dayOfMonth,
    label: `${month}개월 차 ${dayOfMonth}일 ${pad2(hh)}:${pad2(mm)}`,
    hoursToReport: HOURS_PER_MONTH - (Math.max(0, hour) % HOURS_PER_MONTH),
  };
}

/** 예: "14:00" */
export function timeOfDay(hour: CampaignHour): string {
  const totalMin = Math.max(0, Math.floor(hour * 60 + 1e-6));
  return `${pad2(Math.floor(totalMin / 60) % HOURS_PER_DAY)}:${pad2(totalMin % 60)}`;
}

/** 예: "침공 3개월 차 · 12일" */
export function dateText(clock: CommandViewModel['clock']): string {
  return `침공 ${clock.month}개월 차 · ${clock.dayOfMonth}일`;
}

/** 이번 달 진행률 0~1 */
export function monthProgress(clock: CommandViewModel['clock']): number {
  return Math.min(1, Math.max(0, 1 - clock.hoursToReport / HOURS_PER_MONTH));
}

/** 남은 시간 표시. 예: "2일 5시간", "7시간", "1시간 안" */
export function formatRemaining(hours: number): string {
  if (hours <= 0) return '시한 초과';
  if (hours < 1) return '1시간 안';
  const h = Math.ceil(hours - 1e-6);
  const d = Math.floor(h / HOURS_PER_DAY);
  const r = h % HOURS_PER_DAY;
  if (d === 0) return `${r}시간`;
  return r === 0 ? `${d}일` : `${d}일 ${r}시간`;
}

/** 이 시간 이하면 남은 시간을 경고색으로 */
export const URGENT_HOURS = 6;

/**
 * 화면 구조 열쇠: 시각과 남은 시간만 다른 뷰 모델은 같은 열쇠를 낸다.
 * 같으면 전체를 다시 그리지 않고 글자만 고친다(매 프레임 update 가 와도 가볍게).
 */
export function structureKey(vm: CommandViewModel): string {
  return JSON.stringify({
    ...vm,
    clock: null,
    contacts: vm.contacts.map((c) => ({ ...c, hoursLeft: 0 })),
    missions: vm.missions.map((m) => ({ ...m, hoursLeft: m.hoursLeft === null ? null : 0 })),
    scheduled: vm.scheduled.map((s) => ({ ...s, hoursLeft: s.hoursLeft === null ? null : 0 })),
    progress: vm.progress && { ...vm.progress, items: vm.progress.items.map((i) => ({ ...i, hoursLeft: i.hoursLeft === null ? null : 0 })) },
  });
}

// ---------- 지역·권역 ----------

export function regionById(vm: CommandViewModel, id: RegionId | null | undefined): RegionView | null {
  return (id && vm.regions.find((r) => r.id === id)) || null;
}

export function areaById(vm: CommandViewModel, id: AreaId): AreaView | null {
  return vm.areas.find((a) => a.id === id) ?? null;
}

export function regionsOfArea(vm: CommandViewModel, areaId: AreaId): RegionView[] {
  return vm.regions.filter((r) => r.area === areaId);
}

/** 전 지구 평균 공포 (이탈 지역 제외) */
export function averagePanic(vm: CommandViewModel): number {
  const rs = vm.regions.filter((r) => !r.left);
  return rs.length === 0 ? 0 : rs.reduce((s, r) => s + r.panic, 0) / rs.length;
}

/** 공포 단계 이름 [잠정] */
export function panicLabel(p: PanicLevel): string {
  return ['평온', '안정', '불안', '동요', '공황', '붕괴 직전'][p];
}

export function clampPanic(n: number): PanicLevel {
  return Math.max(0, Math.min(PANIC_MAX, Math.round(n))) as PanicLevel;
}

/** 이 지역에 위성을 올릴 수 있는가 (재고·용량·상태) */
export function canLaunchSatellite(vm: CommandViewModel, r: RegionView | null): boolean {
  if (!r || r.left || r.satellite !== 'none') return false;
  const s = vm.satellites;
  return s.inStock > 0 && s.active + s.launching < s.capacity;
}

/** 위성 발사가 막힌 이유 (가능하면 null) */
export function satelliteBlockReason(vm: CommandViewModel, r: RegionView | null): string | null {
  if (!r) return '지역을 고르세요';
  if (r.left) return '협약 이탈 지역';
  if (r.satellite !== 'none') return r.satellite === 'active' ? '이미 위성 가동 중' : '궤도 진입 중';
  if (vm.satellites.inStock <= 0) return '위성 재고 없음 — 정비소에서 제작';
  if (vm.satellites.active + vm.satellites.launching >= vm.satellites.capacity) return '관제 용량 부족 — 위성 관제소 건설';
  return null;
}

/** 공포 변화 미리보기 문구. 예: {a: 2, b: 1} → "남미 동부 +2, 남미 북부 +1" */
export function panicPreviewText(vm: CommandViewModel, p: Partial<Record<RegionId, number>>): string {
  return Object.entries(p)
    .filter(([, d]) => d !== undefined && d !== 0)
    .map(([id, d]) => `${regionById(vm, id)?.name ?? id} ${d! > 0 ? '+' : ''}${d}`)
    .join(', ');
}

// ---------- 표시 이름 ----------

export const ORIGIN_NAMES: Record<MissionOrigin, string> = {
  general: '일반 작전',
  rescue: '구조 작전',
  supply: '자원 수급',
  story: '스토리 작전',
  abduction: '납치',
  terror: '테러',
  crash: '추락지 회수',
  debris: '잔해 회수',
  grounded: '불시착 강습',
  landed: '착륙지 강습',
  council: '협약 특수 임무',
  alienBase: '외계 거점',
};

export const PURPOSE_NAMES: Record<UfoPurpose, string> = {
  scout: '정찰',
  land: '착륙 시도',
  huntSatellite: '위성 사냥',
  story: '특수 비행',
};

export const SCHEDULED_KIND_NAMES: Record<ScheduledKind, string> = {
  research: '연구',
  manufacture: '제작',
  facility: '시설',
  excavation: '굴착',
  satellite: '위성',
  transfer: '이전',
  repair: '수리',
  recruit: '인력',
  report: '보고',
};

/**
 * 요격 출격(act 'openIntercept', AlertView.targetId = contactId) → 공중전 계약 AirLaunch.contact.
 * 통합 측은 이 값에 출격 기체·외계 진척 단계·시드를 붙여 AirLaunch 를 만들고 공중전 런(startAirRun)을 시작한다.
 */
export function airContactOf(vm: CommandViewModel, contactId: string | undefined): AirContact | null {
  const c = vm.contacts.find((x) => x.id === contactId);
  return c ? { id: c.id, ufoClass: c.ufoClass, bossHpFrac: c.bossHpFrac } : null;
}

// ---------- 작전 종류 표시 (결정 49: 모양 + 색으로 구분) ----------

/** 지도·목록의 작전 분류 */
export type MissionCategory = 'story' | 'general' | 'ufo' | 'crash' | 'debris' | 'grounded' | 'rescue' | 'supply';

/** 분류별 표시: 이름, 핀 모양, 한 글자 표식. 색은 CSS(.cat-<분류>) */
export const CATEGORY_META: Record<MissionCategory, { label: string; shape: 'star' | 'circle' | 'diamond' | 'triangle' | 'shard' | 'hull' | 'cross' | 'square'; glyph: string }> = {
  story: { label: '스토리', shape: 'star', glyph: '★' },
  general: { label: '일반', shape: 'circle', glyph: '!' },
  ufo: { label: '비행체', shape: 'diamond', glyph: '◆' },
  crash: { label: '추락지', shape: 'triangle', glyph: '▲' },
  debris: { label: '잔해', shape: 'shard', glyph: '◣' },
  grounded: { label: '불시착', shape: 'hull', glyph: '⬢' },
  rescue: { label: '구조', shape: 'cross', glyph: '+' },
  supply: { label: '자원', shape: 'square', glyph: '■' },
};

/** 범례 순서 */
export const CATEGORY_ORDER: readonly MissionCategory[] = ['story', 'general', 'ufo', 'crash', 'debris', 'grounded', 'rescue', 'supply'];

/** 작전 핀 → 분류. 스토리가 먼저다(4장 구조 작전도 스토리) */
export function missionCategory(p: Pick<MissionPinView, 'origin' | 'kind'>): MissionCategory {
  if (p.origin === 'story') return 'story';
  if (p.origin === 'crash' || p.origin === 'landed') return 'crash';
  if (p.origin === 'debris' || p.origin === 'grounded') return p.origin;
  if (p.origin === 'rescue' || p.kind === 'rescue') return 'rescue';
  if (p.origin === 'supply') return 'supply';
  return 'general';
}

/** 목표 문구 [잠정] */
export const KIND_OBJECTIVES: Record<MissionKind, string> = {
  recover: '회수 — 현장의 물자를 확보하고 수송기로 후송',
  rescue: '구조 — 민간인을 찾아 수송기까지 호위',
  destroy: '파괴 — 표적 시설을 무력화',
  capture: '포획 — 표적 개체를 생포',
  eliminate: '섬멸 — 현장의 적을 소탕',
  defend: '방어 — 정해진 시간 동안 거점을 지킨다',
  defuse: '확산 저지 — 전원 장치를 끄고 확산기 본체를 멈춘다',
  escort: '호송 — 차량을 도착 지점까지 지킨다',
  raid: '비행체 돌입 — 조종실의 지휘 개체를 쓰러뜨린다',
};

/** 위험도 문구 */
export function riskLabel(d: 1 | 2 | 3 | undefined): string {
  return d === 3 ? '높음' : d === 2 ? '보통' : d === 1 ? '낮음' : '알 수 없음';
}

/** 방치하면 생기는 일 (브리핑 한 줄) */
export function ignoreText(vm: CommandViewModel, p: MissionPinView): string {
  if (p.origin === 'story') return '시한 없음 — 기다려도 사라지지 않지만 침공은 계속 진행된다';
  const panic = panicPreviewText(vm, p.panicIfIgnored);
  const gone = p.hoursLeft === null ? '기다려도 사라지지 않는다' : '시한이 지나면 사라진다';
  return panic ? `${gone} · 공포 ${panic}` : gone;
}

/** 작전 정렬: 스토리 → 남은 시간이 짧은 순 → 시한 없음 */
export function sortMissions(ms: readonly MissionPinView[]): MissionPinView[] {
  return ms.slice().sort((a, b) => {
    const sa = a.origin === 'story' ? 0 : 1;
    const sb = b.origin === 'story' ? 0 : 1;
    if (sa !== sb) return sa - sb;
    return (a.hoursLeft ?? Infinity) - (b.hoursLeft ?? Infinity);
  });
}

/** 거르개 적용 */
export function filterMissions(ms: readonly MissionPinView[], f: MissionFilter): MissionPinView[] {
  if (f === 'all') return ms.slice();
  return ms.filter((m) => (f === 'story') === (m.origin === 'story'));
}

// ---------- 스토리 작전 지역 배정 (결정 49) ----------

/** 문자열 → 0 이상 정수 (FNV-1a). Math.random 을 쓰지 않는다 */
function hash32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * 스토리 장마다 작전 지역을 정한다 (결정 49: 스토리 핀이 모두 본부에 뜨지 않게).
 * 캠페인 시드·본부만으로 정하므로 저장된 시드를 다시 불러오면 언제나 같은 배정이 나온다(저장 형식 변경 없음).
 * 1장(첫 신호)은 본부와 같은 권역의 다른 지역, 2장부터는 본부가 아닌 지역을 겹치지 않게 시드 순서로 고른다.
 * @returns 길이 count, [i] = (i+1)장의 지역 ID
 */
export function assignStoryRegions(seed: number, hqRegionId: string, regions: readonly { id: string; area: string }[], count: number): string[] {
  const hq = regions.find((r) => r.id === hqRegionId);
  const others = regions.filter((r) => r.id !== hqRegionId);
  if (others.length === 0) return Array.from({ length: count }, () => hqRegionId);
  const key = (r: { id: string }): number => hash32(`${seed >>> 0}:story:${r.id}`);
  const order = others.slice().sort((a, b) => key(a) - key(b) || (a.id < b.id ? -1 : 1));
  const first = order.find((r) => hq && r.area === hq.area) ?? order[0];
  const rest = order.filter((r) => r !== first);
  const out = [first.id];
  for (let i = 1; i < count; i++) out.push(rest.length > 0 ? rest[(i - 1) % rest.length].id : first.id);
  return out;
}

/** 보고 총 지원금 */
export function reportFunding(r: MonthlyReportView): number {
  return r.baseFunding + r.rows.reduce((s, row) => s + row.funding, 0);
}
