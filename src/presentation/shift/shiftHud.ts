// 분대 레벨 표시 (뱀서 전환): 왼쪽 위 HP·전리품 상자 바로 아래. 왼쪽에 레벨, 오른쪽에 다음 레벨까지의 막대와 가진 전술 두 줄(지원 화기 6칸, 강화 6칸).
// 대원의 계급과 헷갈리지 않게 늘 "분대 레벨"로 적는다. 값이 바뀔 때만 DOM 을 고친다.
// 칸의 높이는 늘 같다 (빈칸도 보인다): 테스트 모드의 미니맵이 바로 아래에 있어 줄이 늘면 덮는다.
import './shift.css';
import { COMBOS, KIND_NAMES, TACTICS, TACTIC_IDS, TACTIC_MAX_RANK, TACTIC_SLOTS, tacticKind, type ComboId, type TacticId, type TacticKind } from '../../content/survivorShift';
import type { RunState } from '../../simulation/state';
import { surrounded } from '../../simulation/shiftHorde';
import { comboIcon, tacticIcon } from './tacticArt';
import { takeTacticFired } from './tacticPulse';

const FLASH_MS = 700;
/** 전술이 일한 순간 칸이 밝아지는 시간과, 한 칸이 다시 밝아지기까지의 간격(ms). 드론처럼 쉬지 않고 쏘는 전술이 늘 켜져 있지 않게 한다 */
const PULSE_MS = 300;
const PULSE_GAP_MS = 1000;
const KINDS: readonly TacticKind[] = ['support', 'boost'];

interface Slot {
  root: HTMLElement;
  icon: HTMLCanvasElement;
  pips: HTMLElement[];
  rank: number;
  combo: ComboId | null;
  pulsedAt: number;
}

