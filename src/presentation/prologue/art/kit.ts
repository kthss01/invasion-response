// 프롤로그 그림의 공통 도구: 점묘 하늘·빛 번짐·픽셀 사각형. 그림 한 칸 = 캔버스 1픽셀이고 부드러운 가장자리를 쓰지 않는다.
// 결정적: 연출 전용 해시만 쓴다 (Math.random 미사용).
import { rand3 } from '../../../terrain/noise';

export type Ctx = CanvasRenderingContext2D;

/** 층 하나를 그리는 판. (0, 0)이 무대 왼쪽 위이고 여백 m 만큼 바깥까지 그릴 수 있다 */
export interface Sheet {
  g: Ctx;
  w: number;
  h: number;
  m: number;
}

export type Painter = (s: Sheet) => void;

export const rnd = rand3;

export function px(g: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function canvasOf(w: number, h: number): { canvas: HTMLCanvasElement; g: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('프롤로그 그림용 2D 컨텍스트를 만들 수 없습니다');
  g.imageSmoothingEnabled = false;
  return { canvas, g };
}

/** 구운 픽셀(RGBA)을 가운데 맞춰 붙인다 */
export function stampPixels(g: Ctx, data: Uint8ClampedArray, size: number, cx: number, cy: number, flip = false): void {
  const c = canvasOf(size, size);
  c.g.putImageData(new ImageData(new Uint8ClampedArray(data), size, size), 0, 0);
  g.save();
  g.translate(Math.round(cx), Math.round(cy));
  if (flip) g.scale(-1, 1);
  g.drawImage(c.canvas, -Math.floor(size / 2), -Math.floor(size / 2));
  g.restore();
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** 4×4 점묘 문턱값 0~1 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const dither = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)];

/** 위에서 아래로 색이 바뀌는 하늘. stops = [무대 높이 비율, 색]. 색 사이는 점묘로 섞는다 */
export function sky(s: Sheet, stops: readonly (readonly [number, string])[], steps = 5): void {
  const W = s.w + s.m * 2;
  const H = s.h + s.m * 2;
  const img = new ImageData(W, H);
  const cols = stops.map(([at, c]) => [at, rgb(c)] as const);
  for (let y = 0; y < H; y++) {
    const v = (y - s.m) / s.h;
    let i = 0;
    while (i < cols.length - 2 && v > cols[i + 1][0]) i++;
    const [a, ca] = cols[i];
    const [b, cb] = cols[i + 1];
    const k = Math.max(0, Math.min(1, (v - a) / (b - a))) * steps;
    for (let x = 0; x < W; x++) {
      const q = Math.min(steps, Math.floor(k + dither(x, y))) / steps;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) img.data[o + c] = ca[c] + (cb[c] - ca[c]) * q;
      img.data[o + 3] = 255;
    }
  }
  const c = canvasOf(W, H);
  c.g.putImageData(img, 0, 0);
  s.g.drawImage(c.canvas, -s.m, -s.m);
}

/** 별. density = 100×100 칸마다 개수 */
export function stars(s: Sheet, bottom: number, density: number, seed: number): void {
  const n = Math.round(((s.w + s.m * 2) * (bottom + s.m) * density) / 10000);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(rnd(i, 1, seed) * (s.w + s.m * 2)) - s.m;
    const y = Math.floor(rnd(i, 2, seed) ** 1.3 * (bottom + s.m)) - s.m;
    const b = rnd(i, 3, seed);
    px(s.g, x, y, 1, 1, b > 0.93 ? '#e8f0ff' : b > 0.6 ? '#7f95b8' : '#3f5374');
  }
}

/** 타원 빛 번짐: 밝기를 몇 단계로 끊고 점묘로 섞는다 */
export function glow(g: Ctx, cx: number, cy: number, rx: number, ry: number, color: string, strength: number, levels = 6): void {
  const W = Math.ceil(rx) * 2;
  const H = Math.ceil(ry) * 2;
  if (W < 2 || H < 2) return;
  const img = new ImageData(W, H);
  const [r, gg, b] = rgb(color);
  const x0 = Math.round(cx) - W / 2;
  const y0 = Math.round(cy) - H / 2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot((x + 0.5 - W / 2) / rx, (y + 0.5 - H / 2) / ry);
      if (d >= 1) continue;
      const k = Math.floor((1 - d) ** 1.6 * levels + dither(x0 + x + 4096, y0 + y + 4096)) / levels;
      const o = (y * W + x) * 4;
      img.data[o] = r;
      img.data[o + 1] = gg;
      img.data[o + 2] = b;
      img.data[o + 3] = Math.min(255, 255 * k * strength);
    }
  }
  const c = canvasOf(W, H);
  c.g.putImageData(img, 0, 0);
  g.drawImage(c.canvas, x0, y0);
}

