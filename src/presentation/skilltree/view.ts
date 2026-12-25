// 스킬 트리 화면 (결정 54, 07 9.3, 18 문서 7절): 표시 모델 → DOM. 공용 디자인 규칙(08)의 토큰·.ui-card·.ui-btn·.ui-tag 를 쓴다.
// 칸마다 그 능력의 장면(160×90)이 있어 트리 전체가 작은 전투 장면판으로 보인다. 움직이는 것은 아래 상세의 큰 장면 하나다.
// 화면 상태(선택한 능력, 확인 단계)는 SkillTreeOverlay 가 들고, 능력 선택은 actions.choose 로만 알린다(메타 chooseAbility).
import './skilltree.css';
import { withJosa } from '../../core/josa';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { findScene, playScene, sceneCanvas, stopScene } from '../stage';
import { visualSettings } from '../visualSettings';
import { abilityDetail, defaultSelection, skillTreeModel, type LineGauge, type SkillCell, type SkillCellState, type SkillTreeModel, type SkillTreeSubject } from './model';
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

/** 그림 구석의 짧은 표식 글 */
const BADGE_TEXT: Record<SkillCellState, string> = { ...STATE_TEXT, available: '고르기' };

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

/** 칸의 작은 장면: 고를 때마다 화면을 다시 그리므로 id 마다 한 장을 이어 쓴다 (멈춘 그림을 다시 굽지 않는다) */
const cellScenes = new Map<string, HTMLCanvasElement>();
function cellScene(id: string): HTMLCanvasElement {
  let c = cellScenes.get(id);
  if (!c) {
    c = sceneCanvas(id, undefined, { small: true });
    cellScenes.set(id, c);
  }
  return c;
}

/** 상세의 큰 장면: 이 화면에서 저절로 움직이는 하나. 같은 능력을 다시 그릴 때는 이어서 움직이게 그대로 쓴다 */
let bigScene: { id: string; el: HTMLCanvasElement } | null = null;
function detailScene(id: string): HTMLCanvasElement {
  if (bigScene?.id === id && bigScene.el.isConnected) return bigScene.el;
  bigScene = { id, el: sceneCanvas(id, undefined, { autoplay: true }) };
  return bigScene.el;
}

