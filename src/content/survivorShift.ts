// 뱀서 전환 데이터 (docs/design/15-survivor-shift.md, 결정 79): 전술 6종, 분대 레벨, 많은 적.
// 이름과 수치는 모두 [잠정]이다. 규칙은 src/simulation/shift.ts(레벨·조각·전술)와 shiftHorde.ts(많은 적)에 있다.

/** 전술 ID. 저장하지 않는다 (전투가 끝나면 사라진다) */
export type TacticId = 'pierce' | 'chainBlast' | 'escortDrone' | 'shockwave' | 'rapidReload' | 'fieldAid';

export const TACTIC_IDS: readonly TacticId[] = ['pierce', 'chainBlast', 'escortDrone', 'shockwave', 'rapidReload', 'fieldAid'];

/** 전술 단계 상한 */
export const TACTIC_MAX_RANK = 3;

export interface TacticInfo {
  name: string;
  /** 단계별 한 줄 설명 (0번 = 1단계). 고르는 카드에는 고르면 얻을 단계의 줄을 쓴다 */
  ranks: readonly [string, string, string];
}

/** 전술 이름과 설명 [잠정] */
export const TACTICS: Record<TacticId, TacticInfo> = {
  pierce: { name: '관통탄', ranks: ['탄이 적 하나를 더 뚫는다', '탄이 적 둘을 더 뚫는다', '탄이 적 셋을 더 뚫는다'] },
  chainBlast: { name: '연쇄 폭발', ranks: ['처치한 적이 가끔 터진다', '터지는 범위가 넓어진다', '더 자주 터진다'] },
  escortDrone: { name: '호위 드론', ranks: ['드론 하나가 분대를 돈다', '드론이 둘로 는다', '드론이 셋으로 는다'] },
  shockwave: { name: '충격파', ranks: ['일정 시간마다 주변 적을 밀어낸다', '밀어내는 범위가 넓어진다', '밀린 적이 잠깐 멈춘다'] },
  rapidReload: { name: '급속 장전', ranks: ['장전이 빨라진다', '처치하면 가끔 탄이 한 발 돌아온다', '장전을 마치면 잠깐 빠르게 쏜다'] },
  fieldAid: { name: '전장 응급', ranks: ['레벨이 오를 때 회복한다', '회복량이 늘어난다', '쓰러진 대원의 출혈이 느려진다'] },
};
