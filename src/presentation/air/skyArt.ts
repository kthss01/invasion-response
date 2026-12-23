// 하늘과 땅 그림: 지역별 야간 지형 타일(도시·바다·산·사막), 구름, 구름 그림자.
// 밝기 순서(디자인 공통 기준 3절)를 지키려고 땅은 가장 어둡고 대비가 낮게, 구름은 그다음 밝기로 둔다.
// 타일은 상하좌우가 이어진다. 연출 전용 해시 난수만 쓰고 게임 RNG 는 건드리지 않는다.
import { hash, hex, type Rgb } from './airPixels';

export type SkyRegion = 'city' | 'sea' | 'mountain' | 'desert';
export const SKY_REGIONS: readonly SkyRegion[] = ['city', 'sea', 'mountain', 'desert'];

/** 지형 타일 크기 (아트 픽셀) */
export const GROUND_W = 512;
export const GROUND_H = 640;
/** 지상이 흐르는 비율 (연출 스크롤 1 당) */
export const GROUND_SCROLL = 0.55;

export interface Bitmap {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** 출격 시드로 지역을 고른다 (표시 전용. 접촉 정보에 지역이 생기면 그 값을 넘기면 된다) */
export function regionForSeed(seed: number): SkyRegion {
  return SKY_REGIONS[Math.floor(hash(seed | 0, 9173) * SKY_REGIONS.length) % SKY_REGIONS.length];
}

// ─── 이어지는 잡음 ───

/** 가로 px·세로 py 칸 격자의 값 잡음을 out 에 더한다 (타일 경계에서 이어진다) */
function addNoise(out: Float32Array, w: number, h: number, px: number, py: number, amp: number, seed: number): void {
  const grid = new Float32Array(px * py);
  for (let i = 0; i < grid.length; i++) grid[i] = hash(i + 1, seed) * 2 - 1;
  const x0 = new Int32Array(w);
  const x1 = new Int32Array(w);
  const fx = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const t = (x / w) * px;
    const i = Math.floor(t);
    const f = t - i;
    x0[x] = i % px;
    x1[x] = (i + 1) % px;
    fx[x] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < h; y++) {
    const t = (y / h) * py;
    const i = Math.floor(t);
    let f = t - i;
    f = f * f * (3 - 2 * f);
    const a = (i % py) * px;
    const b = ((i + 1) % py) * px;
    for (let x = 0; x < w; x++) {
      const top = grid[a + x0[x]] + (grid[a + x1[x]] - grid[a + x0[x]]) * fx[x];
      const bot = grid[b + x0[x]] + (grid[b + x1[x]] - grid[b + x0[x]]) * fx[x];
      out[y * w + x] += (top + (bot - top) * f) * amp;
    }
  }
}

/** 여러 겹 잡음. cells 는 가장 큰 무늬의 가로 칸 수 */
export function fbm(w: number, h: number, cells: number, octaves: number, seed: number, stretch = 1): Float32Array {
  const out = new Float32Array(w * h);
  let amp = 1;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    const px = Math.max(1, cells << o);
    const py = Math.max(1, Math.round(((cells << o) * h * stretch) / w));
    addNoise(out, w, h, px, py, amp, seed + o * 101);
    sum += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 값(0~1)을 팔레트 단계로 바꾼다. 단계 사이는 격자 점묘로 잇는다 */
function tone(v: number, x: number, y: number, steps: number, dither = 0.6): number {
  const d = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * dither;
  return Math.max(0, Math.min(steps - 1, Math.floor(v * steps + d)));
}

class Painter {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  /** 이어지는 좌표에 점을 찍는다 */
  dot(x: number, y: number, c: Rgb): void {
    const xx = ((x % this.w) + this.w) % this.w;
    const yy = ((y % this.h) + this.h) % this.h;
    const o = (yy * this.w + xx) * 4;
    this.data[o] = c[0];
    this.data[o + 1] = c[1];
    this.data[o + 2] = c[2];
    this.data[o + 3] = 255;
  }
  rect(x: number, y: number, w: number, h: number, c: Rgb): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, c);
  }
}

