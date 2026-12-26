// 지휘소 화면: "뷰 모델(7.7) + 화면 선택 상태 → DOM" 순수 렌더 함수. 상태를 바꾸지 않고, 사용자의 행동은 콜백으로만 알린다.
// 시각과 남은 시간만 바뀌면 updateLive 로 그 글자만 고친다(전체 다시 그리기 없음, model.structureKey 참고).
// 화면 톤은 현장 작전 단말기(style.css)를 따르고, 카툰 느낌(굵은 외곽선·통통한 버튼·밝은 색)은 command.css 에 둔다.
// 원작 지휘 화면의 배치·배색·아이콘은 모사하지 않는다(04 문서 7.1).
import { CRASH_GOAL } from '../../content/crashMission';
import { DEBRIS_GOAL } from '../../content/debrisMission';
import { LANDING_GOAL } from '../../content/landingMission';
import { EMBLEM, type IconId } from './icons';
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
  hqCount,
  formatRemaining,
  ignoreText,
  missionCategory,
  monthProgress,
  panicLabel,
  regionById,
  regionsOfArea,
  riskLabel,
  satelliteBlockReason,
  sortMissions,
  timeOfDay,
  unreadNews,
  type CommandActionId,
  type CommandUiState,
  type CommandViewModel,
  type ContactView,
  type HqItemView,
  type ListTab,
  type MissionCategory,
  type MissionFilter,
  type MissionOrigin,
  type MissionPinView,
  type NewsView,
  type PanicLevel,
  type ScanSpeedIndex,
  type ScheduledKind,
  type ScheduledView,
  type ShortcutId,
} from './model';
import { pixelImg } from './pixel';
import { alienPicture, itemPicture, researchPicture } from '../art/artView';
import type { MissionIntelView } from '../base/missionIntel';
import { PROGRESS_KIND_NAMES, itemSummary, leftLabel, type FinishedItem, type IdleItem, type ProgressGo, type ProgressItem, type ProgressPic } from '../progress/model';
import { progressPic } from '../progress/picView';
import { contactCanvas, contactNote } from './contactScene';
import { alarmActive, alertModal, ICONS_BY_NEWS } from './eventCard';
import { button, el, icon, panicBar, pinGlyph, pinMark } from './parts';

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
  /** 작전 브리핑의 현장 그림 칸 (작전실과 같은 그림). 없으면 그림 없이 글만 */
  missionScene?(missionId: string, className?: string): HTMLElement | null;
  /** 대원 초상 (사건 카드의 대원 그림). 없으면 그리지 않는다 */
  soldierFace?(soldierId: string): HTMLElement | null;
  onFilter(filter: MissionFilter): void;
  onListTab(tab: ListTab): void;
  /** 소식을 누름: 갈 곳이 있으면 그 화면, 없으면 그 지역 */
  onNews(n: NewsView): void;
  onShortcut(id: ShortcutId): void;
  /** 진행 상황 (결정 118): 화면 열기, 띠의 그림을 눌러 그 화면으로, 대원·파일럿·기체 그림 */
  onProgress?(): void;
  onProgressItem?(go: ProgressGo): void;
  progressPicture?(pic: ProgressPic): HTMLElement | null;
  /** '본부' 칸의 방금 끝난 연구를 누름 → 연구실 보고서 (결정 93) */
  onResearchReport?(researchId: string): void;
  onAct(alertId: string, actionId: CommandActionId, targetId?: string): void;
  onLaunchSatellite(regionId: string): void;
  onExit(): void;
}

export { alarmActive } from './eventCard';

/** 남은 시간 글자. key 는 updateLive 가 새 값을 찾는 열쇠 ("c:id" 비행체, "m:id" 미션, "s:id" 대기열) */
function leftSpan(hours: number, key: string, className = 'until'): HTMLElement {
  const s = el('span', className, formatRemaining(hours), { 'data-left': key });
  if (hours <= URGENT_HOURS) s.classList.add('urgent');
  return s;
}

