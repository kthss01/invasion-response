// 기지 정비소 화면: 제작(목록 + 고른 장비 상세 + 창고), 개량 공방, 협약 납품과 위성. 순수 렌더 함수이고 행동은 콜백으로만 알린다.
// 결정 57: 무엇을 왜 만드는지(좋아지는 수치), 무엇이 모자라고 어디서 얻는지가 먼저 보이게 한다.
import { withCellText } from '../../content/cellText';
import { itemName } from '../../content/content';
import type { FoundryView } from '../../meta/foundry';
import { costChip, costChips, costTable, facilityHead, fold, groupHead, guideCard, meter, needList, picture, shortKeys, sourceList } from './facilityParts';
import { canAfford, craftAtMax, foundryShortageText, gearAvailable, researchName, satelliteOrderBlocks, type BaseUiState, type BaseViewModel, type CouncilRequestRow, type CraftGroup, type CraftView, type EngTab, type SatelliteOrderView } from './model';
import { renderMechBench } from './mechPanel';
import { type BaseCallbacks, button, el, rushFor } from './viewParts';

const GROUP_NAMES: Record<CraftGroup, string> = { artifact: '스토리 제작품', weapon: '무기', armor: '방어구', item: '소형 장비' };
const GROUP_ORDER: readonly CraftGroup[] = ['artifact', 'armor', 'item', 'weapon'];

/** 처음 들어온 사람을 위한 한 줄 (결정 68) */
const BENCH_GUIDE: Record<EngTab, string> = {
  craft: '왼쪽에서 장비를 고르고 오른쪽에서 확인한 뒤 만든다. 만든 장비는 출격 준비에서 대원에게 끼운다. 대원이 전사하면 낀 장비도 잃는다.',
  mech: '기갑병의 슈트와 회전식 기관포를 만든다. 슈트를 한 단계 올릴 때마다 능력을 하나 고른다. 만들면 바로 입는다.',
  foundry: '이미 쓰는 장비의 성능을 한꺼번에 올린다. 시작해 두면 시간이 흐르며 끝나고, 모든 대원에게 적용된다.',
  supply: '협약 나라가 부탁한 물건을 보내 보상을 받고, 지역을 지켜볼 위성을 주문한다.',
};

const craftable = (vm: BaseViewModel, c: CraftView): boolean => c.unlocked && !craftAtMax(c) && canAfford(vm.materials, c.cost);

export function renderEngineering(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section engineering');
  const ready = vm.crafts.filter((c) => craftable(vm, c)).length;
  const working = vm.foundry?.filter((f) => f.status === 'active').length ?? 0;
  const canStart = vm.foundry?.filter((f) => f.status === 'available').length ?? 0;
  const hasFoundry = vm.foundry !== undefined && !vm.foundry.some((f) => f.shortages.some((s) => s.kind === 'facility'));
  const head = facilityHead(
    'engineering',
    '정비소',
    '',
    [
      { ground: 'engineering', name: '정비 본부' },
      ...(vm.foundry ? [{ facility: 'foundry' as const, built: hasFoundry, name: '개량 공방' }] : []),
    ],
    [
      ...(vm.engineers !== undefined ? [{ label: '기술자', value: `${vm.engineers}명` }] : []),
      { label: '지금 제작 가능', value: `${ready}종`, tone: ready > 0 ? ('safe' as const) : undefined },
      ...(vm.foundry ? [{ label: '진행 중인 개량', value: `${working}건` }] : []),
    ],
    { research: false, engineering: working > 0, foundry: working > 0 },
  );

  const requests = vm.councilRequests?.length ?? 0;
  const tabs: { id: EngTab; name: string; note: string; show: boolean }[] = [
    { id: 'craft', name: '제작', note: `${ready}종 가능`, show: true },
    { id: 'mech', name: '기갑', note: `기갑병 ${vm.mech?.units.length ?? 0}명`, show: vm.mech?.open ?? false },
    { id: 'foundry', name: '개량 공방', note: working > 0 ? `${working}건 진행` : `${canStart}건 가능`, show: vm.foundry !== undefined },
    { id: 'supply', name: '납품과 위성', note: requests > 0 ? `요청 ${requests}건` : '요청 없음', show: vm.councilRequests !== undefined || vm.satellites !== undefined },
  ];
  const tab = tabs.find((t) => t.show && t.id === ui.engTab)?.id ?? 'craft';
  const bar = el('div', 'eng-tabs', undefined, { role: 'tablist', 'aria-label': '정비소 작업대' });
  for (const t of tabs) {
    if (!t.show) continue;
    const b = button('', () => cb.onEngTab?.(t.id), `eng-tab${t.id === tab ? ' on' : ''}`);
    b.dataset.eng = t.id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(t.id === tab));
    b.append(el('span', undefined, t.name), el('small', undefined, t.note));
    bar.append(b);
  }
  const guide = el('p', 'subtitle eng-guide');
  guide.append(el('b', undefined, '여기서 하는 일 '), BENCH_GUIDE[tab]);
  head.querySelector('.fac-title .subtitle')?.replaceWith(guide);
  sec.append(head, bar);

  if (tab === 'foundry' && vm.foundry) sec.append(renderFoundry(vm, vm.foundry, ui, cb, hasFoundry));
  else if (tab === 'mech') sec.append(renderMechBench(vm, cb));
  else if (tab === 'supply') {
    const split = el('div', 'fac-split even');
    if (vm.councilRequests) split.append(renderCouncilRequests(vm.councilRequests, cb));
    if (vm.satellites) split.append(renderSatellites(vm, vm.satellites, cb));
    sec.append(split);
  } else sec.append(renderCraft(vm, ui, cb));
  return sec;
}

