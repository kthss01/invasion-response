// 전술 고르기 창 (뱀서 전환). 예전 레벨업 창(ui.ts)의 자리와 멈춤·입력 보호를 그대로 쓰고 안쪽만 바꾼다.
// 그림이 먼저 보이고, 그 아래에 이름, 지금 단계 → 다음 단계, 바뀌는 점 한 줄을 적는다.
import './shift.css';
import { COMBOS, combosOf, SHIFT, TACTICS, TACTIC_MAX_RANK, type TacticId } from '../../content/survivorShift';
import type { RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import { TACTIC_ART } from './tacticArt';
import { drawTacticScene, SCENE_H, SCENE_W } from './tacticScenes';

/** 창이 뜬 뒤 고르기를 받지 않는 시간 (초) [잠정]. 싸우며 누르던 숫자 키와 클릭이 카드를 고르지 않게 한다 */
export const PICK_GUARD_SEC = 0.6;

/** 움직임 줄이기에서 멈춰 두는 순간: 모든 장면에서 효과가 보이는 때 */
const STILL_AT = 0.9;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 카드 아래의 조합 안내: 이번에 켜지는 조합, 아니면 가진 짝, 아니면 짝의 이름. 짝이 없는 전술은 null */
export function comboHint(tactics: Record<TacticId, number>, id: TacticId): { text: string; done: boolean } | null {
  const next = Math.min(TACTIC_MAX_RANK, tactics[id] + 1);
  const [c] = combosOf(id);
  if (!c) return null;
  const other = COMBOS[c].pair.find((o) => o !== id)!;
  const need = SHIFT.comboRank;
  if (next >= need && tactics[other] >= need) return { text: `${tactics[id] >= need ? '켜진 조합' : '조합 완성'}: ${COMBOS[c].name} — ${COMBOS[c].line}`, done: true };
  return { text: `짝: ${TACTICS[other].name}${tactics[other] > 0 ? ` (${tactics[other]}단계)` : ''}. 둘 다 ${need}단계면 조합 ‘${COMBOS[c].name}’`, done: false };
}

export class TacticPicker {
  readonly root = el('div', 'shift-pick');
  private title = el('h2');
  private cards = el('div', 'shift-cards');
  private scenes: { ctx: CanvasRenderingContext2D; id: TacticId; rank: number }[] = [];
  private raf = 0;
  /** 작전 변경: 남은 횟수가 있을 때만 보인다 */
  private readonly reroll = el('button', 'shift-reroll');

  constructor(
    private readonly choose: (index: number) => void,
    reroll: () => void,
  ) {
    this.root.tabIndex = -1;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', '전술 고르기');
    const keys = el('p', 'shift-keys');
    keys.append(el('kbd', undefined, '1'), el('kbd', undefined, '2'), el('kbd', undefined, '3'), ' 또는 클릭으로 하나를 고른다. 이번 전투에만 적용된다.');
    this.reroll.type = 'button';
    this.reroll.addEventListener('click', reroll);
    this.root.append(this.title, this.cards, this.reroll, keys);
  }

  open(state: RunState): void {
    const s = state.shift;
    if (!s) return;
    this.title.textContent = `분대 레벨 ${s.level} · 전술 고르기`;
    this.reroll.classList.toggle('hidden', s.rerolls <= 0);
    this.reroll.replaceChildren(el('kbd', undefined, 'T'), ` 작전 변경: 후보 다시 뽑기 (${s.rerolls}회 남음)`);
    this.root.style.setProperty('--guard', `${PICK_GUARD_SEC}s`);
    this.scenes = [];
    this.cards.replaceChildren(...s.choices.map((id, i) => this.card(id, s.tactics, i)));
    // 첫 카드에 초점을 두지 않는다: 누르고 있던 스페이스·엔터가 바로 고르지 않게
    this.root.focus({ preventScroll: true });
    cancelAnimationFrame(this.raf);
    this.draw(performance.now(), performance.now());
  }

  close(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.scenes = [];
  }

  private card(id: TacticId, tactics: Record<TacticId, number>, index: number): HTMLButtonElement {
    const rank = tactics[id];
    const next = Math.min(TACTIC_MAX_RANK, rank + 1);
    const b = el('button', 'shift-card');
    b.type = 'button';
    b.dataset.tactic = id;
    b.dataset.sfx = 'none'; // 고른 소리(card_select)는 런 쪽에서 낸다. 클릭음까지 겹치지 않게
    const pic = el('canvas');
    pic.width = SCENE_W;
    pic.height = SCENE_H;
    pic.setAttribute('aria-hidden', 'true');
    this.scenes.push({ ctx: pic.getContext('2d')!, id, rank: next });
    const name = el('span', 'shift-name');
    name.append(el('kbd', undefined, String(index + 1)), el('b', undefined, TACTICS[id].name));
    const step = el('span', 'shift-step');
    for (let i = 0; i < TACTIC_MAX_RANK; i++) step.append(el('i', i < rank ? 'on' : i < next ? 'next' : undefined));
    step.append(el('em', undefined, rank === 0 ? '새 전술' : `${rank}단계 → ${next}단계`));
    const hint = comboHint(tactics, id);
    b.append(pic, name, step, el('span', 'shift-desc', TACTICS[id].ranks[next - 1]), el('span', `shift-combo${hint?.done ? ' done' : ''}`, hint?.text ?? ''));
    b.addEventListener('click', () => this.choose(index));
    return b;
  }

  private draw(now: number, start: number): void {
    const still = visualSettings().reduceMotion;
    for (const s of this.scenes) drawTacticScene(s.ctx, TACTIC_ART[s.id].scene, s.rank, still ? STILL_AT : (now - start) / 1000);
    if (!still) this.raf = requestAnimationFrame((t) => this.draw(t, start));
  }
}
