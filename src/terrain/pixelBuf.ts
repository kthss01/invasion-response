// 바닥 구획 하나를 그리는 픽셀 버퍼. DOM 을 쓰지 않으므로 단위 테스트에서 그대로 돌릴 수 있다.
// 좌표는 모두 "아트 픽셀" 월드 좌표(1 = 월드 2단위)이고, 구획 밖은 잘린다. 색은 0xRRGGBB.
import { NoiseField, rand3 } from './noise';

/** 빛이 바닥을 이 밝기보다 밝게 만들지 않는다 (0~255). 유닛·탄보다 먼저 눈에 띄지 않게 하는 상한 [잠정] */
export const LIGHT_CAP = 96;

/** 셰이더가 "그리지 않음"을 뜻하는 값 */
export const SKIP = -1;

/** 밤 색조: 채도를 desat 만큼 빼고 r·g·b 배를 곱한다 */
export interface Grade {
  desat: number;
  r: number;
  g: number;
  b: number;
}

export class PixelBuf {
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  x0 = 0;
  y0 = 0;
  private fields: NoiseField[] = [];

  constructor(readonly size: number) {
    this.data = new Uint8ClampedArray(size * size * 4);
    this.data.fill(255);
  }

  /** 구획 원점을 옮긴다 (내용은 ground 단계에서 모두 덮어쓴다) */
  moveTo(x0: number, y0: number): void {
    this.x0 = x0;
    this.y0 = y0;
  }

  /** 이 구획의 값 잡음 (slot 마다 버퍼를 재사용한다) */
  noise(slot: number, scale: number, salt: number): Float32Array {
    return (this.fields[slot] ??= new NoiseField(this.size)).fill(this.x0, this.y0, scale, salt);
  }

  px(x: number, y: number, c: number, a = 1): void {
    const ix = Math.floor(x) - this.x0;
    const iy = Math.floor(y) - this.y0;
    if (ix < 0 || iy < 0 || ix >= this.size || iy >= this.size) return;
    const o = (iy * this.size + ix) * 4;
    const d = this.data;
    if (a >= 1) {
      d[o] = c >> 16;
      d[o + 1] = (c >> 8) & 255;
      d[o + 2] = c & 255;
      return;
    }
    d[o] += ((c >> 16) - d[o]) * a;
    d[o + 1] += (((c >> 8) & 255) - d[o + 1]) * a;
    d[o + 2] += ((c & 255) - d[o + 2]) * a;
  }

  rect(x: number, y: number, w: number, h: number, c: number, a = 1): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c, a);
  }

  /** 1px 선 */
  line(x0: number, y0: number, x1: number, y1: number, c: number, a = 1): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, a);
  }

  /** (cx, cy) 중심, angle 만큼 돌린 사각 영역의 픽셀마다 fn(u, v) 색을 칠한다. u·v 는 물체 좌표 */
  stamp(cx: number, cy: number, angle: number, hw: number, hh: number, fn: (u: number, v: number) => number, a = 1): void {
    this.scan(cx, cy, angle, hw, hh, (x, y, u, v) => {
      const c = fn(u, v);
      if (c >= 0) this.px(x, y, c, a);
    });
  }

  /** 영역의 밝기를 fn(u, v) 배로 바꾼다 (그림자·그을음). 1 이면 그대로 */
  shade(cx: number, cy: number, angle: number, hw: number, hh: number, fn: (u: number, v: number) => number): void {
    this.scan(cx, cy, angle, hw, hh, (x, y, u, v) => {
      const f = fn(u, v);
      if (f === 1) return;
      const o = ((y - this.y0) * this.size + (x - this.x0)) * 4;
      this.data[o] *= f;
      this.data[o + 1] *= f;
      this.data[o + 2] *= f;
    });
  }

  /** 구획 전체에 색조를 입힌다. 빛보다 먼저 불러, 빛이 닿은 곳만 따뜻하게 남긴다 */
  grade(k: Grade): void {
    const d = this.data;
    for (let o = 0; o < d.length; o += 4) {
      const l = (d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11) * k.desat;
      d[o] = (d[o] * (1 - k.desat) + l) * k.r;
      d[o + 1] = (d[o + 1] * (1 - k.desat) + l) * k.g;
      d[o + 2] = (d[o + 2] * (1 - k.desat) + l) * k.b;
    }
  }

  /** 바닥에 떨어지는 빛 웅덩이. 세 단으로 끊고 경계만 흩뜨려 픽셀 그림처럼 보이게 한다. 빛에 없는 색은 눌러 색조를 뚜렷하게 한다 */
  light(cx: number, cy: number, r: number, c: number, power: number, squash = 0.82): void {
    const lr = (c >> 16) / 255;
    const lg = ((c >> 8) & 255) / 255;
    const lb = (c & 255) / 255;
    this.scan(cx, cy, 0, r, r * squash, (x, y, u, v) => {
      const d = Math.hypot(u, v / squash) / r;
      if (d >= 1) return;
      const f = (1 - d) * (1 - d) * 3.4 + (rand3(x, y, 0x2e) - 0.5) * 0.5;
      const k = (f < 0.35 ? 0 : f < 0.9 ? 1 : f < 1.7 ? 2 : 3) * 0.33 * power;
      if (k === 0) return;
      const o = ((y - this.y0) * this.size + (x - this.x0)) * 4;
      const p = this.data;
      const lift = (v: number, l: number): number => (v >= LIGHT_CAP ? v : Math.min(LIGHT_CAP, v * (1 + 0.5 * k * l - 0.42 * k * (1 - l)) + 26 * k * l * l));
      p[o] = lift(p[o], lr);
      p[o + 1] = lift(p[o + 1], lg);
      p[o + 2] = lift(p[o + 2], lb);
    });
  }

  private scan(cx: number, cy: number, angle: number, hw: number, hh: number, fn: (x: number, y: number, u: number, v: number) => void): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ex = Math.abs(cos) * hw + Math.abs(sin) * hh;
    const ey = Math.abs(sin) * hw + Math.abs(cos) * hh;
    const xa = Math.max(this.x0, Math.floor(cx - ex));
    const xb = Math.min(this.x0 + this.size - 1, Math.ceil(cx + ex));
    const ya = Math.max(this.y0, Math.floor(cy - ey));
    const yb = Math.min(this.y0 + this.size - 1, Math.ceil(cy + ey));
    for (let y = ya; y <= yb; y++) {
      const dy = y + 0.5 - cy;
      for (let x = xa; x <= xb; x++) {
        const dx = x + 0.5 - cx;
        const u = dx * cos + dy * sin;
        const v = dy * cos - dx * sin;
        if (u >= -hw && u <= hw && v >= -hh && v <= hh) fn(x, y, u, v);
      }
    }
  }
}
