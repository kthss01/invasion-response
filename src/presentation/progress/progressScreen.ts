// 진행 상황 화면 (결정 118, 19 문서 9절). 지구본 위에 전체 화면으로 뜬다.
// 왼쪽: 진행 중인 일을 끝나는 순서로, 모든 줄이 같은 날짜 축을 쓴다(막대의 오른쪽 끝 = 끝나는 날).
// 오른쪽: 놀고 있는 자리(비어 있는 칸)와 막 끝난 일. 캠페인을 바꾸지 않고, 누른 것만 actions 로 알린다.
import './progress.css';
import { wrapTab } from '../hangar/wrapTab';
import { visualSettings } from '../visualSettings';
import {
  PROGRESS_KIND_NAMES,
  agoText,
  axisDays,
  axisEnd,
  dayText,
  itemSummary,
  leftLabel,
  type FinishedItem,
  type IdleItem,
  type ProgressGo,
  type ProgressItem,
  type ProgressPic,
  type ProgressRushTarget,
  type ProgressView,
} from './model';
import { progressPic } from './picView';
import { rushButton } from './rushButton';

export interface ProgressScreenActions {
  /** 그 일을 하는 화면으로 간다 (화면은 스스로 닫힌다) */
  go(go: ProgressGo): void;
  /** 서둘러 끝낸다. 소유자가 규칙을 적용한 뒤 update 한다 */
  rush(target: ProgressRushTarget): void;
  /** 대원·파일럿·기체 그림. 다른 그림은 art/artView 가 그린다 */
  person?(pic: ProgressPic): HTMLElement | null;
  closed(): void;
}

type Attrs = Record<string, string>;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string, attrs?: Attrs): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** 작전 수로 세는 일에 그리는 표시의 최대 수 */
const MISSION_PIPS_MAX = 6;

