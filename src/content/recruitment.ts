// 느린 일반 모집 수치 (결정 84, 16 문서 4절) [잠정]. 대원을 늘리는 기본 길은 구조 작전이고, 이 길은 느리고 한 번에 한 명이다.
import type { Cost } from './items';

export const RECRUITMENT = {
  /** 신청부터 도착까지 걸리는 날 */
  days: 10,
  cost: { sample: 20 } as Cost,
} as const;
