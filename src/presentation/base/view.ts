// 기지 화면: "뷰 모델 + 화면 선택 상태 → DOM" 순수 렌더 함수. 상태를 바꾸지 않고, 사용자의 행동은 콜백으로만 알린다.
// 화면 톤은 현장 작전 단말기(style.css)를 따르고, 기지 전용 배치는 base.css 에 둔다.
// 지휘실은 기지 단면도(장르 요소, 전략층 설계 04 1.2절 격자)로 그린다. 원작 아트·UI 배치·로고는 모사하지 않는다.
import { armorTierOf } from '../soldier/armorLook';
import {
  CLASS_NAMES,
  CLASS_SHORT,
  DIFFICULTY_NAMES,
  MATERIAL_NAMES,
  MISSION_KIND_GOALS,
  MISSION_KIND_NAMES,
  RANK_NAMES,
  WEAPON_TIER_NAMES,
  itemName,
  weaponName,
} from '../../content/content';
import { CLASS_WEAPON_KIND } from '../../content/visuals';
import { createHubGrid } from '../basebuild/hubGrid';
import { CANVAS_W, HUB_H, HUB_TOP, cellRect } from '../basebuild/draw';
import { hubKindName, hubSummary, hubVisibleFloors, type HubGo } from './hubSummary';
import type { FoundryView } from '../../meta/foundry';
import { toBaseLayoutView, type CellStatus } from '../basebuild/model';
import { SQUAD_SIZE, type ClassId, type FireMode, type MissionOffer, type RankIndex, type SoldierRecord, type TargetPriority, type WeaponTier } from '../../squad/contract';
import { FIRE_MODES, TARGET_PRIORITIES, TARGET_PRIORITY_IDS, findGun } from '../../content/guns';
import { fireModeIcon, targetIcon } from './tacticIcons';
import {
  canAfford,
  checkLaunch,
  costEntries,
  gearAvailable,
  BASE_GRID,
  isDeployable,
  isOfficer,
  layoutCell,
  rankProgress,
  squadLeaderId,
  type BaseTab,
  type BaseUiState,
  type BaseViewModel,
  type Cost,
  type EquipChange,
  type FacilityCellView,
  foundryShortageText,
  researchName,
  satelliteOrderBlocks,
  soldierGunName,
  soldierFireMode,
  soldierFireModes,
  soldierTarget,
  gunOptionLabel,
  gunOptionBlocked,
  gunStatsText,
  gunStatChips,
  craftAtMax,
  weaponStatText,
  type PromotionView,
  type SatelliteOrderView,
  type ClassChoiceView,
  type CouncilRequestRow,
  type GunOptionView,
  type TrainingRow,
} from './model';
import type { CombatClassId } from '../../content/classes';
import type { PortraitSubject } from '../portrait/portrait';

export interface BaseCallbacks {
  onTab(tab: BaseTab): void;
  onSelectMission(id: string): void;
  onSelectSoldier(id: string): void;
  onSlot(index: number, soldierId: string | null): void;
  onEquip(soldierId: string, change: EquipChange): void;
  onPromote(soldierId: string, abilityId: string): void;
  /** 스킬 트리 열기 (결정 54). previewClass 가 있으면 병과 선택 전 미리보기. 없으면 버튼을 숨긴다 */
  onOpenSkillTree?(soldierId: string, previewClass?: CombatClassId): void;
  /** 병과 선택 1단계: 병과를 고르면 확인 칸이 뜬다 (null = 취소) */
  onPickClass?(classId: CombatClassId | null): void;
  /** 병과 선택 2단계: 확인 → chooseClass (되돌릴 수 없음) */
  onChooseClass?(soldierId: string, classId: CombatClassId): void;
  onRecruit(): void;
  onCraft(id: string): void;
  onResearch(id: string): void;
  onSquadUpgrade(size: number): void;
  onToggleMemorial(): void;
  /** 지휘실 지하 격자 모든 층 펼치기·접기 */
  onToggleHubFloors?(): void;
  onLaunch(): void;
  onExit(): void;
  /** 지휘실 지하 격자 칸 (vm.base 가 있을 때). 없으면 칸 클릭은 무시 */
  onBaseCell?(floor: number, col: number, status: CellStatus): void;
  /** "기지 건설" 단면도 화면 열기. 없으면 버튼을 숨긴다 */
  onOpenBuild?(): void;
  /** 지구 상황판(지휘소) 열기 (앱 통합, 작업 A). 없으면 버튼을 숨긴다 */
  onOpenCommand?(): void;
  /** 격납고 요격기 정비 창 (air-combat). 없으면 버튼을 그리지 않는다 */
  onOpenHangar?(): void;
  /** 개량 공방 과제 시작·취소 (vm.foundry 가 있을 때) */
  onFoundryStart?(id: string): void;
  onFoundryCancel?(id: string): void;
  /** 사격 방식·표적 우선순위 (없으면 읽기 전용) */
  onFireMode?(soldierId: string, mode: FireMode): void;
  onTargetPriority?(soldierId: string, priority: TargetPriority): void;
  /** 협약 요청 납품 */
  onFulfillRequest?(requestId: string): void;
  /** 장교 훈련 과제 이수 */
  onTraining?(trainingId: string): void;
  /** 위성 제작 주문 (수량) */
  onOrderSatellite?(quantity: number): void;
}

export interface BaseRenderOptions {
  /** 대원 초상(절차 생성 흉상, sprites.ts soldierPortrait)을 만드는 함수. who 로 대원마다 얼굴·계급장·부상 표시. 없으면 병과 표식만 표시 */
  portrait?: (classId: ClassId, tier: WeaponTier, who?: PortraitSubject) => HTMLElement | null;
}

/** 명단 대원 → 초상 대상 (얼굴 시드·계급장·부상 붕대) */
function rosterSubject(s: SoldierRecord): PortraitSubject {
  return { id: s.id, rank: s.rank, condition: s.status === 'wounded' ? 'wounded' : 'fit', armor: armorTierOf(s.loadout.armor) }; // 같은 방어구 겉모습 (결정 57)
}

export const TAB_ORDER: readonly BaseTab[] = ['hub', 'ops', 'barracks', 'engineering', 'lab', 'training', 'launch'];

export const TAB_NAMES: Record<BaseTab, string> = {
  hub: '지휘실',
  ops: '작전실',
  barracks: '병영',
  engineering: '정비소',
  lab: '연구실',
  training: '장교 훈련소',
  launch: '출격 준비',
};

type Attrs = Record<string, string>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
  attrs?: Attrs,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

