// 기지 장교 훈련소 화면: 분대 확장과 훈련 과제. 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { SQUAD_SIZE } from '../../squad/contract';
import { canAfford, type BaseViewModel, type TrainingRow } from './model';
import { type BaseCallbacks, el, button, costView, sectionHead } from './viewParts';

export function renderTraining(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section training');
  sec.append(sectionHead('장교 훈련소', `현재 분대 ${vm.squadSize}명 · 최대 ${SQUAD_SIZE.max}명 · 장교를 보유해야 과정을 열 수 있다`));
  const slots = el('div', 'squad-size');
  for (let i = 0; i < SQUAD_SIZE.max; i++) slots.append(el('i', i < vm.squadSize ? 'on' : undefined));
  sec.append(slots);
  const list = el('div', 'upgrade-list');
  for (const u of vm.squadUpgrades) {
    const row = el('div', `upgrade-row${u.done ? ' done' : ''}`);
    row.dataset.size = String(u.size);
    const next = u.size === vm.squadSize + 1;
    const info = el('div');
    info.append(el('strong', undefined, `${u.name} — 분대 ${u.size}명`), el('span', u.requirementMet ? 'tone-extract' : 'tone-danger', `조건: ${u.requirement}`));
    row.append(info);
    if (u.done) row.append(el('span', 'chip extract', '완료'));
    else {
      row.append(costView(u.cost, vm.materials));
      row.append(button('확장', () => cb.onSquadUpgrade(u.size), '', !next || !u.requirementMet || !canAfford(vm.materials, u.cost)));
    }
    list.append(row);
  }
  sec.append(list);
  if (vm.trainings) sec.append(renderTrainings(vm, vm.trainings, cb));
  return sec;
}

const TRAINING_STATE_NAMES = { done: '이수', available: '이수 가능', locked: '조건 부족' } as const;

/** 장교 훈련 과제: 한 번 이수하면 캠페인 끝까지 효과. 권역 할인이면 원래 비용을 함께 보인다 */
function renderTrainings(vm: BaseViewModel, list: readonly TrainingRow[], cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'training-projects');
  box.append(el('span', 'term-label', '■ 훈련 과제'));
  for (const t of list) {
    const row = el('div', `upgrade-row training-row state-${t.state}`);
    row.dataset.training = t.id;
    const info = el('div');
    info.append(el('strong', undefined, t.name), el('span', 'subtitle', t.desc));
    if (t.state === 'locked') info.append(el('span', 'tone-danger', `조건: ${t.requirement}`));
    row.append(info);
    if (t.state === 'done') row.append(el('span', 'chip extract', TRAINING_STATE_NAMES.done));
    else {
      const cost = el('div', 'training-cost');
      if (t.baseCost) {
        const was = costView(t.baseCost, vm.materials);
        was.classList.add('was');
        cost.append(was, el('span', 'chip goal', '협정 할인'));
      }
      cost.append(costView(t.cost, vm.materials));
      row.append(cost);
      if (cb.onTraining) row.append(button('이수', () => cb.onTraining?.(t.id), 'training-buy', t.state !== 'available' || !canAfford(vm.materials, t.cost)));
    }
    box.append(row);
  }
  return box;
}
