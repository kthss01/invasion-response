// 기지 장교 훈련소 화면 (결정 57, 18 문서 4·7절): 장교가 내리는 지휘 명령, 분대 확장, 훈련 과정.
// 과정과 명령은 움직이는 장면으로, 효과를 받는 대원과 과정을 여는 장교는 얼굴로 보인다. 글은 조건과 수치만 남긴다.
// 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import './training.css';
import { isOfficerRank } from '../../content/classes';
import { COMMAND, COMMAND_ORDERS, commandInterval, type CommandOrderDef } from '../../content/commandOrders';
import { CLASS_NAMES, RANK_NAMES } from '../../content/content';
import { findTraining } from '../../content/research';
import { COMBAT_ROLES, recordRole, type CombatRole } from '../../content/roles';
import { SQUAD_SIZE, type SoldierRecord } from '../../squad/contract';
import { soldierPortrait } from '../sprites';
import { sceneCanvas } from '../stage';
import { visualSettings } from '../visualSettings';
import { costChips, facilityHead, groupHead, guideCard, needList, shortKeys, sourceList } from './facilityParts';
import { SCHOOL_NEED } from './facilityInfo';
import { canAfford, type BaseUiState, type BaseViewModel, type Cost, type RequirementView, type SquadUpgradeView, type TrainingRow } from './model';
import { type BaseCallbacks, button, el, rankBadge, rosterSubject } from './viewParts';

const FACES_SHOWN = 6;

const ROLE_NAMES: Record<CombatRole, string> = { assault: CLASS_NAMES.assault, heavy: CLASS_NAMES.heavy, sniper: CLASS_NAMES.sniper, support: CLASS_NAMES.support, mech: '기갑병', psi: '감응병' };

/** 시설 조건은 화면 위 안내 카드가 한 번만 말한다 */
const ownNeeds = (needs: readonly RequirementView[]): RequirementView[] => needs.filter((n) => n.text !== SCHOOL_NEED);

/** 조건을 채웠는데 재료만 모자라면 얻는 곳 */
function costHelp(vm: BaseViewModel, cost: Cost): HTMLElement | null {
  return canAfford(vm.materials, cost) ? null : sourceList(vm, shortKeys(vm, cost), 1);
}

/** 작은 얼굴 (이름은 title 로) */
function face(s: SoldierRecord): HTMLElement {
  const c = soldierPortrait(s.classId, s.loadout.weaponTier, rosterSubject(s));
  c.classList.add('tr-face');
  c.title = `${s.name} ${RANK_NAMES[s.rank]}`;
  return c;
}

/** 얼굴 여섯까지 + "외 n명" */
function faces(list: readonly SoldierRecord[]): HTMLElement {
  const row = el('span', 'tr-faces');
  for (const s of list.slice(0, FACES_SHOWN)) row.append(face(s));
  if (list.length > FACES_SHOWN) row.append(el('span', 'tr-more', `외 ${list.length - FACES_SHOWN}명`));
  return row;
}

/** 장면 한 장. host 를 가리키면 움직인다. big 이면 칸이 320px 이상일 때 두 배 */
function scene(id: string, host: HTMLElement, big = false): HTMLElement {
  const box = el('span', `tr-scene${big ? ' big' : ''}`);
  box.append(sceneCanvas(id, host, big ? {} : { small: true }));
  return box;
}

/** 지휘 명령 한 장: 장면, 이름, 언제, 간격. 그 병과의 장교가 있으면 얼굴이 붙고 없으면 흐리다 */
function orderCard(def: CommandOrderDef, officers: readonly SoldierRecord[]): HTMLElement {
  const mine = officers.filter((s) => recordRole(s) === def.role);
  const card = el('div', `order-card role-${def.role}${mine.length ? ' has' : ''}`, undefined, { tabindex: '0', title: `${def.text}. 대위부터: ${def.senior}` });
  card.dataset.order = def.id;
  const head = el('div', 'order-head');
  head.append(el('strong', undefined, def.name), el('span', 'order-role', `${ROLE_NAMES[def.role]} 분대장`));
  const sec = def.sec[0] === def.sec[1] ? `${def.sec[0]}초` : `${def.sec[0]}~${def.sec[1]}초`;
  card.append(
    scene(def.id, card),
    head,
    el('span', 'order-when', `${def.when} · ${sec} 동안`),
    el('span', 'order-gap', `소위 ${commandInterval(def, 4)}초 → 소령 ${commandInterval(def, 7)}초마다`),
    mine.length ? faces(mine) : el('span', 'order-none', '이 병과의 장교가 없다'),
  );
  return card;
}

