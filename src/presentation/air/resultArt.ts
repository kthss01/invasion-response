// 요격 결과 그림: 결과 화면 맨 위와 지휘소 사건 카드에 놓는 넓은 도트 그림 한 장.
// 한눈에 "떨어졌다 / 하늘에서 터졌다 / 놓쳤다 / 물러났다 / 잃었다"를 가르는 것이 목적이다.
// 모두 코드로 그린다. render 는 DOM 을 쓰지 않고(단위 테스트 가능), 같은 종류·크기면 늘 같은 그림이 나온다.
// 빛은 왼쪽 위에서 온다. 화면에는 정수 배율로만 올린다 (artCanvas).
import { hash } from './airPixels';

/**
 * crash 연기를 끌며 언덕 너머로 떨어지는 선체 / breakup 밤하늘에서 갈라져 흩어지는 조각 /
 * escaped 멀어지는 모선 / aborted 기지로 돌아서는 요격기 / lost 불붙은 요격기와 낙하산 /
 * crashSite 땅에 박힌 선체 (지상) / debrisField 들판에 흩어진 조각 (지상) /
 * landing 낮게 미끄러져 내려앉는 온전한 선체 / landingSite 숲 사이에 내려앉아 불을 켠 선체 (지상)
 */
export type ResultArtKind = 'crash' | 'breakup' | 'escaped' | 'aborted' | 'lost' | 'crashSite' | 'debrisField' | 'landing' | 'landingSite';

export interface ArtImage {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** 그림 높이 (아트 픽셀). 너비는 놓일 자리에 맞춘다 */
export const RESULT_ART_H = 64;
/** 화면 배율 */
export const RESULT_ART_SCALE = 2;

const SKY = [0x060a13, 0x0a111e, 0x0f192a, 0x152238, 0x1c2d45];
const SHELL = { edge: 0x05080a, dark: 0x1c1430, mid: 0x3a2c55, lit: 0x62507f, rim: 0xa48fc0, light: 0xa6ff4d };
const HEAT = [0xfff7d6, 0xffd866, 0xff9a34, 0xd8482a, 0x7c2c2a];
const SMOKE = [0x16151b, 0x23212a, 0x34313c, 0x4a4652];
const DUST = [0x1a1612, 0x3a3026, 0x5a4c3a, 0x7a6850];
const TREE = { body: 0x081014, lit: 0x16262b, wood: 0x241b15, split: 0x8a7458 };
const JET = { edge: 0x05080a, dark: 0x3b4c62, mid: 0x8493a2, lit: 0xdfe7ec, glass: 0x5aa8ff };

class Pic {
  readonly data: Uint8ClampedArray;

  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  px(x: number, y: number, c: number): void {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const o = (y * this.w + x) * 4;
    this.data[o] = c >> 16;
    this.data[o + 1] = (c >> 8) & 255;
    this.data[o + 2] = c & 255;
    this.data[o + 3] = 255;
  }

  rect(x: number, y: number, w: number, h: number, c: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }

  /** 타원. dither 가 있으면 가장자리 띠(안쪽 비율 dither~1)를 체크 무늬로 성기게 찍는다 */
  disc(cx: number, cy: number, rx: number, ry: number, c: number, dither = 1): void {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
        if (d > 1 || (d > dither && (x + y) % 2 !== 0)) continue;
        this.px(x, y, c);
      }
    }
  }

  /** 울퉁불퉁한 덩어리 (연기·불) */
  blob(cx: number, cy: number, r: number, c: number, seed: number): void {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const a = Math.atan2(y + 0.5 - cy, x + 0.5 - cx);
        const k = 0.78 + 0.3 * hash(Math.floor(((a + Math.PI) / (Math.PI * 2)) * 7) + seed, seed * 3 + 1);
        if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r * k) this.px(x, y, c);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, c: number): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
  }

  /** 볼록 다각형. fn 이 있으면 픽셀마다 색을 고른다 */
  poly(pts: readonly (readonly [number, number])[], c: number | ((x: number, y: number) => number)): void {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
        let sign = 0;
        let inside = true;
        for (let k = 0; k < pts.length && inside; k++) {
          const [ax, ay] = pts[k];
          const [bx, by] = pts[(k + 1) % pts.length];
          const s = Math.sign((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax));
          if (s && sign && s !== sign) inside = false;
          sign ||= s;
        }
        if (inside) this.px(x, y, typeof c === 'number' ? c : c(x, y));
      }
    }
  }
}

// ─── 공통 재료 ───

/** 밤하늘: 띠로 끊은 색, 별, 낮게 깔린 구름 */
function nightSky(p: Pic, horizon: number, salt: number): void {
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const v = (y / horizon) * (SKY.length - 1) + ((x + y) % 2) * 0.35;
      p.px(x, y, SKY[Math.max(0, Math.min(SKY.length - 1, Math.floor(v)))]);
    }
  }
  for (let y = 1; y < horizon - 6; y++) {
    for (let x = 0; x < p.w; x++) {
      const s = hash(x + salt * 31, y + 7);
      if (s > 0.993) p.px(x, y, s > 0.998 ? 0xdfe9f5 : 0x7f93b0);
    }
  }
  for (let i = 0; i < 4; i++) {
    const cx = hash(i + salt, 91) * p.w;
    const cy = horizon * (0.45 + 0.4 * hash(i + salt, 17));
    p.disc(cx, cy, 16 + hash(i, 5) * 22, 1.6 + hash(i, 8) * 1.4, 0x121c2c, 0.6);
  }
}

