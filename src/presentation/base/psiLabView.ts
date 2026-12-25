// 감응 시험실 칸 (강화 병사 09 6절, 18 문서 6절): 시험관 세 자리에 대원을 넣어 시험하고, 감응병의 성장과 능력 2택을 보여 준다.
// 글보다 그림이 먼저다: 보라 빛 속의 얼굴(시험 중·재능 발견·떨어짐이 서로 다르다), 떨어질수록 차오르는 확률 막대, 능력마다 움직이는 장면.
// 누구를 골랐는지와 2택의 확인 단계만 이 칸이 기억하고(다시 그리면 비운다), 나머지 행동은 콜백으로 알린다.
import { withJosa } from '../../core/josa';
import { PSI_LEVEL_XP, PSI_WEAKNESS } from '../../content/psi';
import type { SoldierRecord } from '../../squad/contract';
import { sceneCard, stagePips } from '../enhance/sceneCard';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { playScene } from '../stage';
import { visualSettings } from '../visualSettings';
import { groupHead } from './facilityParts';
import type { BaseViewModel } from './model';
import { anyChance, type PsiAbilityLine, type PsiLabView } from './psiLabModel';
import './psiLab.css';
import { button, classBadge, el, rosterSubject, type BaseRenderOptions } from './viewParts';

export interface PsiLabCallbacks {
  onTest(soldierIds: string[]): void;
  onChoose(soldierId: string, abilityId: string): void;
}

type Gifted = PsiLabView['gifted'][number];
type PodState = 'idle' | 'ready' | 'running' | 'gifted' | 'failed' | 'empty';

/** 시험관: 보라 빛 속의 얼굴. 상태마다 빛과 테가 다르다 (색만으로 가르지 않게 표식도 다르다) */
function pod(s: SoldierRecord | null, state: PodState, opts: BaseRenderOptions, big = false): HTMLElement {
  const box = el('span', `psi-pod is-${state}${big ? ' big' : ''}`, undefined, { 'aria-hidden': 'true' });
  box.append(el('i', 'psi-halo'));
  const p = s ? opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s)) : null;
  if (p) box.append(p);
  if (state === 'running') box.append(el('i', 'psi-scan'));
  if (state === 'gifted') box.append(el('i', 'psi-spark'));
  if (state === 'failed') box.append(el('i', 'psi-none', '×'));
  return box;
}

/** 확률 막대: 의지의 몫(진한 보라) + 떨어진 시험으로 오른 몫(빗금) + 이번에 떨어지면 오를 자리(점선). 끝은 상한 */
function chanceBar(v: PsiLabView, chance: number, bonus: number): HTMLElement {
  const bar = el('span', 'psi-odds', undefined, { 'aria-hidden': 'true' });
  const w = (n: number): string => `${(Math.max(0, n) / v.maxChance) * 100}%`;
  const base = el('i', 'base');
  base.style.width = w(chance - bonus);
  const up = el('i', 'up');
  up.style.width = w(bonus);
  const next = el('i', 'next');
  next.style.width = w(Math.min(v.maxChance, chance + v.stepUp) - chance);
  bar.append(base, up, next);
  return bar;
}

function dayPips(days: number, left: number): HTMLElement {
  const box = el('span', 'psi-days', undefined, { role: 'img', 'aria-label': `${days}일 가운데 ${days - left}일 지남` });
  for (let i = 0; i < days; i++) box.append(el('i', i < days - left ? 'on' : undefined));
  return box;
}

/** 성장: 쓴 횟수의 막대 위에 2·3단계 문턱을 찍는다 */
function growth(g: Pick<Gifted, 'level' | 'xp' | 'next'>): HTMLElement {
  const box = el('div', 'psi-growth');
  const top = PSI_LEVEL_XP[3];
  const track = el('span', 'psi-track', undefined, { role: 'img', 'aria-label': g.next === null ? `감응 ${g.level}단계 (최고)` : `감응 ${g.level}단계, 쓴 횟수 ${g.xp} / ${g.next}` });
  // 문턱을 같은 간격으로 놓는다 (40과 120을 비율대로 놓으면 이름표가 겹친다)
  const mid = PSI_LEVEL_XP[2];
  const k = g.xp < mid ? (g.xp / mid) * 0.5 : 0.5 + (Math.min(top, g.xp) - mid) / (top - mid) / 2;
  const fill = el('i', 'fill');
  fill.style.width = `${k * 100}%`;
  track.append(fill);
  for (const [level, at] of [[1, 0], [2, mid], [3, top]] as const) {
    const node = el('b', `node${g.level >= level ? ' on' : ''}`);
    node.style.left = `${(level - 1) * 50}%`;
    node.append(el('i'), el('span', undefined, at === 0 ? '1단계' : `${level}단계 · ${at}번`));
    track.append(node);
  }
  box.append(track, el('span', 'psi-line', g.next === null ? `감응을 ${g.xp}번 썼다 · 최고 단계` : `감응을 ${g.xp}번 썼다 · ${g.level + 1}단계까지 ${Math.max(0, g.next - g.xp)}번`));
  return box;
}

