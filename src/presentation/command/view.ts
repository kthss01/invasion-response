// 지휘소 화면: "뷰 모델(7.7) + 화면 선택 상태 → DOM" 순수 렌더 함수. 상태를 바꾸지 않고, 사용자의 행동은 콜백으로만 알린다.
// 시각과 남은 시간만 바뀌면 updateLive 로 그 글자만 고친다(전체 다시 그리기 없음, model.structureKey 참고).
// 화면 톤은 현장 작전 단말기(style.css)를 따르고, 카툰 느낌(굵은 외곽선·통통한 버튼·밝은 색)은 command.css 에 둔다.
// 원작 지휘 화면의 배치·배색·아이콘은 모사하지 않는다(04 문서 7.1).
import { EMBLEM, ICONS, type IconId } from './icons';
import { regionAnchor } from './map';
import {
  DEFAULT_SHORTCUTS,
  ORIGIN_NAMES,
  PANIC_MAX,
  PURPOSE_NAMES,
  SCAN_SPEEDS,
  SCHEDULED_KIND_NAMES,
  URGENT_HOURS,
  areaById,
  averagePanic,
  dateText,
  formatRemaining,
  monthProgress,
  panicLabel,
  panicPreviewText,
  regionById,
  regionsOfArea,
  reportFunding,
  satelliteBlockReason,
  timeOfDay,
  type AlertView,
  type CommandActionId,
  type CommandAlertType,
  type CommandUiState,
  type CommandViewModel,
  type MissionOrigin,
  type MissionPinView,
  type MonthlyReportView,
  type PanicLevel,
  type ScanSpeedIndex,
  type ScheduledKind,
  type ShortcutId,
} from './model';
import { pixelImg } from './pixel';

