// 기지 화면: "뷰 모델 + 화면 선택 상태 → DOM" 순수 렌더 함수. 상태를 바꾸지 않고, 사용자의 행동은 콜백으로만 알린다.
// 화면 톤은 현장 작전 단말기(style.css)를 따르고, 기지 전용 배치는 base.css 에 둔다.
// 지휘실은 기지 단면도(장르 요소, 전략층 설계 04 1.2절 격자)로 그린다. 원작 아트·UI 배치·로고는 모사하지 않는다.
import { cellPips, soldierCells } from '../cells/soldierCells';
import { CLASS_NAMES, DIFFICULTY_NAMES, MATERIAL_NAMES, MISSION_KIND_GOALS, MISSION_KIND_NAMES, RANK_NAMES } from '../../content/content';
import { CLASS_WEAPON_KIND } from '../../content/visuals';
import { createHubGrid, type GroundRoomId, type HubRoom } from '../basebuild/hubGrid';
import { CANVAS_W, HUB_H, HUB_TOP, SURFACE_TOP, cellRect } from '../basebuild/draw';
import { hubKindName, hubSummary, hubVisibleFloors, type HubGo } from './hubSummary';
import { toBaseLayoutView } from '../basebuild/model';
import { SQUAD_SIZE } from '../../squad/contract';
import { findGun } from '../../content/guns';
import { checkLaunch, launchSupport, BASE_GRID, isDeployable, layoutCell, squadLeaderId, type BaseTab, type BaseUiState, type BaseViewModel, type FacilityCellView, type LoadoutOption, gunStatsText, gunStatChips, weaponStatText, type GunOptionView } from './model';
import { LOADOUT_SLOT_NAMES, equippedOption, loadoutOf, optionArtId, type LoadoutSlot } from '../loadout/model';
import { itemPicture, researchPicture } from '../art/artView';
import type { SoldierRecord } from '../../squad/contract';
import { renderBarracks } from './barracksView';
import { renderOps } from './opsView';
import { renderEngineering } from './engineeringView';
import { renderLab } from './labView';
import { renderTraining } from './trainingView';
import { hangarSummary } from '../hangar/model';
import { pilotsWaiting } from './pilotBarracks';
import { squadEmblem } from '../squads/emblem';
import { squadLineup } from '../squads/scene';
import { renderSquads } from '../squads/view';
import { benefitText, deployBlockText, fillCandidates, slotBenefit, slotsUntouched, squadMembers } from '../squads/model';
import { type BaseCallbacks, type BaseRenderOptions, rosterSubject, el, button, classBadge, fatigueTag, rankBadge, sectionHead, tacticsBlock } from './viewParts';

// 다른 화면(디브리핑·패배·엔딩)이 view 에서 가져가던 이름은 그대로 둔다
export { button, classBadge, el, rankBadge } from './viewParts';
export type { BaseCallbacks, BaseRenderOptions } from './viewParts';

export const TAB_ORDER: readonly BaseTab[] = ['hub', 'ops', 'barracks', 'engineering', 'lab', 'training', 'hangar', 'squads', 'launch'];

