// 연출 전용 난수. 게임 RNG(core/rng.ts)와 분리되어 있어 시뮬레이션 결과에 영향을 주지 않는다.
let s = 0x2f6e2b1;

export function fxRand(): number {
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  return (s >>> 0) / 4294967296;
}

export function fxRange(a: number, b: number): number {
  return a + (b - a) * fxRand();
}

/** 밀도 배율을 곱한 개수. 소수 부분은 확률로 올린다 */
export function fxCount(n: number, density: number): number {
  const v = n * density;
  return Math.floor(v) + (fxRand() < v % 1 ? 1 : 0);
}
