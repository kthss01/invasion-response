// 외계 장소: 지상 거점(지구 토양을 덮어 가는 구조물)·거점 내부(유기 조직)·근원(어두운 판과 고리).
// 빛은 보라(정신 능력)와 연두(체액·기계)를 쓴다(docs/design/10-art-direction.md). 연두는 적 탄과 헷갈리지 않게 크고 어둡게만 두고,
// 붉은색(공격 예고)과 청록(시료)은 쓰지 않는다.
import { hash3, mod, Rand, rand3, vnoise } from './noise';
import { SKIP, type Grade, type PixelBuf } from './pixelBuf';
import { car, crack, crater, PROP, rubble, ruin, slab, specks, tint } from './props';
import type { Ambience, Feature } from './scene';
import { ooze, OpenScene, plants } from './wilds';

type Tones = readonly [number, number, number];
type AlienKind = 'platform' | 'pods' | 'growth' | 'earth' | 'pit' | 'ribs' | 'quiet';
export type AlienVariant = 'outpost' | 'nest' | 'source';

interface AlienStyle {
  base: Tones;
  growth: Tones;
  plate: Tones;
  seam: number;
  glow: number;
  kinds: readonly AlienKind[];
  ambience: Ambience;
}

const STYLES: Record<AlienVariant, AlienStyle> = {
  outpost: {
    base: [0x26221e, 0x2c2823, 0x332e28],
    growth: [0x1f1d29, 0x252231, 0x2d293b],
    plate: [0x292b36, 0x30323f, 0x383b49],
    seam: 0x1a1b24,
    glow: 0x8a7cff,
    kinds: ['platform', 'growth', 'earth', 'pods', 'platform', 'pit', 'growth', 'earth'],
    ambience: { fog: 0x8f88a8, fogAlpha: 0.13, mote: 0x8f86b8, moteAlpha: 0.4, motes: 30, windX: 8, windY: -9 },
  },
  nest: {
    base: [0x211b26, 0x28212e, 0x302837],
    growth: [0x1b1620, 0x221c29, 0x392f42],
    plate: [0x2b2735, 0x322d3e, 0x3a3548],
    seam: 0x15111a,
    glow: 0xa078e8,
    kinds: ['pods', 'ribs', 'growth', 'pit', 'pods', 'quiet', 'ribs', 'platform'],
    ambience: { fog: 0x8a7898, fogAlpha: 0.15, mote: 0xa48cc0, moteAlpha: 0.45, motes: 38, windX: 3, windY: -11 },
  },
  source: {
    base: [0x171a26, 0x1b1f2d, 0x212536],
    growth: [0x10121b, 0x141722, 0x191c29],
    plate: [0x222739, 0x292f43, 0x31384e],
    seam: 0x0f111a,
    glow: 0x6f86ff,
    kinds: ['platform', 'quiet', 'ribs', 'platform', 'growth', 'quiet', 'pit'],
    ambience: { fog: 0x6f7cae, fogAlpha: 0.12, mote: 0x8c9ae0, moteAlpha: 0.45, motes: 34, windX: 0, windY: -14 },
  },
};

/** 거점의 밤 색조: 바탕은 차갑게, 보라 기운은 남긴다 [잠정] */
const NIGHT: Grade = { desat: 0.12, r: 0.82, g: 0.9, b: 1.14 };

/** 육각 칸: [열, 행, 가장자리까지 거리] */
function hexCell(x: number, y: number, s: number): [number, number, number] {
  const q = (x * 0.57735 - y / 3) / s;
  const r = (y * 2) / 3 / s;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(-q - r);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs + q + r);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  const dx = Math.abs(x - s * 1.73205 * (rq + rr / 2));
  const dy = Math.abs(y - s * 1.5 * rr);
  return [rq, rr, s * 0.866 - Math.max(dx, dx * 0.5 + dy * 0.866)];
}

const pick3 = (v: number, t: Tones): number => (v < 0.4 ? t[0] : v < 0.6 ? t[1] : t[2]);

export class AlienScene extends OpenScene<AlienKind> {
  protected readonly kinds: readonly AlienKind[];
  private readonly st: AlienStyle;

  constructor(seed: number, readonly variant: AlienVariant) {
    super(seed, STYLES[variant].ambience, NIGHT);
    this.st = STYLES[variant];
    this.kinds = this.st.kinds;
  }