/** 감응병이 가진 능력 줄: 장면(160×90) + 이름 + 언제 + 한 줄. 병영 상세도 이 줄을 쓴다 */
export function psiAbilityRows(list: readonly PsiAbilityLine[]): HTMLElement {
  const box = el('div', 'psi-abilities');
  for (const a of list) box.append(sceneCard(a, { row: true, brief: true, className: 'psi-ability' }));
  return box;
}

/** 1~3단계의 길: 가진 능력은 장면 카드, 고를 단계와 닫힌 단계는 두 선택지의 아이콘 */
function pathRow(g: Gifted): HTMLElement {
  const box = el('div', 'psi-abilities is-grid');
  for (const step of g.path) {
    if (step.ability) {
      box.append(sceneCard(step.ability, { small: true, brief: true, className: 'psi-ability' }));
      continue;
    }
    const slot = el('div', `psi-step is-${step.state}`);
    const icons = el('span', 'psi-step-icons', undefined, { 'aria-hidden': 'true' });
    for (const o of step.options) {
      const c = abilityIconCanvas(o.icon);
      if (c) icons.append(c);
    }
    slot.append(
      icons,
      el('strong', undefined, `${step.level}단계 능력`),
      el('span', 'psi-line', step.options.map((o) => o.name).join(' / ')),
      el('span', `psi-line${step.state === 'pending' ? ' tone-caution' : ''}`, step.state === 'pending' ? '둘 중 하나를 골라야 한다' : `감응을 ${step.at}번 쓰면 열린다 (지금 ${g.xp}번)`),
    );
    box.append(slot);
  }
  // 단계 밖의 능력 (마지막 작전의 균열)
  for (const a of g.abilities) if (!g.path.some((p) => p.ability?.id === a.id)) box.append(sceneCard(a, { small: true, brief: true, className: 'psi-ability' }));
  return box;
}

/** 병영 상세에 넣는 감응 칸: 단계, 성장 막대, 능력 장면, 약점. 감응병이 아니면 null */
export function psiDetail(vm: BaseViewModel, soldierId: string): HTMLElement | null {
  const g = vm.enhance?.psi?.gifted.find((x) => x.soldier.id === soldierId);
  if (!g) return null;
  const box = el('div', 'term-box psi-detail');
  const head = el('span', 'term-label');
  head.append(`감응병 — ${g.level}단계 `, stagePips(g.level, 3, 'diamond', `감응 ${g.level} / 3 단계`));
  box.append(head, growth(g), psiAbilityRows(g.abilities), el('p', 'psi-weak', `약점: ${PSI_WEAKNESS}`));
  return box;
}

/** focusId: 강화 창에서 보고 있는 대원. 시험할 수 있으면 미리 골라 두고, 감응병이면 먼저 보여 준다 */
export function psiLabPanel(v: PsiLabView, cb: PsiLabCallbacks, opts: BaseRenderOptions, focusId?: string): HTMLElement {
  const box = el('div', `psi-lab${visualSettings().reduceMotion ? ' calm' : ''}`);
  if (!v.built) box.append(el('p', 'subtitle', '감응 시험실이 없다. 연구 "감응 신호 분석"을 마치면 지을 수 있다.'));
  const first = (a: { soldier: SoldierRecord }, b: { soldier: SoldierRecord }): number => Number(b.soldier.id === focusId) - Number(a.soldier.id === focusId);
  const gifted = [...v.gifted].sort(first);
  for (const g of gifted.filter((x) => x.choices.length > 0)) box.append(choicePanel(g, cb, opts));
  if (v.built) box.append(testPanel(v, cb, opts, focusId));
  if (gifted.length > 0) {
    box.append(groupHead('감응병', `${gifted.length}명`));
    const list = el('div', 'psi-gifted-list');
    for (const g of gifted) list.append(giftedCard(g, opts));
    box.append(list);
  }
  return box;
}

