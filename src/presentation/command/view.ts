// 지휘소 화면: "뷰 모델(7.7) + 화면 선택 상태 → DOM" 순수 렌더 함수. 상태를 바꾸지 않고, 사용자의 행동은 콜백으로만 알린다.
// 시각과 남은 시간만 바뀌면 updateLive 로 그 글자만 고친다(전체 다시 그리기 없음, model.structureKey 참고).
// 화면 톤은 현장 작전 단말기(style.css)를 따르고, 카툰 느낌(굵은 외곽선·통통한 버튼·밝은 색)은 command.css 에 둔다.
// 원작 지휘 화면의 배치·배색·아이콘은 모사하지 않는다(04 문서 7.1).
import { findResearch } from '../../content/research';
import { researchPicture } from '../art/artView';
import { unlockItem } from '../base/facilityInfo';
import { opensList } from '../base/facilityParts';
import type { UnlockItemView } from '../base/model';
import { EMBLEM, ICONS, type IconId } from './icons';
import { regionAnchor } from './map';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  DEFAULT_SHORTCUTS,
  KIND_OBJECTIVES,
  ORIGIN_NAMES,
  PANIC_MAX,
  PURPOSE_NAMES,
  SCAN_SPEEDS,
  SCHEDULED_KIND_NAMES,
  URGENT_HOURS,
  areaById,
  averagePanic,
  dateText,
  filterMissions,
  formatRemaining,
  ignoreText,
  missionCategory,
  monthProgress,
  panicLabel,
  panicPreviewText,
  regionById,
  regionsOfArea,
  reportFunding,
  riskLabel,
  satelliteBlockReason,
  sortMissions,
  timeOfDay,
  type AlertView,
  type CommandActionId,
  type CommandAlertType,
  type CommandUiState,
  type CommandViewModel,
  type ContactView,
  type ListTab,
  type MissionCategory,
  type MissionFilter,
  type MissionOrigin,
  type MissionPinView,
  type MonthlyReportView,
  type PanicLevel,
  type ScanSpeedIndex,
  type ScheduledKind,
  type ShortcutId,
} from './model';
import { pixelImg } from './pixel';
import { layoutPins, nearestEdgePoint, type PinBox, type Rect } from './pinLayout';

export interface CommandCallbacks {
  onToggleScan(): void;
  onSpeed(speed: ScanSpeedIndex): void;
  onSelectRegion(id: string): void;
  /** 비행체 브리핑의 "요격 준비" (앱 통합: 요격기 선택). 없으면 버튼이 막힌다 */
  onContact?(contactId: string): void;
  /** 작전 핀·목록·비행체를 눌러 브리핑을 연다 (결정 49). null = 닫기 */
  onFocus(focus: { type: 'mission' | 'contact'; id: string } | null): void;
  /** 브리핑의 "출격 준비로" (결정 49). 없으면 작전실 바로가기로 대신한다 */
  onLaunchMission?(missionId: string): void;
  onFilter(filter: MissionFilter): void;
  onListTab(tab: ListTab): void;
  /** 지도 캔버스 클릭 (화면 좌표) */
  onMapClick(clientX: number, clientY: number): void;
  onShortcut(id: ShortcutId): void;
  onAct(alertId: string, actionId: CommandActionId): void;
  onLaunchSatellite(regionId: string): void;
  onExit(): void;
}