/** 언덕 능선 두 겹. glowAt 이 있으면 그 너머에서 불빛이 번진다 */
function hills(p: Pic, base: number, salt: number): void {
  const far = (x: number): number => base + Math.sin(x * 0.034 + salt) * 3.5 + Math.sin(x * 0.011 + salt * 2) * 4;
  const near = (x: number): number => base + 7 + Math.sin(x * 0.05 + salt * 3) * 2.5 + Math.sin(x * 0.017) * 2;
  for (let x = 0; x < p.w; x++) {
    const tree = hash(x + salt * 13, 3) > 0.72 ? 1 + Math.floor(hash(x, 9) * 2) : 0;
    for (let y = Math.floor(far(x)) - tree; y < p.h; y++) p.px(x, y, y < far(x) + 1 ? 0x18242c : 0x0d161b);
    for (let y = Math.floor(near(x)); y < p.h; y++) p.px(x, y, y < near(x) + 1 ? 0x0f181c : 0x070c0f);
  }
}

/** 외계 비행체 옆모습: 납작한 갑각 원반과 돔. tilt 는 기운 각도(rad), lights 는 테두리 불빛이 켜져 있는가 */
function saucer(p: Pic, cx: number, cy: number, r: number, tilt: number, lights: boolean): void {
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const ry = r * 0.34;
  for (let pass = 0; pass < 2; pass++) {
    const grow = pass === 0 ? 1 : 0;
    for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) {
      for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const u = dx * cos + dy * sin;
        const v = dy * cos - dx * sin;
        const body = Math.hypot(u / (r + grow), v / (ry + grow));
        const dome = Math.hypot(u / (r * 0.42 + grow), (v + ry * 0.7) / (r * 0.34 + grow));
        if (body > 1 && (dome > 1 || v > 0)) continue;
        if (pass === 0) {
          p.px(x, y, SHELL.edge);
          continue;
        }
        if (body > 1) p.px(x, y, u < -r * 0.1 ? SHELL.rim : SHELL.lit); // 돔
        else if (v < -ry * 0.45) p.px(x, y, u < r * 0.2 ? SHELL.lit : SHELL.mid);
        else if (v > ry * 0.3) p.px(x, y, SHELL.dark);
        else p.px(x, y, Math.abs(v) < 1 && lights && Math.floor(u + r) % 4 === 0 ? SHELL.light : SHELL.mid);
      }
    }
  }
}

/** 부서진 외피 조각: 삐죽한 판. 깨진 면(hot)이 달아올라 있다 */
function shard(p: Pic, cx: number, cy: number, size: number, ang: number, hot: boolean): void {
  const at = (a: number, k: number): [number, number] => [cx + Math.cos(ang + a) * size * k, cy + Math.sin(ang + a) * size * k];
  const pts = [at(0, 1.25), at(2.2, 0.8), at(3.5, 0.55), at(4.6, 0.85)];
  const big = pts.map(([x, y]) => [cx + (x - cx) * (1 + 1.4 / size) + (x < cx ? -0.5 : 0.5), cy + (y - cy) * (1 + 1.4 / size) + (y < cy ? -0.5 : 0.5)] as const);
  p.poly(big, SHELL.edge);
  p.poly(pts, (x, y) => (y + x * 0.5 < cy + cx * 0.5 - size * 0.15 ? SHELL.rim : y > cy + size * 0.3 ? SHELL.dark : SHELL.lit));
  if (hot) {
    const [hx, hy] = at(3.5, 0.5);
    p.px(hx, hy, HEAT[1]);
    p.px(hx + 1, hy, HEAT[2]);
  }
}

/** 연기 꼬리: (x0,y0) → (x1,y1) 을 bend 만큼 휘어 잇는다. 끝(t=1)으로 갈수록 짙고 가늘다 */
function smokeTrail(p: Pic, x0: number, y0: number, x1: number, y1: number, bend: number, r0: number, r1: number, seed: number): void {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2.2);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * bend + (hash(i + seed, 3) - 0.5) * 2;
    const r = r0 + (r1 - r0) * t;
    p.blob(x + 1, y + 1, r, SMOKE[0], i + seed);
    p.blob(x, y, r * 0.86, SMOKE[t > 0.75 ? 1 : t > 0.35 ? 2 : 3], i + seed + 40);
    if (r > 2.4) p.blob(x - r * 0.3, y - r * 0.3, r * 0.4, SMOKE[t > 0.6 ? 2 : 3], i + seed + 80);
  }
}

function flame(p: Pic, cx: number, cy: number, r: number, seed: number): void {
  p.blob(cx, cy, r, HEAT[3], seed);
  p.blob(cx, cy, r * 0.72, HEAT[2], seed + 1);
  p.blob(cx, cy, r * 0.42, HEAT[1], seed + 2);
  if (r > 3) p.blob(cx, cy, r * 0.2, HEAT[0], seed + 3);
}