/** 시험관 세 자리와 후보 명단. 후보를 누르면 빈 시험관에 들어가고, 한 번 더 누르면 나온다 */
function testPanel(v: PsiLabView, cb: PsiLabCallbacks, opts: BaseRenderOptions, focusId?: string): HTMLElement {
  const wrap = el('div', 'psi-test');
  const picked = new Map<string, number>();
  const now = v.candidates.find((c) => c.soldier.id === focusId && c.block === null);
  if (now && v.slotsLeft > 0) picked.set(now.soldier.id, now.chance);
  const chamber = el('div', 'psi-chamber');
  const list = el('div', 'psi-cards');
  const start = button('', () => cb.onTest([...picked.keys()]), 'ui-btn primary psi-start');
  const sum = el('p', 'subtitle psi-sum');
  const cards: HTMLButtonElement[] = [];

  const slot = (state: PodState, s: SoldierRecord | null, lines: (HTMLElement | string)[], cls = ''): HTMLElement => {
    const b = el('div', `psi-slot is-${state} ${cls}`.trim());
    if (s) b.dataset.soldier = s.id;
    const text = el('span', 'psi-slot-text');
    text.append(...lines);
    b.append(pod(s, state, opts, true), text);
    return b;
  };
  const refresh = (): void => {
    // 시험관: 시험 중인 대원 → 고른 대원(시험 대기) → 빈 자리
    const slots: HTMLElement[] = v.running.map((r) =>
      slot('running', r.soldier, [el('strong', undefined, r.soldier.name), dayPips(r.days, r.daysLeft), el('span', 'psi-line tone-caution', `${r.daysLeft}일 남음`), el('span', 'psi-line', `재능 확률 ${r.chance}%`)], 'psi-card running'),
    );
    for (const [id, chance] of picked) {
      const s = v.candidates.find((c) => c.soldier.id === id)!.soldier;
      slots.push(slot('ready', s, [el('strong', undefined, s.name), el('span', 'psi-line', '시험 대기'), el('span', 'psi-line', `재능 확률 ${chance}%`)]));
    }
    while (slots.length < v.slots) slots.push(slot('empty', null, [el('span', 'psi-line', '빈 시험관')]));
    chamber.replaceChildren(...slots);
    start.textContent = picked.size > 0 ? `시험 시작 — ${picked.size}명 · ${v.days}일` : '시험할 대원을 고른다';
    start.disabled = picked.size === 0;
    sum.textContent = picked.size > 0 ? `한 명이라도 재능이 나올 확률 ${anyChance([...picked.values()])}%` : `한 번에 ${v.slots}명까지, ${v.days}일. 떨어져도 시간만 쓴다.`;
    for (const b of cards) {
      const on = picked.has(b.dataset.soldier!);
      b.classList.toggle('picked', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = b.dataset.blocked === '1' || (!on && picked.size >= v.slotsLeft);
    }
  };
  for (const c of v.candidates) {
    const failed = c.failed > 0;
    const b = el('button', `psi-card test${failed ? ' is-failed' : ''}`);
    b.type = 'button';
    b.dataset.soldier = c.soldier.id;
    if (c.block) {
      b.dataset.blocked = '1';
      b.title = c.block;
    }
    const text = el('span', 'psi-card-text');
    const odds = el('span', 'psi-odds-line');
    odds.append(el('span', 'psi-chance', `${c.chance}%`));
    if (c.bonus > 0) odds.append(el('span', 'psi-up', `▲ +${c.bonus}`, { title: `떨어진 시험으로 ${c.bonus}%p 올랐다` }));
    text.append(el('strong', undefined, c.soldier.name), odds, chanceBar(v, c.chance, c.bonus), el('span', 'psi-line', `의지 ${c.soldier.will}${failed ? ` · 떨어진 시험 ${c.failed}번` : ''}`));
    if (c.block) text.append(el('span', 'psi-line tone-caution', c.block));
    b.append(pod(c.soldier, failed ? 'failed' : 'idle', opts), text);
    b.addEventListener('click', () => {
      if (!picked.delete(c.soldier.id)) picked.set(c.soldier.id, c.chance);
      refresh();
    });
    cards.push(b);
    list.append(b);
  }
  refresh();
  const foot = el('div', 'psi-foot');
  foot.append(sum, start);
  // 확률이 오르는 규칙을 막대 그림으로 풀어 준다
  const legend = el('div', 'psi-legend');
  const key = (cls: string, text: string): HTMLElement => {
    const k = el('span', 'psi-key');
    const bar = el('span', 'psi-odds mini');
    bar.append(el('i', cls));
    k.append(bar, text);
    return k;
  };
  legend.append(
    key('base', '의지의 몫'),
    key('up', v.searching ? `떨어진 시험마다 모두 +${v.stepUp}%p (감응병이 나올 때까지)` : `자기가 떨어질 때마다 +${v.stepUp}%p`),
    key('next', '이번에 떨어지면 오를 자리'),
    el('span', 'psi-key', `상한 ${v.maxChance}%`),
  );
  const room = el('div', 'psi-room');
  room.append(chamber, foot);
  wrap.append(groupHead('감응 시험실', `빈 시험관 ${v.slotsLeft} / ${v.slots}`), room, groupHead('시험할 대원', `${v.candidates.length}명`), legend, list);
  return wrap;
}

function giftedCard(g: Gifted, opts: BaseRenderOptions): HTMLElement {
  const card = el('div', 'psi-card gifted');
  card.dataset.soldier = g.soldier.id;
  const who = el('div', 'psi-who');
  const name = el('span', 'psi-name');
  name.append(el('strong', undefined, g.soldier.name), classBadge(g.soldier.classId, g.soldier.enhance));
  const text = el('span', 'psi-card-text');
  text.append(name, growth(g));
  who.append(pod(g.soldier, 'gifted', opts, true), text);
  card.append(who, pathRow(g), el('p', 'psi-weak', `약점: ${PSI_WEAKNESS}`));
  return card;
}

/** 2·3단계 능력 고르기: 장면 두 장에서 하나를 누르고, 확인을 눌러야 정해진다 (되돌릴 수 없다) */
function choicePanel(g: Gifted, cb: PsiLabCallbacks, opts: BaseRenderOptions): HTMLElement {
  const next = g.choices[0];
  const box = el('div', 'term-box psi-choice');
  let pick: string | null = null;
  const draw = (focus?: string): void => {
    const head = el('div', 'psi-who');
    const text = el('span', 'psi-card-text');
    const title = el('span', 'psi-name');
    title.append(el('strong', undefined, `${g.soldier.name} — 감응 ${next.level}단계`), stagePips(next.level, 3, 'diamond', `감응 ${next.level} / 3 단계`));
    text.append(title, el('span', 'psi-line', '새 능력 둘 가운데 하나를 고른다. 고르면 되돌릴 수 없다.'));
    head.append(pod(g.soldier, 'gifted', opts, true), text);
    const choices = el('div', 'psi-options');
    for (const o of next.options) {
      const b = sceneCard(o, {
        onPick: () => {
          pick = o.id;
          draw(`[data-psi="${o.id}"]`);
        },
        picked: o.id === pick,
        className: 'psi-option',
      });
      b.dataset.psi = o.id;
      choices.append(b);
    }
    const foot = el('div', 'psi-foot');
    const chosen = next.options.find((o) => o.id === pick);
    if (chosen) {
      foot.classList.add('is-asking');
      foot.append(
        el('p', 'psi-ask', `${withJosa(chosen.name, '으로')} 정한다. 다른 하나는 다시 고를 수 없다.`),
        button('다시 고르기', () => {
          pick = null;
          draw(`[data-psi="${chosen.id}"]`);
        }, 'ui-btn ghost psi-back'),
        button(`${chosen.name} 확정`, () => cb.onChoose(g.soldier.id, chosen.id), 'ui-btn primary psi-confirm'),
      );
    } else foot.append(el('p', 'subtitle psi-sum', '카드를 가리키면 장면이 움직인다.'), button('능력을 먼저 고른다', () => undefined, 'ui-btn primary psi-confirm', true));
    box.replaceChildren(head, choices, foot);
    if (focus) box.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
    // 고른 카드는 가리키지 않아도 움직인다
    const playing = pick ? box.querySelector<HTMLCanvasElement>(`[data-psi="${pick}"] canvas.scene-pic`) : null;
    if (playing) playScene(playing);
  };
  draw();
  return box;
}