const SCHEDULED_ICONS: Record<ScheduledKind, IconId> = {
  research: 'lab',
  manufacture: 'engineering',
  facility: 'build',
  excavation: 'build',
  satellite: 'satellite',
  transfer: 'hangar',
  repair: 'hangar',
  recruit: 'barracks',
  report: 'report',
};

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

/** '예정' 한 줄: 종류·이름·남은 시간, 진행률이 있으면 막대. 시설이 있으면 눌러서 간다 */
function scheduledItem(item: ScheduledView, cb: CommandCallbacks): HTMLElement {
  const li = el('li');
  const go = item.go;
  const row = go ? button('', () => cb.onShortcut(go), `q-item q-link q-${item.kind}`) : el('div', `q-item q-${item.kind}`);
  row.dataset.queue = item.id;
  const text = el('span', 'q-text');
  const kind = SCHEDULED_KIND_NAMES[item.kind];
  text.append(el('small', undefined, item.note && item.hoursLeft !== null ? `${kind} · ${item.note}` : kind), el('span', undefined, item.label));
  if (item.frac !== undefined) {
    const meter = el('span', 'q-meter', undefined, { role: 'img', 'aria-label': `진행 ${Math.round(item.frac * 100)}%` });
    const fill = el('i');
    fill.style.width = `${Math.round(item.frac * 100)}%`;
    meter.append(fill);
    text.append(meter);
  }
  row.append(icon(SCHEDULED_ICONS[item.kind]), text, item.hoursLeft === null ? el('span', 'until is-idle', item.note ?? '대기') : leftSpan(item.hoursLeft, `s:${item.id}`));
  li.append(row);
  return li;
}

/** '본부' 한 줄: 갈 곳이 있으면 단추 (시설 그림 또는 위기 표시 + 글) */
function hqItem(item: HqItemView, cb: CommandCallbacks): HTMLElement {
  const { go, regionId } = item;
  const act = go ? () => cb.onShortcut(go) : regionId ? () => cb.onSelectRegion(regionId) : null;
  const cls = `q-item hq-item${item.tone ? ` tone-${item.tone}` : ''}`;
  const row = act ? button('', act, `${cls} q-link`) : el('div', cls);
  row.dataset.hq = item.id;
  const text = el('span', 'q-text');
  if (item.tone) text.append(el('small', undefined, item.shortage ? '■ 부족' : item.tone === 'risk' ? '▲ 위기' : '● 주의'));
  text.append(el('b', undefined, item.text));
  if (item.detail) text.append(el('small', undefined, item.detail));
  if (!item.tone && go) row.append(icon(go));
  row.append(text);
  if (act) row.append(el('span', 'hq-go', '▶', { 'aria-hidden': 'true' }));
  const li = el('li');
  li.append(row);
  return li;
}