/** 요격기 (위에서 본 작은 화살 모양). ang 은 기수 방향, s 는 길이의 절반 */
function jet(p: Pic, cx: number, cy: number, ang: number, s: number, burning = false): void {
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const at = (u: number, v: number): [number, number] => [cx + (u * cos - v * sin) * s, cy + (u * sin + v * cos) * s];
  const shape = (k: number): (readonly [number, number])[][] => [
    [at(1.1 + k, 0), at(0.2, 0.3 + k), at(-0.95 - k, 0.34 + k), at(-0.95 - k, -0.34 - k), at(0.2, -0.3 - k)], // 동체
    [at(0.45 + k, 0), at(-0.55, 1 + k), at(-0.95 - k, 1 + k), at(-0.8 - k, 0)], // 날개
    [at(0.45 + k, 0), at(-0.8 - k, 0), at(-0.95 - k, -1 - k), at(-0.55, -1 - k)],
  ];
  const k = 1.3 / s;
  for (const q of shape(k)) p.poly(q, JET.edge);
  const [body, w1, w2] = shape(0);
  // 빛이 왼쪽 위에서 오므로 화면에서 위쪽을 보는 날개가 밝다
  const upper = at(-0.8, 0.9)[1] < at(-0.8, -0.9)[1] ? w1 : w2;
  p.poly(w1, w1 === upper ? JET.mid : JET.dark);
  p.poly(w2, w2 === upper ? JET.mid : JET.dark);
  p.poly(body, JET.lit);
  const [gx, gy] = at(0.3, 0);
  p.px(gx, gy, JET.glass);
  const [ex, ey] = at(-1.15, 0);
  if (burning) flame(p, ex, ey, s * 0.42, 7);
  else {
    p.px(ex, ey, HEAT[1]);
    const [fx, fy] = at(-1.45, 0);
    p.px(fx, fy, HEAT[2]);
  }
}

/** 지상 그림의 바탕: 낮은 하늘과 들판 */
function field(p: Pic, horizon: number, salt: number): void {
  nightSky(p, horizon, salt);
  for (let x = 0; x < p.w; x++) {
    const ridge = horizon - 2 - Math.sin(x * 0.03 + salt) * 2 - (hash(x + salt, 5) > 0.7 ? 2 : 0);
    for (let y = Math.floor(ridge); y < horizon; y++) p.px(x, y, 0x0b1317);
  }
  const GRASS = [0x10181a, 0x141e1d, 0x192421, 0x1e2a25];
  for (let y = horizon; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const d = (y - horizon) / (p.h - horizon);
      const n = hash(Math.floor(x / (2 + d * 3)) + salt, Math.floor(y / 2) + 11);
      p.px(x, y, GRASS[Math.max(0, Math.min(3, Math.floor(d * 2.4 + n * 1.3)))]);
    }
  }
}

/** 땅에 박힌 조각: 그림자, 파인 흙, 조각, 식어 가는 빛 */
function stuck(p: Pic, x: number, y: number, size: number, ang: number, glow: number | null): void {
  p.disc(x + size * 0.4, y + size * 0.55, size * 1.2, size * 0.34, 0x080d0f, 0.7);
  p.disc(x, y + size * 0.5, size * 0.9, size * 0.26, 0x241d18);
  shard(p, x, y - size * 0.2, size, ang, false);
  if (glow !== null) {
    p.px(x - 1, y + size * 0.3, glow);
    p.px(x, y + size * 0.3, 0xe8fbff);
    p.px(x + size * 0.9, y + size * 0.62, glow);
  }
}

// ─── 장면 ───

function crash(p: Pic): void {
  const base = p.h * 0.76;
  nightSky(p, base, 1);
  const hx = p.w * 0.7;
  const hy = base - 7;
  // 떨어질 자리의 붉은 빛이 능선 너머로 번진다
  p.disc(hx + 8, base + 2, 30, 11, 0x2a1a1c, 0.55);
  p.disc(hx + 8, base + 3, 18, 7, 0x4a2418, 0.6);
  smokeTrail(p, p.w * 0.08, p.h * 0.04, hx - 12, hy - 10, -5, 6.5, 3.2, 5);
  flame(p, hx - 15, hy - 10, 4.6, 3);
  saucer(p, hx, hy, 20, 0.5, false);
  flame(p, hx - 7, hy - 7, 3.2, 9);
  flame(p, hx + 6, hy + 1, 2.4, 12);
  // 떨어져 나가는 불티
  for (let i = 0; i < 9; i++) p.px(hx - 16 - i * 5 + hash(i, 2) * 4, hy - 14 - i * 3 + hash(i, 6) * 6, HEAT[1 + (i % 3)]);
  hills(p, base, 1.3);
  // 능선에 걸린 선체 아래로 튀는 흙과 불빛
  p.disc(hx + 9, base + 4, 9, 2, 0x7c2c2a, 0.5);
  for (let i = 0; i < 5; i++) p.px(hx + 2 + i * 4, base + 1 - (i % 2) * 2, HEAT[2]);
}

