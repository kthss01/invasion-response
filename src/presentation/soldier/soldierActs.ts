// 대원 짧은 동작 기록 (결정 57): 시뮬레이션 이벤트로 투척·치료·피격·로켓 발사·수송기 탑승 동작을 잠깐 보인다.
// 표시 전용. 이벤트에는 시각이 없어, 처음 읽을 때의 시뮬레이션 시간(state.time)을 시작 시각으로 쓴다.
// 일시정지 중에는 시간이 멈춰 동작도 멈추고, 새 런(시간 되감김)에서 기록을 비운다.
import { PUMP_TIME } from '../../content/reloadCues';
import type { GameEvent } from '../../simulation/state';
import type { ReloadStepEvent } from './reloadSteps';

export type SoldierActKind = 'throw' | 'heal' | 'hit' | 'rocket' | 'board' | 'pump' | 'psi';

/** 동작 길이 (초) [잠정] */
export const ACT_DURATION: Readonly<Record<SoldierActKind, number>> = {
  throw: 0.4,
  heal: 0.6,
  hit: 0.22,
  rocket: 0.35,
  board: 0.55,
  pump: PUMP_TIME,
  psi: 0.55,
};

/** 동시에 들어오면 남길 동작 (큰 수가 이긴다) */
const PRIORITY: Readonly<Record<SoldierActKind, number>> = { pump: 0, hit: 1, rocket: 2, heal: 3, throw: 4, psi: 5, board: 6 };

export interface SoldierAct {
  kind: SoldierActKind;
  /** 진행 0~1 */
  k: number;
}

interface Entry {
  kind: SoldierActKind;
  t0: number;
}

const acts = new Map<number, Entry>();
let lastTime = -1;

/** 이벤트 → 동작 (대원 index 별 가장 우선하는 하나) */
export function actOfEvent(ev: GameEvent): { index: number; kind: SoldierActKind } | null {
  switch (ev.type) {
    case 'soldierFired':
      if (ev.kind === 'grenade') return { index: ev.index, kind: 'throw' };
      if (ev.kind === 'rocket') return { index: ev.index, kind: 'rocket' };
      return null;
    case 'itemUsed':
      if (ev.itemId.includes('grenade') || ev.itemId === 'flashbang' || ev.itemId === 'stealth_smoke' || ev.itemId === 'brood_inhibitor' || ev.itemId === 'deploy_plate') return { index: ev.index, kind: 'throw' };
      if (ev.itemId === 'medkit') return { index: ev.index, kind: 'heal' };
      return null;
    case 'squadHeal':
      // 의무병 회복 키트(weapons.ts, 넓은 반경)만 동작으로 보인다. 구급 키트 완료(items.ts)는 치료받은 대원 index 에
      // 대원 반지름 2배로 오므로 제외한다(처치하는 대원은 itemAction 'treat' 로 치료 자세를 취한다)
      return ev.radius >= 48 ? { index: ev.index, kind: 'heal' } : null;
    case 'soldierHurt':
      return { index: ev.index, kind: 'hit' };
    case 'soldierBoarded':
      return { index: ev.index, kind: 'board' };
    case 'psiCast':
      return { index: ev.index, kind: 'psi' }; // 감응병 (09 강화 병사)
    default:
      return null;
  }
}

/** 렌더러가 이벤트를 받을 때 부른다 */
export function noteSoldierActs(events: readonly GameEvent[]): void {
  for (const ev of events) {
    const a = actOfEvent(ev);
    if (!a) continue;
    const cur = acts.get(a.index);
    // 진행 중인 더 중요한 동작은 피격 등으로 끊지 않는다
    if (cur && cur.t0 >= 0 && PRIORITY[cur.kind] > PRIORITY[a.kind]) continue;
    acts.set(a.index, { kind: a.kind, t0: -1 });
  }
}

/** 한 발씩 넣는 총을 다 채우면 펌프를 당긴다 (장전 단계 이벤트, reloadSteps.ts) */
export function noteReloadSteps(steps: readonly ReloadStepEvent[]): void {
  for (const e of steps) if (e.step === 'pump' && !acts.has(e.index)) acts.set(e.index, { kind: 'pump', t0: -1 });
}

/** 지금 보일 동작 (없으면 null). now = 시뮬레이션 시간 */
export function soldierActOf(index: number, now: number): SoldierAct | null {
  if (now < lastTime) acts.clear();
  lastTime = now;
  const e = acts.get(index);
  if (!e) return null;
  if (e.t0 < 0) e.t0 = now;
  const k = (now - e.t0) / ACT_DURATION[e.kind];
  if (k >= 1 || k < 0) {
    acts.delete(index);
    return null;
  }
  return { kind: e.kind, k };
}

/** 검증용: 기록 비우기 */
export function clearSoldierActs(): void {
  acts.clear();
  lastTime = -1;
}

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (globalThis as unknown as { __slSoldierActs: unknown }).__slSoldierActs = { note: noteSoldierActs, clear: clearSoldierActs, of: soldierActOf };
}