/** '본부' 칸 (결정 93): 본부 알림 · 다음에 할 일 · 위기·주의. 비어 있는 묶음은 그리지 않는다 */
function hqPanel(vm: CommandViewModel, cb: CommandCallbacks): HTMLElement {
  const list = el('ul', 'queue hq-list');
  const hq = vm.hq;
  if (hq && hq.notices.length + hq.finished.length > 0) {
    list.append(el('li', 'list-head', '본부 알림'));
    for (const t of hq.notices) list.append(el('li', 'hq-notice', t));
    for (const f of hq.finished) {
      const b = button('', () => cb.onResearchReport?.(f.id), 'q-item q-link hq-finished', !cb.onResearchReport);
      b.dataset.finished = f.id;
      const text = el('span', 'q-text');
      text.append(el('small', undefined, '연구 완료'), el('b', undefined, f.name), el('small', undefined, '보고서 보기'));
      b.append(researchPicture(f.id, { size: 'icon' }) ?? icon('lab'), text, el('span', 'hq-go', '▶', { 'aria-hidden': 'true' }));
      const li = el('li');
      li.append(b);
      list.append(li);
    }
  }
  if (hq && hq.todos.length > 0) {
    list.append(el('li', 'list-head', '다음에 할 일'));
    for (const t of hq.todos) list.append(hqItem(t, cb));
  }
  if (hq && hq.alerts.length > 0) {
    list.append(el('li', 'list-head', '위기 · 주의'));
    for (const a of hq.alerts) list.append(hqItem(a, cb));
  }
  if (hqCount(vm) === 0) list.append(el('li', 'empty', '급한 일 없음 — 작전을 고르거나 스캔(Space)으로 시간을 흘리세요'));
  return list;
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
  tabs.append(tab('hq', '본부', hqCount(vm)), tab('ops', '작전', opsCount), tab('queue', '예정', vm.scheduled.length), tab('news', '소식', ui.listTab === 'news' ? (vm.news ?? []).length : unreadNews(vm, ui)));
  box.append(tabs);

  if (ui.listTab === 'hq') {
    box.append(hqPanel(vm, cb));
  } else if (ui.listTab === 'queue') {
    const ql = el('ul', 'queue');
    if (vm.progress && cb.onProgress) {
      // 진행 상황 화면을 여는 단추 (결정 118): 같은 일들을 그림과 날짜 축으로 본다
      const open = button('', () => cb.onProgress?.(), 'q-item q-link q-progress');
      open.dataset.progress = 'queue';
      open.append(el('b', undefined, '진행 상황 한눈에 보기'), el('small', undefined, 'P'), el('span', 'hq-go', '▶', { 'aria-hidden': 'true' }));
      const li = el('li');
      li.append(open);
      ql.append(li);
    }
    for (const item of vm.scheduled) ql.append(scheduledItem(item, cb));
    if (vm.scheduled.length === 0) ql.append(el('li', 'empty', '예정된 사건 없음'));
    box.append(ql);
  } else if (ui.listTab === 'news') {
    const news = vm.news ?? [];
    const unread = unreadNews(vm, ui);
    const nl = el('ul', 'queue news-list');
    news.forEach((n, i) => {
      const li = el('li');
      const b = button('', () => cb.onNews(n), `alert-btn news-btn${i < unread ? ' unread' : ''}`);
      b.dataset.news = n.id;
      const text = el('span', 'news-text');
      text.append(el('span', 'news-when', n.when), el('b', undefined, n.title), el('small', undefined, n.text));
      b.append(icon(ICONS_BY_NEWS(n.type)), text);
      li.append(b);
      nl.append(li);
    });
    if (news.length === 0) nl.append(el('li', 'empty', '들어온 소식 없음'));
    box.append(nl);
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
    if (story.length + contacts.length + other.length === 0) al.append(el('li', 'empty', ui.filter === 'all' ? '보고된 작전 없음 — 스캔(Space)으로 시간을 흘리세요' : '해당하는 작전 없음'));
    box.append(al);
  }
  side.append(box);
  return side;
}

// ---------- 가운데: 지도 ----------

/**
 * 지구본 위 표지의 기준 지역을 적어 둔다. 실제 자리는 화면(commandScreen)이 매 프레임 투영해서 잡는다 (결정 74).
 * dx·dy 는 기준점에서 띄울 거리(px).
 */
