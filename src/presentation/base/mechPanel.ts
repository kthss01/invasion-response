// 기갑병 화면 (강화 병사 09 4절, 18 문서 5절): 강화 창의 개조 칸(얻는 것 → 능력 고르기 → 잃는 것 확인 → 마지막 확인),
// 병영 상세의 기갑 칸, 정비소의 기갑 작업대. 글보다 그림이 먼저다: 지금 모습 → 슈트 모습, 능력마다 움직이는 장면.
// 확인 단계는 이 칸 안에만 두고, 화면을 다시 그리면 처음부터 다시 확인한다.
import { withJosa } from '../../core/josa';
import { CLASS_NAMES, itemName, RANK_NAMES } from '../../content/content';
import { MECH_NAME, MECH_SUIT_NAMES, type MechSuitTier } from '../../content/mech';
import type { SoldierRecord } from '../../squad/contract';
import { itemPicture } from '../art/artView';
import { sceneCard, stagePips, statLines } from '../enhance/sceneCard';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { costChip, groupHead, guideCard } from './facilityParts';
import { bodyFigure, suitFigure, suitLook } from './mechFigures';
import type { BaseViewModel } from './model';
import type { CostRow, MechCandidateView, MechOptionView, MechUnitView } from './mechView';
import { button, classBadge, el, rankBadge, type BaseCallbacks } from './viewParts';
import './mech.css';

const TIERS = ['conventional', 'laser', 'pulse'] as const;
const TIER_LABELS: Record<(typeof TIERS)[number], string> = { conventional: '재래식', laser: '레이저', pulse: '펄스' };

function costRow(rows: readonly CostRow[]): HTMLElement {
  const wrap = el('span', 'cost');
  for (const r of rows) wrap.append(costChip(r.key, `chip${r.have < r.need ? ' short' : ''}`, `${itemName(r.key)} ${r.have < r.need ? `${r.have} / ${r.need}` : r.need}`));
  return wrap;
}

/** 둘 중 하나 고르기: 장면 카드 두 장 */
function optionRow(list: readonly MechOptionView[], picked: string | null, onPick: (id: string) => void): HTMLElement {
  const box = el('div', 'mech-options');
  for (const o of list) {
    const b = sceneCard(o, { onPick: () => onPick(o.id), picked: o.id === picked, brief: true, className: 'mech-option' });
    b.dataset.mechPick = o.id;
    box.append(b);
  }
  return box;
}

/** 그림 한 장과 그 아래 두 줄 */
function shot(pic: HTMLElement, top: string, bottom: string, className: string): HTMLElement {
  const f = el('figure', `mech-shot ${className}`);
  const cap = el('figcaption');
  cap.append(el('span', 'ui-label', top), el('strong', undefined, bottom));
  f.append(pic, cap);
  return f;
}

/** 칸의 작은 제목: 굵은 이름 + 흐린 풀이 */
function sectionLabel(title: string, note: string): HTMLElement {
  const h = el('span', 'mech-label');
  h.append(el('b', undefined, title), el('span', undefined, note));
  return h;
}

/** 날짜 칸: 지난 날은 채우고 남은 날은 비운다 */
function dayPips(days: number, left: number): HTMLElement {
  const box = el('span', 'mech-days', undefined, { role: 'img', 'aria-label': `${days}일 가운데 ${days - left}일 지남` });
  for (let i = 0; i < days; i++) box.append(el('i', i < days - left ? 'on' : undefined));
  return box;
}

/** 기갑병이 가진 능력 줄: 장면(160×90) + 이름 + 언제 + 한 줄. 병영 상세도 이 줄을 쓴다 */
export function mechAbilityRows(list: readonly MechOptionView[]): HTMLElement {
  const box = el('div', 'mech-abilities');
  for (const a of list) box.append(sceneCard(a, { row: true, brief: true, className: 'ability' }));
  return box;
}

