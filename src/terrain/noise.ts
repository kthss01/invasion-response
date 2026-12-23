// 지형 배치용 해시·잡음. 좌표와 시드만으로 값이 정해지며 게임 RNG 를 쓰지 않는다.

/** (a, b, salt) → 32비트 해시 */
export function hash3(a: number, b: number, salt: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 0~1 */
export function rand3(a: number, b: number, salt: number): number {
  return hash3(a, b, salt) / 4294967296;
}

/** 격자 값 잡음 0~1 (x, y 는 이미 배율을 나눈 좌표) */
export function vnoise(x: number, y: number, salt: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = rand3(xi, yi, salt);
  const b = rand3(xi + 1, yi, salt);
  const c = rand3(xi, yi + 1, salt);
  const d = rand3(xi + 1, yi + 1, salt);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

/**
 * 구획 전체의 값 잡음을 한 번에 채운다. 격자점 해시를 재사용하므로 픽셀마다 vnoise 를 부르는 것보다 훨씬 싸다.
 * 결과는 vnoise((x0 + i) / scale, (y0 + j) / scale, salt) 와 같다.
 */
export class NoiseField {
  readonly data: Float32Array;
  private lattice = new Float32Array(0);

  constructor(readonly size: number) {
    this.data = new Float32Array(size * size);
  }

  fill(x0: number, y0: number, scale: number, salt: number): Float32Array {
    const n = this.size;
    const gx = Math.floor(x0 / scale);
    const gy = Math.floor(y0 / scale);
    const cols = Math.floor((x0 + n - 1) / scale) - gx + 2;
    const rows = Math.floor((y0 + n - 1) / scale) - gy + 2;
    if (this.lattice.length < cols * rows) this.lattice = new Float32Array(cols * rows);
    const l = this.lattice;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) l[j * cols + i] = rand3(gx + i, gy + j, salt);
    for (let j = 0; j < n; j++) {
      const fy = (y0 + j) / scale;
      const yi = Math.floor(fy);
      const ty = fy - yi;
      const v = ty * ty * (3 - 2 * ty);
      const row = (yi - gy) * cols;
      for (let i = 0; i < n; i++) {
        const fx = (x0 + i) / scale;
        const xi = Math.floor(fx);
        const tx = fx - xi;
        const u = tx * tx * (3 - 2 * tx);
        const o = row + xi - gx;
        const a = l[o] + (l[o + 1] - l[o]) * u;
        const c = l[o + cols] + (l[o + cols + 1] - l[o + cols]) * u;
        this.data[j * n + i] = a + (c - a) * v;
      }
    }
    return this.data;
  }
}

/** 양의 나머지 */
export function mod(v: number, m: number): number {
  return ((v % m) + m) % m;
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 배치 묶음 하나가 쓰는 지역 난수열 (해시로 시작값을 정한다) */
export class Rand {
  private n = 0;
  constructor(private readonly key: number) {}
  next(): number {
    return rand3(this.key, this.n++, 0x7a3);
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.min(items.length - 1, Math.floor(this.next() * items.length))];
  }
  seed(): number {
    return hash3(this.key, this.n++, 0x1f7);
  }
}
