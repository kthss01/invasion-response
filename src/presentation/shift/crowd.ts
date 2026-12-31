// 많은 적의 가독성 (뱀서 전환): 적이 많을수록 자잘한 효과를 줄인다. 위험 예고·대원·쓰러진 대원은 줄이지 않는다.
// 0 = 평소 그대로, 1 = 가장 많이 줄임. 평소 작전은 늘 0 이라 지금 화면과 같다.

/** 이 수부터 줄이기 시작하고, 끝 수에서 가장 많이 줄인다 [잠정] */
export const CROWD_FROM = 80;
export const CROWD_FULL = 350;

export function crowdLevel(enemies: number): number {
  return Math.max(0, Math.min(1, (enemies - CROWD_FROM) / (CROWD_FULL - CROWD_FROM)));
}

let level = 0;

/** 지상 이펙트가 프레임마다 정한다 (combatFx.ts drawGround). 0.1 단위로 끊어 상한을 매 프레임 다시 계산하지 않는다 */
export function setCrowd(v: number): void {
  level = Math.round(v * 10) / 10;
}

export function crowd(): number {
  return level;
}

/** 한 프레임에 온전한 처치 효과를 그리는 수. 넘으면 조각 몇 개로 줄인다 (정예·사수·지휘 개체는 늘 온전히) */
export function fullKills(): number {
  return level === 0 ? Infinity : Math.round(12 - 9 * level);
}

/** 작은 피해 숫자를 생략하는가. 큰 피해와 치명타는 남긴다 */
export function hideSmallNumbers(): boolean {
  return level >= 0.4;
}

/** 이 적이 맞을 때 하얗게 번쩍이는가. 무리가 많으면 셋 중 하나만 번쩍여, 충격파 한 번에 화면이 하얘지지 않는다 */
export function flashes(id: number): boolean {
  return level < 0.4 || id % 3 === 0;
}

/** 한 프레임에 그리는 경직 별의 수 (충격파 3단계는 수십 마리를 한꺼번에 멈춘다) */
export function maxStunMarks(): number {
  return level === 0 ? Infinity : 30;
}

/** 무리가 많을 때 상한에 곱하는 값 (줄이는 몫 cut 0~1) */
export function thin(value: number, cut: number): number {
  return value * (1 - cut * level);
}

/** 지원 화기의 효과를 대원의 행동보다 한 단계 어둡게 그리는 배율 (19 문서 10절) [잠정]. 떨어질 자리와 범위는 읽히는 만큼 남긴다 */
export const TACTIC_DIM = 0.62;