function breakup(p: Pic): void {
  const base = p.h * 0.8;
  nightSky(p, base, 2);
  const cx = p.w * 0.5;
  const cy = p.h * 0.36;
  // 터진 자리: 식어 가는 불덩이와 퍼지는 충격 고리
  p.disc(cx, cy, 30, 20, 0x1f1a30, 0.55);
  p.disc(cx, cy, 21, 14, 0x3a2030, 0.6);
  for (let a = 0; a < 44; a++) {
    const t = (a / 44) * Math.PI * 2;
    if (a % 3 !== 0) p.px(cx + Math.cos(t) * 37, cy + Math.sin(t) * 24, 0xc9c3f0);
  }
  // 조각마다 터진 자리에서 이어지는 연기 꼬리. 멀리 간 조각일수록 더 처진다
  const reach = Math.min(p.w * 0.44, 104);
  const bits: [number, number, number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2 + (hash(i, 4) - 0.5) * 0.4;
    const d = reach * (0.5 + 0.5 * hash(i, 12));
    const y = cy + Math.sin(a) * Math.min(d * 0.5, p.h * 0.27) + d * 0.1;
    bits.push([cx + Math.cos(a) * d, Math.max(7, Math.min(base - 7, y)), 4.2 + hash(i, 21) * 3.8, a * 2.3]);
  }
  // 꼬리는 조각 가까이에서만 짙다 (터진 자리까지 이으면 거미 다리처럼 보인다)
  bits.forEach(([x, y], i) => smokeTrail(p, cx + (x - cx) * 0.52, cy + (y - cy) * 0.52 - 1, x, y, -2.5, 1.3, 2.4, i * 9));
  flame(p, cx, cy, 11, 4);
  p.blob(cx - 1, cy - 1, 3.4, 0xffffff, 2);
  bits.forEach(([x, y, size, ang], i) => {
    shard(p, x, y, size, ang, true);
    if (i % 2 === 0) flame(p, x - Math.cos(ang) * 1.5, y - size * 0.5, 1.9, i);
  });
  for (let i = 0; i < 26; i++) {
    const a = hash(i, 31) * Math.PI * 2;
    const d = 12 + hash(i, 37) * reach * 0.8;
    p.px(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.55 + d * 0.1, HEAT[1 + (i % 3)]);
  }
  hills(p, base, 2.6);
}

function escaped(p: Pic): void {
  const base = p.h * 0.8;
  nightSky(p, base, 3);
  const ux = p.w * 0.76;
  const uy = p.h * 0.22;
  // 모선이 속도를 올려 멀어진다: 뒤로 길게 남는 빛줄기
  for (let i = 0; i < 46; i++) {
    const c = i < 10 ? 0xe8fbff : i < 24 ? 0x7fd4ff : 0x2c5a78;
    if (i < 24 || i % 2 === 0) p.px(ux - 12 - i * 1.5, uy + 5 + i * 0.62, c);
    if (i % 3 === 0 && i > 6) p.px(ux - 10 - i * 1.5, uy + 9 + i * 0.62, 0x2c5a78);
  }
  saucer(p, ux, uy, 12, -0.38, true);
  // 닿지 못한 예광탄
  const jx = p.w * 0.24;
  const jy = p.h * 0.6;
  for (let i = 0; i < 5; i++) p.rect(jx + 16 + i * 11, jy - 6 - i * 4.4, 3, 1, i < 3 ? HEAT[1] : HEAT[4]);
  jet(p, jx, jy, -0.4, 8);
  hills(p, base, 3.4);
}

function aborted(p: Pic): void {
  const base = p.h * 0.78;
  nightSky(p, base, 4);
  // 멀리 남은 모선
  saucer(p, p.w * 0.82, p.h * 0.2, 8, 0.05, true);
  // 기지 쪽으로 기수를 돌린 요격기 두 대와 배기 자국
  const jx = p.w * 0.4;
  const jy = p.h * 0.44;
  for (let i = 0; i < 22; i++) if (i % 2 === 0) p.px(jx + 12 + i * 2, jy - 5 - i * 0.9, i < 10 ? 0x8fa3c0 : 0x3a4a60);
  jet(p, jx, jy, Math.PI - 0.42, 9);
  jet(p, jx + 26, jy + 12, Math.PI - 0.42, 6);
  hills(p, base, 4.8);
  // 왼쪽 아래 기지의 유도등
  for (let i = 0; i < 6; i++) p.px(p.w * 0.06 + i * 5, base + 8 + i * 0.6, i % 2 ? 0x6cf08a : 0xffd27a);
  p.rect(p.w * 0.06 - 5, base + 5, 3, 3, 0x6cf08a);
}