// ---------- 제작 ----------

/** 목록 순서: 스토리 먼저, 지금 만들 수 있는 것, 나머지. 같은 급이면 원래 순서 */
function craftSort(vm: BaseViewModel, list: readonly CraftView[]): CraftView[] {
  const score = (c: CraftView): number => (c.story ? 2 : 0) + (craftable(vm, c) ? 1 : 0);
  return list.map((c, i) => ({ c, i })).sort((a, b) => score(b.c) - score(a.c) || a.i - b.i).map((x) => x.c);
}

/** 한 줄 요약: 좋아지는 수치가 있으면 수치, 없으면 설명 */
function craftSummary(c: CraftView): string {
  const ups = c.chips?.filter((x) => x.delta === 'up').map((x) => `${x.text} ▲`);
  if (ups && ups.length > 0) return ups.join(' · ');
  // 수치가 있으면 수치로, 재사용 시간뿐이면 설명으로
  const nums = c.effects?.filter((t) => !t.startsWith('재사용')) ?? [];
  return nums.length > 0 ? nums.join(' · ') : c.desc;
}

function craftRow(vm: BaseViewModel, c: CraftView, picked: boolean, cb: BaseCallbacks): HTMLElement {
  const full = craftAtMax(c);
  const ok = craftable(vm, c);
  const row = el('div', `craft-row${c.unlocked ? '' : ' locked'}${picked ? ' picked' : ''}${ok ? ' ready' : ''}`, undefined, { tabindex: '0', 'aria-current': String(picked) });
  row.dataset.craft = c.id;
  row.addEventListener('click', () => cb.onPickCraft?.(c.id));
  row.addEventListener('keydown', (e) => {
    if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    cb.onPickCraft?.(c.id);
  });
  const info = el('div', 'craft-info');
  const name = el('strong', undefined, c.name);
  if (c.story) name.append(el('span', 'ui-tag tone-caution', '스토리'));
  const why = !c.unlocked ? (c.research?.length ? `연구 필요: ${c.research.join(', ')}` : '연구 필요') : full ? `보유 ${c.owned} / ${c.max} — 더 만들 수 없다` : craftSummary(c);
  info.append(name, el('span', 'craft-why', why));
  const make = button(full ? '보유 중' : '제작', () => cb.onCraft(c.id), 'ui-btn craft-go', !ok);
  make.addEventListener('click', (e) => e.stopPropagation());
  row.append(picture(c.id, 'row'), info, el('span', 'craft-stock', c.owned !== undefined ? `재고 ${c.owned}` : ''), costChips(c.cost, vm.materials), make);
  return row;
}

function renderCraft(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const open = craftSort(vm, vm.crafts.filter((c) => c.unlocked));
  const locked = vm.crafts.filter((c) => !c.unlocked);
  const picked = vm.crafts.find((c) => c.id === ui.craftId) ?? open[0] ?? locked[0];
  const split = el('div', 'fac-split');
  const list = el('div', 'craft-list');
  for (const g of GROUP_ORDER) {
    const rows = open.filter((c) => (c.group ?? 'item') === g);
    if (rows.length === 0) continue;
    list.append(groupHead(GROUP_NAMES[g], `${rows.filter((c) => craftable(vm, c)).length} / ${rows.length} 제작 가능`));
    for (const c of rows) list.append(craftRow(vm, c, c === picked, cb));
  }
  if (locked.length > 0) list.append(fold('craft-locked', `연구가 필요한 장비 ${locked.length}종`, ui, cb, locked.map((c) => craftRow(vm, c, c === picked, cb))));
  const side = el('div', 'fac-side');
  if (picked) side.append(craftDetailCard(vm, picked, cb));
  list.append(stockGrid(vm, cb));
  split.append(list, side);
  return split;
}

