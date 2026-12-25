// 기체 창 (결정 89): 큰 기체 그림 위의 칸(주무장·미사일·모듈·조종사)을 누르고, 그림 목록에서 골라 단다.
// 조작과 모양은 병영의 대원 장비 창(loadout)과 같다. 올려 보면 바뀐 모습과 수치가 먼저 보이고, 누르면 장착한다.
// 출격 가능한 기체의 주무장·미사일을 바꾸면 재무장으로 하루 묶이므로 그때만 한 번 더 눌러야 한다.
import '../loadout/loadout.css';
import './craftWindow.css';
import { withJosa } from '../../core/josa';
import { HULLS } from '../../content/aircraft';
import { findPerk } from '../../content/pilotPerks';
import { MATERIAL_NAMES } from '../../content/content';
import { META_ERROR_TEXT, assignPilot, equipMissile, equipModules, equipWeapon, launchBlocker, pilotOf, rushRepair, rushRepairCost, type CampaignState, type MetaResult } from '../../meta';
import type { InterceptorRecord, PilotRecord } from '../../squad/contract';
import { pilotSkillsText, pilotStatusText, rankName } from '../air/pilotText';
import { itemPicture } from '../art/artView';
import { button, el } from '../base/viewParts';
import { pilotPortraitCanvas } from '../portrait/portrait';
import { CRAFT_CAMERAS, MISSILE_SPOT, MODULE_SPOTS, PILOT_SPOT, WEAPON_SPOT, hullKind, project } from './craftView';
import { bayStatus, changeLine, craftLook, craftSlots, equippedPart, hangarBays, moduleIndex, partChoices, partName, slotName, statRows, type CraftDraft, type CraftSlotId } from './model';
import { craftCanvas, craftPicture } from './stage';
import { wrapTab } from './wrapTab';

/** 그림 1px 의 화면 크기 */
const SCALE = 2;

export interface CraftWindowHooks {
  /** 규칙이 받아들인 새 캠페인 */
  onChange(c: CampaignState): void;
  /** 닫혔다. 마지막으로 보던 기체 */
  closed?(interceptorId: string): void;
}

/** 목록 한 줄: 부품이거나 파일럿이다 */
interface Choice {
  id: string;
  name: string;
  state: string;
  desc: string;
  equipped: boolean;
  block: string | null;
  draft: CraftDraft | null;
  pilot?: PilotRecord | null;
}