function lost(p: Pic): void {
  const base = p.h * 0.8;
  nightSky(p, base, 5);
  // 화면 밖으로 걸친 큰 모선
  saucer(p, p.w * 0.9, p.h * 0.12, 30, 0.12, true);
  // 불붙어 떨어지는 요격기
  const jx = p.w * 0.56;
  const jy = p.h * 0.56;
  smokeTrail(p, p.w * 0.28, p.h * 0.08, jx - 7, jy - 6, 5, 5, 2.2, 11);
  jet(p, jx, jy, 0.75, 8, true);
  flame(p, jx - 3, jy - 4, 2.6, 5);
  // 비상 탈출한 조종사의 낙하산
  const px = p.w * 0.2;
  const py = p.h * 0.4;
  for (let y = -7; y <= 1; y++) {
    for (let x = -9; x <= 9; x++) {
      const d = Math.hypot(x / 8, y / 6);
      if (d > 1.12 || (y === 1 && Math.abs(x) % 4 === 2)) continue;
      p.px(px + x, py + y, d > 0.9 || y === 1 ? JET.edge : Math.abs(x) % 6 < 2 ? 0xff6668 : x + y < -3 ? 0xffffff : 0xdfe7ec);
    }
  }
  p.line(px - 6, py + 1, px, py + 10, 0x8a9a9c);
  p.line(px + 6, py + 1, px, py + 10, 0x8a9a9c);
  p.rect(px - 1, py + 10, 2, 3, JET.lit);
  hills(p, base, 5.2);
}

function crashSite(p: Pic): void {
  const horizon = Math.round(p.h * 0.42);
  field(p, horizon, 6);
  const wx = p.w * 0.6;
  const wy = p.h * 0.62;
  // 미끄러지며 파인 긴 고랑이 선체까지 이어진다
  for (let x = 0; x < wx; x++) {
    const t = x / wx;
    const y = p.h * 0.94 - t * (p.h * 0.94 - wy - 4);
    const half = 1 + (1 - t) * 3.4;
    for (let k = -half; k <= half; k++) p.px(x, y + k, Math.abs(k) > half - 1 ? 0x2f2821 : 0x0c0a0a);
  }
  smokeTrail(p, wx + 26, 2, wx + 3, wy - 12, -6, 7, 2.6, 21);
  p.disc(wx + 5, wy + 7, 26, 6, 0x070a0c, 0.7);
  saucer(p, wx, wy, 23, 0.3, false);
  // 박힌 쪽을 덮은 흙더미
  p.disc(wx + 17, wy + 11, 14, 5, 0x241d18);
  p.disc(wx + 15, wy + 9, 10, 3, 0x2f2821);
  flame(p, wx - 8, wy - 9, 3.4, 2);
  flame(p, wx + 9, wy - 3, 2.6, 8);
  // 새어 나온 빛
  p.disc(wx - 20, wy + 13, 7, 2, 0x35315a, 0.6);
  p.px(wx - 20, wy + 13, 0x8a7cff);
}

function debrisField(p: Pic): void {
  const horizon = Math.round(p.h * 0.36);
  field(p, horizon, 7);
  // 한쪽으로 길게 흩뿌려진 조각들: 멀수록 작고 위에 놓인다
  const n = 8;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = p.w * (0.07 + 0.86 * t) + (hash(i, 3) - 0.5) * 12;
    const depth = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(i * 2.4 + 1));
    const y = horizon + 5 + depth * (p.h - horizon - 12);
    const size = 2.6 + depth * 5.4;
    // 짧게 파인 자국
    for (let k = 0; k < size * 2.4; k++) p.px(x - size - k, y + size * 0.5 + k * 0.18, k % 3 === 2 ? 0x2f2821 : 0x0c0a0a);
    stuck(p, x, y, size, 4.1 + hash(i, 8) * 1.2, i % 3 === 1 ? 0x7fd4ff : i % 3 === 2 ? null : 0x8a7cff);
    if (i % 3 === 2) flame(p, x + size * 0.8, y - 1, 1.6 + depth, i);
    if (i % 4 === 0) smokeTrail(p, x + 6, y - 18 - depth * 8, x + 1, y - size, -2, 2.6, 1.1, i * 5);
  }
  // 놈들이 거두다 만 수거 상자
  const bx = p.w * 0.36;
  const by = p.h * 0.8;
  p.disc(bx + 3, by + 5, 9, 2.4, 0x080d0f, 0.7);
  p.rect(bx - 6, by - 5, 12, 9, SHELL.edge);
  p.rect(bx - 5, by - 4, 10, 7, SHELL.mid);
  p.rect(bx - 5, by - 4, 10, 2, SHELL.lit);
  p.rect(bx - 5, by + 1, 10, 2, SHELL.dark);
  p.rect(bx - 1, by - 1, 2, 2, SHELL.light);
}

/** 침엽수 한 그루: 층진 가지와 짧은 밑동. base 는 밑동이 닿는 y, h 는 키 */
function pine(p: Pic, x: number, base: number, h: number): void {
  x = Math.floor(x);
  for (let j = 0; j < h; j++) {
    const y = base - h + j;
    const half = j >= h - Math.max(1, Math.floor(h / 7)) ? (h > 18 ? 1 : 0) : Math.floor(((j % 3) + 1 + j * 0.35) * (h > 18 ? 0.75 : 0.6));
    for (let i = -half; i <= half; i++) p.px(x + i, y, i === -half && half > 0 && j % 3 !== 2 ? TREE.lit : TREE.body);
  }
}

