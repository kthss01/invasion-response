// 기지 연구실 화면: 연구 목록과 대기열. 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { WEAPON_TIER_NAMES, itemName } from '../../content/content';
import { canAfford, costEntries, type BaseViewModel } from './model';
import { type BaseCallbacks, el, button, costView, sectionHead } from './viewParts';

const RESEARCH_STATE_NAMES = { locked: '잠김', available: '연구 가능', active: '진행 중', done: '완료' } as const;

export function renderLab(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section lab');
  const busy = vm.research.some((r) => r.state === 'active');
  const queued = vm.research.filter((r) => r.note?.startsWith('대기열')).length;
  const queueFull = vm.researchQueueMax !== undefined && queued >= vm.researchQueueMax;
  sec.append(sectionHead('연구실', `해금된 무기 단계: ${vm.unlockedTiers.map((t) => WEAPON_TIER_NAMES[t]).join(' · ')}`));
  const list = el('div', 'research-list');
  for (const r of vm.research) {
    const row = el('div', `research-row state-${r.state}`);
    row.dataset.research = r.id;
    const info = el('div');
    info.append(el('strong', undefined, r.name), el('span', 'subtitle', r.desc));
    if (r.note) info.append(el('span', 'research-note', r.note));
    row.append(el('span', `chip ${r.state === 'done' ? 'extract' : r.state === 'active' ? 'shield' : ''}`.trim(), RESEARCH_STATE_NAMES[r.state]), info);
    if (r.state === 'active') {
      const bar = el('div', 'mini-bar wide');
      const fill = el('div', 'mini-fill');
      fill.style.width = `${(r.progress ?? 0) * 100}%`;
      bar.append(fill);
      row.append(bar);
    } else if (r.state === 'available') {
      const go = el('div', 'research-go');
      // 기본 3종 비용이 없고 다른 재료만 들면 "무료" 대신 그 재료만 보인다
      if (!r.costItems?.length || costEntries(r.cost).length > 0) go.append(costView(r.cost, vm.materials));
      for (const [k, n] of r.costItems ?? []) go.append(el('span', `chip${r.blocked ? ' tone-danger' : ''}`, `${itemName(k)} ${n}`));
      const isQueued = r.note?.startsWith('대기열') ?? false;
      const canQueue = vm.researchQueueMax !== undefined;
      const label = !busy || isQueued ? '연구 시작' : canQueue ? '대기열에 추가' : '연구 시작';
      const disabled = (busy && !canQueue && !isQueued) || (busy && canQueue && !isQueued && queueFull) || r.blocked === true || !canAfford(vm.materials, r.cost);
      // 연구가 비어 있을 때 시작할 수 있는 연구는 지금 할 일 (주 버튼)
      go.append(button(label, () => cb.onResearch(r.id), !busy && !disabled ? 'primary' : '', disabled));
      row.append(go);
    }
    list.append(row);
  }
  sec.append(list);
  if (busy)
    sec.append(
      el(
        'p',
        'subtitle',
        vm.researchQueueMax !== undefined
          ? `연구는 한 번에 하나씩 진행되고, 대기열(최대 ${vm.researchQueueMax}개)은 차례로 이어진다. 작전 1회(3일)마다 진행된다.`
          : '연구는 한 번에 하나만 진행한다. 작전을 마칠 때마다 진행된다.',
      ),
    );
  return sec;
}
