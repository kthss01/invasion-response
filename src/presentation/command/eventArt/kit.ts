// 사건 장면 그림의 공통 도구 [잠정]. 프롤로그 그림 도구(점묘 하늘·빛 번짐·픽셀 사각형)를 그대로 쓰고, 작은 사람과 덮개만 더한다.
// 장면 크기는 도트 320×112 다. 양옆 40칸은 좁은 카드에서 잘리므로 주인공은 가운데 240칸에 둔다. 아래 24줄은 제목이 겹친다.
import { px, rnd as rnd3, type Ctx, type Sheet } from '../../prologue/art/kit';

export { beam, canvasOf, disc, flames, glow, line, poly, px, ridge, rnd, sky, smokeColumn, stars, type Ctx, type Sheet } from '../../prologue/art/kit';

export const ART_W = 320;
export const ART_H = 112;

/** 장면 하나. paint 는 한 번 구워 두고, live 는 프레임마다 그 위에 덧그린다 (멈춘 그림은 live(g, 0)) */
export interface EventScene {
  paint(s: Sheet): void;
  /** live 가 도는 프레임 수 (4~8) */
  frames?: number;
  live?(g: Ctx, f: number): void;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** 점묘로 색을 덮는다. 위쪽 밀도 k0 → 아래쪽 밀도 k1 (0~1) */
export function haze(g: Ctx, x: number, y: number, w: number, h: number, color: string, k0: number, k1 = k0): void {
  g.fillStyle = color;
  for (let j = 0; j < h; j++) {
    const k = k0 + ((k1 - k0) * j) / Math.max(1, h - 1);
    let run = -1;
    for (let i = 0; i <= w; i++) {
      const on = i < w && BAYER[((y + j) & 3) * 4 + ((x + i) & 3)] < k;
      if (on && run < 0) run = i;
      if (!on && run >= 0) {
        g.fillRect(x + run, y + j, i - run, 1);
        run = -1;
      }
    }
  }
}

/** 타원 테두리 (점선은 gap 칸마다 한 칸을 비운다) */
export function ring(g: Ctx, cx: number, cy: number, rx: number, ry: number, color: string, gap = 0, from = 0, to = Math.PI * 2): void {
  const n = Math.max(8, Math.ceil((rx + ry) * 3.4));
  for (let i = 0; i <= n; i++) {
    if (gap > 0 && i % gap === gap - 1) continue;
    const a = from + ((to - from) * i) / n;
    px(g, cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 1, 1, color);
  }
}

export interface Look {
  body: string;
  head?: string;
  /** 빛을 받는 쪽 테두리 색과 방향 (-1 왼쪽, 1 오른쪽) */
  rim?: string;
  side?: -1 | 1;
  /** up = 두 팔을 든다, reach = 빛 쪽 팔을 앞으로 뻗는다 */
  arm?: 'up' | 'reach';
  hat?: 'cap' | 'brim' | 'hood';
  /** 등짐 색 */
  pack?: string;
}

/** 선 사람. (x, y) = 발 가운데, h = 키. 키 4~40 에서 읽히게 비율만 지킨다 */
export function person(g: Ctx, x: number, y: number, h: number, l: Look): void {
  const u = h / 12;
  const hw = Math.max(2, Math.round(3 * u));
  const hh = Math.max(1, Math.round(3 * u));
  const tw = Math.max(2, Math.round(4 * u));
  const th = Math.max(2, Math.round(4.6 * u));
  const lh = Math.max(1, h - hh - th);
  const lw = Math.max(1, Math.round(1.5 * u));
  const aw = Math.max(1, Math.round(u));
  const side = l.side ?? -1;
  const x0 = Math.round(x - tw / 2);
  const top = Math.round(y) - h;
  const head = l.head ?? l.body;
  if (l.pack) px(g, side < 0 ? x0 + tw - 1 : x0 - aw - 1, top + hh, aw + 2, Math.round(th * 0.8), l.pack);
  px(g, x0, y - lh, lw, lh, l.body);
  px(g, x0 + tw - lw, y - lh, lw, lh, l.body);
  px(g, x0, top + hh, tw, th, l.body);
  if (h >= 7) {
    const up = Math.round(th * 0.7);
    for (const d of [-1, 1] as const) {
      const ax = d < 0 ? x0 - aw : x0 + tw;
      if (l.arm === 'up') px(g, ax, top + hh - up + 1, aw, up + 1, l.body);
      else if (l.arm === 'reach' && d === side) px(g, d < 0 ? ax - Math.round(2 * u) : ax, top + hh + 1, aw + Math.round(2 * u), aw, l.body);
      else px(g, ax, top + hh + (u > 1.4 ? 1 : 0), aw, Math.round(th * 0.85), l.body);
    }
  }
  const hx = Math.round(x - hw / 2);
  px(g, hx, top, hw, hh, head);
  if (l.hat === 'cap') px(g, side < 0 ? hx - 1 : hx, top, hw + 1, Math.max(1, Math.round(u)), l.body);
  if (l.hat === 'brim') px(g, hx - Math.max(1, Math.round(u)), top + Math.max(0, Math.round(u) - 1), hw + 2 * Math.max(1, Math.round(u)), 1, l.body);
  if (l.hat === 'hood') px(g, hx - 1, top + hh - 1, hw + 2, Math.max(1, Math.round(u)), l.body);
  if (l.rim) {
    px(g, side < 0 ? hx : hx + hw - 1, top, 1, hh, l.rim);
    if (h >= 6) px(g, side < 0 ? x0 : x0 + tw - 1, top + hh + 1, 1, Math.max(1, th - 2), l.rim);
  }
}

/** 등을 보이고 앉은 사람: 머리와 아래로 넓어지는 몸통. (x, y) = 엉덩이 바닥 가운데 */
export function sitter(g: Ctx, x: number, y: number, h: number, l: Look, tilt = 0): void {
  const hw = Math.max(2, Math.round(h * 0.34));
  const hh = Math.max(2, Math.round(h * 0.32));
  const bh = h - hh;
  const top = Math.round(y) - h;
  for (let j = 0; j < bh; j++) {
    const half = Math.round(hw * 0.5 + 1 + (j / bh) * hw * 0.55);
    px(g, Math.round(x) - half, top + hh + j, half * 2, 1, l.body);
  }
  const hx = Math.round(x - hw / 2) + tilt;
  px(g, hx, top, hw, hh, l.head ?? l.body);
  if (l.arm === 'up') {
    const a = Math.max(1, Math.round(h / 12));
    px(g, Math.round(x) - hw - a, top - Math.round(hh * 0.4), a, hh + 2, l.body);
    px(g, Math.round(x) + hw, top - Math.round(hh * 0.4), a, hh + 2, l.body);
  }
  if (l.rim) {
    px(g, hx, top, hw, 1, l.rim);
    const half = Math.round(hw * 0.5 + 1);
    if (h >= 8) px(g, (l.side ?? -1) < 0 ? Math.round(x) - half : Math.round(x), top + hh, half, 1, l.rim);
  }
}

/** 불 켜진 창이 흩어진 건물 덩어리 */
export function tower(g: Ctx, x: number, y: number, w: number, h: number, fill: string, lit: readonly string[], density: number, seed: number, rim?: string): void {
  px(g, x, y, w, h, fill);
  if (rim) px(g, x, y, 1, h, rim);
  for (let j = 3; j < h - 2; j += 4) {
    for (let i = 2; i < w - 2; i += 3) {
      const r = rnd3(x + i, y + j, seed);
      if (r < density) px(g, x + i, y + j, 2, 2, lit[Math.floor(rnd3(i, j, seed + 1) * lit.length)]);
    }
  }
}
