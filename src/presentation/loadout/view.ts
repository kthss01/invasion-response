// 대원 장비 창 (결정 67): 큰 대원 그림 + 장비 칸 + 선택지 + 바꾸기 전후 수치. 병영과 출격 준비가 같은 창을 연다.
// 표시 모델은 model.ts, 장착 판정은 메타(equipBlock)이고 여기서는 행동을 콜백으로만 알린다. 공용 규칙(08)의 토큰과 부품을 쓴다.
import './loadout.css';
import { CLASS_NAMES, RANK_NAMES, WEAPON_TIER_NAMES } from '../../content/content';
import type { SoldierRecord, TargetPriority } from '../../squad/contract';
import { TARGET_PRIORITIES, findGun } from '../../content/guns';
import { soldierGun, type BaseViewModel, type EquipChange, type LoadoutOption } from '../base/model';
import { GEAR_GUIDE, GEAR_HOW_TEXT } from '../../content/gearGuide';
import { findItem } from '../../content/items';
import { button, classBadge, el, rankBadge, rosterSubject, tacticsBlock, type BaseRenderOptions } from '../base/viewParts';
import { itemPicture, type ArtSize } from '../art/artView';
import { sceneCanvas } from '../stage';
import { figureKey, soldierFigure } from './figure';
import { gunSceneCanvas } from './gunScene';
import { LOADOUT_SLOTS, LOADOUT_SLOT_NAMES, changeText, classNote, diffStats, equippedOption, groupOption, gunGroups, gunTraitDiff, loadoutOf, optionArtId, optionDetail, optionState, optionTier, previewSoldier, statusNote, type GunGroup, type LoadoutSlot } from './model';

export interface LoadoutActions {
  equip(soldierId: string, change: EquipChange): void;
  targetPriority?(soldierId: string, priority: TargetPriority): void;
  /** 모두 벗겨 창고로. 없으면 버튼을 그리지 않는다 */
  unequipAll?(soldierId: string): void;
  /** 창 안에서 다른 대원으로 옮겼다 (병영 선택을 맞춘다) */
  moved?(soldierId: string): void;
  closed?(soldierId: string): void;
}

export interface LoadoutUi {
  soldierId: string;
  slot: LoadoutSlot;
  /** 방금 한 일이나 고를 수 없는 이유 */
  last: { text: string; tone: 'safe' | 'risk' } | null;
}

export interface LoadoutCallbacks {
  onSlot(slot: LoadoutSlot): void;
  onPick(option: LoadoutOption): void;
  onTargetPriority?(soldierId: string, priority: TargetPriority): void;
  onUnequipAll?(): void;
  onMove(step: 1 | -1): void;
  onClose(): void;
}

/** 바뀌는 수치 표. to 가 있으면 "지금 → 바꾼 뒤"와 ▲ 나음 / ▼ 못함 */
export function statsPanel(from: SoldierRecord, to: SoldierRecord | null): HTMLElement {
  const dl = el('dl', `lo-stats${to ? ' is-preview' : ''}`);
  for (const d of diffStats(from, to ?? from)) {
    const row = el('div', `lo-stat${d.next === null ? '' : ' changed'}${d.delta ? ` ${d.delta}` : ''}`);
    row.dataset.stat = d.key;
    const dd = el('dd', 'ui-num', d.text);
    if (d.next !== null) dd.append(el('i', undefined, ' → '), el('b', undefined, d.next), ...(d.delta ? [el('b', 'gun-delta', d.delta === 'up' ? '▲' : '▼')] : []));
    row.append(el('dt', undefined, d.label), dd);
    dl.append(row);
  }
  return dl;
}

/** 이름 옆 품목 그림. 비운 칸은 같은 크기의 빈 자리로 두어 글자가 가지런하다 */
function optionArt(o: LoadoutOption | undefined, size: ArtSize): HTMLElement {
  const id = o ? optionArtId(o) : null;
  const box = el('span', `lo-art lo-art-${size}`);
  const pic = id ? itemPicture(id, { size }) : null;
  if (pic) box.append(pic);
  return box;
}

