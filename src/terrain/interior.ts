// 실내 맵 바닥과 벽 (결정 61) [잠정 그림]. 벽 자리는 맵 데이터(interior/layout.ts)를 그대로 따르므로 보이는 벽과 막는 벽이 같다.
// 벽은 밝은 윗면과 그 아래 어두운 앞면으로 높이를 보이고, 벽 아래 바닥에는 그림자를 얹는다. 문은 움직이므로 presentation/interiorView.ts 가 그린다.
import { PIXEL } from '../content/visuals';
import { CELL, FLOOR, YARD, type InteriorLayout } from '../interior/layout';
import { LandingArt } from './interiorArt';
import { hash3, rand3 } from './noise';
import type { PixelBuf } from './pixelBuf';
import { tint } from './props';
import { Scene, type Ambience, type Feature } from './scene';

type Tones = readonly [number, number, number];

interface InteriorStyle {
  floor: Tones;
  seam: number;
  /** 바닥 판에 드물게 박힌 표시등 */
  inlay: number;
  top: Tones;
  edge: number;
  face: Tones;
  rock: Tones;
  yard: Tones;
  vent: number;
  /** 낮은 엄폐물: 벽과 헷갈리지 않게 따뜻한 색 */
  cover: number;
  ambience: Ambience;
}

const STYLES: Record<InteriorLayout['skin'], InteriorStyle> = {
  // 비행체: 보랏빛 도는 어두운 금속. 연두·붉은색은 적 탄·예고와 헷갈리므로 쓰지 않는다
  ship: {
    floor: [0x1f2130, 0x242738, 0x2a2d40],
    seam: 0x171925,
    inlay: 0x4a4488,
    top: [0x474c66, 0x4e5470, 0x565c7a],
    edge: 0x7a80a6,
    face: [0x2c2f44, 0x32364d, 0x383c55],
    rock: [0x0d0e16, 0x10111b, 0x131420],
    yard: [0x24211d, 0x2a2722, 0x312d27],
    vent: 0x12131c,
    cover: 0x6b6046,
    ambience: { fog: 0x7a78a8, fogAlpha: 0.06, mote: 0x8c88c0, moteAlpha: 0.3, motes: 16, windX: 2, windY: -6 },
  },
  // 우리 기지: 회청색 콘크리트와 강판
  base: {
    floor: [0x23282c, 0x282e32, 0x2e3539],
    seam: 0x1a1e21,
    inlay: 0x6a5c34,
    top: [0x4d5558, 0x545d60, 0x5c6669],
    edge: 0x808b8e,
    face: [0x31373a, 0x373e41, 0x3d4548],
    rock: [0x14120f, 0x181512, 0x1c1915],
    yard: [0x24211d, 0x2a2722, 0x312d27],
    vent: 0x15181a,
    cover: 0x75694a,
    ambience: { fog: 0x8f9ba6, fogAlpha: 0.04, mote: 0xb0aca4, moteAlpha: 0.2, motes: 12, windX: 4, windY: 2 },
  },
};

/** 칸 한 변과 벽 앞면 높이 (아트 픽셀) */
const N = CELL / PIXEL.wuPerPx;
const FACE = 9;
const SHADOW = 5;
const PLATE = 2; // 바닥 판 한 장의 칸 수

/** 불시착한 비행체: 바깥 마당이 함께 보이므로 안개를 옅고 무채색으로 둔다 */
const LANDING_AMBIENCE: Ambience = { fog: 0x8f9ba6, fogAlpha: 0.05, mote: 0x9a988a, moteAlpha: 0.25, motes: 14, windX: 5, windY: 3 };
const isLanding = (l: InteriorLayout): boolean => l.ufoClass !== undefined || l.outdoor === true;

const pick = (v: number, t: Tones): number => (v < 0.45 ? t[0] : v < 0.78 ? t[1] : t[2]);

export class InteriorScene extends Scene {
  private readonly st: InteriorStyle;
  private readonly ox: number;
  private readonly oy: number;
  private readonly vents: Set<number>;
  /** 불시착한 비행체 맵의 그림 (terrain/interiorArt.ts). 기존 실내 맵은 null 이고 아래 그림을 그대로 쓴다 */
  private readonly art: LandingArt | null;

  constructor(seed: number, readonly layout: InteriorLayout) {
    super(seed, isLanding(layout) ? LANDING_AMBIENCE : STYLES[layout.skin].ambience);
    this.art = isLanding(layout) ? new LandingArt(seed, layout) : null;
    this.st = STYLES[layout.skin];
    this.ox = Math.round(layout.originX / PIXEL.wuPerPx);
    this.oy = Math.round(layout.originY / PIXEL.wuPerPx);
    this.vents = new Set(layout.spawns.map((s) => s.cy * layout.cols + s.cx));
  }