/** 고른 장비: 좋아지는 수치 → 재료 표 → 얻는 곳 → 제작 */
function craftDetailCard(vm: BaseViewModel, c: CraftView, cb: BaseCallbacks): HTMLElement {
  const card = el('div', 'ui-card craft-detail');
  card.dataset.detail = c.id;
  // 큰 그림 바로 아래 이름: 무엇인지가 먼저 보인다 (결정 68)
  const title = el('div', 'craft-title');
  title.append(el('h3', 'ui-title', c.name), el('span', 'fac-dim', GROUP_NAMES[c.group ?? 'item']));
  card.append(picture(c.id, 'large'), title, el('p', 'ui-text', c.desc));
  const facts = el('dl', 'craft-facts');
  const fact = (k: string, v: string | undefined): void => {
    if (v) facts.append(el('dt', undefined, k), el('dd', undefined, v));
  };
  if (c.group !== 'artifact') fact('쓰는 대원', c.classes?.length ? c.classes.join(', ') : '모든 병과');
  fact('쓰는 곳', c.use);
  fact('지금 낀 것', c.now);
  if (facts.childElementCount > 0) card.append(facts);
  if (c.chips && c.chips.length > 0) {
    const box = el('div', 'gun-stats craft-stats');
    for (const x of c.chips) {
      const chip = el('span', `gun-stat${x.delta ? ` ${x.delta}` : ''}`, x.delta ? `${x.text} ${x.delta === 'up' ? '▲' : '▼'}` : x.text);
      chip.dataset.stat = x.key;
      box.append(chip);
    }
    card.append(box);
    if (c.versus) card.append(el('p', 'craft-versus', `비교: ${c.versus}`));
  } else if (c.effects && c.effects.length > 0) {
    const box = el('div', 'gun-stats craft-stats');
    for (const t of c.effects) box.append(el('span', 'gun-stat up', t));
    card.append(box);
  }
  card.append(costTable(c.cost, vm.materials));
  if (!c.unlocked) card.append(needList((c.research ?? ['필요한 연구']).map((r) => ({ text: `연구 「${r}」`, met: false }))));
  else {
    const src = sourceList(vm, shortKeys(vm, c.cost));
    if (src) card.append(src);
  }
  const full = craftAtMax(c);
  card.append(button(full ? '이미 가지고 있다' : `${c.name} 제작`, () => cb.onCraft(c.id), 'ui-btn primary craft-make', !craftable(vm, c)));
  return card;
}

/** 창고: 가진 것만. 여유 = 아무도 장착하지 않은 수 */
/** 창고: 만들어 둔 장비를 그림으로. 누르면 그 장비의 상세를 본다 */
function stockGrid(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'inventory');
  const owned = [...vm.armors, ...vm.items].filter((g) => g.owned !== null && g.owned > 0);
  box.append(groupHead('창고', '여유 / 보유'));
  if (owned.length === 0) box.append(el('p', 'ui-text', '따로 만든 장비가 없다. 기본 방탄복과 기본 총은 늘 지급된다.'));
  const grid = el('div', 'inv-grid');
  for (const g of owned) {
    const free = Math.max(0, gearAvailable(vm, g.id, null));
    const r = button('', () => cb.onPickCraft?.(g.id), 'inv-row', !vm.crafts.some((c) => c.id === g.id));
    r.title = g.desc;
    const text = el('span', 'inv-text');
    text.append(el('span', undefined, g.name), el('b', free > 0 ? undefined : 'tone-caution', `${free} / ${g.owned}`));
    r.append(picture(g.id, 'row'), text);
    grid.append(r);
  }
  box.append(grid);
  return box;
}

// ---------- 협약 요청 ----------