const pal = (...c: string[]): Rgb[] => c.map(hex);

const SEA = pal('#0a1522', '#0c1a29', '#0f2030', '#132738', '#183042');
// 불빛은 적 탄(주황·분홍)보다 확실히 어둡게 둔다
const LAMP = pal('#b98a56', '#8f6538', '#5d4630');
const COOL = hex('#5a7f94');

/** 왼쪽 위 빛으로 본 비탈 밝기 */
function slope(hgt: Float32Array, w: number, h: number, x: number, y: number, k: number): number {
  const i = y * w + x;
  const l = hgt[y * w + ((x + w - 2) % w)];
  const u = hgt[((y + h - 2) % h) * w + x];
  return (hgt[i] * 2 - l - u) * k;
}

/** 물결 (바다·강·호수) */
function water(p: Painter, x: number, y: number, swell: Float32Array, i: number): void {
  p.dot(x, y, SEA[tone(0.42 + swell[i] * 0.9, x, y, 5)]);
}

function city(p: Painter): void {
  const { w, h } = p;
  const dens = fbm(w, h, 3, 3, 11);
  const land = fbm(w, h, 4, 4, 23);
  const bend = fbm(w, h, 2, 3, 29);
  const swell = fbm(w, h, 16, 3, 31, 3);
  const base = pal('#10171f', '#131c25', '#17212b', '#1b2732');
  const roof = pal('#1c2733', '#22303e', '#2a3947', '#334454', '#3f5264');
  const street = hex('#0d131a');
  const at = (a: Float32Array, x: number, y: number) => a[(((y % h) + h) % h) * w + (((x % w) + w) % w)];
  // 강: 위에서 아래로 굽이치며 폭이 변한다
  const isWater = (x: number, y: number) => {
    const c = w * 0.45 + Math.sin((y / h) * Math.PI * 2) * 46 + at(bend, 7, y) * 60;
    const dx = ((((x - c) % w) + w * 1.5) % w) - w / 2;
    return Math.abs(dx + at(land, x, y) * 14) < 17 + at(bend, 200, y) * 16;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.dot(x, y, base[tone(0.5 + land[y * w + x] * 1.2, x, y, 4)]);
  // 구획 16×16. 도심일수록 건물이 빽빽하고 높고 밝다. 변두리는 길 없이 들과 드문 집
  const B = 16;
  for (let by = 0; by < h / B; by++) {
    for (let bx = 0; bx < w / B; bx++) {
      const x = bx * B;
      const y = by * B;
      const d = at(dens, x + 8, y + 8) + 0.14;
      const id = by * 97 + bx;
      const main = bx % 4 === 0;
      const mainH = by % 5 === 0;
      const urban = d > -0.06;
      if (urban || mainH) p.rect(x, y, B, mainH ? 2 : 1, street);
      if (urban || main) p.rect(x, y, main ? 2 : 1, B, street);
      // 큰길 가로등: 따뜻한 불빛이 줄지어 이어진다
      for (let k = 0; k < B; k += 2) {
        if (main && hash(id + k, 3) < 0.18 + d * 1.3) p.dot(x, y + k, LAMP[hash(id + k, 5) < 0.75 ? 1 : 0]);
        if (mainH && hash(id + k, 4) < 0.18 + d * 1.3) p.dot(x + k, y, LAMP[hash(id + k, 6) < 0.75 ? 1 : 0]);
      }
      if (!urban) {
        for (let k = 0; k < 14; k++) p.dot(x + Math.floor(hash(id, k) * B), y + Math.floor(hash(id, k + 19) * B), base[k % 3 ? 0 : 3]);
        if (hash(id, 41) < 0.22) p.dot(x + 3 + Math.floor(hash(id, 42) * 10), y + 3 + Math.floor(hash(id, 43) * 10), LAMP[2]);
        continue;
      }
      // 구획마다 나누는 방식이 다르다 (2~5채)
      const kind = Math.floor(hash(id, 7) * 4);
      const lots = [
        [[3, 3, 6, 5], [10, 3, 5, 5], [3, 9, 6, 6], [10, 9, 5, 6]],
        [[3, 3, 12, 5], [3, 9, 5, 6], [9, 9, 6, 6]],
        [[3, 2, 4, 13], [8, 2, 7, 6], [8, 9, 3, 6], [12, 9, 3, 6]],
        [[2, 2, 4, 4], [7, 2, 4, 4], [12, 2, 3, 4], [3, 8, 11, 7]],
      ][kind];
      lots.forEach(([lx, ly, lw, lh], n) => {
        const r = hash(id * 5 + n, 41);
        if (r > 0.5 + d * 1.6) return;
        const tall = Math.min(4, Math.floor(r * 2.4 + Math.max(0, d) * 6));
        p.rect(x + lx, y + ly, lw, lh, roof[tall]);
        p.rect(x + lx, y + ly, lw, 1, roof[Math.min(4, tall + 1)]);
        p.rect(x + lx, y + ly + lh - 1, lw, 1, base[0]); // 아래쪽 벽 그늘
        // 창문 불빛: 도심일수록 많다
        const lit = Math.floor(hash(id * 5 + n, 43) * (1.6 + Math.max(0, d) * 8));
        for (let q = 0; q < lit; q++) {
          const c = hash(id * 7 + n, q + 60);
          p.dot(x + lx + 1 + Math.floor(hash(id * 3 + n, q + 70) * (lw - 2)), y + ly + 1 + Math.floor(hash(id * 3 + n, q + 80) * (lh - 2)), c < 0.2 ? COOL : c < 0.45 ? LAMP[1] : LAMP[2]);
        }
      });
    }
  }
  // 강이 도시를 가르고 불 켜진 다리가 건넌다
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isWater(x, y)) continue;
      if (y % 160 < 2) {
        p.dot(x, y, x % 3 === 0 ? LAMP[1] : roof[2]);
        continue;
      }
      water(p, x, y, swell, y * w + x);
      if (!isWater(x - 1, y - 1)) p.dot(x, y, SEA[0]);
      else if (!isWater(x + 3, y + 1) && hash(x, y) < 0.05) p.dot(x, y, LAMP[2]); // 강변 불빛이 물에 비친다
    }
  }
}

