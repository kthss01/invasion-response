// 폭발·연기·불·파편 재료 그림. 순서와 시간은 렌더러(추락 연출)가 정하고, 여기는 프레임 그림만 만든다.
import { Mesh, addOutline, cellFor, hash, hex, matte, pose, renderMesh, type PixelImage, type Rgb } from './airPixels';

/** 뜨거움 → 식음: 흰빛, 노랑, 주황, 빨강, 그을음 연기 */
const HEAT: Rgb[] = ['#fff7d6', '#ffd866', '#ff9a34', '#d8482a', '#7c2c2a', '#3a2f36', '#26222b'].map(hex);

export const BLAST_FRAMES = 12;
/** 미리 정한 폭발 반지름 (아트 픽셀). 다른 크기는 가장 가까운 것을 쓴다 */
export const BLAST_RADII: readonly number[] = [7, 13, 22, 36, 56];

function blob(x: number, y: number, seed: number): number {
  // 부드러운 덩어리 잡음 (칸 사이 보간)
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const a = hash(ix + 500, iy * 31 + seed);
  const b = hash(ix + 501, iy * 31 + seed);
  const c = hash(ix + 500, (iy + 1) * 31 + seed);
  const d = hash(ix + 501, (iy + 1) * 31 + seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** 불덩이 한 프레임: 빠르게 부풀고 바깥부터 식어 연기로 흩어진다 */
export function renderBlast(radius: number, frame: number, variant: number): PixelImage {
  const size = radius * 2 + 4;
  const data = new Uint8ClampedArray(size * size * 4);
  const t = (frame + 0.5) / BLAST_FRAMES;
  const grow = 1 - Math.pow(1 - t, 3);
  const R = radius * (0.35 + 0.65 * grow);
  const s = 3.2 / Math.min(radius, 22); // 큰 폭발은 크기만 키우지 않고 덩어리를 더 잘게 나눈다
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2;
      const dy = y + 0.5 - size / 2;
      const d = Math.hypot(dx, dy) / R;
      if (d > 1.15) continue;
      const n = blob(dx * s + 20, dy * s + 20 - t * 1.4, variant * 77 + 3) * 0.65 + blob(dx * s * 2.3 + 40, dy * s * 2.3 + 40, variant * 77 + 9) * 0.35;
      const body = 1 - d + (n - 0.5) * 0.7;
      if (body < 0.04) continue;
      // 뒤로 갈수록 덩어리째 구멍이 나며 흩어진다
      if (t > 0.5 && n < 0.18 + (t - 0.5) * 1.15) continue;
      const cool = t * 6.4 + d * 1.6 - (n - 0.5) * 2.4 - 0.9;
      const c = HEAT[Math.max(0, Math.min(HEAT.length - 1, Math.floor(cool)))];
      const o = (y * size + x) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
  return { size, data };
}

// ─── 연기·불 ───

export const SMOKE_FRAMES = 6;
export const SMOKE_VARIANTS = 3;
export const SMOKE_CELL = 22;

/** 연기 뭉치: 나이가 들수록 커지고 옅어진다 (옅음은 점묘). dark 는 추락 기체의 검은 연기 */
export function renderSmoke(age: number, variant: number, dark: boolean): PixelImage {
  const size = SMOKE_CELL;
  const data = new Uint8ClampedArray(size * size * 4);
  const t = age / (SMOKE_FRAMES - 1);
  const R = 4 + t * 6;
  const tones = (dark ? ['#1b191f', '#2a272e', '#3b3740', '#524d56'] : ['#46525e', '#64727f', '#8795a1', '#adb9c2']).map(hex);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2;
      const dy = y + 0.5 - size / 2;
      const n = blob(dx * 0.32 + 30, dy * 0.32 + 30, variant * 53 + 200);
      const v = 1 - Math.hypot(dx, dy) / R + (n - 0.5) * 0.8;
      if (v < 0.08) continue;
      if (((x + y * 2 + variant) % 4) / 4 < t * 0.75 - v * 0.5) continue;
      const c = tones[Math.max(0, Math.min(3, Math.floor(1.6 - (dx + dy * 1.3) * 0.16 + (n - 0.5) * 2)))];
      const o = (y * size + x) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
  return { size, data };
}

export const FIRE_FRAMES = 6;
export const FIRE_CELL = 14;

/** 기체에 붙은 불: 위로 핥는 작은 불꽃 (반복) */
export function renderFire(frame: number): PixelImage {
  const size = FIRE_CELL;
  const data = new Uint8ClampedArray(size * size * 4);
  const ph = (frame / FIRE_FRAMES) * Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const up = (size - 2 - y) / (size - 3); // 0 아래 → 1 위
      if (up < 0) continue;
      const sway = Math.sin(ph + up * 4) * up * 2;
      const wide = (1 - up) * 4.6 * (0.75 + 0.25 * Math.sin(ph * 2 + up * 7));
      const d = Math.abs(x + 0.5 - size / 2 - sway) / Math.max(0.3, wide);
      if (d > 1) continue;
      const c = HEAT[Math.min(3, Math.floor(d * 2 + up * 2.4))];
      const o = (y * size + x) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
  addOutline(data, size, 1, HEAT[4]);
  return { size, data };
}

export const DECOY_FRAMES = 4;
export const DECOY_CELL = 18;

/** 유인탄: 흰 심과 십자로 뻗었다 줄어드는 불빛. 탄·미사일과 달리 방향이 없다 */
export function renderDecoy(frame: number): PixelImage {
  const size = DECOY_CELL;
  const data = new Uint8ClampedArray(size * size * 4);
  const c = size / 2 - 0.5;
  const straight = [7, 5, 4, 5][frame % DECOY_FRAMES];
  const diagonal = [2, 3, 4, 3][frame % DECOY_FRAMES];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - c);
      const dy = Math.abs(y - c);
      const d = Math.hypot(dx, dy);
      const ray = (Math.min(dx, dy) < 1 && Math.max(dx, dy) < straight) || (Math.abs(dx - dy) < 0.5 && dx < diagonal);
      if (d > 3 && !ray) continue;
      const col = HEAT[d < 2 ? 0 : d < 3.4 ? 1 : 2];
      const o = (y * size + x) * 4;
      data[o] = col[0];
      data[o + 1] = col[1];
      data[o + 2] = col[2];
      data[o + 3] = 255;
    }
  }
  addOutline(data, size, 1, HEAT[4]);
  return { size, data };
}

