// 기지 정비소 화면: 재고, 제작, 협약 요청 납품, 위성 제작, 개량 공방. 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { itemName } from '../../content/content';
import type { FoundryView } from '../../meta/foundry';
import { canAfford, craftAtMax, foundryShortageText, gearAvailable, researchName, satelliteOrderBlocks, type BaseViewModel, type CouncilRequestRow, type SatelliteOrderView } from './model';
import { type BaseCallbacks, el, button, costView, sectionHead } from './viewParts';

export function renderEngineering(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section engineering');
  sec.append(sectionHead('정비소', '장착한 장비는 다른 대원이 쓸 수 없다. 전사하면 장비도 잃는다.'));
  const inv = el('div', 'inventory');
  inv.append(el('span', 'term-label', '■ 재고'));
  for (const g of [...vm.armors, ...vm.items]) {
    const left = gearAvailable(vm, g.id, null);
    const r = el('div', 'inv-row');
    r.append(
      el('strong', undefined, g.name),
      el('span', 'subtitle', g.desc),
      el('span', 'inv-count', g.owned === null ? '기본 지급' : `보유 ${g.owned} · 여유 ${Math.max(0, left)}`),
    );
    inv.append(r);
  }
  const craft = el('div', 'craft-list');
  craft.append(el('span', 'term-label', '■ 제작'));
  for (const c of vm.crafts) {
    const r = el('div', `craft-row${c.unlocked ? '' : ' locked'}`);
    r.dataset.craft = c.id;
    const full = craftAtMax(c);
    r.append(el('strong', undefined, c.name), el('span', 'subtitle', !c.unlocked ? '연구 필요' : full ? `보유 ${c.owned} / ${c.max} — 더 만들 수 없다` : c.desc), costView(c.cost, vm.materials));
    r.append(button(full ? '보유 중' : '제작', () => cb.onCraft(c.id), '', !c.unlocked || full || !canAfford(vm.materials, c.cost)));
    craft.append(r);
  }
  const split = el('div', 'eng-split');
  split.append(inv, craft);
  sec.append(split);
  if (vm.councilRequests) sec.append(renderCouncilRequests(vm.councilRequests, cb));
  if (vm.satellites) sec.append(renderSatellites(vm.satellites, cb));
  if (vm.foundry) sec.append(renderFoundry(vm, vm.foundry, cb));
  return sec;
}

/** 협약 요청 납품 (04 3.6): 지역이 요구한 재료·위성을 기한 안에 넘기면 자금·인력 보상과 공포 −1 */
function renderCouncilRequests(list: readonly CouncilRequestRow[], cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'council-requests');
  const head = el('div', 'satellite-head');
  head.append(el('span', 'term-label', '■ 협약 요청'), el('span', 'chip', `${list.length}건`));
  box.append(head);
  if (list.length === 0) box.append(el('p', 'subtitle', '지금 들어온 협약 요청이 없다. 요청은 지구 상황판에 카드로 도착한다.'));
  for (const r of list) {
    const row = el('div', `request-row${r.block ? ' blocked' : ''}${r.daysLeft <= 3 ? ' urgent' : ''}`);
    row.dataset.request = r.id;
    const info = el('div', 'foundry-info');
    info.append(el('span', 'term-label', `${r.regionName} 요청 · ${r.daysLeft}일 남음`), el('strong', undefined, r.label), el('span', 'request-reward', `보상: ${r.rewardText}`));
    if (r.block) info.append(el('span', 'tone-danger foundry-note request-block', r.block));
    const side = el('div', 'foundry-side');
    side.append(el('span', `chip${r.have >= r.quantity ? ' extract' : ''}`, `보유 ${r.have} / ${r.quantity}`));
    if (cb.onFulfillRequest) side.append(button('납품', () => cb.onFulfillRequest?.(r.id), 'request-fulfill', r.block !== null));
    row.append(info, side);
    box.append(row);
  }
  return box;
}

/** 위성 제작 주문 (04 3.4, 06 5.3): 기술자 5+, 한 기당 자금 100, 12일(수량과 무관). 막힌 이유를 버튼 옆에 적는다 */
function renderSatellites(s: SatelliteOrderView, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'satellite-order');
  const head = el('div', 'satellite-head');
  head.append(
    el('span', 'term-label', '■ 위성 제작'),
    el('span', 'chip', `창고 ${s.stock}기`),
    el('span', `chip${s.inUse >= s.capacity ? ' tone-danger' : ''}`, `궤도 ${s.inUse}/${s.capacity}기`),
    el('span', 'chip', `기술자 ${s.engineers}명`),
  );
  box.append(head);
  const row = el('div', 'satellite-row');
  const info = el('div', 'foundry-info');
  info.append(
    el('strong', undefined, '감시 위성'),
    el('span', 'subtitle', '궤도에 올리면 그 지역의 공포가 내려가고 비행체 탐지와 월간 지원이 늘어난다. 발사는 지구 상황판에서 한다.'),
  );
  const blocks1 = satelliteOrderBlocks(s, 1);
  if (blocks1.length > 0) info.append(el('span', 'tone-danger foundry-note satellite-block', blocks1.join(' · ')));
  if (s.inUse + s.stock >= s.capacity) info.append(el('span', 'foundry-note satellite-cap', `위성 통신소 용량이 찼다 — 더 올리려면 기지 건설로 통신소를 늘려야 한다`));
  row.append(info);
  const side = el('div', 'foundry-side');
  const cost = el('div', 'foundry-cost');
  cost.append(el('span', 'chip', `한 기당 에너지 시료 ${s.unitCost}`), el('span', 'term-label', `${s.days}일 · 기술자 ${s.minEngineers}+`));
  side.append(cost);
  if (cb.onOrderSatellite) {
    for (const q of [1, 2]) {
      const blocked = satelliteOrderBlocks(s, q).length > 0;
      const b = button(`${q}기 주문 (${s.unitCost * q})`, () => cb.onOrderSatellite?.(q), 'satellite-order-btn', blocked);
      b.dataset.qty = String(q);
      side.append(b);
    }
  }
  row.append(side);
  box.append(row);
  if (s.orders.length > 0) {
    const list = el('div', 'satellite-orders');
    for (const o of s.orders) {
      const r = el('div', 'satellite-order-row');
      const bar = el('div', 'mini-bar wide');
      const fill = el('div', 'mini-fill');
      fill.style.width = `${(1 - o.daysLeft / Math.max(1, o.days)) * 100}%`;
      bar.append(fill);
      r.append(el('span', 'chip shield', `제작 중 ${o.quantity}기`), el('span', 'term-label', `${o.daysLeft}일 남음 / ${o.days}일`), bar);
      list.append(r);
    }
    box.append(list);
  }
  return box;
}

