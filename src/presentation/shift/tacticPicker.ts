// 전술 고르기 창 (뱀서 전환, 19 문서 5.1절). 예전 레벨업 창(ui.ts)의 자리와 멈춤·입력 보호를 그대로 쓰고 안쪽만 바꾼다.
// 카드: 종류 이름표(지원 화기 = 주황·모난 틀, 강화 = 파랑·둥근 틀), 움직이는 그림, 이름, 지금 단계 → 다음 단계, 바뀌는 점 한 줄,
// 그리고 진화의 짝을 그림으로 [지원 화기 + 강화 → 진화]. 이번에 진화하면 금색 틀에 진화 이름과 달라지는 점을 크게 적는다.
// 창 아래에는 지금 가진 지원 화기 6칸과 강화 6칸을 빈칸까지 보인다.
// 분대로 나간 작전이면 누적 레벨의 혜택이 보인다 (18 문서 3절): 준비된 전술, 짝 전술, 작전 변경(다시 뽑기).
import './shift.css';
import { squadPerks } from '../../content/squadLevels';
import { findSquadEmblem } from '../../content/squads';
import { COMBOS, combosOf, KIND_NAMES, SHIFT, TACTIC_IDS, TACTIC_MAX_RANK, TACTIC_SLOTS, TACTICS, tacticKind, type BoostId, type ComboId, type SupportId, type TacticId, type TacticKind } from '../../content/survivorShift';
import { completesCombo } from '../../simulation/shift';
import type { RunState } from '../../simulation/state';
import { squadEmblem } from '../squads/emblem';
import { visualSettings } from '../visualSettings';
import { comboIcon, TACTIC_ART, tacticIcon } from './tacticArt';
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

/** 진화 한 줄: 지원 화기 + 짝 강화 → 진화. now = 이 카드를 고르면 진화한다, done = 이미 진화했다, wait = 아직 모자라다 */
export interface EvoRow {
  combo: ComboId;
  weapon: SupportId;
  boost: BoostId;
  state: 'now' | 'done' | 'wait';
}

/** 이 전술이 드는 진화. 강화 하나가 둘에 들면 이번에 진화하는 것, 가진 지원 화기의 것(단계가 높은 순)을 먼저 놓는다 */
export function evoRows(tactics: Record<TacticId, number>, id: TacticId): EvoRow[] {
  const rows = combosOf(id).map((combo): EvoRow => {
    const [weapon, boost] = COMBOS[combo].pair;
    const after = (o: TacticId): number => tactics[o] + (o === id ? 1 : 0);
    const state = tactics[weapon] >= TACTIC_MAX_RANK && tactics[boost] >= SHIFT.boostRank ? 'done' : after(weapon) >= TACTIC_MAX_RANK && after(boost) >= SHIFT.boostRank ? 'now' : 'wait';
    return { combo, weapon, boost, state };
  });
  const order = { now: 0, wait: 1, done: 2 };
  return rows.sort((x, y) => order[x.state] - order[y.state] || tactics[y.weapon] - tactics[x.weapon]);
}

/** 카드의 진화 안내 한 줄 (그림 옆의 설명과 읽어 주는 이름에 쓴다): 이번에 진화하면 달라지는 점, 아니면 짝의 이름. 진화에 들지 않는 전술은 null */
export function comboHint(tactics: Record<TacticId, number>, id: TacticId): { text: string; done: boolean } | null {
  const [row] = evoRows(tactics, id);
  if (!row) return null;
  const c = COMBOS[row.combo];
  if (row.state !== 'wait') return { text: `${row.state === 'now' ? '진화' : '진화함'}: ${c.name} — ${c.line}`, done: true };
  const other = c.pair.find((o) => o !== id)!;
  const need = tacticKind(id) === 'support' ? `${TACTIC_MAX_RANK}단계 + ${TACTICS[other].name}` : `${TACTICS[other].name} ${TACTIC_MAX_RANK}단계`;
  return { text: `짝: ${need} → 진화 ‘${c.name}’`, done: false };
}

/** 단계 칸: 가진 만큼 켜지고, 이 카드를 고르면 켜질 칸은 희다 */
function pips(need: number, rank: number, next = rank): HTMLElement {
  const row = el('span', 'shift-pips');
  for (let i = 0; i < need; i++) row.append(el('i', i < rank ? 'on' : i < next ? 'next' : undefined));
  return row;
}

/** 진화의 재료 하나: 그림과 필요한 단계 칸. 가진 것은 밝고 없는 것은 흐리다 (점선 테두리) */
function evoPart(tactics: Record<TacticId, number>, id: TacticId, need: number, picked: TacticId): HTMLElement {
  const next = Math.min(TACTIC_MAX_RANK, tactics[id] + (id === picked ? 1 : 0));
  const part = el('span', `shift-part ${tacticKind(id)}${next > 0 ? '' : ' lack'}`);
  part.append(tacticIcon(id), pips(need, Math.min(need, tactics[id]), Math.min(need, next)));
  return part;
}