export class CraftWindow {
  private readonly root: HTMLDivElement;
  private c: CampaignState | null = null;
  private id = '';
  private slot: CraftSlotId = 'weapon';
  private last: { text: string; tone: 'safe' | 'risk' | 'caution' } | null = null;
  /** 한 번 더 누르면 장착할 부품 */
  private armed: string | null = null;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly hooks: CraftWindowHooks,
  ) {
    this.root = el('div', 'loadout-overlay craft-overlay hidden');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    for (const type of ['mouseover', 'focusin'] as const) this.root.addEventListener(type, (e) => this.preview(e.target));
    for (const type of ['mouseout', 'focusout'] as const) this.root.addEventListener(type, (e) => this.preview((e as MouseEvent | FocusEvent).relatedTarget));
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(c: CampaignState, interceptorId: string, slot: CraftSlotId = 'weapon'): void {
    if (!c.interceptors.some((i) => i.id === interceptorId)) return;
    this.c = c;
    this.id = interceptorId;
    this.slot = slot;
    this.last = null;
    this.armed = null;
    if (!this.visible) window.addEventListener('keydown', this.onKey, true);
    this.root.classList.remove('hidden');
    this.render();
    this.focus(`.lo-slot[data-loslot="${slot}"]`);
  }

  update(c: CampaignState): void {
    if (!this.visible || c === this.c) return;
    this.c = c;
    if (!this.craft()) return this.close();
    this.render();
  }

  close(notify = true): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    this.root.replaceChildren();
    window.removeEventListener('keydown', this.onKey, true);
    if (notify) this.hooks.closed?.(this.id);
  }

  private craft(): InterceptorRecord | undefined {
    return this.c?.interceptors.find((i) => i.id === this.id);
  }

  private focus(selector: string): void {
    (this.root.querySelector(selector) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private choices(c: CampaignState, i: InterceptorRecord): Choice[] {
    if (this.slot === 'pilot') {
      const cur = pilotOf(c, i.id);
      const list = c.pilots.map((p): Choice => {
        const other = c.interceptors.find((x) => x.id === p.interceptorId && x.id !== i.id);
        return {
          id: p.id,
          name: `${p.callsign} · ${p.name}`,
          state: `${rankName(p.rank)} · ${pilotStatusText(p)}${other ? ` · ${other.name}${cur ? '와 교대' : '에서 옮김'}` : ''}`,
          desc: `${pilotSkillsText(p)}${p.perks?.length ? ` · 특기 ${p.perks.map((k) => findPerk(k)?.name ?? k).join(', ')}` : ''}`,
          equipped: p.id === cur?.id,
          block: null,
          draft: null,
          pilot: p,
        };
      });
      return [...list, { id: '', name: '비움', state: '조종사가 없으면 출격할 수 없다', desc: '조종사를 내린다.', equipped: cur === null, block: null, draft: null, pilot: null }];
    }
    return partChoices(c, i, this.slot).map((o) => ({
      ...o,
      state: o.equipped ? '장착 중' : (o.block ?? (this.armed === o.id ? '한 번 더 누르면 장착' : this.rearms(i) ? '재무장 1일' : '장착 가능')),
    }));
  }

  /** 지금 칸을 바꾸면 하루 묶이는가 */
  private rearms(i: InterceptorRecord): boolean {
    return i.status === 'ready' && (this.slot === 'weapon' || this.slot === 'missile');
  }

  // ─── 행동 ───

  private commit(r: MetaResult<object>, done: string): void {
    if (r.ok) {
      this.c = r.campaign;
      this.last = { tone: 'safe', text: done };
      this.hooks.onChange(r.campaign);
    } else this.last = { tone: 'risk', text: META_ERROR_TEXT[r.error] };
    this.render();
  }

  private pick(o: Choice): void {
    const c = this.c;
    const i = this.craft();
    if (!c || !i || o.equipped) return;
    if (o.block) {
      this.armed = null;
      this.last = { tone: 'risk', text: `${o.name}: 달 수 없다 — ${o.block}` };
      return this.render();
    }
    if (this.rearms(i) && this.armed !== o.id) {
      this.armed = o.id;
      this.last = { tone: 'caution', text: `${i.name}: ${withJosa(o.name, '으로')} 바꾸면 하루 동안 출격할 수 없다. 한 번 더 누르면 장착한다` };
      return this.render();
    }
    this.armed = null;
    const pilot = pilotOf(c, i.id);
    if (this.slot === 'pilot') {
      const change = changeLine(statRows(i, pilot, null, o.pilot ?? null));
      const r = o.pilot ? assignPilot(c, o.pilot.id, i.id) : assignPilot(c, pilot!.id, null);
      return this.commit(r, `${o.pilot ? `${o.pilot.callsign} 배치` : `${pilot!.callsign} 내림`}${change ? ` — ${change}` : ''}`);
    }
    const change = changeLine(statRows(i, pilot, o.draft)) || '수치 변화 없음';
    const r = this.slot === 'weapon' ? equipWeapon(c, i.id, o.id) : this.slot === 'missile' ? equipMissile(c, i.id, o.id || null) : equipModules(c, i.id, o.draft?.modules ?? []);
    this.commit(r, `${slotName(this.slot, i.hullType)}: ${o.name} — ${change}`);
  }

  private move(step: 1 | -1): void {
    const list = this.c?.interceptors ?? [];
    if (list.length < 2) return;
    const at = list.findIndex((i) => i.id === this.id);
    const next = list[(at + step + list.length) % list.length];
    this.id = next.id;
    if (!craftSlots(next).includes(this.slot)) this.slot = 'weapon';
    this.last = null;
    this.armed = null;
    this.render();
  }

  private setSlot(slot: CraftSlotId): void {
    this.slot = slot;
    this.last = null;
    this.armed = null;
    this.render();
  }

  // ─── 그리기 ───

  private figure(i: InterceptorRecord, draft: CraftDraft | null): HTMLElement {
    const look = craftLook(i, draft ?? {});
    const pic = craftPicture(look, 'large');
    const kind = hullKind(i.hullType);
    const box = el('div', 'cw-figure');
    box.dataset.look = JSON.stringify(look);
    const inner = el('div', 'cw-craft');
    inner.append(craftCanvas(look, 'large', SCALE, 'hg-craft-pic'));
    craftSlots(i).forEach((slot, n) => {
      const spot = slot === 'weapon' ? WEAPON_SPOT[kind] : slot === 'missile' ? MISSILE_SPOT[kind] : slot === 'pilot' ? PILOT_SPOT[kind] : MODULE_SPOTS[kind][moduleIndex(slot)];
      const [x, y] = project(CRAFT_CAMERAS.large, spot);
      const b = button('', () => this.setSlot(slot), `cw-mark${slot === this.slot ? ' on' : ''}`);
      b.dataset.mark = slot;
      b.tabIndex = -1; // 키보드로는 옆의 칸 단추를 쓴다
      b.append(el('span', undefined, `${n + 1} ${slotName(slot, i.hullType)}`));
      b.style.left = `${Math.round((pic.ox + x) * SCALE)}px`;
      b.style.top = `${Math.round((pic.oy + y) * SCALE)}px`;
      inner.append(b);
    });
    box.append(inner);
    return box;
  }

  private stats(i: InterceptorRecord, pilot: PilotRecord | null, draft: CraftDraft | null, next: PilotRecord | null): HTMLElement {
    const rows = statRows(i, pilot, draft, next);
    const dl = el('dl', `lo-stats cw-stats${rows.some((r) => r.to) ? ' is-preview' : ''}`);
    for (const r of rows) {
      const row = el('div', `lo-stat${r.to ? ' changed' : ''}${r.tone ? ` ${r.tone}` : ''}`);
      row.dataset.stat = r.key;
      const dd = el('dd', 'ui-num', r.from);
      if (r.to) dd.append(el('i', undefined, ' → '), el('b', undefined, r.to), el('b', 'gun-delta', r.tone === 'up' ? '▲' : '▼'));
      row.append(el('dt', undefined, r.label), dd);
      dl.append(row);
    }
    return dl;
  }

  /** 부품이나 파일럿 그림. 비움은 같은 크기의 빈자리 */
  private art(slot: CraftSlotId, id: string, pilot?: PilotRecord | null): HTMLElement {
    const size = slot === 'weapon' || slot === 'missile' ? 'wide' : 'thumb';
    const box = el('span', `lo-art lo-art-${size}`);
    const pic = slot === 'pilot' ? (pilot ? pilotPortraitCanvas({ id: pilot.id, rank: pilot.rank, status: pilot.status }) : null) : id ? itemPicture(`part:${id}`, { size }) : null;
    if (pic) box.append(pic);
    return box;
  }

  private render(): void {
    const c = this.c;
    const i = this.craft();
    if (!c || !i) return;
    const at = document.activeElement as HTMLElement | null;
    const inside = at !== null && this.root.contains(at);
    const back = !inside ? null : at.dataset.option !== undefined ? `[data-option="${at.dataset.option}"]` : at.dataset.mark ? `.lo-slot[data-loslot="${at.dataset.mark}"]` : at.dataset.loslot ? `.lo-slot[data-loslot="${at.dataset.loslot}"]` : `.${[...at.classList].join('.')}`;
    const pilot = pilotOf(c, i.id);
    const list = this.choices(c, i);
    const win = el('section', 'loadout-window craft-window ui-modal', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${i.name} 기체` });

    const head = el('header', 'lo-head');
    const who = el('div', 'lo-who');
    const h2 = el('h2');
    const st = bayStatus(hangarBays(c)[c.interceptors.indexOf(i)]);
    h2.append(i.name, el('span', `ui-tag tone-${st.tone}`, st.text));
    who.append(h2, el('p', 'lo-status ui-num', `${HULLS[i.hullType]?.name ?? i.hullType} · 내구 ${Math.round(i.hull)} / ${Math.round(i.hullMax)} · 출격 ${i.sorties} · 모선 격추 ${i.kills}`));
    const nav = el('div', 'lo-nav');
    if (c.interceptors.length > 1) nav.append(button('◀ 이전 기체', () => this.move(-1), 'ui-btn lo-prev'), button('다음 기체 ▶', () => this.move(1), 'ui-btn lo-next'));
    nav.append(button('닫기 (Esc)', () => this.close(), 'ui-btn ghost lo-close'));
    head.append(who, nav);

    const left = el('div', 'cw-left');
    left.append(this.figure(i, null), this.stats(i, pilot, null, pilot));
    const foot = el('div', 'cw-foot');
    const cost = rushRepairCost(i);
    if (cost !== null) {
      const have = c.materials.alloy ?? 0;
      foot.append(button(`긴급 ${i.status === 'rearming' ? '재무장' : '수리'} (${MATERIAL_NAMES.alloy} ${cost})`, () => this.commit(rushRepair(c, i.id), `${i.name}: 바로 출격할 수 있다`), 'ui-btn cw-rush', have < cost));
      foot.append(el('span', 'lo-note', have < cost ? `${MATERIAL_NAMES.alloy} 부족 (${have} / ${cost})` : `가진 ${MATERIAL_NAMES.alloy} ${have}`));
    } else foot.append(el('span', 'lo-note', pilot ? `조종사 ${pilot.callsign}의 숙련이 들어간 수치다` : launchBlocker(c, i) ?? ''));
    left.append(foot);

    const right = el('div', 'cw-right');
    const slots = el('div', 'cw-slots');
    craftSlots(i).forEach((slot, n) => {
      const id = slot === 'pilot' ? (pilot?.id ?? '') : equippedPart(i, slot);
      const b = button('', () => this.setSlot(slot), `lo-slot${slot === this.slot ? ' on' : ''}`);
      b.dataset.loslot = slot;
      b.setAttribute('aria-pressed', String(slot === this.slot));
      const text = el('span', 'lo-text');
      text.append(el('span', 'ui-label', `${n + 1} ${slotName(slot, i.hullType)}`), el('strong', undefined, slot === 'pilot' ? (pilot?.callsign ?? '없음') : partName(id)));
      b.append(text, this.art(slot, id, pilot));
      slots.append(b);
    });
    const title = el('div', 'lo-panel-head');
    const note = this.slot === 'pilot' ? '고르면 바로 배치한다' : this.rearms(i) ? '바꾸면 재무장에 1일이 걸린다' : '고르면 바로 장착한다';
    title.append(el('h3', undefined, slotName(this.slot, i.hullType)), el('span', 'lo-note', note));
    const options = el('div', 'lo-options', undefined, { role: 'group', 'aria-label': slotName(this.slot, i.hullType) });
    for (const o of list) {
      const b = button('', () => this.pick(o), `lo-option${o.equipped ? ' equipped' : ''}${o.block ? ' blocked' : ''}${this.armed === o.id ? ' armed' : ''}`);
      b.dataset.option = o.id;
      b.title = o.desc;
      b.setAttribute('aria-pressed', String(o.equipped));
      if (o.block) b.setAttribute('aria-disabled', 'true');
      const text = el('span', 'lo-text');
      text.append(el('strong', undefined, o.name), el('span', 'lo-option-state', o.state));
      b.append(this.art(this.slot, o.id, o.pilot), text);
      options.append(b);
    }
    const last = el('p', `lo-last${this.last ? ` tone-${this.last.tone}` : ''}`, this.last?.text ?? '', { role: 'status' });
    right.append(slots, title, options, el('p', 'lo-desc', list.find((o) => o.equipped)?.desc ?? ''), last);

    const body = el('div', 'cw-body');
    body.append(left, right);
    win.append(head, body);
    this.root.replaceChildren(win);
    if (back) this.focus(back);
    if (inside && !this.root.contains(document.activeElement)) this.focus('.lo-slot.on');
  }

  /** 가리킨 부품·파일럿에 맞춰 그림과 수치, 설명만 바꾼다 */
  private preview(target: EventTarget | null): void {
    const c = this.c;
    const i = this.craft();
    const old = this.root.querySelector('.cw-stats');
    if (!c || !i || !old) return;
    const at = target instanceof HTMLElement && this.root.contains(target) ? target.closest<HTMLElement>('[data-option]') : null;
    const list = this.choices(c, i);
    const o = at ? list.find((x) => x.id === at.dataset.option) : undefined;
    const pilot = pilotOf(c, i.id);
    const draft = o && !o.equipped ? o.draft : null;
    old.replaceWith(this.stats(i, pilot, draft, o && o.pilot !== undefined ? o.pilot : pilot));
    const desc = this.root.querySelector('.lo-desc');
    if (desc) desc.textContent = (o ?? list.find((x) => x.equipped))?.desc ?? '';
    const fig = this.root.querySelector<HTMLElement>('.cw-figure');
    if (fig && fig.dataset.look !== JSON.stringify(craftLook(i, draft ?? {}))) fig.replaceWith(this.figure(i, draft));
  }

  private handleKey(e: KeyboardEvent): void {
    const i = this.craft();
    const at = document.activeElement as HTMLElement | null;
    const inside = at !== null && this.root.contains(at) ? at : null;
    const slot = i && !e.ctrlKey && !e.altKey && !e.metaKey ? craftSlots(i)[Number(e.key) - 1] : undefined;
    // 창이 열린 동안 뒤 화면의 단축키는 움직이지 않는다
    e.stopImmediatePropagation();
    if (e.key === 'Escape') this.close();
    else if (e.key === 'PageUp' || e.key === 'PageDown') this.move(e.key === 'PageUp' ? -1 : 1);
    else if (e.key.startsWith('Arrow') && inside?.dataset.option !== undefined) {
      const all = [...this.root.querySelectorAll<HTMLElement>('.lo-option')];
      const cols = all.filter((b) => b.offsetTop === all[0].offsetTop).length;
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? cols : -cols;
      all[all.indexOf(inside) + step]?.focus();
    } else if (e.key === 'Tab') {
      if (!wrapTab(this.root, e.shiftKey)) return;
    } else if (slot) {
      this.setSlot(slot);
      this.focus('.lo-option.equipped');
    } else return;
    e.preventDefault();
  }
}
