// 진행 상황 화면의 뷰 모델 (결정 118, 19 문서 9절): 진행 중인 일, 놀고 있는 자리, 막 끝난 일.
// 캠페인에서 만드는 일은 app/progressBoard.ts 가 하고, 여기에는 모양과 순수한 표시 계산만 둔다.
import type { RushTarget } from '../../meta';
import type { BaseTab, EngTab } from '../base/model';

export type ProgressKind = 'research' | 'build' | 'dig' | 'repair' | 'foundry' | 'satellite' | 'orbit' | 'interceptor' | 'craft' | 'enhance' | 'recruit' | 'pilot' | 'wound';

export const PROGRESS_KIND_NAMES: Record<ProgressKind, string> = {
  research: '연구',
  build: '건설',
  dig: '굴착',
  repair: '시설 수리',
  foundry: '개량',
  satellite: '위성 제작',
  orbit: '위성 궤도 진입',
  interceptor: '요격기 제작',
  craft: '요격기 정비',
  enhance: '강화',
  recruit: '모집',
  pilot: '파일럿 휴식',
  wound: '부상 회복',
};

/** 그림. research·facility·item 은 art/artView 의 ID, soldier·pilot·craft 는 캠페인 기록의 ID(소유자가 그려 준다), dig 는 굴착 칸, icon 은 지휘소 아이콘 */
export type ProgressPic =
  | { type: 'research' | 'facility' | 'item' | 'soldier' | 'pilot' | 'craft'; id: string }
  | { type: 'dig' }
  | { type: 'icon'; id: 'barracks' | 'satellite' | 'hangar' | 'lab' | 'build' | 'engineering' };

/** 누르면 갈 곳. region 이 있으면 지구본의 그 지역 */
export interface ProgressGo {
  tab: BaseTab;
  engTab?: EngTab;
  researchId?: string;
  soldierId?: string;
  cell?: { floor: number; col: number };
  region?: string;
}

/** 서두를 수 있는 일. repair 는 요격기 긴급 수리(합금)다 */
export type ProgressRushTarget = RushTarget | { kind: 'repair'; id: string };

export interface ProgressRush {
  target: ProgressRushTarget;
  /** 내는 것: 자금(에너지 시료) 또는 합금 */
  currency: 'sample' | 'alloy';
  cost: number;
  /** 내고 남는 양 (모자라면 음수) */
  after: number;
  ok: boolean;
}

export interface ProgressItem {
  id: string;
  kind: ProgressKind;
  /** 무엇이 끝나는가. 예: "연구동", "지하 2층 3열" */
  label: string;
  pic: ProgressPic;
  /** run = 흐르는 중, wait = 차례를 기다림, stop = 멈춤(인력·시설 없음) */
  state: 'run' | 'wait' | 'stop';
  /** 남은 시간. 기다리거나 멈췄거나 작전 수로 세는 일이면 null */
  hoursLeft: number | null;
  /** 끝나는 날 (캠페인 시작부터 날). hoursLeft 가 null 이면 null */
  endDay: number | null;
  /** 작전 수로 세는 일(부상): 앞으로 몇 번 */
  missionsLeft?: number;
  /** 진행률 0~1. 모르면 null */
  frac: number | null;
  /** 덧붙이는 말: "대기열 2", "굴착이 끝나면 시작", "연구 인력 없음" */
  note?: string;
  go: ProgressGo;
  rush?: ProgressRush;
}

/** 놀고 있는 자리 */
export interface IdleItem {
  id: 'research' | 'dig' | 'cells' | 'foundry' | 'satellite';
  label: string;
  detail: string;
  /** 누르면 하는 일. 예: "연구 고르기" */
  action: string;
  pic: ProgressPic;
  /** 지금 바로 시킬 수 있는가. 아니면 detail 이 까닭을 적는다 */
  ready: boolean;
  /** 비어 있는 수 (빈 칸, 위성). 하나면 없다 */
  count?: number;
  go: ProgressGo;
}

