// 기지 단면도(건설) 화면의 표시 상태. 메타 규칙(src/meta/facilities)의 순수 함수만 불러 쓴다.
// 화면 소유자는 BaseLayout 과 BuildContext 를 넘기고, 행동 콜백을 받아 규칙을 적용한 뒤 update 한다.
import { FACILITY_ITEM_NAMES, SHAFT_COL, facilityDef, type FacilityId } from '../../content/facilities';
import { cellAt, facilityEffects, jobsAt, quoteExcavate, type BaseJob, type BaseLayout, type BaseShortage, type BuildContext } from '../../meta/facilities';
import type { EnhanceKind } from '../../squad/contract';
import type { BaseLayoutView, FacilityCellView } from '../base/model';

export interface BaseBuildViewModel {
  layout: BaseLayout;
  ctx: BuildContext;
  /** 날짜 표시 (예: "1개월 차 12일"). 없으면 layout.day 로 만든다 */
  dateLabel?: string;
  /** 운용 중인 위성 수 (지구 상황판이 붙으면 넘긴다) */
  satellitesUsed?: number;
  /** 지금 기지에서 돌아가는 일 (연구·제작·포로). 없으면 해당 방은 조명을 낮춘 대기 상태로 그린다 (결정 57) */
  activity?: BaseActivity;
}

/** 단면도 연출용 기지 활동 상태. 캠페인 화면이 연구 진행·제작 주문·수용 포로로 채운다 */
export interface BaseActivity {
  /** 연구가 진행 중이다 → 연구동·정신 연구실이 움직인다 */
  research?: boolean;
  /** 제작·개량 주문이 진행 중이다 → 공작동이 움직인다 */
  engineering?: boolean;
  /** 주조소 개량이 진행 중이다 (없으면 engineering 을 따른다) */
  foundry?: boolean;
  /** 격리실에 수용한 포로 수 → 0보다 크면 외계인 실루엣을 그린다 */
  captives?: number;
  /** 진행 중인 강화 작업 종류 → 유전자 연구실·기갑 연구실·정신 연구실이 움직인다 */
  enhancing?: readonly EnhanceKind[];
}

export interface BaseBuildUiState {
  selected: { floor: number; col: number } | null;
  /** 건설 메뉴에서 마우스를 올린 시설 (칸에 반투명 미리보기) */
  preview: FacilityId | null;
  /** 철거 확인 단계 */
  confirmDismantle: boolean;
}

export function initialBuildUi(): BaseBuildUiState {
  return { selected: null, preview: null, confirmDismantle: false };
}

export type CellPhase = 'rock' | 'digWait' | 'digging' | 'empty' | 'buildWait' | 'building' | 'built';

export interface CellStatus {
  floor: number;
  col: number;
  phase: CellPhase;
  thermal: boolean;
  shaft: boolean;
  facility?: FacilityId;
  job?: BaseJob;
  /** 진행 중 작업의 진행률 0~1 */
  progress: number;
  /** 완공 시설이 손상됨 (수리 중이면 job 이 repair 작업) [잠정] */
  damaged: boolean;
}

/** 칸 하나의 표시 상태 */
export function cellStatus(layout: BaseLayout, floor: number, col: number): CellStatus {
  const cell = cellAt(layout, floor, col)!;
  const jobs = jobsAt(layout, floor, col);
  const dig = jobs.find((j) => j.kind === 'excavate');
  const bld = jobs.find((j) => j.kind === 'build');
  const base = { floor, col, thermal: cell.thermal, shaft: col === SHAFT_COL, damaged: false };
  const prog = (j: BaseJob): number => (j.active ? Math.min(1, Math.max(0, 1 - j.daysLeft / Math.max(1, j.days))) : 0);
  if (cell.facility) {
    const rep = jobs.find((j) => j.kind === 'repair');
    if (cell.damaged) return { ...base, phase: 'built', facility: cell.facility, damaged: true, job: rep, progress: rep ? prog(rep) : 0 };
    return { ...base, phase: 'built', facility: cell.facility, progress: 1 };
  }
  if (dig) return { ...base, phase: dig.active ? 'digging' : 'digWait', job: dig, facility: bld?.facility, progress: prog(dig) };
  if (bld) return { ...base, phase: bld.active ? 'building' : 'buildWait', job: bld, facility: bld.facility, progress: prog(bld) };
  return { ...base, phase: cell.excavated ? 'empty' : 'rock', progress: 0 };
}

