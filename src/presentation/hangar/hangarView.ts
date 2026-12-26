// 격납고 화면 (결정 89): 격납고 장면 속 칸을 눌러 기체를 고르고, 아래에서 파일럿을 본다.
// HangarView 는 기지의 "격납고" 메뉴 안에 들어가고, HangarScreen 은 같은 화면을 지휘소 위에 전체 화면으로 띄운다.
// 캠페인을 직접 바꾸지 않는다. 규칙(src/meta)의 결과를 onChange 로 넘기고, 저장은 앱이 한다.
import './hangar.css';
import { HULLS } from '../../content/aircraft';
import { MATERIAL_NAMES } from '../../content/content';
import { META_ERROR_TEXT, launchBlocker, orderInterceptor, setWingSeat, wingGaps, wingPlan, type CampaignState, type MetaResult, type WingGap } from '../../meta';
import { button, el } from '../base/viewParts';
import { CraftWindow } from './craftWindow';
import { pilotCard } from './pilotCard';
import { PilotWindow } from './pilotWindow';
import { HANGAR_H, bayCenters, bayPitch } from './hangarArt';
import { bayStatus, craftLook, damageLevel, hangarBays, hangarSummary, orderChoices, wingSeatViews, type HangarBay } from './model';
import type { CraftSlotId } from './model';
import { HangarStage, craftCanvas } from './stage';
import { wingGapList, wingIcon, wingSeats } from './wingSeats';
import { wrapTab } from './wrapTab';

export interface HangarHooks {
  /** 규칙이 받아들인 새 캠페인 (저장은 앱이 한다) */
  onChange(c: CampaignState): void;
}

/** 기체가 서로 겹치지 않는 가장 좁은 장면 폭 (그림 px) */
const MIN_W = 528;

export class HangarView {
  readonly root: HTMLElement;
  readonly stage = new HangarStage();
  private readonly scene = el('div', 'hg-scene');
  private readonly bays = el('div', 'hg-bays', undefined, { role: 'group', 'aria-label': '격납고 칸' });
  private readonly wing = el('section', 'hg-wing', undefined, { 'aria-label': '편대' });
  private readonly pilots = el('div', 'hg-pilots');
  private readonly message = el('p', 'hg-msg', '', { role: 'status' });
  private c: CampaignState | null = null;
  private width = 0;
  /** 기체를 고르는 중인 편대 자리 (0부터) */
  private seat: number | null = null;
  private craft: CraftWindow | null = null;
  private pilot: PilotWindow | null = null;
  private order: HTMLElement | null = null;
  private readonly onOrderKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.closeOrder();
    else if (e.key !== 'Tab' || !this.order || !wrapTab(this.order, e.shiftKey)) {
      // 창이 열린 동안 뒤 화면의 단축키가 움직이지 않게 한다
      e.stopImmediatePropagation();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: HangarHooks,
  ) {
    this.root = el('div', 'hg-view');
    this.scene.append(this.stage.root, this.bays);
    this.root.append(this.scene, this.message, this.wing, this.pilots);
    new ResizeObserver(() => {
      const w = this.root.clientWidth;
      if (w > 0 && w !== this.width) {
        this.width = w;
        this.renderBays();
      }
    }).observe(this.root);
  }

  /** 위에 다른 창(기체 창·주문 창)이 떠 있는가 */
  get modalOpen(): boolean {
    return this.order !== null || (this.craft?.visible ?? false) || (this.pilot?.visible ?? false);
  }

  update(c: CampaignState): void {
    if (c === this.c) return;
    this.c = c;
    this.render();
    this.craft?.update(c);
    this.pilot?.update(c);
    if (this.order) this.openOrder();
  }

  /** 떠 있는 창을 모두 닫는다 (화면을 떠날 때) */
  dismiss(): void {
    this.craft?.close(false);
    this.pilot?.close(false);
    this.closeOrder(false);
    this.seat = null;
    if (this.c) this.renderWing(this.c);
    this.message.textContent = '';
  }

  /** 기체 창을 연다 (slot 을 주면 그 칸이 열린다) */
  openCraft(interceptorId: string, slot?: CraftSlotId): void {
    if (!this.c) return;
    this.craft ??= new CraftWindow(this.host, { onChange: (c) => this.commit(c), closed: (id) => this.focus(`[data-bay="${id}"]`) });
    this.craft.open(this.c, interceptorId, slot);
  }

  private commit(c: CampaignState): void {
    this.c = c;
    this.render();
    this.hooks.onChange(c);
  }

