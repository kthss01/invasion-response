// 런 상태 → 전리품 표시 상태 (작업 C 표시 형식 lootView.ts). 시뮬레이션은 읽기만 한다.
import { lootKindOf, type LootKind } from '../content/visuals';
import type { LootDropView, LootHudView } from '../presentation/lootView';
import type { RunState } from '../simulation/state';

/** 바닥 전리품 (모르는 재료 키는 그리지 않는다) */
export function lootDrawStates(state: RunState): LootDropView[] {
  const out: LootDropView[] = [];
  const tps = 1 / state.balance.run.fixedDt;
  for (const d of state.loot.drops) {
    if (!d.alive) continue;
    const kind = lootKindOf(d.key);
    if (kind) out.push({ x: d.x, y: d.y, kind, age: (state.tick - d.tick) / tps });
  }
  return out;
}

/** HUD "확보 전리품": 확보분과 현장 잔여 (표시 종류별 합) */
export function lootHud(state: RunState): LootHudView {
  const secured: Partial<Record<LootKind, number>> = {};
  const onField: Partial<Record<LootKind, number>> = {};
  for (const [key, n] of Object.entries(state.loot.secured)) {
    const k = lootKindOf(key);
    if (k) secured[k] = (secured[k] ?? 0) + n;
  }
  for (const d of state.loot.drops) {
    if (!d.alive) continue;
    const k = lootKindOf(d.key);
    if (k) onField[k] = (onField[k] ?? 0) + d.amount;
  }
  return { secured, onField };
}