function cellButton(model: SkillTreeModel, cell: SkillCell, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLButtonElement {
  const { ability, state } = cell;
  const selected = ui.selected === ability.id;
  const b = btn('', () => cb.onSelect(ability.id), `st-cell st-${state}${selected ? ' is-selected' : ''}`);
  b.dataset.ability = ability.id;
  b.setAttribute('aria-pressed', selected ? 'true' : 'false');
  const scene = cellScene(ability.id);
  const pic = el('span', 'st-pic');
  pic.append(scene);
  if (!model.preview) pic.append(el('span', `st-tag st-tag-${state}`, BADGE_TEXT[state]));
  const cap = el('span', 'st-cap');
  cap.append(icon(ability.icon), el('span', 'st-cell-name', ability.name));
  b.append(pic, cap);
  // 가리킨 칸의 장면이 움직인다. 고른 칸은 아래 큰 장면이 이미 움직이고 있다
  if (!selected) {
    b.addEventListener('pointerenter', () => playScene(scene));
    b.addEventListener('pointerleave', () => stopScene());
  }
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

function renderGrid(model: SkillTreeModel, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement {
  const grid = el('div', 'st-grid');
  grid.style.setProperty('--st-cols', String(model.columns.length));
  // 머리 줄: 빈 칸 + 계급 이름
  grid.append(el('div', 'st-corner'));
  for (const col of model.columns) {
    const h = el('div', `st-rank${model.pendingRank === col.rank ? ' is-pending' : ''}`);
    h.append(el('strong', undefined, col.rankName), el('span', 'st-rank-no', `${col.rank}계급`));
    grid.append(h);
  }
  const picked = model.columns.flatMap((c) => c.cells).find((c) => c.ability.id === ui.selected);
  // 갈래 줄 두 개. 고정 계급은 두 줄을 한 칸(또는 위아래 두 칸)으로 쓴다
  for (const line of [0, 1] as const) {
    const lh = el('div', `st-line st-line-${line}`);
    lh.append(el('strong', undefined, model.lines[line]), el('span', 'st-line-note', model.lineNotes[line]));
    const g = model.gauges[line];
    {
      const row = el('span', `st-mastery${g.stage > 0 ? ' is-on' : ''}`);
      row.append(gauge(g, picked?.state === 'available' && picked.ability.line === line), el('b', undefined, g.stage > 0 ? `${g.title} ${g.stage}단계` : `${g.count} / 5`));
      row.title = `${g.title} — 4개: ${g.stages[0]} / 5개: ${g.stages[1]}`;
      lh.append(row);
      // 받은 전문화는 칭호와 효과를 적는다
      if (g.stage > 0) lh.append(el('span', 'st-mastery-fx', g.stages.slice(0, g.stage).join(' · ')));
    }
    lh.style.gridRow = String(line + 2);
    grid.append(lh);
    model.columns.forEach((col, i) => {
      const slot = el('div', `st-slot${col.fixed ? ' is-fixed' : ''}`);
      slot.style.gridColumn = String(i + 2);
      slot.style.gridRow = String(line + 2);
      let cell: SkillCell | undefined;
      if (col.fixed) {
        // 고정 능력: 하나면 두 줄에 걸치고, 둘이면(의무병 일병) 위아래로 하나씩
        if (col.cells.length === 1) {
          if (line === 1) return;
          slot.style.gridRow = '2 / span 2';
          slot.classList.add('is-tall');
        }
        cell = col.cells.length === 1 ? col.cells[0] : col.cells[line];
      } else cell = col.cells.find((c) => c.ability.line === line);
      if (!cell) return;
      slot.append(cellButton(model, cell, ui, cb));
      grid.append(slot);
    });
  }
  return grid;
}

function renderDetail(model: SkillTreeModel, subject: SkillTreeSubject, ui: SkillTreeUi, cb: SkillTreeCallbacks): HTMLElement {
  const d = abilityDetail(model, subject, ui.selected);
  const box = el('section', `st-detail ui-card${d?.state === 'available' && !model.preview ? ' is-key' : ''}`);
  if (!d) return box;
  const stage = el('div', 'st-stage');
  stage.append(detailScene(d.ability.id));
  const info = el('div', 'st-info');
  const head = el('div', 'st-detail-head');
  const title = el('div');
  title.append(el('span', 'ui-label', `${d.rankName} · ${d.lineName}`), el('h3', undefined, d.ability.name));
  head.append(icon(d.ability.icon), title, el('span', `ui-tag st-tag st-tag-${d.state}`, model.preview ? '미리보기' : STATE_TEXT[d.state]));
  const chips = el('div', 'st-chips');
  const trigger = el('span', 'st-chip st-trigger');
  trigger.append(el('i', undefined, '발동'), d.trigger);
  const fit = el('span', `st-chip st-fit st-fit-${d.gunFit.fit}`);
  fit.append(el('i', undefined, d.gunFit.fit === 'good' ? '총 ✓' : d.gunFit.fit === 'none' ? '총 ✗' : '총'), d.gunFit.text);
  chips.append(trigger, fit);
  info.append(head, el('p', 'st-effect', d.ability.description), chips);
  if (d.changes.length > 0) {
    // 숫자는 크게, 전 → 후
    const ul = el('ul', 'st-changes');
    ul.setAttribute('aria-label', model.preview ? '바뀌는 수치 (기본 대원 기준)' : '고르면 바뀌는 수치');
    for (const c of d.changes) {
      const li = el('li');
      const v = el('span', 'st-change-v ui-num');
      v.append(el('s', undefined, c.from), ' → ', el('b', undefined, c.to));
      li.append(el('span', 'st-change-k', c.label), v);
      ul.append(li);
    }
    info.append(ul);
  }
  if (d.mastery) info.append(el('p', `st-mastery-note${d.mastery.gain ? ' is-gain' : ''}`, d.mastery.text));
  if (!model.preview && d.state === 'available') {
    const act = el('div', 'st-actions');
    if (!ui.confirming) {
      act.append(btn('이 능력 고르기', () => cb.onAskConfirm(), 'ui-btn primary st-pick'));
    } else {
      const other = model.columns.find((c) => c.cells.some((x) => x.ability.id === d.ability.id))?.cells.find((x) => x.ability.id !== d.ability.id);
      act.append(
        el('p', 'st-warn', `${withJosa(d.ability.name, '을')} 고릅니다.${other ? ` ${withJosa(other.ability.name, '은')} 고를 수 없게 됩니다.` : ''} 되돌릴 수 없습니다.`),
        btn('취소', () => cb.onCancelConfirm(), 'ui-btn ghost st-cancel'),
        btn('확정', () => cb.onChoose(d.ability.id), 'ui-btn primary st-confirm'),
      );
    }
    info.append(act);
  }
  box.append(stage, info);
  box.append(d.ability.line !== undefined ? masteryBox(model, d.ability.line, d.mastery !== undefined, d.mastery?.stage ?? 0) : bothLinesBox(model));
  return box;
}

/** 두 단계의 효과 목록. gainStage 는 살펴보는 능력을 고르면 오르는 단계 */
function stageList(g: LineGauge, gainStage: 0 | 1 | 2): HTMLElement {
  const list = el('ol', 'st-mstages');
  g.stages.forEach((text, i) => {
    const li = el('li', g.stage > i ? 'on' : gainStage === i + 1 ? 'gain' : undefined);
    li.append(el('b', undefined, `${'★'.repeat(i + 1)} ${i + 4}개`), el('span', undefined, text));
    if (g.stage > i) li.append(el('em', undefined, '받음'));
    else if (gainStage === i + 1) li.append(el('em', undefined, '고르면 받음'));
    list.append(li);
  });
  return list;
}

/** 고정 능력(일병·소령)을 볼 때: 두 갈래의 전문화를 나란히 적어 "몰아 고르면 무엇을 받는가"를 알린다 */
function bothLinesBox(model: SkillTreeModel): HTMLElement {
  const box = el('aside', 'st-mbox st-mboth');
  box.append(el('span', 'ui-label', '갈래 전문화 — 한 갈래를 4개, 5개 고르면'));
  for (const line of [0, 1] as const) {
    const g = model.gauges[line];
    const one = el('div', `st-mline st-line-${line}${g.stage > 0 ? ' is-on' : ''}`);
    const head = el('div', 'st-mline-head');
    head.append(el('strong', undefined, g.title), gauge(g, false));
    one.append(head, stageList(g, 0));
    box.append(one);
  }
  return box;
}

/**
 * 상세 오른쪽의 갈래 전문화 칸: 그림, 칭호, 눈금, 두 단계의 효과. gainStage 는 살펴보는 능력을 고르면 오르는 단계다.
 * 전문화 그림(mastery_<병과>_<갈래>)이 아직 없으면 갈래 색 별 표식이 그 자리를 맡는다.
 */
function masteryBox(model: SkillTreeModel, line: 0 | 1, next: boolean, gainStage: 0 | 1 | 2): HTMLElement {
  const g = model.gauges[line];
  const box = el('aside', `st-mbox st-line-${line}${g.stage > 0 ? ' is-on' : ''}`);
  const id = `mastery_${model.classId}_${line}`;
  const pic = el('span', 'st-mpic');
  if (findScene(id)) {
    const scene = cellScene(id);
    pic.append(scene);
    box.addEventListener('pointerenter', () => playScene(scene));
    box.addEventListener('pointerleave', () => stopScene());
  } else pic.append(el('i', 'st-mmark'));
  const head = el('div', 'st-mhead');
  head.append(el('span', 'ui-label', '갈래 전문화'), el('strong', undefined, g.title), gauge(g, next),el('span', 'st-mcount', `${model.lines[line]} ${g.count} / 5`));
  const top = el('div', 'st-mtop');
  top.append(pic, head);
  box.append(top, stageList(g, gainStage));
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

/** 스킬 트리 DOM (모달 본문) */
export function renderSkillTree(model: SkillTreeModel, subject: SkillTreeSubject, ui: SkillTreeUi, cb: SkillTreeCallbacks, retrain?: SkillTreeRetrainView | null): HTMLElement {
  const root = el('div', `skilltree ui-modal${model.preview ? ' is-preview' : ''}${visualSettings().reduceMotion ? ' no-motion' : ''}`);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', model.title);
  const head = el('header', 'st-head');
  const t = el('div', 'st-title');
  const sub = model.preview
    ? '미리보기 — 2~6계급마다 두 갈래 중 하나를 고른다'
    : model.pendingRank !== null
      ? `${model.columns[model.pendingRank - 1].rankName} 능력을 고를 차례 — 노란 테의 그림을 눌러 살펴본다`
      : '능력은 모두 저절로 나간다';
  t.append(el('h2', undefined, model.title), el('p', 'st-sub', sub));
  head.append(t, btn('닫기 (Esc)', () => cb.onClose(), 'ui-btn ghost st-close'));
  root.append(head, renderGrid(model, ui, cb), renderDetail(model, subject, ui, cb));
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
    stopScene(); // 가리키던 칸이 새 칸으로 바뀐다. 큰 장면이 다시 움직인다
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
    // 다시 그려도 키보드 초점이 칸에서 떨어지지 않게 한다
    if (focused) (this.root.querySelector(`.st-cell[data-ability="${focused}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
    if (this.ui.confirming) (this.root.querySelector('.st-confirm') as HTMLElement | null)?.focus({ preventScroll: true });
    if (this.ui.retrainConfirming) (this.root.querySelector('.st-retrain-confirm') as HTMLElement | null)?.focus({ preventScroll: true });
  }
}
