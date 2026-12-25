// 대원 강화 창 (강화 병사 09): 큰 대원 그림 + 부위 다섯 칸 + 두 선택지 그림 카드. 유전자·기갑·감응이 같은 창의 탭으로 들어간다.
// 표시 모델은 model.ts, 판정은 메타(geneBlock)이고 여기서는 행동을 콜백으로만 알린다. 창의 뼈대와 머리는 장비 창(loadout.css)의 모양을 그대로 쓴다.
import '../loadout/loadout.css';
import './enhance.css';
import { withJosa } from '../../core/josa';
import { RANK_NAMES } from '../../content/content';
import type { EnhanceKind, GeneSlot, SoldierRecord } from '../../squad/contract';
import { itemPicture, researchPicture } from '../art/artView';
import { mechPanel } from '../base/mechPanel';
import { jobName } from '../base/mechView';
import type { BaseViewModel } from '../base/model';
import { psiLabPanel, type PsiLabCallbacks } from '../base/psiLabView';
import { button, classBadge, el, rankBadge, rosterSubject, type BaseCallbacks, type BaseRenderOptions } from '../base/viewParts';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { soldierFigure } from '../loadout/figure';
import { ENHANCE_TAB_NAMES, type EnhanceView, type GeneOptionView, type GeneSlotView, type SoldierEnhanceView } from './model';

export interface EnhanceActions {
  /** 유전자 시술 시작 (메타 beginGene) */
  gene(soldierId: string, geneId: string): void;
  /** 진행 중인 강화 취소 (메타 cancelEnhance) */
  cancel(soldierId: string): void;
  /** 기지 화면의 콜백. 기갑처럼 기지 화면용 칸을 탭에 그대로 넣을 때 쓴다 */
  base(): BaseCallbacks;
  /** 감응 시험 시작과 능력 고르기 (메타 beginPsiTests·choosePsiAbility) */
  psi?: PsiLabCallbacks;
  moved?(soldierId: string): void;
  closed?(soldierId: string): void;
}

export interface EnhanceUi {
  soldierId: string;
  tab: EnhanceKind;
  slot: GeneSlot;
  /** 시작 확인을 기다리는 유전자. 재료가 들고 며칠 빠지므로 한 번 더 묻는다 */
  confirm: string | null;
  /** 취소 확인을 기다린다 */
  cancelling: boolean;
}

export interface EnhanceCallbacks {
  onTab(tab: EnhanceKind): void;
  onSlot(slot: GeneSlot): void;
  onAsk(geneId: string | null): void;
  onGene(geneId: string): void;
  onAskCancel(on: boolean): void;
  onCancel(): void;
  onMove(step: 1 | -1): void;
  onClose(): void;
  /** 기지 화면의 콜백. 다른 탭으로 옮기면 창을 닫는다 */
  base: BaseCallbacks;
  psi?: PsiLabCallbacks;
}

/** 탭 하나가 그리는 데 쓰는 것. 새 탭은 PANELS 에 그리기 함수를 더하고 model.ts 의 tabs 에 종류를 넣는다 */
export interface EnhancePanelContext {
  vm: BaseViewModel;
  view: EnhanceView;
  soldier: SoldierRecord;
  state: SoldierEnhanceView;
  ui: EnhanceUi;
  cb: EnhanceCallbacks;
  opts: BaseRenderOptions;
}

function icon(id: string, className: string): HTMLElement {
  const box = el('span', `en-icon ${className}`, undefined, { 'aria-hidden': 'true' });
  const c = abilityIconCanvas(id);
  if (c) box.append(c);
  return box;
}