/** 슈트와 기관포의 지금 단계: 그림과 단계 칸 */
function kitRow(u: MechUnitView): HTMLElement {
  const row = el('div', 'mech-kit');
  const item = (pic: HTMLElement | null, name: string, n: number): HTMLElement => {
    const b = el('div', 'mech-kit-item');
    const t = el('span');
    t.append(el('strong', undefined, name), stagePips(n, 3, 'square', `${n} / 3 단계`));
    if (pic) b.append(pic);
    b.append(t);
    return b;
  };
  if (u.suit > 0) row.append(item(itemPicture(`mech_suit_${u.suit}`, { size: 'thumb' }), u.suitName, u.suit));
  row.append(item(itemPicture(`mech_cannon_${u.cannonTier}`, { size: 'wide' }), u.cannon, TIERS.indexOf(u.cannonTier) + 1));
  return row;
}

/** 강화 창과 병영 상세의 기갑 칸. 기갑 연구실이 열리지 않았거나 신병이면 null */
export function mechPanel(vm: BaseViewModel, soldierId: string, cb: BaseCallbacks): HTMLElement | null {
  const bay = vm.mech;
  if (!bay?.open) return null;
  const box = el('div', 'term-box mech-panel');
  box.dataset.mechPanel = soldierId;
  const unit = bay.units.find((u) => u.id === soldierId);
  if (unit) {
    box.append(el('span', 'term-label', `기갑병 — ${unit.from} 출신`));
    if (unit.suit === 0) box.append(el('p', 'tone-danger', '슈트를 잃어 출격할 수 없다. 정비소에서 절반 재료로 다시 만든다.'));
    box.append(kitRow(unit), mechAbilityRows(unit.abilities));
    if (cb.onEngTab)
      box.append(
        button('정비소에서 슈트와 기관포 올리기', () => {
          cb.onEngTab?.('mech');
          cb.onTab('engineering');
        }, 'ui-btn mech-to-bench'),
      );
    return box;
  }
  const s = vm.roster.find((x) => x.id === soldierId);
  const job = bay.jobs[soldierId];
  if (job && s) {
    box.classList.add('mech-refit', 'is-working');
    const pick = job.pick;
    const side = el('div', 'mech-main');
    const state = el('div', 'mech-working');
    state.append(el('strong', undefined, '슈트에 몸을 맞추는 중'), dayPips(job.days, job.daysLeft), el('span', 'tone-caution', `${job.daysLeft}일 남음 / ${job.days}일`), el('span', 'fac-dim', '끝날 때까지 출격할 수 없다.'));
    side.append(el('span', 'term-label', '기갑병 개조 중'), state);
    if (pick) side.append(el('span', 'term-label', '고른 1단계 능력'), sceneCard(pick, { row: true }));
    if (cb.onMechCancel) side.append(button('개조 취소 (재료 절반 환급)', () => cb.onMechCancel?.(soldierId), 'ui-btn ghost mech-cancel'));
    box.append(hero(s, pick?.id ?? null, `${job.daysLeft}일`), side);
    return box;
  }
  const cand = bay.candidates[soldierId];
  if (!cand || !s || !cb.onMechConvert) return null;
  box.classList.add('mech-refit');
  convertSteps(box, s, cand, (pick) => cb.onMechConvert?.(soldierId, pick));
  return box;
}

/** 지금 모습 → 슈트 모습. 같은 배율이라 크기 차이가 그대로 보인다. 고른 능력의 장비가 슈트에 달린다 */
function hero(s: SoldierRecord, pick: string | null, days: string): HTMLElement {
  const box = el('div', 'mech-hero');
  const arrow = el('span', 'mech-arrow', undefined, { 'aria-hidden': 'true' });
  arrow.append(el('b', undefined, '▶'), el('span', undefined, days));
  const pair = el('div', 'mech-pair');
  pair.append(
    shot(bodyFigure(s), '지금', `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}`, 'mech-before'),
    arrow,
    shot(suitFigure(suitLook(s, { suit: 1, picks: pick ? [pick] : [] })), '개조 뒤', `${MECH_NAME} · ${MECH_SUIT_NAMES[1]}`, 'mech-after'),
  );
  box.append(pair);
  return box;
}

