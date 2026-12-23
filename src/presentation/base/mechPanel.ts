// 기갑병 화면 (강화 병사 09 4절): 병영의 개조 칸(능력 고르기 → 잃는 것 확인 → 마지막 확인)과 정비소의 기갑 작업대.
// 확인 단계는 이 칸 안에만 두고, 화면을 다시 그리면 처음부터 다시 확인한다.
import { itemName } from '../../content/content';
import { costChip, groupHead, guideCard, meter } from './facilityParts';
import type { BaseViewModel } from './model';
import type { CostRow, MechCandidateView, MechOptionView, MechUnitView, MechWorkView } from './mechView';
import { button, el, type BaseCallbacks } from './viewParts';
import './mech.css';

function costRow(rows: readonly CostRow[]): HTMLElement {
  const wrap = el('span', 'cost');
  for (const r of rows) wrap.append(costChip(r.key, `chip${r.have < r.need ? ' short' : ''}`, `${itemName(r.key)} ${r.have < r.need ? `${r.have} / ${r.need}` : r.need}`));
  return wrap;
}

/** 둘 중 하나 고르기 */
function optionRow(list: readonly MechOptionView[], picked: string | null, onPick: (id: string) => void): HTMLElement {
  const box = el('div', 'mech-options');
  for (const o of list) {
    const b = button('', () => onPick(o.id), `mech-option${o.id === picked ? ' picked' : ''}`);
    b.dataset.mechPick = o.id;
    b.setAttribute('aria-pressed', String(o.id === picked));
    b.append(el('strong', undefined, o.name), el('span', undefined, o.desc));
    box.append(b);
  }
  return box;
}

/** 병영 대원 상세의 기갑 칸. 기갑 연구실이 열리지 않았거나 신병이면 null */
export function mechPanel(vm: BaseViewModel, soldierId: string, cb: BaseCallbacks): HTMLElement | null {
  const bay = vm.mech;
  if (!bay?.open) return null;
  const box = el('div', 'term-box mech-panel');
  box.dataset.mechPanel = soldierId;
  const unit = bay.units.find((u) => u.id === soldierId);
  if (unit) {
    box.append(el('span', 'term-label', `기갑병 — ${unit.from} 출신`), el('p', unit.suit === 0 ? 'tone-danger' : 'subtitle', unit.suit === 0 ? '슈트를 잃어 출격할 수 없다. 정비소에서 절반 재료로 다시 만든다.' : `${unit.suitName}, ${unit.cannon}`));
    for (const a of unit.abilities) {
      const item = el('div', 'ability');
      item.append(el('strong', undefined, a.name), el('span', undefined, a.desc));
      box.append(item);
    }
    if (cb.onEngTab)
      box.append(
        button('정비소에서 슈트와 기관포 올리기', () => {
          cb.onEngTab?.('mech');
          cb.onTab('engineering');
        }, 'ui-btn mech-to-bench'),
      );
    return box;
  }
  const job = bay.jobs[soldierId];
  if (job) {
    box.append(el('span', 'term-label', '기갑병 개조 중'), el('p', 'subtitle', `${job.daysLeft}일 남음 / ${job.days}일. 끝날 때까지 출격할 수 없다.`), meter(1 - job.daysLeft / Math.max(1, job.days)));
    if (cb.onMechCancel) box.append(button('개조 취소 (재료 절반 환급)', () => cb.onMechCancel?.(soldierId), 'ui-btn ghost mech-cancel'));
    return box;
  }
  const cand = bay.candidates[soldierId];
  if (!cand || !cb.onMechConvert) return null;
  convertSteps(box, cand, (pick) => cb.onMechConvert?.(soldierId, pick));
  return box;
}