function slotButton(v: GeneSlotView, at: number, on: boolean, cb: EnhanceCallbacks): HTMLButtonElement {
  const b = button('', () => cb.onSlot(v.slot), `lo-slot en-slot${on ? ' on' : ''}${v.current ? ' filled' : ''}`);
  b.dataset.enslot = v.slot;
  b.setAttribute('aria-pressed', String(on));
  const text = el('span', 'lo-text');
  const working = v.options.some((o) => o.state === 'working');
  text.append(el('span', 'ui-label', `${at + 1} ${v.name}`), el('strong', undefined, working ? '시술 중' : (v.current ?? '강화 없음')));
  b.append(icon(`gene-${v.slot}`, 'small'), text);
  return b;
}

const STATE_TAG: Record<GeneOptionView['state'], [string, string] | null> = {
  current: ['지금 가진 강화', 'tone-safe'],
  working: ['시술 중', 'tone-caution'],
  locked: ['해부가 먼저', 'tone-tech'],
  blocked: null,
  open: null,
};

/** 유전자 카드: 큰 그림, 얻는 것 한 줄, 전후 표, 재료와 날짜, 버튼 */
function geneCard(o: GeneOptionView, slot: GeneSlotView, ui: EnhanceUi, cb: EnhanceCallbacks): HTMLElement {
  const card = el('article', `en-card is-${o.state}`);
  card.dataset.gene = o.id;
  const head = el('header', 'en-card-head');
  const names = el('div', 'en-card-name');
  names.append(el('h3', undefined, o.name), el('span', undefined, o.short));
  head.append(icon(`gene-${o.id}`, 'large'), names);
  // 이 유전자가 온 외계체: 아직 해부하지 않았으면 실루엣만 보인다
  const source = researchPicture(o.autopsy.id, { masked: !o.autopsy.done, className: 'en-source' });
  if (source) head.append(source);
  card.append(head);

  const table = el('dl', 'en-changes');
  for (const c of o.changes) {
    const row = el('div');
    const dd = el('dd');
    dd.append(el('span', undefined, c.from), el('i', undefined, ' → '), el('b', undefined, c.to));
    row.append(el('dt', undefined, c.label), dd);
    table.append(row);
  }
  card.append(table);

  const foot = el('footer', 'en-card-foot');
  const tag = STATE_TAG[o.state];
  if (o.state === 'current' || o.state === 'working') {
    foot.append(el('span', `ui-tag ${tag![1]}`, tag![0]));
    card.append(foot);
    return card;
  }
  const cost = el('div', 'en-cost');
  for (const x of o.cost) {
    const chip = el('span', `en-chip${x.have < x.need ? ' short' : ''}`);
    const pic = itemPicture(x.key, { size: 'icon' });
    if (pic) chip.append(pic);
    chip.append(el('span', undefined, `${x.name} `), el('b', 'ui-num', x.have < x.need ? `${x.have} / ${x.need}` : String(x.need)));
    cost.append(chip);
  }
  cost.append(el('span', 'en-chip en-days', `${o.days}일 동안 출격 불가`));
  foot.append(cost);
  if (o.state === 'open' && ui.confirm === o.id) {
    const ask = el('div', 'en-confirm');
    ask.append(
      el('p', undefined, slot.current ? `${withJosa(slot.current, '이')} 사라지고 ${withJosa(o.name, '으로')} 바뀐다.` : `${o.name} 시술을 시작한다.`),
      button('시작', () => cb.onGene(o.id), 'ui-btn primary en-start'),
      button('그만두기', () => cb.onAsk(null), 'ui-btn ghost en-back'),
    );
    foot.append(ask);
  } else if (o.state === 'open') {
    foot.append(button(slot.current ? '이것으로 바꾸기' : '시술하기', () => cb.onAsk(o.id), 'ui-btn primary en-pick'));
  } else {
    if (tag) foot.append(el('span', `ui-tag ${tag[1]}`, tag[0]));
    foot.append(el('p', 'en-reason', o.reason ?? ''));
  }
  card.append(foot);
  return card;
}

