// 서둘러 끝내기 값 (결정 118, 19 문서 9절) [잠정]. 남은 하루마다 내는 자금이고, 큰일일수록 하루 값도 비싸다.
// 모두 서두르면 한 달 수입(350~450)을 훌쩍 넘게 맞췄다. 측정: docs/worklogs/2026-12-26-base-pace.md
export const RUSH = {
  /** 공사(시설·굴착·수리): 하루 = base + 건설비 × share */
  build: { base: 10, share: 0.1 },
  /** 연구: 하루 = base + 기본 연구량 × perRp */
  research: { base: 20, perRp: 0.25 },
  /** 개량 공방 과제: 하루 */
  foundry: 25,
  /** 정찰 위성 제작: 하루, 한 기마다 */
  satellite: 20,
  /** 요격기 제작: 하루 = base + 제작 자금 × share */
  interceptor: { base: 10, share: 0.15 },
} as const;
