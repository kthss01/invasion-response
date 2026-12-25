// 전술 고르기 창 (뱀서 전환). 예전 레벨업 창(ui.ts)의 자리와 멈춤·입력 보호를 그대로 쓰고 안쪽만 바꾼다.
// 그림이 먼저 보이고, 그 아래에 이름, 지금 단계 → 다음 단계, 바뀌는 점 한 줄을 적는다.
// 분대로 나간 작전이면 누적 레벨의 혜택이 보인다 (18 문서 3절): 준비된 전술, 짝 전술, 작전 변경(다시 뽑기).
import './shift.css';
import { squadPerks } from '../../content/squadLevels';
import { findSquadEmblem } from '../../content/squads';
import { COMBOS, combosOf, SHIFT, TACTICS, TACTIC_MAX_RANK, type TacticId } from '../../content/survivorShift';
import type { RunState } from '../../simulation/state';
import { squadEmblem } from '../squads/emblem';
import { visualSettings } from '../visualSettings';
import { TACTIC_ART, tacticIcon } from './tacticArt';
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

/** 분대 줄의 혜택 하나: 이름, 전술 그림과 이름, 덧붙이는 말 */
function perk(label: string, id: TacticId, note: string): HTMLElement {
  const p = el('span', 'shift-perk');
  p.append(el('em', undefined, label), tacticIcon(id), el('b', undefined, TACTICS[id].name), el('small', undefined, note));
  return p;
}

export class TacticPicker {
  readonly root = el('div', 'shift-pick');
  private title = el('h2');
  /** 분대와 누적 레벨의 혜택 줄 (분대로 나간 작전에서만) */
  private squad = el('div', 'shift-squad hidden');
  /** 지금 열려 있는 고르기의 분대 레벨과 남은 다시 뽑기. 같은 고르기에서 횟수가 줄었으면 다시 뽑은 것이다 */
  private shown: { level: number; rerolls: number } | null = null;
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
    this.root.append(this.title, this.squad, this.cards, this.reroll, keys);
  }

  open(state: RunState): void {
    const s = state.shift;
    if (!s) return;
    this.title.textContent = `분대 레벨 ${s.level} · 전술 고르기`;
    const plan = state.launch.squadPlan;
    const emblem = findSquadEmblem(plan?.emblem);
    this.root.style.setProperty('--squad', emblem?.color ?? 'var(--c-ally)');
    this.root.style.setProperty('--guard', `${PICK_GUARD_SEC}s`);
    const again = this.shown !== null && this.shown.level === s.level && s.rerolls < this.shown.rerolls;
    const redrawn = again && !visualSettings().reduceMotion;
    this.shown = { level: s.level, rerolls: s.rerolls };
    // 분대 줄: 표식, 이름, 누적 레벨과 이 고르기에 걸린 혜택
    this.squad.classList.toggle('hidden', !plan);
    if (plan) {
      const perks: HTMLElement[] = [];
      if (s.innate) perks.push(perk('준비된 전술', s.innate, `${s.tactics[s.innate]}단계`));
      if (s.partner) perks.push(perk('짝 전술', s.partner, '이번 후보에 나온다'));
      this.squad.replaceChildren(...(emblem ? [squadEmblem(emblem.id)] : []), el('b', undefined, plan.name), el('span', 'shift-squad-level', `누적 Lv ${plan.level}`), ...perks);
    }
    // 작전 변경: 누적 레벨 5부터의 혜택. 남은 횟수를 칸으로 보인다
    const max = Math.max(s.rerolls, plan ? squadPerks(plan.level).rerolls : 0);
    // 방금 마지막 횟수를 썼으면 자리는 남겨 창이 들썩이지 않게 한다
    this.reroll.classList.toggle('hidden', s.rerolls <= 0 && !again);
    this.reroll.classList.toggle('spent', s.rerolls <= 0 && again);
    const left = el('span', 'shift-reroll-left');
    for (let i = 0; i < max; i++) left.append(el('i', i < s.rerolls ? 'on' : undefined));
    left.append(el('em', undefined, `${s.rerolls}회 남음`));
    const words = el('span', 'shift-reroll-words');
    words.append(el('b', undefined, '작전 변경'), el('small', undefined, plan ? '후보 셋을 다시 뽑는다 · 누적 레벨 혜택' : '후보 셋을 다시 뽑는다'));
    this.reroll.replaceChildren(...(emblem ? [squadEmblem(emblem.id)] : []), words, left, el('kbd', undefined, 'T'));
    this.scenes = [];
    this.cards.replaceChildren(...s.choices.map((id, i) => this.card(id, s, i)));
    if (redrawn) {
      // 다시 뽑은 순간: 카드가 차례로 뒤집혀 나온다
      [...this.cards.children].forEach((c, i) => c.animate([{ transform: 'rotateY(90deg)', borderTopColor: '#ffffff' }, { transform: 'rotateY(0deg)' }], { duration: 240, delay: i * 70, easing: 'ease-out', fill: 'backwards' }));
    }
    // 첫 카드에 초점을 두지 않는다: 누르고 있던 스페이스·엔터가 바로 고르지 않게
    this.root.focus({ preventScroll: true });
    cancelAnimationFrame(this.raf);
    this.draw(performance.now(), performance.now());
  }

  close(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.scenes = [];
    this.shown = null;
  }

  private card(id: TacticId, shift: NonNullable<RunState['shift']>, index: number): HTMLButtonElement {
    const tactics = shift.tactics;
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
    // 누적 레벨의 혜택으로 나온 카드와 분대가 들고 시작한 전술에는 분대 색 꼬리표
    const tag = id === shift.partner ? '짝 전술' : id === shift.innate ? '준비된 전술' : '';
    if (tag) {
      b.classList.add('perk');
      b.append(el('span', 'shift-tag', tag));
    }
    b.addEventListener('click', () => this.choose(index));
    return b;
  }

  private draw(now: number, start: number): void {
    const still = visualSettings().reduceMotion;
    for (const s of this.scenes) drawTacticScene(s.ctx, TACTIC_ART[s.id].scene, s.rank, still ? STILL_AT : (now - start) / 1000);
    if (!still) this.raf = requestAnimationFrame((t) => this.draw(t, start));
  }
}