/** 개조 칸: 고르기(0) → 첫 확인(1, 잃는 것) → 마지막 확인(2, 되돌릴 수 없다) */
function convertSteps(box: HTMLElement, s: SoldierRecord, v: MechCandidateView, start: (pick: string) => void): void {
  let pick: string | null = null;
  let step = 0;
  const go = (n: number, focus?: string): void => {
    step = n;
    draw();
    if (focus) box.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  const draw = (): void => {
    // 왼쪽: 누가 무엇이 되는가, 바뀌는 수치, 잃는 것
    const left = hero(s, pick, `${v.days}일`);
    left.classList.toggle('is-final', step === 2);
    const lose = el('ul', 'mech-losses');
    for (const t of v.losses) lose.append(el('li', undefined, t));
    const lost = el('div', `mech-lost${step === 1 ? ' is-asking' : ''}`);
    const icons = el('span', 'mech-lost-icons', undefined, { 'aria-hidden': 'true' });
    for (const a of v.lost) {
      const c = a.icon ? abilityIconCanvas(a.icon) : null;
      if (!c) continue;
      const cell = el('i', undefined, undefined, { title: a.name });
      cell.append(c);
      icons.append(cell);
    }
    lost.append(el('b', 'tone-danger', '잃는 것'), icons, lose, el('p', 'fac-dim', `남는 것: ${v.keeps}`));
    left.append(statLines(v.stats, 'mech-stats'), lost);

    // 오른쪽: 얻는 것과 고를 것, 또는 확인
    const right = el('div', 'mech-main');
    if (step === 0) {
      const gains = el('div', 'mech-gains');
      for (const g of v.gains) gains.append(sceneCard(g, { small: true, brief: true, className: 'mech-gain' }));
      right.append(
        sectionLabel('얻는 것', '슈트를 입으면 누구나'),
        gains,
        sectionLabel('1단계 능력', '둘 중 하나를 고른다'),
        optionRow(v.options, pick, (id) => {
          pick = id;
          go(0, `[data-mech-pick="${id}"]`);
        }),
      );
      const foot = el('div', 'mech-confirm');
      foot.append(costRow(v.cost), el('span', 'chip mech-daychip', `${v.days}일 동안 출격 불가`));
      if (v.block) foot.append(el('p', 'tone-danger mech-block', v.block));
      foot.append(button(pick ? '개조하기' : '1단계 능력을 먼저 고른다', () => go(1, '.mech-back'), 'ui-btn primary mech-convert', v.block !== null || !pick));
      right.append(foot);
    } else {
      const chosen = v.options.find((o) => o.id === pick)!;
      const ask = el('div', `mech-ask is-step-${step}`, undefined, { role: 'alertdialog', 'aria-label': '기갑병 개조 확인' });
      ask.append(el('span', 'ui-label', `확인 ${step} / 2`));
      if (step === 1) {
        ask.append(el('h3', undefined, `${v.from}의 능력과 장비를 모두 잃는다`));
        if (v.lost.length > 0) {
          // 사라지는 능력을 하나씩 크게: 아이콘에 빨간 빗금과 이름
          const gone = el('div', 'mech-gone');
          for (const a of v.lost) {
            const cell = el('span', 'mech-gone-item');
            const pic = el('i');
            const c = a.icon ? abilityIconCanvas(a.icon) : null;
            if (c) pic.append(c);
            cell.append(pic, el('span', undefined, a.name));
            gone.append(cell);
          }
          ask.append(gone);
        }
        ask.append(el('p', undefined, '개조가 끝나면 돌아오지 않는다. 낀 장비는 창고로 돌아간다. 계속할까?'));
      } else {
        const sum = el('div', 'mech-sum');
        sum.append(sceneCard(chosen, { row: true, brief: true }), costRow(v.cost));
        ask.append(el('h3', undefined, '개조가 끝나면 되돌릴 수 없다'), el('p', undefined, `${withJosa(s.name, '은')} ${v.days}일 뒤 ${withJosa(MECH_NAME, '이')} 된다. 정말 시작할까?`), sum);
      }
      const row = el('div', 'mech-confirm');
      row.append(button('그만두기', () => go(0, '.mech-convert'), 'ui-btn ghost mech-back'));
      row.append(step === 1 ? button('계속', () => go(2, '.mech-back'), 'ui-btn mech-confirm-1') : button('개조 시작', () => pick && start(pick), 'ui-btn primary mech-confirm-2'));
      ask.append(row);
      right.append(ask);
    }
    box.replaceChildren(left, right);
  };
  draw();
}

/** 정비소의 기갑 작업대: 기갑병마다 전신 그림, 다음 슈트와 다음 기관포 */
export function renderMechBench(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'mech-bench');
  const units = vm.mech?.units ?? [];
  box.append(groupHead('기갑병', `${units.length}명`));
  if (units.length === 0) box.append(guideCard('alert', '아직 기갑병이 없다', '병영에서 일병 이상 대원을 골라 기갑병으로 개조한다. 기갑 연구실과 공생 겔이 필요하다.', { label: '병영으로', run: () => cb.onTab('barracks') }));
  for (const u of units) {
    const s = vm.roster.find((x) => x.id === u.id);
    if (s) box.append(unitCard(u, s, cb));
  }
  return box;
}