function node(tag: string, className: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export class ShiftHud {
  readonly root = node('div', 'shift-hud hidden');
  private level = document.createElement('b');
  private fill = document.createElement('i');
  private bar = node('div', 'shift-bar');
  private warn = node('span', 'shift-warn hidden', '포위됨! 움직여라');
  /** 탄약 상자를 주운 뒤: 장전하지 않는 남은 시간 */
  private ammo = node('span', 'shift-ammo hidden');
  private rows: Record<TacticKind, HTMLElement> = { support: node('div', 'shift-row support'), boost: node('div', 'shift-row boost') };
  private slots = new Map<TacticId, Slot>();
  private shown = { level: 0, width: -1, tactics: '', ammo: 0 };

  constructor() {
    const head = node('div', 'shift-head');
    head.append(node('span', '', '분대 레벨'), this.level);
    this.bar.setAttribute('role', 'progressbar');
    this.bar.setAttribute('aria-label', '다음 분대 레벨까지');
    this.bar.append(this.fill);
    const top = node('div', 'shift-top');
    top.append(this.bar, this.warn, this.ammo); // 줄을 늘리면 미니맵을 덮으므로, 포위 알림은 켜진 동안 막대 자리에 보인다
    const list = node('div', 'shift-tactics');
    for (const kind of KINDS) {
      this.rows[kind].setAttribute('role', 'group');
      this.rows[kind].setAttribute('aria-label', KIND_NAMES[kind]);
      const mark = node('i', 'shift-mark');
      mark.title = KIND_NAMES[kind];
      this.rows[kind].append(mark);
      this.pad(kind);
    }
    list.append(this.rows.support, this.rows.boost);
    const body = node('div', 'shift-body');
    body.append(top, list);
    this.root.append(head, body);
  }

  update(state: RunState): void {
    const s = state.shift;
    if (this.root.classList.contains('hidden') === !!s) this.root.classList.toggle('hidden', !s);
    if (!s) {
      this.shown.level = 0;
      return;
    }
    const warn = surrounded(state);
    if (this.warn.classList.contains('hidden') === warn) {
      this.warn.classList.toggle('hidden', !warn);
      this.bar.classList.toggle('hidden', warn);
    }
    if (s.level !== this.shown.level) {
      const up = this.shown.level > 0 && s.level > this.shown.level;
      this.shown.level = s.level;
      this.level.textContent = String(s.level);
      if (up) {
        this.root.classList.add('up');
        setTimeout(() => this.root.classList.remove('up'), FLASH_MS);
      }
    }
    const width = Math.round(Math.min(1, s.xp / Math.max(1, s.xpNext)) * 200) / 2;
    if (width !== this.shown.width) {
      this.shown.width = width;
      this.fill.style.width = `${width}%`;
      this.bar.setAttribute('aria-valuenow', String(Math.round(width)));
    }
    // 탄약 상자: 장전하지 않는 동안 남은 초를 작게 보인다
    const ammo = Math.max(0, Math.ceil(s.supply.freeAmmo));
    if (ammo !== this.shown.ammo) {
      this.shown.ammo = ammo;
      this.ammo.classList.toggle('hidden', ammo <= 0);
      this.ammo.textContent = `장전 없음 ${ammo}초`;
    }
    // 전술이 일한 순간 그 칸이 잠깐 밝아진다 (검토 C10). 배경색만 움직인다
    const now = performance.now();
    for (const id of takeTacticFired()) {
      const slot = this.slots.get(id);
      if (!slot || now - slot.pulsedAt < PULSE_GAP_MS) continue;
      slot.pulsedAt = now;
      slot.root.animate([{ backgroundColor: slot.combo ? '#b8902a' : '#c06a24', offset: 0 }], { duration: PULSE_MS, easing: 'ease-out' });
    }
    const key = TACTIC_IDS.map((id) => s.tactics[id]).join('') + s.combos.join() + (s.innate ?? '');
    if (key === this.shown.tactics) return;
    this.shown.tactics = key;
    for (const id of TACTIC_IDS) this.setSlot(id, s.tactics[id]);
    for (const kind of KINDS) this.pad(kind);
    for (const [id, slot] of this.slots) {
      // 진화한 지원 화기: 금색 테와 진화 그림, 이름도 진화의 것
      const combo = s.combos.find((c) => COMBOS[c].pair[0] === id) ?? null;
      if (combo !== slot.combo) {
        slot.combo = combo;
        const icon = combo ? comboIcon(combo) : tacticIcon(id);
        slot.icon.replaceWith(icon);
        slot.icon = icon;
        slot.root.classList.toggle('combo', !!combo);
      }
      // 분대가 들고 시작한 전술 (누적 레벨 2부터): 분대 색 밑줄
      slot.root.classList.toggle('innate', id === s.innate);
      const name = combo ? `진화 ${COMBOS[combo].name} (${TACTICS[id].name}): ${COMBOS[combo].line}` : `${KIND_NAMES[tacticKind(id)]} ${TACTICS[id].name} ${slot.rank}단계`;
      slot.root.title = [name, ...(id === s.innate ? ['준비된 전술: 분대가 들고 시작했다'] : [])].join('\n');
      slot.root.setAttribute('aria-label', slot.root.title);
    }
  }

  /** 빈칸을 맞춘다: 종류마다 TACTIC_SLOTS 칸이 늘 보인다 */
  private pad(kind: TacticKind): void {
    const row = this.rows[kind];
    const want = Math.max(0, TACTIC_SLOTS - row.querySelectorAll('.shift-slot').length);
    const empty = row.querySelectorAll('.shift-empty');
    for (let i = empty.length; i > want; i--) empty[i - 1].remove();
    for (let i = empty.length; i < want; i++) row.append(node('span', 'shift-empty'));
  }

  private setSlot(id: TacticId, rank: number): void {
    let slot = this.slots.get(id);
    if (rank <= 0) {
      slot?.root.remove();
      this.slots.delete(id);
      return;
    }
    if (!slot) {
      const kind = tacticKind(id);
      const root = node('span', `shift-slot ${kind}`);
      root.dataset.tactic = id;
      const pips = node('span', 'shift-pips');
      const marks = Array.from({ length: TACTIC_MAX_RANK }, () => document.createElement('i'));
      pips.append(...marks);
      const icon = tacticIcon(id);
      root.append(icon, pips);
      // 고른 순서대로, 빈칸 앞에 놓인다
      this.rows[kind].insertBefore(root, this.rows[kind].querySelector('.shift-empty'));
      slot = { root, icon, pips: marks, rank: 0, combo: null, pulsedAt: 0 };
      this.slots.set(id, slot);
    }
    if (slot.rank === rank) return;
    slot.rank = rank;
    // 전술을 얻거나 단계가 오른 순간: 칸이 희게 번쩍인다
    slot.root.animate([{ backgroundColor: '#ffffff', outline: '3px solid #ffffff' }, { backgroundColor: '#4f8fd6', outline: '0px solid #ffffff', offset: 0.6 }, { outline: '0px solid #ffffff' }], { duration: 700, easing: 'ease-out' });
    slot.pips.forEach((p, i) => p.classList.toggle('on', i < rank));
  }
}
