// 요격기 격납고 창 (결정 47·48): 파일럿 배치, 무장·모듈 교체, 긴급 수리, 성능 비교(현재 → 바꾼 뒤).
// 화면 위에 덮는 독립 창이다. 캠페인을 직접 바꾸지 않고, 규칙(src/meta/hangar·pilots)의 결과를 onChange 로 넘긴다.
// 디자인 공통 규칙(docs/design/08): ui-modal·ui-card·ui-btn·ui-tag, 색은 뜻으로만.
import './hangar.css';
import { itemName } from '../../content/content';
import { INTERCEPTOR_HANGAR_MAX, INTERCEPTOR_ORDERS } from '../../content/ufos';
import { AIR_MISSILES, AIR_MODULES, AIR_WEAPONS, HULLS, resolveLoadout } from '../../content/aircraft';
import {
  assignPilot,
  equipMissile,
  equipModules,
  equipWeapon,
  interceptorOrderBlock,
  interceptorOrderCost,
  interceptorStats,
  launchBlocker,
  META_ERROR_TEXT,
  missileOptions,
  moduleOptions,
  orderInterceptor,
  pilotOf,
  rushRepair,
  rushRepairCost,
  weaponOptions,
  type CampaignState,
  type InterceptorStats,
  type MetaResult,
} from '../../meta';
import type { InterceptorRecord, PilotRecord } from '../../squad/contract';
import { pilotPortraitCanvas } from '../portrait/portrait';
import { pilotSkillsText, pilotStatusText, pilotTitle, rankName } from './pilotText';

