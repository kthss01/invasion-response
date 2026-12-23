// 물건·연구 그림의 픽셀 판과 모형 굽기 (순수 계산, DOM 없음).
// 모형은 외계인 그림과 같은 래스터라이저(aliens/raster.ts)를 쓴다. 빛(왼쪽 위)·외곽선·명암 단계가 게임 그림과 같아진다.
import { Rig, rasterize, type Material, type Pixels, type Vec } from '../aliens/raster';

export const INK = '#07070c';

/** 모형 하나: 좌표 단위는 자유(대략 40 안팎). 굽기 전에 칸 크기에 맞춰 늘이고 가운데로 옮긴다 */
export type Model = (g: Rig) => void;

/** RGBA 그림판 */
export class Plate {
  readonly data: Pixels;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  /** 점 하나. a < 1 이면 밑그림과 섞는다 */
  set(x: number, y: number, hex: string, a = 1): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const v = parseInt(hex.slice(1), 16);
    this.mix((y * this.w + x) * 4, v >> 16, (v >> 8) & 255, v & 255, a);
  }

  private mix(o: number, r: number, g: number, b: number, a: number): void {
    const d = this.data;
    const under = d[o + 3] / 255;
    const out = a + under * (1 - a);
    if (out <= 0) return;
    d[o] = (r * a + d[o] * under * (1 - a)) / out;
    d[o + 1] = (g * a + d[o + 1] * under * (1 - a)) / out;
    d[o + 2] = (b * a + d[o + 2] * under * (1 - a)) / out;
    d[o + 3] = out * 255;
  }

  rect(x: number, y: number, w: number, h: number, hex: string, a = 1): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, hex, a);
  }

  /** 테두리만 있는 사각형 */
  frame(x: number, y: number, w: number, h: number, hex: string, a = 1): void {
    this.rect(x, y, w, 1, hex, a);
    this.rect(x, y + h - 1, w, 1, hex, a);
    this.rect(x, y + 1, 1, h - 2, hex, a);
    this.rect(x + w - 1, y + 1, 1, h - 2, hex, a);
  }

  /** 찬 타원 */
  disc(cx: number, cy: number, rx: number, ry: number, hex: string, a = 1): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.set(x, y, hex, a);
    }
  }

  /** 다른 그림을 얹는다. tint 는 점마다 색을 바꾸는 함수 */
  blit(src: Plate, x: number, y: number, tint?: (px: readonly [number, number, number, number]) => readonly [number, number, number, number]): void {
    x = Math.round(x);
    y = Math.round(y);
    for (let j = 0; j < src.h; j++) {
      const ty = y + j;
      if (ty < 0 || ty >= this.h) continue;
      for (let i = 0; i < src.w; i++) {
        const tx = x + i;
        if (tx < 0 || tx >= this.w) continue;
        const s = (j * src.w + i) * 4;
        if (src.data[s + 3] === 0) continue;
        let p: readonly [number, number, number, number] = [src.data[s], src.data[s + 1], src.data[s + 2], src.data[s + 3]];
        if (tint) p = tint(p);
        this.mix((ty * this.w + tx) * 4, p[0], p[1], p[2], p[3] / 255);
      }
    }
  }

  /** 색이 칠해진 점의 수 */
  covered(): number {
    let n = 0;
    for (let i = 3; i < this.data.length; i += 4) if (this.data[i] > 0) n += 1;
    return n;
  }
}

/** 물건용 뼈대: 원통이 울퉁불퉁하지 않게 공을 더 촘촘히 잇는다 (외계인은 작전 그림과 같도록 원래 뼈대를 쓴다) */
class SmoothRig extends Rig {
  override limb(a: Vec, ra: number, b: Vec, rb: number, m: Material): this {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.ceil(len / Math.max(0.3, Math.min(ra, rb) * 0.35)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.ball([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], ra + (rb - ra) * t, m);
    }
    return this;
  }
}