/** 자금과 무관하게 지금 굴착 주문을 넣을 수 있는 암반 칸인가 (단면도에 곡괭이 표시) */
export function canDigCell(layout: BaseLayout, floor: number, col: number): boolean {
  const rich: BuildContext = { funds: Number.MAX_SAFE_INTEGER, items: {}, scientists: 0, engineers: 0, unlocks: [], hasSergeant: false };
  return quoteExcavate(layout, rich, floor, col).shortages.length === 0;
}

/** 같은 시설 인접 쌍의 보너스 꼬리표 문구 */
export function pairTag(group: string): string {
  switch (group) {
    case 'lab':
      return '+10%';
    case 'workshop':
      return '환급 7%';
    case 'uplink':
      return '위성 +1';
    case 'power':
      return '전력 +4';
    default:
      return '';
  }
}

export function itemName(key: string): string {
  return FACILITY_ITEM_NAMES[key] ?? key;
}

/** 막힌 사유 한국어 문구 */
export function shortageText(s: BaseShortage): string {
  switch (s.kind) {
    case 'funds':
      return `자금 ${s.need} 필요 (보유 ${s.have})`;
    case 'material':
      return `${itemName(s.key)} ${s.need} 필요 (보유 ${s.have})`;
    case 'scientists':
      return `과학자 ${s.need}명 필요 (보유 ${s.have})`;
    case 'engineers':
      return `기술자 ${s.need}명 필요 (보유 ${s.have})`;
    case 'power':
      return `전력 ${s.need} 필요 (여유 ${s.have})`;
    case 'research':
      return '연구로 해금해야 한다';
    case 'sergeant':
      return '병장 이상 대원이 있어야 한다';
    case 'unique':
      return '기지에 하나만 지을 수 있다';
    case 'thermal':
      return '지열 분출 칸에만 지을 수 있다';
    case 'shaft':
      return '승강 통로 열에는 승강 통로만 짓는다';
    case 'liftAbove':
      return `B${s.floor} 승강 통로를 먼저 지어야 한다`;
    case 'liftExists':
      return '이 층에는 이미 승강 통로가 있다';
    case 'notConnected':
      return '굴착된 칸과 가로로 이어져야 한다';
    case 'notExcavated':
      return '먼저 굴착해야 한다';
    case 'excavated':
      return '이미 굴착한 칸이다';
    case 'occupied':
      return '이미 시설이 있다';
    case 'busy':
      return '이미 굴착 중이다';
    case 'permanent':
      return '철거할 수 없는 시설이다';
    case 'powerDrop':
      return `철거하면 전력이 모자란다 (소비 ${s.need} > 공급 ${s.have})`;
    case 'later':
      return '후속 범위 시설이다';
    case 'noFacility':
      return '시설이 없다';
  }
}

/** 날짜 표시: 1개월 = 30일 (04 0.5절) */
export function dayLabel(day: number): string {
  return `${Math.floor(day / 30) + 1}개월 차 ${(day % 30) + 1}일`;
}

/** 시설 이름 (짧은 이름 포함) */
export function facilityName(id: FacilityId): string {
  return facilityDef(id).name;
}

/**
 * 기지 상태 → 지휘실 단면도(src/presentation/base 의 BaseLayoutView) 변환.
 * 기지 화면 소유자는 BaseViewModel.layout 에 이 값을 넣으면 된다.
 */
export function toBaseLayoutView(layout: BaseLayout): BaseLayoutView {
  const cells: FacilityCellView[] = [];
  for (const c of layout.cells) {
    const st = cellStatus(layout, c.floor, c.col);
    const view: FacilityCellView = { floor: c.floor, col: c.col, state: 'rock' };
    if (c.thermal) view.steam = true;
    switch (st.phase) {
      case 'rock':
        break;
      case 'digWait':
      case 'digging':
        view.state = 'digging';
        view.daysLeft = st.job!.daysLeft;
        break;
      case 'empty':
        view.state = 'empty';
        break;
      case 'buildWait':
      case 'building':
        view.state = 'building';
        view.name = facilityName(st.facility!);
        view.daysLeft = st.job!.daysLeft;
        break;
      case 'built':
        view.state = 'built';
        view.name = facilityName(st.facility!);
        if (st.facility === 'officer-school') view.tab = 'training';
        if (st.facility === 'lab') view.tab = 'lab';
        if (st.facility === 'workshop' || st.facility === 'foundry') view.tab = 'engineering';
        break;
    }
    cells.push(view);
  }
  const e = facilityEffects(layout);
  return { cells, power: { used: e.powerUsed, supply: e.powerSupply } };
}
