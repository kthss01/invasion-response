// 기지 연구실 화면 (결정 57): 지금 하는 연구와 끝나면 열리는 것, 바로 시작할 수 있는 연구, 다음 스토리 작전의 관문.
// 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { WEAPON_TIER_NAMES } from '../../content/content';
import { costChips, facilityHead, fold, groupHead, guideCard, meter, needList, shortKeys, sourceList } from './facilityParts';
import { canAfford, costEntries, type BaseUiState, type BaseViewModel, type ResearchView, type StoryGateView } from './model';
import { type BaseCallbacks, button, el } from './viewParts';

const isQueued = (r: ResearchView): boolean => r.queuePos !== undefined || (r.note?.startsWith('대기열') ?? false);
const affordable = (vm: BaseViewModel, r: ResearchView): boolean => r.blocked !== true && canAfford(vm.materials, r.cost);

/** 스토리에 바로 필요한 것 → 그 앞 연구 → 나머지. 같은 급이면 시작할 수 있는 것 먼저 */
function researchSort(vm: BaseViewModel, list: readonly ResearchView[]): ResearchView[] {
  const weight = (r: ResearchView): number => (r.story === 'gate' ? 0 : r.story === 'path' ? 2 : 4) + (affordable(vm, r) ? 0 : 1);
  return [...list].sort((a, b) => weight(a) - weight(b));
}

function storyTag(r: ResearchView): HTMLElement | null {
  if (!r.story || r.state === 'done') return null;
  return el('span', 'ui-tag tone-caution', r.story === 'gate' ? '스토리 필수' : '스토리로 가는 길');
}

function unlockLine(r: ResearchView): HTMLElement | null {
  if (!r.unlocks || r.unlocks.length === 0) return null;
  const line = el('span', 'research-unlocks');
  line.append(el('b', undefined, r.state === 'done' ? '열림' : '끝나면'), ` ${r.unlocks.join(' · ')}`);
  return line;
}

function researchInfo(r: ResearchView): HTMLElement {
  const info = el('div', 'research-info');
  const name = el('strong', undefined, r.name);
  const tag = storyTag(r);
  if (tag) name.append(tag);
  info.append(name, el('span', 'subtitle', r.desc));
  const un = unlockLine(r);
  if (un) info.append(un);
  return info;
}

function costOf(vm: BaseViewModel, r: ResearchView): HTMLElement | null {
  if (costEntries(r.cost).length === 0 && !r.costItems?.length) return null;
  return costChips(r.cost, vm.materials, r.costItems, vm.shortages);
}

/** 시작하거나 대기열에 넣을 수 있는 연구 한 줄 */
function openRow(vm: BaseViewModel, r: ResearchView, primary: boolean, busy: boolean, queueFull: boolean, cb: BaseCallbacks): HTMLElement {
  const queued = isQueued(r);
  const canQueue = vm.researchQueueMax !== undefined;
  const ok = affordable(vm, r);
  const row = el('div', `research-row state-available${r.story ? ' story' : ''}${ok ? ' ready' : ''}`);
  row.dataset.research = r.id;
  const info = researchInfo(r);
  if (r.note && !queued && r.note !== '재료 부족') info.append(el('span', 'research-note', r.note));
  // 왜 못 누르는지: 재료면 얻는 곳, 자리면 그 이유
  if (!ok) {
    const src = sourceList(vm, shortKeys(vm, r.cost, r.costItems), 1);
    if (src) info.append(src);
    else info.append(el('span', 'research-note tone-risk', '재료가 모자라다'));
  } else if (busy && !canQueue) info.append(el('span', 'research-note', '지금 연구가 끝나야 시작할 수 있다'));
  else if (busy && !queued && queueFull) info.append(el('span', 'research-note', '대기열이 가득 찼다'));
  const go = el('div', 'research-go');
  const cost = costOf(vm, r);
  if (cost) go.append(cost);
  go.append(el('span', 'research-days', r.days === null ? '인력 없음' : r.days !== undefined ? `${r.days}일` : ''));
  const label = !busy ? '연구 시작' : queued ? '먼저 연구' : canQueue ? '대기열에 추가' : '연구 시작';
  const disabled = !ok || (busy && !queued && (!canQueue || queueFull));
  go.append(button(label, () => cb.onResearch(r.id), `ui-btn${primary ? ' primary' : ''}`, disabled));
  row.append(info, go);
  return row;
}

function quietRow(r: ResearchView): HTMLElement {
  const row = el('div', `research-row state-${r.state}${r.story && r.state !== 'done' ? ' story' : ''}`);
  row.dataset.research = r.id;
  row.append(researchInfo(r), el('span', 'research-note', r.state === 'done' ? '완료' : (r.note ?? '조건 미충족')));
  return row;
}

function activeCard(r: ResearchView, queue: readonly ResearchView[]): HTMLElement {
  const card = el('div', `research-row state-active${r.story ? ' story' : ''}`);
  card.dataset.research = r.id;
  const pct = Math.round((r.progress ?? 0) * 100);
  const top = el('div', 'research-now');
  top.append(researchInfo(r), el('b', 'research-left', r.days === null ? '멈춤' : r.days !== undefined ? `${r.days}일 남음` : `${pct}%`));
  card.append(top, meter(r.progress ?? 0));
  if (r.days === null) card.append(el('span', 'research-note tone-risk', '연구 인력이 없어 멈춰 있다 — 과학자를 늘리거나 연구동을 지어야 한다'));
  if (queue.length > 0) card.append(el('span', 'research-note', `이어서: ${queue.map((q, i) => `${i + 1}. ${q.name}`).join('  ')}`));
  return card;
}

