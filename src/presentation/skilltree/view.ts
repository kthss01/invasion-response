// 스킬 트리 화면 (결정 54, 07 9.3, 18 문서 7절): 표시 모델 → DOM. 공용 디자인 규칙(08)의 토큰·.ui-card·.ui-btn·.ui-tag 를 쓴다.
// 위는 전체 길(계급 일곱 칸 × 갈래 두 줄의 작은 칸), 아래는 한 계급의 두 능력을 좌우 카드로 세워 견주는 자리다.
// 두 카드의 큰 장면은 같은 시계로 함께 움직이고, 카드를 누르거나 `고르기`를 눌러 한 번 확인한 뒤 고른다.
// 화면 상태(선택한 능력, 확인 단계)는 SkillTreeOverlay 가 들고, 능력 선택은 actions.choose 로만 알린다(메타 chooseAbility).
import './skilltree.css';
import { withJosa } from '../../core/josa';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { sceneCanvas, stopScene } from '../stage';
import { visualSettings } from '../visualSettings';
import { defaultSelection, rankDetails, skillTreeModel, type AbilityDetail, type LineGauge, type SkillCell, type SkillCellState, type SkillTreeModel, type SkillTreeSubject } from './model';
import { LINE_RANKS, type CombatClassId } from '../../content/classes';

export interface SkillTreeUi {
  selected: string;
  /** 고르기 확인 단계 */
  confirming: boolean;
  /** 재훈련 확인 단계 (결정 54) */
  retrainConfirming?: boolean;
}

/** 능력 재훈련 표시 (결정 54). 호출한 쪽(기지 화면)이 메타 retrainInfo 에서 만든다 */
export interface SkillTreeRetrainView {
  count: number;
  costText: string;
  /** 지금 할 수 없는 사유 (없으면 null) */
  block: string | null;
  /** 전술 재훈련 과정을 이수했는가 */
  unlocked: boolean;
}

export interface SkillTreeCallbacks {
  onSelect(abilityId: string): void;
  /** 확인 단계로 간다. 능력을 주면 그 능력을 살펴보는 것으로 바꾼다 */
  onAskConfirm(abilityId?: string): void;
  onCancelConfirm(): void;
  onChoose(abilityId: string): void;
  onClose(): void;
  onAskRetrain?(): void;
  onRetrain?(): void;
}