function sea(p: Painter): void {
  const { w, h } = p;
  const swell = fbm(w, h, 8, 4, 51, 3);
  const land = fbm(w, h, 3, 5, 63);
  const isle = pal('#16241f', '#1b2c25', '#22362c', '#2b4235');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const e = land[i];
      if (e > 0.4) p.dot(x, y, isle[tone(0.45 + slope(land, w, h, x, y, 6), x, y, 4)]);
      else if (e > 0.375) p.dot(x, y, hex('#3a4038'));
      else if (e > 0.33) p.dot(x, y, SEA[tone(0.85, x, y, 5)]);
      else {
        water(p, x, y, swell, i);
        // 달빛 물결: 짧은 가로 줄
        if (swell[i] > 0.3 && hash(x >> 2, y) < 0.16) p.dot(x, y, hex('#27465a'));
      }
    }
  }
  // 배: 불 켜진 갑판과 꼬리 물살
  for (let n = 0; n < 5; n++) {
    const x = Math.floor(hash(n, 71) * w);
    const y = Math.floor(hash(n, 72) * h);
    if (land[y * w + x] > 0.2) continue;
    for (let k = 1; k < 14; k++) {
      p.dot(x - 3 - k, y - Math.floor(k / 4), hex('#27465a'));
      p.dot(x - 3 - k, y + 1 + Math.floor(k / 4), hex('#27465a'));
    }
    p.rect(x - 3, y, 7, 2, hex('#2c3844'));
    p.dot(x + 2, y, LAMP[0]);
    p.dot(x - 2, y, LAMP[1]);
  }
  // 섬의 마을 불빛
  for (let n = 0; n < 900; n++) {
    const x = Math.floor(hash(n, 81) * w);
    const y = Math.floor(hash(n, 82) * h);
    const e = land[y * w + x];
    if (e > 0.405 && e < 0.46) p.dot(x, y, LAMP[n % 3 ? 2 : 1]);
  }
}