function unitCard(u: MechUnitView, s: SoldierRecord, cb: BaseCallbacks): HTMLElement {
  const card = el('div', 'ui-card mech-unit');
  card.dataset.mechUnit = u.id;
  const m = s.enhance!.mech!;
  const head = el('div', 'mech-unit-head');
  head.append(classBadge(s.classId, s.enhance), el('strong', undefined, u.name), rankBadge(s.rank), el('span', 'fac-dim', `${u.from} 출신`));
  const figure = el('div', 'mech-unit-figure');
  const now = u.suit > 0 ? suitFigure(suitLook(s, { suit: u.suit as MechSuitTier, picks: m.picks })) : bodyFigure(s);
  figure.append(now, el('span', `chip${u.suit === 0 ? ' tone-danger' : ''}`, u.suitName), el('span', 'chip', u.cannon));
  const icons = el('span', 'mech-unit-icons');
  for (const a of u.abilities) {
    const c = a.icon ? abilityIconCanvas(a.icon) : null;
    if (!c) continue;
    const cell = el('i', undefined, undefined, { title: `${a.name} — ${a.desc}` });
    cell.append(c);
    icons.append(cell);
  }
  figure.append(icons);
  const body = el('div', 'mech-unit-body');
  body.append(figure, suitWork(u, s, cb), cannonWork(u, cb));
  card.append(head, body);
  return card;
}

/** 지금 → 다음 */
function stepRow(from: HTMLElement | null, to: HTMLElement | null, fromText: string, toText: string): HTMLElement {
  const row = el('div', 'mech-step');
  const side = (pic: HTMLElement | null, label: string, text: string, cls: string): HTMLElement => {
    const f = el('figure', `mech-shot ${cls}`);
    const cap = el('figcaption');
    cap.append(el('span', 'ui-label', label), el('strong', undefined, text));
    if (pic) f.append(pic);
    f.append(cap);
    return f;
  };
  row.append(side(from, '지금', fromText, 'is-now'), el('b', 'mech-arrow', '▶', { 'aria-hidden': 'true' }), side(to, '다음', toText, 'is-next'));
  return row;
}