export function button(label: string, onClick: () => void, className = '', disabled = false): HTMLButtonElement {
  const b = el('button', className || undefined, label);
  b.type = 'button';
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

function costView(cost: Cost, have?: BaseViewModel['materials']): HTMLElement {
  const wrap = el('span', 'cost');
  const entries = costEntries(cost);
  if (entries.length === 0) wrap.append(el('span', 'chip', '무료'));
  for (const [m, n] of entries) {
    const short = have !== undefined && have[m] < n;
    wrap.append(el('span', `chip mat-${m}${short ? ' short' : ''}`, `${MATERIAL_NAMES[m]} ${n}`));
  }
  return wrap;
}

export function classBadge(classId: ClassId): HTMLElement {
  return el('span', `class-badge cls-${classId}`, CLASS_SHORT[classId], { title: CLASS_NAMES[classId] });
}

/** 계급장 (자체 표식): 사병은 호박색 줄 1~3개, 장교는 금색 사각 1~4개, 이등병은 빈 줄 */
export function rankBadge(rank: RankIndex): HTMLElement {
  const officer = isOfficer(rank);
  const b = el('span', `rank-badge${officer ? ' officer' : ''}`, undefined, { title: RANK_NAMES[rank], 'aria-label': RANK_NAMES[rank] });
  const n = officer ? rank - 3 : Math.max(1, rank);
  for (let i = 0; i < n; i++) b.append(el('i', rank === 0 ? 'none' : undefined));
  return b;
}

function sectionHead(title: string, sub?: string): HTMLElement {
  const h = el('div', 'base-head');
  h.append(el('h2', undefined, title));
  if (sub) h.append(el('p', 'subtitle', sub));
  return h;
}

function difficultyPips(d: 1 | 2 | 3): HTMLElement {
  const w = el('span', 'pips', undefined, { title: DIFFICULTY_NAMES[d] });
  for (let i = 1; i <= 3; i++) w.append(el('i', i <= d ? 'on' : undefined));
  return w;
}

// ---------- 공통 틀 ----------

/** 기지 화면 전체. 이전 DOM 을 버리고 새로 만든다(메뉴 화면이라 비용이 작다). */
export function renderBase(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const root = el('div', 'base', undefined, { 'data-tab': ui.tab });
  root.append(renderTopBar(vm, cb), renderNav(vm, ui, cb));
  const main = el('main', 'base-main');
  if (vm.notices && vm.notices.length > 0) {
    const n = el('div', 'base-notices', undefined, { role: 'status' });
    n.append(el('span', 'term-label', '■ 본부 알림'));
    for (const t of vm.notices) n.append(el('span', 'chip extract', t));
    main.append(n);
  }
  main.append(renderTab(vm, ui, cb, opts));
  root.append(main);
  return root;
}

function renderTopBar(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const bar = el('header', 'base-top');
  const name = el('div', 'base-name');
  name.append(el('span', 'term-label', '■ 기지 단말기'), el('strong', undefined, vm.baseName));
  const mats = el('div', 'base-mats');
  for (const m of ['sample', 'alloy', 'core'] as const) {
    const c = el('span', `mat mat-${m}`);
    c.append(el('span', 'mat-name', MATERIAL_NAMES[m]), el('b', undefined, String(vm.materials[m])));
    mats.append(c);
  }
  const threat = el('div', 'base-threat', undefined, { title: '위협도: 높을수록 외계체가 거세진다' });
  threat.append(el('span', 'term-label', `위협도 ${vm.threat} / ${vm.threatMax}`));
  const meter = el('div', 'threat-meter');
  for (let i = 0; i < vm.threatMax; i++) meter.append(el('i', i < vm.threat ? (i >= vm.threatMax * 0.7 ? 'on hot' : 'on') : undefined));
  threat.append(meter);
  const story = el('span', 'chip goal', vm.storyProgress);
  bar.append(name, mats, threat, story, button('타이틀로', () => cb.onExit(), 'base-exit'));
  return bar;
}

function navBadge(vm: BaseViewModel, tab: BaseTab): string | null {
  const waiting = vm.promotions.length + (vm.classChoice?.pending.length ?? 0);
  if (tab === 'barracks' && waiting > 0) return String(waiting);
  if (tab === 'ops' && vm.missions.length > 0) return String(vm.missions.length);
  return null;
}

function renderNav(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const nav = el('nav', 'base-nav');
  TAB_ORDER.forEach((tab, i) => {
    const b = button('', () => cb.onTab(tab), `nav-item${ui.tab === tab ? ' active' : ''}`);
    b.dataset.tab = tab;
    b.append(el('span', 'nav-key', `${i + 1}`), el('span', 'nav-name', TAB_NAMES[tab]));
    const badge = navBadge(vm, tab);
    if (badge) b.append(el('span', 'nav-badge', badge));
    if (ui.tab === tab) b.setAttribute('aria-current', 'page');
    nav.append(b);
  });
  return nav;
}

function renderTab(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  switch (ui.tab) {
    case 'hub':
      return renderHub(vm, ui, cb);
    case 'ops':
      return renderOps(vm, ui, cb);
    case 'barracks':
      return renderBarracks(vm, ui, cb, opts);
    case 'engineering':
      return renderEngineering(vm, cb);
    case 'lab':
      return renderLab(vm, cb);
    case 'training':
      return renderTraining(vm, cb);
    case 'launch':
      return renderLaunch(vm, ui, cb, opts);
  }
}

// ---------- 지휘실 ----------

/** 지상 고정 방 (전략층 설계 1.2절): 단면도 맨 위 줄. tab 이 없으면 후속 범위(잠김) */
interface GroundRoom {
  id: string;
  name: string;
  tab: BaseTab | null;
  lines: (vm: BaseViewModel, ui: BaseUiState) => [string, string];
}

const GROUND_ROOMS: readonly GroundRoom[] = [
  {
    id: 'command',
    name: '작전실 · 지구 상황판',
    tab: 'ops',
    lines: (vm) => [`작전 ${vm.missions.length}건 대기`, vm.missions.some((m) => m.story) ? '스토리 작전 포함' : '일반 작전만'],
  },
  {
    id: 'hangar',
    name: '격납고',
    tab: 'launch',
    lines: (vm, ui) => [
      ui.missionId ? '수송기 출격 대기' : '수송기 대기',
      vm.hangar ? `분대 ${vm.squadSize}명 · 요격기 ${vm.hangar.interceptors}기 · 파일럿 ${vm.hangar.pilots}명` : `분대 ${vm.squadSize}명 편성`,
    ],
  },
  {
    id: 'barracks',
    name: '병영',
    tab: 'barracks',
    lines: (vm) => {
      const ready = vm.roster.filter(isDeployable).length;
      const wounded = vm.roster.length - ready;
      return [`출격 가능 ${ready}명`, `${wounded > 0 ? `부상 ${wounded}` : '부상 없음'} · 진급 ${vm.promotions.length} · 추모 ${vm.memorial.length}`];
    },
  },
  {
    id: 'lab',
    name: '연구 본부',
    tab: 'lab',
    lines: (vm) => {
      const a = vm.research.find((r) => r.state === 'active');
      return [a ? a.name : '진행 없음', a ? `${Math.round((a.progress ?? 0) * 100)}%` : '연구를 시작하세요'];
    },
  },
  {
    id: 'engineering',
    name: '정비 본부',
    tab: 'engineering',
    lines: (vm) => [`제작 ${vm.crafts.length}종`, `해금 무기 ${vm.unlockedTiers.length}단계`],
  },
];

function groundRoom(room: GroundRoom, vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const [value, sub] = room.lines(vm, ui);
  const b = button('', () => room.tab && cb.onTab(room.tab), `xs-room ground room-${room.id}`, room.tab === null);
  b.dataset.room = room.id;
  b.append(el('span', 'term-label', room.name), el('strong', undefined, value), el('span', 'hub-sub', sub));
  // 격납고: 요격기 정비 창 (air-combat 의 격납고 창, 결정 47·48). 방 버튼 안에 버튼을 넣을 수 없어 겹쳐 둔다
  if (room.id === 'hangar' && cb.onOpenHangar) {
    const wrap = el('div', 'xs-room-wrap');
    wrap.append(b, button('요격기 정비', () => cb.onOpenHangar?.(), 'ui-btn hub-hangar-open'));
    return wrap;
  }
  return b;
}

const CELL_STATE_NAMES: Record<FacilityCellView['state'], string> = {
  rock: '', // 암반은 무늬로만 (지열 분출 칸만 글자)
  digging: '굴착 중',
  empty: '빈 칸',
  building: '건설 중',
  built: '',
};

function gridCell(c: FacilityCellView, cb: BaseCallbacks): HTMLElement {
  const shaft = c.col === BASE_GRID.shaftCol;
  const cls = `xs-cell st-${c.state}${shaft ? ' shaft' : ''}${c.steam ? ' steam' : ''}${c.tab ? ' link' : ''}`;
  const node = c.tab ? button('', () => c.tab && cb.onTab(c.tab), cls) : el('div', cls);
  node.dataset.cell = `${c.floor}-${c.col}`;
  node.title = c.state === 'rock' ? (c.steam ? '지열 분출 (미굴착)' : '암반 (미굴착)') : (c.name ?? CELL_STATE_NAMES[c.state]);
  if (c.state === 'built' || c.state === 'building') node.append(el('span', 'xs-name', c.name ?? ''));
  if (c.state !== 'built') {
    const label = c.state === 'rock' && c.steam ? '지열 분출' : CELL_STATE_NAMES[c.state];
    if (label) node.append(el('span', 'xs-state', label));
  }
  if (c.daysLeft !== undefined) node.append(el('span', 'xs-days', `${c.daysLeft}일`));
  return node;
}

/** 요약 칸에서 고른 곳으로 이동: 기지 탭, 지구 상황판, 기지 건설 */
function hubGo(go: HubGo, cb: BaseCallbacks): void {
  if (go === 'command') cb.onOpenCommand?.();
  else if (go === 'build') cb.onOpenBuild?.();
  else cb.onTab(go);
}

/** 지휘실 첫 화면 요약 (결정 52): 다음에 할 일 · 진행 중 · 위기 */
function hubStatus(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sum = hubSummary(vm, ui, !!cb.onOpenCommand);
  const row = el('div', 'hub-status');

  const todo = el('div', 'ui-card is-key hub-todo');
  todo.append(el('span', 'ui-label', '다음에 할 일'));
  const [first, ...rest] = sum.todos;
  if (first) {
    const main = el('div', 'hub-todo-main', undefined, { 'data-todo': first.id });
    const txt = el('div', 'hub-todo-text');
    txt.append(el('strong', 'ui-title', first.text));
    if (first.detail) txt.append(el('span', 'ui-text', first.detail));
    main.append(txt, button(first.button, () => hubGo(first.go, cb), 'ui-btn primary hub-todo-go'));
    todo.append(main);
  } else {
    todo.append(el('p', 'ui-text', '지금 급한 일은 없다.'));
  }
  if (rest.length > 0) {
    const list = el('ul', 'hub-todo-list');
    for (const t of rest.slice(0, 3)) {
      const li = el('li', undefined, undefined, { 'data-todo': t.id });
      li.append(el('span', undefined, t.text), button(t.button, () => hubGo(t.go, cb), 'ui-btn ghost hub-todo-alt'));
      list.append(li);
    }
    todo.append(list);
  }

  const prog = el('div', 'ui-card hub-progress');
  prog.append(el('span', 'ui-label', '진행 중'));
  if (sum.progress.length === 0) {
    prog.append(el('p', 'ui-text hub-empty', '진행 중인 연구·개량·건설이 없다.'));
  } else {
    const list = el('ul', 'hub-progress-list');
    for (const p of sum.progress.slice(0, 5)) {
      const b = button('', () => hubGo(p.go, cb), `hub-prog kind-${p.kind}`);
      b.dataset.progress = p.id;
      const head = el('span', 'hub-prog-head');
      head.append(el('span', 'ui-tag', hubKindName(p.kind)), el('span', 'hub-prog-name', p.label), el('span', 'hub-prog-note ui-num', p.note));
      const meter = el('span', 'ui-meter');
      const fill = el('i');
      fill.style.width = `${Math.round(p.frac * 100)}%`;
      meter.append(fill);
      b.append(head, meter);
      const li = el('li');
      li.append(b);
      list.append(li);
    }
    prog.append(list);
    if (sum.progress.length > 5) prog.append(el('span', 'ui-text', `외 ${sum.progress.length - 5}건`));
  }

  const risk = sum.alerts.some((a) => a.tone === 'risk');
  const alerts = el('div', `ui-card hub-alerts ${risk ? 'is-alert' : sum.alerts.length > 0 ? 'is-caution' : 'is-safe'}`);
  alerts.append(el('span', 'ui-label', '위기 · 주의'));
  if (sum.alerts.length === 0) {
    alerts.append(el('p', 'ui-text hub-empty', '보고된 위기 없음'));
  } else {
    const list = el('ul', 'hub-alert-list');
    for (const a of sum.alerts.slice(0, 5)) {
      const li = el('li', `tone-${a.tone === 'risk' ? 'risk' : 'caution'}${a.kind ? ` is-${a.kind}` : ''}`, undefined, { 'data-alert': a.id });
      const text = el('span', 'hub-alert-text', a.text);
      if (a.sub) text.append(el('span', 'hub-alert-sub', a.sub));
      li.append(el('span', 'hub-alert-mark', a.kind === 'shortage' ? '■ 부족' : a.tone === 'risk' ? '▲ 위기' : '● 주의'), text);
      if (a.go) {
        const go = a.go;
        li.append(button('보기', () => hubGo(go, cb), 'ui-btn ghost hub-alert-go'));
      }
      list.append(li);
    }
    alerts.append(list);
  }
  row.append(todo, prog, alerts);
  return row;
}

/** 지휘실 = 상황 요약 + 기지 단면도. 지상 고정 방 줄 + 지하 격자(7열 × 4층, 가운데 승강 통로) */
function renderHub(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section hub');
  const layoutView = vm.base ? toBaseLayoutView(vm.base.layout) : vm.layout;
  const power = layoutView?.power;
  sec.append(sectionHead('지휘실', power ? `전력 ${power.used} / ${power.supply}` : '기지 건설은 전략층 연결 후 열린다'));
  sec.append(hubStatus(vm, ui, cb));
  const xs = el('div', 'xsection');
  const surface = el('div', 'xs-surface');
  surface.append(el('span', 'xs-sky-label term-label', '기지 단면도 · 지상 위장 시설'));
  xs.append(surface);
  const ground = el('div', 'xs-ground');
  for (const room of GROUND_ROOMS) ground.append(groundRoom(room, vm, ui, cb));
  xs.append(ground);
  let hiddenFloors = 0;
  if (vm.base) {
    // 기지 건설 위젯: 지하 격자를 캔버스로 그리고 칸마다 투명 버튼(data-cell)을 겹친다.
    // 빈 지층이 화면을 차지하지 않게, 파낸 층 + 1층까지만 보이고 나머지는 접는다 (결정 52)
    const shown = ui.hubAllFloors ? BASE_GRID.floors : hubVisibleFloors(vm, BASE_GRID.floors);
    hiddenFloors = BASE_GRID.floors - shown;
    const crop = el('div', 'hub-grid-crop');
    const r = cellRect(shown, 0);
    const visibleH = Math.min(HUB_H, r.y + r.h - HUB_TOP + 6 * 3);
    crop.style.aspectRatio = `${CANVAS_W} / ${visibleH}`;
    crop.append(createHubGrid(vm.base.layout, { onCell: (f, c, st) => cb.onBaseCell?.(f, c, st), activity: vm.base.activity }));
    xs.append(crop);
  } else {
    const grid = el('div', 'xs-grid');
    for (let f = 1; f <= BASE_GRID.floors; f++) {
      grid.append(el('span', 'xs-floor term-label', `B${f}`));
      for (let col = 0; col < BASE_GRID.cols; col++) grid.append(gridCell(layoutCell(vm.layout, f, col), cb));
    }
    xs.append(grid);
  }
  sec.append(xs);
  const tools = el('div', 'hub-tools');
  if (vm.base && (hiddenFloors > 0 || ui.hubAllFloors)) {
    tools.append(
      button(ui.hubAllFloors ? '파낸 층만 보기' : `아래 층 펼치기 (암반 ${hiddenFloors}층)`, () => cb.onToggleHubFloors?.(), 'ui-btn ghost hub-floors-toggle'),
    );
  }
  if (vm.base && cb.onOpenBuild) {
    tools.append(
      el('span', 'ui-text', '시설 칸을 누르면 그 화면으로, 빈 칸·암반을 누르면 기지 건설로 갑니다.'),
      button('기지 건설 (B)', () => cb.onOpenBuild?.(), 'ui-btn hub-build-open'),
    );
  }
  if (tools.childElementCount > 0) sec.append(tools);
  return sec;
}

// ---------- 작전실 ----------

function missionCard(m: MissionOffer, selected: boolean, cb: BaseCallbacks): HTMLElement {
  const card = button('', () => cb.onSelectMission(m.id), `mission-card${selected ? ' selected' : ''}${m.story ? ' story' : ''}`);
  card.dataset.mission = m.id;
  const head = el('div', 'mission-head');
  head.append(
    el('span', `chip ${m.story ? 'goal' : ''}`.trim(), m.story ? '스토리' : '일반'),
    el('span', 'chip', MISSION_KIND_NAMES[m.kind]),
    difficultyPips(m.difficulty),
  );
  card.append(head, el('span', 'mission-title', m.title), el('span', 'mission-region', m.region));
  card.append(el('span', 'mission-goal', MISSION_KIND_GOALS[m.kind]));
  const foot = el('div', 'mission-foot');
  foot.append(el('span', 'term-label', '보상'), costView(m.rewards));
  card.append(foot);
  if (!m.story && m.threatOnIgnore > 0) card.append(el('span', 'mission-warn tone-danger', `고르지 않으면 위협도 +${m.threatOnIgnore}`));
  return card;
}

function renderOps(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section ops');
  sec.append(sectionHead('작전실', '일반 작전은 하나만 고를 수 있다. 나머지 지역은 위협도가 오른다.'));
  const list = el('div', 'mission-list');
  for (const m of vm.missions) list.append(missionCard(m, m.id === ui.missionId, cb));
  if (vm.missions.length === 0) list.append(el('p', 'subtitle', '현재 투입 가능한 작전이 없습니다.'));
  sec.append(list);
  const go = el('div', 'buttons');
  go.append(button('출격 준비로', () => cb.onTab('launch'), 'primary', ui.missionId === null));
  sec.append(go);
  return sec;
}

// ---------- 병영 ----------

function soldierRow(vm: BaseViewModel, s: SoldierRecord, selected: boolean, cb: BaseCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const row = button('', () => cb.onSelectSoldier(s.id), `soldier-row${selected ? ' selected' : ''}${isDeployable(s) ? '' : ' wounded'}`);
  row.dataset.soldier = s.id;
  const promo = vm.promotions.some((p) => p.soldierId === s.id);
  const pickClass = vm.classChoice?.pending.includes(s.id) ?? false;
  // 초상이 맨 앞 (결정 52): 64px 그림을 32px 로 줄여 픽셀이 고르게 보인다
  const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (face) face.classList.add('row-portrait');
  row.append(
    face ?? el('span', 'row-portrait'),
    classBadge(s.classId),
    rankBadge(s.rank),
    el('span', 'soldier-name', s.name),
    el('span', 'soldier-rank', RANK_NAMES[s.rank]),
    el('span', 'soldier-aim', `조준 ${s.aim}`),
    el('span', `soldier-status ${isDeployable(s) ? 'tone-extract' : 'tone-danger'}`, isDeployable(s) ? '대기' : `부상 ${s.woundMissions}작전`),
  );
  row.append(pickClass ? el('span', 'chip goal class-pending', '병과 선택') : promo ? el('span', 'chip goal', '진급') : el('span'));
  return row;
}

function gearName(vm: BaseViewModel, id: string): string {
  return vm.armors.find((a) => a.id === id)?.name ?? vm.items.find((i) => i.id === id)?.name ?? id;
}

function promotionPanel(p: PromotionView, s: SoldierRecord, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'promotion term-box');
  box.append(el('span', 'term-label', `진급 — ${RANK_NAMES[p.rank]}`));
  if (p.newClass) box.append(el('p', 'promo-class', `병과 배정: ${CLASS_NAMES[p.newClass]}`));
  box.append(el('p', 'subtitle', `${p.aimGain > 0 ? `조준 +${p.aimGain}. ` : ''}두 능력 중 하나를 고르세요 (되돌릴 수 없음).`));
  const choices = el('div', 'promo-choices');
  for (const c of p.choices) {
    const b = button('', () => cb.onPromote(s.id, c.id), 'promo-choice');
    b.dataset.ability = c.id;
    b.append(el('strong', undefined, c.name), el('span', undefined, c.desc));
    choices.append(b);
  }
  box.append(choices);
  return box;
}