/** 꺾인 나무: 허옇게 찢긴 그루터기와 지나간 쪽(오른쪽)으로 누운 줄기 */
function snapped(p: Pic, x: number, base: number, len: number): void {
  p.rect(x, base - 3, 2, 3, TREE.wood);
  p.px(x, base - 4, TREE.split);
  p.px(x + 1, base - 3, TREE.split);
  p.line(x + 3, base - 2, x + 3 + len, base, TREE.wood);
  p.line(x + 3, base - 3, x + 2 + len, base - 1, 0x3a2c22);
  p.disc(x + 5 + len, base - 1, 3.4, 1.8, TREE.body);
  p.px(x + 4 + len, base - 2, TREE.lit);
}

/** 지평선의 숲. gap(x) 가 참인 자리는 선체가 훑고 지나가 우듬지가 날아갔다 */
function treeLine(p: Pic, horizon: number, salt: number, tall: number, gap: (x: number) => boolean): void {
  for (let x = -2; x < p.w + 3; x += 3) {
    const n = hash(x + salt * 7, 23);
    const tx = x + Math.floor(n * 2);
    if (gap(tx)) {
      p.rect(tx, horizon - 2, 1, 3, TREE.body);
      if (n > 0.4) p.px(tx, horizon - 3, TREE.split);
      continue;
    }
    pine(p, tx, horizon + 1, Math.round(tall * (0.55 + 0.45 * hash(x + salt, 41))));
  }
}

/** 땅을 긁은 고랑: (x0,y0) 먼 곳에서 (x1,y1) 가까운 곳으로 넓어진다. 양옆에 밀려난 흙 둔덕 */
function furrow(p: Pic, x0: number, y0: number, x1: number, y1: number, wide: number): void {
  const n = Math.ceil(Math.abs(x1 - x0) + Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * Math.pow(t, 0.8);
    const half = 0.6 + wide * t;
    for (let k = -half - 1; k <= half + 1; k++) p.px(x, y + k, Math.abs(k) > half ? (k < 0 ? 0x43382c : 0x2a231c) : 0x0a0908);
  }
}

/** 흙먼지: (x0,y0) 에서 막 일어나 (x1,y1) 쪽으로 뭉게뭉게 부풀며 옅어진다. 연기와 달리 흙빛이고 띄엄띄엄하다 */
function dustPlume(p: Pic, x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, seed: number): void {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / ((r0 + r1) * 0.8)));
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    const r = r0 + (r1 - r0) * t;
    const x = x0 + (x1 - x0) * t + (hash(i + seed, 5) - 0.5) * 2;
    const y = y0 + (y1 - y0) * t + (hash(i + seed, 9) - 0.5) * 2;
    p.disc(x, y, r * 1.2, r, DUST[1], 0.5);
    if (t > 0.7) {
      p.disc(x - r * 0.2, y - r * 0.2, r * 0.7, r * 0.6, DUST[2], 0.2);
      continue;
    }
    p.blob(x + 0.5, y + 0.5, r * 0.82, DUST[1], i + seed);
    p.blob(x - r * 0.15, y - r * 0.2, r * 0.6, DUST[2], i + seed + 20);
    p.blob(x - r * 0.35, y - r * 0.4, r * 0.28, DUST[3], i + seed + 40);
  }
}

/** 선체에 켜진 불: 돔의 창과 테두리 등, 배 아래 땅에 번지는 초록빛 */
function shipLights(p: Pic, cx: number, cy: number, r: number, tilt: number): void {
  const ry = r * 0.34;
  const at = (u: number, v: number): [number, number] => [cx + u * Math.cos(tilt) - v * Math.sin(tilt), cy + u * Math.sin(tilt) + v * Math.cos(tilt)];
  for (let i = -2; i <= 2; i++) {
    const [x, y] = at(i * r * 0.14 - 1, -ry * 0.7 - r * 0.15);
    p.rect(x, y, 2, 1, i === -2 ? 0xe6ffc0 : SHELL.light);
  }
  for (const u of [-r + 1, r - 2]) {
    const [x, y] = at(u, 0);
    p.px(x, y, 0xe6ffc0);
  }
}

/** 경비로 선 외계인: 큰 머리와 가는 몸의 실루엣. side 는 빛을 받는 쪽 (-1 왼쪽, 1 오른쪽) */
function sentry(p: Pic, x: number, y: number, side: number): void {
  const rows = ['.###.', '#####', '#o#o#', '.###.', '..#..', '.###.', '#.#.#', '#.#.#', '.#.#.', '.#.#.'];
  x = Math.floor(x) - 2;
  y = Math.floor(y) - rows.length;
  rows.forEach((row, j) => {
    for (let i = 0; i < 5; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      const rim = side > 0 ? row.lastIndexOf('#') === i : row.indexOf('#') === i;
      p.px(x + i, y + j, ch === 'o' ? 0xe8fbff : rim ? 0x86d246 : 0x05080a);
    }
  });
  // 비껴 든 무기
  p.line(x + (side > 0 ? 0 : 4), y + 8, x + (side > 0 ? -2 : 6), y + 4, 0x7f93b0);
}