/** 소형 장비의 "언제 쓰나" (19 문서 6절): 글보다 먼저 움직이는 그림을 보인다. 가리킨 장비, 없으면 든 장비 */
function gearBox(id: string): HTMLElement {
  const box = el('div', 'lo-gear');
  box.dataset.gear = id;
  const g = GEAR_GUIDE[id];
  if (!g) {
    box.append(el('p', 'lo-note', '장비를 가리키면 언제 쓰는지 움직이는 그림으로 보인다'));
    return box;
  }
  const text = el('div', 'lo-gear-text');
  text.append(el('strong', undefined, findItem(id)?.name ?? id), el('span', `lo-gear-how is-${g.how}`, GEAR_HOW_TEXT[g.how]), el('p', undefined, g.when));
  box.append(sceneCanvas(`gear_${id}`, undefined, { small: true, autoplay: true }), text);
  return box;
}

function optionButton(o: LoadoutOption, size: ArtSize, locked: boolean, cb: LoadoutCallbacks): HTMLButtonElement {
  // 막힌 장비도 초점을 받아 이유와 수치를 볼 수 있게 disabled 대신 aria-disabled 를 쓴다
  const off = !o.equipped && (locked || o.block !== null);
  const b = button('', () => cb.onPick(o), `lo-option${o.equipped ? ' equipped' : ''}${off ? ' blocked' : ''}`);
  b.dataset.option = o.key;
  b.title = optionDetail(o);
  b.setAttribute('aria-pressed', String(o.equipped));
  if (off) b.setAttribute('aria-disabled', 'true');
  const text = el('span', 'lo-text');
  text.append(el('strong', undefined, o.name), el('span', 'lo-option-state', optionState(o)));
  b.append(optionArt(o, size), text);
  return b;
}

/** 총 하나의 카드: 언제 좋은가를 그림과 한 줄로 먼저 보이고, 단계는 안의 단추로 고른다 (19 문서 3절) */
function gunCard(s: SoldierRecord, group: GunGroup, locked: boolean, cb: LoadoutCallbacks): HTMLElement {
  const card = el('div', `lo-gun${group.equipped ? ' equipped' : ''}`);
  card.dataset.gun = group.gun.id;
  const text = el('div', 'lo-gun-text');
  const head = el('div', 'lo-gun-head');
  head.append(el('strong', 'lo-gun-name', group.gun.name));
  if (group.equipped) head.append(el('span', 'ui-tag lo-gun-held', '지금 든 총'));
  const tiers = el('div', 'lo-tiers');
  for (const o of group.options) {
    const off = !o.equipped && (locked || o.block !== null);
    const b = button('', () => cb.onPick(o), `lo-option lo-tier${o.equipped ? ' equipped' : ''}${off ? ' blocked' : ''}`);
    b.dataset.option = o.key;
    b.title = optionDetail(o);
    b.setAttribute('aria-label', `${o.name} — ${optionState(o)}`);
    b.setAttribute('aria-pressed', String(o.equipped));
    if (off) b.setAttribute('aria-disabled', 'true');
    const tier = optionTier(o);
    // 좁은 단추에는 이유의 앞머리만 적는다("연구 필요"). 다 읽는 곳은 초점을 두면 나오는 비교 칸의 머리줄이다
    b.append(el('strong', undefined, tier ? WEAPON_TIER_NAMES[tier] : o.name), el('span', 'lo-option-state', optionState(o).split(/\s*[:·]/)[0]));
    tiers.append(b);
  }
  text.append(head, el('p', 'lo-gun-good', group.gun.good), tiers);
  card.append(gunSceneCanvas(group.gun.scene, { classId: s.classId, tier: s.loadout.weaponTier }), text);
  return card;
}

/**
 * 지금 든 총과 가리킨 총의 다섯 가지 막대. 지금 길이에 표식을 두고 늘어난 몫과 줄어든 몫을 색과 ▲▼로 보인다.
 * 가리킨 것이 없으면(to = null) 지금 총의 막대와 두 줄만 보인다
 */
