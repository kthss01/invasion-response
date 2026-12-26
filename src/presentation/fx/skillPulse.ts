// 대원의 새 행동이 나간 순간을 화면의 다른 곳에 알린다 (19 문서 10절).
// 전장(classFx.ts)이 적어 두면 초상화 카드(hud/squadBar.ts)가 꺼내 함께 번쩍인다. 이벤트는 HUD 를 고치기 전에 비워지므로 따로 적는다.
// 전술 칸의 번쩍임(shift/tacticPulse.ts)과 같은 방식이다.

const acted = new Set<number>();

/** 대원 index 가 새 행동을 했다 */
export function noteSkillAct(index: number): void {
  acted.add(index);
}

/** 지난번에 꺼낸 뒤로 새 행동을 한 대원. 꺼내면 비워진다 */
export function takeSkillActs(): readonly number[] {
  if (acted.size === 0) return NONE;
  const out = [...acted];
  acted.clear();
  return out;
}

const NONE: readonly number[] = [];