/** 막 끝난 일. fresh 는 아직 이 화면을 열어 보지 않은 것 */
export interface FinishedItem {
  id: string;
  kind: ProgressKind;
  label: string;
  pic: ProgressPic;
  go: ProgressGo;
  /** 끝난 날 (캠페인 시작부터 날) */
  day: number;
  fresh: boolean;
}

export interface ProgressView {
  day: number;
  funds: number;
  /** 끝나는 날 순서. 작전 수로 세는 일, 기다리는 일, 멈춘 일은 뒤 */
  items: ProgressItem[];
  idle: IdleItem[];
  /** 새것부터 */
  finished: FinishedItem[];
}

/** 남은 날 (올림). 하루가 안 남았으면 1 */
export function daysLeftOf(item: Pick<ProgressItem, 'hoursLeft'>): number | null {
  return item.hoursLeft === null ? null : Math.max(1, Math.ceil(item.hoursLeft / 24));
}

/** 남은 만큼을 짧게: "3일", "작전 2번", "대기", "멈춤" */
export function leftLabel(item: Pick<ProgressItem, 'hoursLeft' | 'missionsLeft' | 'state'>): string {
  if (item.missionsLeft !== undefined) return `작전 ${item.missionsLeft}번`;
  const d = daysLeftOf(item);
  return d === null ? (item.state === 'wait' ? '대기' : '멈춤') : `${d}일`;
}

/** 캠페인 날 → "2개월 차 5일" */
export function dayText(day: number): string {
  return `${Math.floor(day / 30) + 1}개월 차 ${(day % 30) + 1}일`;
}

const rank = (i: ProgressItem): number => (i.hoursLeft !== null ? 0 : i.missionsLeft !== undefined ? 1 : i.state === 'wait' ? 2 : 3);

/** 끝나는 순서: 남은 시간 → 남은 작전 수 → 기다리는 일 → 멈춘 일 */
export function byFinish(a: ProgressItem, b: ProgressItem): number {
  return rank(a) - rank(b) || (a.hoursLeft ?? 0) - (b.hoursLeft ?? 0) || (a.missionsLeft ?? 0) - (b.missionsLeft ?? 0);
}

/** 날짜 축의 가장 짧은 길이와 가장 긴 길이 (날). 더 오래 걸리는 일은 축 끝에서 잘린다 */
export const AXIS_MIN_DAYS = 5;
export const AXIS_MAX_DAYS = 14;

/** 모든 줄이 함께 쓰는 날짜 축의 길이 (날): 가장 늦게 끝나는 일까지, 5~14일 */
export function axisDays(items: readonly Pick<ProgressItem, 'hoursLeft'>[]): number {
  const longest = items.reduce((n, i) => Math.max(n, i.hoursLeft ?? 0), 0);
  return Math.min(AXIS_MAX_DAYS, Math.max(AXIS_MIN_DAYS, Math.ceil(longest / 24)));
}

/** 축 위에서 끝나는 자리 0~1. 축보다 늦게 끝나면 far */
export function axisEnd(item: Pick<ProgressItem, 'hoursLeft'>, days: number): { at: number; far: boolean } | null {
  if (item.hoursLeft === null) return null;
  const at = item.hoursLeft / (days * 24);
  return { at: Math.min(1, Math.max(0, at)), far: at > 1 };
}

/** 끝난 날을 짧게: "오늘", "3일 전" */
export function agoText(day: number, today: number): string {
  return today <= day ? '오늘' : `${today - day}일 전`;
}

/** 읽어 주는 한 줄: "연구 · 레이저 화기 · 3일 남음" */
export function itemSummary(item: ProgressItem): string {
  const left = item.missionsLeft !== undefined ? `작전 ${item.missionsLeft}번 뒤` : item.hoursLeft === null ? `${item.state === 'wait' ? '대기' : '멈춤'}${item.note ? ` (${item.note})` : ''}` : `${daysLeftOf(item)}일 남음`;
  return `${PROGRESS_KIND_NAMES[item.kind]} · ${item.label} · ${left}`;
}