export function comparePanel(s: SoldierRecord, to: SoldierRecord | null, toName?: string, block?: string | null): HTMLElement {
  const box = el('div', `lo-compare${to ? ' is-preview' : ''}`);
  const shown = findGun(soldierGun(to ?? s));
  const head = el('p', 'lo-compare-head');
  head.append(el('span', 'ui-label', to ? '견주기' : '지금 든 총'));
  if (!to && shown) head.append(el('strong', undefined, shown.name));
  if (to) head.append(el('strong', undefined, toName ?? shown?.name ?? ''));
  if (to && block) head.append(el('span', 'lo-compare-block', block, { title: block }));
  if (to) head.append(el('span', 'lo-compare-key', '┃ 지금  ▲ 늘어남  ▼ 줄어듦'));
  const bars = el('dl', 'lo-traits');
  for (const d of gunTraitDiff(s, to)) {
    const row = el('div', `lo-trait${d.delta ? ` ${d.delta}` : ''}`, undefined, { title: d.help });
    row.dataset.trait = d.id;
    const pct = (v: number): string => `${Math.round(v * 100)}%`;
    const track = el('span', 'lo-bar');
    const fill = el('i', 'lo-bar-fill');
    fill.style.width = pct(Math.min(d.now, d.next));
    track.append(fill);
    if (d.delta) {
      const part = el('i', `lo-bar-diff ${d.delta}`);
      part.style.left = pct(Math.min(d.now, d.next));
      part.style.width = pct(Math.abs(d.next - d.now));
      track.append(part);
    }
    if (to) {
      const mark = el('i', 'lo-bar-mark');
      mark.style.left = pct(d.now);
      track.append(mark);
    }
    const dd = el('dd');
    dd.append(track, el('b', 'lo-trait-delta', d.delta === 'up' ? '▲' : d.delta === 'down' ? '▼' : ''));
    // 막대 길이는 읽어 줄 수 없으므로 보조 기술에는 글로 전한다
    dd.setAttribute('aria-label', `${Math.round(d.next * 100)}%${d.delta ? ` (지금 ${Math.round(d.now * 100)}%, ${d.delta === 'up' ? '늘어남' : '줄어듦'})` : ''}`);
    row.append(el('dt', undefined, d.name), dd);
    bars.append(row);
  }
  const when = el('div', 'lo-when');
  const line = (cls: string, mark: string, label: string, text: string): HTMLElement => {
    const p = el('p', `lo-when-line ${cls}`);
    p.append(el('b', undefined, `${mark} ${label}`), el('span', undefined, text));
    return p;
  };
  if (shown) when.append(line('when-good', '◎', '좋을 때', shown.good), line('when-bad', '△', '아쉬울 때', shown.bad));
  const body = el('div', 'lo-compare-body');
  body.append(bars, when);
  box.append(head, body);
  return box;
}

