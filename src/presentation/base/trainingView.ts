// 기지 장교 훈련소 화면 (결정 57): 분대 확장과 훈련 과정. 효과, 조건, 효과를 받는 대원을 함께 보인다.
// 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { SQUAD_SIZE } from '../../squad/contract';
import { costChips, facilityHead, groupHead, guideCard, needList, shortKeys, sourceList } from './facilityParts';
import { SCHOOL_NEED } from './facilityInfo';
import { canAfford, type BaseUiState, type BaseViewModel, type Cost, type RequirementView, type SquadUpgradeView, type TrainingRow } from './model';
import { type BaseCallbacks, button, el } from './viewParts';

const NAMES_SHOWN = 6;

/** 시설 조건은 화면 위 안내 카드가 한 번만 말한다 */
const ownNeeds = (needs: readonly RequirementView[]): RequirementView[] => needs.filter((n) => n.text !== SCHOOL_NEED);

/** 조건을 채웠는데 재료만 모자라면 얻는 곳 */
function costHelp(vm: BaseViewModel, cost: Cost): HTMLElement | null {
  return canAfford(vm.materials, cost) ? null : sourceList(vm, shortKeys(vm, cost), 1);
}

function upgradeRow(vm: BaseViewModel, u: SquadUpgradeView, cb: BaseCallbacks): HTMLElement {
  const next = u.size === vm.squadSize + 1;
  const ok = !u.done && next && u.requirementMet && canAfford(vm.materials, u.cost);
  const row = el('div', `upgrade-row${u.done ? ' done' : ok ? ' ready' : ''}`);
  row.dataset.size = String(u.size);
  const info = el('div', 'training-info');
  info.append(el('strong', undefined, u.name), el('span', 'training-effect', `한 번에 ${u.size}명 출격`));
  if (!u.done) {
    const needs: RequirementView[] = u.needs ?? [{ text: u.requirement, met: u.requirementMet }];
    info.append(needList(ownNeeds(needs)));
    const help = u.requirementMet && next ? costHelp(vm, u.cost) : null;
    if (help) info.append(help);
  }
  row.append(info);
  if (u.done) row.append(el('span', 'ui-tag tone-safe', '완료'));
  else row.append(costChips(u.cost, vm.materials), button('확장', () => cb.onSquadUpgrade(u.size), `ui-btn${ok ? ' primary' : ''}`, !ok));
  return row;
}

/** 훈련 과정: 한 번 이수하면 캠페인 끝까지 효과. 협정 할인이면 표식으로 알린다 */
function trainingCard(vm: BaseViewModel, t: TrainingRow, cb: BaseCallbacks): HTMLElement {
  const ok = t.state === 'available' && canAfford(vm.materials, t.cost);
  const card = el('div', `training-row state-${t.state}${ok ? ' ready' : ''}`);
  card.dataset.training = t.id;
  const head = el('div', 'training-name');
  head.append(el('strong', undefined, t.name));
  if (t.state === 'done') head.append(el('span', 'ui-tag tone-safe', '이수'));
  card.append(head, el('span', 'training-effect', t.desc));
  if (t.target) {
    const who = el('div', 'training-target');
    who.append(el('b', undefined, `대상: ${t.target.label}`));
    const names = t.target.names;
    if (names.length > 0) who.append(el('span', undefined, `${names.slice(0, NAMES_SHOWN).join(', ')}${names.length > NAMES_SHOWN ? ` 외 ${names.length - NAMES_SHOWN}명` : ''}`));
    card.append(who);
  }
  if (t.state === 'done') return card;
  card.append(needList(ownNeeds(t.needs ?? [{ text: t.requirement, met: t.state === 'available' }])));
  const help = t.state === 'available' ? costHelp(vm, t.cost) : null;
  if (help) card.append(help);
  const foot = el('div', 'training-foot');
  const cost = el('div', 'training-cost');
  cost.append(costChips(t.cost, vm.materials));
  if (t.baseCost) {
    // 할인 전 비용은 화면에서 숨기고(base.css) 표식의 설명으로만 남긴다
    const was = costChips(t.baseCost, vm.materials);
    was.classList.add('was');
    cost.append(was, el('span', 'ui-tag tone-caution', '협정 할인'));
  }
  foot.append(cost);
  if (cb.onTraining) foot.append(button('이수', () => cb.onTraining?.(t.id), 'ui-btn training-buy', !ok));
  card.append(foot);
  return card;
}

export function renderTraining(vm: BaseViewModel, _ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section training');
  const list = vm.trainings ?? [];
  const done = list.filter((t) => t.state === 'done').length;
  const ready = list.filter((t) => t.state === 'available' && canAfford(vm.materials, t.cost)).length;
  sec.append(
    facilityHead(
      'training',
      '장교 훈련소',
      '장교가 있으면 분대를 늘리고 과정을 열 수 있다. 이수하는 즉시 적용되고 캠페인이 끝날 때까지 이어진다.',
      [{ facility: 'officer-school', built: vm.officerSchool !== false, name: '장교 훈련 시설' }],
      [
        { label: '출격 인원', value: `${vm.squadSize} / ${SQUAD_SIZE.max}명` },
        ...(vm.trainings
          ? [
              { label: '지금 이수 가능', value: `${ready}개`, tone: ready > 0 ? ('safe' as const) : undefined },
              { label: '이수한 과정', value: `${done} / ${list.length}` },
            ]
          : []),
      ],
    ),
  );
  if (vm.officerSchool === false) {
    const open = cb.onOpenBuild;
    sec.append(guideCard('alert', '장교 훈련 시설이 없다', '기지 건설로 시설을 지으면 분대 확장과 훈련 과정을 시작할 수 있다.', open ? { label: '기지 건설로', run: () => open() } : undefined));
  }
  const slots = el('div', 'squad-size', undefined, { role: 'img', 'aria-label': `출격 인원 ${vm.squadSize}명, 최대 ${SQUAD_SIZE.max}명` });
  for (let i = 0; i < SQUAD_SIZE.max; i++) slots.append(el('i', i < vm.squadSize ? 'on' : undefined));
  const upgrades = el('div', 'upgrade-list');
  for (const u of vm.squadUpgrades) upgrades.append(upgradeRow(vm, u, cb));
  sec.append(groupHead('분대 확장', `지금 ${vm.squadSize}명, 최대 ${SQUAD_SIZE.max}명`), slots, upgrades);
  if (vm.trainings) {
    const grid = el('div', 'training-projects');
    const order = { available: 0, locked: 1, done: 2 } as const;
    for (const t of [...list].sort((a, b) => order[a.state] - order[b.state])) grid.append(trainingCard(vm, t, cb));
    sec.append(groupHead('훈련 과정', '한 번 이수하면 캠페인 끝까지'), grid);
  }
  return sec;
}