/** 불시착: 터지지 않은 선체가 낮은 각도로 숲을 훑고 들판을 긁으며 미끄러진다. 불은 없고 등이 켜져 있다 */
function landing(p: Pic): void {
  const horizon = Math.round(p.h * 0.5);
  field(p, horizon, 11);
  const x = Math.round(p.w * 0.62);
  const y = Math.round(p.h * 0.6);
  const gx = x - Math.min(p.w * 0.4, 104);
  const gw = Math.min(16, Math.max(9, p.w * 0.07));
  // 내려온 길: 하늘에 남은 옅은 빛줄기가 숲의 파인 자리로 이어진다
  for (let i = 0; i < 40; i++) {
    const sx = gx - 4 - i * 1.9;
    const sy = horizon - 7 - i * 0.55;
    if (i % 3 !== 2) p.px(sx, sy, i < 12 ? 0x6fae6a : 0x2f5a4c);
  }
  treeLine(p, horizon, 3, 11, (tx) => Math.abs(tx - gx) < gw);
  const rear = x - 15;
  furrow(p, gx, horizon + 2, rear, y + 11, 2.6);
  // 고랑 옆으로 꺾여 누운 나무
  const cut = Math.max(2, Math.floor((rear - gx) / 30));
  for (let i = 0; i < cut; i++) {
    const t = (i + 0.5) / cut;
    const fx = gx + (rear - gx) * t;
    const fy = horizon + 2 + (y + 9 - horizon) * Math.pow(t, 0.8);
    snapped(p, fx - 4, fy + (i % 2 ? 7 + t * 4 : -3 - t * 2), 5 + t * 4);
  }
  // 뒤로 길게 이는 흙먼지: 선체 바로 뒤가 가장 크고 밝다
  dustPlume(p, rear - 30, y - 1, gx + 6, horizon, 2.2, 1.4, 3);
  dustPlume(p, rear + 5, y + 7, rear - Math.min(50, p.w * 0.27), y - 13, 2.6, 7.5, 17);
  // 선체 그림자와 배 아래 번지는 불빛
  p.disc(x + 3, y + 10, 26, 3.6, 0x070a0c, 0.7);
  p.disc(x + 2, y + 10, 17, 2.2, 0x1f3320, 0.5);
  // 등불이 끌린 자국
  for (let k = 0; k < 18; k++) if (k % 4 !== 3) p.px(x - 25 - k, y - 4, k < 4 ? 0x86d246 : k < 9 ? 0x5f9a3a : 0x2f4a2c);
  saucer(p, x, y, 23, 0.14, true);
  shipLights(p, x, y, 23, 0.14);
  // 앞머리가 밀어 올린 흙더미와 튀는 흙덩이
  p.disc(x + 19, y + 11, 9, 3.2, DUST[1]);
  p.disc(x + 18, y + 10, 6, 1.8, DUST[2]);
  for (let i = 0; i < 12; i++) {
    const a = -0.2 - hash(i, 51) * 1.3;
    const d = 6 + hash(i, 53) * 13;
    p.px(x + 20 + Math.cos(a) * d, y + 9 + Math.sin(a) * d * 0.8, DUST[1 + (i % 3)]);
  }
  for (let i = 0; i < 7; i++) p.px(rear - 4 - hash(i, 61) * 20, y - 2 - hash(i, 63) * 11, DUST[2 + (i % 2)]);
  // 앞을 가로막은 숲
  pine(p, Math.min(p.w - 5, x + 38), p.h - 2, 25);
  pine(p, p.w * 0.04, p.h + 2, 30);
}

