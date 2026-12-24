// 저장된 최대 체력·장비 → 체력 칸과 보호막 (설계 17의 3절). 전투(simulation/healthCells.ts)와 기지 화면(presentation/cells)이
// 같은 계산을 쓰게 한 곳에 둔다. 수치는 healthCells.ts 의 HP_CELLS_BALANCE 에서만 읽는다.
import type { HP_CELLS_BALANCE } from './healthCells';

export type HpCellsBalance = typeof HP_CELLS_BALANCE;

/** 최대 체력 → 몸의 칸 수 */
export function bodyCellCount(c: HpCellsBalance, maxHp: number): number {
  return Math.min(c.max, c.base + Math.max(0, Math.floor((maxHp - c.bodyFrom) / c.bodyPer)));
}

export interface CellFitInput {
  /** 최대 체력 (기갑병은 조종사의 체력) */
  maxHp: number;
  /** 방어구와 소형 장비 ID */
  gear: readonly string[];
  /** 기갑병 슈트 단계 */
  suit?: 1 | 2 | 3;
}

/** 출격할 때의 칸과 보호막 */
export function cellFit(c: HpCellsBalance, d: CellFitInput): { cells: number; shield: number } {
  let cells = 0;
  let shield = 0;
  for (const id of d.gear) {
    cells += c.gear[id]?.cells ?? 0;
    shield += c.gear[id]?.shield ?? 0;
  }
  // 기갑병은 조종사의 칸 + 슈트의 칸
  return { cells: Math.min(c.max, bodyCellCount(c, d.maxHp) + cells) + (d.suit ? c.suitCells[d.suit] : 0), shield: Math.min(c.shieldMax, shield) };
}
