// 불시착한 비행체 맵의 그림 (19 문서 12절, 결정 120) [잠정 그림]. 바깥 마당과 선체 안이 한 장이다.
// 위에서 본 선체는 등급 색 장갑판(이음새·리벳·돔·환기구)이고, 방을 두른 벽은 그보다 밝은 띠라 잘라 낸 단면처럼 읽힌다.
// 숲둑은 겹친 침엽수, 마당은 흙과 풀 위로 출입구 뒤에 긴 고랑이 나 있다. 막는 칸은 맵 데이터(interior/layout.ts) 그대로다.
// 연두·붉은 밝은 점은 적 탄·예고와 헷갈리므로 등급의 불빛 색(UFO_PAINT.glow) 대신 아래 LAMP 를 쓴다.
import { PIXEL } from '../content/visuals';
import { BANK, CELL, FLOOR, HULL, WALL, YARD, type InteriorLayout, type InteriorProp } from '../interior/layout';
import type { UfoClass } from '../squad/contract';
import { hash3, Rand, rand3, vnoise } from './noise';
import { SKIP, type PixelBuf } from './pixelBuf';
import { PROP, rubble, shrub, stump, tint } from './props';
import type { Feature, Solid } from './scene';
import { UFO_PAINT } from './ufoPaint';

type Tones = readonly [number, number, number];

/** 칸 한 변 (아트 픽셀) */
const N = CELL / PIXEL.wuPerPx;
const FACE = 9;
const SHADOW = 6;
/** 기계 앞면 높이 */
const PF = 7;
/** 바닥 판 한 장의 칸 수 */
const PLATE = 2;
/** 선체 윗면의 큰 장식(돔·환기구) 하나가 차지하는 칸 수 */
const BLOCK = 4;
/** 소품 배치 칸 (아트 픽셀) */
const FC = 160;

// 칸 종류. K_FLOOR 부터는 걸을 수 있다
const K_BANK = 1;
const K_WALL = 2;
const K_SKIN = 3;
const K_FLOOR = 4;
const K_HALL = 5;
const K_YARD = 6;
const K_RAMP = 7;

// 이웃 비트: 걸을 수 있는지가 이 칸과 다른 이웃
const B_N = 1;
const B_S = 2;
const B_W = 4;
const B_E = 8;
/** 걸을 수 있는 칸의 서쪽이 선체·벽이다 (숲은 뺀다) */
const B_WH = 16;

/** 등급별 등불 색: 연두와 붉은색을 피한 계열 */
const LAMP: Readonly<Record<UfoClass, number>> = {
  scoutSmall: 0xb9a6e6,
  scoutLarge: 0x9fb0ee,
  abductor: 0x7fd0f0,
  transport: 0xe6b866,
  warship: 0xe0a878,
  command: 0xd690e0,
  hunter: 0xd8d49a,
};

export const lampOf = (cls: UfoClass | undefined): number => LAMP[cls ?? 'scoutSmall'];