  protected ground(b: PixelBuf): void {
    const n = b.size;
    const s = this.st;
    const big = b.noise(0, 48, this.seed ^ 0x13);
    const mid = b.noise(1, 11, this.seed ^ 0x29);
    const wide = b.noise(2, 120, this.seed ^ 0x35);
    const nest = this.variant === 'nest';
    const source = this.variant === 'source';
    for (let r = 0; r < n; r++) {
      const y = b.y0 + r;
      for (let c = 0; c < n; c++) {
        const x = b.x0 + c;
        const o = r * n + c;
        const grain = rand3(x, y, 0x9b);
        const v = big[o] * 0.6 + mid[o] * 0.4 + (grain - 0.5) * 0.14;
        let color: number;
        if (source) {
          // 큰 육각 판. 일부는 꺼져 깊은 틈이 보인다
          const [q, h, e] = hexCell(x, y, 54);
          const id = rand3(q, h, this.seed);
          const gone = wide[o] > 0.66 && id > 0.35;
          if (gone) color = e < 3 ? tint(s.base[0], 0.75) : grain > 0.996 ? 0x39406a : pick3(v, s.growth);
          else if (e < 1) color = tint(s.base[0], 0.88);
          else if (e < 2.2) color = tint(s.base[1], 1.06);
          else if (id > 0.965 && e > 9 && e < 11) color = 0x323a64;
          else color = tint(pick3(v, s.base), 0.95 + id * 0.1);
        } else {
          // 유기 조직: 힘줄(등고선)과 그 사이 막
          // 격자 잡음의 축 방향 각이 보이지 않게 돌리고 비튼 좌표로 뽑는다
          const u = x * 0.8 + y * 0.6 + (big[o] - 0.5) * 46;
          const w = y * 0.8 - x * 0.6 + (mid[o] - 0.5) * 16;
          const k = Math.abs(vnoise(u / 40, w / 40, this.seed ^ 0x36) * 2 - 1);
          const cover = nest ? 1 : vnoise(u / 130, w / 130, this.seed ^ 0x37) * 0.74 + mid[o] * 0.26;
          if (cover < 0.5) color = grain > 0.985 ? tint(s.base[2], 1.25) : pick3(v, s.base);
          else if (cover < 0.525) color = tint(s.growth[2], 1.22);
          else if (k < 0.05) color = tint(s.growth[2], 1.25);
          else if (k < 0.1) color = tint(s.growth[0], 0.8);
          else color = nest ? (big[o] > 0.62 ? pick3(v - 0.1, s.growth) : pick3(v, s.base)) : pick3(v, s.growth);
        }
        b.px(x, y, color);
      }
    }
  }

  protected populate(i: number, j: number): Feature[] {
    const out = super.populate(i, j);
    // 관: 이웃 묶음끼리 잇는다. 길게 이어져 거점의 방향을 알려 준다
    const [x, y] = this.spot(i, j);
    if (rand3(i, j, this.seed ^ 0xa1) < 0.62) out.push(this.conduit(x, y, ...this.spot(i + 1, j), hash3(i, j, 1)));
    if (rand3(i, j, this.seed ^ 0xa2) < 0.4) out.push(this.conduit(x, y, ...this.spot(i, j + 1), hash3(i, j, 2)));
    return out;
  }

  private conduit(x0: number, y0: number, x1: number, y1: number, seed: number): Feature {
    const s = this.st;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const half = Math.hypot(x1 - x0, y1 - y0) / 2;
    const ang = Math.atan2(y1 - y0, x1 - x0);
    return {
      kind: 'conduit', x: cx, y: cy, r: half + 20, z: 0.5,
      draw: (b) => {
        const bend = (u: number): number => Math.sin(((u + half) / (2 * half)) * Math.PI) * (((seed % 41) - 20) * 0.9);
        b.shade(cx, cy + 2, ang, half, 26, (u, v) => (Math.abs(v - bend(u)) < 5.5 ? 0.7 : 1));
        b.stamp(cx, cy, ang, half, 26, (u, v) => {
          const d = v - bend(u);
          const a = Math.abs(d);
          if (a > 4.5) return SKIP;
          const seg = mod(Math.floor(u), 15);
          if (seg < 2) return s.seam;
          if (a < 0.8) return mod(Math.floor(u / 15), 4) === 0 ? tint(s.glow, 0.42) : s.seam;
          return d < -2 ? tint(s.plate[2], 1.1) : d > 2 ? s.plate[0] : s.plate[1];
        });
      },
    };
  }