function mountain(p: Painter): void {
  const { w, h } = p;
  const raw = fbm(w, h, 3, 6, 91);
  const hgt = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) hgt[i] = 1 - Math.abs(raw[i]) * 2.6; // 능선이 날카로운 산
  const mask = fbm(w, h, 2, 2, 97);
  const swell = fbm(w, h, 16, 2, 31, 3);
  const forest = pal('#0e1a1a', '#122220', '#172a26', '#1d332d');
  const rock = pal('#141b24', '#1b2530', '#25313d', '#31404d', '#40515f');
  const snow = pal('#2c3a47', '#3b4c5a', '#4e6273', '#64798b');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const e = hgt[i] * 0.75 + mask[i] * 0.7;
      const s = slope(hgt, w, h, x, y, 3.2);
      if (e < -0.12) water(p, x, y, swell, i);
      else if (e < 0.42) p.dot(x, y, forest[tone(0.5 + s * 0.7 + (hash(x, y) - 0.5) * 0.3, x, y, 4)]);
      else if (e < 0.74) p.dot(x, y, rock[tone(0.42 + s, x, y, 5)]);
      else p.dot(x, y, snow[tone(0.5 + s, x, y, 4)]);
    }
  }
  // 골짜기 마을: 몇 무리의 불빛
  for (let n = 0; n < 260; n++) {
    const g = n % 9;
    const x = Math.floor(hash(g, 111) * w + (hash(n, 113) - 0.5) * 34);
    const y = Math.floor(hash(g, 112) * h + (hash(n, 114) - 0.5) * 22);
    const i = (((y % h) + h) % h) * w + (((x % w) + w) % w);
    const e = hgt[i] * 0.75 + mask[i] * 0.7;
    if (e > -0.1 && e < 0.4) p.dot(x, y, LAMP[n % 4 === 0 ? 1 : 2]);
  }
}

function desert(p: Painter): void {
  const { w, h } = p;
  const warp = fbm(w, h, 2, 4, 121);
  const mesa = fbm(w, h, 3, 5, 131);
  const sand = pal('#1d1a1c', '#262120', '#302925', '#3b322b', '#483d33');
  const rock = pal('#1a1517', '#2a2020', '#3b2c29', '#4e3b34');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const m = mesa[i];
      if (m > 0.24) {
        // 층진 바위 언덕: 단마다 가장자리에 빛이 걸린다
        const step = Math.floor((m - 0.24) * 14);
        const edge = Math.floor((mesa[((y + h - 1) % h) * w + ((x + w - 1) % w)] - 0.24) * 14) < step;
        p.dot(x, y, rock[edge ? 3 : 1 + (step & 1)]);
        continue;
      }
      if (mesa[((y + h - 5) % h) * w + ((x + w - 4) % w)] > 0.24) {
        p.dot(x, y, sand[0]); // 언덕이 드리운 그늘
        continue;
      }
      // 사구: 바람결을 따라 휜 물결. 한쪽 비탈만 밝다
      const t = ((x * 6 + y * 10) / w + warp[i] * 3.2) * 2;
      const f = t - Math.floor(t);
      p.dot(x, y, sand[tone(f < 0.72 ? 0.35 + f * 0.62 : 0.12, x, y, 5)]);
    }
  }
  // 곧은 도로와 드문 차 불빛
  for (let y = 0; y < h; y++) {
    const x = Math.floor(w * 0.62 + Math.sin((y / h) * Math.PI * 2) * 40);
    p.rect(x, y, 3, 1, hex('#15161a'));
    if (y % 6 < 3) p.dot(x + 1, y, hex('#4a4238'));
    if (hash(y, 141) < 0.02) p.dot(x + (hash(y, 142) < 0.5 ? 0 : 2), y, LAMP[0]);
  }
  for (let n = 0; n < 60; n++) p.dot(Math.floor(w * 0.62 + (hash(n, 151) - 0.5) * 60 + 30), Math.floor(h * 0.3 + (hash(n, 152) - 0.5) * 34), LAMP[n % 3 ? 2 : 1]);
}