function soldierDetail(vm: BaseViewModel, s: SoldierRecord, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const d = el('div', 'soldier-detail panel-lite');
  const head = el('div', 'detail-head');
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) head.append(portrait);
  const title = el('div');
  title.append(
    el('span', 'term-label', `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}`),
    el('h3', undefined, s.nickname ? `${s.name} 「${s.nickname}」` : s.name),
  );
  head.append(title, classBadge(s.classId));
  d.append(head);
  const prog = rankProgress(vm, s);
  const xp = el('div', 'xp-line');
  xp.append(el('span', 'term-label', prog.next === null ? '최고 계급' : `경험치 ${s.xp} / ${prog.next}`));
  const bar = el('div', 'mini-bar');
  const fill = el('div', 'mini-fill');
  fill.style.width = `${prog.ratio * 100}%`;
  bar.append(fill);
  xp.append(bar);
  d.append(xp);
  // 병과 선택이 남았으면 능력치보다 먼저 보인다 (결정 37)
  if (vm.classChoice?.pending.includes(s.id) && cb.onChooseClass) d.append(classChoicePanel(vm.classChoice, s, ui, cb));
  const stats = el('dl', 'stats compact');
  const rows: [string, string][] = [
    ['조준', String(s.aim)],
    ['체력', String(s.maxHp)],
    ['기동', String(s.mobility)],
    ['의지', String(s.will)],
    ['방어', `${s.defense}%`],
    ['명중률', s.shotsFired > 0 ? `${Math.round((s.shotsHit / s.shotsFired) * 100)}%` : '—'],
    ['작전', String(s.missions)],
    ['처치', String(s.kills)],
    ['상태', isDeployable(s) ? '출격 가능' : `부상 (${s.woundMissions}작전 후 복귀)`],
  ];
  for (const [k, v] of rows) stats.append(el('dt', undefined, k), el('dd', undefined, v));
  d.append(stats);
  const ab = el('div', 'abilities');
  ab.append(el('span', 'term-label', '능력'));
  // 스킬 트리 (결정 54): 진급 대기면 주 버튼으로, 아니면 보조 버튼으로 연다. 신병은 병과 선택 칸의 미리보기를 쓴다
  if (cb.onOpenSkillTree && s.classId !== 'rookie') {
    const pending = vm.promotions.some((x) => x.soldierId === s.id);
    ab.append(button(pending ? '능력 고르기 — 스킬 트리' : '스킬 트리 보기', () => cb.onOpenSkillTree?.(s.id), `ui-btn ${pending ? 'primary ' : ''}open-skilltree`));
  }
  if (s.abilities.length === 0) ab.append(el('p', 'subtitle', '아직 없음'));
  for (const id of s.abilities) {
    const a = vm.abilities[id];
    const item = el('div', 'ability');
    item.append(el('strong', undefined, a?.name ?? id), el('span', undefined, a?.desc ?? ''));
    ab.append(item);
  }
  d.append(ab);
  const lo = el('div', 'loadout-view');
  lo.append(el('span', 'term-label', '장비'));
  const cur = vm.gunOptions?.[s.id]?.find((o) => o.equipped);
  const ws = cur ? gunStatsText(cur.stats, cur.perShell) : weaponStatText(vm.weaponStats?.[CLASS_WEAPON_KIND[s.classId]]);
  lo.append(el('div', undefined, `주무기: ${vm.gunOptions ? soldierGunName(s) : weaponName(s.classId, s.loadout.weaponTier)}`));
  if (ws) lo.append(el('div', 'term-label weapon-stat', ws));
  lo.append(el('div', undefined, `방어구: ${gearName(vm, s.loadout.armor)}`));
  lo.append(el('div', undefined, `소형 장비: ${s.loadout.items.length ? s.loadout.items.map((i) => gearName(vm, i)).join(', ') : '없음'}`));
  d.append(lo);
  d.append(tacticsBlock(s, cb));
  const p = vm.promotions.find((x) => x.soldierId === s.id);
  if (p) d.append(promotionPanel(p, s, cb));
  return d;
}