type Attrs = Record<string, string>;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string, attrs?: Attrs): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function button(label: string, onClick: () => void, className = '', disabled = false): HTMLButtonElement {
  const b = el('button', className || undefined, label);
  b.type = 'button';
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

function icon(id: IconId, scale = 2, className = 'px-icon'): HTMLImageElement {
  return pixelImg(id, ICONS[id], scale, className);
}

/** 공포 6칸 막대 (0~5). 4는 주황, 5는 빨강 점멸(04 문서 3.3) */
export function panicBar(panic: PanicLevel, className = 'panic-bar'): HTMLElement {
  const bar = el('span', `${className} p${panic}`, undefined, { 'aria-label': `공포 ${panic} / ${PANIC_MAX}`, title: `공포 ${panic} · ${panicLabel(panic)}` });
  for (let i = 0; i <= PANIC_MAX; i++) bar.append(el('i', i <= panic && panic > 0 ? 'on' : i === 0 && panic === 0 ? 'calm' : undefined));
  return bar;
}

/** 남은 시간 글자. key 는 updateLive 가 새 값을 찾는 열쇠 ("c:id" 비행체, "m:id" 미션, "s:id" 대기열) */
function leftSpan(hours: number, key: string, className = 'until'): HTMLElement {
  const s = el('span', className, formatRemaining(hours), { 'data-left': key });
  if (hours <= URGENT_HOURS) s.classList.add('urgent');
  return s;
}

const SCHEDULED_ICONS: Record<ScheduledKind, IconId> = {
  research: 'lab',
  manufacture: 'engineering',
  facility: 'engineering',
  excavation: 'engineering',
  satellite: 'satellite',
  transfer: 'hangar',
  repair: 'hangar',
  recruit: 'barracks',
  report: 'report',
};

/** 핀 머리 글자 (한 글자 표식). 스토리는 장 번호를 쓴다 */
const PIN_GLYPH: Record<MissionOrigin, string> = {
  story: '★',
  abduction: '납',
  terror: '테',
  crash: '추',
  landed: '착',
  council: '협',
  alienBase: '거',
  general: '!',
  rescue: '',
  supply: '자',
};

function pinGlyph(p: MissionPinView): string {
  return p.origin === 'story' && p.chapter !== undefined ? String(p.chapter) : PIN_GLYPH[p.origin];
}

/** 모양 표식 (지도 핀·목록·범례가 같은 모양을 쓴다). cat = 분류(모양·기본 색), origin = 세부 색 */
function pinMark(cat: MissionCategory, glyph: string | HTMLElement, origin?: MissionOrigin, className = 'pin-mark'): HTMLElement {
  const m = el('span', `${className} shape-${CATEGORY_META[cat].shape} cat-${cat}${origin ? ` pin-${origin}` : ''}`, undefined, { 'aria-hidden': 'true' });
  if (typeof glyph === 'string') {
    if (glyph) m.append(el('b', undefined, glyph));
  } else m.append(glyph);
  return m;
}

/** 사건 카드 머리표·아이콘 */
const ALERT_META: Record<CommandAlertType, { term: string; icon: IconId; danger?: boolean }> = {
  ufoDetected: { term: '■ 경보 · 대공 감시망', icon: 'ufo', danger: true },
  ufoLanded: { term: '■ 경보 · 대공 감시망', icon: 'ufo', danger: true },
  crashSite: { term: '■ 지상 상황 · 추락 확인', icon: 'ufo' },
  abduction: { term: '■ 경보 · 지상 상황', icon: 'ops', danger: true },
  terror: { term: '■ 긴급 · 테러 발생', icon: 'ops', danger: true },
  councilMission: { term: '■ 방위 협약 · 특수 임무', icon: 'ops' },
  storyMission: { term: '■ 작전 지시', icon: 'ops' },
  resourceMission: { term: '■ 지상 상황 · 자원 수급', icon: 'ops' },
  rescueMission: { term: '■ 지상 상황 · 구조 요청', icon: 'barracks' },
  missionLost: { term: '■ 지상 상황 · 대응 실패', icon: 'report' },
  councilRequest: { term: '■ 방위 협약 · 요청', icon: 'report' },
  researchDone: { term: '■ 연구동 보고', icon: 'lab' },
  manufactureDone: { term: '■ 공작동 보고', icon: 'engineering' },
  facilityDone: { term: '■ 기지 시설 보고', icon: 'engineering' },
  excavationDone: { term: '■ 기지 시설 보고', icon: 'engineering' },
  satelliteOnline: { term: '■ 위성 관제', icon: 'satellite' },
  satelliteLost: { term: '■ 위성 관제 · 신호 끊김', icon: 'satellite', danger: true },
  interceptorReady: { term: '■ 격납고 보고', icon: 'hangar' },
  interceptorArrived: { term: '■ 격납고 보고', icon: 'hangar' },
  recruitsArrived: { term: '■ 인사 보고', icon: 'barracks' },
  woundHealed: { term: '■ 의무실 보고', icon: 'medic' },
  monthlyReport: { term: '■ 방위 협약 월간 평가', icon: 'report' },
  regionLeft: { term: '■ 경보 · 협약 이탈', icon: 'report', danger: true },
  campaignLost: { term: '■ 작전 종료', icon: 'report', danger: true },
};

/** 위험한 경보 카드가 맨 앞에 떠 있는가: 이때만 지도가 붉은 배색으로 바뀐다 (결정 57) */
export function alarmActive(vm: CommandViewModel): boolean {
  const a = vm.alerts[0];
  return a !== undefined && ALERT_META[a.type].danger === true;
}

// ---------- 상단 띠 ----------

function reportLeftText(vm: CommandViewModel): string {
  return `월간 협약 보고까지 ${formatRemaining(vm.clock.hoursToReport)}`;
}

function topBar(vm: CommandViewModel, cb: CommandCallbacks): HTMLElement {
  const top = el('header', 'cmd-top');

  const org = el('div', 'cmd-org');
  const names = el('div', 'cmd-org-names');
  names.append(el('strong', undefined, vm.orgName ?? '본부 지휘소'), el('span', 'term-label', `■ ${vm.baseName ? `${vm.baseName} · ` : ''}지휘소`));
  org.append(pixelImg('emblem', EMBLEM, 2, 'cmd-emblem'), names);

  const clock = el('div', 'cmd-clock');
  const line = el('div', 'clock-line');
  line.append(el('span', 'clock-date', dateText(vm.clock), { 'data-live': 'date' }), el('b', 'clock-time', timeOfDay(vm.clock.hour), { 'data-live': 'time' }));
  const bar = el('div', 'month-bar', undefined, { title: '이번 달 진행' });
  const fill = el('i', undefined, undefined, { 'data-live': 'month' });
  fill.style.width = `${(monthProgress(vm.clock) * 100).toFixed(1)}%`;
  for (let d = 1; d < 6; d++) bar.append(el('span', 'tick', undefined, { style: `left:${(d * 100) / 6}%` }));
  bar.append(fill);
  clock.append(line, bar, el('span', 'month-left', reportLeftText(vm), { 'data-live': 'report' }));

  const res = el('div', 'cmd-res');
  const stat = (label: string, value: string, cls: string, title?: string): HTMLElement => {
    const s = el('span', `res ${cls}`, undefined, title ? { title } : undefined);
    s.append(el('small', undefined, label), el('b', undefined, value));
    return s;
  };
  const sat = vm.satellites;
  res.append(
    stat('자금', String(vm.funds), 'res-funds'),
    stat('과학자', String(vm.scientists), 'res-sci'),
    stat('기술자', String(vm.engineers), 'res-eng'),
    stat('위성', `${sat.active + sat.launching}/${sat.capacity}${sat.inStock > 0 ? ` +${sat.inStock}` : ''}`, 'res-sat', `가동 ${sat.active} · 발사 중 ${sat.launching} · 관제 용량 ${sat.capacity} · 재고 ${sat.inStock}`),
  );

  const threat = el('div', 'cmd-threat');
  const leave = el('div', 'threat-row');
  const pips = el('span', 'leave-pips', undefined, { 'aria-label': `협약 이탈 ${vm.regionsLeft} / ${vm.regionsLeftLimit}` });
  for (let i = 0; i < vm.regionsLeftLimit; i++) pips.append(el('i', i < vm.regionsLeft ? 'on' : undefined));
  leave.append(el('small', undefined, '협약 이탈'), pips, el('b', vm.regionsLeft > 0 ? 'bad' : undefined, `${vm.regionsLeft}/${vm.regionsLeftLimit}`));
  const stage = el('div', 'threat-row');
  const max = vm.alienStageMax ?? Math.max(8, vm.alienStage);
  const sp = el('span', 'stage-pips', undefined, { 'aria-label': `외계 활동 ${vm.alienStage} / ${max}` });
  for (let i = 0; i < max; i++) sp.append(el('i', i < vm.alienStage ? 'on' : undefined));
  stage.append(el('small', undefined, '외계 활동'), sp, el('b', undefined, `${vm.alienStage}단계`));
  threat.append(leave, stage);

  top.append(org, clock, res, threat, button('타이틀로', () => cb.onExit(), 'cmd-exit'));
  return top;
}

// ---------- 왼쪽: 작전 목록(스토리·랜덤 구분) · 예정 사건 ----------

const FILTER_LABELS: Record<MissionFilter, string> = { all: '전체', story: '스토리', other: '랜덤' };

function missionItem(vm: CommandViewModel, ui: CommandUiState, p: MissionPinView, cb: CommandCallbacks): HTMLElement {
  const cat = missionCategory(p);
  const focused = ui.focus?.type === 'mission' && ui.focus.id === p.id;
  const li = el('li', `alert-item alert-pin cat-${cat} pin-${p.origin}${focused ? ' focused' : ''}`);
  const b = button('', () => cb.onFocus({ type: 'mission', id: p.id }), 'alert-btn');
  b.dataset.mission = p.id;
  const text = el('div', 'q-text');
  text.append(el('small', undefined, `${ORIGIN_NAMES[p.origin]} · ${regionById(vm, p.regionId)?.name ?? p.regionId}`), el('span', undefined, p.title));
  b.append(pinMark(cat, pinGlyph(p), p.origin, 'pin-mark list-mark'), text);
  b.append(p.hoursLeft !== null ? leftSpan(p.hoursLeft, `m:${p.id}`) : el('span', 'until calm', '시한 없음'));
  li.append(b);
  return li;
}

function contactItem(vm: CommandViewModel, ui: CommandUiState, c: ContactView, cb: CommandCallbacks): HTMLElement {
  const focused = ui.focus?.type === 'contact' && ui.focus.id === c.id;
  const li = el('li', `alert-item alert-ufo cat-ufo${focused ? ' focused' : ''}`);
  const b = button('', () => cb.onFocus({ type: 'contact', id: c.id }), 'alert-btn');
  b.dataset.contact = c.id;
  const text = el('div', 'q-text');
  text.append(el('small', undefined, `비행체 · ${PURPOSE_NAMES[c.purpose]}`), el('span', undefined, `${c.ufoName} — ${regionById(vm, c.regionId)?.name ?? c.regionId}`));
  b.append(pinMark('ufo', icon('ufo', 1), undefined, 'pin-mark list-mark'), text, leftSpan(c.hoursLeft, `c:${c.id}`));
  li.append(b);
  return li;
}

function leftPanel(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement {
  const side = el('aside', 'cmd-side cmd-left');
  const box = el('section', 'cmd-box list-box');
  const tabs = el('div', 'list-tabs', undefined, { role: 'tablist' });
  const opsCount = vm.missions.length + vm.contacts.length;
  const tab = (id: ListTab, label: string, count: number): HTMLButtonElement => {
    const t = button('', () => cb.onListTab(id), `list-tab${ui.listTab === id ? ' active' : ''}`);
    t.dataset.listTab = id;
    t.setAttribute('role', 'tab');
    t.setAttribute('aria-selected', String(ui.listTab === id));
    t.append(el('span', undefined, label), el('b', 'count', String(count)));
    return t;
  };
  tabs.append(tab('ops', '작전', opsCount), tab('queue', '예정', vm.scheduled.length));
  box.append(tabs);

  if (ui.listTab === 'queue') {
    const ql = el('ul', 'queue');
    for (const item of vm.scheduled) {
      const li = el('li', `q-item q-${item.kind}`);
      const text = el('div', 'q-text');
      text.append(el('small', undefined, SCHEDULED_KIND_NAMES[item.kind]), el('span', undefined, item.label));
      li.append(icon(SCHEDULED_ICONS[item.kind]), text, leftSpan(item.hoursLeft, `s:${item.id}`));
      ql.append(li);
    }
    if (vm.scheduled.length === 0) ql.append(el('li', 'empty', '예정된 사건 없음'));
    box.append(ql);
  } else {
    const filters = el('div', 'list-filters', undefined, { role: 'group', 'aria-label': '작전 거르개' });
    for (const f of ['all', 'story', 'other'] as const) {
      const n = f === 'other' ? vm.missions.filter((m) => m.origin !== 'story').length + vm.contacts.length : filterMissions(vm.missions, f).length + (f === 'all' ? vm.contacts.length : 0);
      const b = button(`${FILTER_LABELS[f]} ${n}`, () => cb.onFilter(f), `chip-btn${ui.filter === f ? ' active' : ''}`);
      b.dataset.filter = f;
      filters.append(b);
    }
    box.append(filters);
    const al = el('ul', 'alerts');
    const missions = sortMissions(filterMissions(vm.missions, ui.filter));
    const story = missions.filter((m) => m.origin === 'story');
    const other = missions.filter((m) => m.origin !== 'story');
    if (story.length > 0) {
      al.append(el('li', 'list-head', '스토리 작전'));
      for (const p of story) al.append(missionItem(vm, ui, p, cb));
    }
    const contacts = ui.filter === 'story' ? [] : vm.contacts;
    if (contacts.length > 0 || other.length > 0) al.append(el('li', 'list-head', '랜덤 사건'));
    for (const c of contacts) al.append(contactItem(vm, ui, c, cb));
    for (const p of other) al.append(missionItem(vm, ui, p, cb));
    if (story.length + contacts.length + other.length === 0) al.append(el('li', 'empty', ui.filter === 'all' ? '보고된 작전 없음 — 감시를 진행하세요' : '해당하는 작전 없음'));
    box.append(al);
  }
  side.append(box);
  return side;
}

// ---------- 가운데: 지도 ----------

function place(node: HTMLElement, vm: CommandViewModel, regionId: string, dx = 0, dy = 0): boolean {
  const a = regionAnchor(vm, regionId);
  if (!a) return false;
  node.style.left = `calc(${(a.x * 100).toFixed(2)}% + ${dx}px)`;
  node.style.top = `calc(${(a.y * 100).toFixed(2)}% + ${dy}px)`;
  node.dataset.ax = a.x.toFixed(4);
  node.dataset.ay = a.y.toFixed(4);
  return true;
}

function missionPin(p: MissionPinView, vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement | null {
  const cat = missionCategory(p);
  const focused = ui.focus?.type === 'mission' && ui.focus.id === p.id;
  const pin = el('button', `geo-pin cat-${cat} pin-${p.origin}${focused ? ' focused' : ''}`, undefined, {
    type: 'button',
    'data-pin': p.id,
    'data-cat': cat,
    title: `${ORIGIN_NAMES[p.origin]}: ${p.title}`,
  });
  pin.append(pinMark(cat, pinGlyph(p), p.origin));
  if (p.hoursLeft !== null) pin.append(leftSpan(p.hoursLeft, `m:${p.id}`, 'until geo-until'));
  pin.addEventListener('click', () => cb.onFocus({ type: 'mission', id: p.id }));
  return place(pin, vm, p.regionId, 0, -30) ? pin : null;
}

function contactPin(c: ContactView, vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement | null {
  const focused = ui.focus?.type === 'contact' && ui.focus.id === c.id;
  const m = el('button', `geo-pin geo-ufo cat-ufo${focused ? ' focused' : ''}`, undefined, { type: 'button', 'data-contact': c.id, 'data-cat': 'ufo', title: c.ufoName });
  m.append(pinMark('ufo', icon('ufo', 2, 'px-icon ufo-icon')), leftSpan(c.hoursLeft, `c:${c.id}`, 'until geo-until'));
  m.addEventListener('click', () => cb.onFocus({ type: 'contact', id: c.id }));
  return place(m, vm, c.regionId, 0, -30) ? m : null;
}

function mapView(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks, canvas: HTMLCanvasElement): HTMLElement {
  const frame = el('div', 'geo-frame');
  frame.dataset.term = '■ 지구 작전지도 · 평면 도법 · 실시간 감시';
  const map = el('div', 'geo-map');
  canvas.onclick = (e) => cb.onMapClick(e.clientX, e.clientY);
  map.append(canvas);

  const overlay = el('div', 'geo-overlay');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('geo-leaders');
  svg.setAttribute('aria-hidden', 'true');
  overlay.append(svg);
  for (const r of vm.regions) {
    const label = el('button', `geo-label${r.id === ui.selectedRegionId ? ' selected' : ''}${r.left ? ' left' : ''}`, undefined, {
      type: 'button',
      'data-region': r.id,
    });
    label.append(el('span', 'geo-name', r.name), r.left ? el('span', 'left-stamp', '협약 이탈') : panicBar(r.panic, 'mini-panic'));
    label.addEventListener('click', () => cb.onSelectRegion(r.id));
    if (place(label, vm, r.id)) overlay.append(label);
  }
  if (vm.hqRegionId) {
    const hq = el('div', 'geo-hq', undefined, { title: '본부' });
    hq.append(pixelImg('emblem', EMBLEM, 1, 'hq-emblem'), el('span', undefined, '본부'));
    if (place(hq, vm, vm.hqRegionId, 0, 20)) overlay.append(hq);
  }
  // 핀은 중요한 순서로 넣는다: arrangePins 가 앞의 핀에게 좋은 자리를 먼저 준다
  for (const p of sortMissions(vm.missions)) {
    const pin = missionPin(p, vm, ui, cb);
    if (pin) overlay.append(pin);
  }
  for (const c of vm.contacts) {
    const m = contactPin(c, vm, ui, cb);
    if (m) overlay.append(m);
  }
  map.append(overlay);
  const card = focusCard(vm, ui, cb);
  if (card) map.append(card);
  frame.append(map);
  return frame;
}

/**
 * 지도 위 핀 자리 다시 잡기 (DOM 이 붙은 뒤·크기가 바뀔 때 화면이 부른다). 이름표·본부 표지는 피하고, 북쪽 끝 핀은 안으로 밀어 넣으며,
 * 기준점에서 떨어진 핀은 연결선을 긋는다.
 */
export function arrangePins(root: HTMLElement): void {
  const overlay = root.querySelector<HTMLElement>('.geo-overlay');
  if (!overlay) return;
  const W = overlay.clientWidth;
  const H = overlay.clientHeight;
  if (W === 0 || H === 0) return;
  const base = overlay.getBoundingClientRect();
  const sx = base.width / W || 1;
  const rel = (n: Element): Rect => {
    const r = n.getBoundingClientRect();
    return { x: (r.left - base.left) / sx, y: (r.top - base.top) / sx, w: r.width / sx, h: r.height / sx };
  };
  const obstacles: Rect[] = [];
  overlay.querySelectorAll('.geo-label, .geo-hq').forEach((n) => obstacles.push(rel(n)));
  // 지역 상세 카드(왼쪽 아래 고정)는 피하고, 브리핑 카드는 잠깐 뜨는 것이라 피하지 않는다(핀이 제 지역에서 멀어지지 않게)
  const card = root.querySelector('.focus-card.region-box');
  if (card) obstacles.push(rel(card));
  const nodes = Array.from(overlay.querySelectorAll<HTMLElement>('.geo-pin'));
  const boxes: PinBox[] = nodes.map((n, i) => ({
    id: String(i),
    ax: Number(n.dataset.ax) * W,
    ay: Number(n.dataset.ay) * H,
    w: n.offsetWidth,
    h: n.offsetHeight,
  }));
  const placed = layoutPins(boxes, obstacles, W, H);
  const svg = overlay.querySelector('svg.geo-leaders');
  svg?.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg?.replaceChildren();
  placed.forEach((p, i) => {
    const n = nodes[i];
    n.style.left = `${p.x.toFixed(1)}px`;
    n.style.top = `${p.y.toFixed(1)}px`;
    n.classList.add('placed');
    if (!p.leader || !svg) return;
    const b = boxes[i];
    const end = nearestEdgePoint(p, b.ax, b.ay);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', b.ax.toFixed(1));
    line.setAttribute('y1', b.ay.toFixed(1));
    line.setAttribute('x2', end.x.toFixed(1));
    line.setAttribute('y2', end.y.toFixed(1));
    line.setAttribute('class', `leader cat-${n.dataset.cat ?? 'general'}`);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', b.ax.toFixed(1));
    dot.setAttribute('cy', b.ay.toFixed(1));
    dot.setAttribute('r', '3');
    dot.setAttribute('class', 'leader-dot');
    svg.append(line, dot);
  });
}

function covPips(covered: number, total: number): HTMLElement {
  const pips = el('span', 'cov-pips', undefined, { title: `권역 위성 ${covered}/${total}` });
  for (let i = 0; i < total; i++) pips.append(el('i', i < covered ? 'on' : undefined));
  return pips;
}

/** 지도 아래 한 줄: 범례(작전 종류 모양·공포 색) + 권역 위성 현황 + 전 지구 요약 */
function mapFooter(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement {
  const foot = el('div', 'map-foot');
  const lg = el('div', 'geo-legend');
  for (const cat of CATEGORY_ORDER) {
    const item = el('span', `lg-item lg-cat cat-${cat}`, undefined, { 'data-legend': cat });
    item.append(pinMark(cat, cat === 'ufo' ? icon('ufo', 1) : cat === 'story' ? '★' : cat === 'crash' ? '추' : cat === 'supply' ? '자' : cat === 'general' ? '!' : '', undefined, 'pin-mark lg-mark'), el('small', undefined, CATEGORY_META[cat].label));
    lg.append(item);
  }
  const sw = el('span', 'lg-item lg-panic');
  sw.append(el('small', undefined, '공포'));
  for (let p = 0; p <= PANIC_MAX; p++) sw.append(el('i', `lg-swatch p${p}`, undefined, { title: panicLabel(p as PanicLevel) }));
  lg.append(sw);

  const zones = el('div', 'zone-strip');
  for (const a of vm.areas) {
    const selected = regionById(vm, ui.selectedRegionId)?.area === a.id;
    const z = button('', () => {
      const first = regionsOfArea(vm, a.id)[0];
      if (first) cb.onSelectRegion(first.id);
    }, `zone-chip${a.bonusActive ? ' full' : ''}${selected ? ' selected' : ''}`);
    z.dataset.area = a.id;
    z.title = `${a.name} 권역 보너스 · ${a.bonusName}: ${a.bonusDesc}`;
    z.append(el('b', undefined, a.name), covPips(a.covered, a.total));
    zones.append(z);
  }
  const avg = averagePanic(vm);
  const world = el('span', 'world-sum', `평균 공포 ${avg.toFixed(1)} · 탐지 ${vm.satellites.active}/${vm.regions.length} · 공포 4+ ${vm.regions.filter((x) => !x.left && x.panic >= 4).length}곳`);
  if (avg >= 3) world.classList.add('warn');
  foot.append(lg, zones, world);
  return foot;
}

// ---------- 지도 위 카드: 브리핑(작전·비행체) 또는 지역 상세 ----------

/** 카드를 지도 왼쪽/오른쪽 어디에 붙일지: 대상 지점의 반대편 */
function dockSide(x: number | undefined): 'left' | 'right' {
  return x !== undefined && x > 0.55 ? 'left' : 'right';
}

function factList(rows: [string, string | HTMLElement, string?][]): HTMLElement {
  const dl = el('dl', 'brief-facts');
  for (const [k, v, cls] of rows) {
    const dd = el('dd', cls || undefined);
    if (typeof v === 'string') dd.textContent = v;
    else dd.append(v);
    dl.append(el('dt', undefined, k), dd);
  }
  return dl;
}

function riskPips(d: 1 | 2 | 3 | undefined): HTMLElement {
  const s = el('span', `risk risk-${d ?? 0}`);
  for (let i = 1; i <= 3; i++) s.append(el('i', d !== undefined && i <= d ? 'on' : undefined));
  s.append(el('span', undefined, riskLabel(d)));
  return s;
}

function cardShell(kind: string, side: 'left' | 'right', term: string, cb: CommandCallbacks, closable: boolean): { card: HTMLElement; body: HTMLElement } {
  const card = el('section', `focus-card ${kind} dock-${side}`, undefined, { 'aria-label': term });
  const head = el('div', 'focus-term');
  head.append(el('span', 'term-label', term));
  if (closable) {
    const x = button('✕', () => cb.onFocus(null), 'focus-close');
    x.title = '닫기 (Esc)';
    x.dataset.sfx = 'ui_back';
    head.append(x);
  }
  const body = el('div', 'focus-body');
  card.append(head, body);
  return { card, body };
}

function missionBrief(vm: CommandViewModel, p: MissionPinView, cb: CommandCallbacks): HTMLElement {
  const r = regionById(vm, p.regionId);
  const a = r ? areaById(vm, r.area) : null;
  const cat = missionCategory(p);
  const { card, body } = cardShell(`brief brief-${cat}`, dockSide(r?.mapX), `■ 작전 브리핑 · ${CATEGORY_META[cat].label}`, cb, true);
  card.dataset.brief = p.id;
  const head = el('div', 'brief-head');
  const titles = el('div');
  titles.append(el('small', 'brief-origin', `${ORIGIN_NAMES[p.origin]}${p.chapter !== undefined ? ` · ${p.chapter}장` : ''}`), el('h2', undefined, p.title));
  head.append(pinMark(cat, pinGlyph(p), p.origin, 'pin-mark brief-mark'), titles);
  body.append(head);
  const where = `${r?.name ?? p.regionId}${a ? ` · ${a.name} 권역` : ''}`;
  body.append(
    factList([
      ['지역', p.site ? `${where} — ${p.site}` : where],
      ['목표', KIND_OBJECTIVES[p.kind]],
      ['위험도', riskPips(p.difficulty)],
      ['남은 시간', p.hoursLeft === null ? '시한 없음' : formatRemaining(p.hoursLeft), p.hoursLeft !== null && p.hoursLeft <= URGENT_HOURS ? 'bad' : ''],
    ]),
  );
  const rw = el('div', 'brief-rewards');
  rw.append(el('small', undefined, '예상 보상'));
  const chips = el('div', 'rewards');
  if (p.gains) {
    // 모자란 재료를 채우는 보상을 앞에, 받으면 막힌 것이 열리면 "해금", 스토리 관문이면 "스토리"를 붙인다 (결정 51)
    for (const g of p.gains) {
      const chip = el('span', `chip reward${g.short ? ' need' : ''}`, `${g.name} +${g.amount}`);
      const tag = g.story && g.short ? '스토리' : g.unlocks ? '해금' : g.short ? '부족' : '';
      if (tag) chip.append(el('b', 'gain-tag', tag));
      chips.append(chip);
    }
    if (p.staffText) chips.append(el('span', 'chip reward', p.staffText));
    if (p.gains.length === 0 && !p.staffText) chips.append(el('span', 'muted', '없음'));
  } else {
    for (const t of p.rewardsText) chips.append(el('span', 'chip reward', t));
    if (p.rewardsText.length === 0) chips.append(el('span', 'muted', '없음'));
  }
  rw.append(chips);
  body.append(rw);
  // 공포가 오르거나 사라지는 작전만 위기 색 (스토리는 기다려도 사라지지 않는다)
  const ig = el('div', `brief-ignore${p.origin !== 'story' ? ' has-cost' : ''}`);
  ig.append(el('small', undefined, '방치하면'), el('span', undefined, ignoreText(vm, p)));
  body.append(ig);
  if (p.groupId) body.append(el('p', 'brief-note', '같은 납치 묶음에서 한 곳만 대응할 수 있다. 나머지는 미대응으로 처리된다.'));
  for (const n of p.notes ?? []) body.append(el('p', 'brief-note', n));
  const go = el('div', 'brief-actions');
  const launch = button('', () => (cb.onLaunchMission ? cb.onLaunchMission(p.id) : cb.onShortcut('ops')), 'brief-go primary');
  launch.dataset.briefAction = 'launch';
  launch.append(el('span', undefined, '출격 준비로'), el('small', undefined, 'Enter'));
  const close = button('닫기', () => cb.onFocus(null), 'brief-close');
  close.dataset.sfx = 'ui_back';
  go.append(launch, close);
  card.append(go);
  return card;
}

function contactBrief(vm: CommandViewModel, c: ContactView, cb: CommandCallbacks): HTMLElement {
  const r = regionById(vm, c.regionId);
  const { card, body } = cardShell('brief brief-ufo', dockSide(r?.mapX), '■ 대공 감시 · 비행체 신호', cb, true);
  card.dataset.brief = c.id;
  const head = el('div', 'brief-head');
  const titles = el('div');
  titles.append(el('small', 'brief-origin', `비행체 · ${PURPOSE_NAMES[c.purpose]}`), el('h2', undefined, c.ufoName));
  head.append(pinMark('ufo', icon('ufo', 2), undefined, 'pin-mark brief-mark'), titles);
  body.append(head);
  const rows: [string, string, string?][] = [
    ['위치', `${r?.name ?? c.regionId} 상공`],
    ['목표', '요격 — 공중전으로 격추하면 추락지 회수 작전이 생긴다'],
    ['접촉 가능', formatRemaining(c.hoursLeft), c.hoursLeft <= URGENT_HOURS ? 'bad' : ''],
  ];
  if (c.bossHpFrac < 1) rows.push(['남은 내구', `${Math.round(c.bossHpFrac * 100)}%`]);
  rows.push(['방치하면', '신호가 사라진다 · 착륙하면 착륙지 작전이 생길 수 있다']);
  if (!c.interceptable) rows.push(['요격', '그 권역에 출격 가능한 요격기 없음', 'warn']);
  body.append(factList(rows));
  const go = el('div', 'brief-actions');
  const launch = button('', () => cb.onContact?.(c.id), 'brief-go primary', !cb.onContact || !c.interceptable);
  launch.dataset.briefAction = 'intercept';
  launch.append(el('span', undefined, '요격 준비'), el('small', undefined, 'Enter'));
  const close = button('닫기', () => cb.onFocus(null), 'brief-close');
  close.dataset.sfx = 'ui_back';
  go.append(launch, close);
  card.append(go);
  return card;
}

function regionCard(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement | null {
  const r = regionById(vm, ui.selectedRegionId);
  if (!r) return null;
  const a = areaById(vm, r.area);
  // 지역 상세는 늘 지도 왼쪽 아래(남태평양, 거의 바다)에 작게 붙는다. 브리핑만 대상 반대편 위에 크게 뜬다
  const { card, body } = cardShell('region-box', 'left', '■ 지역 상세', cb, false);
  const head = el('div', 'region-head');
  head.append(el('h2', undefined, r.name), el('span', 'zone-name', a ? `${a.name} 권역` : r.area));
  if (r.id === vm.hqRegionId) head.append(el('span', 'tag tag-hq', '본부'));
  body.append(head);
  if (r.left) {
    body.append(el('div', 'left-banner', '협약 이탈 — 지원금·인력 보상 없음'));
  } else {
    const panic = el('div', 'region-panic');
    panic.append(el('small', undefined, '공포'), panicBar(r.panic, 'panic-bar big'), el('b', `panic-text p${r.panic}`, `${r.panic} · ${panicLabel(r.panic)}`));
    body.append(panic);
  }
  const dl = el('dl', 'region-facts');
  const fact = (k: string, v: string, cls = ''): void => {
    dl.append(el('dt', undefined, k), el('dd', cls || undefined, v));
  };
  fact(
    '정찰 위성',
    r.satellite === 'active' ? '가동 중 — 비행체 탐지' : r.satellite === 'launching' ? '궤도 진입 중' : '없음 — 비행체 탐지 불가',
    r.satellite === 'active' ? 'good' : r.satellite === 'none' ? 'warn' : '',
  );
  fact('월 지원금', r.satellite === 'active' ? `+${r.funding}` : `${r.funding} (위성 필요)`, r.satellite === 'active' ? 'good' : 'muted');
  fact('방치 표시', r.neglected ? '있음 — 공포 5면 월말 이탈' : '없음', r.neglected ? 'bad' : 'muted');
  body.append(dl);

  if (!r.left && r.satellite === 'none') {
    const block = satelliteBlockReason(vm, r);
    const launch = el('div', 'sat-launch');
    const b = button('', () => cb.onLaunchSatellite(r.id), 'sat-btn', block !== null);
    b.append(icon('satellite', 2), el('span', undefined, '위성 발사'), el('small', undefined, `재고 ${vm.satellites.inStock}`));
    launch.append(b, el('small', block ? 'warn' : 'muted', block ?? '2일 뒤 가동 · 공포 −2 · 월 지원금'));
    body.append(launch);
  }
  if (a) {
    const bonus = el('div', `zone-bonus${a.bonusActive ? ' full' : ''}`, undefined, { title: `권역 보너스 · ${a.bonusName}: ${a.bonusDesc}` });
    bonus.append(el('small', undefined, `권역 보너스 · ${a.bonusName}${a.startArea ? ' · 시작' : ''}`), covPips(a.covered, a.total));
    body.append(bonus);
  }
  return card;
}

/** 열린 브리핑이 있으면 브리핑, 없으면 선택 지역 상세 */
function focusCard(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement | null {
  if (ui.focus?.type === 'mission') {
    const p = vm.missions.find((m) => m.id === ui.focus!.id);
    if (p) return missionBrief(vm, p, cb);
  } else if (ui.focus?.type === 'contact') {
    const c = vm.contacts.find((x) => x.id === ui.focus!.id);
    if (c) return contactBrief(vm, c, cb);
  }
  return regionCard(vm, ui, cb);
}

// ---------- 아래: 기지 바로가기·감시 진행 ----------

function bottomBar(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement {
  const bottom = el('footer', 'cmd-bottom');
  const nav = el('nav', 'shortcuts', undefined, { 'aria-label': '기지 시설 바로가기' });
  for (const s of vm.shortcuts ?? DEFAULT_SHORTCUTS) {
    const b = button('', () => cb.onShortcut(s.id), `sc-btn${s.alert ? ' alert' : ''}`, !!s.disabled);
    b.dataset.shortcut = s.id;
    b.append(icon(s.id, 3, 'px-icon sc-icon'), el('span', 'sc-label', s.label));
    if (s.note) b.append(el('span', 'sc-note', s.note));
    nav.append(b);
  }

  const scan = el('div', `scan-box${vm.running ? ' scanning' : ''}`);
  const speeds = el('div', 'scan-speeds', undefined, { role: 'group', 'aria-label': '감시 속도' });
  SCAN_SPEEDS.forEach((h, i) => {
    const b = button(`×${i + 1}`, () => cb.onSpeed(i as ScanSpeedIndex), `speed-btn${ui.speed === i ? ' active' : ''}`);
    b.title = `실시간 1초에 ${h}시간`;
    b.dataset.speed = String(i);
    speeds.append(b);
  });
  const btn = button('', () => cb.onToggleScan(), 'scan-btn', vm.alerts.length > 0);
  const radar = el('span', 'scan-radar', undefined, { 'aria-hidden': 'true' });
  radar.append(el('i'));
  btn.append(radar, el('span', 'scan-text', vm.running ? '감시 중지' : '감시 진행'), el('small', undefined, 'Space'));
  scan.append(speeds, btn);
  bottom.append(nav, scan);
  return bottom;
}

// ---------- 사건 카드 ----------

function contactFacts(alert: AlertView, vm: CommandViewModel): HTMLElement | null {
  const c = vm.contacts.find((x) => x.id === alert.targetId);
  if (!c) return null;
  const dl = el('dl', 'ev-facts');
  const add = (k: string, v: string): void => {
    dl.append(el('dt', undefined, k), el('dd', undefined, v));
  };
  add('위치', `${regionById(vm, c.regionId)?.name ?? c.regionId} 상공`);
  add('비행체', c.ufoName);
  add('비행 목적', PURPOSE_NAMES[c.purpose]);
  add('접촉 가능', formatRemaining(c.hoursLeft));
  if (c.bossHpFrac < 1) add('남은 내구', `${Math.round(c.bossHpFrac * 100)}%`);
  if (!c.interceptable) add('요격', '그 권역에 출격 가능한 요격기 없음');
  return dl;
}

function missionCards(alert: AlertView, vm: CommandViewModel): HTMLElement | null {
  const pins = vm.missions.filter((m) => m.groupId !== undefined && m.groupId === alert.targetId);
  if (pins.length === 0) return null;
  const cards = el('div', 'ev-missions');
  for (const p of pins) {
    const r = regionById(vm, p.regionId);
    const a = r ? areaById(vm, r.area) : null;
    const card = el('div', `ev-mission pin-${p.origin}`, undefined, { 'data-pin': p.id });
    const head = el('div', 'ev-mission-head');
    head.append(pinMark(missionCategory(p), pinGlyph(p), p.origin, 'pin-mark list-mark'), el('b', undefined, r?.name ?? p.regionId));
    card.append(head, el('small', 'muted', a ? `${a.name} 권역` : ''), el('p', undefined, p.title));
    const rw = el('div', 'rewards');
    for (const t of p.rewardsText) rw.append(el('span', 'chip reward', t));
    card.append(rw);
    if (r) {
      const pr = el('div', 'ev-panic');
      pr.append(el('small', undefined, '현재 공포'), panicBar(r.panic, 'mini-panic'));
      card.append(pr);
    }
    if (p.hoursLeft !== null) card.append(el('small', 'deadline', `대응 시한 ${formatRemaining(p.hoursLeft)}`));
    const pen = panicPreviewText(vm, p.panicIfIgnored);
    if (pen) card.append(el('small', 'penalty', `미대응 공포: ${pen}`));
    cards.append(card);
  }
  return cards;
}

function reportPaper(r: MonthlyReportView, vm: CommandViewModel): HTMLElement {
  const paper = el('div', 'report-paper');
  const head = el('div', 'report-head');
  head.append(el('div', 'report-title', `방위 협약 월간 평가 · ${r.month}개월 차`), el('div', `grade-stamp grade-${r.grade}`, r.grade, { 'aria-label': `평가 등급 ${r.grade}` }));
  paper.append(head);
  const table = el('table', 'report-table');
  const thead = el('thead');
  const hr = el('tr');
  for (const h of ['지역', '공포', '위성', '지원금']) hr.append(el('th', undefined, h));
  thead.append(hr);
  table.append(thead);
  const tbody = el('tbody');
  for (const a of vm.areas) {
    const rows = r.rows.filter((row) => regionById(vm, row.regionId)?.area === a.id);
    if (rows.length === 0) continue;
    const zr = el('tr', 'zone-line');
    zr.append(el('td', undefined, `${a.name} 권역`, { colspan: '4' }));
    tbody.append(zr);
    for (const row of rows) {
      const tr = el('tr', row.left ? 'left' : undefined);
      const delta = row.panicAfter - row.panicBefore;
      tr.append(
        el('td', undefined, regionById(vm, row.regionId)?.name ?? row.regionId),
        el('td', delta < 0 ? 'good' : delta > 0 ? 'bad' : undefined, `${row.panicBefore} → ${row.panicAfter}`),
        el('td', undefined, row.satellite ? '●' : '—'),
        el('td', undefined, row.left ? '이탈' : row.funding > 0 ? `+${row.funding}` : '0'),
      );
      tbody.append(tr);
    }
  }
  table.append(tbody);
  const cols = el('div', 'report-cols');
  const side = el('div', 'report-side');
  cols.append(table, side);
  paper.append(cols);
  const total = reportFunding(r);
  const net = total - r.upkeep;
  const sum = el('dl', 'report-sum');
  sum.append(
    el('dt', undefined, '기본 지원금'),
    el('dd', undefined, `+${r.baseFunding}`),
    el('dt', undefined, '지역 지원금'),
    el('dd', undefined, `+${total - r.baseFunding}`),
    el('dt', undefined, '시설·기체 유지비'),
    el('dd', 'bad', `−${r.upkeep}`),
    el('dt', 'total', '순수입'),
    el('dd', 'total', `${net >= 0 ? '+' : ''}${net}`),
    el('dt', undefined, '인력 보충'),
    el('dd', undefined, `과학자 +${r.scientistsGained} · 기술자 +${r.engineersGained}`),
  );
  side.append(el('b', 'report-sub', '정산'), sum, el('b', 'report-sub', '다음 달 경고'));
  if (r.warnings.length > 0) {
    const w = el('ul', 'report-warn');
    for (const t of r.warnings) w.append(el('li', undefined, t));
    side.append(w);
  } else {
    side.append(el('p', 'report-ok', '이탈 위험 지역 없음'));
  }
  return paper;
}

/** 연구 완료: 큰 그림 옆에 보고서와 열린 것 (결정 68) */
function researchResult(id: string): HTMLElement | null {
  const def = findResearch(id);
  const pic = researchPicture(id, { size: 'hero', label: true });
  if (!def || !pic) return null;
  const box = el('div', 'ev-research');
  const text = el('div', 'ev-research-text');
  for (const t of def.report) text.append(el('p', undefined, t));
  const opens = opensList('이 연구로 열린 것', def.unlocks.map(unlockItem).filter((u): u is UnlockItemView => u !== null));
  if (opens) text.append(opens);
  box.append(pic, text);
  return box;
}

/** 사건 종류별 덧붙임 (확장: 7.7은 납치 선택·월간 보고를 별도 화면으로 두지만, 카드 안에서 바로 보여 준다) */
function alertExtra(alert: AlertView, vm: CommandViewModel): HTMLElement | null {
  if ((alert.type === 'ufoDetected' || alert.type === 'ufoLanded') && alert.targetId) return contactFacts(alert, vm);
  if (alert.type === 'abduction' && alert.targetId) return missionCards(alert, vm);
  if (alert.type === 'researchDone' && alert.targetId) return researchResult(alert.targetId);
  if (alert.type === 'monthlyReport' && vm.report) return reportPaper(vm.report, vm);
  return null;
}

function alertModal(alert: AlertView, vm: CommandViewModel, cb: CommandCallbacks): HTMLElement {
  const meta = ALERT_META[alert.type];
  const queued = vm.alerts.length - 1;
  const back = el('div', 'cmd-modal', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': alert.title });
  const card = el('div', `panel event-card ev-${alert.type}${meta.danger ? ' danger' : ''}`);
  card.dataset.term = meta.term;
  card.dataset.alert = alert.id;
  const head = el('div', 'ev-head');
  head.append(icon(meta.icon, 4, 'px-icon ev-icon'));
  const titles = el('div');
  titles.append(el('h2', undefined, alert.title), el('span', 'ev-time', `${dateText(vm.clock)} ${timeOfDay(vm.clock.hour)}${queued > 0 ? ` · 대기 보고 ${queued}건` : ''}`));
  head.append(titles);
  const body = el('div', 'ev-body');
  // 여러 줄이면 첫 줄을 크게(핵심), 나머지는 설명으로
  alert.body.forEach((line, i) => body.append(el('p', i === 0 && alert.body.length > 1 ? 'ev-big' : 'ev-lead', line)));
  const extra = alertExtra(alert, vm);
  if (extra) body.append(extra);
  const opts = el('div', 'buttons ev-options');
  const target = vm.contacts.find((c) => c.id === alert.targetId);
  alert.actions.forEach((a, i) => {
    const blocked = a.id === 'openIntercept' && target !== undefined && !target.interceptable;
    const b = button(a.label, () => cb.onAct(alert.id, a.id), `ev-opt${i === 0 ? ' primary' : ''}`, blocked);
    b.dataset.action = a.id;
    opts.append(b);
  });
  card.append(head, body, opts);
  back.append(card);
  return back;
}

// ---------- 전체 ----------

export function renderCommand(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks, mapCanvas: HTMLCanvasElement): HTMLElement {
  const root = el('div', `command${vm.running ? ' is-scanning' : ''}${alarmActive(vm) ? ' alarm' : ''}`);
  const center = el('main', 'cmd-center');
  center.append(mapView(vm, ui, cb, mapCanvas), mapFooter(vm, ui, cb));
  root.append(topBar(vm, cb), leftPanel(vm, ui, cb), center, bottomBar(vm, ui, cb));
  if (vm.alerts.length > 0) root.append(alertModal(vm.alerts[0], vm, cb));
  return root;
}

/** 시각·남은 시간 글자만 고친다 (구조가 같은 새 뷰 모델이 올 때, 매 프레임 가능) */
export function updateLive(root: HTMLElement, vm: CommandViewModel): void {
  const set = (sel: string, text: string): void => {
    const n = root.querySelector(sel);
    if (n && n.textContent !== text) n.textContent = text;
  };
  set('[data-live="date"]', dateText(vm.clock));
  set('[data-live="time"]', timeOfDay(vm.clock.hour));
  set('[data-live="report"]', reportLeftText(vm));
  const fill = root.querySelector<HTMLElement>('[data-live="month"]');
  if (fill) fill.style.width = `${(monthProgress(vm.clock) * 100).toFixed(1)}%`;
  const left = new Map<string, number>();
  for (const c of vm.contacts) left.set(`c:${c.id}`, c.hoursLeft);
  for (const m of vm.missions) if (m.hoursLeft !== null) left.set(`m:${m.id}`, m.hoursLeft);
  for (const s of vm.scheduled) left.set(`s:${s.id}`, s.hoursLeft);
  root.querySelectorAll<HTMLElement>('[data-left]').forEach((n) => {
    const h = left.get(n.dataset.left ?? '');
    if (h === undefined) return;
    const text = formatRemaining(h);
    if (n.textContent !== text) n.textContent = text;
    n.classList.toggle('urgent', h <= URGENT_HOURS);
  });
}