  private focus(selector: string): void {
    (this.root.querySelector(selector) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private render(): void {
    const c = this.c;
    if (!c) return;
    const at = document.activeElement as HTMLElement | null;
    const key = at && this.root.contains(at) ? (at.dataset.bay ? `[data-bay="${at.dataset.bay}"]` : at.dataset.pilot ? `[data-pilot="${at.dataset.pilot}"]` : at.dataset.seat ? `[data-seat="${at.dataset.seat}"]` : null) : null;
    this.renderBays();
    this.renderWing(c);
    this.pilots.replaceChildren(el('h3', 'ui-label', '파일럿'), ...c.pilots.map((p) => pilotCard(p, c.interceptors.find((i) => i.id === p.interceptorId)?.name ?? null, (id) => this.openPilot(id))));
    if (key) this.focus(key);
  }

  // ─── 편대 자리 (19 문서 8절) ───

  private renderWing(c: CampaignState): void {
    const seats = wingSeatViews(c);
    const open = seats.filter((s) => s.open).length;
    const solo = open === 1;
    // 머리: 무엇인지와 열린 자리 수를 크게, 설명은 한 줄
    const head = el('div', 'hg-wing-head');
    const title = el('h3', 'hg-wing-title');
    title.append(wingIcon('lead'), '편대');
    const pips = el('span', 'hg-wing-pips', undefined, { 'aria-hidden': 'true' });
    for (const s of seats) pips.append(el('i', s.open ? 'is-open' : undefined));
    const count = el('span', 'hg-wing-count');
    count.append(pips, `열린 자리 ${open} / ${seats.length}`);
    head.append(title, count, el('p', 'hg-note', solo ? '지금은 한 기만 나간다. 자리가 열리면 동료가 함께 난다.' : '자리를 눌러 기체를 고른다. 요격할 때 이 편대로 나간다.'));
    const kids: HTMLElement[] = [head, wingSeats(seats, { picked: this.seat, onSeat: (n) => this.pickSeat(n) })];
    const gaps = solo ? null : wingGapList(wingGaps(c), { label: gapLabel, go: (g) => this.solveGap(g) });
    if (gaps) kids.push(gaps);
    if (this.seat !== null) kids.push(this.seatChoices(c, this.seat));
    this.wing.classList.toggle('has-gaps', gaps !== null);
    this.wing.replaceChildren(...kids);
  }

  private pickSeat(n: number): void {
    const c = this.c;
    if (!c) return;
    // 앉힐 기체가 더 없으면 바로 주문 창으로 간다
    if (n >= wingPlan(c).length && c.interceptors.length <= n) {
      this.openOrder();
      return;
    }
    this.seat = this.seat === n ? null : n;
    this.renderWing(c);
    this.focus(this.seat === null ? `[data-seat="${n + 1}"]` : '.wing-choice:not(:disabled)');
    // 고를 기체 목록이 화면 아래로 밀려나 있으면 보이는 데까지만 올린다
    if (this.seat !== null) this.wing.querySelector('.wing-choices')?.scrollIntoView({ block: 'nearest' });
  }

  private seatChoices(c: CampaignState, seat: number): HTMLElement {
    const role = seat === 0 ? '편대장' : `동료 ${seat}`;
    const box = el('div', 'wing-choices', undefined, { role: 'group', 'aria-label': `${role} 자리에 앉힐 기체` });
    const head = el('div', 'wing-choices-head');
    head.append(el('b', undefined, `${role} 자리에 앉힐 기체`), button('그만 고르기', () => this.pickSeat(seat), 'ui-btn ghost wing-choices-close'));
    const list = el('div', 'wing-choices-list');
    const wing = wingPlan(c).map((i) => i.id);
    for (const i of c.interceptors) {
      const at = wing.indexOf(i.id);
      const block = launchBlocker(c, i);
      const b = button('', () => this.sit(seat, i.id), `ui-btn wing-choice${at === seat ? ' is-on' : ''}${block ? ' is-waiting' : ''}`);
      b.dataset.craft = i.id;
      b.setAttribute('aria-pressed', String(at === seat));
      const text = el('span', 'wing-choice-text');
      text.append(
        el('strong', undefined, i.name),
        el('span', undefined, at === seat ? '지금 이 자리' : at === 0 ? '편대장과 자리를 바꾼다' : at > 0 ? `동료 ${at}과 자리를 바꾼다` : '편대 밖에서 대기 중'),
        el('span', 'wing-choice-state', block ?? '출격 가능'),
      );
      b.append(craftCanvas(craftLook(i), 'small', 1, 'wing-choice-pic'), text);
      if (at === seat) b.append(wingIcon('check'));
      list.append(b);
    }
    box.append(head, list);
    return box;
  }

  private sit(seat: number, id: string): void {
    const r = setWingSeat(this.c!, seat, id);
    this.seat = null;
    if (r.ok) this.commit(r.campaign);
    else {
      this.message.textContent = META_ERROR_TEXT[r.error];
      this.renderWing(this.c!);
    }
    this.focus(`[data-seat="${seat + 1}"]`);
  }

  private solveGap(g: WingGap): void {
    if (g.kind === 'craft') this.openOrder();
    else if (g.craftId) this.openCraft(g.craftId, g.kind === 'repair' ? undefined : 'pilot');
  }

  // ─── 장면과 칸 ───

  private renderBays(): void {
    const c = this.c;
    if (!c || this.width === 0) return;
    const list = hangarBays(c);
    // 그림 1px 은 정수 배로만 키운다. 넓고 높은 화면에서만 3배
    const scale = this.width >= 1500 && window.innerHeight >= 900 ? 3 : 2;
    const w = Math.max(MIN_W, Math.floor(this.width / scale));
    this.stage.draw(w, scale, list.map((b) => b.view));
    this.scene.style.width = `${w * scale}px`;
    const centers = bayCenters(w, list.length);
    const pitch = bayPitch(w, list.length);
    this.bays.replaceChildren(
      ...list.map((b, i) => {
        const node = this.bay(b);
        node.style.left = `${Math.round((centers[i] - pitch / 2) * scale)}px`;
        node.style.width = `${Math.round(pitch * scale)}px`;
        node.style.paddingTop = `${HANGAR_H * scale}px`;
        return node;
      }),
    );
  }

  private bay(b: HangarBay): HTMLElement {
    const st = bayStatus(b);
    const card = el('span', 'hg-card');
    const head = el('span', 'hg-card-head');
    const name = b.kind === 'craft' ? b.craft.name : b.kind === 'order' ? b.name : `${b.index + 1}번 칸`;
    head.append(el('strong', undefined, name), el('span', `ui-tag tone-${st.tone}`, st.text));
    card.append(head);
    if (b.kind === 'craft') {
      card.append(el('span', 'hg-card-line', `${HULLS[b.craft.hullType]?.name ?? b.craft.hullType} · ${b.pilot ? `조종 ${b.pilot.callsign}` : '조종사 없음'}`));
      const meter = el('span', 'hg-hull ui-num', `내구 ${Math.round(b.craft.hull)} / ${Math.round(b.craft.hullMax)}`);
      meter.style.setProperty('--f', String(b.craft.hullMax > 0 ? b.craft.hull / b.craft.hullMax : 0));
      meter.dataset.damage = String(damageLevel(b.craft));
      card.append(meter);
    } else if (b.kind === 'empty') card.append(el('span', 'hg-card-line', '누르면 새 요격기를 주문한다'));
    else card.append(el('span', 'hg-card-line', '도착할 때 조종사도 함께 온다'));
    if (b.kind === 'order') {
      const node = el('div', 'hg-bay is-order');
      node.dataset.order = String(b.orderId);
      node.append(card);
      return node;
    }
    const node = button('', () => (b.kind === 'craft' ? this.openCraft(b.craft.id) : this.openOrder()), `hg-bay is-${b.kind}`);
    node.dataset.bay = b.kind === 'craft' ? b.craft.id : `empty-${b.index}`;
    node.append(card);
    node.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const all = [...this.bays.querySelectorAll<HTMLElement>('button')];
      all[all.indexOf(node) + (e.key === 'ArrowRight' ? 1 : -1)]?.focus({ preventScroll: true });
      e.preventDefault();
    });
    return node;
  }