  protected cluster(kind: AlienKind, x: number, y: number, rnd: Rand, out: Feature[]): void {
    const s = this.st;
    const near = (d: number): number => rnd.range(-d, d);
    switch (kind) {
      case 'platform':
        out.push(platform(x, y, rnd.range(66, 92), s, rnd.seed()), ooze(x, y, 100, 'plant', rnd.seed()));
        break;
      case 'pods':
        for (let k = 0; k < 9; k++) out.push(pod(x + near(62), y + near(44), rnd.range(6, 13), s, rnd.seed()));
        out.push(ooze(x + near(20), y + near(14), 84, 'bio', rnd.seed()), ...plants(x, y, 2, 40, rnd));
        break;
      case 'growth':
        out.push(...plants(x, y, 7, 62, rnd));
        if (this.variant === 'source') out.push(crack(x, y, 60, rnd.seed(), 0x0e1018));
        break;
      case 'pit':
        out.push(crater(x, y, rnd.range(34, 50), rnd.seed(), this.variant === 'outpost' ? s.base[1] : s.plate[0]), ooze(x, y, 76, rnd.chance(0.5) ? 'bio' : 'plant', rnd.seed()), ...plants(x, y, 3, 26, rnd));
        break;
      case 'ribs':
        out.push(ribs(x, y, rnd.range(70, 100), near(1.5), s, rnd.seed()));
        break;
      case 'earth':
        // 삼켜지는 중인 사람의 흔적
        if (rnd.chance(0.5)) out.push(ruin(x, y, 100, 68, rnd.seed(), 0x45433f, [0x302c28, 0x2c2e2f, 0x33302c]), rubble(x, y + 20, 56, 34, rnd.seed(), [0x45433f, PROP.concreteDark]));
        else out.push(car(x, y, near(1.5), rnd.seed(), true), car(x + 46, y + 20, near(1.5), rnd.seed()), slab(x - 50, y + 24, 64, 26, near(0.6), rnd.seed(), 0x43382f));
        out.push(...plants(x + 40, y - 30, 3, 26, rnd));
        break;
      case 'quiet':
        out.push(specks(x, y, 70, 40, rnd.seed(), [s.base[2], s.growth[2]]));
        break;
    }
  }
}

/** 낮은 육각 기단: 동심 테와 가운데 흐린 빛 */
function platform(x: number, y: number, r: number, s: AlienStyle, seed: number): Feature {
  return {
    kind: 'platform', x, y, r: r + 8, z: 1,
    glow: { kind: 'plant', x, y, r: r * 0.8, color: s.glow, phase: (seed % 628) / 100 },
    draw: (b) => {
      const hex = (u: number, v: number): number => Math.max(Math.abs(u), Math.abs(u) * 0.5 + Math.abs(v) * 0.866);
      b.shade(x + 2, y + 4, 0, r + 2, r + 2, (u, v) => (hex(u, v) < r * 0.88 ? 0.66 : 1));
      b.stamp(x, y, 0, r, r, (u, v) => {
        const d = hex(u, v) / (r * 0.866);
        if (d > 1) return SKIP;
        const n = vnoise((u + 300) / 16, (v + 300) / 16, seed);
        if (n > 0.84 && d > 0.5) return SKIP;
        if (d > 0.95) return v < 0 ? tint(s.plate[2], 1.2) : s.plate[0];
        if (Math.abs(d - 0.7) < 0.02 || Math.abs(d - 0.4) < 0.025) return s.seam;
        if (d > 0.72 && d < 0.78 && mod(Math.atan2(v, u) * 6, Math.PI) < 0.7) return tint(s.glow, 0.4);
        if (d < 0.17) return d < 0.1 ? tint(s.glow, 0.52) : tint(s.glow, 0.32);
        const spoke = mod(Math.atan2(v, u) + Math.PI / 6, Math.PI / 3);
        if (spoke < 1.2 / Math.max(8, d * r)) return s.seam;
        return n > 0.6 ? s.plate[0] : d > 0.4 ? s.plate[1] : tint(s.plate[1], 0.88);
      });
    },
  };
}

/** 납작한 알주머니 */
function pod(x: number, y: number, r: number, s: AlienStyle, seed: number): Feature {
  return {
    kind: 'pod', x, y, r: r + 3, z: 2,
    draw: (b) => {
      b.shade(x + 1, y + 2, 0, r, r * 0.84, (u, v) => (Math.hypot(u, v / 0.84) < r ? 0.62 : 1));
      b.stamp(x, y, 0, r, r * 0.84, (u, v) => {
        const d = Math.hypot(u, v / 0.84) / r;
        if (d > 0.97) return SKIP;
        const vein = Math.abs(vnoise((u + 90) / 5, (v + 90) / 5, seed) * 2 - 1) < 0.12;
        if (d > 0.82) return s.seam;
        if (vein) return tint(s.growth[2], 1.35);
        return v < -r * 0.25 ? tint(s.plate[2], 1.12) : d < 0.4 ? tint(PROP.bio, 0.36) : s.plate[1];
      });
    },
  };
}

/** 바닥에 묻힌 갈비 모양 골조 */
function ribs(x: number, y: number, r: number, ang: number, s: AlienStyle, seed: number): Feature {
  return {
    kind: 'ribs', x, y, r: r + 4, z: 1,
    draw: (b) =>
      b.stamp(x, y, ang, r, r * 0.6, (u, v) => {
        const taper = 1 - (Math.abs(u) / r) ** 2;
        const av = Math.abs(v);
        if (av < 2.5) return av < 1 ? tint(s.plate[2], 1.25) : s.plate[1];
        if (av > r * 0.58 * taper) return SKIP;
        const t = mod(u + av * 0.35, 17);
        if (rand3(Math.floor((u + av * 0.35) / 17), v > 0 ? 1 : 0, seed) < 0.16) return SKIP;
        return t < 3 ? tint(s.plate[2], 1.1) : t < 5 ? s.seam : SKIP;
      }),
  };
}
