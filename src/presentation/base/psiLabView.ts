// 감응 시험실 칸 (강화 병사 09 6절): 시험할 대원을 확률과 함께 고르고, 진행 중인 시험과 감응병의 성장·능력 2택을 보여 준다.
// 누구를 골랐는지만 이 칸이 기억하고(다시 그리면 비운다), 나머지 행동은 콜백으로 알린다.
import { PSI_TEST } from '../../content/psi';
import type { SoldierRecord } from '../../squad/contract';
import { groupHead, meter } from './facilityParts';
import { anyChance, type PsiLabView } from './psiLabModel';
import './psiLab.css';
import { button, el, rosterSubject, type BaseRenderOptions } from './viewParts';

export interface PsiLabCallbacks {
  onTest(soldierIds: string[]): void;
  onChoose(soldierId: string, abilityId: string): void;
}

/** focusId: 강화 창에서 보고 있는 대원. 시험할 수 있으면 미리 골라 두고, 감응병이면 먼저 보여 준다 */
export function psiLabPanel(v: PsiLabView, cb: PsiLabCallbacks, opts: BaseRenderOptions, focusId?: string): HTMLElement {
  const box = el('div', 'psi-lab');
  if (!v.built) box.append(el('p', 'subtitle', '감응 시험실이 없다. 연구 "감응 신호 분석"을 마치면 지을 수 있다.'));
  const first = (a: { soldier: SoldierRecord }, b: { soldier: SoldierRecord }): number => Number(b.soldier.id === focusId) - Number(a.soldier.id === focusId);
  const gifted = [...v.gifted].sort(first);
  const waiting = gifted.filter((g) => g.choices.length > 0);
  for (const g of waiting) box.append(choicePanel(g, cb, opts));
  if (v.gifted.length > 0) {
    box.append(groupHead('감응병', `${v.gifted.length}명`));
    const list = el('div', 'psi-cards');
    for (const g of gifted) list.append(giftedCard(g, opts));
    box.append(list);
  }
  if (v.running.length > 0) {
    box.append(groupHead('시험 중', `${v.running.length} / ${v.slots}명`));
    const list = el('div', 'psi-cards');
    for (const r of v.running) {
      const card = face(r.soldier, opts, 'psi-card running');
      card.append(el('span', 'psi-line', `${r.daysLeft}일 남음`), meter(1 - r.daysLeft / r.days));
      list.append(card);
    }
    box.append(list);
  }
  if (v.built) box.append(...testPanel(v, cb, opts, focusId));
  return box;
}

function face(s: SoldierRecord, opts: BaseRenderOptions, cls: string, tag: 'div' | 'button' = 'div'): HTMLElement {
  const card = el(tag, cls);
  card.dataset.soldier = s.id;
  const p = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (p) card.append(p);
  card.append(el('strong', undefined, s.name));
  return card;
}

/** 시험할 대원 고르기: 카드를 누르면 고르고, 한 번 더 누르면 뺀다 */
function testPanel(v: PsiLabView, cb: PsiLabCallbacks, opts: BaseRenderOptions, focusId?: string): HTMLElement[] {
  const picked = new Map<string, number>();
  const now = v.candidates.find((c) => c.soldier.id === focusId && c.block === null);
  if (now && v.slotsLeft > 0) picked.set(now.soldier.id, now.chance);
  const list = el('div', 'psi-cards');
  const start = button('', () => cb.onTest([...picked.keys()]), 'primary psi-start');
  const sum = el('p', 'subtitle psi-sum');
  const cards: HTMLButtonElement[] = [];
  const refresh = (): void => {
    start.textContent = picked.size > 0 ? `시험 시작 — ${picked.size}명 · ${v.days}일` : '시험할 대원을 고른다';
    start.disabled = picked.size === 0;
    sum.textContent = picked.size > 0 ? `한 명이라도 재능이 나올 확률 ${anyChance([...picked.values()])}%` : `한 번에 ${v.slots}명까지. 떨어져도 시간만 쓴다. ${v.gifted.length > 0 ? `떨어진 대원은 다음 확률이 ${PSI_TEST.retry}%p` : `감응병이 나올 때까지, 떨어질 때마다 모두의 확률이 ${PSI_TEST.search}%p`} 오른다.`;
    for (const b of cards) {
      const on = picked.has(b.dataset.soldier!);
      b.classList.toggle('picked', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = b.dataset.blocked === '1' || (!on && picked.size >= v.slotsLeft);
    }
  };
  for (const c of v.candidates) {
    const b = face(c.soldier, opts, 'psi-card test', 'button') as HTMLButtonElement;
    b.type = 'button';
    if (c.block) {
      b.dataset.blocked = '1';
      b.title = c.block;
    }
    b.append(el('span', 'psi-chance', `${c.chance}%`), el('span', 'psi-line', `의지 ${c.soldier.will}${c.failed > 0 ? ` · 시험 ${c.failed}번` : ''}`));
    if (c.block) b.append(el('span', 'psi-line tone-caution', c.block));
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
  return [groupHead('감응 시험', `빈자리 ${v.slotsLeft} / ${v.slots}`), foot, list];
}

function giftedCard(g: PsiLabView['gifted'][number], opts: BaseRenderOptions): HTMLElement {
  const card = face(g.soldier, opts, 'psi-card gifted');
  card.append(el('span', 'psi-line', g.next === null ? `${g.level}단계 (최고)` : `${g.level}단계 · 감응 ${g.xp} / ${g.next}번`), meter(g.next === null ? 1 : g.xp / g.next));
  for (const a of g.abilities) {
    const chip = el('span', 'chip psi-ability', a.name);
    chip.title = a.desc;
    card.append(chip);
  }
  return card;
}

function choicePanel(g: PsiLabView['gifted'][number], cb: PsiLabCallbacks, opts: BaseRenderOptions): HTMLElement {
  const next = g.choices[0];
  const box = el('div', 'promotion term-box psi-choice');
  const p = opts.portrait?.(g.soldier.classId, g.soldier.loadout.weaponTier, rosterSubject(g.soldier));
  if (p) box.append(p);
  box.append(el('span', 'term-label', `${g.soldier.name} — 감응 ${next.level}단계`), el('p', 'subtitle', '두 능력 중 하나를 고르세요 (되돌릴 수 없음).'));
  const choices = el('div', 'promo-choices');
  for (const o of next.options) {
    const b = button('', () => cb.onChoose(g.soldier.id, o.id), 'promo-choice');
    b.dataset.psi = o.id;
    b.append(el('strong', undefined, o.name), el('span', undefined, o.desc));
    choices.append(b);
  }
  box.append(choices);
  return box;
}
