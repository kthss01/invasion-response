// 스킬 트리 화면 (결정 54, 07 9.3): 표시 모델 → DOM. 공용 디자인 규칙(08)의 토큰·.ui-card·.ui-btn·.ui-tag 를 쓴다.
// 화면 상태(선택한 능력, 확인 단계)는 SkillTreeOverlay 가 들고, 능력 선택은 actions.choose 로만 알린다(메타 chooseAbility).
import './skilltree.css';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { abilityDetail, defaultSelection, skillTreeModel, type SkillCellState, type SkillTreeModel, type SkillTreeSubject } from './model';
import type { CombatClassId } from '../../content/classes';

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
  onAskConfirm(): void;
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
  return wrap;
}

function cellButton(model: SkillTreeModel, cellState: SkillCellState, abilityId: string, name: string, iconId: string, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLButtonElement {
  const b = btn('', () => cb.onSelect(abilityId), `st-cell st-${cellState}${ui.selected === abilityId ? ' is-selected' : ''}`);
  b.dataset.ability = abilityId;
  b.setAttribute('aria-pressed', ui.selected === abilityId ? 'true' : 'false');
  b.append(icon(iconId), el('span', 'st-cell-name', name), el('span', `ui-tag st-tag st-tag-${cellState}`, model.preview ? '미리보기' : STATE_TEXT[cellState]));
  return b;
}

function renderGrid(model: SkillTreeModel, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement {
  const grid = el('div', 'st-grid');
  grid.style.setProperty('--st-cols', String(model.columns.length));
  // 머리 줄: 빈 칸 + 계급 이름
  grid.append(el('div', 'st-corner'));
  for (const col of model.columns) {
    const h = el('div', `st-rank${model.pendingRank === col.rank ? ' is-pending' : ''}`);
    h.append(el('span', 'ui-label', `${col.rank}계급`), el('strong', undefined, col.rankName));
    grid.append(h);
  }
  // 갈래 줄 두 개. 고정 계급은 두 줄을 한 칸(또는 위아래 두 칸)으로 쓴다
  for (const line of [0, 1] as const) {
    const lh = el('div', `st-line st-line-${line}`);
    lh.append(el('strong', undefined, model.lines[line]), el('span', undefined, model.lineNotes[line]));
    lh.style.gridRow = String(line + 2);
    grid.append(lh);
    model.columns.forEach((col, i) => {
      const slot = el('div', `st-slot${col.fixed ? ' is-fixed' : ''}`);
      slot.style.gridColumn = String(i + 2);
      slot.style.gridRow = String(line + 2);
      if (col.fixed) {
        // 고정 능력: 하나면 두 줄에 걸치고, 둘이면(의무병 일병) 위아래로 하나씩
        if (col.cells.length === 1) {
          if (line === 1) return;
          slot.style.gridRow = '2 / span 2';
        }
        const cell = col.cells.length === 1 ? col.cells[0] : col.cells[line];
        if (!cell) return;
        slot.append(cellButton(model, cell.state, cell.ability.id, cell.ability.name, cell.ability.icon, ui, cb));
      } else {
        const cell = col.cells.find((c) => c.ability.line === line);
        if (!cell) return;
        slot.append(cellButton(model, cell.state, cell.ability.id, cell.ability.name, cell.ability.icon, ui, cb));
      }
      grid.append(slot);
    });
  }
  return grid;
}

function renderDetail(model: SkillTreeModel, subject: SkillTreeSubject, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement {
  const d = abilityDetail(model, subject, ui.selected);
  const box = el('section', `st-detail ui-card${d?.state === 'available' && !model.preview ? ' is-key' : ''}`);
  if (!d) return box;
  const head = el('div', 'st-detail-head');
  const title = el('div');
  title.append(el('span', 'ui-label', `${d.rankName} · ${d.lineName}`), el('h3', undefined, d.ability.name));
  head.append(icon(d.ability.icon), title, el('span', `ui-tag st-tag st-tag-${d.state}`, model.preview ? '미리보기' : STATE_TEXT[d.state]));
  box.append(head);
  const body = el('dl', 'st-facts');
  const fact = (k: string, v: HTMLElement | string): void => {
    const dd = el('dd');
    if (typeof v === 'string') dd.textContent = v;
    else dd.append(v);
    body.append(el('dt', undefined, k), dd);
  };
  fact('효과', d.ability.description);
  fact('발동', d.trigger);
  fact('총기 궁합', el('span', `st-fit st-fit-${d.gunFit.fit}`, d.gunFit.text));
  if (d.changes.length > 0) {
    const ul = el('ul', 'st-changes');
    for (const c of d.changes) {
      const li = el('li');
      li.append(el('span', undefined, c.label), el('span', 'ui-num', `${c.from} → ${c.to}`));
      ul.append(li);
    }
    fact(model.preview ? '바뀌는 수치 (기본 대원 기준)' : '고르면 바뀌는 수치', ul);
  } else fact('바뀌는 수치', '수치 대신 싸우는 모습이 바뀌는 능력이다. 발동하면 화면과 소리로 알린다.');
  box.append(body);
  if (!model.preview && d.state === 'available') {
    const act = el('div', 'st-actions');
    if (!ui.confirming) {
      act.append(btn('이 능력 고르기', () => cb.onAskConfirm(), 'ui-btn primary st-pick'));
    } else {
      const other = model.columns.find((c) => c.cells.some((x) => x.ability.id === d.ability.id))?.cells.find((x) => x.ability.id !== d.ability.id);
      act.append(
        el('p', 'st-warn', `${d.ability.name}을(를) 고릅니다.${other ? ` ${other.ability.name}은(는) 고를 수 없게 됩니다.` : ''} 되돌릴 수 없습니다.`),
        btn('취소', () => cb.onCancelConfirm(), 'ui-btn ghost st-cancel'),
        btn('확정', () => cb.onChoose(d.ability.id), 'ui-btn primary st-confirm'),
      );
    }
    box.append(act);
  }
  return box;
}

/** 스킬 트리 DOM (모달 본문). model 이 없으면(신병, 미리보기 병과 없음) 안내만 */
/** 재훈련 칸: 과정 미이수면 안내만, 이수했으면 비용과 버튼(확인 단계 포함) */
function renderRetrain(r: SkillTreeRetrainView, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement | null {
  if (r.unlocked && r.count === 0) return null;
  const box = el('div', 'st-retrain');
  if (!r.unlocked) {
    box.append(el('span', 'st-retrain-note', '장교 훈련 시설에서 전술 재훈련 과정을 이수하면 2~6계급 능력을 다시 고를 수 있다.'));
    return box;
  }
  if (!ui.retrainConfirming) {
    box.append(el('span', 'st-retrain-note', `전술 재훈련: 2~6계급 선택 ${r.count}개를 비우고 다시 고른다 · ${r.costText}`));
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

export function renderSkillTree(model: SkillTreeModel, subject: SkillTreeSubject, ui: SkillTreeUi, cb: SkillTreeCallbacks, retrain?: SkillTreeRetrainView | null): HTMLElement {
  const root = el('div', 'skilltree ui-modal');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', model.title);
  const head = el('header', 'st-head');
  const t = el('div');
  t.append(el('span', 'ui-label', '스킬 트리'), el('h2', undefined, model.title));
  const sub = model.preview
    ? '병과를 고르기 전에 보는 미리보기다. 2~6계급마다 두 갈래 중 하나를 고르고, 갈래를 섞어 골라도 된다.'
    : model.pendingRank !== null
      ? `${model.columns[model.pendingRank - 1].rankName} 능력을 고를 차례다. 노란 칸을 눌러 살펴보고 고른다.`
      : '2~6계급마다 두 갈래 중 하나를 고른다. 갈래를 섞어 골라도 된다. 능력은 모두 자동으로 발동한다.';
  t.append(el('p', 'st-sub', sub));
  head.append(t, btn('닫기 (Esc)', () => cb.onClose(), 'ui-btn ghost st-close'));
  root.append(head, renderGrid(model, ui, cb), renderDetail(model, subject, ui, cb));
  const legend = el('div', 'st-legend');
  for (const s of ['chosen', 'available', 'skipped', 'locked'] as SkillCellState[]) legend.append(el('span', `ui-tag st-tag st-tag-${s}`, STATE_TEXT[s]));
  const foot = el('div', 'st-foot');
  foot.append(legend);
  const rt = !model.preview && retrain ? renderRetrain(retrain, ui, cb) : null;
  if (rt) foot.append(rt);
  root.append(foot);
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
    (this.root.querySelector('.st-cell.is-selected') as HTMLElement | null)?.focus({ preventScroll: true });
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
    this.root.replaceChildren(
      renderSkillTree(model, subject, this.ui, {
        onSelect: (id) => this.setUi({ selected: id, confirming: false, retrainConfirming: false }),
        onAskConfirm: () => this.setUi({ confirming: true, retrainConfirming: false }),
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
    if (this.ui.confirming) (this.root.querySelector('.st-confirm') as HTMLElement | null)?.focus({ preventScroll: true });
    if (this.ui.retrainConfirming) (this.root.querySelector('.st-retrain-confirm') as HTMLElement | null)?.focus({ preventScroll: true });
  }
}