/** 협약 요청 납품 (04 3.6): 지역이 요구한 재료·위성을 기한 안에 넘기면 자금·인력 보상과 공포 −1 */
function renderCouncilRequests(list: readonly CouncilRequestRow[], cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'council-requests');
  box.append(groupHead('협약 요청', `${list.length}건`));
  if (list.length === 0) box.append(el('p', 'ui-text', '지금 들어온 협약 요청이 없다. 요청은 지구본에 카드로 도착한다.'));
  for (const r of list) {
    const urgent = r.daysLeft <= 3;
    const row = el('div', `request-row${r.block ? ' blocked' : ''}${urgent ? ' urgent' : ''}`);
    row.dataset.request = r.id;
    const info = el('div', 'foundry-info');
    info.append(
      el('span', `ui-tag ${urgent ? 'tone-risk' : 'tone-caution'}`, `${urgent ? '시한 임박 · ' : ''}${r.daysLeft}일 남음`),
      el('strong', undefined, `${r.regionName}: ${r.label}`),
      el('span', 'request-reward', `보상: ${r.rewardText}`),
    );
    if (r.block) info.append(el('span', 'tone-danger foundry-note request-block', r.block));
    if (r.item) row.append(picture(r.item, 'row'));
    const side = el('div', 'foundry-side');
    side.append(el('span', `chip${r.have >= r.quantity ? ' extract' : ''}`, `보유 ${r.have} / ${r.quantity}`));
    if (cb.onFulfillRequest) side.append(button('납품', () => cb.onFulfillRequest?.(r.id), `ui-btn${r.block ? '' : ' primary'} request-fulfill`, r.block !== null));
    row.append(info, side);
    box.append(row);
  }
  return box;
}

// ---------- 위성 ----------

/** 위성 제작 주문 (04 3.4, 06 5.3): 기술자 5+, 한 기당 자금 100, 6일(수량과 무관). 막힌 이유를 버튼 옆에 적는다 */
function renderSatellites(vm: BaseViewModel, s: SatelliteOrderView, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'satellite-order');
  box.append(groupHead('위성 제작', '감시 위성'));
  const head = el('div', 'satellite-head');
  head.append(el('span', 'chip', `창고 ${s.stock}기`), el('span', `chip${s.inUse >= s.capacity ? ' tone-danger' : ''}`, `궤도 ${s.inUse}/${s.capacity}기`), el('span', 'chip', `기술자 ${s.engineers}명`));
  const card = el('div', 'satellite-row');
  const info = el('div', 'foundry-info');
  info.append(el('span', 'subtitle', '궤도에 올리면 그 지역의 공포가 내려가고 비행체 탐지와 월간 지원이 늘어난다. 발사는 지구본에서 한다.'), head);
  const blocks1 = satelliteOrderBlocks(s, 1);
  if (blocks1.length > 0) info.append(el('span', 'tone-danger foundry-note satellite-block', blocks1.join(' · ')));
  if (s.inUse + s.stock >= s.capacity) info.append(el('span', 'foundry-note satellite-cap', '위성 통신소 용량이 찼다 — 더 올리려면 기지 건설로 통신소를 늘려야 한다'));
  const side = el('div', 'foundry-side');
  side.append(costChip('sample', 'chip', `한 기당 에너지 시료 ${s.unitCost}`), el('span', 'fac-dim', `${s.days}일 · 기술자 ${s.minEngineers}명 이상`));
  if (cb.onOrderSatellite) {
    for (const q of [1, 2]) {
      const blocked = satelliteOrderBlocks(s, q).length > 0;
      const b = button(`${q}기 주문 (${s.unitCost * q})`, () => cb.onOrderSatellite?.(q), 'ui-btn satellite-order-btn', blocked);
      b.dataset.qty = String(q);
      side.append(b);
    }
  }
  card.append(picture('satellite', 'large'), info, side);
  box.append(card);
  if (s.orders.length > 0) {
    const list = el('div', 'satellite-orders');
    for (const o of s.orders) {
      const r = el('div', 'satellite-order-row');
      r.append(el('span', 'chip shield', `제작 중 ${o.quantity}기`), el('span', 'fac-dim', `${o.daysLeft}일 남음 / ${o.days}일`), meter(1 - o.daysLeft / Math.max(1, o.days)));
      const rush = rushFor(vm, cb, `satellite:${o.id}`);
      if (rush) r.append(rush);
      list.append(r);
    }
    box.append(list);
  }
  return box;
}

// ---------- 개량 공방 ----------

const FOUNDRY_STATE_NAMES = { done: '완료', active: '진행 중', available: '시작 가능', blocked: '조건 부족', locked: '잠김' } as const;
const FOUNDRY_TONES = { done: 'tone-safe', active: 'tone-ally', available: 'tone-action', blocked: 'tone-risk', locked: '' } as const;

