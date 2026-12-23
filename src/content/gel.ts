// 공생 겔 통 (강화 병사 docs/design/09-enhanced-soldiers.md 3절). 수치와 이름은 모두 [잠정]이다.
// 규칙은 src/simulation/gel.ts, 어느 작전에 놓일지는 src/meta/gel.ts 가 정한다.

export interface GelCanDef {
  /** 나타나는 시각과 부서지기까지의 시간 (초) */
  at: number;
  life: number;
  /** 나타날 때 분대에서 떨어진 거리 (월드 단위) */
  distMin: number;
  distMax: number;
  /** 확보하려면 곁에 머물러야 하는 시간 (초). 벗어나도 쌓인 시간은 남는다 */
  hold: number;
  amount: number;
}

/** 가까운 통은 쉽고, 먼 통은 무리를 뚫고 더 오래 머물러야 하는 대신 많이 든다 */
export const GEL_CANS: readonly GelCanDef[] = [
  { at: 25, life: 45, distMin: 650, distMax: 850, hold: 3, amount: 6 },
  { at: 80, life: 40, distMin: 1400, distMax: 1800, hold: 5, amount: 12 },
];
export const GEL_HOLD_RADIUS = 90;
/** 이 챕터 작전을 앞두고부터 일반 작전에 놓인다 */
export const GEL_FROM_CHAPTER = 3;
/** 조건에 맞는 작전 가운데 통이 놓이는 비율 */
export const GEL_MISSION_CHANCE = 0.6;
/** 두 통을 모두 확보했을 때의 양 */
export const GEL_MAX = GEL_CANS.reduce((n, d) => n + d.amount, 0);
