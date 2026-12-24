// 지휘실 첫 화면 요약 (결정 52): 다음에 할 일 · 진행 중인 작업 · 위기를 한눈에.
// 순수 함수다. 기지 뷰 모델(BaseViewModel)과 화면 상태만 읽고, 위기 중 전략층 정보는 어댑터가 vm.alerts 로 채운다.
import { SHAFT_COL } from '../../content/facilities';
import { facilityName } from '../basebuild/model';
import { pendingPerkRanks } from '../../meta/pilots';
import { isDeployable, type BaseTab, type BaseUiState, type BaseViewModel } from './model';

/** 이동할 곳: 기지 탭, 지구 상황판(시간 진행), 기지 건설 화면 */
export type HubGo = BaseTab | 'command' | 'build';

export interface HubTodo {
  id: string;
  text: string;
  detail?: string;
  go: HubGo;
  button: string;
}

export interface HubProgress {
  id: string;
  kind: 'research' | 'foundry' | 'excavate' | 'build' | 'satellite';
  label: string;
  /** 0~1 */
  frac: number;
  /** 예: "남은 3일", "대기" */
  note: string;
  go: HubGo;
}

/** 위기·주의 한 줄 (어댑터가 전략층에서 만든 것 + 화면에서 만든 것) */
export interface HubAlert {
  id: string;
  tone: 'risk' | 'caution';
  text: string;
  go?: HubGo;
  /** shortage: 부족 자원 (결정 51 — 무엇이 / 얼마나 / 어디서). 없으면 위기·주의 */
  kind?: 'shortage';
  /** 둘째 줄 (부족 자원의 "얻는 곳") */
  sub?: string;
}

export interface HubSummary {
  todos: HubTodo[];
  progress: HubProgress[];
  alerts: HubAlert[];
}

const KIND_NAMES: Record<HubProgress['kind'], string> = {
  research: '연구',
  foundry: '개량',
  excavate: '굴착',
  build: '건설',
  satellite: '위성',
};

export function hubKindName(kind: HubProgress['kind']): string {
  return KIND_NAMES[kind];
}

function frac(days: number, daysLeft: number): number {
  return days > 0 ? Math.min(1, Math.max(0, 1 - daysLeft / days)) : 0;
}

/** 다음에 할 일: 급한 순서. 맨 앞이 주 행동이다 */
export function hubTodos(vm: BaseViewModel, ui: Pick<BaseUiState, 'missionId'>, canCommand: boolean): HubTodo[] {
  const out: HubTodo[] = [];
  const mission = vm.missions.find((m) => m.id === ui.missionId);
  if (mission) out.push({ id: 'launch', text: `「${mission.title}」 출격 준비`, detail: '분대와 장비를 확인하고 출격한다', go: 'launch', button: '출격 준비로' });
  const classWait = vm.classChoice?.pending.length ?? 0;
  if (classWait > 0) out.push({ id: 'class', text: `병과를 고를 신병 ${classWait}명`, detail: '병과를 정하면 일병으로 진급한다', go: 'barracks', button: '병영으로' });
  if (vm.promotions.length > 0) out.push({ id: 'promotion', text: `능력 선택 대기 ${vm.promotions.length}명`, detail: '진급한 대원의 새 능력을 고른다', go: 'barracks', button: '병영으로' });
  const psiWait = vm.enhance?.psi?.gifted.filter((g) => g.choices.length > 0).length ?? 0;
  if (psiWait > 0) out.push({ id: 'psi', text: `감응 능력 선택 대기 ${psiWait}명`, detail: '단계가 오른 감응병의 새 능력을 고른다', go: 'barracks', button: '병영으로' });
  const perks = vm.hangarCampaign?.pilots.filter((p) => pendingPerkRanks(p).length > 0).length ?? 0;
  if (perks > 0) out.push({ id: 'pilot-perk', text: `특기를 고를 파일럿 ${perks}명`, detail: '진급한 파일럿의 비행 특기를 고른다', go: 'hangar', button: '격납고로' });
  const rescued = vm.rescue.candidates.length;
  if (rescued > 0) out.push({ id: 'rescue', text: `구조한 사람 ${rescued}명이 답을 기다린다`, detail: '대원으로 영입하거나 집으로 돌려보낸다', go: 'barracks', button: '병영으로' });
  const researching = vm.research.some((r) => r.state === 'active');
  const canResearch = vm.research.some((r) => r.state === 'available' && !r.blocked);
  if (!researching && canResearch) out.push({ id: 'research', text: '연구가 멈춰 있다', detail: '시작할 수 있는 연구가 있다', go: 'lab', button: '연구 고르기' });
  if (!mission && vm.missions.length > 0) {
    const story = vm.missions.some((m) => m.story);
    out.push({ id: 'ops', text: `작전 ${vm.missions.length}건 대기`, detail: story ? '스토리 작전이 있다' : '일반 작전만 있다', go: 'ops', button: '작전 고르기' });
  }
  if (canCommand) out.push({ id: 'command', text: '시간을 흘려 다음 사건 기다리기', detail: '연구·건설·개량은 지구 상황판에서 시간이 흐를 때 진행된다', go: 'command', button: '지구 상황판 (G)' });
  return out;
}