export interface CommandCallbacks {
  onToggleScan(): void;
  onSpeed(speed: ScanSpeedIndex): void;
  onSelectRegion(id: string): void;
  /** 비행체 클릭 (앱 통합: 요격기 선택). 없으면 그 지역 선택 */
  onContact?(contactId: string): void;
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

/** 핀 머리 글자 (한 글자 표식) */
const PIN_GLYPH: Record<MissionOrigin, string> = {
  story: '★',
  abduction: '납',
  terror: '테',
  crash: '추',
  landed: '착',
  council: '협',
  alienBase: '거',
};

/** 사건 카드 머리표·아이콘 */
const ALERT_META: Record<CommandAlertType, { term: string; icon: IconId; danger?: boolean }> = {
  ufoDetected: { term: '■ 경보 · 대공 감시망', icon: 'ufo', danger: true },
  ufoLanded: { term: '■ 경보 · 대공 감시망', icon: 'ufo', danger: true },
  crashSite: { term: '■ 지상 상황 · 추락 확인', icon: 'ufo' },
  abduction: { term: '■ 경보 · 지상 상황', icon: 'ops', danger: true },
  terror: { term: '■ 긴급 · 테러 발생', icon: 'ops', danger: true },
  councilMission: { term: '■ 방위 협약 · 특수 임무', icon: 'ops' },
  storyMission: { term: '■ 작전 지시', icon: 'ops' },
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

// ---------- 왼쪽: 예정 사건·진행 중 상황 ----------

function leftPanel(vm: CommandViewModel, cb: CommandCallbacks): HTMLElement {
  const side = el('aside', 'cmd-side cmd-left');

  const q = el('section', 'cmd-box');
  q.append(el('h3', 'term-label', '■ 예정 사건'));
  const ql = el('ul', 'queue');
  for (const item of vm.scheduled) {
    const li = el('li', `q-item q-${item.kind}`);
    const text = el('div', 'q-text');
    text.append(el('small', undefined, SCHEDULED_KIND_NAMES[item.kind]), el('span', undefined, item.label));
    li.append(icon(SCHEDULED_ICONS[item.kind]), text, leftSpan(item.hoursLeft, `s:${item.id}`));
    ql.append(li);
  }
  if (vm.scheduled.length === 0) ql.append(el('li', 'empty', '예정된 사건 없음'));
  q.append(ql);

  const a = el('section', 'cmd-box');
  a.append(el('h3', 'term-label', '■ 진행 중 상황'));
  const al = el('ul', 'alerts');
  for (const c of vm.contacts) {
    const li = el('li', 'alert-item alert-ufo');
    const b = button('', () => (cb.onContact ? cb.onContact(c.id) : cb.onSelectRegion(c.regionId)), 'alert-btn');
    b.dataset.contact = c.id;
    const text = el('div', 'q-text');
    text.append(el('small', undefined, `비행체 · ${PURPOSE_NAMES[c.purpose]}`), el('span', undefined, `${c.ufoName} — ${regionById(vm, c.regionId)?.name ?? c.regionId}`));
    b.append(icon('ufo'), text, leftSpan(c.hoursLeft, `c:${c.id}`));
    li.append(b);
    al.append(li);
  }
  for (const p of vm.missions) {
    const li = el('li', `alert-item alert-pin pin-${p.origin}`);
    const b = button('', () => cb.onSelectRegion(p.regionId), 'alert-btn');
    const text = el('div', 'q-text');
    text.append(el('small', undefined, `${ORIGIN_NAMES[p.origin]} · ${regionById(vm, p.regionId)?.name ?? p.regionId}`), el('span', undefined, p.title));
    b.append(el('span', `pin-glyph pin-${p.origin}`, PIN_GLYPH[p.origin]), text);
    if (p.hoursLeft !== null) b.append(leftSpan(p.hoursLeft, `m:${p.id}`));
    li.append(b);
    al.append(li);
  }
  if (vm.contacts.length === 0 && vm.missions.length === 0) al.append(el('li', 'empty', '보고된 상황 없음'));
  a.append(al);

  side.append(q, a);
  return side;
}

// ---------- 가운데: 지도 ----------

function place(node: HTMLElement, vm: CommandViewModel, regionId: string, dx = 0, dy = 0): boolean {
  const a = regionAnchor(vm, regionId);
  if (!a) return false;
  node.style.left = `calc(${(a.x * 100).toFixed(2)}% + ${dx}px)`;
  node.style.top = `calc(${(a.y * 100).toFixed(2)}% + ${dy}px)`;
  return true;
}

function pinMarker(p: MissionPinView, vm: CommandViewModel, perRegion: Map<string, number>, cb: CommandCallbacks): HTMLElement | null {
  const n = perRegion.get(p.regionId) ?? 0;
  perRegion.set(p.regionId, n + 1);
  const pin = el('button', `geo-pin pin-${p.origin}`, undefined, { type: 'button', 'data-pin': p.id, title: `${ORIGIN_NAMES[p.origin]}: ${p.title}` });
  const head = el('span', 'pin-head');
  head.append(el('b', undefined, PIN_GLYPH[p.origin]));
  pin.append(head);
  if (p.hoursLeft !== null) pin.append(leftSpan(p.hoursLeft, `m:${p.id}`, 'until geo-until'));
  pin.addEventListener('click', () => cb.onSelectRegion(p.regionId));
  return place(pin, vm, p.regionId, -14 + n * 34, -42) ? pin : null;
}

function mapView(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks, canvas: HTMLCanvasElement): HTMLElement {
  const frame = el('div', 'geo-frame');
  frame.dataset.term = '■ 지구 상황판 · 평면 도법 · 실시간 감시';
  const map = el('div', 'geo-map');
  canvas.onclick = (e) => cb.onMapClick(e.clientX, e.clientY);
  map.append(canvas);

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
    if (place(hq, vm, vm.hqRegionId, -44, 18)) overlay.append(hq);
  }
  // 미션 핀: 같은 지역에 여러 개면 옆으로 나란히
  const perRegion = new Map<string, number>();
  for (const p of vm.missions) {
    const pin = pinMarker(p, vm, perRegion, cb);
    if (pin) overlay.append(pin);
  }
  for (const c of vm.contacts) {
    const m = el('button', 'geo-ufo', undefined, { type: 'button', 'data-contact': c.id, title: c.ufoName });
    m.append(icon('ufo', 2, 'px-icon ufo-icon'), leftSpan(c.hoursLeft, `c:${c.id}`, 'until geo-until'));
    m.addEventListener('click', () => (cb.onContact ? cb.onContact(c.id) : cb.onSelectRegion(c.regionId)));
    if (place(m, vm, c.regionId, 26, -22)) overlay.append(m);
  }
  map.append(overlay);
  frame.append(map);
  return frame;
}

function legend(): HTMLElement {
  const lg = el('div', 'geo-legend');
  const sw = el('span', 'lg-item');
  sw.append(el('small', undefined, '공포'));
  for (let p = 0; p <= PANIC_MAX; p++) sw.append(el('i', `lg-swatch p${p}`, undefined, { title: panicLabel(p as PanicLevel) }));
  const sat = el('span', 'lg-item');
  sat.append(icon('satellite', 1), el('small', undefined, '위성 탐지권'));
  const ufo = el('span', 'lg-item');
  ufo.append(icon('ufo', 1), el('small', undefined, '비행체 신호'));
  const pin = el('span', 'lg-item');
  pin.append(el('span', 'pin-glyph pin-abduction', '납'), el('small', undefined, '작전 발생'));
  lg.append(sw, sat, ufo, pin);
  return lg;
}

function covPips(covered: number, total: number): HTMLElement {
  const pips = el('span', 'cov-pips', undefined, { title: `권역 위성 ${covered}/${total}` });
  for (let i = 0; i < total; i++) pips.append(el('i', i < covered ? 'on' : undefined));
  return pips;
}

function areaRow(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement {
  const row = el('div', 'zone-row');
  for (const a of vm.areas) {
    const card = el('div', `zone-card${a.bonusActive ? ' full' : ''}`, undefined, { 'data-area': a.id });
    const head = el('div', 'zone-head');
    head.append(el('b', undefined, a.name), covPips(a.covered, a.total));
    const list = el('div', 'zone-regions');
    for (const r of regionsOfArea(vm, a.id)) {
      const b = button('', () => cb.onSelectRegion(r.id), `zone-region${r.id === ui.selectedRegionId ? ' selected' : ''}${r.left ? ' left' : ''}`);
      b.dataset.region = r.id;
      b.append(el('span', undefined, r.name), r.left ? el('small', 'bad', '이탈') : panicBar(r.panic, 'mini-panic'));
      list.append(b);
    }
    card.append(head, list);
    row.append(card);
  }
  return row;
}

// ---------- 오른쪽: 선택 지역 상세 ----------

function regionPanel(vm: CommandViewModel, ui: CommandUiState, cb: CommandCallbacks): HTMLElement {
  const side = el('aside', 'cmd-side cmd-right');
  const box = el('section', 'cmd-box region-box');
  const r = regionById(vm, ui.selectedRegionId);
  box.append(el('h3', 'term-label', '■ 지역 상세'));
  if (!r) {
    box.append(el('p', 'empty', '지도에서 지역을 고르세요.'));
    side.append(box);
    return side;
  }
  const a = areaById(vm, r.area);
  const head = el('div', 'region-head');
  head.append(el('h2', undefined, r.name), el('span', 'zone-name', a ? `${a.name} 권역` : r.area));
  if (r.id === vm.hqRegionId) head.append(el('span', 'tag tag-hq', '본부'));
  box.append(head);

  if (r.left) {
    box.append(el('div', 'left-banner', '협약 이탈 — 지원금·인력 보상 없음'));
  } else {
    const panic = el('div', 'region-panic');
    panic.append(el('small', undefined, '공포'), panicBar(r.panic, 'panic-bar big'), el('b', `panic-text p${r.panic}`, `${r.panic} · ${panicLabel(r.panic)}`));
    box.append(panic);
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
  box.append(dl);

  if (!r.left && r.satellite === 'none') {
    const block = satelliteBlockReason(vm, r);
    const launch = el('div', 'sat-launch');
    const b = button('', () => cb.onLaunchSatellite(r.id), 'sat-btn', block !== null);
    b.append(icon('satellite', 2), el('span', undefined, '위성 발사'), el('small', undefined, `재고 ${vm.satellites.inStock}`));
    launch.append(b, el('small', block ? 'warn' : 'muted', block ?? '2일 뒤 가동 · 공포 −2 · 월 지원금'));
    box.append(launch);
  }

  if (a) {
    const bonus = el('div', `zone-bonus${a.bonusActive ? ' full' : ''}`);
    bonus.append(el('small', undefined, `권역 보너스 · ${a.bonusName}${a.startArea ? ' (시작 권역)' : ''}`), el('span', undefined, a.bonusDesc), covPips(a.covered, a.total));
    box.append(bonus);
  }

  const summary = el('section', 'cmd-box world-box');
  summary.append(el('h3', 'term-label', '■ 전 지구 요약'));
  const ws = el('dl', 'region-facts');
  const avg = averagePanic(vm);
  ws.append(
    el('dt', undefined, '평균 공포'),
    el('dd', avg >= 3 ? 'warn' : undefined, avg.toFixed(1)),
    el('dt', undefined, '탐지 지역'),
    el('dd', undefined, `${vm.satellites.active} / ${vm.regions.length}`),
    el('dt', undefined, '공포 4 이상'),
    el('dd', undefined, `${vm.regions.filter((x) => !x.left && x.panic >= 4).length}곳`),
  );
  summary.append(ws);
  side.append(box, summary);
  return side;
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
    head.append(el('span', `pin-glyph pin-${p.origin}`, PIN_GLYPH[p.origin]), el('b', undefined, r?.name ?? p.regionId));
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

/** 사건 종류별 덧붙임 (확장: 7.7은 납치 선택·월간 보고를 별도 화면으로 두지만, 카드 안에서 바로 보여 준다) */
function alertExtra(alert: AlertView, vm: CommandViewModel): HTMLElement | null {
  if ((alert.type === 'ufoDetected' || alert.type === 'ufoLanded') && alert.targetId) return contactFacts(alert, vm);
  if (alert.type === 'abduction' && alert.targetId) return missionCards(alert, vm);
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
  const root = el('div', `command${vm.running ? ' is-scanning' : ''}`);
  const center = el('main', 'cmd-center');
  center.append(mapView(vm, ui, cb, mapCanvas), legend(), areaRow(vm, ui, cb));
  root.append(topBar(vm, cb), leftPanel(vm, cb), center, regionPanel(vm, ui, cb), bottomBar(vm, ui, cb));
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