export function mix(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

const pick = (v: number, t: Tones): number => (v < 0.45 ? t[0] : v < 0.78 ? t[1] : t[2]);
const tones = (c: number, lo: number, hi: number): Tones => [tint(c, lo), c, tint(c, hi)];

const SOIL: Tones = [0x25221d, 0x2b2822, 0x322e27];
const GRASS: Tones = [0x1f271c, 0x242d20, 0x2a3324];
const FURROW: Tones = [0x1a1713, 0x1f1c17, 0x25211b];
const CANOPY: Tones = [0x0c130e, 0x101912, 0x141f17];
const TREE = [0x0e1711, 0x15221a, 0x1c2c20, 0x25382a] as const;
const TRUNK = 0x3a2f22;
const ROCKS: Tones = [0x34373a, 0x44474a, 0x575a5c];
const CRATES = [0x6b6046, 0x5a5d4a, 0x4e5560] as const;
const INK = 0x0b0c11;

interface Pal {
  floor: Tones;
  hall: Tones;
  floorSeam: number;
  guide: number;
  inlay: number;
  vent: number;
  wallTop: Tones;
  wallSeam: number;
  edge: number;
  face: Tones;
  faceSeam: number;
  skin: Tones;
  skinSeam: number;
  skinHi: number;
  skinFace: number;
  skinRib: number;
  light: number;
  dark: number;
  trim: number;
  /** 지휘석 방석 */
  pad: number;
  lamp: number;
  lampDim: number;
  ramp: Tones;
  roomLine: number;
  mTop: number;
  mLight: number;
  mDark: number;
  glow: readonly [number, number, number, number];
  screen: readonly [number, number, number];
  scrap: Tones;
}

function palette(cls: UfoClass | undefined): Pal {
  const P = UFO_PAINT[cls ?? 'scoutSmall'];
  const lamp = lampOf(cls);
  const f = mix(P.dark, 0x1e2028, 0.55);
  const top = mix(P.hull, P.light, 0.6);
  return {
    floor: tones(f, 0.88, 1.14),
    hall: tones(tint(f, 0.9), 0.88, 1.12),
    floorSeam: tint(f, 0.6),
    guide: mix(f, lamp, 0.3),
    inlay: mix(f, lamp, 0.42),
    vent: tint(f, 0.42),
    wallTop: [mix(P.hull, P.light, 0.35), top, mix(P.hull, P.light, 0.85)],
    wallSeam: mix(P.hull, P.dark, 0.3),
    edge: mix(P.light, 0xffffff, 0.3),
    face: [tint(P.dark, 0.95), tint(P.dark, 1.1), tint(P.dark, 1.25)],
    faceSeam: tint(P.dark, 0.6),
    skin: [tint(P.hull, 0.8), tint(P.hull, 0.9), P.hull],
    skinSeam: tint(P.dark, 0.8),
    skinHi: mix(P.hull, P.light, 0.5),
    skinFace: tint(P.dark, 0.66),
    skinRib: tint(P.dark, 0.92),
    light: P.light,
    dark: P.dark,
    trim: mix(P.trim, P.hull, 0.58),
    pad: mix(mix(P.trim, P.hull, 0.5), 0x3a3c48, 0.55),
    lamp,
    lampDim: mix(P.hull, lamp, 0.4),
    ramp: tones(mix(P.hull, 0x3c4048, 0.6), 0.88, 1.12),
    roomLine: mix(f, lamp, 0.13),
    mTop: mix(P.hull, 0x4a4e58, 0.6),
    mLight: mix(P.light, 0x8a90a0, 0.6),
    mDark: mix(P.dark, 0x16181e, 0.5),
    glow: [mix(P.dark, lamp, 0.3), mix(P.dark, lamp, 0.55), mix(P.dark, lamp, 0.8), mix(lamp, 0xffffff, 0.4)],
    screen: [mix(0x0c141c, lamp, 0.2), mix(0x0c141c, lamp, 0.34), mix(0x0c141c, lamp, 0.75)],
    scrap: [mix(P.dark, 0x2a2a30, 0.4), mix(P.hull, 0x3a3a4c, 0.4), mix(P.light, 0x515269, 0.4)],
  };
}

export class LandingArt {
  private readonly pal: Pal;
  private readonly cols: number;
  private readonly rows: number;
  private readonly ox: number;
  private readonly oy: number;
  private readonly kind: Uint8Array;
  private readonly nb: Uint8Array;
  /** 막힌 칸에서 가장 가까운 걸을 수 있는 칸까지 (네 방향 걸음 수) */
  private readonly depth: Uint8Array;
  /** 칸에 놓인 물건 번호 + 1 */
  private readonly prop: Int16Array;
  /** 선체 윗면 큰 장식: 0 없음, 1 돔, 2 환기구, 3 정비 덮개 */
  private readonly block: Uint8Array;
  private readonly bw: number;
  private readonly vents: Set<number>;
  /** 고랑의 가운데 줄과 끝 (맵 기준 아트 픽셀). 출입구가 없으면 고랑도 없다 */
  private readonly furrowY: number;
  private readonly furrowX: number;

  constructor(private readonly seed: number, private readonly layout: InteriorLayout) {
    const { cols, rows, cells } = layout;
    this.pal = palette(layout.ufoClass);
    this.cols = cols;
    this.rows = rows;
    this.ox = Math.round(layout.originX / PIXEL.wuPerPx);
    this.oy = Math.round(layout.originY / PIXEL.wuPerPx);
    const kind = (this.kind = new Uint8Array(cols * rows));
    const ch = (x: number, y: number): string | undefined => cells[y]?.[x];
    const rooms = layout.zones.filter((z) => z.w > 1 && z.h > 1);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = ch(x, y);
        let k = K_BANK;
        if (c === FLOOR) k = rooms.some((z) => x >= z.cx && x < z.cx + z.w && y >= z.cy && y < z.cy + z.h) ? K_FLOOR : K_HALL;
        else if (c === YARD) k = K_YARD;
        else if (c === HULL) k = K_SKIN;
        else if (c === WALL) {
          k = K_SKIN;
          for (let v = -1; v <= 1 && k === K_SKIN; v++) for (let u = -1; u <= 1; u++) if (ch(x + u, y + v) === FLOOR) k = K_WALL;
        } else if (c !== BANK && !layout.outdoor) k = 0;
        kind[y * cols + x] = k;
      }
    }
    const hatch = layout.doors.find((d) => d.id === 'hatch');
    if (hatch) {
      for (let y = hatch.cy; y < hatch.cy + hatch.h; y++) for (let x = hatch.cx - 2; x < hatch.cx; x++) if (kind[y * cols + x] === K_YARD) kind[y * cols + x] = K_RAMP;
    }
    this.furrowY = hatch ? (hatch.cy + hatch.h / 2) * N : -1e6;
    this.furrowX = hatch ? (hatch.cx - 2) * N : -1e6;

    const nb = (this.nb = new Uint8Array(cols * rows));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const me = this.k(x, y) >= K_FLOOR;
        let m = 0;
        if (this.k(x, y - 1) >= K_FLOOR !== me) m |= B_N;
        if (this.k(x, y + 1) >= K_FLOOR !== me) m |= B_S;
        if (this.k(x - 1, y) >= K_FLOOR !== me) m |= B_W;
        if (this.k(x + 1, y) >= K_FLOOR !== me) m |= B_E;
        if (me && (this.k(x - 1, y) === K_WALL || this.k(x - 1, y) === K_SKIN)) m |= B_WH;
        nb[y * cols + x] = m;
      }
    }

    // 걸을 수 있는 칸에서 퍼져 나가며 깊이를 센다
    const depth = (this.depth = new Uint8Array(cols * rows).fill(255));
    const queue: number[] = [];
    for (let i = 0; i < kind.length; i++) if (kind[i] >= K_FLOOR) {
      depth[i] = 0;
      queue.push(i);
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % cols;
      for (const s of [1, -1, cols, -cols]) {
        const j = i + s;
        if (j < 0 || j >= depth.length || (s === 1 && x === cols - 1) || (s === -1 && x === 0) || depth[j] <= depth[i] + 1) continue;
        depth[j] = Math.min(254, depth[i] + 1);
        queue.push(j);
      }
    }

    this.prop = new Int16Array(cols * rows);
    (layout.props ?? []).forEach((q, n) => {
      for (let y = q.cy; y < q.cy + q.h; y++) for (let x = q.cx; x < q.cx + q.w; x++) if (x >= 0 && y >= 0 && x < cols && y < rows) this.prop[y * cols + x] = n + 1;
    });

    // 선체 속 깊은 곳에만 큰 장식을 둔다: 묶음의 모든 칸이 가장자리에서 두 칸 넘게 떨어진 선체
    this.bw = Math.ceil(cols / BLOCK);
    this.block = new Uint8Array(this.bw * Math.ceil(rows / BLOCK));
    for (let by = 0; by * BLOCK < rows; by++) {
      for (let bx = 0; bx < this.bw; bx++) {
        let deep = true;
        for (let y = by * BLOCK; y < by * BLOCK + BLOCK && deep; y++) for (let x = bx * BLOCK; x < bx * BLOCK + BLOCK; x++) {
          if (this.k(x, y) !== K_SKIN || depth[y * cols + x] < 2) deep = false;
        }
        if (!deep) continue;
        const h = hash3(bx, by, seed ^ 0x3d) % 20;
        this.block[by * this.bw + bx] = h < 6 ? 1 : h < 11 ? 2 : h < 15 ? 3 : 0;
      }
    }
    this.vents = new Set(layout.spawns.filter((s) => ch(s.cx, s.cy) === FLOOR).map((s) => s.cy * cols + s.cx));
  }

  private k(cx: number, cy: number): number {
    return cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows ? K_BANK : this.kind[cy * this.cols + cx];
  }

  ground(b: PixelBuf): void {
    const { pal, ox, oy, cols, rows, kind, nb } = this;
    const n = b.size;
    const noise = b.noise(0, 26, this.seed ^ 0x41);
    const big = b.noise(1, 64, this.seed ^ 0x52);
    for (let r = 0; r < n; r++) {
      const y = b.y0 + r - oy;
      const cy = Math.floor(y / N);
      const v = y - cy * N;
      for (let c = 0; c < n; c++) {
        const x = b.x0 + c - ox;
        const cx = Math.floor(x / N);
        const u = x - cx * N;
        const o = r * n + c;
        const grain = rand3(x, y, 0x5b);
        const t = noise[o] * 0.7 + grain * 0.3;
        const inside = cx >= 0 && cy >= 0 && cx < cols && cy < rows;
        const ci = inside ? cy * cols + cx : 0;
        const k = inside ? kind[ci] : K_BANK;
        const m = inside ? nb[ci] : 0;
        const q = inside ? this.prop[ci] : 0;
        let color: number;
        if (k >= K_FLOOR) {
          if (k === K_YARD) color = this.yard(x, y, t, grain, big[o]);
          else if (k === K_RAMP) color = this.ramp(x, v, cy, t);
          else color = this.floor(k, cx, cy, u, v, t, m);
          if (q) {
            const p = this.paintProp(this.layout.props![q - 1], x, y);
            if (p >= 0) color = p;
          }
          // 벽·선체·숲이 드리운 그림자: 빛은 왼쪽 위에서 온다
          if (m & B_N && v < SHADOW) color = tint(color, 0.52 + v * 0.07);
          else if (m & B_WH && u < 3) color = tint(color, 0.68 + u * 0.1);
        } else if (q) {
          const p = this.paintProp(this.layout.props![q - 1], x, y);
          color = p >= 0 ? p : pal.face[0];
        } else if (k === K_WALL) color = this.wall(x, cx, cy, u, v, t, m);
        else if (k === K_SKIN) color = this.skin(x, y, cx, cy, u, v, t, m, ci);
        else {
          // 숲둑: 어두운 수관. 마당을 내려다보는 쪽에는 밑동이 보인다
          color = pick(t, CANOPY);
          if (m & B_S && v >= N - 5) color = v === N - 5 ? CANOPY[0] : (x + (hash3(cx, cy, 0x19) & 3)) % 7 < 2 ? (v > N - 3 ? TRUNK : tint(TRUNK, 0.75)) : 0x0a0f0b;
        }
        b.px(b.x0 + c, b.y0 + r, color);
      }
    }
  }

  /** 방을 두른 벽: 밝은 윗면과 어두운 앞면 */
  private wall(x: number, cx: number, cy: number, u: number, v: number, t: number, m: number): number {
    const pal = this.pal;
    if (m & B_S && v >= N - FACE) {
      const f = v - (N - FACE);
      return f === 0 ? pal.edge : x % 10 === 0 ? pal.faceSeam : f >= FACE - 2 ? tint(pal.face[0], 0.8) : pick(t, pal.face);
    }
    if ((u === 0 && m & B_W) || (u === N - 1 && m & B_E) || (v === 0 && m & B_N)) return pal.edge;
    if ((u === 0 && (cx & 1) === 0) || (v === 0 && (cy & 1) === 0)) return pal.wallSeam;
    return pick(t, pal.wallTop);
  }

  /** 선체 윗면: 장갑판과 이음새, 깊은 곳의 돔·환기구, 마당 쪽 테두리 */
  private skin(x: number, y: number, cx: number, cy: number, u: number, v: number, t: number, m: number, ci: number): number {
    const pal = this.pal;
    if (m & B_S && v >= N - FACE) {
      // 마당을 내려다보는 앞면: 세로 늑골과 드문 창
      const f = v - (N - FACE);
      if (f === 0) return pal.light;
      if (f >= 3 && f <= 4 && u >= 9 && u <= 10 && hash3(cx, cy, 0x57) % 4 === 0) return pal.lampDim;
      return x % 6 === 0 ? pal.skinRib : f >= FACE - 2 ? tint(pal.skinFace, 0.8) : pal.skinFace;
    }
    // 가장자리: 위와 왼쪽은 빛을 받고 오른쪽은 그늘진다
    if (m) {
      if (v === 0 && m & B_N) return pal.edge;
      if (u === 0 && m & B_W) return pal.light;
      if (v === 1 && m & B_N) return pal.light;
      if (u >= N - 2 && m & B_E) return pal.skinSeam;
      if ((v === 4 && m & B_N) || (u === 4 && m & B_W) || (u === N - 5 && m & B_E) || (v === N - FACE - 4 && m & B_S)) return pal.trim;
      // 테두리 등
      if (hash3(cx, cy, 0x6b) % 5 === 0) {
        const a = Math.abs(u - 9.5);
        const c = Math.abs(v - 7.5);
        if (a < 1 && c < 1) return pal.lamp;
        if (a < 2 && c < 2) return pal.lampDim;
        if (a < 3 && c < 3) return pal.skinSeam;
      }
    }
    const d = this.depth[ci];
    const lift = d <= 1 ? 0.84 : d === 2 ? 0.93 : d === 3 ? 1 : 1.08;
    const f = this.block[Math.floor(cy / BLOCK) * this.bw + Math.floor(cx / BLOCK)];
    if (f) {
      const bx = Math.floor(cx / BLOCK);
      const by = Math.floor(cy / BLOCK);
      const h = hash3(bx, by, this.seed ^ 0x4f);
      const lx = x - (bx * BLOCK * N + (BLOCK * N) / 2 + (h % 13) - 6);
      const ly = y - (by * BLOCK * N + (BLOCK * N) / 2 + ((h >> 4) % 13) - 6);
      const p = this.fixture(f, lx, ly, h >> 8);
      if (p >= 0) return p;
      if (p < -1) return tint(this.plate(x, y, t), lift * 0.7);
    }
    return tint(this.plate(x, y, t), lift);
  }

  /** 장갑판 한 장: 줄마다 폭과 어긋남이 다르다 */
  private plate(x: number, y: number, t: number): number {
    const pal = this.pal;
    const row = Math.floor(y / 24);
    const yl = y - row * 24;
    const hr = hash3(row, 3, this.seed ^ 0x77);
    const w = 32 + (hr % 3) * 8;
    const xs = x + ((hr >> 4) % w);
    const i = Math.floor(xs / w);
    const xl = xs - i * w;
    if (xl === 0 || yl === 0) return pal.skinSeam;
    if (xl === 1 || yl === 1) return pal.skinHi;
    if ((xl === 4 || xl === w - 3) && (yl === 4 || yl === 21)) return pal.light;
    const id = hash3(i, row, this.seed ^ 0x7b);
    if (id % 9 === 0 && yl >= 11 && yl <= 13) return pal.trim;
    if (id % 13 === 1 && xl >= 8 && xl < 22 && yl >= 8 && yl < 17) return yl & 1 ? pal.skinSeam : pal.dark;
    return tint(pick(t, pal.skin), 0.9 + (id % 4) * 0.055);
  }

  /** 선체 윗면의 큰 장식. SKIP = 장갑판 그대로, -2 = 그 위에 그림자 */
  private fixture(f: number, lx: number, ly: number, h: number): number {
    const pal = this.pal;
    if (f === 1) {
      const r = 22 + (h % 3) * 3;
      const d = Math.hypot(lx + 0.5, ly + 0.5);
      if (d > r + 4) return SKIP;
      if (d > r + 1) return lx + ly > 0 ? -2 : SKIP;
      if (d > r - 1) return pal.skinSeam;
      if (d < 2.2) return pal.lamp;
      if (d < 4.5) return INK;
      if (Math.abs(d - r * 0.55) < 0.8) return pal.skinSeam;
      const s = (-lx - ly) / (r * 1.4) + (d < r * 0.55 ? 0.25 : 0);
      return s > 0.55 ? tint(pal.light, 1.12) : s > 0.1 ? pal.light : s > -0.35 ? pal.skinHi : pal.skin[1];
    }
    if (f === 2) {
      const a = Math.abs(lx + 0.5);
      const c = Math.abs(ly + 0.5);
      if (a > 25 || c > 15) return SKIP;
      if (a > 23 || c > 13) return lx + ly < 0 ? pal.light : pal.skinSeam;
      if (a < 1) return pal.skin[1];
      return ((ly + 64) & 3) < 2 ? INK : pal.dark;
    }
    const a = Math.abs(lx + 0.5);
    const c = Math.abs(ly + 0.5);
    if (a > 17 || c > 17) return SKIP;
    if (a > 15 || c > 15) return pal.skinSeam;
    if (a > 14 || c > 14) return lx + ly < 0 ? pal.light : pal.skin[0];
    if (a > 10 && c > 10) return pal.light;
    if (a < 1.2 && c < 1.2) return pal.lamp;
    if (a < 4 && c < 4) return pal.skinSeam;
    if (Math.abs(a - c) < 1) return pal.skin[0];
    return pal.skinHi;
  }

  /** 안쪽 바닥: 방은 넓은 판, 통로는 벽을 따라 유도선이 달린다 */
  private floor(k: number, cx: number, cy: number, u: number, v: number, t: number, m: number): number {
    const pal = this.pal;
    if (this.vents.has(cy * this.cols + cx) && u > 1 && u < N - 2 && v > 1 && v < N - 2) return v % 4 < 2 ? pal.vent : pal.floorSeam;
    if (k === K_HALL) {
      if ((m & B_N && v === SHADOW + 2) || (m & B_S && v === N - 4) || (m & B_W && u === 5) || (m & B_E && u === N - 5)) return (u + v) % N < N - 4 ? pal.guide : pal.hall[0];
      if (u === 0 || v === 0) return pal.floorSeam;
      return pick(t, pal.hall);
    }
    // 방 둘레를 따라 도는 희미한 줄
    if ((m & B_N && v === SHADOW + 2) || (m & B_S && v === N - 4) || (m & B_W && u === 5) || (m & B_E && u === N - 5)) return pal.roomLine;
    const pu = (cx % PLATE) * N + u;
    const pv = (cy % PLATE) * N + v;
    if (pu === 0 || pv === 0) return pal.floorSeam;
    if ((pu === 3 || pu === PLATE * N - 3) && (pv === 3 || pv === PLATE * N - 3)) return pal.floor[2];
    const id = hash3(Math.floor(cx / PLATE), Math.floor(cy / PLATE), this.seed);
    if (id % 17 === 0 && pv === 20 && pu > 12 && pu < 28) return pal.inlay;
    return tint(pick(t, pal.floor), 0.94 + (id % 5) * 0.03);
  }

  /** 마당: 흙과 풀, 출입구 뒤로 길게 파인 고랑 */
  private yard(x: number, y: number, t: number, grain: number, big: number): number {
    const along = this.furrowX - x;
    if (along > 0) {
      const a = Math.abs(y - this.furrowY + (big - 0.5) * 16);
      const w = 32 + Math.min(10, along * 0.02);
      if (a < w - 5) return grain > 0.985 ? ROCKS[0] : (y + Math.floor(big * 9)) % 7 === 0 ? tint(FURROW[0], 0.8) : pick(t, FURROW);
      if (a < w) return tint(FURROW[0], 0.72);
      if (a < w + 5) return t > 0.3 ? tint(SOIL[2], 1.12) : SOIL[1];
      // 날개가 긁은 얕은 두 줄
      if (a > 64 && a < 74) return a < 71 ? pick(t, FURROW) : tint(SOIL[2], 1.08);
      if (a < 60) return grain > 0.985 ? ROCKS[1] : pick(t, SOIL);
    }
    const g = big + (grain - 0.5) * 0.14;
    if (g > 0.54) return grain > 0.95 ? tint(GRASS[2], 1.16) : pick(t, GRASS);
    return grain > 0.988 ? ROCKS[1] : pick(t, SOIL);
  }

  /** 출입구 앞 경사로: 미끄럼 막이 줄과 옆 난간 */
  private ramp(x: number, v: number, cy: number, t: number): number {
    const pal = this.pal;
    const top = this.k(Math.floor(x / N), cy - 1) !== K_RAMP;
    const bottom = this.k(Math.floor(x / N), cy + 1) !== K_RAMP;
    if ((top && v < 2) || (bottom && v >= N - 2)) return v === 0 || v === N - 2 ? pal.light : pal.dark;
    const k = this.furrowX + 2 * N - x; // 문에서 떨어진 거리
    if (k > 2 * N - 3) return pal.ramp[0];
    if (x % 5 === 0) return tint(pal.ramp[0], 0.75);
    if ((top && v === 4) || (bottom && v === N - 5)) return x % 10 < 6 ? pal.guide : pal.ramp[0];
    return tint(pick(t, pal.ramp), 1 - k * 0.003);
  }

  /** 방 안의 기계 (칸 사각형 전체를 채운다). 지휘석만 바닥이 비친다 */
  private paintProp(q: InteriorProp, x: number, y: number): number {
    const pal = this.pal;
    const W = q.w * N;
    const H = q.h * N;
    const lx = x - q.cx * N;
    const ly = y - q.cy * N;
    if (q.kind === 'seat') {
      // 코 쪽을 바라보는 의자: 등받이가 뒤(왼쪽)에 있다
      if (lx >= 8 && lx <= 14 && ly >= 7 && ly <= 32) return ly === 7 || lx === 8 ? pal.mLight : lx === 14 ? pal.mDark : pal.mTop;
      if (lx >= 13 && lx <= 28 && ((ly >= 8 && ly <= 10) || (ly >= 29 && ly <= 31))) return ly === 8 || ly === 29 ? pal.mTop : pal.mDark;
      if (lx >= 15 && lx <= 30 && ly >= 11 && ly <= 28) return lx === 30 || ly === 28 || lx === 22 ? tint(pal.pad, 0.6) : ly === 11 ? tint(pal.pad, 1.2) : pal.pad;
      const d = Math.hypot(lx - 19.5, ly - 19.5);
      return d > 16 && d < 18 ? pal.floorSeam : SKIP;
    }
    const top = H - PF;
    if (q.kind === 'cargo') return this.cargo(q, lx, ly, W, top);
    if (ly >= top) return ly === top ? pal.mLight : ly >= H - 2 ? INK : lx % 6 === 0 ? tint(pal.mDark, 0.7) : pal.mDark;
    if (lx === 0 || ly === 0) return pal.mLight;
    if (lx === W - 1) return INK;
    const base = (lx < 5 || lx > W - 6) && (ly < 5 || ly > top - 6) && (lx + ly) % 2 === 0 ? pal.mTop : tint(pal.mDark, 1.25);
    if (q.kind === 'reactor') {
      const dx = lx - (W / 2 - 0.5);
      const dy = ly - (top / 2 - 0.5);
      const a = Math.abs(dx);
      const c = Math.abs(dy);
      const R = Math.min(W, top) / 2;
      const o = Math.max(a, c, (a + c) * 0.72);
      if (o > R - 1) return base;
      if (o > R - 4) return dx + dy < 0 ? pal.mLight : pal.mTop;
      const d = Math.hypot(dx, dy);
      if (d > 25) return a < 2 || c < 2 ? pal.trim : Math.abs(a - c) < 1.2 ? pal.mDark : dx + dy < 0 ? tint(pal.mTop, 1.12) : pal.mTop;
      if (d > 21) return dx + dy < 0 ? INK : pal.mDark;
      const g = d + (rand3(lx, ly, 0x47) - 0.5) * 2.4;
      return g > 15 ? pal.glow[0] : g > 9 ? pal.glow[1] : g > 4 ? pal.glow[2] : pal.glow[3];
    }
    if (q.kind === 'tank') {
      const dx = lx - (W / 2 - 0.5);
      const dy = ly - (top / 2 - 0.5);
      const R = Math.min(W, top) / 2 - 0.5;
      const d = Math.hypot(dx, dy);
      if (d > R) return base;
      if (d > R - 2) return dx + dy < 0 ? pal.mLight : pal.mTop;
      if (d > R - 3.2) return 0x0f2630;
      if (Math.hypot(dx * 1.2 + 1.5, (dy - 1) * 0.9) < 5.5) return dx + dy < -3 ? 0x5b5576 : 0x3b3650;
      if (Math.abs(dx + 1) < 1 && dy > 3 && dy < 9) return 0x3b3650;
      if (d > 8.5 && d < 11 && dx < -2 && dy < -2) return 0x8fc4d2;
      return rand3(lx >> 1, ly, 0x33) > 0.6 ? 0x215060 : 0x1a4250;
    }
    if (q.kind === 'gun') {
      // 포신 둘이 코 쪽(오른쪽)을 향한다
      for (const by of [Math.round(top * 0.3), Math.round(top * 0.66)]) {
        if (lx >= W - 12 && lx < W - 3 && ly >= by - 3 && ly < by + 4) return ly === by - 3 ? pal.mLight : ly === by + 3 ? INK : lx % 3 === 0 ? INK : pal.mTop;
        if (lx >= 28 && lx < W - 3 && ly >= by - 2 && ly < by + 3) {
          const k = ly - by;
          if (lx < 48) return k === -2 ? pal.edge : k === 2 ? INK : lx === 47 ? INK : pal.mLight;
          return k === -2 ? pal.mLight : k === -1 ? pal.edge : k === 2 ? INK : pal.mLight;
        }
      }
      const dx = lx - 18.5;
      const dy = ly - (top / 2 - 0.5);
      const d = Math.hypot(dx, dy);
      if (d <= 13) {
        if (d > 11) return dx + dy < 0 ? pal.mLight : INK;
        if (d < 2) return pal.lamp;
        if (d < 4) return INK;
        return Math.abs(dy) < 1 ? pal.trim : dx + dy < 0 ? pal.skinHi : pal.skin[1];
      }
      if (lx >= 26 && lx < 40 && ly >= 5 && ly < top - 5) return lx === 26 || ly === 5 ? pal.mLight : pal.mTop;
      return base;
    }
    if (q.kind === 'pod') {
      const dx = lx - (W / 2 - 0.5);
      const dy = ly - (top / 2 - 0.5);
      const e = Math.hypot(dx / (W * 0.29), dy / (top * 0.46));
      if (e > 1) return Math.abs(dy) < 3 && Math.abs(dx) < W * 0.4 ? pal.mLight : base;
      if (e > 0.84) return dx + dy < 0 ? pal.mLight : INK;
      const g = Math.hypot(dx / 7, (dy + 5) / 5.5);
      if (g < 1) return g > 0.8 ? INK : dx < -1 && dx > -5 && dy < -6 && dy > -9 ? 0x9fb6c8 : 0x12222e;
      if (Math.round(dy) === 4) return pal.mDark;
      if (dx >= 0 && dx < 2 && dy >= 8 && dy < 10) return pal.lamp;
      const shell = mix(pal.light, 0x9a9fae, 0.45);
      return dx < -4 ? tint(shell, 1.15) : dx > 4 ? tint(shell, 0.7) : shell;
    }
    // 조종간: 뒤쪽 화면 셋, 앞쪽 누름쇠 줄과 손잡이
    if (ly >= 3 && ly <= 13 && lx >= 4 && lx < W - 3) {
      const sx = (lx - 4) % 18;
      if (sx < 15) {
        if (sx === 0 || sx === 14 || ly === 3 || ly === 13) return INK;
        return hash3(lx, ly, q.cx * 31 + q.cy) % 9 === 0 ? pal.screen[2] : pal.screen[ly & 1];
      }
    }
    if (Math.hypot(lx - (W / 2 - 0.5), ly - 22.5) < 3.6) return ly < 22 ? pal.mLight : pal.mTop;
    if (ly >= 17 && ly < top - 3 && lx >= 4 && lx < W - 4 && (lx - 4) % 4 < 3 && (ly - 17) % 4 < 3) {
      const h = hash3(lx >> 2, ly >> 2, q.cx * 17 + q.cy) % 7;
      return h === 0 ? pal.lampDim : h < 3 ? pal.mLight : pal.mTop;
    }
    return tint(pal.mDark, 1.25);
  }

  /** 묶인 화물 상자 둘 */
  private cargo(q: InteriorProp, lx: number, ly: number, W: number, top: number): number {
    const wide = q.w >= q.h;
    const L = wide ? W : top;
    const T = wide ? top : W;
    const half = L / 2;
    const a = wide ? lx : ly;
    const c = wide ? ly : lx;
    const front = ly >= top;
    const i = front ? (wide ? Math.floor(lx / half) : 1) : Math.floor(a / half);
    const crate = CRATES[hash3(q.cx + i, q.cy, 0x2b) % CRATES.length];
    const al = (wide ? lx : Math.min(ly, top - 1)) - i * half;
    // 끈 둘이 상자를 가로지른다 (앞면까지 내려온다)
    const strap = wide ? Math.abs(al - half / 3) < 1.1 || Math.abs(al - (half * 2) / 3) < 1.1 : false;
    if (front) return ly === top ? tint(crate, 0.5) : strap || lx === 0 || lx === W - 1 || (wide && (al === 0 || al === half - 1)) ? INK : tint(crate, lx % 5 === 0 ? 0.5 : 0.62);
    if (al === 0 || al === half - 1 || c === 0 || c === T - 1) return 0x15130f;
    const tie = wide ? strap : Math.abs(al - half / 3) < 1.1 || Math.abs(al - (half * 2) / 3) < 1.1;
    if (tie) return Math.abs(c - T / 2) < 1.5 ? 0x8a8676 : 0x221f1b;
    if (al === 1 || c === 1) return tint(crate, 1.25);
    if (al === half - 2 || c === T - 2) return tint(crate, 0.7);
    return c % 6 === 3 ? tint(crate, 0.82) : crate;
  }

  /** 마당의 낮은 엄폐물 (적 탄만 막는다): 쓰러진 굵은 통나무와 바위 */
  cover(b: PixelBuf, s: Solid): boolean {
    if (s.kind !== 'log' && s.kind !== 'rock') return false;
    const k = PIXEL.wuPerPx;
    const x = s.x / k;
    const y = s.y / k;
    const tall = s.h > s.w;
    const hl = Math.max(s.w, s.h) / k / 2;
    const hw = Math.min(s.w, s.h) / k / 2;
    const seed = hash3(Math.round(x), Math.round(y), this.seed);
    if (s.kind === 'log') {
      const ang = tall ? Math.PI / 2 : 0;
      b.shade(x + 2, y + 3, ang, hl, hw - 2, () => 0.6);
      b.stamp(x, y, ang, hl, hw - 2, (u, v) => {
        // stamp 는 돌린 좌표를 주므로 빛 받는 쪽(위·왼쪽)을 따로 고른다
        const lit = tall ? v > hw - 5 : v < -hw + 5;
        if (Math.abs(u) > hl - 3) return Math.abs(v) < hw - 5 ? 0x6a5a42 : 0x55472f;
        const bark = vnoise((u + 300) / 6, v / 1.6 + 30, seed);
        return lit ? tint(PROP.wood, 1.25) : bark > 0.58 ? PROP.woodDark : PROP.wood;
      });
      const side = seed & 1 ? 1 : -1;
      b.line(x, y, x + (tall ? side * 12 : 6), y + (tall ? 6 : side * 12), PROP.woodDark);
      return true;
    }
    for (const e of [-0.45, 0.42]) {
      const px = x + (tall ? 0 : e * hl);
      const py = y + (tall ? e * hl : 0);
      const r = hw * (e < 0 ? 0.95 : 0.8);
      b.shade(px + 2, py + 3, 0, r, r, (u, v) => (Math.hypot(u, v) < r ? 0.6 : 1));
      b.stamp(px, py, 0, r, r, (u, v) => {
        const d = Math.hypot(u, v * 1.1) / r + (vnoise((u + 40) / 4, (v + 40) / 4, seed) - 0.5) * 0.4;
        if (d > 0.95) return SKIP;
        return u + v < -r * 0.35 ? ROCKS[2] : u + v > r * 0.5 ? ROCKS[0] : ROCKS[1];
      });
    }
    return true;
  }

  cellsIn(x0: number, y0: number, x1: number, y1: number): [number, number][] {
    const out: [number, number][] = [];
    const i1 = Math.min(Math.ceil((this.cols * N) / FC) - 1, Math.floor((x1 - this.ox) / FC));
    const j1 = Math.min(Math.ceil((this.rows * N) / FC) - 1, Math.floor((y1 - this.oy) / FC));
    for (let j = Math.max(0, Math.floor((y0 - this.oy) / FC)); j <= j1; j++) for (let i = Math.max(0, Math.floor((x0 - this.ox) / FC)); i <= i1; i++) out.push([i, j]);
    return out;
  }

  /** 숲둑의 나무, 마당의 덤불·부러진 밑동·흩어진 조각, 동력로의 빛 */
  populate(i: number, j: number): Feature[] {
    const out: Feature[] = [];
    const per = FC / N;
    const { ox, oy, pal } = this;
    for (let cy = j * per; cy < (j + 1) * per && cy < this.rows; cy++) {
      for (let cx = i * per; cx < (i + 1) * per && cx < this.cols; cx++) {
        const k = this.k(cx, cy);
        if (k !== K_BANK && k !== K_YARD) continue;
        const rnd = new Rand(hash3(cx, cy, this.seed ^ 0x5d));
        const px = ox + cx * N + N / 2;
        const py = oy + cy * N + N / 2;
        if (k === K_BANK) {
          const d = this.depth[cy * this.cols + cx];
          const m = this.nb[cy * this.cols + cx];
          if (!rnd.chance(d <= 1 ? 1 : d <= 3 ? 0.75 : 0.4)) continue;
          const j0 = d <= 1 ? 2 : 6;
          // 마당을 내려다보는 나무는 밑동이 보이게 조금 올려 심는다
          out.push(conifer(px + rnd.range(-j0, j0), py + rnd.range(-j0, j0) - (m & B_S ? 4 : 0), rnd.range(10, d <= 1 ? 12.5 : 15), rnd.seed(), d <= 2));
          if (d <= 1 && rnd.chance(0.6)) {
            // 가장자리 덤불: 마당 쪽 경계에 걸쳐 네모 계단을 가린다
            const dx = m & B_E ? 1 : m & B_W ? -1 : 0;
            const dy = m & B_S ? 1 : m & B_N ? -1 : 0;
            if (dx || dy) out.push(shrub(px + dx * (N / 2 - 1) + rnd.range(-5, 5) * (dx ? 0 : 1), py + dy * (N / 2 - 1) + rnd.range(-5, 5) * (dy ? 0 : 1), rnd.range(4, 6.5), rnd.seed(), PROP.foliageDark));
          }
          continue;
        }
        // 마당: 둘레가 모두 마당인 칸에만 놓아 선체·경사로를 덮지 않는다
        let free = true;
        let nearHull = false;
        for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
          const o = this.k(cx + u, cy + v);
          if (Math.abs(u) <= 1 && Math.abs(v) <= 1 && o !== K_YARD) free = false;
          if (o === K_SKIN || o === K_WALL) nearHull = true;
        }
        if (!free) continue;
        const x = px + rnd.range(-6, 6);
        const y = py + rnd.range(-6, 6);
        const a = Math.abs(py - oy - this.furrowY);
        const behind = px - ox < this.furrowX;
        const roll = rnd.next();
        if (behind && a < 30) {
          // 고랑 바닥: 끌려온 선체 조각만 드문드문
          if (roll < 0.05) out.push(rubble(x, y, 6, 4, rnd.seed(), pal.scrap));
        } else if (behind && a < 78) {
          // 고랑 가장자리: 밀려 부러진 나무
          if (roll < 0.1) out.push(stump(x, y, rnd.range(3, 4.5), rnd.seed()));
          else if (roll < 0.2) out.push(splinter(x, y, rnd.range(-0.5, 0.5), rnd.range(9, 16), rnd.seed()));
          else if (roll < 0.26) out.push(rubble(x, y, 7, 5, rnd.seed(), pal.scrap));
        } else if (nearHull) {
          if (roll < 0.07) out.push(rubble(x, y, 7, 5, rnd.seed(), pal.scrap));
        } else if (roll < 0.035) out.push(shrub(x, y, rnd.range(3.5, 5.5), rnd.seed(), PROP.foliageDark));
        else if (roll < 0.055) out.push(stump(x, y, rnd.range(2.5, 4), rnd.seed()));
        else if (roll < 0.075) out.push(rubble(x, y, 6, 4, rnd.seed(), [ROCKS[0], ROCKS[1], pal.scrap[1]]));
      }
    }
    // 동력로: 바닥에 은은한 빛을 떨군다
    for (const q of this.layout.props ?? []) {
      if (q.kind !== 'reactor' || Math.floor((q.cx * N) / FC) !== i || Math.floor((q.cy * N) / FC) !== j) continue;
      const x = ox + (q.cx + q.w / 2) * N;
      const y = oy + (q.cy + q.h / 2) * N - 3;
      const r = q.w * N * 1.1;
      out.push({ kind: 'reactorGlow', x, y, r, z: 3, draw: (b) => b.light(x, y, r, pal.lamp, 0.5), glow: { kind: 'lamp', x, y, r: 22, color: pal.lamp, phase: 0 } });
    }
    return out;
  }
}