/** 병과 선택 (결정 37): 네 병과 카드(특성·일병 능력·총기·추천) → 확인 단계 → chooseClass */
function classChoicePanel(view: ClassChoiceView, s: SoldierRecord, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'class-choice term-box');
  box.append(el('span', 'term-label', '병과 선택 — 일병 진급'));
  box.append(el('p', 'subtitle', '신병이 첫 진급 경험치를 채웠다. 병과를 고르면 일병이 되고, 병과 특성·첫 능력·병과 총을 받는다.'));
  const cards = el('div', 'class-cards');
  for (const o of view.options) {
    const picked = ui.classPick === o.classId;
    const b = button('', () => cb.onPickClass?.(picked ? null : o.classId), `class-card${picked ? ' picked' : ''}`);
    b.dataset.class = o.classId;
    const head = el('div', 'class-card-head');
    head.append(classBadge(o.classId), el('strong', undefined, CLASS_NAMES[o.classId]));
    if (o.recommended) head.append(el('span', 'chip goal', '부족'));
    b.append(head, el('span', 'class-card-trait', o.trait));
    for (const a of o.abilities) b.append(el('span', 'class-card-ability', `첫 능력: ${a.name}`), el('span', 'class-card-desc', a.desc));
    b.append(el('span', 'class-card-guns', `총기: ${o.guns.join(' · ')}`));
    cards.append(b);
  }
  box.append(cards);
  // 병과별 스킬 트리 미리보기 (결정 54): 카드가 버튼이라 그 안에 넣지 않고 아래 줄에 둔다
  if (cb.onOpenSkillTree) {
    const pv = el('div', 'class-preview-row');
    pv.append(el('span', 'term-label', '스킬 트리 미리보기'));
    for (const o of view.options) {
      const b = button(`${CLASS_NAMES[o.classId]} 트리`, () => cb.onOpenSkillTree?.(s.id, o.classId), 'ui-btn ghost class-preview-tree');
      b.dataset.class = o.classId;
      pv.append(b);
    }
    box.append(pv);
  }
  const pick = view.options.find((o) => o.classId === ui.classPick);
  if (pick) {
    const confirm = el('div', 'class-confirm');
    confirm.append(
      el('span', 'tone-danger', `${s.name}을(를) ${CLASS_NAMES[pick.classId]}(으)로 확정합니다. 되돌릴 수 없습니다.`),
      button('취소', () => cb.onPickClass?.(null), 'class-cancel'),
      button(`${CLASS_NAMES[pick.classId]} 확정`, () => cb.onChooseClass?.(s.id, pick.classId), 'primary class-confirm-btn'),
    );
    box.append(confirm);
  }
  return box;
}