/** 화면에 비친 모형의 테두리 [왼쪽, 위, 오른쪽, 아래] (시점은 raster.ts 와 같은 30도 내려보기) */
function boundsOf(g: Rig): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of g.prims) {
    const m = p.m;
    const row = (a: number, b: number, c: number): [number, number] => {
      const e = [a * m[0] + b * m[4] + c * m[8], a * m[1] + b * m[5] + c * m[9], a * m[2] + b * m[6] + c * m[10]];
      const at = a * m[3] + b * m[7] + c * m[11];
      return [at, p.kind === 'ball' ? Math.hypot(...e) : Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2])];
    };
    const [cx, ex] = row(1, 0, 0);
    const [cy, ey] = row(0, 0.5, -0.866);
    x0 = Math.min(x0, cx - ex);
    x1 = Math.max(x1, cx + ex);
    y0 = Math.min(y0, cy - ey);
    y1 = Math.max(y1, cy + ey);
  }
  return [x0, y0, x1, y1];
}

export interface BakeOptions {
  /** 테두리에서 비울 폭 (외곽선 1px 포함) */
  pad?: number;
  /** 세로 자리: 가운데(기본) 또는 바닥에 붙임 */
  stand?: boolean;
  /** 이보다 크게 늘이지 않는다 */
  maxScale?: number;
  rim?: string;
  /** 작전에 나오는 외계인 몸: 원래 뼈대로 굽는다 */
  body?: boolean;
}

/** 모형을 w × h 칸에 꽉 차게 굽는다 (배경은 투명) */
export function bake(model: Model, w: number, h: number, o: BakeOptions = {}): Plate {
  const pad = o.pad ?? 2;
  const make = (): Rig => (o.body ? new Rig() : new SmoothRig());
  const first = make();
  model(first);
  const out = new Plate(w, h);
  if (first.prims.length === 0) return out;
  const [x0, y0, x1, y1] = boundsOf(first);
  const s = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0), o.maxScale ?? Infinity);
  const cell = Math.max(w, h);
  const cy = o.stand ? h / 2 - pad - ((y1 - y0) * s) / 2 : 0;
  const move: Vec = [(-(x0 + x1) / 2) * s, 0, (((y0 + y1) / 2) * s - cy) / 0.866];
  const g = make();
  g.at(move, { scale: s }, () => model(g));
  const px = rasterize(g, 0, { cell, ground: 0, outline: INK, outlinePx: 1, rim: o.rim });
  const src = new Plate(cell, cell);
  src.data.set(px);
  out.blit(src, Math.round((w - cell) / 2), Math.round((h - cell) / 2));
  return out;
}

/** 모르는 대상 가리기: 형태만 남긴 어두운 실루엣과 옅은 둘레 */
export function silhouette(src: Plate, fill = '#1a2230', edge = '#4a5b70'): Plate {
  const out = new Plate(src.w, src.h);
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < src.w && y < src.h && src.data[(y * src.w + x) * 4 + 3] === 255;
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) if (on(x, y)) out.set(x, y, on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? fill : edge);
  }
  return out;
}

/** 도면: 외곽선과 색이 갈리는 곳을 밝은 선으로, 면은 옅은 파랑으로 바꾼다 */
export function blueprint(src: Plate, line = '#bfe6ff', soft = '#4f94c4'): Plate {
  const out = new Plate(src.w, src.h);
  const at = (x: number, y: number): number => (y < 0 || x < 0 || x >= src.w || y >= src.h ? -1 : (y * src.w + x) * 4);
  const lum = (o: number): number => (o < 0 || src.data[o + 3] < 255 ? -1 : src.data[o] * 0.3 + src.data[o + 1] * 0.59 + src.data[o + 2] * 0.11);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const l = lum(at(x, y));
      if (l < 0) continue;
      if (l < 12) {
        out.set(x, y, line);
        continue;
      }
      const r = lum(at(x + 1, y));
      const d = lum(at(x, y + 1));
      const edge = (r >= 12 && Math.abs(r - l) > 26) || (d >= 12 && Math.abs(d - l) > 26);
      if (edge) out.set(x, y, soft);
      else out.set(x, y, '#2b6a9a', 0.18 + (l / 255) * 0.42);
    }
  }
  return out;
}