/** 개조 칸: 고르기(0) → 첫 확인(1, 잃는 것) → 마지막 확인(2) */
function convertSteps(box: HTMLElement, v: MechCandidateView, start: (pick: string) => void): void {
  let pick: string | null = null;
  let step = 0;
  const go = (n: number): void => {
    step = n;
    draw();
  };
  const draw = (): void => {
    const lose = el('ul', 'mech-losses');
    for (const t of v.losses) lose.append(el('li', undefined, t));
    box.replaceChildren(
      el('span', 'term-label', '기갑병 개조'),
      el('p', 'subtitle', `앞에 서서 무리를 받아 내는 중장갑 병사가 된다. ${v.days}일 걸리고 그동안 출격할 수 없다.`),
      optionRow(v.options, pick, (id) => {
        pick = id;
        go(0);
      }),
      costRow(v.cost),
      el('b', 'tone-danger', '잃는 것'),
      lose,
      el('p', 'fac-dim', `남는 것: ${v.keeps}`),
    );
    if (v.block) box.append(el('p', 'tone-danger mech-block', v.block));
    const row = el('div', 'mech-confirm');
    if (step === 0) row.append(button(pick ? '개조하기' : '1단계 능력을 먼저 고른다', () => go(1), 'ui-btn mech-convert', v.block !== null || !pick));
    else {
      row.append(
        el('span', 'tone-danger', step === 1 ? '위의 것을 모두 잃는다. 계속할까?' : '개조가 끝나면 되돌릴 수 없다. 정말 시작할까?'),
        button('그만두기', () => go(0), 'ui-btn ghost mech-back'),
        step === 1 ? button('계속', () => go(2), 'ui-btn mech-confirm-1') : button('개조 시작', () => pick && start(pick), 'ui-btn primary mech-confirm-2'),
      );
    }
    box.append(row);
  };
  draw();
}

/** 정비소의 기갑 작업대: 기갑병마다 다음 슈트와 다음 기관포 */
export function renderMechBench(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'mech-bench');
  const units = vm.mech?.units ?? [];
  box.append(groupHead('기갑병', `${units.length}명`));
  if (units.length === 0) box.append(guideCard('alert', '아직 기갑병이 없다', '병영에서 일병 이상 대원을 골라 기갑병으로 개조한다. 기갑 연구실과 공생 겔이 필요하다.', { label: '병영으로', run: () => cb.onTab('barracks') }));
  for (const u of units) box.append(unitCard(u, cb));
  return box;
}

function unitCard(u: MechUnitView, cb: BaseCallbacks): HTMLElement {
  const card = el('div', 'ui-card mech-unit');
  card.dataset.mechUnit = u.id;
  const head = el('div', 'mech-unit-head');
  head.append(el('strong', undefined, u.name), el('span', 'fac-dim', `${u.from} 출신`), el('span', `chip${u.suit === 0 ? ' tone-danger' : ''}`, u.suitName), el('span', 'chip', u.cannon));
  const grid = el('div', 'mech-works');
  grid.append(suitWork(u, cb), cannonWork(u, cb));
  card.append(head, grid);
  return card;
}

function workBox(w: MechWorkView): HTMLElement {
  const b = el('div', 'mech-work');
  b.append(el('strong', undefined, w.name), costRow(w.cost));
  if (w.block) b.append(el('span', 'tone-danger mech-block', w.block));
  return b;
}

function suitWork(u: MechUnitView, cb: BaseCallbacks): HTMLElement {
  const w = u.nextSuit;
  if (!w) return el('div', 'mech-work fac-dim', '슈트가 최고 단계다');
  const b = workBox(w);
  let pick: string | null = null;
  const make = button(w.rebuild ? '다시 만들기' : '슈트 만들기', () => cb.onBuildSuit?.(u.id, pick ?? undefined), 'ui-btn mech-build', w.block !== null || !w.rebuild);
  if (w.rebuild) b.append(el('span', 'fac-dim', '고른 능력은 그대로 돌아온다'));
  else {
    let row: HTMLElement = el('div');
    const choose = (id: string): void => {
      pick = id;
      const next = optionRow(w.options, pick, choose);
      row.replaceWith(next);
      row = next;
      make.disabled = w.block !== null;
    };
    row = optionRow(w.options, null, choose);
    b.append(row);
  }
  b.append(make);
  return b;
}

function cannonWork(u: MechUnitView, cb: BaseCallbacks): HTMLElement {
  if (!u.nextCannon) return el('div', 'mech-work fac-dim', '기관포가 최고 단계다');
  const b = workBox(u.nextCannon);
  b.append(button('기관포 올리기', () => cb.onUpgradeCannon?.(u.id), 'ui-btn mech-cannon', u.nextCannon.block !== null));
  return b;
}