/** 진화의 짝을 그림으로: [지원 화기] + [강화] → [진화] 이름 */
function evoLine(tactics: Record<TacticId, number>, row: EvoRow, picked: TacticId): HTMLElement {
  const line = el('span', `shift-evo ${row.state}`);
  const out = el('span', 'shift-part evo');
  out.append(comboIcon(row.combo));
  const name = el('span', 'shift-evo-name');
  name.append(el('b', undefined, COMBOS[row.combo].name), el('small', undefined, row.state === 'now' ? '이번에 진화' : row.state === 'done' ? '진화함' : '진화'));
  line.append(evoPart(tactics, row.weapon, TACTIC_MAX_RANK, picked), el('i', 'shift-op plus'), evoPart(tactics, row.boost, SHIFT.boostRank, picked), el('i', 'shift-op arrow'), out, name);
  line.title = `${TACTICS[row.weapon].name} ${TACTIC_MAX_RANK}단계 + ${TACTICS[row.boost].name} → ${COMBOS[row.combo].name}: ${COMBOS[row.combo].line}`;
  return line;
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
  /** 지금 가진 것: 지원 화기 6칸과 강화 6칸 */
  private readonly owned = el('div', 'shift-owned');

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
    const foot = el('div', 'shift-foot');
    foot.append(this.owned, this.reroll);
    this.root.append(this.title, this.squad, this.cards, foot, keys);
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
    this.owned.replaceChildren(this.ownedRow(s, 'support'), this.ownedRow(s, 'boost'));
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

  /** 지금 가진 것 한 줄: 종류 이름과 가진 수, 칸마다 그림과 단계. 진화한 지원 화기는 금색 테와 진화 그림. 빈칸도 보인다 */
  private ownedRow(shift: NonNullable<RunState['shift']>, kind: TacticKind): HTMLElement {
    const have = TACTIC_IDS.filter((id) => tacticKind(id) === kind && shift.tactics[id] > 0);
    const row = el('div', `shift-own-row ${kind}`);
    row.setAttribute('role', 'group');
    const names: string[] = [];
    row.append(el('em', 'shift-kind', KIND_NAMES[kind]), el('small', undefined, `${have.length}/${TACTIC_SLOTS}`));
    for (let i = 0; i < Math.max(TACTIC_SLOTS, have.length); i++) {
      const id = have[i];
      const cell = el('span', `shift-own ${kind}${id ? '' : ' empty'}`);
      if (id) {
        const combo = shift.combos.find((c) => COMBOS[c].pair[0] === id);
        cell.classList.toggle('combo', !!combo);
        cell.append(combo ? comboIcon(combo) : tacticIcon(id), pips(TACTIC_MAX_RANK, shift.tactics[id]));
        cell.title = combo ? `${COMBOS[combo].name} (${TACTICS[id].name} 진화)` : `${TACTICS[id].name} ${shift.tactics[id]}단계`;
        names.push(cell.title);
      }
      row.append(cell);
    }
    row.setAttribute('aria-label', `가진 ${KIND_NAMES[kind]} ${have.length}/${TACTIC_SLOTS}${names.length > 0 ? `: ${names.join(', ')}` : ''}`);
    return row;
  }

  private card(id: TacticId, shift: NonNullable<RunState['shift']>, index: number): HTMLButtonElement {
    const tactics = shift.tactics;
    const rank = tactics[id];
    const next = Math.min(TACTIC_MAX_RANK, rank + 1);
    const kind = tacticKind(id);
    const rows = evoRows(tactics, id);
    // 이번에 진화하는가는 규칙(shift.ts)에 묻는다
    const evolving = completesCombo(shift, id) ? rows.filter((r) => r.state === 'now') : [];
    const b = el('button', `shift-card ${kind}${evolving.length > 0 ? ' evolve' : ''}`);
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
    const stepText = rank === 0 ? `새 ${KIND_NAMES[kind]}` : `${rank}단계 → ${next}단계`;
    step.append(el('em', undefined, stepText));
    const desc = TACTICS[id].ranks[next - 1];
    b.append(el('span', 'shift-kind', KIND_NAMES[kind]), pic, name, step, el('span', 'shift-desc', desc));
    if (evolving.length > 0) {
      // 이번에 진화한다: 진화 이름과 달라지는 점을 크게
      const banner = el('span', 'shift-evolve');
      banner.append(el('em', undefined, '진화'), el('b', undefined, evolving.map((r) => COMBOS[r.combo].name).join(' · ')), el('span', undefined, COMBOS[evolving[0].combo].line));
      b.append(banner);
    }
    const evos = el('span', 'shift-combo');
    evos.append(...rows.map((r) => evoLine(tactics, r, id)));
    b.append(evos);
    // 누적 레벨의 혜택으로 나온 카드와 분대가 들고 시작한 전술에는 분대 색 꼬리표
    const tag = id === shift.partner ? '짝 전술' : id === shift.innate ? '준비된 전술' : '';
    if (tag) {
      b.classList.add('perk');
      b.append(el('span', 'shift-tag', tag));
    }
    const hint = comboHint(tactics, id);
    b.setAttribute('aria-label', [`${index + 1}번 ${KIND_NAMES[kind]} ${TACTICS[id].name}`, stepText, desc, ...(hint ? [hint.text] : []), ...(tag ? [tag] : [])].join('. '));
    b.addEventListener('click', () => this.choose(index));
    return b;
  }

  private draw(now: number, start: number): void {
    const still = visualSettings().reduceMotion;
    for (const s of this.scenes) drawTacticScene(s.ctx, TACTIC_ART[s.id].scene, s.rank, still ? STILL_AT : (now - start) / 1000);
    if (!still) this.raf = requestAnimationFrame((t) => this.draw(t, start));
  }
}
