// 분대에서 나갈 사람 고르기 (19 문서 8절, 16 문서 1.2절): 덜 지친 대원부터, 분대장과 병과 구성은 되도록 지킨다.
// 출격 준비의 자동 채움, "쉰 대원으로 바꾸기", 피로 측정 도구가 같은 함수를 쓴다. 입력을 바꾸지 않고 무작위를 쓰지 않는다.
import { COMMAND } from '../content/commandOrders';
import { FATIGUE_STAGES, fatigueStage } from '../content/fatigue';
import { recordRole } from '../content/roles';
import { SQUAD_PICK } from '../content/squads';
import { OFFICER_MIN_RANK, type SoldierRecord } from '../squad/contract';

export type PickSoldier = Pick<SoldierRecord, 'id' | 'rank' | 'classId' | 'enhance' | 'fatigue'>;

const tired = (s: PickSoldier): number => s.fatigue ?? 0;
/** 피로 단계의 차례: 0 정상, 1 지침, 2 탈진 */
export const stageIndex = (fatigue: number | undefined): number => FATIGUE_STAGES.indexOf(fatigueStage(fatigue));
const spent = (s: PickSoldier): boolean => stageIndex(s.fatigue) === FATIGUE_STAGES.length - 1;
/** 신병도 한 병과로 센다 */
const roleOf = (s: PickSoldier): string => recordRole(s) ?? 'rookie';

/** 지휘할 사람: 임명한 장교 → 덜 지친 단계의 장교 가운데 높은 계급 → 병장. 탈진한 대원은 쉬게 둔다 (없으면 null) */
function commanderOf<T extends PickSoldier>(list: readonly T[], leaderId?: string): T | null {
  const able = list.filter((s) => !spent(s));
  const named = able.find((s) => s.id === leaderId && s.rank >= OFFICER_MIN_RANK);
  if (named) return named;
  const best = (min: number, max: number): T | null =>
    able.filter((s) => s.rank >= min && s.rank <= max).sort((a, b) => stageIndex(a.fatigue) - stageIndex(b.fatigue) || b.rank - a.rank || tired(a) - tired(b))[0] ?? null;
  return best(OFFICER_MIN_RANK, 99) ?? best(COMMAND.succession.minRank, OFFICER_MIN_RANK - 1);
}

/**
 * members(나갈 수 있는 분대원, 명단 순)에서 size 명을 고른다.
 * 지휘할 사람을 먼저 태우고, 나머지는 "피로 + 같은 병과가 겹치는 부담 − 계급"이 작은 순이다.
 * 같은 병과의 부담은 분대에 그 병과가 많을수록 작아, 고른 인원의 구성이 분대의 구성을 닮는다.
 */
export function pickSortie<T extends PickSoldier>(members: readonly T[], size: number, leaderId?: string): T[] {
  const left = members.slice();
  const out: T[] = [];
  const share = new Map<string, number>();
  for (const s of members) share.set(roleOf(s), (share.get(roleOf(s)) ?? 0) + 1);
  const take = (s: T): void => {
    out.push(s);
    left.splice(left.indexOf(s), 1);
  };
  const boss = size > 0 ? commanderOf(left, leaderId) : null;
  if (boss) take(boss);
  const cost = (s: T): number => {
    const same = out.filter((x) => roleOf(x) === roleOf(s)).length;
    return tired(s) + SQUAD_PICK.stagePenalty[stageIndex(s.fatigue)] + (SQUAD_PICK.sameRole * same) / share.get(roleOf(s))! - SQUAD_PICK.perRank * s.rank;
  };
  while (out.length < size && left.length > 0) take(left.reduce((best, s) => (cost(s) < cost(best) ? s : best)));
  // 칸 차례는 예전처럼: 지휘할 사람, 그다음 탈진하지 않은 사람, 계급 높은 순, 명단 순
  const at = (s: T): number => members.indexOf(s);
  return out.sort((a, b) => Number(b === boss) - Number(a === boss) || Number(spent(a)) - Number(spent(b)) || b.rank - a.rank || at(a) - at(b));
}

export interface RestSwap<T> {
  /** 쉬게 할 대원과 대신 나갈 대원 */
  out: T;
  in: T;
  /** 병과(직업)가 같은가 */
  sameRole: boolean;
}

/**
 * 지친 대원마다 대신 나갈 쉰 대원을 짝짓는다. 가장 지친 대원부터, 한 사람은 한 번만 쓴다.
 * 피로 단계가 낮아지는 교대만 권하고, 하나뿐인 장교는 다른 장교가 있을 때만 바꾼다(탈진했으면 누구든).
 */
export function restSwaps<T extends PickSoldier>(going: readonly T[], bench: readonly T[], leaderId?: string): RestSwap<T>[] {
  const rest = bench.slice();
  let crew = going.slice();
  const out: RestSwap<T>[] = [];
  for (const s of going.filter((x) => stageIndex(x.fatigue) > 0).sort((a, b) => tired(b) - tired(a))) {
    const holdsCommand = s.rank >= OFFICER_MIN_RANK && !spent(s) && !crew.some((x) => x !== s && x.rank >= OFFICER_MIN_RANK);
    // 임명한 분대장은 탈진하기 전까지 지킨다
    if (s.id === leaderId && s.rank >= OFFICER_MIN_RANK && !spent(s)) continue;
    const pool = rest.filter((x) => stageIndex(x.fatigue) < stageIndex(s.fatigue) && (!holdsCommand || x.rank >= OFFICER_MIN_RANK));
    if (pool.length === 0) continue;
    const cost = (x: T): number => tired(x) + (roleOf(x) === roleOf(s) ? 0 : SQUAD_PICK.sameRole) - SQUAD_PICK.perRank * x.rank;
    const best = pool.reduce((a, x) => (cost(x) < cost(a) ? x : a));
    rest.splice(rest.indexOf(best), 1);
    crew = crew.map((x) => (x === s ? best : x));
    out.push({ out: s, in: best, sameRole: roleOf(best) === roleOf(s) });
  }
  return out;
}
