// 격납고 화면 (결정 89): 격납고 장면 속 칸을 눌러 기체를 고르고, 아래에서 파일럿을 본다.
// HangarView 는 기지의 "격납고" 메뉴 안에 들어가고, HangarScreen 은 같은 화면을 지휘소 위에 전체 화면으로 띄운다.
// 캠페인을 직접 바꾸지 않는다. 규칙(src/meta)의 결과를 onChange 로 넘기고, 저장은 앱이 한다.
import './hangar.css';
import { HULLS } from '../../content/aircraft';
import { MATERIAL_NAMES } from '../../content/content';
import { META_ERROR_TEXT, orderInterceptor, type CampaignState, type MetaResult } from '../../meta';
import type { PilotRecord } from '../../squad/contract';
import { HangarOverlay } from '../air/hangar';
import { pilotStatusText, rankName } from '../air/pilotText';
import { button, el } from '../base/viewParts';
import { pilotPortraitCanvas } from '../portrait/portrait';
import { HANGAR_H, bayCenters, bayPitch } from './hangarArt';
import { bayStatus, damageLevel, hangarBays, hangarSummary, orderChoices, type HangarBay } from './model';
import { HangarStage, craftCanvas } from './stage';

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
  private readonly pilots = el('div', 'hg-pilots');
  private readonly message = el('p', 'hg-msg', '', { role: 'status' });
  private c: CampaignState | null = null;
  private width = 0;
  private craft: HangarOverlay | null = null;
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
    this.root.append(this.scene, this.message, this.pilots);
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
    return this.order !== null || (this.craft?.visible ?? false);
  }

  update(c: CampaignState): void {
    if (c === this.c) return;
    this.c = c;
    this.render();
    if (this.craft?.visible) this.craft.update(c);
    if (this.order) this.openOrder();
  }

  /** 떠 있는 창을 모두 닫는다 (화면을 떠날 때) */
  dismiss(): void {
    this.craft?.close(false);
    this.closeOrder(false);
    this.message.textContent = '';
  }

  openCraft(interceptorId: string): void {
    if (!this.c) return;
    this.craft ??= new HangarOverlay(this.host);
    this.craft.open(this.c, { onChange: (c) => this.commit(c), onClose: () => this.focus(`[data-bay="${interceptorId}"]`) }, interceptorId);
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
    const key = at && this.root.contains(at) ? (at.dataset.bay ? `[data-bay="${at.dataset.bay}"]` : at.dataset.pilot ? `[data-pilot="${at.dataset.pilot}"]` : null) : null;
    this.renderBays();
    this.pilots.replaceChildren(el('h3', 'ui-label', '파일럿'), ...c.pilots.map((p) => this.pilotCard(c, p)));
    if (key) this.focus(key);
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

  // ─── 파일럿 ───

  private pilotCard(c: CampaignState, p: PilotRecord): HTMLElement {
    const craft = c.interceptors.find((i) => i.id === p.interceptorId);
    const b = button('', () => craft && this.openCraft(craft.id), 'hg-pilot');
    b.dataset.pilot = p.id;
    if (!craft) b.setAttribute('aria-disabled', 'true');
    const text = el('span', 'hg-pilot-text');
    text.append(
      el('strong', undefined, `${p.callsign} · ${p.name}`),
      el('span', undefined, `${rankName(p.rank)} · ${craft ? `${craft.name} 조종` : '배치 없음'}`),
      el('span', `tone-${p.status === 'ready' ? 'safe' : p.status === 'wounded' ? 'risk' : 'caution'}`, pilotStatusText(p)),
    );
    b.append(pilotPortraitCanvas({ id: p.id, rank: p.rank, status: p.status }), text);
    return b;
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

/** 초점이 창 밖으로 나가지 않게 처음과 끝을 잇는다. 옮겼으면 true */
export function wrapTab(box: HTMLElement, back: boolean): boolean {
  const all = [...box.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  const at = document.activeElement;
  const edge = back ? all[0] : all[all.length - 1];
  if (at && at !== edge && box.contains(at)) return false;
  (back ? all[all.length - 1] : all[0])?.focus();
  return true;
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
