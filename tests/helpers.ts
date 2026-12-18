import { BALANCE, type Balance, type EnemyKind } from '../src/content/balance';
import { createEnemy } from '../src/simulation/enemies';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';

export const DT = BALANCE.run.fixedDt;

/** 자동 생성이 없는 밸런스 복사본 (개별 시스템 검증용) */
export function quietBalance(mutate?: (b: Balance) => void): Balance {
  const b = structuredClone(BALANCE);
  for (const seg of b.spawn.schedule) seg.rate = 0;
  mutate?.(b);
  return b;
}

export function quietRun(mutate?: (b: Balance) => void, seed = 1): RunState {
  return createRunState(seed, quietBalance(mutate));
}

export function addEnemy(state: RunState, kind: EnemyKind, x: number, y: number) {
  return createEnemy(state, kind, x, y);
}

/** seconds 동안 고정 스텝 진행 */
export function run(state: RunState, seconds: number): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) step(state, DT);
}