const PAINT: Record<SkyRegion, (p: Painter) => void> = { city, sea, mountain, desert };

export function renderGround(region: SkyRegion): Bitmap {
  const p = new Painter(GROUND_W, GROUND_H);
  PAINT[region](p);
  return p;
}

// ─── 구름 ───

export const CLOUD_SIZES: readonly [number, number][] = [[150, 84], [190, 96], [120, 64], [240, 120]];

/** 높이를 부드럽게 (봉우리 사이 골이 줄무늬로 보이지 않게) */
function soften(a: Float32Array, w: number, h: number, passes: number): void {
  const t = new Float32Array(a.length);
  for (let n = 0; n < passes; n++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[y * w + x] = (a[y * w + Math.max(0, x - 1)] + a[y * w + x] * 2 + a[y * w + Math.min(w - 1, x + 1)]) / 4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = (t[Math.max(0, y - 1) * w + x] + t[y * w + x] * 2 + t[Math.min(h - 1, y + 1) * w + x]) / 4;
  }
}

/** 뭉게구름 한 덩어리: 크고 작은 봉우리가 뭉쳐 솟고, 왼쪽 위가 달빛을 받는다. 가장자리만 점묘로 흩어진다 */
export function renderCloud(index: number): Bitmap {
  const [w, h] = CLOUD_SIZES[index % CLOUD_SIZES.length];
  const warp = fbm(w, h, 4, 3, 200 + index * 13);
  const tones = pal('#2b3848', '#3a4a5c', '#4c5f73', '#61778b', '#7a90a2');
  // 봉우리: 가운데는 크게, 가장자리로 갈수록 작게
  const puffs: [number, number, number][] = [];
  for (let i = 0; i < 26; i++) {
    const a = hash(i, 300 + index) * Math.PI * 2;
    const q = Math.sqrt(hash(i, 320 + index));
    const r = h * (0.27 - q * 0.15) * (0.75 + hash(i, 340 + index) * 0.5);
    puffs.push([w / 2 + Math.cos(a) * q * (w / 2 - r - 6), h / 2 + Math.sin(a) * q * (h / 2 - r - 6), r]);
  }
  const hgt = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = warp[y * w + x];
      let top = 0;
      for (const [px, py, r] of puffs) {
        const k = 1 - ((x + n * 16 - px) ** 2 + (y - n * 12 - py) ** 2) / (r * r);
        if (k > 0) top = Math.max(top, Math.sqrt(k) * r + r * 0.4);
      }
      hgt[y * w + x] = top > 0 ? top + n * 7 : 0;
    }
  }
  soften(hgt, w, h, 2);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = hgt[y * w + x];
      const d = BAYER[(y & 3) * 4 + (x & 3)] / 16;
      if (v < 3 + d * 7) continue;
      const back = hgt[Math.max(0, y - 2) * w + Math.max(0, x - 2)];
      const c = tones[tone(0.42 + (v - back) * 0.055 + v / h * 0.35 + (0.5 - y / h) * 0.25, x, y, 5, 0.8)];
      const o = (y * w + x) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
  return { w, h, data };
}