  /** 파일럿 창(복무 기록·특기)을 연다. 병영에서도 부른다 */
  openPilot(pilotId: string): void {
    if (!this.c) return;
    this.pilot ??= new PilotWindow(this.host, { onChange: (c) => this.commit(c), openCraft: (id) => this.openCraft(id, 'pilot'), closed: (id) => this.focusPilot(id) });
    this.pilot.open(this.c, pilotId);
  }

  /** 닫은 뒤 초점: 격납고가 아니라 병영에서 열었을 수도 있다 */
  private focusPilot(id: string): void {
    (this.host.querySelector(`.hg-pilot[data-pilot="${id}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  // ─── 새 요격기 주문 ───

  private openOrder(): void {
    const c = this.c;
    if (!c) return;
    const back = el('div', 'hg-modal', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': '새 요격기 주문' });
    const win = el('div', 'ui-modal hg-order');
    const head = el('header', 'hg-order-head');
    head.append(el('h2', undefined, '새 요격기 주문'), el('span', 'hg-note ui-num', materialsText(c)), button('닫기 (Esc)', () => this.closeOrder(), 'ui-btn ghost hg-order-close'));
    const list = el('div', 'hg-order-list');
    for (const o of orderChoices(c)) {
      const card = el('div', 'ui-card hg-order-card');
      card.dataset.hull = o.hullType;
      card.append(
        craftCanvas({ hullType: o.hullType, weapon: 'air-cannon', missile: 'air-missile' }, 'bay', 2, 'hg-craft-pic'),
        el('strong', undefined, o.name),
        el('span', 'hg-note ui-num', `${o.cost} · ${o.days}일`),
        button('주문', () => this.buy(o.hullType, o.name, o.days), 'ui-btn primary hg-buy', o.block !== null),
        el('span', 'hg-note tone-caution', o.block ?? ''),
      );
      list.append(card);
    }
    win.append(head, list);
    back.append(win);
    back.addEventListener('click', (e) => {
      if (e.target === back) this.closeOrder();
    });
    if (this.order) this.order.replaceWith(back);
    else {
      this.host.append(back);
      window.addEventListener('keydown', this.onOrderKey, true);
    }
    this.order = back;
    (back.querySelector('.hg-buy:not(:disabled), .hg-order-close') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private closeOrder(refocus = true): void {
    if (!this.order) return;
    window.removeEventListener('keydown', this.onOrderKey, true);
    this.order.remove();
    this.order = null;
    if (refocus) this.focus('.hg-bay.is-empty, .hg-bay');
  }

  private buy(hullType: string, name: string, days: number): void {
    const r: MetaResult<object> = orderInterceptor(this.c!, hullType);
    this.closeOrder();
    this.message.textContent = r.ok ? `${name} 주문 — ${days}일 뒤 도착` : META_ERROR_TEXT[r.error];
    if (r.ok) this.commit(r.campaign);
  }
}

/** 모자란 것 옆의 단추 이름. 기다리는 수밖에 없으면 null */
function gapLabel(g: WingGap): string | null {
  return g.kind === 'craft' ? '요격기 주문' : g.kind === 'order' ? null : g.kind === 'repair' ? '기체 보기' : '조종사 고르기';
}

export function materialsText(c: CampaignState): string {
  return (['sample', 'alloy', 'core'] as const).map((m) => `${MATERIAL_NAMES[m]} ${c.materials[m] ?? 0}`).join(' · ');
}

/** 지휘소·요격기 선택 창에서 여는 전체 화면 격납고. 닫으면 연 곳으로 돌아간다 */
export class HangarScreen {
  private readonly root: HTMLElement;
  private readonly view: HangarView;
  private readonly summary = el('span', 'hg-note ui-num');
  private readonly funds = el('span', 'hg-note ui-num');
  private onClose: (() => void) | null = null;
  private onChange: ((c: CampaignState) => void) | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.view.modalOpen) return;
    if (e.key === 'Escape') this.close();
    else if (e.key !== 'Tab' || !wrapTab(this.root, e.shiftKey)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  constructor(private readonly host: HTMLElement) {
    this.root = el('div', 'hg-screen', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': '요격기 격납고' });
    this.view = new HangarView(host, {
      onChange: (c) => {
        this.head(c);
        this.onChange?.(c);
      },
    });
    const head = el('header', 'hg-screen-head');
    head.append(el('h2', undefined, '격납고'), this.summary, this.funds, button('닫기 (Esc)', () => this.close(), 'ui-btn hg-close'));
    this.root.append(head, this.view.root);
  }

  get visible(): boolean {
    return this.root.isConnected;
  }

  open(c: CampaignState, cb: { onChange(c: CampaignState): void; onClose(): void }): void {
    this.onChange = cb.onChange;
    this.onClose = cb.onClose;
    this.head(c);
    this.view.update(c);
    if (!this.visible) {
      this.host.append(this.root);
      window.addEventListener('keydown', this.onKey, true);
    }
    (this.root.querySelector('.hg-bay, .hg-close') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  close(notify = true): void {
    if (!this.visible) return;
    window.removeEventListener('keydown', this.onKey, true);
    this.view.dismiss();
    this.root.remove();
    const done = this.onClose;
    this.onClose = null;
    if (notify) done?.();
  }

  private head(c: CampaignState): void {
    this.summary.textContent = hangarSummary(c);
    this.funds.textContent = materialsText(c);
  }
}
