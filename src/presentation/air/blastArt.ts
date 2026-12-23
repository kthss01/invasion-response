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
      const wide = (1 - up) * Math.min(1, 0.4 + up * 3) * 4.8 * (0.75 + 0.25 * Math.sin(ph * 2 + up * 7));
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

// ─── 추락 자국 ───

export const CRATER_FRAMES = 4;
/** land: 파인 흙과 그을음, 박힌 잔해, 식어 가는 불씨 / sea: 흰 거품 고리와 떠오른 잔해 */
export type CraterKind = 'land' | 'sea';

const LAND: Rgb[] = ['#0d0a0b', '#1a1314', '#2b2120', '#453631', '#6b5548'].map(hex);
const SEA: Rgb[] = ['#0b1f2c', '#17455a', '#4f93a8', '#a9d8e0', '#f2fbfc'].map(hex);
const HULL: Rgb[] = ['#2a1f3b', '#6d568a', '#b79ad6'].map(hex);

/** 추락 자국 한 프레임. radius 는 아트 픽셀. land 의 프레임은 불씨 깜박임, sea 는 거품이 퍼지는 순서다 */
export function renderCrater(kind: CraterKind, radius: number, frame: number): PixelImage {
  const size = Math.ceil(radius * 2.9) + 4;
  const data = new Uint8ClampedArray(size * size * 4);
  const put = (x: number, y: number, c: Rgb, a = 255) => {
    const o = (y * size + x) * 4;
    data[o] = c[0];
    data[o + 1] = c[1];
    data[o + 2] = c[2];
    data[o + 3] = a;
  };
  const grow = kind === 'sea' ? 0.72 + (0.28 * frame) / (CRATER_FRAMES - 1) : 1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2;
      const dy = (y + 0.5 - size / 2) / 0.72; // 비스듬히 미끄러져 박힌 납작한 자국
      const ang = Math.atan2(dy, dx);
      const n = blob(dx * 0.32 + 30, dy * 0.32 + 30, 41);
      const d = Math.hypot(dx, dy) / (radius * grow) + (n - 0.5) * 0.34;
      if (kind === 'sea') {
        if (d > 1.12) continue;
        // 바깥 거품 고리와 안쪽에서 솟는 거품, 그 사이는 어두운 물
        if (d > 0.84) { if (n > 0.3 + frame * 0.07) put(x, y, SEA[d > 0.97 ? 3 : 4]); }
        else if (d < 0.36 - frame * 0.05) put(x, y, SEA[n > 0.5 ? 4 : 3]);
        else put(x, y, SEA[n > 0.66 ? 2 : d < 0.6 ? 0 : 1], 235);
        continue;
      }
      // 사방으로 튄 그을음 줄기 (길이가 제각각)
      const ray = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 26);
      const reach = 1 + hash(ray, 7) * 0.42;
      if (d > reach) continue;
      if (d > 1) {
        if ((x + y) % 2 === 0) put(x, y, LAND[1], 200);
        continue;
      }
      // 둔덕: 빛을 받는 왼쪽 위가 어둡고(안쪽 벽) 오른쪽 아래가 밝다
      const lit = (dx + dy) / radius;
      let c = d > 0.8 ? LAND[lit > 0.2 ? 4 : 3] : d > 0.6 ? LAND[lit > 0.3 ? 3 : 2] : LAND[n > 0.55 ? 1 : 0];
      // 바닥에 남은 불씨가 번갈아 밝아진다
      const e = hash(Math.floor(x / 2) + 11, Math.floor(y / 2) + 5);
      if (d < 0.72 && e > 0.86) c = HEAT[2 + ((Math.floor(e * 1000) + frame) % 3)];
      put(x, y, c);
    }
  }
  // 박힌 선체 조각: 삐죽한 삼각 판. 같은 모양을 아래로 겹쳐 두께(어두운 옆면)를 만든다
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + hash(i, 3) * 0.8;
    const r = radius * grow * (i === 0 ? 0.08 : 0.42 + hash(i, 9) * 0.2);
    const cx = size / 2 + Math.cos(a) * r;
    const cy = size / 2 + Math.sin(a) * r * 0.72;
    const len = radius * (i === 0 ? 0.34 : 0.17 + hash(i, 13) * 0.08);
    const turn = hash(i, 17) * Math.PI * 2;
    const tri = [0, 2.3, 3.7].map((o, k) => [cx + Math.cos(turn + o) * len * (k ? 0.7 : 1.3), cy + Math.sin(turn + o) * len * (k ? 0.6 : 1)]);
    const inside = (x: number, y: number) => {
      let sign = 0;
      for (let k = 0; k < 3; k++) {
        const [ax, ay] = tri[k];
        const [bx, by] = tri[(k + 1) % 3];
        const c = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
        if (c && sign && c !== sign) return false;
        sign ||= c;
      }
      return true;
    };
    const thick = Math.max(1, Math.round(radius / 14));
    for (const [drop, c] of [[thick + 1, LAND[0]], [thick, HULL[0]], [0, HULL[1]]] as const) {
      for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) if (inside(x + 0.5, y + 0.5 - drop)) put(x, y, c === HULL[1] && !inside(x + 0.5, y - 0.5) ? HULL[2] : c);
    }
  }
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
