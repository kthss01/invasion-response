// 병영의 파일럿 구역 (결정 89): 지상 대원 명단과 섞지 않고 따로 보인다. 카드를 누르면 복무 기록과 특기 창이 열린다.
import type { CampaignState } from '../../meta/types';
import { pendingPerkRanks } from '../../meta/pilots';
import { pilotCard } from '../hangar/pilotCard';
import type { BaseViewModel } from './model';
import { button, el, type BaseCallbacks } from './viewParts';
import { groupHead } from './facilityParts';

/** 특기를 고를 수 있는 파일럿 수 (메뉴 숫자·할 일) */
export function pilotsWaiting(c: CampaignState | undefined): number {
  return c?.pilots.filter((p) => pendingPerkRanks(p).length > 0).length ?? 0;
}

/** "지상 대원 | 파일럿" 전환 줄. 격납고 정보가 없으면(목업) 그리지 않는다 */
export function barracksSwitch(vm: BaseViewModel, pilots: boolean, cb: BaseCallbacks): HTMLElement | null {
  const c = vm.hangarCampaign;
  if (!c || !cb.onBarracksView) return null;
  const row = el('div', 'barracks-switch', undefined, { role: 'group', 'aria-label': '병영 구역' });
  const waiting = pilotsWaiting(c);
  for (const [on, label, id] of [[false, `지상 대원 ${vm.roster.length}명`, 'soldiers'], [true, `파일럿 ${c.pilots.length}명${waiting ? ` · 특기 ${waiting}` : ''}`, 'pilots']] as const) {
    const b = button(label, () => cb.onBarracksView?.(id), `ui-btn${pilots === on ? ' on' : ' ghost'}`);
    b.dataset.barracks = id;
    b.setAttribute('aria-pressed', String(pilots === on));
    row.append(b);
  }
  return row;
}

export function renderPilotBarracks(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const c = vm.hangarCampaign!;
  const box = el('div', 'pilot-barracks');
  const head = groupHead('요격기 파일럿', `${c.pilots.length}명`);
  head.append(button('격납고로', () => cb.onTab('hangar'), 'ui-btn'));
  const list = el('div', 'hg-pilots');
  for (const p of c.pilots) list.append(pilotCard(p, c.interceptors.find((i) => i.id === p.interceptorId)?.name ?? null, (id) => cb.onOpenPilot?.(id)));
  box.append(head, el('p', 'subtitle', '파일럿은 공중전에만 나간다. 지상 작전 분대에는 넣을 수 없다.'), list);
  if (c.interceptorMemorial.length > 0) box.append(el('p', 'subtitle', `잃은 요격기 ${c.interceptorMemorial.map((x) => `${x.name}(모선 격추 ${x.kills})`).join(' · ')}`));
  return box;
}