/** 장교를 키우면 무엇이 좋은가: 분대장의 병과마다 다른 명령 여섯 */
function ordersBlock(vm: BaseViewModel): HTMLElement {
  const officers = vm.roster.filter((s) => isOfficerRank(s.rank)).sort((a, b) => b.rank - a.rank);
  const box = el('div', 'order-block');
  const head = groupHead('장교가 내리는 지휘 명령', `장교 ${officers.length}명 · 분대장이 되면 작전 ${COMMAND.firstSec}초 뒤부터 저절로`);
  const grid = el('div', 'order-cards');
  for (const role of COMBAT_ROLES) grid.append(orderCard(COMMAND_ORDERS[role], officers));
  box.append(head, grid);
  return box;
}

/**
 * 지휘 승계 한눈에: 분대장 → 쓰러지면 다음 장교가 대행 → 장교가 없으면 병장이 대행.
 * 얼굴은 지금 명단에서 그 자리를 맡을 사람이고, 맡을 사람이 없으면 빈 윤곽이다. 수치는 COMMAND.succession 을 그대로 읽는다.
 */
function successionChain(vm: BaseViewModel): HTMLElement {
  const S = COMMAND.succession;
  const byRank = (a: SoldierRecord, b: SoldierRecord): number => b.rank - a.rank;
  const officers = vm.roster.filter((s) => isOfficerRank(s.rank)).sort(byRank);
  const sergeant = vm.roster.filter((s) => !isOfficerRank(s.rank) && s.rank >= S.minRank).sort(byRank)[0];
  const step = (cls: string, who: SoldierRecord | undefined, title: string, lines: readonly string[]): HTMLElement => {
    const box = el('div', `succ-step ${cls}${who ? '' : ' is-empty'}`);
    box.append(who ? face(who) : el('span', 'tr-face succ-ghost', undefined, { title: '지금은 맡을 사람이 없다' }));
    const text = el('div', 'succ-text');
    text.append(el('strong', undefined, title), ...lines.map((l) => el('span', undefined, l)));
    box.append(text);
    return box;
  };
  const arrow = (text: string): HTMLElement => {
    const a = el('div', 'succ-arrow');
    a.append(el('span', undefined, text));
    return a;
  };
  const chain = el('div', 'succ-chain', undefined, { title: '분대장이 일어나면 지휘는 바로 돌아온다' });
  chain.append(
    step('is-lead', officers[0], '분대장', ['병과의 명령', '계급 보너스 100%']),
    arrow(`쓰러지면 ${S.delaySec}초 뒤`),
    step('is-acting', officers[1], '다음 장교가 대행', [`계급 보너스 ${Math.round(S.share * 100)}%`, `명령 간격 ×${S.intervalMul}`]),
    arrow('장교가 없으면'),
    step('is-acting is-sergeant', sergeant, `${RANK_NAMES[S.minRank]}이 대행`, ['계급 보너스 없음', `명령 ${Math.round(COMMAND.interval[4] * S.intervalMul)}초마다`]),
  );
  return chain;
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

/** 효과를 받는 대원: 이름을 명단에서 찾아 얼굴로 바꾼다 (같은 이름은 차례로 맞춘다) */
function targetFaces(vm: BaseViewModel, names: readonly string[]): SoldierRecord[] {
  const left = [...vm.roster];
  const out: SoldierRecord[] = [];
  for (const n of names) {
    const i = left.findIndex((s) => s.name === n);
    if (i >= 0) out.push(...left.splice(i, 1));
  }
  return out;
}

/**
 * 훈련 과정: 한 번 이수하면 캠페인 끝까지 효과. 협정 할인이면 표식으로 알린다.
 * 왼쪽에 장면과 효과를 받는 대원의 얼굴, 오른쪽에 이름·효과·조건·비용. 여섯 과정이 내리지 않고 한 화면에 들게 낮은 카드로 짠다
 */
function trainingCard(vm: BaseViewModel, t: TrainingRow, cb: BaseCallbacks): HTMLElement {
  const ok = t.state === 'available' && canAfford(vm.materials, t.cost);
  const card = el('div', `training-row state-${t.state}${ok ? ' ready' : ''}`);
  card.dataset.training = t.id;
  const side = el('div', 'tr-side');
  const main = el('div', 'tr-main');
  const head = el('div', 'training-name');
  head.append(el('strong', undefined, t.name));
  if (t.state === 'done') head.append(el('span', 'ui-tag tone-safe', '이수'));
  side.append(scene(t.id, card));
  main.append(head, el('span', 'training-effect', t.desc));
  if (t.target) {
    // 효과를 받는 대원은 장면 아래에 얼굴로 세운다
    const who = el('div', 'training-target');
    who.append(el('b', undefined, `대상: ${t.target.label}`));
    const list = targetFaces(vm, t.target.names);
    if (list.length > 0) who.append(faces(list));
    side.append(who);
  }
  card.append(side, main);
  if (t.state === 'done') return card;
  // 과정을 여는 장교가 있으면 이름 옆에 얼굴과 계급장으로, 없으면 모자란 조건을 적는다
  const minRank = findTraining(t.id)?.minRank;
  const opener = minRank === undefined ? undefined : vm.roster.filter((s) => s.rank >= minRank).sort((a, b) => b.rank - a.rank)[0];
  const needs = ownNeeds(t.needs ?? [{ text: t.requirement, met: t.state === 'available' }]);
  if (opener) {
    const text = `여는 장교: ${opener.name} ${RANK_NAMES[opener.rank]}`;
    const by = el('span', 'training-opener', undefined, { title: text, role: 'img', 'aria-label': text });
    by.append(face(opener), rankBadge(opener.rank));
    head.append(by);
  }
  const lacking = opener ? needs.filter((n) => !n.met) : needs;
  if (lacking.length > 0) main.append(needList(lacking));
  const help = t.state === 'available' ? costHelp(vm, t.cost) : null;
  if (help) main.append(help);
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
  main.append(foot);
  return card;
}

export function renderTraining(vm: BaseViewModel, _ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', `base-section training${visualSettings().reduceMotion ? ' no-motion' : ''}`);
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
  sec.append(ordersBlock(vm));
  // 출격 인원: 사람 모양 칸. 다음에 열 자리는 따로 표시한다
  const slots = el('div', 'squad-size', undefined, { role: 'img', 'aria-label': `출격 인원 ${vm.squadSize}명, 최대 ${SQUAD_SIZE.max}명` });
  for (let i = 0; i < SQUAD_SIZE.max; i++) slots.append(el('i', i < vm.squadSize ? 'on' : i === vm.squadSize ? 'next' : undefined));
  const upgrades = el('div', 'upgrade-list');
  for (const u of vm.squadUpgrades) upgrades.append(upgradeRow(vm, u, cb));
  const expand = el('div', 'squad-expand');
  expand.append(upgrades);
  // 지휘 승계와 분대 확장을 한 줄에 나란히: 화면이 한 층 낮아져 훈련 과정이 내리지 않고 보인다
  const duo = el('div', 'tr-duo');
  const left = el('div', 'tr-duo-col succ-block');
  left.append(groupHead('지휘 승계', '분대장이 쓰러졌을 때'), successionChain(vm));
  const right = el('div', 'tr-duo-col');
  // 사람 모양 칸은 제목 줄에 선다 (지금 몇 명인지가 제목이다)
  const sizeHead = groupHead('분대 확장', `지금 ${vm.squadSize}명, 최대 ${SQUAD_SIZE.max}명`);
  sizeHead.append(slots);
  right.append(sizeHead, expand);
  duo.append(left, right);
  sec.append(duo);
  if (vm.trainings) {
    const grid = el('div', 'training-projects');
    const order = { available: 0, locked: 1, done: 2 } as const;
    for (const t of [...list].sort((a, b) => order[a.state] - order[b.state])) grid.append(trainingCard(vm, t, cb));
    sec.append(groupHead('훈련 과정', '한 번 이수하면 캠페인 끝까지'), grid);
  }
  return sec;
}
