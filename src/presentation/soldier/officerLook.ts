// 장교의 겉모습 단계 (docs/design/18-identity-overhaul.md 4.4절). 전장 대원, 기갑 슈트, 큰 대원 그림이 함께 쓴다.
// 계급이 오를수록 장교임을 알리는 차림이 하나씩 는다. 병과 색과 방어구 모양은 그대로 읽혀야 한다.
import { OFFICER_MIN_RANK, type RankIndex } from '../../squad/contract';

/** 0 = 장교가 아님, 1 소위, 2 중위, 3 대위, 4 소령 */
export type OfficerGrade = 0 | 1 | 2 | 3 | 4;

export function officerGrade(rank: RankIndex): OfficerGrade {
  return Math.max(0, rank - OFFICER_MIN_RANK + 1) as OfficerGrade;
}