function renderBarracks(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section barracks');
  sec.append(sectionHead('병영', `명단 ${vm.roster.length}명 · 전사한 대원은 경험치와 계급을 모두 잃는다`));
  const tools = el('div', 'barracks-tools');
  const recruit = button('', () => cb.onRecruit(), 'recruit', !canAfford(vm.materials, vm.recruitCost));
  recruit.append(el('span', undefined, '신병 모집 '), costView(vm.recruitCost, vm.materials));
  tools.append(recruit, button(ui.showMemorial ? '명단 보기' : `추모 명단 (${vm.memorial.length})`, () => cb.onToggleMemorial(), 'memorial-toggle'));
  sec.append(tools);
  if (ui.showMemorial) {
    const wall = el('div', 'memorial');
    wall.append(el('span', 'term-label', '■ 추모 명단'));
    if (vm.memorial.length === 0) wall.append(el('p', 'subtitle', '아직 잃은 대원이 없습니다.'));
    for (const m of vm.memorial) {
      const r = el('div', `memorial-row${isOfficer(m.rank) ? ' officer' : ''}`);
      r.append(
        classBadge(m.classId),
        el('strong', undefined, m.name),
        el('span', undefined, RANK_NAMES[m.rank]),
        el('span', undefined, `작전 ${m.missions} · 처치 ${m.kills}`),
        el('span', 'tone-danger', `전사: ${m.lostIn}`),
        ...(isOfficer(m.rank) ? [el('span', 'chip goal', '장교')] : []),
      );
      wall.append(r);
    }
    sec.append(wall);
    return sec;
  }
  const split = el('div', 'barracks-split');
  const list = el('div', 'roster');
  for (const s of vm.roster) list.append(soldierRow(vm, s, s.id === ui.soldierId, cb, opts));
  split.append(list);
  const sel = vm.roster.find((s) => s.id === ui.soldierId) ?? vm.roster[0];
  if (sel) split.append(soldierDetail(vm, sel, ui, cb, opts));
  sec.append(split);
  return sec;
}

// ---------- 정비소 ----------

function renderEngineering(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section engineering');
  sec.append(sectionHead('정비소', '장착한 장비는 다른 대원이 쓸 수 없다. 전사하면 장비도 잃는다.'));
  const inv = el('div', 'inventory');
  inv.append(el('span', 'term-label', '■ 재고'));
  for (const g of [...vm.armors, ...vm.items]) {
    const left = gearAvailable(vm, g.id, null);
    const r = el('div', 'inv-row');
    r.append(
      el('strong', undefined, g.name),
      el('span', 'subtitle', g.desc),
      el('span', 'inv-count', g.owned === null ? '기본 지급' : `보유 ${g.owned} · 여유 ${Math.max(0, left)}`),
    );
    inv.append(r);
  }
  const craft = el('div', 'craft-list');
  craft.append(el('span', 'term-label', '■ 제작'));
  for (const c of vm.crafts) {
    const r = el('div', `craft-row${c.unlocked ? '' : ' locked'}`);
    r.dataset.craft = c.id;
    const full = craftAtMax(c);
    r.append(el('strong', undefined, c.name), el('span', 'subtitle', !c.unlocked ? '연구 필요' : full ? `보유 ${c.owned} / ${c.max} — 더 만들 수 없다` : c.desc), costView(c.cost, vm.materials));
    r.append(button(full ? '보유 중' : '제작', () => cb.onCraft(c.id), '', !c.unlocked || full || !canAfford(vm.materials, c.cost)));
    craft.append(r);
  }
  const split = el('div', 'eng-split');
  split.append(inv, craft);
  sec.append(split);
  if (vm.councilRequests) sec.append(renderCouncilRequests(vm.councilRequests, cb));
  if (vm.satellites) sec.append(renderSatellites(vm.satellites, cb));
  if (vm.foundry) sec.append(renderFoundry(vm, vm.foundry, cb));
  return sec;
}

/** 협약 요청 납품 (04 3.6): 지역이 요구한 재료·위성을 기한 안에 넘기면 자금·인력 보상과 공포 −1 */
function renderCouncilRequests(list: readonly CouncilRequestRow[], cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'council-requests');
  const head = el('div', 'satellite-head');
  head.append(el('span', 'term-label', '■ 협약 요청'), el('span', 'chip', `${list.length}건`));
  box.append(head);
  if (list.length === 0) box.append(el('p', 'subtitle', '지금 들어온 협약 요청이 없다. 요청은 지구 상황판에 카드로 도착한다.'));
  for (const r of list) {
    const row = el('div', `request-row${r.block ? ' blocked' : ''}${r.daysLeft <= 3 ? ' urgent' : ''}`);
    row.dataset.request = r.id;
    const info = el('div', 'foundry-info');
    info.append(el('span', 'term-label', `${r.regionName} 요청 · ${r.daysLeft}일 남음`), el('strong', undefined, r.label), el('span', 'request-reward', `보상: ${r.rewardText}`));
    if (r.block) info.append(el('span', 'tone-danger foundry-note request-block', r.block));
    const side = el('div', 'foundry-side');
    side.append(el('span', `chip${r.have >= r.quantity ? ' extract' : ''}`, `보유 ${r.have} / ${r.quantity}`));
    if (cb.onFulfillRequest) side.append(button('납품', () => cb.onFulfillRequest?.(r.id), 'request-fulfill', r.block !== null));
    row.append(info, side);
    box.append(row);
  }
  return box;
}