/** 빛 기둥: 위 폭 → 아래 폭으로 벌어지는 사다리꼴. 가운데가 밝고 가장자리는 점묘로 흐려진다 */
export function beam(g: Ctx, x: number, y0: number, y1: number, top: number, bottom: number, color: string, strength: number, lean = 0): void {
  const [r, gg, b] = rgb(color);
  for (let y = Math.round(y0); y < y1; y++) {
    const v = (y - y0) / (y1 - y0);
    const half = (top + (bottom - top) * v) / 2;
    const cx = x + lean * v;
    for (let ix = Math.floor(cx - half); ix <= cx + half; ix++) {
      const e = 1 - Math.abs(ix + 0.5 - cx) / Math.max(1, half);
      const k = Math.floor(e * 4 + dither(ix + 4096, y + 4096)) / 4;
      if (k <= 0) continue;
      g.fillStyle = `rgba(${r}, ${gg}, ${b}, ${(k * strength * (1 - v * 0.35)).toFixed(3)})`;
      g.fillRect(ix, y, 1, 1);
    }
  }
}

/** 산·언덕 윤곽: 바닥까지 채우고 윗선에 밝은 테를 둔다. top(x) = 윗선 y */
export function ridge(s: Sheet, top: (x: number) => number, fill: string, rim?: string): void {
  for (let x = -s.m; x < s.w + s.m; x++) {
    const y = Math.round(top(x));
    px(s.g, x, y, 1, s.h + s.m - y, fill);
    if (rim) px(s.g, x, y, 1, 1, rim);
  }
}

/** 연기 기둥: 바람을 따라 기울며 넓어지는 둥근 덩어리들. 왼쪽 위가 조금 밝다 */
export function smokeColumn(g: Ctx, x: number, y: number, height: number, lean: number, seed: number, dark: string, light: string, width = 7): void {
  const n = Math.round(height / 4);
  for (let i = 0; i < n; i++) {
    const k = i / n;
    const r = Math.round(width * (0.45 + k * 1.25) * (0.75 + rnd(i, 5, seed) * 0.5));
    const cx = x + lean * k ** 1.4 + (rnd(i, 6, seed) - 0.5) * r;
    disc(g, cx, y - height * k, r, dark);
    if (rnd(i, 7, seed) > 0.35) disc(g, cx - r * 0.35, y - height * k - r * 0.35, Math.round(r * 0.5), light);
  }
}

/** 계단 모양 원 */
export function disc(g: Ctx, cx: number, cy: number, r: number, color: string): void {
  g.fillStyle = color;
  const X = Math.round(cx);
  const Y = Math.round(cy);
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y + r * 0.6));
    g.fillRect(X - half, Y + y, half * 2 + 1, 1);
  }
}

/** 불: 위로 뾰족한 불꽃 무리 */
export function flames(g: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  for (const [color, k, lift] of [['#a33a1c', 1, 0], ['#f0762a', 0.7, 0], ['#ffd06a', 0.36, 0]] as const) {
    for (let i = 0; i < w; i++) {
      const e = 1 - Math.abs((i + 0.5) / w - 0.5) * 2;
      const tall = Math.round(h * k * e ** 0.6 * (0.55 + rnd(i >> 1, 3, seed) * 0.6));
      px(g, x + i, y - tall - lift, 1, tall, color);
    }
  }
}

/** 점선 없는 1픽셀 선 */
export function line(g: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, w = 1): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) px(g, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, w, w, color);
}

/** 다각형을 픽셀로 채운다 (부드러운 가장자리 없음) */
export function poly(g: Ctx, pts: readonly (readonly [number, number])[], color: string): void {
  const y0 = Math.floor(Math.min(...pts.map((p) => p[1])));
  const y1 = Math.ceil(Math.max(...pts.map((p) => p[1])));
  g.fillStyle = color;
  for (let y = y0; y < y1; y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      const v = y + 0.5;
      if (ay <= v !== by <= v) xs.push(ax + ((v - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.round(xs[i]);
      g.fillRect(a, y, Math.round(xs[i + 1]) - a, 1);
    }
  }
}