export const TAB_NAMES: Record<BaseTab, string> = {
  hub: '지휘실',
  ops: '작전실',
  barracks: '병영',
  engineering: '정비소',
  lab: '연구실',
  training: '장교 훈련소',
  hangar: '격납고',
  squads: '분대',
  launch: '출격 준비',
};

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
    // 방금 끝난 연구는 그림으로도 알리고, 누르면 연구실에서 보고서를 연다
    for (const id of vm.finishedResearch ?? []) {
      const pic = researchPicture(id, { label: true });
      if (!pic || !cb.onPickResearch) continue;
      const b = button('', () => cb.onPickResearch?.(id), 'ui-btn notice-research');
      b.dataset.finished = id;
      b.append(pic, el('span', undefined, '보고서 보기'));
      n.append(b);
    }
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
  const psi = vm.enhance?.psi?.gifted.filter((g) => g.choices.length > 0).length ?? 0;
  const waiting = vm.promotions.length + (vm.classChoice?.pending.length ?? 0) + psi;
  if (tab === 'barracks' && waiting > 0) return String(waiting);
  const perks = pilotsWaiting(vm.hangarCampaign);
  if (tab === 'hangar' && perks > 0) return String(perks);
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
      return renderOps(vm, ui, cb, opts);
    case 'barracks':
      return renderBarracks(vm, ui, cb, opts);
    case 'engineering':
      return renderEngineering(vm, ui, cb);
    case 'lab':
      return renderLab(vm, ui, cb);
    case 'training':
      return renderTraining(vm, ui, cb);
    case 'hangar':
      return renderHangarTab(vm, cb);
    case 'squads':
      return renderSquads(vm, ui, cb, opts);
    case 'launch':
      return renderLaunch(vm, ui, cb, opts);
  }
}

/** 격납고 (결정 89): 내용은 presentation/hangar 의 HangarView 가 그린다 */
function renderHangarTab(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section hangar');
  const panel = cb.hangarPanel?.() ?? null;
  sec.append(sectionHead('격납고', vm.hangarCampaign ? hangarSummary(vm.hangarCampaign) : undefined), panel ?? el('p', 'ui-card is-quiet', '격납고 정보가 없다.'));
  return sec;
}

// ---------- 지휘실 ----------