const FOUNDRY_STATE_NAMES = { done: '완료', active: '진행 중', available: '시작 가능', blocked: '조건 부족', locked: '잠김' } as const;

/** 개량 공방 (06 6절): 과제 16개. 동시 진행 제한 없음, 기술자는 공유, 시작할 때 비용 전부, 취소하면 50% 환불 */
function renderFoundry(vm: BaseViewModel, list: readonly FoundryView[], cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'foundry');
  const head = el('div', 'foundry-head');
  head.append(el('span', 'term-label', '■ 개량 공방'));
  if (vm.engineers !== undefined) head.append(el('span', 'chip', `기술자 ${vm.engineers}명`));
  const noFacility = list.some((f) => f.shortages.some((s) => s.kind === 'facility'));
  if (noFacility) head.append(el('span', 'tone-danger foundry-warn', '개량 공방이 없다 — 지휘실에서 기지 건설로 지어야 과제를 시작할 수 있다'));
  box.append(head);
  const rows = el('div', 'foundry-list');
  for (const f of list) {
    const row = el('div', `foundry-row state-${f.status}${f.status === 'done' && !f.effectOn ? ' off' : ''}`);
    row.dataset.foundry = f.def.id;
    const chipCls = f.status === 'done' ? 'extract' : f.status === 'active' ? 'shield' : f.status === 'available' ? 'goal' : '';
    row.append(el('span', `chip ${chipCls}`.trim(), FOUNDRY_STATE_NAMES[f.status]));
    const info = el('div', 'foundry-info');
    info.append(el('strong', undefined, f.def.name));
    if (f.status === 'locked') {
      info.append(el('span', 'subtitle', `연구 필요: ${researchName(f.def.prereq)}`));
    } else {
      info.append(el('span', 'subtitle', f.def.description));
      if (f.status === 'done' && !f.effectOn) info.append(el('span', 'tone-danger foundry-note', '효과 꺼짐 — 개량 공방이 철거됐다'));
      if (f.status === 'blocked') {
        const why = f.shortages.map((s) => foundryShortageText(s, itemName)).join(' · ');
        info.append(el('span', 'tone-danger foundry-note', why));
      }
      if (f.paused) info.append(el('span', 'tone-danger foundry-note', '중단 — 개량 공방이 없어 진행이 멈췄다'));
    }
    row.append(info);
    const side = el('div', 'foundry-side');
    if (f.status === 'active') {
      const bar = el('div', 'mini-bar wide');
      const fill = el('div', 'mini-fill');
      fill.style.width = `${(1 - (f.daysLeft ?? f.days) / Math.max(1, f.days)) * 100}%`;
      bar.append(fill);
      side.append(el('span', 'term-label', `${f.daysLeft ?? f.days}일 남음 / ${f.days}일`), bar);
      if (cb.onFoundryCancel) side.append(button('취소 (50% 환불)', () => cb.onFoundryCancel?.(f.def.id), 'foundry-cancel'));
    } else if (f.status === 'available' || f.status === 'blocked') {
      const cost = el('div', 'foundry-cost');
      cost.append(el('span', 'chip', `에너지 시료 ${f.funds}`));
      for (const [k, n] of Object.entries(f.items)) if (n) cost.append(el('span', 'chip', `${itemName(k)} ${n}`));
      cost.append(el('span', 'term-label', `${f.days}일 · 기술자 ${f.def.minEngineers}+`));
      side.append(cost);
      if (cb.onFoundryStart) side.append(button('개량 시작', () => cb.onFoundryStart?.(f.def.id), 'foundry-start', f.status !== 'available'));
    }
    row.append(side);
    rows.append(row);
  }
  box.append(rows);
  box.append(el('p', 'subtitle', '과제는 여러 개를 함께 돌릴 수 있다. 작전 1회(3일)마다 연구와 함께 진행된다. 완료한 개량은 개량 공방이 있을 때만 효과가 있다.'));
  return box;
}