function place(node: HTMLElement, vm: CommandViewModel, regionId: string, dx = 0, dy = 0): boolean {
  if (!vm.regions.some((r) => r.id === regionId)) return false;
  node.dataset.anchor = regionId;
  if (dx) node.dataset.dx = String(dx);
  if (dy) node.dataset.dy = String(dy);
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

/** 스캔 중 표시 (결정 88): 레이더 수, 흐르는 시각, 속도 */
function scanHud(vm: CommandViewModel, ui: CommandUiState): HTMLElement {
  const hud = el('div', 'scan-hud', undefined, { role: 'status' });
  const radar = el('span', 'scan-radar', undefined, { 'aria-hidden': 'true' });
  radar.append(el('i'));
  const sats = vm.regions.filter((r) => !r.left && r.satellite === 'active').length;
  const text = el('div', 'scan-hud-text');
  text.append(
    el('b', undefined, '스캔 중'),
    el('span', 'scan-hud-time', `${dateText(vm.clock)} ${timeOfDay(vm.clock.hour)}`, { 'data-live': 'scan-time' }),
    el('small', undefined, `레이더 ${1 + sats}곳(본부·위성 ${sats}) · 1초에 ${SCAN_SPEEDS[ui.speed]}시간`),
  );
  hud.append(radar, text);
  return hud;
}

/** 뒷면에 있는 작전·비행체를 알리는 가장자리 표시 (누르면 그쪽으로 돌린다) */
function edgeMark(kind: 'pin' | 'contact', id: string, cat: MissionCategory, glyph: string | HTMLElement, title: string, origin: MissionOrigin | undefined, cb: CommandCallbacks): HTMLElement {
  const b = el('button', `geo-edge cat-${cat}`, undefined, { type: 'button', title: `지구 반대편 — ${title}`, 'aria-label': `지구 반대편: ${title}` });
  b.dataset[kind === 'pin' ? 'edgePin' : 'edgeContact'] = id;
  b.append(pinMark(cat, glyph, origin, 'pin-mark edge-mark'), el('i', 'edge-arrow', undefined, { 'aria-hidden': 'true' }));
  b.addEventListener('click', () => cb.onFocus({ type: kind === 'pin' ? 'mission' : 'contact', id }));
  return b;
}

function mapView(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks, canvas: HTMLCanvasElement): HTMLElement {
  const frame = el('div', 'geo-frame');
  frame.dataset.term = vm.running ? '■ 지구본 · 스캔 중 — 레이더가 하늘을 훑는다' : '■ 지구본 · 끌어서 돌리기 · 휠 확대 · 실시간 감시';
  const map = el('div', 'geo-map');
  map.append(canvas);
  if (vm.running) map.append(scanHud(vm, ui));

  const overlay = el('div', 'geo-overlay');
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
  // 핀은 중요한 순서로 넣는다: 배치가 앞의 핀에게 좋은 자리를 먼저 준다
  const edges = el('div', 'geo-edges');
  for (const p of sortMissions(vm.missions)) {
    const pin = missionPin(p, vm, ui, cb);
    if (!pin) continue;
    overlay.append(pin);
    edges.append(edgeMark('pin', p.id, missionCategory(p), pinGlyph(p), p.title, p.origin, cb));
  }
  for (const c of vm.contacts) {
    const m = contactPin(c, vm, ui, cb);
    if (!m) continue;
    overlay.append(m);
    edges.append(edgeMark('contact', c.id, 'ufo', icon('ufo', 1, 'px-icon ufo-icon'), c.ufoName, undefined, cb));
  }
  overlay.append(edges);
  map.append(overlay);
  const card = focusCard(vm, ui, cb);
  if (card) map.append(card);
  map.append(globeControls());
  frame.append(map);
  return frame;
}

/** 지구본 조작 안내 (마우스·키보드). 눌러도 돌릴 수 있다 */
function globeControls(): HTMLElement {
  const box = el('div', 'globe-ctl', undefined, { role: 'group', 'aria-label': '지구본 조작' });
  for (const [key, label, title] of [
    ['left', '◀', '서쪽으로 돌리기 (←)'],
    ['right', '▶', '동쪽으로 돌리기 (→)'],
    ['up', '▲', '북쪽으로 (↑)'],
    ['down', '▼', '남쪽으로 (↓)'],
    ['in', '+', '확대 (+)'],
    ['out', '−', '축소 (−)'],
    ['home', '본부', '본부로 돌아가기 (H)'],
  ] as const) {
    const b = el('button', `globe-btn globe-${key}`, label, { type: 'button', title, 'aria-label': title });
    b.dataset.globe = key;
    box.append(b);
  }
  return box;
}

function covPips(covered: number, total: number): HTMLElement {
  const pips = el('span', 'cov-pips', undefined, { title: `권역 위성 ${covered}/${total}` });
  for (let i = 0; i < total; i++) pips.append(el('i', i < covered ? 'on' : undefined));
  return pips;
}

/** 떨어진 비행체의 작전은 종류(회수·돌입)보다 자세한 목표를 적는다 */
const SITE_GOALS: Partial<Record<MissionOrigin, string>> = { debris: `회수 — ${DEBRIS_GOAL}`, crash: `회수 — ${CRASH_GOAL}`, grounded: `강습 — ${LANDING_GOAL}` };

/** 지도 아래 한 줄: 범례(작전 종류 모양·공포 색) + 권역 위성 현황 + 전 지구 요약 */
function mapFooter(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement {
  const foot = el('div', 'map-foot');
  const lg = el('div', 'geo-legend');
  for (const cat of CATEGORY_ORDER) {
    const item = el('span', `lg-item lg-cat cat-${cat}`, undefined, { 'data-legend': cat });
    item.append(pinMark(cat, cat === 'ufo' ? icon('ufo', 1) : cat === 'story' ? '★' : cat === 'crash' ? '추' : cat === 'debris' ? '잔' : cat === 'grounded' ? '불' : cat === 'supply' ? '자' : cat === 'general' ? '!' : '', undefined, 'pin-mark lg-mark'), el('small', undefined, CATEGORY_META[cat].label));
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

/** 브리핑은 지도 왼쪽에 붙는다. 지구본은 대상을 가운데로 돌리며 오른쪽으로 비킨다 (결정 74) */
function dockSide(): 'left' | 'right' {
  return 'left';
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

/** 예상되는 적 (작전실과 같은 정보): 아는 적은 그림, 모르는 적은 "?" — 이름·모습을 드러내지 않는다 */
function briefThreats(intel: MissionIntelView): HTMLElement {
  const box = el('div', 'brief-threats');
  box.append(el('small', undefined, '예상되는 적'));
  const row = el('div', 'brief-threat-row');
  for (const t of intel.threats.slice(0, 7)) {
    const tile = el('span', `brief-threat${t.look ? '' : ' unknown'}${t.boss ? ' boss' : ''}`, undefined, { title: t.name ?? (t.boss ? '미확인 대형 신호' : '미확인 신호') });
    tile.dataset.threat = t.look ?? 'unknown';
    const pic = t.look ? alienPicture(t.look, { size: 'icon' }) : null;
    if (pic) tile.append(pic);
    else tile.append(el('b', undefined, '?'));
    row.append(tile);
  }
  const known = intel.threats.filter((t) => t.name).map((t) => t.name);
  const unknown = intel.threats.length - known.length;
  box.append(row, el('span', 'brief-threat-names', [...known.slice(0, 4), ...(known.length > 4 ? [`외 ${known.length - 4}종`] : []), ...(unknown > 0 ? [`미확인 ${unknown}종`] : [])].join(' · ') || '알려진 정보 없음'));
  return box;
}

function missionBrief(vm: CommandViewModel, p: MissionPinView, cb: CommandCallbacks): HTMLElement {
  const r = regionById(vm, p.regionId);
  const a = r ? areaById(vm, r.area) : null;
  const cat = missionCategory(p);
  const { card, body } = cardShell(`brief brief-${cat}`, dockSide(), `■ 작전 브리핑 · ${CATEGORY_META[cat].label}`, cb, true);
  card.dataset.brief = p.id;
  const head = el('div', 'brief-head');
  const titles = el('div');
  titles.append(el('small', 'brief-origin', `${ORIGIN_NAMES[p.origin]}${p.chapter !== undefined ? ` · ${p.chapter}장` : ''}`), el('h2', undefined, p.title));
  head.append(pinMark(cat, pinGlyph(p), p.origin, 'pin-mark brief-mark'), titles);
  // 현장 그림 (작전실과 같은 그림): 제목 위에 띠로
  const scene = cb.missionScene?.(p.id, 'brief-banner');
  if (scene) {
    card.classList.add('has-scene');
    body.append(scene);
  }
  body.append(head);
  const where = `${r?.name ?? p.regionId}${a ? ` · ${a.name} 권역` : ''}`;
  body.append(
    factList([
      ['지역', p.site ? `${where} — ${p.site}` : where],
      ['목표', SITE_GOALS[p.origin] ?? KIND_OBJECTIVES[p.kind]],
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
      const chip = el('span', `chip reward${g.short ? ' need' : ''}`);
      const item = p.intel?.rewards.find((r) => r.name === g.name && !r.masked);
      const pic = item ? itemPicture(item.key, { size: 'icon', className: 'reward-pic' }) : null;
      if (pic) chip.append(pic);
      chip.append(`${g.name} +${g.amount}`);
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
  if (p.intel) body.append(briefThreats(p.intel));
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
  const { card, body } = cardShell('brief brief-ufo', dockSide(), '■ 대공 감시 · 비행체 신호', cb, true);
  card.dataset.brief = c.id;
  const head = el('div', 'brief-head');
  const titles = el('div');
  titles.append(el('small', 'brief-origin', `비행체 · ${PURPOSE_NAMES[c.purpose]}`), el('h2', undefined, c.ufoName));
  head.append(pinMark('ufo', icon('ufo', 2), undefined, 'pin-mark brief-mark'), titles);
  // 기체 그림: 밤하늘의 비행체와 크기를 견줄 요격기. 마주친 적 없는 급은 윤곽만
  const scene = el('div', `brief-banner brief-contact${c.identified === false ? ' unknown' : ''}`);
  scene.append(contactCanvas(c.ufoClass, c.identified !== false, 'narrow'), el('span', 'contact-note', contactNote(c)));
  card.classList.add('has-scene');
  body.append(scene, head);
  const rows: [string, string, string?][] = [
    ['위치', `${r?.name ?? c.regionId} 상공`],
    ['목표', '요격 — 공중전으로 격추하면 추락지나 잔해를 회수하는 작전이 생긴다'],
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
  fact('방치 표시', r.neglected ? (r.satellite === 'active' ? '있음 — 위성이 있는 동안은 버틴다' : '있음 — 공포 5면 월말에 떠날 위험이 가장 크다') : '없음', r.neglected ? 'bad' : 'muted');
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

// ---------- 진행 띠 (결정 118): 지도 아래에 늘 보이는 한 줄 ----------

/** 띠에 그리는 수: 막 끝난 일·놀고 있는 자리·진행 중인 일. 자리가 모자라면 뒤쪽이 가려진다(전체는 진행 상황 화면) */
const STRIP_DONE_MAX = 3;
const STRIP_IDLE_MAX = 3;
const STRIP_ITEMS_MAX = 10;

function stripChip(cls: string, key: string, title: string, go: ProgressGo, cb: CommandCallbacks): HTMLButtonElement {
  const b = button('', () => cb.onProgressItem?.(go), `pchip ${cls}`);
  b.dataset.pchip = key;
  b.title = title;
  b.setAttribute('aria-label', title);
  return b;
}

/** 막 끝난 일: ✓ 표시 + "완료" 글 */
function doneChip(f: FinishedItem, cb: CommandCallbacks): HTMLElement {
  const b = stripChip('is-done', `fin:${f.id}`, `${PROGRESS_KIND_NAMES[f.kind]} 완료 · ${f.label} — 눌러서 가기`, f.go, cb);
  const slot = el('span', 'pchip-slot');
  slot.append(progressPic(f.pic, { person: cb.progressPicture, kind: f.kind }), el('i', 'pchip-check', '✓', { 'aria-hidden': 'true' }));
  const text = el('span', 'pchip-text');
  text.append(el('b', undefined, '완료'), el('small', undefined, f.label));
  b.append(slot, text);
  return b;
}

/** 놀고 있는 자리: 점선 칸 + "놀고 있음" 글. 지금 시킬 수 없는 자리는 흐리게 */
function idleChip(i: IdleItem, cb: CommandCallbacks): HTMLElement {
  const b = stripChip(`is-idle${i.ready ? '' : ' is-blocked'}`, `idle:${i.id}`, `${i.ready ? '놀고 있음' : '비어 있음'} · ${i.label} — ${i.detail} (${i.action})`, i.go, cb);
  const text = el('span', 'pchip-text');
  text.append(el('b', undefined, i.ready ? '놀고 있음' : '비어 있음'), el('small', undefined, `${i.label}${i.count !== undefined ? ` ×${i.count}` : ''}`));
  b.append(progressPic(i.pic), text);
  return b;
}

/** 진행 중인 일: 그림 + 남은 날 + 진행 막대. 기다림은 점선, 멈춤은 ■ */
function runChip(item: ProgressItem, cb: CommandCallbacks): HTMLElement {
  const mode = item.missionsLeft !== undefined ? 'missions' : item.state;
  const b = stripChip(`is-${mode}`, `item:${item.id}`, `${itemSummary(item)} — 눌러서 가기`, item.go, cb);
  const text = el('span', 'pchip-text');
  text.append(el('b', 'pchip-left', `${mode === 'stop' ? '■ ' : ''}${leftLabel(item)}`, { 'data-pleft': item.id }));
  const meter = el('span', `pchip-meter${item.frac === null || mode !== 'run' ? ' is-blank' : ''}`);
  const fill = el('i');
  if (item.frac !== null && mode === 'run') fill.style.width = `${Math.round(item.frac * 100)}%`;
  meter.append(fill);
  text.append(meter);
  b.append(progressPic(item.pic, { person: cb.progressPicture, kind: item.kind }), text);
  return b;
}

function progressStrip(vm: CommandViewModel, cb: CommandCallbacks): HTMLElement | null {
  const p = vm.progress;
  if (!p || !cb.onProgress) return null;
  const fresh = p.finished.filter((f) => f.fresh);
  const idle = p.idle.filter((i) => i.ready).length;
  const strip = el('section', `pstrip${fresh.length > 0 ? ' has-fresh' : ''}`, undefined, { 'aria-label': '진행 상황' });
  const open = button('', () => cb.onProgress?.(), 'pstrip-open');
  open.dataset.progress = 'open';
  open.title = '진행 상황 화면 열기 (P)';
  const counts = el('span', 'pstrip-counts');
  const count = (cls: string, label: string, n: number): void => {
    if (n === 0) return;
    const c = el('span', `pstrip-count ${cls}`);
    c.append(el('small', undefined, label), el('b', undefined, String(n)));
    counts.append(c);
  };
  count('is-done', '✓ 완료', fresh.length);
  count('is-idle', '놀고 있음', idle);
  count('is-run', '진행', p.items.length);
  if (counts.childElementCount === 0) counts.append(el('small', 'pstrip-none', '진행 중인 일 없음'));
  const title = el('span', 'pstrip-title');
  title.append(el('b', undefined, '진행 상황'), el('kbd', undefined, 'P'));
  open.append(title, counts);
  const chips = el('div', 'pstrip-chips');
  for (const f of fresh.slice(0, STRIP_DONE_MAX)) chips.append(doneChip(f, cb));
  for (const i of p.idle.slice(0, STRIP_IDLE_MAX)) chips.append(idleChip(i, cb));
  for (const i of p.items.slice(0, STRIP_ITEMS_MAX)) chips.append(runChip(i, cb));
  strip.append(open, chips);
  return strip;
}

// ---------- 아래: 기지 바로가기·감시 진행 ----------

function bottomBar(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement {
  const bottom = el('footer', 'cmd-bottom');
  const nav = el('nav', 'shortcuts', undefined, { 'aria-label': '기지 시설 바로가기' });
  for (const [i, s] of (vm.shortcuts ?? DEFAULT_SHORTCUTS).entries()) {
    const b = button('', () => cb.onShortcut(s.id), `sc-btn${s.alert ? ' alert' : ''}`, !!s.disabled);
    b.dataset.shortcut = s.id;
    b.title = `${s.label} (${i + 1}${s.id === 'build' ? ' 또는 B' : ''})`;
    b.append(icon(s.id, 3, 'px-icon sc-icon'), el('span', 'sc-label', s.label));
    if (s.note) b.append(el('span', 'sc-note', s.note));
    nav.append(b);
  }

  const scan = el('div', `scan-box${vm.running ? ' scanning' : ''}`);
  const speeds = el('div', 'scan-speeds', undefined, { role: 'group', 'aria-label': '스캔 속도' });
  SCAN_SPEEDS.forEach((h, i) => {
    const b = button(`×${i + 1}`, () => cb.onSpeed(i as ScanSpeedIndex), `speed-btn${ui.speed === i ? ' active' : ''}`);
    b.title = `실시간 1초에 ${h}시간`;
    b.dataset.speed = String(i);
    speeds.append(b);
  });
  const btn = button('', () => cb.onToggleScan(), 'scan-btn', vm.alerts.length > 0);
  const radar = el('span', 'scan-radar', undefined, { 'aria-hidden': 'true' });
  radar.append(el('i'));
  btn.append(radar, el('span', 'scan-text', vm.running ? '스캔 중지' : '스캔'), el('small', undefined, 'Space'));
  scan.append(speeds, btn);
  bottom.append(nav, scan);
  return bottom;
}

// ---------- 전체 ----------

export function renderCommand(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks, mapCanvas: HTMLCanvasElement): HTMLElement {
  const root = el('div', `command${vm.running ? ' is-scanning' : ''}${alarmActive(vm) ? ' alarm' : ''}`);
  const center = el('main', 'cmd-center');
  center.append(mapView(vm, ui, cb, mapCanvas), mapFooter(vm, ui, cb));
  const strip = progressStrip(vm, cb);
  if (strip) center.append(strip);
  root.append(topBar(vm, cb), leftPanel(vm, ui, cb), center, bottomBar(vm, ui, cb));
  if (vm.alerts.length > 0) root.append(alertModal(vm.alerts[0], vm, cb.onAct, cb));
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
  set('[data-live="scan-time"]', `${dateText(vm.clock)} ${timeOfDay(vm.clock.hour)}`);
  set('[data-live="report"]', reportLeftText(vm));
  const fill = root.querySelector<HTMLElement>('[data-live="month"]');
  if (fill) fill.style.width = `${(monthProgress(vm.clock) * 100).toFixed(1)}%`;
  const left = new Map<string, number>();
  for (const c of vm.contacts) left.set(`c:${c.id}`, c.hoursLeft);
  for (const m of vm.missions) if (m.hoursLeft !== null) left.set(`m:${m.id}`, m.hoursLeft);
  for (const s of vm.scheduled) if (s.hoursLeft !== null) left.set(`s:${s.id}`, s.hoursLeft);
  root.querySelectorAll<HTMLElement>('[data-left]').forEach((n) => {
    const h = left.get(n.dataset.left ?? '');
    if (h === undefined) return;
    const text = formatRemaining(h);
    if (n.textContent !== text) n.textContent = text;
    n.classList.toggle('urgent', h <= URGENT_HOURS);
  });
  // 진행 띠의 남은 날: 진행률이 없는 일(정비·휴식·궤도 진입)은 날이 바뀌어도 구조가 같아 여기서 고친다
  if (vm.progress) {
    const days = new Map(vm.progress.items.map((i) => [i.id, `${i.state === 'stop' && i.missionsLeft === undefined ? '■ ' : ''}${leftLabel(i)}`]));
    root.querySelectorAll<HTMLElement>('[data-pleft]').forEach((n) => {
      const text = days.get(n.dataset.pleft ?? '');
      if (text !== undefined && n.textContent !== text) n.textContent = text;
    });
  }
}
