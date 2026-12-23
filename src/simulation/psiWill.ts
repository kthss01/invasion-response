// 의지 판정 (03 2.6). 통제체의 정신 교란(적 → 대원)과 감응병의 능력(대원 → 적)이 같은 규칙을 쓴다.
import { clamp } from '../core/math';

/** 버틸 확률 0~1: clamp(의지 − 세기 + 50, 5, 95)% */
export function resistChance(will: number, strength: number): number {
  return clamp(will - strength + 50, 5, 95) / 100;
}
