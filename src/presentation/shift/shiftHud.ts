// 분대 레벨 표시 (뱀서 전환): 왼쪽 위 HP·전리품 상자 바로 아래. 레벨, 다음 레벨까지의 막대, 가진 전술.
// 대원의 계급과 헷갈리지 않게 늘 "분대 레벨"로 적는다. 값이 바뀔 때만 DOM 을 고친다.
import './shift.css';
import { COMBOS, TACTICS, TACTIC_IDS, TACTIC_MAX_RANK, type TacticId } from '../../content/survivorShift';
import type { RunState } from '../../simulation/state';
import { surrounded } from '../../simulation/shiftHorde';
import { tacticIcon } from './tacticArt';
import { takeTacticFired } from './tacticPulse';

const FLASH_MS = 700;
/** 전술이 일한 순간 칸이 밝아지는 시간과, 한 칸이 다시 밝아지기까지의 간격(ms). 화염 고리처럼 쉬지 않고 도는 전술이 늘 켜져 있지 않게 한다 */
const PULSE_MS = 300;
const PULSE_GAP_MS = 1000;

export class ShiftHud {
  readonly root = document.createElement('div');
  private level = document.createElement('b');
  private fill = document.createElement('i');
  private bar = document.createElement('div');
  private list = document.createElement('div');
  private warn = document.createElement('span');
  private slots = new Map<TacticId, { root: HTMLElement; pips: HTMLElement[]; rank: number; pulsedAt: number }>();
  private shown = { level: 0, width: -1, tactics: '' };

  constructor() {
    this.root.className = 'shift-hud hidden';
    const head = document.createElement('div');
    head.className = 'shift-head';
    const name = document.createElement('span');
    name.textContent = '분대 레벨';
    this.bar.className = 'shift-bar';
    this.bar.setAttribute('role', 'progressbar');
    this.bar.setAttribute('aria-label', '다음 분대 레벨까지');
    this.bar.append(this.fill);
    head.append(name, this.level, this.bar);
    this.list.className = 'shift-tactics';
    this.warn.className = 'shift-warn hidden';
    this.warn.textContent = '포위됨! 움직여라';
    head.append(this.warn); // 줄을 늘리면 미니맵을 덮으므로, 켜진 동안 막대 자리에 보인다
    this.root.append(head, this.list);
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
    // 전술이 일한 순간 그 칸이 잠깐 밝아진다 (검토 C10). 배경색만 움직인다
    const now = performance.now();
    for (const id of takeTacticFired()) {
      const slot = this.slots.get(id);
      if (!slot || now - slot.pulsedAt < PULSE_GAP_MS) continue;
      slot.pulsedAt = now;
      slot.root.animate([{ backgroundColor: '#4f8fd6', offset: 0 }], { duration: PULSE_MS, easing: 'ease-out' });
    }
    const key = TACTIC_IDS.map((id) => s.tactics[id]).join('') + s.combos.join() + (s.innate ?? '');
    if (key === this.shown.tactics) return;
    this.shown.tactics = key;
    for (const id of TACTIC_IDS) this.setSlot(id, s.tactics[id]);
    // 켜진 조합: 두 전술의 테두리를 호박색으로 바꾸고 이름을 설명에 넣는다
    for (const [id, slot] of this.slots) {
      const names = s.combos.filter((c) => COMBOS[c].pair.includes(id)).map((c) => `조합 ${COMBOS[c].name}: ${COMBOS[c].line}`);
      slot.root.classList.toggle('combo', names.length > 0);
      // 분대가 들고 시작한 전술 (누적 레벨 2부터): 분대 색 밑줄
      slot.root.classList.toggle('innate', id === s.innate);
      slot.root.title = [`${TACTICS[id].name} ${slot.rank}단계`, ...(id === s.innate ? ['준비된 전술: 분대가 들고 시작했다'] : []), ...names].join('\n');
      slot.root.setAttribute('aria-label', slot.root.title);
    }
    this.list.classList.toggle('hidden', this.slots.size === 0);
  }

  private setSlot(id: TacticId, rank: number): void {
    let slot = this.slots.get(id);
    if (rank <= 0) {
      slot?.root.remove();
      this.slots.delete(id);
      return;
    }
    if (!slot) {
      const root = document.createElement('span');
      root.className = 'shift-slot';
      root.dataset.tactic = id;
      const pips = document.createElement('span');
      pips.className = 'shift-pips';
      const marks = Array.from({ length: TACTIC_MAX_RANK }, () => document.createElement('i'));
      pips.append(...marks);
      root.append(tacticIcon(id), pips);
      this.list.append(root); // 고른 순서대로 놓인다
      slot = { root, pips: marks, rank: 0, pulsedAt: 0 };
      this.slots.set(id, slot);
    }
    if (slot.rank === rank) return;
    slot.rank = rank;
    // 전술을 얻거나 단계가 오른 순간: 칸이 희게 번쩍인다
    slot.root.animate([{ backgroundColor: '#ffffff', outline: '3px solid #ffffff' }, { backgroundColor: '#4f8fd6', outline: '0px solid #ffffff', offset: 0.6 }, { outline: '0px solid #ffffff' }], { duration: 700, easing: 'ease-out' });
    slot.pips.forEach((p, i) => p.classList.toggle('on', i < rank));
  }
}