/** 지상 고정 방 (전략층 설계 1.2절): 단면도 맨 위 줄. tab 이 없으면 후속 범위(잠김) */
interface GroundRoom {
  id: GroundRoomId;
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
    tab: 'hangar',
    lines: (vm, ui) => [
      vm.hangar ? `요격기 ${vm.hangar.interceptors}기 · 파일럿 ${vm.hangar.pilots}명` : '요격기 없음',
      `${ui.missionId ? '수송기 출격 대기' : '수송기 대기'} · 분대 ${vm.squadSize}명`,
    ],
  },
  {
    id: 'barracks',
    name: '병영',
    tab: 'barracks',
    lines: (vm) => {
      const ready = vm.roster.filter(isDeployable).length;
      const wounded = vm.roster.filter((s) => s.status === 'wounded').length;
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
  let hiddenFloors = 0;
  if (vm.base) {
    // 기지 건설 위젯: 지상 위장 시설·지상 방(surface)과 지하 격자를 한 캔버스로 그리고,
    // 방·칸마다 투명 버튼(data-room / data-cell)을 겹친다. 방 글자는 캠페인 상태로 채운다 (결정 57)
    // 빈 지층이 화면을 차지하지 않게, 파낸 층 + 1층까지만 보이고 나머지는 접는다 (결정 52)
    const shown = ui.hubAllFloors ? BASE_GRID.floors : hubVisibleFloors(vm, BASE_GRID.floors);
    hiddenFloors = BASE_GRID.floors - shown;
    const crop = el('div', 'hub-grid-crop');
    const r = cellRect(shown, 0);
    const visibleH = Math.min(HUB_H, r.y + r.h - HUB_TOP + 6 * 3) + (HUB_TOP - SURFACE_TOP);
    crop.style.aspectRatio = `${CANVAS_W} / ${visibleH}`;
    const rooms: HubRoom[] = GROUND_ROOMS.map((room) => ({ id: room.id, title: room.name, lines: room.lines(vm, ui) }));
    crop.append(
      createHubGrid(vm.base.layout, {
        onCell: (f, c, st) => cb.onBaseCell?.(f, c, st),
        activity: vm.base.activity,
        surface: true,
        rooms,
        onRoom: (id) => {
          const tab = GROUND_ROOMS.find((g) => g.id === id)?.tab;
          if (tab) cb.onTab(tab);
        },
      }),
    );
    xs.append(crop);
  } else {
    // 기지 건설이 연결되기 전 (목업): 지상 방 줄은 DOM, 지하는 글자 격자
    const surface = el('div', 'xs-surface');
    surface.append(el('span', 'xs-sky-label term-label', '기지 단면도 · 지상 위장 시설'));
    const ground = el('div', 'xs-ground');
    for (const room of GROUND_ROOMS) ground.append(groundRoom(room, vm, ui, cb));
    xs.append(surface, ground);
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

// ---------- 작전실: opsView.ts ----------

// ---------- 출격 준비 ----------

/** 장비 그림 칸: 누르면 그 칸이 열린 장비 창 (병영과 같은 창, 결정 67). 막힌 이유와 바꾸기는 창이 맡는다 */
function gearTile(s: SoldierRecord, slot: LoadoutSlot, o: LoadoutOption | undefined, cb: BaseCallbacks): HTMLElement {
  const label = LOADOUT_SLOT_NAMES[slot];
  const b = button('', () => cb.onOpenLoadout?.(s.id, slot), `gear-tile equip-${slot}`, !cb.onOpenLoadout);
  b.dataset.equip = slot;
  b.dataset.value = o?.key ?? '';
  b.title = `${label} 바꾸기${o ? ` — ${o.desc}` : ''}`;
  b.setAttribute('aria-label', `${s.name} ${label}: ${o?.name ?? '비움'} — 바꾸기`);
  const art = el('span', `gear-art gear-art-${slot}`);
  const id = o ? optionArtId(o) : null;
  const pic = id ? itemPicture(id, { size: slot === 'weapon' ? 'wide' : 'icon' }) : null;
  if (pic) art.append(pic);
  const text = el('span', 'gear-text');
  text.append(el('span', 'term-label', label), el('strong', undefined, o?.name ?? '비움'));
  b.append(art, text);
  return b;
}

/** 대원 고르기 단추 (초상을 누르면 명단 초상 창, 출격 준비 그림 중심) */
function pickButton(index: number, cb: BaseCallbacks, label: string): HTMLButtonElement {
  const b = button('', () => cb.onPickSoldier?.(index), 'slot-pick-btn', !cb.onPickSoldier);
  b.dataset.pick = String(index);
  b.setAttribute('aria-label', label);
  b.title = label;
  return b;
}

function slotCard(vm: BaseViewModel, ui: BaseUiState, index: number, cb: BaseCallbacks, opts: BaseRenderOptions, leader: string | null): HTMLElement {
  const id = ui.slots[index] ?? null;
  const s = id ? vm.roster.find((x) => x.id === id) : undefined;
  const card = el('div', `slot-card${s ? '' : ' empty'}${s && s.id === leader ? ' leader' : ''}`);
  card.dataset.slot = String(index);
  card.append(el('span', 'slot-no', `${index + 1}`));
  if (!s) {
    const add = pickButton(index, cb, `${index + 1}번 칸에 대원 배치`);
    add.classList.add('slot-add');
    add.append(el('span', 'slot-add-mark', '+', { 'aria-hidden': 'true' }), el('span', undefined, '대원 배치'));
    const whoBox = el('div', 'slot-who');
    whoBox.append(add, el('p', 'ui-text', '빈 칸 — 초상을 눌러 대원을 고르세요'));
    card.append(whoBox);
    return card;
  }
  // 대원: 초상을 누르면 대원 바꾸기 (결정 52의 초상 먼저). 이름 아래 병과·계급·핵심 수치
  const head = el('div', 'slot-head slot-who');
  const swap = pickButton(index, cb, `${index + 1}번 칸 대원 바꾸기 (지금 ${s.name})`);
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) swap.append(portrait);
  else swap.append(classBadge(s.classId));
  swap.append(el('span', 'slot-pick-hint', '바꾸기'));
  head.append(swap);
  const t = el('div', 'slot-id');
  const nameLine = el('div', 'slot-name');
  nameLine.append(classBadge(s.classId), el('strong', undefined, s.name), rankBadge(s.rank));
  if (s.id === leader) nameLine.append(el('span', 'leader-mark chip goal', '분대장'));
  // 수치는 칸마다 따로 두어 좁아도 잘리지 않고 줄을 바꾼다
  const stats = el('div', 'slot-stats ui-num', undefined, { title: `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}` });
  const cells = soldierCells(s);
  for (const [k, v] of [['체력', cells ? cellPips(cells) : String(s.maxHp)], ['조준', String(s.aim)], ['기동', String(s.mobility)]] as const) {
    const chip = el('span', 'slot-stat');
    chip.append(el('i', undefined, k), ' ', v);
    stats.append(chip);
  }
  t.append(nameLine, stats);
  // 피로는 장비 단추와 한 줄에 두어 칸 높이를 늘리지 않는다 (결정 52: 6명 한 화면)
  const tools = el('div', 'slot-tools');
  if (cb.onOpenLoadout) {
    const open = button('장비 창', () => cb.onOpenLoadout?.(s.id), 'ui-btn open-loadout');
    open.dataset.loadout = s.id;
    open.title = '장비 창 열기 (총·방어구·소형 장비·표적)';
    tools.append(open);
  }
  const tired = fatigueTag(s);
  if (tired) tools.append(tired);
  if (tools.childElementCount > 0) t.append(tools);
  head.append(t);
  card.append(head);
  // 장비: 그림 칸을 누르면 그 칸이 열린 장비 창. 선택지와 막힌 이유는 병영 장비 창과 같은 목록이다 (결정 67)
  const gear = loadoutOf(vm, s);
  const guns = vm.gunOptions?.[s.id];
  const wBox = el('div', 'slot-weapon');
  wBox.append(gearTile(s, 'weapon', equippedOption(gear, 'weapon'), cb));
  const held = guns?.find((o) => o.equipped);
  if (held) {
    // 비교 기준: 같은 단계의 병과 기본 총 (지금 총이 기본 총이면 비교 없음)
    const base = guns?.find((o) => o.tier === held.tier && findGun(o.gun)?.standard && o.gun !== held.gun);
    wBox.append(gunInfo(held, base));
  } else {
    const ws = weaponStatText(vm.weaponStats?.[CLASS_WEAPON_KIND[s.classId]]);
    if (ws) wBox.append(el('span', 'term-label weapon-stat', ws));
  }
  const gBox = el('div', 'slot-gear');
  gBox.append(gearTile(s, 'armor', equippedOption(gear, 'armor'), cb), gearTile(s, 'item', equippedOption(gear, 'item'), cb));
  card.append(wBox, gBox, tacticsBlock(s, cb));
  return card;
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

/** 분대 고르기 줄: 분대, 혜택을 받는지와 이유, 자리를 비운 대원, 빈칸 채우기 */
function squadRow(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement | null {
  const squad = vm.squads?.find((q) => q.id === ui.squadId);
  if (!vm.squads || !squad) return null;
  const row = el('div', 'launch-squad');
  const tabs = el('div', 'sq-tabs', undefined, { role: 'group', 'aria-label': '출격할 분대' });
  for (const q of vm.squads) {
    const members = squadMembers(vm, q);
    const b = button('', () => cb.onPickSquad?.(q.id), `sq-tab${q.id === squad.id ? ' on' : ''}`, !cb.onPickSquad);
    b.dataset.squad = q.id;
    b.setAttribute('aria-pressed', String(q.id === squad.id));
    b.append(squadEmblem(q.emblem));
    // 분대 메뉴와 같은 전신 그림. 분대가 많으면 줄이 넘치므로 고른 분대만 보인다
    if (q.id === squad.id || vm.squads.length <= 2) b.append(squadLineup(members));
    b.append(el('strong', undefined, q.name), el('span', 'ui-num', `출격 가능 ${members.filter(isDeployable).length} / ${members.length}`));
    tabs.append(b);
  }
  const t = benefitText(vm, slotBenefit(vm, ui.slots));
  const benefit = el('p', `launch-leader sq-benefit ${t.on ? 'is-on' : 'is-off'}`);
  benefit.append(el('strong', undefined, t.title), el('span', undefined, t.detail));
  const fill = el('div', 'sq-fill');
  const open = ui.slots.filter((id) => id === null).length;
  if (open > 0 && fillCandidates(vm, squad.id, ui.slots).length > 0) {
    const b = button(`빈칸 ${open}개 채우기`, () => cb.onFillVacancies?.(), 'ui-btn sq-fill-btn');
    b.title = '예비 인원, 다른 분대 순으로 채운다. 다른 대원이 섞이면 분대 혜택이 꺼진다';
    fill.append(b);
  }
  if (!slotsUntouched(vm, squad.id, ui.slots)) fill.append(button('분대원으로 되돌리기', () => cb.onPickSquad?.(squad.id), 'ui-btn ghost sq-reset-btn'));
  row.append(tabs, benefit, fill);
  const out = squadMembers(vm, squad).filter((s) => !isDeployable(s));
  if (open > 0 || out.length > 0) {
    const why = out.length > 0 ? `쉬는 분대원: ${out.map((s) => `${s.name}(${deployBlockText(s)})`).join(', ')}` : `${squad.name}에 더 나갈 대원이 없다`;
    row.append(el('p', 'sq-absent', open > 0 ? `빈자리 ${open}칸 — ${why}.${t.on ? ' 비운 채로 나가도 분대 혜택은 그대로다' : ''}` : why));
  }
  return row;
}

function renderLaunch(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section launch');
  const mission = vm.missions.find((m) => m.id === ui.missionId);
  // 머리줄 오른쪽에 출격 버튼과 문제 목록 (결정 52: 아래 고정 바를 없애 6명 칸이 한 화면에 들어오게)
  const head = sectionHead('출격 준비', mission ? `${mission.title} · ${MISSION_KIND_NAMES[mission.kind]} · ${mission.region}` : '작전이 선택되지 않았습니다');
  head.classList.add('launch-head');
  // 분대 줄이 들어가면 작전 이름과 목표를 제목 옆에 모아 6명 칸이 한 화면에 들어오게 한다
  if (vm.squads) head.classList.add('is-compact');
  sec.append(head);
  // 다른 분대가 섞이면 분대장 보너스가 없으므로 분대장 표시도 하지 않는다 (결정 80)
  const leader = vm.squads ? slotBenefit(vm, ui.slots).leaderId : squadLeaderId(vm.roster, ui.slots);
  const info = el('div', 'launch-info');
  if (mission) {
    const brief = el('div', 'launch-brief');
    brief.append(el('span', 'ui-label', '목표'), el('span', undefined, MISSION_KIND_GOALS[mission.kind]), difficultyPips(mission.difficulty));
    if (vm.squads) head.append(brief);
    else info.append(brief);
  }
  if (!vm.squads) info.append(
    el(
      'p',
      `launch-leader ${leader ? 'tone-goal' : 'subtitle'}`,
      leader
        ? `분대장: ${vm.roster.find((s) => s.id === leader)!.name} — 활동 중이면 분대 전체가 지휘 보너스를 받는다`
        : '분대장 없음 — 장교(소위 이상)를 배치하면 지휘 보너스를 받는다',
    ),
  );
  const support = launchSupport(vm, mission);
  if (support > 0) info.append(el('p', 'launch-support tone-ally', `협약 지원 대원 ${support}명이 함께 간다 — 명단에는 남지 않는다. 우리 대원 없이도 출격할 수 있다`));
  if (info.childElementCount > 0) sec.append(info);
  const picker = squadRow(vm, ui, cb);
  if (picker) sec.append(picker);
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