/** 진행 중인 작업: 연구 → 개량 → 굴착·건설 → 위성 */
export function hubProgress(vm: BaseViewModel): HubProgress[] {
  const out: HubProgress[] = [];
  const active = vm.research.find((r) => r.state === 'active');
  if (active) out.push({ id: `research:${active.id}`, kind: 'research', label: active.name, frac: active.progress ?? 0, note: active.note ?? '진행 중', go: 'lab' });
  const queued = vm.research.filter((r) => r.note?.startsWith('대기열')).length;
  if (queued > 0 && active) out[out.length - 1].note += ` · 대기열 ${queued}`;
  for (const f of vm.foundry ?? []) {
    if (f.status !== 'active') continue;
    const left = f.daysLeft ?? f.days;
    out.push({ id: `foundry:${f.def.id}`, kind: 'foundry', label: f.def.name, frac: frac(f.days, left), note: f.paused ? '멈춤 (공방 없음)' : `남은 ${left}일`, go: 'engineering' });
  }
  for (const j of vm.base?.layout.jobs ?? []) {
    const kind = j.kind === 'excavate' ? 'excavate' : 'build';
    const label = j.kind === 'excavate' ? `B${j.floor} ${j.col + 1}열 굴착` : `${j.facility ? facilityName(j.facility) : '시설'} (B${j.floor})`;
    out.push({ id: `job:${j.id}`, kind, label, frac: j.active ? frac(j.days, j.daysLeft) : 0, note: j.active ? `남은 ${j.daysLeft}일` : '대기', go: 'build' });
  }
  for (const o of vm.satellites?.orders ?? []) {
    out.push({ id: `sat:${o.id}`, kind: 'satellite', label: `위성 ${o.quantity}기 제작`, frac: frac(o.days, o.daysLeft), note: `남은 ${o.daysLeft}일`, go: 'engineering' });
  }
  return out;
}

/** 위기·주의: 어댑터가 준 전략층 경보 + 위협도·출격 인원 */
export function hubAlerts(vm: BaseViewModel): HubAlert[] {
  const out: HubAlert[] = [...(vm.alerts ?? [])];
  if (vm.threatMax > 0 && vm.threat >= Math.ceil(vm.threatMax * 0.7)) out.push({ id: 'threat', tone: 'risk', text: `위협도 ${vm.threat} / ${vm.threatMax} — 외계체가 거세다` });
  const ready = vm.roster.filter(isDeployable).length;
  if (ready < Math.min(vm.squadSize, 4)) out.push({ id: 'roster', tone: ready === 0 ? 'risk' : 'caution', text: `출격 가능 대원 ${ready}명 — 분대 ${vm.squadSize}칸`, go: 'barracks' });
  // 위기(빨강)를 주의(노랑)보다 먼저
  return out.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'risk' ? -1 : 1));
}

export function hubSummary(vm: BaseViewModel, ui: Pick<BaseUiState, 'missionId'>, canCommand: boolean): HubSummary {
  return { todos: hubTodos(vm, ui, canCommand), progress: hubProgress(vm), alerts: hubAlerts(vm) };
}

/** 지하 격자에서 펼쳐 보일 층 수: 파낸(또는 파는 중인) 가장 깊은 층 + 1, 최소 2층 */
export function hubVisibleFloors(vm: BaseViewModel, floors: number): number {
  const cells = vm.base?.layout.cells ?? [];
  const jobs = vm.base?.layout.jobs ?? [];
  let deepest = 1;
  // 승강 통로 열은 처음부터 끝까지 파여 있으므로 세지 않는다
  for (const c of cells) if (c.excavated && c.col !== SHAFT_COL && c.floor > deepest) deepest = c.floor;
  for (const j of jobs) if (j.floor > deepest) deepest = j.floor;
  return Math.min(floors, Math.max(2, deepest + 1));
}
