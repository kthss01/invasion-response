// 분대 장전 버튼의 표시 모델 (결정 73, 분대 설계 12.13). 순수 함수: 상태를 읽기만 한다.
import { canOrderReload } from '../../simulation/reload';
import type { RunState } from '../../simulation/state';

export interface ReloadButtonModel {
  /** full = 받을 대원이 없음, ready = 장전할 수 있음, low = 탄이 부족한 대원이 있음, busy = 명령한 장전이 도는 중 */
  mode: 'full' | 'ready' | 'low' | 'busy';
  label: string;
  title: string;
  /** 지금 누르면 차례를 받을 대원 수 */
  orderable: number;
  /** 장전 중이거나 차례를 기다리는 대원 수 */
  busy: number;
}

const HELP = '한가하면 바로, 교전 중에는 탄이 적은 대원부터 차례로 장전한다. 기다리는 대원은 계속 쏜다.\n탄이 남아 있을 때 갈면 조금 빠르다. 탄창이 비면 누르지 않아도 장전한다.\n단축키 R';

export function reloadButtonModel(state: RunState): ReloadButtonModel {
  let orderable = 0;
  let low = 0;
  let busy = 0;
  let ordered = 0;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    if (s.reloading || s.reloadQueued) busy++;
    if (s.reloadQueued || (s.reloading && s.reloadManual)) ordered++;
    if (!canOrderReload(state, s)) continue;
    orderable++;
    if (s.ammo / s.magazine < state.balance.squad.coverReloadBelow) low++;
  }
  const mode = ordered > 0 ? 'busy' : low > 0 ? 'low' : orderable > 0 ? 'ready' : 'full';
  return { mode, label: ordered > 0 ? `장전 중 ${ordered}` : '장전', title: HELP, orderable, busy };
}