/** 불시착한 자리: 숲 사이에 온전한 선체가 불을 켠 채 앉아 있다. 뒤로 고랑, 열린 출입구의 빛, 경비 */
function landingSite(p: Pic): void {
  const horizon = Math.round(p.h * 0.38);
  field(p, horizon, 5);
  const x = Math.round(p.w * 0.56);
  const y = Math.round(p.h * 0.55);
  const gx = Math.max(8, x - Math.min(p.w * 0.36, 90));
  const gw = Math.max(7, p.w * 0.05);
  treeLine(p, horizon, 9, 15, (tx) => Math.abs(tx - gx) < gw);
  // 숲을 뚫고 들어온 고랑이 선체 뒤까지 이어진다
  furrow(p, gx, horizon + 1, x - 22, y + 8, 3);
  snapped(p, gx + gw * 0.6, horizon + 6, 5);
  snapped(p, gx - gw - 2, horizon + 9, 6);
  if (x - gx > 60) snapped(p, (gx + x) / 2 - 6, y + 9, 7);
  p.disc(x + 4, y + 10, 34, 5.5, 0x070a0c, 0.7);
  saucer(p, x, y, 28, 0.03, true);
  shipLights(p, x, y, 28, 0.03);
  // 뒤쪽에 밀려 쌓인 흙
  p.disc(x - 23, y + 10, 8, 2.6, DUST[1]);
  p.disc(x - 24, y + 9, 5, 1.4, DUST[2]);
  // 열린 출입구와 경사로, 땅으로 퍼지는 빛
  const dx = x + 3;
  p.disc(dx + 3, y + 20, 22, 7, 0x1c301d, 0.45);
  p.disc(dx + 3, y + 19, 13, 4, 0x2f5226, 0.55);
  p.disc(dx + 3, y + 18, 7, 2, 0x4a7a2e, 0.6);
  p.poly([[dx - 1, y + 9], [dx + 7, y + 9], [dx + 11, y + 17], [dx - 5, y + 17]], SHELL.edge);
  p.poly([[dx, y + 9], [dx + 6, y + 9], [dx + 9, y + 16], [dx - 3, y + 16]], (_x, py) => ((py - y) % 2 ? 0x5f9a3a : 0x86d246));
  p.rect(dx - 1, y + 2, 8, 8, SHELL.edge);
  p.rect(dx, y + 3, 6, 7, SHELL.light);
  p.rect(dx + 1, y + 4, 4, 6, 0xe6ffc0);
  // 경비: 출입구 양옆과 조금 떨어진 곳
  sentry(p, dx - 9, y + 20, 1);
  sentry(p, dx + 16, y + 21, -1);
  sentry(p, Math.min(p.w - 9, dx + 34), y + 24, -1);
  // 앞을 가린 숲
  pine(p, p.w * 0.03, p.h + 3, 34);
  pine(p, Math.max(p.w - 4, 0) - (p.w > 200 ? 6 : 0), p.h + 2, 30);
  if (p.w > 180) pine(p, p.w * 0.12, p.h + 5, 24);
}

const SCENES: Record<ResultArtKind, (p: Pic) => void> = { crash, breakup, escaped, aborted, lost, crashSite, debrisField, landing, landingSite };

export function renderResultArt(kind: ResultArtKind, w: number, h = RESULT_ART_H): ArtImage {
  const p = new Pic(Math.max(96, Math.round(w)), h);
  SCENES[kind](p);
  return { w: p.w, h: p.h, data: p.data };
}

/** 결과 그림 캔버스. cssWidth(자리의 너비, CSS px)에 들어가는 가장 넓은 정수 배율 그림을 만든다 */
export function resultArtCanvas(kind: ResultArtKind, cssWidth: number, label: string, h = RESULT_ART_H): HTMLCanvasElement {
  const canvas = artCanvas(renderResultArt(kind, Math.floor(cssWidth / RESULT_ART_SCALE), h), 'result-art');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  canvas.dataset.art = kind;
  return canvas;
}

function artCanvas(img: ArtImage, className: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  canvas.width = img.w;
  canvas.height = img.h;
  canvas.style.width = `${img.w * RESULT_ART_SCALE}px`;
  canvas.style.height = `${img.h * RESULT_ART_SCALE}px`;
  const g = canvas.getContext('2d');
  if (g) g.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.w, img.h), 0, 0);
  return canvas;
}

/** 작전 표식 (16×16): 추락지 = 땅에 박힌 선체, 잔해 지대 = 흩어진 세 조각, 불시착 = 온전한 선체와 열린 승강구 */
export function renderOpIcon(kind: 'crash' | 'debris' | 'grounded'): ArtImage {
  const p = new Pic(18, 18);
  if (kind === 'crash') {
    p.disc(9, 14, 8, 2.4, 0x2f2821);
    saucer(p, 8, 10, 7, 0.45, false);
    flame(p, 5, 4, 2.2, 3);
    p.disc(12, 14, 5, 1.6, 0x241d18);
  } else if (kind === 'grounded') {
    // 반듯하게 앉은 선체, 켜진 테두리 불빛, 배 아래로 열린 출입구에서 땅으로 퍼지는 빛
    p.disc(9, 15.5, 8.5, 2, 0x10181a);
    p.disc(9, 15.5, 6, 1.4, 0x27401f);
    saucer(p, 9, 8, 7.6, 0, true);
    for (const x of [2, 5, 12, 15]) p.px(x, 8, SHELL.light);
    p.rect(6, 4, 2, 1, SHELL.light);
    p.rect(10, 4, 2, 1, SHELL.light);
    p.rect(7, 9, 4, 4, SHELL.edge);
    p.rect(8, 10, 2, 3, 0xe6ffc0);
    p.rect(6, 13, 6, 2, SHELL.edge);
    p.rect(7, 13, 4, 1, 0x86d246);
    p.rect(7, 14, 4, 1, 0x5f9a3a);
  } else {
    shard(p, 5, 6, 3.6, 4.2, true);
    shard(p, 13, 8, 3, 5.4, false);
    shard(p, 8, 14, 3.2, 3.4, true);
    p.px(11, 3, HEAT[1]);
    p.px(15, 14, HEAT[2]);
    p.px(2, 12, 0x7fd4ff);
  }
  return { w: p.w, h: p.h, data: p.data };
}

export function opIconCanvas(kind: 'crash' | 'debris' | 'grounded'): HTMLCanvasElement {
  const canvas = artCanvas(renderOpIcon(kind), 'op-icon');
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}