export class ProgressScreen {
  private readonly root = el('div', 'pg-screen', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': '진행 상황' });
  private readonly day = el('span', 'pg-day ui-num');
  private readonly funds = el('span', 'pg-funds ui-num');
  private readonly main = el('section', 'pg-main', undefined, { 'aria-label': '진행 중인 일' });
  private readonly side = el('aside', 'pg-side');
  private readonly closeBtn = el('button', 'ui-btn pg-close', '닫기 (Esc)', { type: 'button', 'data-pg': 'close' });
  view: ProgressView | null = null;

  private readonly onKey = (e: KeyboardEvent): void => {
    // 이 화면이 떠 있는 동안 지구본의 단축키(Space·P·숫자·화살표)가 움직이지 않게 한다
    e.stopPropagation();
    if (e.key === 'Escape') this.close();
    else if (e.key !== 'Tab' || !wrapTab(this.root, e.shiftKey)) return;
    e.preventDefault();
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly actions: ProgressScreenActions,
  ) {
    const head = el('header', 'pg-head');
    const title = el('div', 'pg-title');
    title.append(el('h2', undefined, '진행 상황'), this.day);
    this.closeBtn.addEventListener('click', () => this.close());
    head.append(title, this.funds, this.closeBtn);
    const body = el('div', 'pg-body');
    body.append(this.main, this.side);
    this.root.append(head, body);
  }

  get visible(): boolean {
    return this.root.isConnected;
  }

  open(view: ProgressView): void {
    this.view = view;
    const fresh = !this.visible;
    if (fresh) {
      this.host.append(this.root);
      window.addEventListener('keydown', this.onKey, true);
    }
    this.render(!fresh);
    if (fresh) {
      this.root.scrollTop = 0;
      this.main.scrollTop = 0;
      this.side.scrollTop = 0;
      (this.root.querySelector<HTMLElement>('.pg-row-main, .pg-idle, .pg-fin') ?? this.closeBtn).focus({ preventScroll: true });
    }
  }

  update(view: ProgressView): void {
    this.view = view;
    if (this.visible) this.render(true);
  }

  /** notify 가 false 면 closed 를 부르지 않는다 (다른 화면으로 넘어갈 때) */
  close(notify = true): void {
    if (!this.visible) return;
    window.removeEventListener('keydown', this.onKey, true);
    this.root.remove();
    if (notify) this.actions.closed();
  }

  // ─── 그리기 ───

  /** keep 이면 초점과 스크롤을 그대로 둔다 (서두른 뒤 다시 그릴 때) */
  private render(keep: boolean): void {
    const v = this.view;
    if (!v) return;
    const at = document.activeElement as HTMLElement | null;
    const key = keep && at && this.root.contains(at) ? (at.dataset.pg ?? null) : null;
    const rowAt = key ? [...this.root.querySelectorAll<HTMLElement>('.pg-row-main')].findIndex((n) => n.dataset.pg === `row:${key.slice(key.indexOf(':') + 1)}`) : -1;
    const scroll = [this.root.scrollTop, this.main.scrollTop, this.side.scrollTop];

    this.root.classList.toggle('reduce-motion', visualSettings().reduceMotion);
    this.day.textContent = dayText(v.day);
    this.funds.replaceChildren(el('small', undefined, '자금'), el('b', undefined, String(v.funds)));
    this.main.replaceChildren(...this.mainParts(v));
    this.side.replaceChildren(...this.sideParts(v));
    this.side.hidden = v.idle.length + v.finished.length === 0;

    if (keep) {
      [this.root, this.main, this.side].forEach((n, i) => (n.scrollTop = scroll[i]));
      if (key) this.refocus(key, rowAt);
    }
  }

  /** 다시 그린 뒤 초점: 같은 것 → (끝났으면) 막 끝난 일의 그것 → 같은 줄 → 그 자리의 다음 줄 → 닫기 */
  private refocus(key: string, rowAt: number): void {
    const id = key.slice(key.indexOf(':') + 1);
    const find = (k: string): HTMLButtonElement | null => {
      const n = [...this.root.querySelectorAll<HTMLButtonElement>('[data-pg]')].find((x) => x.dataset.pg === k);
      return n && !n.disabled ? n : null;
    };
    const rows = this.root.querySelectorAll<HTMLButtonElement>('.pg-row-main');
    const next = find(key) ?? find(`fin:${id}`) ?? find(`row:${id}`) ?? (rowAt >= 0 && rows.length > 0 ? rows[Math.min(rowAt, rows.length - 1)] : this.closeBtn);
    next.focus({ preventScroll: true });
  }

  private pic(pic: ProgressPic, kind?: ProgressItem['kind']): HTMLElement {
    return progressPic(pic, { person: this.actions.person, kind, scale: 3 });
  }

  // ─── 진행 중인 일: 같은 날짜 축 ───

  private mainParts(v: ProgressView): HTMLElement[] {
    const head = el('div', 'pg-sec-head');
    head.append(el('h3', 'ui-label', '진행 중'), el('b', 'pg-count ui-num', `${v.items.length}건`), el('span', 'pg-hint', v.items.length > 1 ? '빨리 끝나는 순서' : ''));
    if (v.items.length === 0) {
      const empty = el('div', 'pg-empty');
      const nothing = v.idle.length + v.finished.length === 0;
      empty.append(
        el('span', 'pg-empty-mark', '— —', { 'aria-hidden': 'true' }),
        el('b', undefined, '진행 중인 일이 없다'),
        el('p', undefined, nothing ? '기지 건설·연구실·정비소에서 일을 시키면 여기에 끝나는 날 순서로 보인다.' : v.idle.some((i) => i.ready) ? '놀고 있는 자리가 있다. 눌러서 일을 시키자.' : '지금 바로 시킬 수 있는 일이 없다. 작전에서 자금과 재료를 가져오자.'),
      );
      return [head, empty];
    }
    const days = axisDays(v.items);
    const rushable = v.items.some((i) => i.rush);
    const list = el('ul', `pg-list${rushable ? '' : ' no-rush'}`);
    list.style.setProperty('--pg-days', String(days));
    list.append(this.axis(days));
    for (const item of v.items) list.append(this.row(item, days));
    const legend = el('p', 'pg-legend');
    const mark = (cls: string, text: string): HTMLElement => {
      const s = el('span', 'pg-legend-item');
      s.append(el('i', `pg-legend-mark ${cls}`, undefined, { 'aria-hidden': 'true' }), text);
      return s;
    };
    legend.append(mark('is-run', '막대의 끝 = 끝나는 날'), mark('is-wait', '차례를 기다림'), mark('is-stop', '멈춤 (인력·시설 없음)'), mark('is-missions', '작전 수로 셈'));
    return [head, list, legend];
  }

  /** 날짜 축의 눈금. 줄들의 막대 칸과 같은 자리에 놓인다 */
  private axis(days: number): HTMLElement {
    const li = el('li', 'pg-axis', undefined, { 'aria-hidden': 'true' });
    const track = el('span', 'pg-axis-track');
    const step = days > 8 ? 2 : 1;
    for (let d = 0; d <= days; d += step) {
      const t = el('span', `pg-tick${d === 0 ? ' is-now' : ''}`, d === 0 ? '지금' : `${d}일`);
      t.style.left = `${(d / days) * 100}%`;
      track.append(t);
    }
    const main = el('span', 'pg-row-grid');
    main.append(el('span', 'pg-axis-pad'), el('span', 'pg-axis-pad'), track, el('span', 'pg-axis-pad'));
    li.append(main, el('span', 'pg-rush-cell'));
    return li;
  }

  private row(item: ProgressItem, days: number): HTMLElement {
    const mode = item.missionsLeft !== undefined ? 'missions' : item.state;
    const li = el('li', `pg-row is-${mode} kind-${item.kind}`);
    const main = el('button', 'pg-row-main pg-row-grid', undefined, { type: 'button', 'data-pg': `row:${item.id}`, 'aria-label': `${itemSummary(item)} — 눌러서 가기` });
    main.addEventListener('click', () => this.actions.go(item.go));

    const name = el('span', 'pg-name');
    name.append(el('small', undefined, item.note && mode === 'run' ? `${PROGRESS_KIND_NAMES[item.kind]} · ${item.note}` : PROGRESS_KIND_NAMES[item.kind]), el('b', undefined, item.label));
    if (item.frac !== null && mode === 'run') {
      const pct = Math.round(item.frac * 100);
      const meter = el('span', 'pg-meter', undefined, { title: `${pct}% 진행` });
      const fill = el('i');
      fill.style.width = `${pct}%`;
      meter.append(fill);
      name.append(meter);
    }

    const track = el('span', 'pg-track');
    const end = axisEnd(item, days);
    if (end) {
      const bar = el('i', `pg-bar${end.far ? ' is-far' : ''}`);
      bar.style.width = `${(end.at * 100).toFixed(2)}%`;
      track.append(bar);
    } else if (item.missionsLeft !== undefined) {
      const pips = el('span', 'pg-pips');
      for (let i = 0; i < Math.min(item.missionsLeft, MISSION_PIPS_MAX); i++) pips.append(el('i'));
      pips.append(el('span', undefined, item.missionsLeft > MISSION_PIPS_MAX ? `… 작전 ${item.missionsLeft}번을 치르면 회복` : `작전 ${item.missionsLeft}번을 치르면 회복`));
      track.append(pips);
    } else {
      const hold = el('span', 'pg-hold');
      hold.append(el('b', undefined, item.state === 'wait' ? '⋯ 대기' : '■ 멈춤'), el('span', undefined, item.note && item.note !== '대기' ? item.note : item.state === 'wait' ? '앞의 일이 끝나면 시작' : ''));
      track.append(hold);
    }

    main.append(this.pic(item.pic, item.kind), name, track, el('span', 'pg-left ui-num', leftLabel(item)));
    li.append(main);
    const cell = el('span', 'pg-rush-cell');
    if (item.rush) {
      const b = rushButton(item.rush, (t) => this.actions.rush(t));
      b.dataset.pg = `rush:${item.id}`;
      cell.append(b);
    }
    li.append(cell);
    return li;
  }

  // ─── 놀고 있는 자리 · 막 끝난 일 ───

  private sideParts(v: ProgressView): HTMLElement[] {
    const out: HTMLElement[] = [];
    if (v.idle.length > 0) {
      const sec = el('section', 'pg-sec pg-sec-idle');
      const head = el('div', 'pg-sec-head');
      head.append(el('h3', 'ui-label', '놀고 있는 자리'), el('b', 'pg-count ui-num', `${v.idle.length}곳`));
      const list = el('ul', 'pg-cards');
      for (const i of v.idle) list.append(this.idleCard(i));
      sec.append(head, list);
      out.push(sec);
    }
    if (v.finished.length > 0) {
      const fresh = v.finished.filter((f) => f.fresh).length;
      const sec = el('section', 'pg-sec pg-sec-fin');
      const head = el('div', 'pg-sec-head');
      head.append(el('h3', 'ui-label', '막 끝난 일'), el('b', 'pg-count ui-num', fresh > 0 ? `새로 ${fresh}건` : `${v.finished.length}건`));
      const list = el('ul', 'pg-cards');
      for (const f of v.finished) list.append(this.finishedCard(f, v.day));
      sec.append(head, list);
      out.push(sec);
    }
    return out;
  }

  private idleCard(i: IdleItem): HTMLElement {
    const li = el('li');
    const b = el('button', `pg-idle${i.ready ? ' is-ready' : ' is-blocked'}`, undefined, { type: 'button', 'data-pg': `idle:${i.id}` });
    b.addEventListener('click', () => this.actions.go(i.go));
    const slot = el('span', 'pg-slot');
    slot.append(this.pic(i.pic));
    if (i.count !== undefined) slot.append(el('b', 'pg-slot-count ui-num', `×${i.count}`));
    const text = el('span', 'pg-card-text');
    const top = el('span', 'pg-card-top');
    top.append(el('span', `ui-tag ${i.ready ? 'tone-caution' : 'pg-tag-quiet'}`, i.ready ? '놀고 있음' : '비어 있음'), el('b', undefined, i.label));
    text.append(top, el('small', undefined, i.detail));
    b.append(slot, text, el('span', 'pg-act', `${i.action} ▶`));
    li.append(b);
    return li;
  }

  private finishedCard(f: FinishedItem, today: number): HTMLElement {
    const li = el('li');
    const b = el('button', `pg-fin${f.fresh ? ' is-fresh' : ''}`, undefined, { type: 'button', 'data-pg': `fin:${f.id}` });
    b.addEventListener('click', () => this.actions.go(f.go));
    const slot = el('span', 'pg-slot');
    slot.append(this.pic(f.pic, f.kind), el('b', 'pg-check', '✓', { 'aria-hidden': 'true' }));
    const text = el('span', 'pg-card-text');
    const top = el('span', 'pg-card-top');
    if (f.fresh) top.append(el('span', 'ui-tag tone-safe', '새로 완료'));
    top.append(el('b', undefined, f.label));
    text.append(top, el('small', undefined, `${PROGRESS_KIND_NAMES[f.kind]} 완료 · ${agoText(f.day, today)}`));
    b.append(slot, text, el('span', 'pg-act', '▶', { 'aria-hidden': 'true' }));
    li.append(b);
    return li;
  }
}