  private open(cx: number, cy: number): boolean {
    const c = this.layout.cells[cy]?.[cx];
    return c === FLOOR || c === YARD;
  }

  protected ground(b: PixelBuf): void {
    const { st, layout } = this;
    const n = b.size;
    if (this.art) this.art.ground(b);
    else this.plain(b);
    for (const s of layout.covers) {
      const w = s.w / PIXEL.wuPerPx;
      const h = s.h / PIXEL.wuPerPx;
      const x0 = Math.round((s.x - s.w / 2) / PIXEL.wuPerPx);
      const y0 = Math.round((s.y - s.h / 2) / PIXEL.wuPerPx);
      if (x0 > b.x0 + n || y0 > b.y0 + n || x0 + w < b.x0 || y0 + h + 3 < b.y0) continue;
      if (this.art?.cover(b, s)) continue;
      b.rect(x0 + 1, y0 + h - 1, w, 4, 0x000000, 0.35);
      b.rect(x0 + 1, y0 + 2, w - 2, h - 3, tint(st.cover, 0.62));
      b.rect(x0 + 1, y0 + 2, w - 2, h - 8, st.cover);
      b.rect(x0 + 1, y0 + 2, w - 2, 1, tint(st.cover, 1.3));
      for (let i = 9; i < w - 2; i += 10) b.rect(x0 + i, y0 + 3, 1, h - 5, tint(st.cover, 0.5));
    }
  }

  /** 기존 실내 맵(비행체 돌입·기지)의 바닥과 벽 */
  private plain(b: PixelBuf): void {
    const { st, ox, oy, layout } = this;
    const n = b.size;
    const noise = b.noise(0, 26, this.seed ^ 0x41);
    for (let r = 0; r < n; r++) {
      const y = b.y0 + r - oy;
      const cy = Math.floor(y / N);
      const v = y - cy * N;
      for (let c = 0; c < n; c++) {
        const x = b.x0 + c - ox;
        const cx = Math.floor(x / N);
        const u = x - cx * N;
        const grain = rand3(x, y, 0x5b);
        const t = noise[r * n + c] * 0.7 + grain * 0.3;
        const ch = layout.cells[cy]?.[cx];
        let color: number;
        if (ch === '#') {
          if (this.open(cx, cy + 1) && v >= N - FACE) {
            // 앞면: 위쪽 모서리가 밝고 세로 이음매가 있다
            const k = v - (N - FACE);
            color = k === 0 ? st.edge : (x % 10 + 10) % 10 === 0 ? st.seam : k >= FACE - 2 ? tint(st.face[0], 0.8) : pick(t, st.face);
          } else {
            const rim = (u === 0 && this.open(cx - 1, cy)) || (u === N - 1 && this.open(cx + 1, cy)) || (v === 0 && this.open(cx, cy - 1));
            color = rim ? st.edge : (u + v) % 20 === 0 && rand3(cx, cy, 0x21) > 0.5 ? st.face[1] : pick(t, st.top);
          }
        } else if (ch === FLOOR) {
          const pu = (((cx % PLATE) + PLATE) % PLATE) * N + u;
          const pv = (((cy % PLATE) + PLATE) % PLATE) * N + v;
          const id = hash3(Math.floor(cx / PLATE), Math.floor(cy / PLATE), this.seed);
          const rivet = (pu === 3 || pu === PLATE * N - 3) && (pv === 3 || pv === PLATE * N - 3);
          color = pu === 0 || pv === 0 ? st.seam : rivet ? st.floor[2] : tint(pick(t, st.floor), 0.94 + (id % 5) * 0.03);
          if (id % 17 === 0 && pv === 20 && pu > 12 && pu < 28) color = st.inlay;
          if (this.vents.has(cy * layout.cols + cx) && u > 1 && u < N - 2 && v > 1 && v < N - 2) color = v % 4 < 2 ? st.vent : st.seam;
        } else if (ch === YARD) {
          color = grain > 0.985 ? tint(st.yard[2], 1.25) : pick(t, st.yard);
        } else color = pick(t, st.rock);
        // 벽 바로 아래 바닥의 그림자
        if (v < SHADOW && this.open(cx, cy) && !this.open(cx, cy - 1)) color = tint(color, 0.55 + v * 0.08);
        b.px(b.x0 + c, b.y0 + r, color);
      }
    }
  }

  protected cellsIn(x0: number, y0: number, x1: number, y1: number): [number, number][] {
    return this.art ? this.art.cellsIn(x0, y0, x1, y1) : [];
  }

  protected populate(i: number, j: number): Feature[] {
    return this.art ? this.art.populate(i, j) : [];
  }
}