export function renderLoadout(vm: BaseViewModel, s: SoldierRecord, ui: LoadoutUi, cb: LoadoutCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const view = loadoutOf(vm, s);
  const locked = view.locked !== null;
  const root = el('section', `loadout-window ui-modal slot-${ui.slot}`, undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${s.name} 장비` });

  const head = el('header', 'lo-head');
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) head.append(portrait);
  const who = el('div', 'lo-who');
  const name = el('h2');
  name.append(classBadge(s.classId, s.enhance), s.nickname ? `${s.name} 「${s.nickname}」` : s.name, rankBadge(s.rank));
  const note = statusNote(s, view);
  const line = el('p', 'lo-status');
  line.append(`${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]} · `, el('span', `tone-${note.tone}`, note.text));
  who.append(name, line);
  const nav = el('div', 'lo-nav');
  if (vm.roster.length > 1) nav.append(button('◀ 이전 대원', () => cb.onMove(-1), 'ui-btn lo-prev'), button('다음 대원 ▶', () => cb.onMove(1), 'ui-btn lo-next'));
  nav.append(button('닫기 (Esc)', () => cb.onClose(), 'ui-btn ghost lo-close'));
  head.append(who, nav);

  const person = el('div', 'lo-person');
  const box = el('div', 'lo-figure-box');
  box.append(soldierFigure(s));
  person.append(box, statsPanel(s, null), el('p', 'lo-note', '장비로 정해지는 수치다. 능력과 개량 효과는 작전에서 더해진다.'));

  const slots = el('div', 'lo-slots');
  LOADOUT_SLOTS.forEach((slot, i) => {
    const cur = equippedOption(view, slot);
    const b = button('', () => cb.onSlot(slot), `lo-slot${slot === ui.slot ? ' on' : ''}`);
    b.dataset.loslot = slot;
    b.setAttribute('aria-pressed', String(slot === ui.slot));
    const text = el('span', 'lo-text');
    text.append(el('span', 'ui-label', `${i + 1} ${LOADOUT_SLOT_NAMES[slot]}`), el('strong', undefined, cur?.name ?? '비움'));
    b.append(text, optionArt(cur, slot === 'weapon' ? 'wide' : 'thumb'));
    slots.append(b);
  });
  slots.append(tacticsBlock(s, locked ? {} : { onTargetPriority: cb.onTargetPriority }));
  if (cb.onUnequipAll) {
    const none = view.returnable.length === 0;
    const strip = el('div', 'lo-strip');
    strip.append(
      button('모두 벗겨 창고로', () => cb.onUnequipAll?.(), 'ui-btn lo-unequip', none || locked),
      el('span', 'lo-note', locked ? '출격 중에는 벗길 수 없다' : none ? '벗길 장비 없음 — 모두 기본 지급' : `창고로: ${view.returnable.join(', ')}`),
    );
    slots.append(strip);
  }

  const panel = el('div', 'lo-panel');
  const title = el('div', 'lo-panel-head');
  title.append(el('h3', undefined, LOADOUT_SLOT_NAMES[ui.slot]), el('span', 'lo-note', ui.slot === 'weapon' ? classNote(s) : '고르면 바로 장착하고, 쓰던 장비는 창고로 간다'));
  // 소형 장비처럼 긴 목록은 세 열로 놓아 1366×768 에서 스크롤이 생기지 않게 한다
  const list = el('div', `lo-options${view[ui.slot].length > 12 ? ' many' : ''}`, undefined, { role: 'group', 'aria-label': LOADOUT_SLOT_NAMES[ui.slot] });
  const artSize: ArtSize = ui.slot === 'weapon' ? 'wide' : ui.slot === 'armor' ? 'thumb' : 'icon';
  if (ui.slot === 'weapon') {
    // 주무기는 총마다 한 묶음. 설명 줄 대신 막대와 "좋을 때·아쉬울 때"가 온다
    list.classList.add('guns');
    for (const group of gunGroups(s, view.weapon)) list.append(gunCard(s, group, locked, cb));
    panel.append(title, list, comparePanel(s, null));
  } else {
    for (const o of view[ui.slot]) list.append(optionButton(o, artSize, locked, cb));
    panel.append(title);
    if (ui.slot === 'item') panel.append(gearBox(equippedOption(view, 'item')?.key ?? ''));
    panel.append(list, el('p', 'lo-desc', equippedOption(view, ui.slot)?.desc ?? ''));
  }
  panel.append(el('p', `lo-last${ui.last ? ` tone-${ui.last.tone}` : ''}`, ui.last?.text ?? '', { role: 'status' }));

  const body = el('div', 'lo-body');
  body.append(person, slots, panel);
  root.append(head, body);
  return root;
}

/** 초점을 되찾을 때 쓰는 데이터 속성 */
const FOCUS_ATTRS = ['option', 'loslot', 'target'] as const;

/** 장비 창 오버레이. Esc 닫기, 1~3 칸, 방향키 선택지 이동, PageUp·PageDown 대원 바꾸기 */
export class LoadoutOverlay {
  private readonly root: HTMLDivElement;
  private vm: BaseViewModel | null = null;
  private ui: LoadoutUi = { soldierId: '', slot: 'weapon', last: null };
  /** 메타에 넘긴 변경. 새 뷰 모델이 오면 무엇이 달라졌는지 알린다 */
  private sent: { before: SoldierRecord; label: string } | null = null;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly actions: LoadoutActions,
    private readonly options: BaseRenderOptions = {},
  ) {
    this.root = document.createElement('div');
    this.root.className = 'loadout-overlay hidden';
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    // 선택지에 올리면(마우스·초점) 바꾼 뒤 모습과 수치를 미리 보인다
    // 선택지에서 일어난 일에만 반응한다. 수치 칸은 미리 볼 때마다 새로 그려서, 그 위에 멈춘 마우스가 mouseover 를 되풀이해 미리 보기를 지운다
    // 주무기 카드는 단추 밖(그림·이름)에 올려도 그 총을 미리 보인다
    const onOption = (e: Event): boolean => e.target instanceof HTMLElement && e.target.closest('[data-option], [data-gun]') !== null;
    for (const type of ['mouseover', 'focusin'] as const) this.root.addEventListener(type, (e) => onOption(e) && this.showPreview(e.target));
    for (const type of ['mouseout', 'focusout'] as const) this.root.addEventListener(type, (e) => onOption(e) && this.showPreview((e as MouseEvent | FocusEvent).relatedTarget));
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 열려 있는 대원 ID */
  get soldierId(): string | null {
    return this.visible ? this.ui.soldierId : null;
  }

  open(vm: BaseViewModel, soldierId: string, slot: LoadoutSlot = 'weapon'): void {
    if (!vm.roster.some((s) => s.id === soldierId)) return;
    this.vm = vm;
    this.ui = { soldierId, slot, last: null };
    this.sent = null;
    if (!this.visible) document.addEventListener('keydown', this.onKey, true);
    this.root.classList.remove('hidden');
    this.render();
    this.focus(`[data-loslot="${slot}"]`);
  }

  /** 캠페인이 바뀐 뒤 새 뷰 모델로 다시 그린다 */
  update(vm: BaseViewModel): void {
    if (!this.visible) return;
    this.vm = vm;
    const s = this.soldier();
    if (!s) return this.close();
    const sent = this.sent;
    this.sent = null;
    if (sent && sent.before.id === s.id) this.ui.last = { tone: 'safe', text: `${sent.label} — ${changeText(sent.before, s) || '수치 변화 없음'}` };
    this.render();
  }

  close(): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    this.root.replaceChildren();
    document.removeEventListener('keydown', this.onKey, true);
    this.actions.closed?.(this.ui.soldierId);
  }

  private soldier(): SoldierRecord | undefined {
    return this.vm?.roster.find((s) => s.id === this.ui.soldierId);
  }

  private focus(selector: string): void {
    (this.root.querySelector(selector) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private setUi(patch: Partial<LoadoutUi>): void {
    this.ui = { ...this.ui, ...patch };
    this.render();
  }

  private send(label: string, act: (s: SoldierRecord) => void): void {
    const s = this.soldier();
    if (!s) return;
    this.sent = { before: s, label };
    act(s);
  }

  private pick(o: LoadoutOption): void {
    const s = this.soldier();
    if (!s || !this.vm || o.equipped) return;
    const reason = loadoutOf(this.vm, s).locked ?? o.block;
    if (reason) return this.setUi({ last: { tone: 'risk', text: `${o.name}: 장착할 수 없다 — ${reason}` } });
    this.send(o.key === '' ? '소형 장비를 창고로 돌렸다' : `${o.name} 장착`, () => this.actions.equip(s.id, o.change));
  }

  private move(step: 1 | -1): void {
    const roster = this.vm?.roster ?? [];
    const i = roster.findIndex((s) => s.id === this.ui.soldierId);
    if (i < 0 || roster.length < 2) return;
    const next = roster[(i + step + roster.length) % roster.length];
    this.setUi({ soldierId: next.id, last: null });
    this.actions.moved?.(next.id);
  }

  /** 가리킨 요소에 맞춰 그림과 수치만 바꾼다 (선택지는 다시 그리지 않아 초점과 마우스가 흔들리지 않는다) */
  private showPreview(target: EventTarget | null): void {
    const s = this.soldier();
    const old = this.root.querySelector('.lo-stats');
    if (!s || !old || !this.vm) return;
    const inside = target instanceof HTMLElement && this.root.contains(target) ? target : null;
    const at = inside?.closest<HTMLElement>('[data-option]') ?? null;
    const card = at ? null : (inside?.closest<HTMLElement>('[data-gun]') ?? null);
    const view = loadoutOf(this.vm, s);
    let to: SoldierRecord | null = null;
    let toName: string | undefined;
    let desc = equippedOption(view, this.ui.slot)?.desc ?? '';
    const gear = this.root.querySelector<HTMLElement>('.lo-gear');
    const gearId = at?.dataset.option || (equippedOption(view, 'item')?.key ?? '');
    if (gear && gear.dataset.gear !== gearId) gear.replaceWith(gearBox(gearId));
    const group = card ? gunGroups(s, view.weapon).find((x) => x.gun.id === card.dataset.gun) : undefined;
    const o = at ? view[this.ui.slot].find((x) => x.key === at.dataset.option) : group ? groupOption(s, group) : undefined;
    if (o) {
      desc = optionDetail(o);
      if (!o.equipped) to = previewSoldier(s, o.change);
      toName = o.name;
    }
    old.replaceWith(statsPanel(s, to));
    const compare = this.root.querySelector('.lo-compare');
    if (compare) compare.replaceWith(comparePanel(s, to, toName, o && !o.equipped ? (view.locked ?? o.block) : null));
    for (const g of this.root.querySelectorAll('.lo-gun.pointed')) g.classList.remove('pointed');
    (at?.closest('.lo-gun') ?? card)?.classList.add('pointed');
    const descNode = this.root.querySelector('.lo-desc');
    if (descNode) descNode.textContent = desc;
    const figure = this.root.querySelector<HTMLElement>('.lo-figure');
    if (figure && figure.dataset.figure !== figureKey(to ?? s)) figure.replaceWith(soldierFigure(to ?? s));
  }

  private handleKey(e: KeyboardEvent): void {
    const slot = LOADOUT_SLOTS[Number(e.key) - 1];
    const at = document.activeElement as HTMLElement | null;
    const inside = at !== null && this.root.contains(at) ? at : null;
    if (e.key === 'Escape') this.close();
    else if (e.key === 'PageUp' || e.key === 'PageDown') this.move(e.key === 'PageUp' ? -1 : 1);
    else if (e.key.startsWith('Arrow') && inside?.dataset.option !== undefined) this.arrow(inside, e.key);
    else if (e.key === 'Tab') {
      if (!this.wrapTab(inside, e.shiftKey)) return;
    } else if (slot && !e.ctrlKey && !e.altKey && !e.metaKey) {
      this.setUi({ slot });
      this.focus('.lo-option.equipped');
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** 선택지 사이를 방향키로 옮긴다. 열 수는 첫 줄에 놓인 개수로 센다 */
  private arrow(at: HTMLElement, key: string): void {
    const all = [...this.root.querySelectorAll<HTMLElement>('.lo-option')];
    const cols = all.filter((b) => b.offsetTop === all[0].offsetTop).length;
    const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : key === 'ArrowDown' ? cols : -cols;
    all[all.indexOf(at) + step]?.focus();
  }

  /** 초점이 창 밖(뒤의 기지 화면)으로 나가지 않게 처음과 끝을 잇는다 */
  private wrapTab(at: HTMLElement | null, back: boolean): boolean {
    const all = [...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const edge = back ? all[0] : all[all.length - 1];
    if (at && at !== edge) return false;
    (back ? all[all.length - 1] : all[0])?.focus();
    return true;
  }

  private render(): void {
    const s = this.soldier();
    if (!s || !this.vm) return;
    const at = document.activeElement as HTMLElement | null;
    const inside = at !== null && this.root.contains(at);
    const attr = inside ? FOCUS_ATTRS.find((k) => at.dataset[k] !== undefined) : undefined;
    const back = attr ? `[data-${attr}="${at!.dataset[attr]}"]` : inside ? `.${[...at.classList].join('.')}` : null;
    const a = this.actions;
    this.root.replaceChildren(
      renderLoadout(
        this.vm,
        s,
        this.ui,
        {
          onSlot: (slot) => this.setUi({ slot }),
          onPick: (o) => this.pick(o),
          onTargetPriority: a.targetPriority ? (id, p) => this.send(`표적: ${TARGET_PRIORITIES[p].name}`, () => a.targetPriority?.(id, p)) : undefined,
          onUnequipAll: a.unequipAll ? () => this.send('장비를 모두 창고로 돌렸다', () => a.unequipAll?.(s.id)) : undefined,
          onMove: (step) => this.move(step),
          onClose: () => this.close(),
        },
        this.options,
      ),
    );
    if (!inside) return;
    if (back) this.focus(back);
    // 누른 버튼이 사라지거나 꺼졌으면(모두 벗기기 등) 지금 칸으로 돌려 키보드 조작이 끊기지 않게 한다
    if (!this.root.contains(document.activeElement)) this.focus('.lo-slot.on');
  }
}
