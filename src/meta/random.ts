// 캠페인 결정적 무작위. 캠페인은 Rng 내부 상태 대신 (seed, rngCounter) 만 저장하고,
// 무작위가 필요할 때마다 두 값을 섞은 시드로 새 Rng 를 만든다. 그래서 저장·불러오기 뒤에도 결과가 같다.
import { Rng } from '../core/rng';
import type { CampaignState } from './types';

/** 32비트 정수 두 개를 섞는다 (splitmix 계열 정수 해시) */
export function mixSeed(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** 캠페인 상태를 변경한다(rngCounter 증가). 반드시 복사본에만 쓴다. */
export function nextRng(c: CampaignState): Rng {
  const rng = new Rng(mixSeed(c.seed, c.rngCounter));
  c.rngCounter += 1;
  return rng;
}

/** [min, max] 정수 (양 끝 포함) */
export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng.next() * (max - min + 1));
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng.next() * items.length)];
}