// ─── 파편 ───

export const DEBRIS_SHAPES = 4;
export const DEBRIS_FRAMES = 8;
export const DEBRIS_CELL = cellFor(24);
/** 아군 장갑판, 외계 갑각 */
export type DebrisKind = 'craft' | 'alien';

const DEBRIS_MAT = {
  craft: matte('#232f40', '#3b4c62', '#8493a2', '#b9c5ce', '#eef3f5'),
  alien: matte('#150f1f', '#2a1f3b', '#5a4376', '#8a6bab', '#c3a6dc'),
};
const SHAPES: number[][] = [
  [-9, -3, 4, -5, 9, 1, -2, 5],
  [-6, -6, 6, -3, 2, 6],
  [-8, -2, 8, -2, 8, 2, -8, 2],
  [-5, -5, 1, -6, 6, -1, 3, 5, -4, 3],
];

/** 구르는 파편: 프레임마다 제자리에서 뒤집히며 돈다 */
export function renderDebris(kind: DebrisKind, shape: number, frame: number): PixelImage {
  const m = new Mesh().plate(SHAPES[shape % SHAPES.length], -1.2, 1.2, DEBRIS_MAT[kind], 0.6);
  const a = (frame / DEBRIS_FRAMES) * Math.PI * 2;
  return renderMesh(m, pose(a, a + shape, 0.4), DEBRIS_CELL);
}
