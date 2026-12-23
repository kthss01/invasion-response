// 탄약 칸 (결정 73, 분대 설계 3.5): 분대 카드와 전장 발밑 표시가 같은 칸 수·상태·색을 쓴다.
// 한 칸은 "방아쇠를 몇 번 더 당길 수 있나"를 뜻한다. 점사 총은 점사 단위로 묶고, 탄이 많은 총은
// 한눈에 셀 수 있게 칸 수를 PIP_MAX 이하로 맞춘다. 순수 함수이며 런 상태를 바꾸지 않는다.

/** 칸 수 상한. 전장 표시(13 아트 픽셀)에서 칸 사이를 띄울 수 있는 최대 */
export const PIP_MAX = 7;
/** 부족 = balance.squad.coverReloadBelow 아래 (시뮬레이션이 일찍 장전하기 시작하는 기준과 같다) */
export type AmmoState = 'ok' | 'low' | 'empty' | 'queued' | 'reloading';

/** 상태별 색. 색만으로 구분하지 않도록 카드에는 글자, 전장에는 기호가 함께 붙는다 */
export const AMMO_COLORS: Readonly<Record<AmmoState, string>> = {
  ok: '#e8d8a8', // 놋쇠
  low: '#ffb547', // 주의
  empty: '#ff465a', // 위험
  queued: '#e8d8a8',
  reloading: '#7fd4ff', // 아군 행동
};
export const PIP_OFF = '#2a2f33';

/** 카드 꼬리표 글자 (없으면 빈 문자열) */
export const AMMO_TAGS: Readonly<Record<AmmoState, string>> = {
  ok: '',
  low: '탄 부족',
  empty: '탄 없음',
  queued: '장전 대기',
  reloading: '장전',
};

export interface Pips {
  /** 전체 칸 수 */
  count: number;
  /** 한 칸에 담긴 발 수 */
  perPip: number;
}

/** 탄창 크기와 점사 수로 칸을 나눈다 */
export function pipsOf(magazine: number, burst = 1): Pips {
  const unit = Math.max(1, burst);
  let perPip = unit;
  while (Math.ceil(magazine / perPip) > PIP_MAX) perPip += unit;
  return { count: Math.max(1, Math.ceil(magazine / perPip)), perPip };
}

/** 켜진 칸 수. 한 발이라도 남으면 한 칸은 켜 둔다 */
export function filledPips(p: Pips, ammo: number): number {
  return Math.max(0, Math.min(p.count, Math.ceil(ammo / p.perPip)));
}

/** 전장 칸 하나의 너비 (아트 픽셀). 칸 사이는 1픽셀 */
export function pipWidth(count: number): number {
  return Math.max(1, Math.round((13 - (count - 1)) / count));
}