export interface HangarCallbacks {
  /** 규칙이 받아들인 새 캠페인 (저장은 앱이 한다) */
  onChange(c: CampaignState): void;
  onClose(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function btn(label: string, cls: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const b = el('button', `ui-btn ${cls}`.trim(), label);
  b.type = 'button';
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

const STAT_ROWS: readonly [keyof InterceptorStats, string, boolean][] = [
  ['hullMax', '내구', true],
  ['speed', '속도', true],
  ['agility', '기동', true],
  ['bossDps', '모선 화력/초', true],
  ['range', '사거리', true],
  ['armorPct', '피해 감소 %', true],
  ['rollCooldown', '회피 재사용(초)', false],
];

/** 비교 표 한 줄 문구 (순수 함수, 테스트용): "속도 300 → 345 ▲" */
export function statDelta(label: string, a: number, b: number, higherIsBetter: boolean): { text: string; tone: 'up' | 'down' | 'same' } {
  if (a === b) return { text: `${label} ${a}`, tone: 'same' };
  const better = higherIsBetter ? b > a : b < a;
  return { text: `${label} ${a} → ${b} ${better ? '▲' : '▼'}`, tone: better ? 'up' : 'down' };
}

function missileName(id: string | null): string {
  return id ? (AIR_MISSILES[id]?.name ?? id) : '미사일 없음';
}

export class HangarOverlay {
  private root: HTMLDivElement | null = null;
  private c: CampaignState | null = null;
  private selected: string | null = null;
  /** 바꿔 볼 장비 (확정 전 미리보기) */
  private draftWeapon: string | null = null;
  /** undefined = 바꾸지 않음, null = 비움 */
  private draftMissile: string | null | undefined = undefined;
  private draftModules: string[] | null = null;
  private message = '';
  private cb: HangarCallbacks | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close();
    }
  };

  constructor(private readonly host: HTMLElement) {}

  get visible(): boolean {
    return this.root !== null;
  }

  open(c: CampaignState, cb: HangarCallbacks, interceptorId?: string): void {
    this.close(false);
    this.c = c;
    this.cb = cb;
    this.selected = interceptorId ?? c.interceptors[0]?.id ?? null;
    this.resetDraft();
    window.addEventListener('keydown', this.onKey, true);
    this.render();
  }

  /** 앱이 캠페인을 바꿨을 때 (하루 진행 등) 다시 그린다 */
  update(c: CampaignState): void {
    this.c = c;
    if (this.root) this.render();
  }

  close(notify = true): void {
    if (!this.root && !this.cb) return;
    window.removeEventListener('keydown', this.onKey, true);
    this.root?.remove();
    this.root = null;
    const cb = this.cb;
    this.cb = null;
    if (notify) cb?.onClose();
  }

  private resetDraft(): void {
    this.draftWeapon = null;
    this.draftMissile = undefined;
    this.draftModules = null;
  }

  private apply(r: MetaResult<object>, ok: string): void {
    if (!r.ok) {
      this.message = META_ERROR_TEXT[r.error];
    } else {
      this.c = r.campaign;
      this.message = ok;
      this.cb?.onChange(r.campaign);
    }
    this.render();
  }

  private render(): void {
    const c = this.c;
    if (!c) return;
    const back = el('div', 'hangar-overlay');
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-modal', 'true');
    back.setAttribute('aria-label', '요격기 격납고');
    const panel = el('div', 'panel ui-modal hangar-panel');
    const head = el('div', 'hangar-head');
    head.append(el('h2', undefined, '요격기 격납고'), el('span', 'hangar-sub ui-num', `합금 ${c.materials.alloy} · 기체 ${c.interceptors.length} · 파일럿 ${c.pilots.length}`));
    head.append(btn('닫기 (Esc)', 'ghost hangar-close', () => this.close()));
    panel.append(head);

    const grid = el('div', 'hangar-grid');
    grid.append(this.craftList(c), this.craftDetail(c), this.pilotList(c));
    panel.append(grid);
    if (this.message) panel.append(el('p', 'hangar-msg', this.message));
    back.append(panel);
    if (this.root) this.root.replaceWith(back);
    else this.host.append(back);
    this.root = back;
  }

  private craftList(c: CampaignState): HTMLElement {
    const col = el('section', 'hangar-col hangar-crafts');
    col.append(el('h3', 'ui-label', '기체'));
    if (c.interceptors.length === 0) col.append(el('p', 'ui-card is-alert', '남은 요격기가 없다.'));
    for (const i of c.interceptors) {
      const blocker = launchBlocker(c, i);
      const p = pilotOf(c, i.id);
      const card = el('button', `ui-card hangar-craft${i.id === this.selected ? ' is-key' : ''}`);
      card.type = 'button';
      card.dataset.interceptor = i.id;
      card.append(
        el('b', undefined, `${i.name} · ${HULLS[i.hullType]?.name ?? i.hullType}`),
        el('small', undefined, `${AIR_WEAPONS[i.weaponPart]?.name ?? i.weaponPart} + ${missileName(resolveLoadout(i).missilePart)} · 내구 ${Math.round(i.hull)}/${Math.round(i.hullMax)}`),
        el('small', undefined, p ? `조종 ${p.callsign}` : '조종사 없음'),
        el('span', `ui-tag ${blocker ? 'tone-caution' : 'tone-safe'}`, blocker ?? '출격 가능'),
      );
      card.addEventListener('click', () => {
        this.selected = i.id;
        this.resetDraft();
        this.message = '';
        this.render();
      });
      col.append(card);
    }
    col.append(this.orderBox(c));
    return col;
  }

  /** 새 요격기 제작 주문 (06 5.3): 진행 중인 주문과 주문 버튼. 연구하지 않은 기체는 숨긴다 */
  private orderBox(c: CampaignState): HTMLElement {
    const box = el('div', 'hangar-orders');
    const orders = c.interceptorOrders ?? [];
    box.append(el('h3', 'ui-label', `제작 (격납고 ${c.interceptors.length + orders.length} / ${INTERCEPTOR_HANGAR_MAX})`));
    for (const o of orders) box.append(el('p', 'ui-card is-quiet ui-num hangar-order', `${HULLS[o.hullType]?.name ?? o.hullType} · ${o.daysLeft}일 뒤 도착`));
    for (const def of Object.values(INTERCEPTOR_ORDERS)) {
      const block = interceptorOrderBlock(c, def.hullType);
      if (block === 'unknown_part') continue;
      const name = HULLS[def.hullType].name;
      const cost = Object.entries(interceptorOrderCost(c, def)).map(([k, n]) => `${k === 'sample' ? '자금' : itemName(k)} ${n}`).join(' · ');
      box.append(btn(`${name} 주문`, 'hangar-buy', () => this.apply(orderInterceptor(c, def.hullType), `${name} 주문 — ${def.days}일 뒤 도착`), block !== null));
      const why = block === 'not_enough_engineers' ? `기술자 ${def.minEngineers}명 필요` : block ? META_ERROR_TEXT[block] : '';
      box.append(el('small', 'hangar-note', `${cost} · ${def.days}일${why ? ` — ${why}` : ''}`));
    }
    return box;
  }

  private craftDetail(c: CampaignState): HTMLElement {
    const col = el('section', 'hangar-col hangar-detail');
    const icpt = c.interceptors.find((i) => i.id === this.selected);
    if (!icpt) {
      col.append(el('p', 'ui-card is-quiet', '기체를 고른다.'));
      return col;
    }
    const pilot = pilotOf(c, icpt.id);
    col.append(el('h3', 'ui-label', `${icpt.name} 장비`));

    // 무장
    const wSel = el('select', 'hangar-weapon');
    wSel.setAttribute('aria-label', '주무장');
    for (const o of weaponOptions(c, icpt)) {
      const opt = el('option', undefined, o.usable ? o.name : `${o.name} (${o.reason})`);
      opt.value = o.id;
      opt.disabled = !o.usable;
      wSel.append(opt);
    }
    wSel.value = this.draftWeapon ?? icpt.weaponPart;
    wSel.addEventListener('change', () => {
      this.draftWeapon = wSel.value;
      this.render();
    });
    const wRow = el('label', 'hangar-row');
    wRow.append(el('span', undefined, '주무장'), wSel);
    col.append(wRow, el('p', 'hangar-desc', AIR_WEAPONS[wSel.value]?.desc ?? ''));

    // 미사일 칸 (결정 56)
    const curMissile = resolveLoadout(icpt).missilePart;
    const missile = this.draftMissile === undefined ? curMissile : this.draftMissile;
    const mSel = el('select', 'hangar-missile');
    mSel.setAttribute('aria-label', '미사일');
    const empty = el('option', undefined, '비움');
    empty.value = '';
    mSel.append(empty);
    for (const o of missileOptions(c)) {
      const opt = el('option', undefined, o.usable ? o.name : `${o.name} (${o.reason})`);
      opt.value = o.id;
      opt.disabled = !o.usable;
      mSel.append(opt);
    }
    mSel.value = missile ?? '';
    mSel.addEventListener('change', () => {
      this.draftMissile = mSel.value || null;
      this.render();
    });
    const mRow = el('label', 'hangar-row');
    mRow.append(el('span', undefined, '미사일'), mSel);
    col.append(mRow, el('p', 'hangar-desc', missile ? (AIR_MISSILES[missile]?.desc ?? '') : ''));

    // 모듈 칸
    const slots = HULLS[icpt.hullType]?.moduleSlots ?? 1;
    const mods = this.draftModules ?? [...icpt.moduleParts];
    const options = moduleOptions(c);
    for (let s = 0; s < slots; s++) {
      const sel = el('select', 'hangar-module');
      sel.setAttribute('aria-label', `모듈 ${s + 1}`);
      const none = el('option', undefined, '비움');
      none.value = '';
      sel.append(none);
      for (const o of options) {
        const opt = el('option', undefined, o.usable ? o.name : `${o.name} (${o.reason})`);
        opt.value = o.id;
        opt.disabled = !o.usable || (mods.includes(o.id) && mods[s] !== o.id);
        sel.append(opt);
      }
      sel.value = mods[s] ?? '';
      sel.addEventListener('change', () => {
        const next = [...mods];
        next[s] = sel.value;
        this.draftModules = next.filter((m) => m);
        this.render();
      });
      const row = el('label', 'hangar-row');
      row.append(el('span', undefined, `모듈 ${s + 1}`), sel);
      col.append(row);
      if (mods[s]) col.append(el('p', 'hangar-desc', AIR_MODULES[mods[s]]?.desc ?? ''));
    }

    // 비교 (현재 → 바꾼 뒤)
    const now = interceptorStats(icpt, pilot);
    const next = interceptorStats(icpt, pilot, this.draftWeapon ?? icpt.weaponPart, mods, missile);
    const table = el('ul', 'hangar-compare ui-card is-quiet');
    for (const [k, label, hib] of STAT_ROWS) {
      const d = statDelta(label, now[k], next[k], hib);
      table.append(el('li', `ui-num${d.tone === 'up' ? ' tone-safe' : d.tone === 'down' ? ' tone-risk' : ''}`, d.text));
    }
    col.append(el('h3', 'ui-label', pilot ? `성능 (조종 ${pilot.callsign} 숙련 포함)` : '성능 (조종사 없음)'), table);

    const armsChanged = (this.draftWeapon !== null && this.draftWeapon !== icpt.weaponPart) || missile !== curMissile;
    const changed = armsChanged || (this.draftModules !== null && this.draftModules.join() !== icpt.moduleParts.join());
    const actions = el('div', 'hangar-actions');
    actions.append(
      btn('장비 적용', 'primary hangar-apply', () => this.applyEquip(icpt), !changed),
      btn('되돌리기', 'ghost', () => {
        this.resetDraft();
        this.render();
      }, !changed),
    );
    if (armsChanged && icpt.status === 'ready') actions.append(el('small', 'hangar-note', '주무장이나 미사일을 바꾸면 재무장 1일'));
    const cost = rushRepairCost(icpt);
    if (cost !== null) {
      const enough = c.materials.alloy >= cost;
      actions.append(
        btn(`긴급 수리 (합금 ${cost})`, 'hangar-rush', () => this.apply(rushRepair(c, icpt.id), `${icpt.name} 긴급 수리 완료`), !enough),
        ...(enough ? [] : [el('small', 'hangar-note', `합금 부족 (${c.materials.alloy}/${cost})`)]),
      );
    }
    col.append(actions);
    return col;
  }

  private applyEquip(icpt: InterceptorRecord): void {
    let c = this.c!;
    const msgs: string[] = [];
    if (this.draftWeapon !== null && this.draftWeapon !== icpt.weaponPart) {
      const r = equipWeapon(c, icpt.id, this.draftWeapon);
      if (!r.ok) return this.apply(r, '');
      c = r.campaign;
      msgs.push(`무장 ${AIR_WEAPONS[this.draftWeapon]?.name}`);
    }
    if (this.draftMissile !== undefined && this.draftMissile !== resolveLoadout(icpt).missilePart) {
      const r = equipMissile(c, icpt.id, this.draftMissile);
      if (!r.ok) return this.apply(r, '');
      c = r.campaign;
      msgs.push(`미사일 ${missileName(this.draftMissile)}`);
    }
    if (this.draftModules !== null) {
      const r = equipModules(c, icpt.id, this.draftModules);
      if (!r.ok) return this.apply(r, '');
      c = r.campaign;
      msgs.push('모듈');
    }
    this.resetDraft();
    this.apply({ ok: true, campaign: c }, `${icpt.name}: ${msgs.join(' · ')} 교체`);
  }

  private pilotList(c: CampaignState): HTMLElement {
    const col = el('section', 'hangar-col hangar-pilots');
    col.append(el('h3', 'ui-label', '파일럿'));
    for (const p of c.pilots) col.append(this.pilotCard(c, p));
    return col;
  }

  private pilotCard(c: CampaignState, p: PilotRecord): HTMLElement {
    const card = el('div', `ui-card hangar-pilot${p.status === 'wounded' ? ' is-alert' : ''}`);
    card.dataset.pilot = p.id;
    const face = pilotPortraitCanvas({ id: p.id, rank: p.rank, status: p.status });
    const info = el('div', 'hangar-pilot-info');
    info.append(
      el('b', undefined, pilotTitle(p)),
      el('small', 'ui-num', pilotSkillsText(p)),
      el('small', 'ui-num', `출격 ${p.sorties} · 모선 격추 ${p.kills} · 처치 ${p.escortKills} · 경험 ${p.xp}`),
      el('span', `ui-tag ${p.status === 'ready' ? 'tone-safe' : p.status === 'wounded' ? 'tone-risk' : 'tone-caution'}`, pilotStatusText(p)),
    );
    const sel = el('select', 'hangar-assign');
    sel.setAttribute('aria-label', `${p.callsign} 배치`);
    const none = el('option', undefined, '대기 (배치 없음)');
    none.value = '';
    sel.append(none);
    for (const i of c.interceptors) {
      const other = pilotOf(c, i.id);
      const opt = el('option', undefined, other && other.id !== p.id ? `${i.name} (${other.callsign}와 교대)` : i.name);
      opt.value = i.id;
      sel.append(opt);
    }
    sel.value = p.interceptorId ?? '';
    sel.addEventListener('change', () => this.apply(assignPilot(c, p.id, sel.value || null), `${p.callsign} 배치 변경`));
    info.append(sel);
    card.append(face, info);
    card.title = `계급 ${rankName(p.rank)}`;
    return card;
  }
}