/** 위성 제작 주문 (04 3.4, 06 5.3): 기술자 5+, 한 기당 자금 100, 12일(수량과 무관). 막힌 이유를 버튼 옆에 적는다 */
function renderSatellites(s: SatelliteOrderView, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'satellite-order');
  const head = el('div', 'satellite-head');
  head.append(
    el('span', 'term-label', '■ 위성 제작'),
    el('span', 'chip', `창고 ${s.stock}기`),
    el('span', `chip${s.inUse >= s.capacity ? ' tone-danger' : ''}`, `궤도 ${s.inUse}/${s.capacity}기`),
    el('span', 'chip', `기술자 ${s.engineers}명`),
  );
  box.append(head);
  const row = el('div', 'satellite-row');
  const info = el('div', 'foundry-info');
  info.append(
    el('strong', undefined, '감시 위성'),
    el('span', 'subtitle', '궤도에 올리면 그 지역의 공포가 내려가고 비행체 탐지와 월간 지원이 늘어난다. 발사는 지구 상황판에서 한다.'),
  );
  const blocks1 = satelliteOrderBlocks(s, 1);
  if (blocks1.length > 0) info.append(el('span', 'tone-danger foundry-note satellite-block', blocks1.join(' · ')));
  if (s.inUse + s.stock >= s.capacity) info.append(el('span', 'foundry-note satellite-cap', `위성 통신소 용량이 찼다 — 더 올리려면 기지 건설로 통신소를 늘려야 한다`));
  row.append(info);
  const side = el('div', 'foundry-side');
  const cost = el('div', 'foundry-cost');
  cost.append(el('span', 'chip', `한 기당 에너지 시료 ${s.unitCost}`), el('span', 'term-label', `${s.days}일 · 기술자 ${s.minEngineers}+`));
  side.append(cost);
  if (cb.onOrderSatellite) {
    for (const q of [1, 2]) {
      const blocked = satelliteOrderBlocks(s, q).length > 0;
      const b = button(`${q}기 주문 (${s.unitCost * q})`, () => cb.onOrderSatellite?.(q), 'satellite-order-btn', blocked);
      b.dataset.qty = String(q);
      side.append(b);
    }
  }
  row.append(side);
  box.append(row);
  if (s.orders.length > 0) {
    const list = el('div', 'satellite-orders');
    for (const o of s.orders) {
      const r = el('div', 'satellite-order-row');
      const bar = el('div', 'mini-bar wide');
      const fill = el('div', 'mini-fill');
      fill.style.width = `${(1 - o.daysLeft / Math.max(1, o.days)) * 100}%`;
      bar.append(fill);
      r.append(el('span', 'chip shield', `제작 중 ${o.quantity}기`), el('span', 'term-label', `${o.daysLeft}일 남음 / ${o.days}일`), bar);
      list.append(r);
    }
    box.append(list);
  }
  return box;
}

const FOUNDRY_STATE_NAMES = { done: '완료', active: '진행 중', available: '시작 가능', blocked: '조건 부족', locked: '잠김' } as const;

/** 개량 공방 (06 6절): 과제 16개. 동시 진행 제한 없음, 기술자는 공유, 시작할 때 비용 전부, 취소하면 50% 환불 */
function renderFoundry(vm: BaseViewModel, list: readonly FoundryView[], cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'foundry');
  const head = el('div', 'foundry-head');
  head.append(el('span', 'term-label', '■ 개량 공방'));
  if (vm.engineers !== undefined) head.append(el('span', 'chip', `기술자 ${vm.engineers}명`));
  const noFacility = list.some((f) => f.shortages.some((s) => s.kind === 'facility'));
  if (noFacility) head.append(el('span', 'tone-danger foundry-warn', '개량 공방이 없다 — 지휘실에서 기지 건설로 지어야 과제를 시작할 수 있다'));
  box.append(head);
  const rows = el('div', 'foundry-list');
  for (const f of list) {
    const row = el('div', `foundry-row state-${f.status}${f.status === 'done' && !f.effectOn ? ' off' : ''}`);
    row.dataset.foundry = f.def.id;
    const chipCls = f.status === 'done' ? 'extract' : f.status === 'active' ? 'shield' : f.status === 'available' ? 'goal' : '';
    row.append(el('span', `chip ${chipCls}`.trim(), FOUNDRY_STATE_NAMES[f.status]));
    const info = el('div', 'foundry-info');
    info.append(el('strong', undefined, f.def.name));
    if (f.status === 'locked') {
      info.append(el('span', 'subtitle', `연구 필요: ${researchName(f.def.prereq)}`));
    } else {
      info.append(el('span', 'subtitle', f.def.description));
      if (f.status === 'done' && !f.effectOn) info.append(el('span', 'tone-danger foundry-note', '효과 꺼짐 — 개량 공방이 철거됐다'));
      if (f.status === 'blocked') {
        const why = f.shortages.map((s) => foundryShortageText(s, itemName)).join(' · ');
        info.append(el('span', 'tone-danger foundry-note', why));
      }
      if (f.paused) info.append(el('span', 'tone-danger foundry-note', '중단 — 개량 공방이 없어 진행이 멈췄다'));
    }
    row.append(info);
    const side = el('div', 'foundry-side');
    if (f.status === 'active') {
      const bar = el('div', 'mini-bar wide');
      const fill = el('div', 'mini-fill');
      fill.style.width = `${(1 - (f.daysLeft ?? f.days) / Math.max(1, f.days)) * 100}%`;
      bar.append(fill);
      side.append(el('span', 'term-label', `${f.daysLeft ?? f.days}일 남음 / ${f.days}일`), bar);
      if (cb.onFoundryCancel) side.append(button('취소 (50% 환불)', () => cb.onFoundryCancel?.(f.def.id), 'foundry-cancel'));
    } else if (f.status === 'available' || f.status === 'blocked') {
      const cost = el('div', 'foundry-cost');
      cost.append(el('span', 'chip', `에너지 시료 ${f.funds}`));
      for (const [k, n] of Object.entries(f.items)) if (n) cost.append(el('span', 'chip', `${itemName(k)} ${n}`));
      cost.append(el('span', 'term-label', `${f.days}일 · 기술자 ${f.def.minEngineers}+`));
      side.append(cost);
      if (cb.onFoundryStart) side.append(button('개량 시작', () => cb.onFoundryStart?.(f.def.id), 'foundry-start', f.status !== 'available'));
    }
    row.append(side);
    rows.append(row);
  }
  box.append(rows);
  box.append(el('p', 'subtitle', '과제는 여러 개를 함께 돌릴 수 있다. 작전 1회(3일)마다 연구와 함께 진행된다. 완료한 개량은 개량 공방이 있을 때만 효과가 있다.'));
  return box;
}

// ---------- 연구실 ----------

const RESEARCH_STATE_NAMES = { locked: '잠김', available: '연구 가능', active: '진행 중', done: '완료' } as const;