/** 개량 공방 (06 6절): 과제 16개. 동시 진행 제한 없음, 기술자는 공유, 시작할 때 비용 전부, 취소하면 50% 환불 */
function renderFoundry(vm: BaseViewModel, list: readonly FoundryView[], ui: BaseUiState, cb: BaseCallbacks, hasFacility: boolean): HTMLElement {
  const box = el('div', 'foundry');
  if (!hasFacility)
    box.append(
      guideCard('alert', '개량 공방이 없다', '기지 건설로 개량 공방을 지으면 아래 과제를 시작할 수 있다.', cb.onOpenBuild ? { label: '기지 건설로', run: () => cb.onOpenBuild?.() } : undefined),
    );
  const head = el('div', 'foundry-head');
  if (vm.engineers !== undefined) head.append(el('span', 'chip', `기술자 ${vm.engineers}명`));
  head.append(el('span', 'fac-dim', '여러 과제를 함께 돌릴 수 있다. 끝난 개량은 공방이 있는 동안만 효과가 있다.'));
  box.append(head);
  const rows = (s: FoundryView['status'][]): HTMLElement[] => list.filter((f) => s.includes(f.status)).map((f) => foundryRow(vm, f, cb));
  const section = (title: string, items: HTMLElement[]): void => {
    if (items.length > 0) box.append(groupHead(title, `${items.length}건`), ...items);
  };
  section('진행 중', rows(['active']));
  section('지금 시작할 수 있는 개량', rows(['available']));
  section('조건이 모자란 개량', rows(['blocked']));
  const done = rows(['done']);
  if (done.length > 0) box.append(fold('foundry-done', `끝난 개량 ${done.length}건`, ui, cb, done));
  const locked = rows(['locked']);
  if (locked.length > 0) box.append(fold('foundry-locked', `연구가 필요한 개량 ${locked.length}건`, ui, cb, locked));
  return box;
}

function foundryRow(vm: BaseViewModel, f: FoundryView, cb: BaseCallbacks): HTMLElement {
  const row = el('div', `foundry-row state-${f.status}${f.status === 'done' && !f.effectOn ? ' off' : ''}`);
  row.dataset.foundry = f.def.id;
  const info = el('div', 'foundry-info');
  const name = el('strong', undefined, f.def.name);
  name.append(el('span', `ui-tag ${FOUNDRY_TONES[f.status]}`.trim(), FOUNDRY_STATE_NAMES[f.status]));
  row.append(picture(f.def.id, 'row'));
  info.append(name, el('span', 'subtitle', withCellText(f.def).description));
  if (f.status === 'locked') info.append(el('span', 'foundry-note', `연구 필요: ${researchName(f.def.prereq)}`));
  if (f.status === 'done' && !f.effectOn) info.append(el('span', 'tone-danger foundry-note', '효과 꺼짐 — 개량 공방이 철거됐다'));
  if (f.status === 'blocked') info.append(el('span', 'tone-danger foundry-note', f.shortages.map((s) => foundryShortageText(s, itemName)).join(' · ')));
  if (f.paused) info.append(el('span', 'tone-danger foundry-note', '중단 — 개량 공방이 없어 진행이 멈췄다'));
  row.append(info);
  const side = el('div', 'foundry-side');
  if (f.status === 'active') {
    side.append(el('span', 'fac-dim', `${f.daysLeft ?? f.days}일 남음 / ${f.days}일`), meter(1 - (f.daysLeft ?? f.days) / Math.max(1, f.days)));
    const rush = rushFor(vm, cb, `foundry:${f.def.id}`);
    if (rush) side.append(rush);
    if (cb.onFoundryCancel) side.append(button('취소 (50% 환불)', () => cb.onFoundryCancel?.(f.def.id), 'ui-btn ghost foundry-cancel'));
  } else if (f.status === 'available' || f.status === 'blocked') {
    const cost = el('div', 'foundry-cost');
    cost.append(costChip('sample', 'chip', `에너지 시료 ${f.funds}`));
    for (const [k, n] of Object.entries(f.items)) if (n) cost.append(costChip(k, 'chip', `${itemName(k)} ${n}`));
    side.append(cost, el('span', 'fac-dim', `${f.days}일 · 기술자 ${f.def.minEngineers}명 이상`));
    if (cb.onFoundryStart) side.append(button('개량 시작', () => cb.onFoundryStart?.(f.def.id), 'ui-btn foundry-start', f.status !== 'available'));
  }
  row.append(side);
  return row;
}