const STATE_TEXT: Record<SkillCellState, string> = {
  chosen: '고름',
  skipped: '안 고름',
  available: '고를 수 있음',
  queued: '앞 계급 먼저',
  locked: '잠김',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function btn(label: string, onClick: () => void, className: string): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function icon(id: string): HTMLElement {
  const wrap = el('span', 'st-icon');
  const c = abilityIconCanvas(id);
  if (c) wrap.append(c);
  else wrap.classList.add('is-empty'); // 아직 그리지 않은 표식: 자리를 비우고 이름이 대신한다
  return wrap;
}

/**
 * 견주는 카드의 큰 장면: 한 계급의 두 능력이 같은 시계로 함께 움직인다 (재생기의 group).
 * 화면을 다시 그려도 같은 능력이면 그림을 이어 써서 움직임이 끊기지 않는다
 */
const PAIR = 'st-compare';
let pairScenes = new Map<string, HTMLCanvasElement>();
function pairScene(id: string, keep: Map<string, HTMLCanvasElement>): HTMLCanvasElement {
  const c = pairScenes.get(id) ?? sceneCanvas(id, undefined, { group: PAIR });
  keep.set(id, c);
  return c;
}

/** 길 그림의 한 칸: 표식과 이름. 상태는 테와 밝기로, 지금 아래에서 견주는 계급은 흰 테로 읽는다 */
function cellButton(cell: SkillCell, shown: boolean, preview: boolean, cb: SkillTreeCallbacks): HTMLButtonElement {
  const { ability, state } = cell;
  const b = btn('', () => cb.onSelect(ability.id), `st-cell st-${state}${shown ? ' is-shown' : ''}`);
  b.dataset.ability = ability.id;
  b.setAttribute('aria-pressed', shown ? 'true' : 'false');
  b.title = preview ? ability.name : `${ability.name} — ${STATE_TEXT[state]}`;
  b.append(icon(ability.icon), el('span', 'st-cell-name', ability.name));
  return b;
}

/** 갈래 전문화 눈금: 다섯 칸, 4·5번째는 별. next 는 지금 살펴보는 능력을 고르면 켜질 칸 */
function gauge(g: LineGauge, next: boolean): HTMLElement {
  const box = el('span', 'st-gauge');
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', `${g.count} / 5`);
  for (let i = 0; i < 5; i++) box.append(el('i', `${i >= 3 ? 'star' : 'pip'}${i < g.count ? ' on' : next && i === g.count ? ' next' : ''}`));
  return box;
}

/** 전체 길: 계급 일곱 칸에 갈래 두 줄. 칸을 누르면 아래에서 그 계급의 두 능력을 견준다 */
function renderGrid(model: SkillTreeModel, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement {
  const grid = el('div', 'st-grid');
  grid.style.setProperty('--st-cols', String(model.columns.length));
  const shownRank = model.columns.find((c) => c.cells.some((x) => x.ability.id === ui.selected))?.rank;
  // 머리 줄: 빈 칸 + 계급 이름
  grid.append(el('div', 'st-corner'));
  for (const col of model.columns) {
    const h = el('div', `st-rank${model.pendingRank === col.rank ? ' is-pending' : ''}${shownRank === col.rank ? ' is-shown' : ''}`);
    h.append(el('strong', undefined, col.rankName), el('span', 'st-rank-no', `${col.rank}`));
    grid.append(h);
  }
  // 갈래 줄 두 개. 고정 계급은 두 줄을 한 칸(또는 위아래 두 칸)으로 쓴다
  for (const line of [0, 1] as const) {
    const g = model.gauges[line];
    const lh = el('div', `st-line st-line-${line}${g.stage > 0 ? ' is-on' : ''}`);
    lh.title = `${model.lineNotes[line]}\n${g.title} — 4개: ${g.stages[0]} / 5개: ${g.stages[1]}`;
    lh.append(el('strong', undefined, model.lines[line]), gauge(g, false), el('span', 'st-line-count', `${g.count} / 5`));
    if (g.stage > 0) lh.append(el('b', 'st-line-title', `${g.title} ${g.stage}단계`));
    lh.style.gridRow = String(line + 2);
    grid.append(lh);
    model.columns.forEach((col, i) => {
      const slot = el('div', `st-slot${col.fixed ? ' is-fixed' : ''}`);
      slot.style.gridColumn = String(i + 2);
      slot.style.gridRow = String(line + 2);
      let cell: SkillCell | undefined;
      if (col.fixed) {
        // 고정 능력: 하나면 두 줄에 걸치고, 둘이면 위아래로 하나씩
        if (col.cells.length === 1) {
          if (line === 1) return;
          slot.style.gridRow = '2 / span 2';
          slot.classList.add('is-tall');
        }
        cell = col.cells.length === 1 ? col.cells[0] : col.cells[line];
      } else cell = col.cells.find((c) => c.ability.line === line);
      if (!cell) return;
      slot.append(cellButton(cell, col.rank === shownRank, model.preview, cb));
      grid.append(slot);
    });
  }
  return grid;
}

/** 카드에 크게 적는 수치의 수 */
const KEY_CHANGES = 3;

/** 카드 안의 갈래 전문화 한 줄: 눈금, 몇 개째인지, 이번에 켜지면 그 효과 */
function masteryRow(model: SkillTreeModel, d: AbilityDetail): HTMLElement | null {
  const line = d.ability.line;
  if (line === undefined || !LINE_RANKS.includes(d.ability.rank)) return null;
  const g = model.gauges[line];
  const row = el('p', `st-card-mastery st-line-${line}${d.mastery?.gain ? ' is-gain' : ''}`);
  row.title = `${g.title} — 4개: ${g.stages[0]} / 5개: ${g.stages[1]}`;
  const text = d.mastery ? d.mastery.text : model.preview ? `이 갈래를 4개 고르면 ${g.title}` : g.stage > 0 ? `${g.title} ${g.stage}단계` : `${model.lines[line]} 갈래 ${g.count} / 5`;
  row.append(gauge(g, d.mastery !== undefined), el('span', undefined, text));
  if (d.mastery?.gain) row.append(el('b', undefined, g.stages[d.mastery.stage - 1]));
  return row;
}

/** 견주는 카드 한 장: 움직이는 장면, 이름과 갈래, 무엇이 바뀌는지 한 줄, 바뀌는 수치, 총 맞음, 전문화, 고르기 */
function compareCard(model: SkillTreeModel, d: AbilityDetail, other: AbilityDetail | undefined, ui: SkillTreeUi, cb: SkillTreeCallbacks, keep: Map<string, HTMLCanvasElement>): HTMLElement {
  const id = d.ability.id;
  const pickable = !model.preview && d.state === 'available';
  const picked = pickable && ui.confirming && ui.selected === id;
  const line = d.ability.line;
  const card = el('article', `st-card st-${d.state}${line !== undefined ? ` st-line-${line}` : ''}${pickable ? ' is-pickable' : ''}${picked ? ' is-picked' : ''}${pickable && ui.confirming && !picked ? ' is-other' : ''}`);
  card.dataset.ability = id;
  const pic = el('div', 'st-card-pic');
  pic.append(pairScene(id, keep));
  const body = el('div', 'st-card-body');
  const head = el('div', 'st-card-head');
  const title = el('div', 'st-card-title');
  title.append(el('span', 'st-card-line', line !== undefined ? `${model.lines[line]} 갈래` : '병과 기본'), el('h3', undefined, d.ability.name));
  head.append(icon(d.ability.icon), title);
  if (!model.preview && !pickable) head.append(el('span', `ui-tag st-tag st-tag-${d.state}`, STATE_TEXT[d.state]));
  body.append(head, el('p', 'st-effect', d.ability.description));
  if (d.changes.length > 0) {
    // 숫자는 크게, 전 → 후
    const ul = el('ul', 'st-changes');
    ul.setAttribute('aria-label', model.preview ? '바뀌는 수치 (기본 대원 기준)' : '고르면 바뀌는 수치');
    for (const c of d.changes.slice(0, KEY_CHANGES)) {
      const li = el('li');
      const v = el('span', 'st-change-v ui-num');
      v.append(el('s', undefined, c.from), ' → ', el('b', undefined, c.to));
      li.append(el('span', 'st-change-k', c.label), v);
      ul.append(li);
    }
    body.append(ul);
  }
  const chips = el('div', 'st-chips');
  const trigger = el('span', 'st-chip st-trigger');
  trigger.append(el('i', undefined, '발동'), d.trigger);
  const fit = el('span', `st-chip st-fit st-fit-${d.gunFit.fit}`);
  fit.append(el('i', undefined, d.gunFit.fit === 'good' ? '총 ✓' : d.gunFit.fit === 'none' ? '총 ✗' : '총'), d.gunFit.text);
  chips.append(trigger, fit);
  body.append(chips);
  const mastery = masteryRow(model, d);
  if (mastery) body.append(mastery);
  if (pickable) {
    const act = el('div', 'st-actions');
    if (!picked) {
      const ask = (e: Event): void => {
        e.stopPropagation();
        cb.onAskConfirm(id);
      };
      // 카드 어디를 눌러도 고른다. 바로 정하지 않고 한 번 확인한다
      card.addEventListener('click', ask);
      const b = btn('고르기', () => undefined, 'ui-btn primary st-pick');
      b.addEventListener('click', ask);
      b.setAttribute('aria-label', `${d.ability.name} 고르기`);
      act.append(b);
    } else {
      act.append(
        el('p', 'st-warn', `${withJosa(d.ability.name, '을')} 고릅니다.${other ? ` ${withJosa(other.ability.name, '은')} 고를 수 없게 됩니다.` : ''} 되돌릴 수 없습니다.`),
        btn('취소', () => cb.onCancelConfirm(), 'ui-btn ghost st-cancel'),
        btn('확정', () => cb.onChoose(id), 'ui-btn primary st-confirm'),
      );
    }
    body.append(act);
  }
  card.append(pic, body);
  return card;
}

const josaRank = (name: string): string => withJosa(name, '이');

/** 견주기: 살펴보는 능력이 든 계급의 능력을 좌우 카드로 세운다 (하나뿐인 계급은 한 장) */
function renderCompare(model: SkillTreeModel, subject: SkillTreeSubject, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement {
  const box = el('section', 'st-compare');
  const r = rankDetails(model, subject, ui.selected);
  const keep = new Map<string, HTMLCanvasElement>();
  if (r) {
    box.dataset.rank = String(r.rank);
    const two = r.details.length > 1;
    const state = r.details.find((d) => d.state === 'available' || d.state === 'chosen')?.state ?? r.details[0].state;
    const hint = model.preview
      ? two
        ? '진급하면 둘 중 하나를 고른다'
        : '병과를 고르면 바로 받는다'
      : state === 'available'
        ? two
          ? '둘 중 하나를 고른다. 카드를 누르면 한 번 더 묻는다. 되돌릴 수 없다.'
          : '카드를 누르면 한 번 더 묻는다. 되돌릴 수 없다.'
        : state === 'chosen'
          ? two
            ? '이미 골랐다'
            : '병과의 첫 능력'
          : state === 'queued'
            ? '앞 계급을 먼저 고른다'
            : `${josaRank(r.rankName)} 되면 고른다`;
    const head = el('div', `st-compare-head${state === 'available' && !model.preview ? ' is-pending' : ''}`);
    head.append(el('strong', undefined, `${r.rankName} 능력`), el('span', undefined, hint));
    const cards = el('div', `st-cards${two ? '' : ' is-single'}`);
    r.details.forEach((d, i) => cards.append(compareCard(model, d, two ? r.details[1 - i] : undefined, ui, cb, keep)));
    box.append(head, cards);
  }
  pairScenes = keep;
  return box;
}

/** 재훈련 칸: 과정 미이수면 안내만, 이수했으면 비용과 버튼(확인 단계 포함) */
function renderRetrain(r: SkillTreeRetrainView, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement | null {
  if (r.unlocked && r.count === 0) return null;
  const box = el('div', 'st-retrain');
  if (!r.unlocked) {
    box.append(el('span', 'st-retrain-note', '다시 고르려면 장교 훈련소의 전술 재훈련 과정이 필요하다.'));
    return box;
  }
  if (!ui.retrainConfirming) {
    box.append(el('span', 'st-retrain-note', `전술 재훈련: 고른 능력 ${r.count}개를 비우고 다시 고른다 · ${r.costText}`));
    const b = btn('재훈련', () => cb.onAskRetrain?.(), 'ui-btn ghost st-retrain-ask');
    if (r.block) {
      b.disabled = true;
      b.title = r.block;
      box.append(el('span', 'st-retrain-block', r.block));
    }
    box.append(b);
  } else {
    box.append(
      el('p', 'st-warn', `고른 능력 ${r.count}개를 비웁니다. 자원(${r.costText})은 돌려받지 못합니다. 비운 계급은 가장 낮은 계급부터 다시 고릅니다.`),
      btn('취소', () => cb.onCancelConfirm(), 'ui-btn ghost st-cancel'),
      btn('재훈련 확정', () => cb.onRetrain?.(), 'ui-btn danger st-retrain-confirm'),
    );
  }
  return box;
}

/** 스킬 트리 DOM (모달 본문) */
export function renderSkillTree(model: SkillTreeModel, subject: SkillTreeSubject, ui: SkillTreeUi, cb: SkillTreeCallbacks, retrain?: SkillTreeRetrainView | null): HTMLElement {
  const root = el('div', `skilltree ui-modal${model.preview ? ' is-preview' : ''}${visualSettings().reduceMotion ? ' no-motion' : ''}`);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', model.title);
  const head = el('header', 'st-head');
  const t = el('div', 'st-title');
  const sub = model.preview
    ? '미리보기 — 진급할 때마다 두 갈래 중 하나를 고른다'
    : model.pendingRank !== null
      ? `${model.columns[model.pendingRank - 1].rankName} 능력을 고를 차례 — 두 능력을 견주어 하나를 고른다`
      : '능력은 모두 저절로 나간다. 칸을 누르면 그 계급의 두 능력을 견준다';
  t.append(el('h2', undefined, model.title), el('p', 'st-sub', sub));
  head.append(t, btn('닫기 (Esc)', () => cb.onClose(), 'ui-btn ghost st-close'));
  root.append(head, renderGrid(model, ui, cb), renderCompare(model, subject, ui, cb));
  const foot = el('div', 'st-foot');
  if (!model.preview) {
    const legend = el('div', 'st-legend');
    for (const s of ['chosen', 'available', 'skipped', 'locked'] as SkillCellState[]) legend.append(el('span', `st-key st-key-${s}`, STATE_TEXT[s]));
    foot.append(legend);
  }
  const rt = !model.preview && retrain ? renderRetrain(retrain, ui, cb) : null;
  if (rt) foot.append(rt);
  if (foot.childElementCount) root.append(foot);
  return root;
}

export interface SkillTreeActions {
  /** 능력 고르기 (메타 chooseAbility). 호출한 쪽이 캠페인을 바꾼 뒤 update(subject) 로 새 대원을 넣는다 */
  choose(soldierId: string, abilityId: string): void;
  /** 닫힐 때 (선택) */
  closed?(): void;
  /** 능력 재훈련 (결정 54, 메타 retrainAbilities). 호출한 쪽이 캠페인을 바꾼 뒤 update(subject) 한다. 없으면 재훈련 칸이 없다 */
  retrain?(soldierId: string): void;
  retrainInfo?(soldierId: string): SkillTreeRetrainView | null;
}

/** 스킬 트리 오버레이: 병영·귀환 결과·병과 선택에서 연다. Esc 로 닫고, 확인 단계에서는 Esc 가 확인만 취소한다 */
export class SkillTreeOverlay {
  private readonly root: HTMLDivElement;
  private subject: SkillTreeSubject | null = null;
  private previewClass: CombatClassId | undefined;
  private ui: SkillTreeUi = { selected: '', confirming: false };
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (this.ui.confirming || this.ui.retrainConfirming) this.setUi({ confirming: false, retrainConfirming: false });
    else this.close();
  };

  constructor(
    host: HTMLElement,
    private readonly actions: SkillTreeActions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'skilltree-overlay hidden';
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close(); // 바깥을 누르면 닫는다
    });
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 열려 있는 대원 ID (미리보기면 null) */
  get soldierId(): string | null {
    return this.visible && !this.previewClass ? (this.subject?.id ?? null) : null;
  }

  open(subject: SkillTreeSubject, previewClass?: CombatClassId): void {
    const model = skillTreeModel(subject, previewClass);
    if (!model) return;
    this.subject = subject;
    this.previewClass = previewClass;
    this.ui = { selected: defaultSelection(model), confirming: false };
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKey, true);
    this.render();
    (this.root.querySelector('.st-pick, .st-cell.is-shown') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  /** 능력을 고른 뒤 새 대원 상태로 다시 그린다 (같은 대원일 때만) */
  update(subject: SkillTreeSubject): void {
    if (!this.visible || this.previewClass || this.subject?.id !== subject.id) return;
    this.subject = subject;
    const model = skillTreeModel(subject);
    if (!model) return this.close();
    // 고른 칸을 그대로 보이되, 다음 고를 계급이 있으면 그쪽으로 옮긴다
    this.ui = { selected: model.available[0] ?? this.ui.selected, confirming: false, retrainConfirming: false };
    this.render();
  }

  close(): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    this.root.replaceChildren();
    stopScene();
    document.removeEventListener('keydown', this.onKey, true);
    this.actions.closed?.();
  }

  private setUi(patch: Partial<SkillTreeUi>): void {
    this.ui = { ...this.ui, ...patch };
    this.render();
  }

  private render(): void {
    if (!this.subject) return;
    const model = skillTreeModel(this.subject, this.previewClass);
    if (!model) return;
    const subject = this.subject;
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.ability;
        this.root.replaceChildren(
      renderSkillTree(model, subject, this.ui, {
        onSelect: (id) => this.setUi({ selected: id, confirming: false, retrainConfirming: false }),
        onAskConfirm: (id) => this.setUi({ selected: id ?? this.ui.selected, confirming: true, retrainConfirming: false }),
        onCancelConfirm: () => this.setUi({ confirming: false, retrainConfirming: false }),
        onAskRetrain: () => this.setUi({ retrainConfirming: true, confirming: false }),
        onRetrain: () => {
          this.ui.retrainConfirming = false;
          if (model.soldierId) this.actions.retrain?.(model.soldierId);
        },
        onChoose: (id) => {
          this.ui.confirming = false;
          if (model.soldierId && model.available.includes(id)) this.actions.choose(model.soldierId, id);
        },
        onClose: () => this.close(),
      }, model.soldierId ? (this.actions.retrainInfo?.(model.soldierId) ?? null) : null),
    );
    // 다시 그려도 키보드 초점이 칸에서 떨어지지 않게 한다
    if (focused) (this.root.querySelector(`.st-cell[data-ability="${focused}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
    if (this.ui.confirming) (this.root.querySelector('.st-confirm') as HTMLElement | null)?.focus({ preventScroll: true });
    if (this.ui.retrainConfirming) (this.root.querySelector('.st-retrain-confirm') as HTMLElement | null)?.focus({ preventScroll: true });
  }
}