function renderLab(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section lab');
  const busy = vm.research.some((r) => r.state === 'active');
  const queued = vm.research.filter((r) => r.note?.startsWith('대기열')).length;
  const queueFull = vm.researchQueueMax !== undefined && queued >= vm.researchQueueMax;
  sec.append(sectionHead('연구실', `해금된 무기 단계: ${vm.unlockedTiers.map((t) => WEAPON_TIER_NAMES[t]).join(' · ')}`));
  const list = el('div', 'research-list');
  for (const r of vm.research) {
    const row = el('div', `research-row state-${r.state}`);
    row.dataset.research = r.id;
    const info = el('div');
    info.append(el('strong', undefined, r.name), el('span', 'subtitle', r.desc));
    if (r.note) info.append(el('span', 'research-note', r.note));
    row.append(el('span', `chip ${r.state === 'done' ? 'extract' : r.state === 'active' ? 'shield' : ''}`.trim(), RESEARCH_STATE_NAMES[r.state]), info);
    if (r.state === 'active') {
      const bar = el('div', 'mini-bar wide');
      const fill = el('div', 'mini-fill');
      fill.style.width = `${(r.progress ?? 0) * 100}%`;
      bar.append(fill);
      row.append(bar);
    } else if (r.state === 'available') {
      const go = el('div', 'research-go');
      // 기본 3종 비용이 없고 다른 재료만 들면 "무료" 대신 그 재료만 보인다
      if (!r.costItems?.length || costEntries(r.cost).length > 0) go.append(costView(r.cost, vm.materials));
      for (const [k, n] of r.costItems ?? []) go.append(el('span', `chip${r.blocked ? ' tone-danger' : ''}`, `${itemName(k)} ${n}`));
      const isQueued = r.note?.startsWith('대기열') ?? false;
      const canQueue = vm.researchQueueMax !== undefined;
      const label = !busy || isQueued ? '연구 시작' : canQueue ? '대기열에 추가' : '연구 시작';
      const disabled = (busy && !canQueue && !isQueued) || (busy && canQueue && !isQueued && queueFull) || r.blocked === true || !canAfford(vm.materials, r.cost);
      // 연구가 비어 있을 때 시작할 수 있는 연구는 지금 할 일 (주 버튼)
      go.append(button(label, () => cb.onResearch(r.id), !busy && !disabled ? 'primary' : '', disabled));
      row.append(go);
    }
    list.append(row);
  }
  sec.append(list);
  if (busy)
    sec.append(
      el(
        'p',
        'subtitle',
        vm.researchQueueMax !== undefined
          ? `연구는 한 번에 하나씩 진행되고, 대기열(최대 ${vm.researchQueueMax}개)은 차례로 이어진다. 작전 1회(3일)마다 진행된다.`
          : '연구는 한 번에 하나만 진행한다. 작전을 마칠 때마다 진행된다.',
      ),
    );
  return sec;
}

// ---------- 훈련 시설 ----------

function renderTraining(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section training');
  sec.append(sectionHead('장교 훈련소', `현재 분대 ${vm.squadSize}명 · 최대 ${SQUAD_SIZE.max}명 · 장교를 보유해야 과정을 열 수 있다`));
  const slots = el('div', 'squad-size');
  for (let i = 0; i < SQUAD_SIZE.max; i++) slots.append(el('i', i < vm.squadSize ? 'on' : undefined));
  sec.append(slots);
  const list = el('div', 'upgrade-list');
  for (const u of vm.squadUpgrades) {
    const row = el('div', `upgrade-row${u.done ? ' done' : ''}`);
    row.dataset.size = String(u.size);
    const next = u.size === vm.squadSize + 1;
    const info = el('div');
    info.append(el('strong', undefined, `${u.name} — 분대 ${u.size}명`), el('span', u.requirementMet ? 'tone-extract' : 'tone-danger', `조건: ${u.requirement}`));
    row.append(info);
    if (u.done) row.append(el('span', 'chip extract', '완료'));
    else {
      row.append(costView(u.cost, vm.materials));
      row.append(button('확장', () => cb.onSquadUpgrade(u.size), '', !next || !u.requirementMet || !canAfford(vm.materials, u.cost)));
    }
    list.append(row);
  }
  sec.append(list);
  if (vm.trainings) sec.append(renderTrainings(vm, vm.trainings, cb));
  return sec;
}

const TRAINING_STATE_NAMES = { done: '이수', available: '이수 가능', locked: '조건 부족' } as const;

/** 장교 훈련 과제: 한 번 이수하면 캠페인 끝까지 효과. 권역 할인이면 원래 비용을 함께 보인다 */
function renderTrainings(vm: BaseViewModel, list: readonly TrainingRow[], cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'training-projects');
  box.append(el('span', 'term-label', '■ 훈련 과제'));
  for (const t of list) {
    const row = el('div', `upgrade-row training-row state-${t.state}`);
    row.dataset.training = t.id;
    const info = el('div');
    info.append(el('strong', undefined, t.name), el('span', 'subtitle', t.desc));
    if (t.state === 'locked') info.append(el('span', 'tone-danger', `조건: ${t.requirement}`));
    row.append(info);
    if (t.state === 'done') row.append(el('span', 'chip extract', TRAINING_STATE_NAMES.done));
    else {
      const cost = el('div', 'training-cost');
      if (t.baseCost) {
        const was = costView(t.baseCost, vm.materials);
        was.classList.add('was');
        cost.append(was, el('span', 'chip goal', '협정 할인'));
      }
      cost.append(costView(t.cost, vm.materials));
      row.append(cost);
      if (cb.onTraining) row.append(button('이수', () => cb.onTraining?.(t.id), 'training-buy', t.state !== 'available' || !canAfford(vm.materials, t.cost)));
    }
    box.append(row);
  }
  return box;
}

// ---------- 출격 준비 ----------

function option(value: string, label: string, selected: boolean, disabled = false): HTMLOptionElement {
  const o = el('option', undefined, label);
  o.value = value;
  o.selected = selected;
  o.disabled = disabled;
  return o;
}

function labeledSelect(label: string, sel: HTMLSelectElement): HTMLElement {
  const l = el('label', 'field');
  l.append(el('span', 'term-label', label), sel);
  return l;
}

function slotCard(vm: BaseViewModel, ui: BaseUiState, index: number, cb: BaseCallbacks, opts: BaseRenderOptions, leader: string | null): HTMLElement {
  const id = ui.slots[index] ?? null;
  const s = id ? vm.roster.find((x) => x.id === id) : undefined;
  const card = el('div', `slot-card${s ? '' : ' empty'}${s && s.id === leader ? ' leader' : ''}`);
  card.dataset.slot = String(index);
  card.append(el('span', 'slot-no', `${index + 1}`));
  // 대원 선택: 출격 가능한 대원 + 비움
  const who = el('select', 'slot-select ui-select');
  who.setAttribute('aria-label', `${index + 1}번 칸 대원`);
  who.append(option('', '— 비움 —', !s));
  for (const r of vm.roster) {
    const inOther = ui.slots.includes(r.id) && r.id !== id;
    const label = `${r.name} · ${CLASS_SHORT[r.classId]} ${RANK_NAMES[r.rank]}${isDeployable(r) ? '' : ' (부상)'}${inOther ? ' (교체)' : ''}`;
    who.append(option(r.id, label, r.id === id, !isDeployable(r)));
  }
  who.addEventListener('change', () => cb.onSlot(index, who.value || null));
  if (!s) {
    const whoBox = el('div', 'slot-who');
    whoBox.append(who, el('p', 'ui-text', '빈 칸 — 대원을 고르세요'));
    card.append(whoBox);
    return card;
  }
  // 대원: 초상과 병과가 먼저 보이게 (결정 52). 이름 아래 병과·계급·핵심 수치, 그 아래 대원 바꾸기
  const head = el('div', 'slot-head slot-who');
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) head.append(portrait);
  const t = el('div', 'slot-id');
  const nameLine = el('div', 'slot-name');
  nameLine.append(classBadge(s.classId), el('strong', undefined, s.name), rankBadge(s.rank));
  if (s.id === leader) nameLine.append(el('span', 'leader-mark chip goal', '분대장'));
  t.append(nameLine, el('span', 'slot-stats ui-num', `체력 ${s.maxHp} · 조준 ${s.aim} · 기동 ${s.mobility}`, { title: `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}` }), who);
  head.append(t);
  card.append(head);
  // 장비 교체. 총기 선택지(결정 35)가 있으면 총기 × 단계, 없으면 예전 무기 단계
  const weapon = el('select', 'equip-weapon');
  const guns = vm.gunOptions?.[s.id];
  if (guns) {
    for (const o of guns) weapon.append(option(`${o.gun}:${o.tier}`, gunOptionLabel(o), o.equipped, gunOptionBlocked(o)));
    weapon.addEventListener('change', () => {
      const o = guns.find((x) => `${x.gun}:${x.tier}` === weapon.value);
      if (o) cb.onEquip(s.id, { slot: 'weapon', gun: o.gun, tier: o.tier });
    });
  } else {
    for (const tier of ['conventional', 'laser', 'pulse'] as const) {
      const unlocked = vm.unlockedTiers.includes(tier);
      weapon.append(option(tier, `${weaponName(s.classId, tier)}${unlocked ? '' : ' (연구 필요)'}`, s.loadout.weaponTier === tier, !unlocked));
    }
    weapon.addEventListener('change', () => cb.onEquip(s.id, { slot: 'weapon', tier: weapon.value as WeaponTier }));
  }
  const armor = el('select', 'equip-armor');
  for (const a of vm.armors) {
    const left = gearAvailable(vm, a.id, s.id);
    armor.append(option(a.id, `${a.name}${a.owned === null ? '' : ` (여유 ${Math.max(0, left)})`}`, s.loadout.armor === a.id, a.id !== s.loadout.armor && left <= 0));
  }
  armor.addEventListener('change', () => cb.onEquip(s.id, { slot: 'armor', id: armor.value }));
  const item = el('select', 'equip-item');
  const cur = s.loadout.items[0] ?? '';
  item.append(option('', '— 없음 —', cur === ''));
  for (const g of vm.items) {
    const left = gearAvailable(vm, g.id, s.id);
    item.append(option(g.id, `${g.name} (여유 ${Math.max(0, left)})`, cur === g.id, g.id !== cur && left <= 0));
  }
  item.addEventListener('change', () => cb.onEquip(s.id, { slot: 'item', index: 0, id: item.value || null }));
  const wBox = el('div', 'slot-weapon');
  wBox.append(labeledSelect('주무기', weapon));
  const held = guns?.find((o) => o.equipped);
  if (held) {
    // 비교 기준: 같은 단계의 병과 기본 총 (지금 총이 기본 총이면 비교 없음)
    const base = guns?.find((o) => o.tier === held.tier && findGun(o.gun)?.standard && o.gun !== held.gun);
    wBox.append(gunInfo(held, base));
    weapon.title = held.desc;
  } else {
    const ws = weaponStatText(vm.weaponStats?.[CLASS_WEAPON_KIND[s.classId]]);
    if (ws) wBox.append(el('span', 'term-label weapon-stat', ws));
  }
  const gBox = el('div', 'slot-gear');
  gBox.append(labeledSelect('방어구', armor), labeledSelect('장비', item));
  card.append(wBox, gBox, tacticsBlock(s, cb));
  return card;
}