function storyGateCard(gate: StoryGateView, cb: BaseCallbacks): HTMLElement {
  const left = gate.needs.filter((n) => !n.met);
  const card = el('div', `ui-card research-gate${left.length === 0 ? ' is-safe' : ''}`);
  card.append(el('span', 'ui-label', `다음 스토리 — ${gate.chapter}장`), el('h3', 'ui-title', gate.title));
  if (gate.needs.length > 0) card.append(needList(gate.needs));
  card.append(el('p', 'fac-dim', left.length === 0 ? '조건을 모두 채웠다. 작전실에서 출격할 수 있다.' : `남은 조건 ${left.length}개`));
  if (left.some((n) => n.kind === 'item')) card.append(button('정비소로', () => cb.onTab('engineering'), 'ui-btn gate-engineering'));
  if (left.some((n) => n.kind === 'facility') && cb.onOpenBuild) card.append(button('기지 건설로', () => cb.onOpenBuild?.(), 'ui-btn gate-build'));
  if (left.length === 0) card.append(button('작전실로', () => cb.onTab('ops'), 'ui-btn gate-missions'));
  return card;
}

export function renderLab(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section lab');
  const active = vm.research.find((r) => r.state === 'active');
  const busy = active !== undefined;
  const open = vm.research.filter((r) => r.state === 'available');
  const queue = open.filter(isQueued).sort((a, b) => (a.queuePos ?? 0) - (b.queuePos ?? 0));
  const queueFull = vm.researchQueueMax !== undefined && queue.length >= vm.researchQueueMax;
  const sorted = researchSort(vm, open.filter((r) => !isQueued(r)));
  const ready = sorted.filter((r) => affordable(vm, r));
  const done = vm.research.filter((r) => r.state === 'done');
  const locked = researchSort(vm, vm.research.filter((r) => r.state === 'locked'));

  sec.append(
    facilityHead(
      'lab',
      '연구실',
      '외계 기술을 분석해 무기·장비·시설을 연다. 연구는 한 번에 하나씩, 시간이 흐르면 진행된다.',
      [{ facility: 'lab', built: true, name: '연구동' }],
      [
        { label: '무기 단계', value: vm.unlockedTiers.map((t) => WEAPON_TIER_NAMES[t]).join(' · ') },
        { label: '끝낸 연구', value: `${done.length}건` },
        ...(vm.researchQueueMax !== undefined ? [{ label: '대기열', value: `${queue.length} / ${vm.researchQueueMax}` }] : []),
      ],
      { research: busy && active.days !== null },
    ),
  );

  const split = el('div', 'fac-split');
  const main = el('div', 'research-list');
  if (active) main.append(groupHead('지금 하는 연구'), activeCard(active, queue));
  else if (ready.length > 0) main.append(guideCard('key', '연구실이 비어 있다', '아래에서 하나를 골라 시작한다. 시간이 흐르는 동안 놀리지 않는 것이 좋다.'));
  else if (open.length > 0) main.append(guideCard('alert', '재료가 모자라 시작할 연구가 없다', '작전에 나가 재료를 모은다.', { label: '작전실로', run: () => cb.onTab('ops') }));
  if (queue.length > 0) {
    main.append(groupHead('대기열', '차례가 오면 저절로 시작하고 그때 재료를 낸다'));
    for (const r of queue) main.append(openRow(vm, r, false, busy, queueFull, cb));
  }
  if (sorted.length > 0) {
    main.append(groupHead(busy ? '다음에 할 수 있는 연구' : ready.length > 0 ? '지금 시작할 수 있는 연구' : '재료를 모으면 시작할 수 있는 연구', `${sorted.length}건 가운데 ${ready.length}건은 재료가 있다`));
    for (const r of sorted) main.append(openRow(vm, r, !busy && r === ready[0], busy, queueFull, cb));
  }
  if (locked.length > 0) main.append(fold('lab-locked', `아직 잠긴 연구 ${locked.length}건`, ui, cb, locked.map(quietRow)));
  if (done.length > 0) main.append(fold('lab-done', `끝낸 연구 ${done.length}건`, ui, cb, done.map(quietRow)));
  split.append(main);
  const side = el('div', 'fac-side');
  if (vm.storyGate) side.append(storyGateCard(vm.storyGate, cb));
  // 스토리에 필요한데 아직 잠긴 연구: 무엇이 앞을 막는지
  const blocked = locked.filter((r) => r.story);
  if (blocked.length > 0) {
    const c = el('div', 'ui-card is-quiet research-path');
    c.append(el('span', 'ui-label', '스토리에 필요하지만 잠긴 연구'));
    for (const r of blocked) {
      const p = el('div');
      p.append(el('strong', undefined, r.name), el('span', 'fac-dim', r.note ?? ''));
      c.append(p);
    }
    side.append(c);
  }
  if (side.childElementCount > 0) split.append(side);
  else split.classList.add('single');
  sec.append(split);
  return sec;
}