/** 위에서 본 침엽수: 세 단으로 겹친 별 모양 가지. 왼쪽 위가 밝다 */
function conifer(x: number, y: number, r: number, seed: number, shadow: boolean): Feature {
  const ang = ((seed % 100) / 100) * (Math.PI / 4);
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const f = 0.88 + ((seed >> 8) % 5) * 0.06;
  const [t0, t1, t2, t3] = [tint(TREE[0], f), tint(TREE[1], f), tint(TREE[2], f), tint(TREE[3], f)];
  const star = (u: number, v: number): number => {
    const a = Math.abs(u);
    const c = Math.abs(v);
    return Math.min(Math.max(a, c) * 1.3, a + c) / r;
  };
  return {
    kind: 'conifer', x, y, r: r + 4, z: 2,
    draw: (b) => {
      if (shadow) b.shade(x + 2, y + 3, ang, r, r, (u, v) => (star(u, v) < 1 ? 0.62 : 1));
      b.stamp(x, y, ang, r, r, (u, v) => {
        const s = star(u, v);
        if (s >= 1) return SKIP;
        // 빛은 화면 기준 왼쪽 위에서 온다
        const w = (u * cos - v * sin + (u * sin + v * cos)) / r;
        if (s < 0.14) return t3;
        if (s < 0.38) return w < 0.05 ? t3 : t2;
        if (s < 0.44) return w < 0 ? t2 : t0;
        if (s < 0.68) return w < -0.1 ? t2 : t1;
        if (s < 0.74) return w < 0 ? t1 : t0;
        return w < -0.3 ? t1 : t0;
      });
    },
  };
}

/** 부러져 누운 가는 줄기 (엄폐물이 아니다: 통나무보다 훨씬 가늘고 낮다) */
function splinter(x: number, y: number, ang: number, len: number, seed: number): Feature {
  return {
    kind: 'splinter', x, y, r: len + 2, z: 1,
    draw: (b) => {
      const dx = Math.cos(ang) * len * 0.5;
      const dy = Math.sin(ang) * len * 0.5;
      b.line(x - dx + 1, y - dy + 1, x + dx + 1, y + dy + 1, 0x14110e, 0.5);
      b.line(x - dx, y - dy, x + dx, y + dy, PROP.wood);
      const k = ang + (seed & 1 ? 0.8 : -0.8);
      b.line(x, y, x + Math.cos(k) * 5, y + Math.sin(k) * 5, PROP.woodDark);
      b.px(x - dx, y - dy, 0x6a5a42);
    },
  };
}