function genePanel(x: EnhancePanelContext): HTMLElement[] {
  const slot = x.state.genes.find((g) => g.slot === x.ui.slot) ?? x.state.genes[0];
  const out: HTMLElement[] = [];
  if (x.view.geneSteps.length > 0) {
    const guide = el('div', 'ui-card is-key en-steps');
    guide.append(el('strong', undefined, '아직 시술할 수 없다'));
    const ol = el('ol');
    for (const s of x.view.geneSteps) ol.append(el('li', s.done ? 'done' : undefined, `${s.done ? '✓ ' : ''}${s.text}`));
    guide.append(ol);
    out.push(guide);
  }
  const cards = el('div', 'en-cards', undefined, { role: 'group', 'aria-label': `${slot.name} 강화` });
  for (const o of slot.options) cards.append(geneCard(o, slot, x.ui, x.cb));
  out.push(cards, el('p', 'lo-note', '한 부위에는 하나만 넣는다. 나중에 다른 것으로 바꿀 수 있지만 재료를 다시 낸다.'));
  return out;
}

/** 기갑 개조: 병영 칸(mechPanel.ts)을 그대로 넣는다 */
function mechTab(x: EnhancePanelContext): HTMLElement[] {
  const panel = mechPanel(x.vm, x.soldier.id, x.cb.base);
  if (panel) return [panel];
  return [el('p', 'subtitle', x.soldier.classId === 'rookie' ? '신병은 기갑병이 될 수 없다. 병과를 고른 일병부터 개조할 수 있다.' : '다른 강화 작업이 끝난 뒤에 개조할 수 있다.')];
}

const PANELS: Partial<Record<EnhanceKind, (x: EnhancePanelContext) => HTMLElement[]>> = {
  gene: genePanel,
  mech: mechTab,
  psi: (x) => (x.view.psi && x.cb.psi ? [psiLabPanel(x.view.psi, x.cb.psi, x.opts, x.soldier.id)] : []),
};

function jobBox(state: SoldierEnhanceView, ui: EnhanceUi, cb: EnhanceCallbacks): HTMLElement | null {
  const j = state.job;
  if (!j) return null;
  const box = el('div', 'ui-card en-job');
  const bar = el('div', 'en-bar', undefined, { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(j.days), 'aria-valuenow': String(j.days - j.daysLeft) });
  const fill = el('i');
  fill.style.width = `${Math.round(((j.days - j.daysLeft) / j.days) * 100)}%`;
  bar.append(fill);
  box.append(el('strong', undefined, j.title), el('span', 'en-left', j.paused ? '시설이 없어 멈췄다' : `${j.daysLeft}일 남음 / ${j.days}일`), bar);
  const refund = j.refund ? `재료 절반(${j.refund})을 돌려받는다` : '돌려받을 재료는 없다';
  if (ui.cancelling) {
    box.append(el('p', 'lo-note', `그만두면 ${refund}.`), button('작업 취소', () => cb.onCancel(), 'ui-btn danger en-cancel-yes'), button('계속하기', () => cb.onAskCancel(false), 'ui-btn ghost en-cancel-no'));
  } else box.append(button('작업 취소…', () => cb.onAskCancel(true), 'ui-btn ghost en-cancel'));
  return box;
}