/**
 * 사격 방식(결정 38, 총마다 2~3가지)과 표적 우선순위(결정 39, 6종). 출격 준비 칸과 병영 상세에 같은 모양으로 쓴다.
 * 고른 항목의 설명 한 줄을 아래에 적는다. 콜백이 없으면 버튼을 끈 채 현재 값만 보인다.
 */
function tacticsBlock(s: SoldierRecord, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'tactics');
  const mode = soldierFireMode(s);
  const fire = el('div', 'tactic-row fire-modes', undefined, { role: 'group', 'aria-label': '사격 방식' });
  fire.append(el('span', 'term-label', '사격'));
  for (const m of soldierFireModes(s)) {
    const on = m === mode;
    const b = button('', () => !on && cb.onFireMode?.(s.id, m), `tactic-btn fire-mode${on ? ' on' : ''}`, !cb.onFireMode && !on);
    b.dataset.mode = m;
    b.title = FIRE_MODES[m].description;
    b.setAttribute('aria-pressed', String(on));
    b.append(fireModeIcon(m), el('span', undefined, FIRE_MODES[m].name));
    fire.append(b);
  }
  box.append(fire, el('span', 'tactic-desc fire-desc', FIRE_MODES[mode].description));
  const target = soldierTarget(s);
  const tgt = el('div', 'tactic-row targets', undefined, { role: 'group', 'aria-label': '표적 우선순위' });
  tgt.append(el('span', 'term-label', '표적'));
  for (const p of TARGET_PRIORITY_IDS) {
    const on = p === target;
    const b = button('', () => !on && cb.onTargetPriority?.(s.id, p), `tactic-btn target${on ? ' on' : ''}`, !cb.onTargetPriority && !on);
    b.dataset.target = p;
    b.title = `${TARGET_PRIORITIES[p].name}: ${TARGET_PRIORITIES[p].description}`;
    b.setAttribute('aria-label', TARGET_PRIORITIES[p].name);
    b.setAttribute('aria-pressed', String(on));
    b.append(targetIcon(p));
    tgt.append(b);
  }
  box.append(tgt, el('span', 'tactic-desc target-desc', `${TARGET_PRIORITIES[target].name} — ${TARGET_PRIORITIES[target].description}`));
  return box;
}

/** 들고 있는 총의 수치 칸과 성격 (결정 52: 병과 기본 총과 비교해 ▲ 나음 / ▼ 못함). borrowed 면 임시 수치 표시 */
function gunInfo(o: GunOptionView, base?: GunOptionView): HTMLElement {
  const box = el('div', 'gun-info');
  const stats = el('div', 'weapon-stat gun-stats', undefined, { title: base ? `${base.name} 대비 ▲ 나음 · ▼ 못함` : gunStatsText(o.stats, o.perShell) });
  for (const c of gunStatChips(o.stats, o.perShell, base?.stats)) {
    const chip = el('span', `gun-stat${c.delta ? ` ${c.delta}` : ''}`, undefined, { 'data-stat': c.key });
    chip.append(c.text);
    if (c.delta) chip.append(el('b', 'gun-delta', c.delta === 'up' ? '▲' : '▼'));
    stats.append(chip);
  }
  box.append(stats, el('span', 'gun-desc', o.desc));
  if (o.stats.borrowed) box.append(el('span', 'gun-borrowed', '수치 임시: 같은 계열 기본 총 기준'));
  return box;
}

function renderLaunch(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section launch');
  const mission = vm.missions.find((m) => m.id === ui.missionId);
  // 머리줄 오른쪽에 출격 버튼과 문제 목록 (결정 52: 아래 고정 바를 없애 6명 칸이 한 화면에 들어오게)
  const head = sectionHead('출격 준비', mission ? `${mission.title} · ${MISSION_KIND_NAMES[mission.kind]} · ${mission.region}` : '작전이 선택되지 않았습니다');
  head.classList.add('launch-head');
  sec.append(head);
  const leader = squadLeaderId(vm.roster, ui.slots);
  const info = el('div', 'launch-info');
  if (mission) {
    const brief = el('div', 'launch-brief');
    brief.append(el('span', 'ui-label', '목표'), el('span', undefined, MISSION_KIND_GOALS[mission.kind]), difficultyPips(mission.difficulty));
    info.append(brief);
  }
  info.append(
    el(
      'p',
      `launch-leader ${leader ? 'tone-goal' : 'subtitle'}`,
      leader
        ? `분대장: ${vm.roster.find((s) => s.id === leader)!.name} — 활동 중이면 분대 전체가 지휘 보너스를 받는다`
        : '분대장 없음 — 장교(소위 이상)를 배치하면 지휘 보너스를 받는다',
    ),
  );
  sec.append(info);
  const slots = el('div', 'slot-grid');
  for (let i = 0; i < SQUAD_SIZE.max; i++) {
    if (i < vm.squadSize) slots.append(slotCard(vm, ui, i, cb, opts, leader));
    else {
      const locked = el('div', 'slot-card locked');
      locked.append(el('span', 'slot-no', `${i + 1}`), el('p', 'subtitle', '잠김 — 장교 훈련소에서 분대 확장'));
      slots.append(locked);
    }
  }
  const check = checkLaunch(vm, ui);
  const foot = el('div', 'launch-foot');
  if (!check.ok) {
    const probs = el('ul', 'launch-problems');
    for (const p of check.problems) probs.append(el('li', 'tone-danger', p));
    foot.append(probs);
  }
  const go = el('div', 'buttons');
  go.append(button('작전실로', () => cb.onTab('ops')), button('출격', () => cb.onLaunch(), 'primary launch-go', !check.ok));
  foot.append(go);
  head.append(foot);
  sec.append(slots);
  return sec;
}