function suitWork(u: MechUnitView, s: SoldierRecord, cb: BaseCallbacks): HTMLElement {
  const b = el('div', 'mech-work is-suit');
  const w = u.nextSuit;
  const m = s.enhance!.mech!;
  if (!w) {
    // 다 올린 슈트: 빈 칸 대신 고른 능력 셋을 장면으로 보인다
    const done = sectionLabel('슈트 완성', '고른 능력');
    done.append(stagePips(3, 3, 'square', '3 / 3 단계'));
    b.append(done);
    for (const a of u.abilities.filter((x) => m.picks.includes(x.id))) b.append(sceneCard(a, { row: true, brief: true }));
    return b;
  }
  let pick: string | null = null;
  const draw = (focus?: string): void => {
    const next = suitFigure(suitLook(s, { suit: w.tier, picks: pick ? [...m.picks, pick] : m.picks }), 1);
    const now = u.suit > 0 ? suitFigure(suitLook(s, { suit: u.suit as MechSuitTier, picks: m.picks }), 1) : null;
    const top = el('div', 'mech-work-top');
    top.append(stepRow(now, next, u.suitName, MECH_SUIT_NAMES[w.tier]), statLines(w.changes, 'mech-stats'));
    b.replaceChildren(sectionLabel(w.rebuild ? '슈트 다시 만들기' : '슈트 올리기', ''), top);
    if (w.rebuild) b.append(el('span', 'fac-dim', '고른 능력은 그대로 돌아온다'));
    else
      b.append(
        sectionLabel(`${w.tier}단계 능력`, '둘 중 하나를 고른다'),
        optionRow(w.options, pick, (id) => {
          pick = id;
          draw(`[data-mech-pick="${id}"]`);
        }),
      );
    b.append(costRow(w.cost));
    if (w.block) b.append(el('span', 'tone-danger mech-block', w.block));
    b.append(button(w.rebuild ? '다시 만들기' : pick ? '슈트 만들기' : '능력을 먼저 고른다', () => cb.onBuildSuit?.(u.id, pick ?? undefined), 'ui-btn mech-build', w.block !== null || (!w.rebuild && !pick)));
    if (focus) b.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  draw();
  return b;
}

function cannonWork(u: MechUnitView, cb: BaseCallbacks): HTMLElement {
  const b = el('div', 'mech-work is-cannon');
  const w = u.nextCannon;
  if (!w) {
    // 다 올린 기관포: 그림 한 장과 글 한 줄뿐이던 빈 칸 대신, 거쳐 온 세 단계와 이 포가 하는 일을 장면으로 보인다 (슈트 완성 칸과 같은 짜임)
    const done = sectionLabel('기관포 완성', '최고 단계');
    done.append(stagePips(TIERS.indexOf(u.cannonTier) + 1, TIERS.length, 'square', `${TIERS.indexOf(u.cannonTier) + 1} / ${TIERS.length} 단계`));
    const ladder = el('div', 'mech-ladder', undefined, { role: 'img', 'aria-label': `기관포 단계: ${TIERS.map((t) => TIER_LABELS[t]).join(' → ')}. 지금 ${TIER_LABELS[u.cannonTier]}` });
    TIERS.forEach((t, i) => {
      if (i > 0) ladder.append(el('b', 'mech-arrow', '▶', { 'aria-hidden': 'true' }));
      const rung = el('figure', `mech-rung${t === u.cannonTier ? ' is-now' : ''}`);
      const pic = itemPicture(`mech_cannon_${t}`, { size: 'wide' });
      if (pic) rung.append(pic);
      rung.append(el('figcaption', undefined, TIER_LABELS[t]));
      ladder.append(rung);
    });
    b.append(done, ladder, sceneCard(u.gun, { row: true, brief: true }));
    return b;
  }
  const top = el('div', 'mech-work-top');
  top.append(stepRow(itemPicture(`mech_cannon_${u.cannonTier}`, { size: 'wide' }), itemPicture(`mech_cannon_${w.tier}`, { size: 'wide' }), u.cannon, w.name), statLines(w.changes, 'mech-stats'));
  b.append(sectionLabel('기관포 올리기', ''), top, costRow(w.cost));
  if (w.block) b.append(el('span', 'tone-danger mech-block', w.block));
  b.append(button('기관포 올리기', () => cb.onUpgradeCannon?.(u.id), 'ui-btn mech-cannon', w.block !== null));
  return b;
}