export function renderEnhance(vm: BaseViewModel, view: EnhanceView, s: SoldierRecord, ui: EnhanceUi, cb: EnhanceCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const state = view.soldiers[s.id];
  const root = el('section', 'loadout-window enhance-window ui-modal', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${s.name} 강화` });
  const head = el('header', 'lo-head');
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) head.append(portrait);
  const who = el('div', 'lo-who');
  const name = el('h2');
  name.append(classBadge(s.classId, s.enhance), s.nickname ? `${s.name} 「${s.nickname}」` : s.name, rankBadge(s.rank));
  // 기갑병은 병과 이름 대신 기갑병으로 적는다 (출신 병과는 병과표의 작은 글)
  who.append(name, el('p', 'lo-status', `${jobName(s)} · ${RANK_NAMES[s.rank]}`));
  const nav = el('div', 'lo-nav');
  if (vm.roster.length > 1) nav.append(button('◀ 이전 대원', () => cb.onMove(-1), 'ui-btn lo-prev'), button('다음 대원 ▶', () => cb.onMove(1), 'ui-btn lo-next'));
  nav.append(button('닫기 (Esc)', () => cb.onClose(), 'ui-btn ghost lo-close'));
  head.append(who, nav);
  root.append(head);

  // 탭이 하나뿐이면 줄을 그리지 않는다
  if (view.tabs.length > 1) {
    const tabs = el('div', 'en-tabs', undefined, { role: 'tablist' });
    for (const t of view.tabs) {
      const b = button(ENHANCE_TAB_NAMES[t], () => cb.onTab(t), `ui-btn${t === ui.tab ? ' on' : ' ghost'}`);
      b.dataset.entab = t;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(t === ui.tab));
      tabs.append(b);
    }
    root.append(tabs);
  }

  const panel = el('div', 'lo-panel en-panel');
  // 기갑 칸은 진행 상황과 취소를 스스로 그린다
  const job = ui.tab === 'mech' && state.job?.kind === 'mech' ? null : jobBox(state, ui, cb);
  if (job) panel.append(job);
  panel.append(...(PANELS[ui.tab]?.({ vm, view, soldier: s, state, ui, cb, opts }) ?? []));
  // 개조 칸과 감응 탭은 제 그림(지금 → 슈트 모습, 시험관)을 스스로 그리므로 창의 폭을 다 쓴다
  const wide = ui.tab === 'psi' || (ui.tab === 'mech' && !s.enhance?.mech && panel.querySelector('.mech-refit') !== null);
  const body = el('div', `en-body${wide ? ' is-wide' : ''}`);
  if (!wide) {
    const person = el('div', 'lo-person en-person');
    const box = el('div', 'lo-figure-box');
    box.append(soldierFigure(s));
    person.append(box);
    if (ui.tab === 'gene') state.genes.forEach((g, i) => person.append(slotButton(g, i, g.slot === ui.slot, cb)));
    body.append(person);
  }
  body.append(panel);
  root.append(body);
  return root;
}

/** 처음 보일 탭: 부른 쪽이 정한 것 → 기갑병이거나 개조 중이면 기갑 → 첫 탭 */
function firstTab(vm: BaseViewModel, soldierId: string, want?: EnhanceKind): EnhanceKind {
  const tabs = vm.enhance!.tabs;
  const s = vm.roster.find((x) => x.id === soldierId);
  const own = want ?? (s?.enhance?.mech ? 'mech' : vm.enhance!.soldiers[soldierId].job?.kind);
  return own && tabs.includes(own) ? own : tabs[0];
}

/** 강화 창 오버레이. Esc 닫기(확인 중이면 확인만 물린다), 1~5 부위, PageUp·PageDown 대원 바꾸기 */
export class EnhanceOverlay {
  private readonly root: HTMLDivElement;
  private vm: BaseViewModel | null = null;
  private ui: EnhanceUi = { soldierId: '', tab: 'gene', slot: 'brain', confirm: null, cancelling: false };
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly actions: EnhanceActions,
    private readonly options: BaseRenderOptions = {},
  ) {
    this.root = document.createElement('div');
    this.root.className = 'loadout-overlay enhance-overlay hidden';
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  get soldierId(): string | null {
    return this.visible ? this.ui.soldierId : null;
  }

  open(vm: BaseViewModel, soldierId: string, tab?: EnhanceKind): void {
    if (!vm.enhance?.soldiers[soldierId]) return;
    this.vm = vm;
    this.ui = { soldierId, tab: firstTab(vm, soldierId, tab), slot: this.ui.slot, confirm: null, cancelling: false };
    if (!this.visible) document.addEventListener('keydown', this.onKey, true);
    this.root.classList.remove('hidden');
    this.render();
    this.focus('.en-slot.on, .lo-close');
  }

  update(vm: BaseViewModel): void {
    if (!this.visible) return;
    this.vm = vm;
    if (!vm.enhance?.soldiers[this.ui.soldierId]) return this.close();
    this.setUi({ confirm: null, cancelling: false });
  }

  close(): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    this.root.replaceChildren();
    document.removeEventListener('keydown', this.onKey, true);
    this.actions.closed?.(this.ui.soldierId);
  }

  private focus(selector: string): void {
    (this.root.querySelector(selector) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private setUi(patch: Partial<EnhanceUi>, focus?: string): void {
    this.ui = { ...this.ui, ...patch };
    this.render();
    if (focus) this.focus(focus);
  }

  private move(step: 1 | -1): void {
    const roster = this.vm?.roster ?? [];
    const i = roster.findIndex((s) => s.id === this.ui.soldierId);
    if (i < 0 || roster.length < 2) return;
    const next = roster[(i + step + roster.length) % roster.length];
    this.setUi({ soldierId: next.id, confirm: null, cancelling: false });
    this.actions.moved?.(next.id);
  }

  private handleKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (this.ui.confirm) this.setUi({ confirm: null }, '.en-pick');
      else if (this.ui.cancelling) this.setUi({ cancelling: false }, '.en-cancel');
      else this.close();
    } else if (e.key === 'PageUp' || e.key === 'PageDown') this.move(e.key === 'PageUp' ? -1 : 1);
    else if (e.key === 'Tab') {
      if (!this.wrapTab(e.shiftKey)) return;
    } else {
      const slots = this.vm?.enhance?.soldiers[this.ui.soldierId]?.genes ?? [];
      const slot = this.ui.tab === 'gene' && !e.ctrlKey && !e.altKey && !e.metaKey ? slots[Number(e.key) - 1] : undefined;
      if (!slot) return;
      this.setUi({ slot: slot.slot, confirm: null }, '.en-slot.on');
    }
    e.preventDefault();
    e.stopPropagation();
  }

  /** 초점이 창 밖으로 나가지 않게 처음과 끝을 잇는다 */
  private wrapTab(back: boolean): boolean {
    const all = [...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const at = document.activeElement;
    const edge = back ? all[0] : all[all.length - 1];
    if (at && this.root.contains(at) && at !== edge) return false;
    (back ? all[all.length - 1] : all[0])?.focus();
    return true;
  }

  private baseCallbacks(): BaseCallbacks {
    const base = this.actions.base();
    return {
      ...base,
      onTab: (tab) => {
        this.close();
        base.onTab(tab);
      },
    };
  }

  private render(): void {
    const view = this.vm?.enhance;
    const s = this.vm?.roster.find((x) => x.id === this.ui.soldierId);
    if (!this.vm || !view || !s) return;
    const inside = this.root.contains(document.activeElement);
    this.root.replaceChildren(
      renderEnhance(
        this.vm,
        view,
        s,
        this.ui,
        {
          onTab: (tab) => this.setUi({ tab, confirm: null }, `[data-entab="${tab}"]`),
          onSlot: (slot) => this.setUi({ slot, confirm: null }, '.en-slot.on'),
          onAsk: (id) => this.setUi({ confirm: id }, id ? '.en-start' : '.en-pick'),
          onGene: (id) => this.actions.gene(s.id, id),
          onAskCancel: (on) => this.setUi({ cancelling: on }, on ? '.en-cancel-no' : '.en-cancel'),
          onCancel: () => this.actions.cancel(s.id),
          onMove: (step) => this.move(step),
          onClose: () => this.close(),
          base: this.baseCallbacks(),
          psi: this.actions.psi,
        },
        this.options,
      ),
    );
    // 누른 버튼이 다시 그려지면서 사라졌으면 지금 부위 칸으로 돌려 키보드 조작이 끊기지 않게 한다
    if (inside) this.focus('.en-slot.on, .lo-close');
  }
}
