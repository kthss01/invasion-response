// 분대 배속 수치 (docs/design/16-squads-and-fatigue.md 1절) [잠정].
// 전투 중에만 오르는 "분대 레벨"(15 문서)과는 다른 기능이다.
export const SQUAD_ROSTER = {
  /** 분대 정원. 출격 인원(4~6명)보다 많을 수 있어 분대 안에서 교대한다 */
  capacity: 6,
  maxSquads: 4,
  /** 분대 이름 최대 글자 수 */
  nameMax: 12,
} as const;

/** 처음 이름: 1분대, 2분대 … */
export function defaultSquadName(serial: number): string {
  return `${serial}분대`;
}
