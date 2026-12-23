// 직접 장전 (결정 73, 분대 설계 12.12): 플레이어가 R 로 분대에 장전을 명령한다.
// 교전 중에는 분대가 한꺼번에 조용해지지 않게 동시에 장전하는 수를 제한하고, 탄이 적은 대원부터 차례를 준다.
// 쏠 적이 없는 대원은 기다릴 까닭이 없으므로 바로 장전한다.
// 차례를 기다리는 대원은 계속 쏘며, 그사이 탄창이 비면 자동 장전 규칙(weapons.ts)이 바로 장전시킨다.
// 명령을 쓰지 않으면 아무 상태도 바뀌지 않아 자동 장전만 쓰는 전투 결과는 이전과 같다.
import type { RunState, Soldier } from './state';

/** 겨누는 적이 있는가 */
function engaged(s: Soldier): boolean {
  return s.targetId >= 0;
}

/** 지금 장전 명령을 받을 수 있는 대원인가 */
export function canOrderReload(state: RunState, s: Soldier): boolean {
  const m = state.balance.squad.manualReload;
  return s.state === 'active' && s.carrying < 0 && !s.reloading && !s.reloadQueued && s.ammo / s.magazine < (engaged(s) ? m.belowEngaged : m.below);
}

/** 분대 장전 명령. 새로 차례를 받은 대원 수를 돌려준다 (이미 기다리거나 장전 중인 대원은 그대로) */
export function orderReload(state: RunState): number {
  let n = 0;
  for (const s of state.squad) {
    if (!canOrderReload(state, s)) continue;
    s.reloadQueued = true;
    n++;
  }
  return n;
}

/** 교전 중에 명령으로 동시에 장전할 수 있는 대원 수 (활동 대원 perSoldiers 명마다 한 명, 최소 한 명) */
export function manualReloadSlots(state: RunState): number {
  const active = state.squad.filter((s) => s.state === 'active').length;
  return Math.max(1, Math.ceil(active / state.balance.squad.manualReload.perSoldiers));
}

const NONE: readonly Soldier[] = [];

/** 이번 틱에 장전을 시작할 대원 (탄 비율이 낮은 순, 같으면 대원 순). 자동 장전 중인 대원도 동시 장전 수에 센다 */
export function nextManualReloads(state: RunState): readonly Soldier[] {
  let queued = false;
  for (const s of state.squad) {
    if (!s.reloadQueued) continue;
    // 쓰러지거나 동료를 업으면 명령을 거둔다
    if (s.state !== 'active' || s.carrying >= 0) s.reloadQueued = false;
    else queued = true;
  }
  if (!queued) return NONE;
  const ready = state.squad.filter((s) => s.reloadQueued && !s.reloading && s.itemBusy <= 0 && s.burstLeft === 0);
  const idle = ready.filter((s) => !engaged(s));
  const busy = state.squad.filter((s) => s.state === 'active' && s.reloading).length + idle.length;
  const next = ready
    .filter(engaged)
    .sort((a, b) => a.ammo / a.magazine - b.ammo / b.magazine || a.index - b.index)
    .slice(0, Math.max(0, manualReloadSlots(state) - busy));
  return [...idle, ...next];
}
