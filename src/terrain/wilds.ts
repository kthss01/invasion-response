// 도로망이 없는 야외 장소: 추락 현장·잔해 낙하 지대·산간 숲·농지.
// 느슨한 칸마다 장면 묶음 하나를 놓고, 굽은 길·개울·파인 자국처럼 길게 이어지는 것으로 방향을 알려 준다.
import { PIXEL } from '../content/visuals';
import type { UfoClass } from '../squad/contract';
import { hash3, mod, Rand, rand3, vnoise } from './noise';
import { SKIP, type Grade, type PixelBuf } from './pixelBuf';
import {
  barrier, basin, car, crack, crater, fence, fire, lamp, litRuin, log, PROP, rubble, ruin, sandbags, scorch, shrub, slab, specks, stain, stump, tankBase, tint, wallRun,
} from './props';
import { Scene, type Ambience, type Feature } from './scene';
import { crashSite, debrisField, type WreckSite } from './wreck';
import { UFO_PAINT } from './ufoPaint';
import { chunkKinds, chunkRadius, crashedHull, hullChunk, scrapTones } from './wreckArt';

type Tones = readonly [number, number, number];
const TAU = Math.PI * 2;

/** 야외의 밤 색조 [잠정] */
const NIGHT: Grade = { desat: 0.32, r: 0.76, g: 0.92, b: 1.22 };

/** 칸 크기 (아트 픽셀) */
const CX = 330;
const CY = 270;

export abstract class OpenScene<K extends string> extends Scene {
  /** 묶음 종류 목록 (같은 값을 여러 번 넣어 비중을 준다) */
  protected abstract readonly kinds: readonly K[];

  constructor(seed: number, ambience: Ambience, night: Grade | null = null) {
    super(seed, ambience, night);
  }

  protected cellsIn(x0: number, y0: number, x1: number, y1: number): [number, number][] {
    const out: [number, number][] = [];
    for (let j = Math.floor(y0 / CY); j <= Math.floor(y1 / CY); j++) for (let i = Math.floor(x0 / CX); i <= Math.floor(x1 / CX); i++) out.push([i, j]);
    return out;
  }

  /** 이웃 칸과 겹치지 않는 묶음 종류 */
  kind(i: number, j: number): K {
    const n = this.kinds.length;
    const raw = (a: number, b: number): number => hash3(a, b, this.seed ^ 0x5d) % n;
    let k = raw(i, j);
    for (let t = 0; t < n && (this.kinds[k] === this.kinds[raw(i - 1, j)] || this.kinds[k] === this.kinds[raw(i, j - 1)]); t++) k = (k + 1) % n;
    return this.kinds[k];
  }

  /** 칸 중심에서 흔들린 묶음 자리 */
  spot(i: number, j: number): [number, number] {
    return [Math.round((i + 0.5 + (rand3(i, j, this.seed ^ 0x81) - 0.5) * 0.5) * CX), Math.round((j + 0.5 + (rand3(i, j, this.seed ^ 0x82) - 0.5) * 0.5) * CY)];
  }

  protected populate(i: number, j: number): Feature[] {
    const out: Feature[] = [];
    const rnd = new Rand(hash3(i, j, this.seed ^ 0x3c1));
    const [x, y] = this.spot(i, j);
    this.cluster(this.kind(i, j), x, y, rnd, out, i, j);
    return out;
  }

  protected abstract cluster(kind: K, x: number, y: number, rnd: Rand, out: Feature[], i: number, j: number): void;
}

/** 굽이치는 길: 진행 좌표 t 에서 중심의 가로 위치 */
function wind(t: number, k: number, gap: number, sway: number, seed: number): number {
  return k * gap + (rand3(k, 7, seed) - 0.5) * gap * 0.4 + (vnoise(t / 150, k * 9.3, seed) - 0.5) * 2 * sway;
}

/** 가장 가까운 길까지의 부호 있는 거리 */
function nearestWind(p: number, t: number, gap: number, sway: number, seed: number): number {
  const k = Math.round(p / gap);
  let best = 1e9;
  for (let q = k - 1; q <= k + 1; q++) {
    const d = p - wind(t, q, gap, sway, seed);
    if (Math.abs(d) < Math.abs(best)) best = d;
  }
  return best;
}

/** 선에서 d 만큼 떨어진 것을 최소 거리 gap 까지 밀어내는 이동량 */
const aside = (d: number, gap: number): number => (Math.abs(d) >= gap ? 0 : Math.round((d < 0 ? -1 : 1) * gap - d));

const pick3 = (v: number, t: Tones): number => (v < 0.4 ? t[0] : v < 0.6 ? t[1] : t[2]);

// ─── 추락 현장 ───

type CrashKind = 'shards' | 'burnt' | 'cordon' | 'farm' | 'hole' | 'thicket';
const CRASH = {
  grass: [0x1e231b, 0x232920, 0x292f24] as Tones,
  dirt: [0x28221c, 0x2f2821, 0x372f26] as Tones,
  ash: [0x191816, 0x1f1d1a, 0x26231f] as Tones,
};

export class CrashScene extends OpenScene<CrashKind> {
  protected readonly kinds: readonly CrashKind[] = ['shards', 'burnt', 'shards', 'cordon', 'hole', 'thicket', 'farm', 'shards'];
  /** 비행체가 멈춘 자리와 미끄러진 방향 (terrain/wreck.ts). 파편과 얕은 자국이 모두 이 방향을 따른다 */
  readonly site: WreckSite;
  private readonly cos: number;
  private readonly sin: number;
  /** 선체 중심까지의 거리와 선체 반지름 (아트 픽셀) */
  private readonly at: number;
  private readonly a: number;
  private readonly b: number;
  /** 떨어진 외피 조각의 색: 비행체 등급을 따른다 */
  private readonly tones: Tones;

  constructor(seed: number, ufoClass?: UfoClass) {
    super(seed, { fog: 0x9a9088, fogAlpha: 0.14, mote: 0x9a948c, moteAlpha: 0.5, motes: 44, windX: 16, windY: 8 }, NIGHT);
    this.site = crashSite(seed, ufoClass);
    this.tones = scrapTones(UFO_PAINT[this.site.ufoClass]);
    this.cos = Math.cos(this.site.heading);
    this.sin = Math.sin(this.site.heading);
    const k = PIXEL.wuPerPx;
    this.at = Math.hypot(this.site.x, this.site.y) / k;
    this.a = this.site.a / k;
    this.b = this.site.b / k;
  }

  /** 자국 좌표: s = 진행 방향, d = 옆으로 벗어난 거리(부호 있음), w = 그 자리의 자국 반폭. 자국은 선체 밑에서 끝난다 */
  private furrowAt(x: number, y: number): [number, number, number] {
    const s = x * this.cos + y * this.sin;
    const end = this.at + this.a * 0.6;
    const w = s < end && s > -1500 ? (this.b * 0.36 + this.b * 0.5 * Math.max(0, 1 - Math.abs(s - this.at) / 700)) * Math.min(1, (s + 1500) / 300) * Math.min(1, (end - s) / 40) : 0;
    return [s, y * this.cos - x * this.sin, w];
  }

  protected ground(b: PixelBuf): void {
    const n = b.size;
    const big = b.noise(0, 46, this.seed ^ 0x13);
    const mid = b.noise(1, 12, this.seed ^ 0x29);
    const edge = b.noise(2, 24, this.seed ^ 0x33);
    for (let r = 0; r < n; r++) {
      const y = b.y0 + r;
      const track = b.x0 + n / 2 - nearestWind(b.x0 + n / 2, y, 760, 46, this.seed ^ 0x91);
      for (let c = 0; c < n; c++) {
        const x = b.x0 + c;
        const o = r * n + c;
        const grain = rand3(x, y, 0x9b);
        const v = big[o] * 0.6 + mid[o] * 0.4 + (grain - 0.5) * 0.14;
        const [s, dv, w0] = this.furrowAt(x, y);
        const w = w0 * (0.72 + edge[o] * 0.6);
        const q = w > 1 ? Math.abs(dv) / w : 9;
        // 화면 아래쪽 비탈은 위를 보아 밝고, 위쪽 비탈은 그늘진다
        const low = dv * this.cos > 0;
        let color: number;
        if (q < 1) {
          // 긁힌 줄무늬: 진행 방향으로 길게 이어진다
          const groove = vnoise(dv / 2.6 + 50, s / 110, this.seed ^ 0x66);
          if (q < 0.55) color = groove > 0.7 ? tint(CRASH.ash[0], 0.7) : groove < 0.2 ? CRASH.dirt[0] : pick3(v - 0.06, CRASH.ash);
          else color = tint(pick3(v, CRASH.dirt), groove > 0.76 ? 0.5 : low ? (q > 0.82 ? 1.04 : 0.86) : q > 0.82 ? 0.5 : 0.64);
        } else if (q < 1.46 && edge[o] > 0.2) {
          // 밀려 올라온 흙 둔덕: 안쪽 비탈과 바깥 비탈의 밝기가 갈린다
          const lit = q < 1.2 === low;
          color = lit ? tint(pick3(v + 0.14, CRASH.dirt), q > 1.14 && q < 1.26 ? 1.5 : 1.3) : tint(pick3(v, CRASH.dirt), 0.7);
        } else if (q < 2.4 && v + (2.4 - q) * 0.22 > 0.55) color = pick3(v, CRASH.dirt);
        else {
          const t = Math.abs(x - track);
          if (t < 15) color = t > 5 && t < 10 ? tint(CRASH.dirt[1], 0.84) : pick3(v, CRASH.dirt);
          else color = v > 0.67 ? CRASH.dirt[0] : rand3(x, y >> 1, 0x61) > 0.96 ? tint(CRASH.grass[2], 1.2) : pick3(v, CRASH.grass);
        }
        b.px(x, y, color);
      }
    }
  }

  override spot(i: number, j: number): [number, number] {
    const [x, y] = super.spot(i, j);
    return [x + aside(nearestWind(x, y, 760, 46, this.seed ^ 0x91), 66), y];
  }

  protected populate(i: number, j: number): Feature[] {
    const k = PIXEL.wuPerPx;
    const wx = this.site.x / k;
    const wy = this.site.y / k;
    // 선체와 겹치는 칸은 비운다
    const [x, y] = this.spot(i, j);
    const u = (x - wx) * this.cos + (y - wy) * this.sin;
    const v = (y - wy) * this.cos - (x - wx) * this.sin;
    const out = (u / (this.a + 60)) ** 2 + (v / (this.b + 60)) ** 2 < 1 ? [] : super.populate(i, j);
    if (Math.floor(wx / CX) === i && Math.floor(wy / CY) === j) out.push(...crashedHull(this.site, this.seed ^ 0x99));
    this.alongFurrow(i, j, out);
    return out;
  }

  /** 자국을 따라 놓이는 것: 안에는 떨어진 외피 조각, 곁에는 진행 방향으로 꺾여 누운 나무와 가끔 부서진 집 */
  private alongFurrow(i: number, j: number, out: Feature[]): void {
    const h = this.site.heading;
    const mine = (x: number, y: number): boolean => Math.floor(x / CX) === i && Math.floor(y / CY) === j;
    // 이 칸이 걸치는 진행 좌표의 범위
    let s0 = 1e9;
    let s1 = -1e9;
    for (const [x, y] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
      const s = x * CX * this.cos + y * CY * this.sin;
      s0 = Math.min(s0, s);
      s1 = Math.max(s1, s);
    }
    const stop = this.at - this.a - 14;
    const STEP = 58;
    for (let k = Math.floor(Math.max(s0, -1460) / STEP); k * STEP <= Math.min(s1, stop + 60); k++) {
      for (const side of [-1, 1]) {
        const rnd = new Rand(hash3(k, side, this.seed ^ 0x7c3));
        const s = k * STEP + rnd.range(-18, 18);
        const w = this.furrowAt(s * this.cos, s * this.sin)[2];
        if (w < 8) continue;
        const at = (d: number): [number, number] => [Math.round(s * this.cos - d * this.sin), Math.round(s * this.sin + d * this.cos)];
        // 곁: 둔덕 바깥에서 바깥쪽 앞으로 쓰러진 나무
        const roll = rnd.next();
        const [tx, ty] = at(side * (w * 1.5 + rnd.range(16, 70)));
        if (mine(tx, ty) && s < stop + 40) {
          if (roll < 0.56) out.push(...felled(tx, ty, h + side * rnd.range(0.06, 0.5), rnd.range(40, 68), rnd));
          else if (roll < 0.7) out.push(stump(tx, ty, rnd.range(4, 7), rnd.seed()), shrub(tx + 8, ty + 5, rnd.range(5, 8), rnd.seed(), 0x2b3325));
          else if (roll < 0.76 && Math.hypot(tx, ty) > 170) {
            // 날개에 쓸린 집: 자국 쪽 벽이 무너져 진행 방향으로 쏟아졌다
            const [hx, hy] = at(side * (w * 1.5 + 78));
            if (mine(hx, hy)) out.push(ruin(hx, hy, 84, 58, rnd.seed(), 0x4b443b, [0x352d25, 0x302b26, 0x33302a]), rubble(hx + this.cos * 46 - side * this.sin * -30, hy + this.sin * 46 + side * this.cos * -30, 44, 46, rnd.seed(), [0x4b443b, PROP.wood, 0x5a5248]));
          }
        }
        // 안: 떨어진 외피 조각. 분대가 서는 자리와 선체 바로 앞은 비운다
        const [px, py] = at(side * w * rnd.range(0.1, 0.8));
        if (!mine(px, py) || s > stop || Math.hypot(px, py) < 56 || !rnd.chance(0.62)) continue;
        if (rnd.chance(0.26)) out.push(plate(px, py, rnd.range(14, 22), h + Math.PI / 2 + rnd.range(-0.7, 0.7), rnd.seed(), this.tones));
        else out.push(shard(px, py, rnd.range(7, 14), h + rnd.range(-0.9, 0.9), rnd.seed(), this.tones));
        out.push(rubble(px, py, 26, 12, rnd.seed(), [this.tones[1], this.tones[2], CRASH.dirt[2], CRASH.ash[0]]));
      }
    }
  }

  protected cluster(kind: CrashKind, x: number, y: number, rnd: Rand, out: Feature[]): void {
    const h = this.site.heading;
    const near = (d: number): number => rnd.range(-d, d);
    switch (kind) {
      case 'shards': {
        // 튕겨 나간 외피 조각: 짧은 자국 끝에 박혀 있다
        const len = rnd.range(50, 90);
        out.push({ kind: 'furrow', x: x - this.cos * len * 0.5, y: y - this.sin * len * 0.5, r: len + 8, z: 0, draw: (b) => b.stamp(x - this.cos * len * 0.5, y - this.sin * len * 0.5, h, len * 0.6, 12, (u, v) => { const w = 4 + 7 * ((u + len * 0.6) / (len * 1.2)); return Math.abs(v) < w * 0.6 ? CRASH.ash[0] : Math.abs(v) < w ? CRASH.dirt[2] : SKIP; }) });
        out.push(shard(x, y, rnd.range(24, 38), h + near(0.7), rnd.seed(), this.tones), shard(x + near(50), y + near(36), rnd.range(10, 18), h + near(1.4), rnd.seed(), this.tones));
        out.push(rubble(x, y, 44, 30, rnd.seed(), [this.tones[1], this.tones[2], CRASH.dirt[2]]), scorch(x, y, 50, rnd.seed(), 0.62));
        if (rnd.chance(0.4)) out.push(...fire(x + near(24), y + near(18), 44, rnd.seed()));
        else out.push(ooze(x + near(16), y + near(12), 58, rnd.chance(0.6) ? 'bio' : 'plant', rnd.seed()));
        break;
      }
      case 'burnt':
        out.push(scorch(x, y, 96, rnd.seed(), 0.6));
        for (let k = 0; k < 4; k++) out.push(log(x + near(76), y + near(54), h + near(0.45), rnd.range(40, 66), rnd.seed()), stump(x + near(80), y + near(58), rnd.range(4, 8), rnd.seed()));
        if (rnd.chance(0.6)) out.push(...fire(x + near(30), y + near(20), 46, rnd.seed()));
        break;
      case 'cordon':
        // 통제선: 방호벽 줄, 투광등, 천막
        for (let k = -2; k <= 2; k++) if (!rnd.chance(0.2)) out.push(barrier(x + k * 30, y + Math.abs(k) * 6, k * 0.12, true));
        out.push(...lamp(x - 80, y - 10, 0.4, 'on', 0xffd094, 1), slab(x + 20, y + 44, 62, 38, near(0.1), rnd.seed(), 0x3a4236, 0x50553f), sandbags(x - 30, y + 30, 1.2, 18), car(x - 70, y + 46, near(0.3), rnd.seed()));
        break;
      case 'farm':
        out.push(...litRuin(x, y, 96, 66, rnd.seed(), 0x4b443b, [0x352d25, 0x302b26, 0x33302a], 0xffbc70), rubble(x + 34, y + 20, 40, 34, rnd.seed(), [0x4b443b, PROP.wood]), fence(x - 90, y + 58, x + 90, y + 58, rnd.seed(), PROP.wood));
        break;
      case 'hole':
        out.push(crater(x, y, rnd.range(34, 52), rnd.seed(), CRASH.dirt[1]), crater(x + near(90), y + near(60), rnd.range(12, 20), rnd.seed(), CRASH.dirt[1]), rubble(x, y, 70, 36, rnd.seed(), [CRASH.dirt[2], this.tones[1]]));
        break;
      case 'thicket':
        for (let k = 0; k < 8; k++) out.push(shrub(x + near(70), y + near(46), rnd.range(4, 10), rnd.seed(), 0x2e3527));
        out.push(log(x, y + 20, h + near(0.3), 54, rnd.seed()));
        break;
    }
  }
}

// ─── 잔해 낙하 지대 ───

type DebrisKind = 'plate' | 'spray' | 'cooling' | 'crate' | 'blaze' | 'pit' | 'thicket' | 'burnt' | 'chunk';
const DEBRIS = {
  grass: [0x1a2320, 0x1f2924, 0x252f28] as Tones,
  singed: [0x151614, 0x1b1b18, 0x22211d] as Tones,
  /** 식어 가는 조각의 푸른 빛 */
  cool: 0x6fc4f0,
};
/** 낙하 띠의 반폭 (아트 픽셀) */
const BAND = 400;

/**
 * 잔해 낙하 지대: 공중에서 부서진 비행체의 조각이 한 방향으로 길게 흩뿌려진 들판. 선체도 긴 고랑도 없다.
 * 띠 안에는 등급의 윤곽이 남은 큰 토막(날개·고리·화물 주머니·첨탑…), 박힌 외피 조각, 짧은 고랑, 그을린 풀 줄기, 띄엄띄엄 불, 식어 가는 푸른 빛, 놈들이 거두다 만 수거 상자가 있고
 * 띠 밖은 조용한 풀밭이다. 그을린 줄기의 결이 띠의 방향을 알려 준다.
 */
export class DebrisScene extends OpenScene<DebrisKind> {
  /** 큰 비행체일수록 큰 토막이 잦다 */
  protected readonly kinds: readonly DebrisKind[];
  /** 조각이 날아온 방향 (terrain/wreck.ts). 고랑과 그을린 줄기가 모두 이 방향을 따른다 */
  readonly site: WreckSite;
  readonly heading: number;
  private readonly cos: number;
  private readonly sin: number;
  private readonly tones: Tones;
  /** 시작 화면에 보이는 큰 토막: 종류와 자리 (아트 픽셀) */
  private readonly lead: { which: number; x: number; y: number };

  constructor(seed: number, ufoClass?: UfoClass) {
    super(seed, { fog: 0x8a90a0, fogAlpha: 0.12, mote: 0xa8a2b8, moteAlpha: 0.5, motes: 36, windX: 12, windY: 10 }, NIGHT);
    this.site = debrisField(seed, ufoClass);
    this.heading = this.site.heading;
    this.cos = Math.cos(this.heading);
    this.sin = Math.sin(this.heading);
    const cls = this.site.ufoClass;
    this.tones = scrapTones(UFO_PAINT[cls]);
    const many = Math.max(1, Math.min(4, Math.round(this.site.ufoClass === 'scoutSmall' ? 1 : chunkKinds(cls) - 0.5)));
    this.kinds = ['plate', 'spray', 'cooling', 'plate', 'crate', 'spray', 'blaze', 'pit', 'spray', 'thicket', 'burnt', ...Array.from({ length: many }, () => 'chunk' as const)];
    // 출발점에서 띠를 따라 조금 떨어진 자리에 하나: 분대가 서는 곳(월드 120)은 비우고 화면(월드 200~420) 안에 든다
    // 등급을 가장 잘 알려 주는 토막(목록의 첫째)을 쓴다
    const which = 0;
    const dist = Math.min(208, Math.max(104, chunkRadius(cls, which) + 62 + rand3(23, 24, seed) * 20));
    const dir = rand3(25, 26, seed) < 0.5 ? -1 : 1;
    this.lead = { which, x: Math.round(this.cos * dist * dir), y: Math.round(this.sin * dist * dir) };
  }

  protected populate(i: number, j: number): Feature[] {
    const out = super.populate(i, j);
    const { which, x, y } = this.lead;
    if (Math.floor(x / CX) === i && Math.floor(y / CY) === j) {
      const cls = this.site.ufoClass;
      const r = chunkRadius(cls, which);
      out.push(scorch(x, y, Math.min(120, r * 1.1), this.seed ^ 0x31, 0.6), furrow(x, y, Math.min(110, r * 1.3), this.heading, 1.8));
      out.push(hullChunk(cls, which, x, y, this.heading + (rand3(27, 28, this.seed) - 0.5) * 1.6, this.seed ^ 0x6d), rubble(x, y, r * 0.9, 30, this.seed ^ 0x32, [this.tones[1], this.tones[2], CRASH.dirt[2]]));
    }
    return out;
  }

  /** 띠 중심선에서 옆으로 벗어난 거리. 띠는 출발점을 지나며 천천히 굽는다 */
  private off(x: number, y: number): number {
    const s = x * this.cos + y * this.sin;
    return y * this.cos - x * this.sin - (vnoise(s / 260, 3.3, this.seed ^ 0x47) - 0.5) * 150;
  }

  protected ground(b: PixelBuf): void {
    const n = b.size;
    const big = b.noise(0, 46, this.seed ^ 0x13);
    const mid = b.noise(1, 12, this.seed ^ 0x29);
    for (let r = 0; r < n; r++) {
      const y = b.y0 + r;
      for (let c = 0; c < n; c++) {
        const x = b.x0 + c;
        const o = r * n + c;
        const v = big[o] * 0.6 + mid[o] * 0.4 + (rand3(x, y, 0x9b) - 0.5) * 0.14;
        const s = x * this.cos + y * this.sin;
        const d = this.off(x, y);
        // 띠 안쪽일수록 그을린 줄기가 잦다. 줄기는 날아온 방향으로 길게 늘어진다
        const k = 1 - Math.abs(d) / BAND;
        const streak = k > 0 ? vnoise(s / 64 + 9, d / 6, this.seed ^ 0x44) + k * 0.26 : 0;
        let color: number;
        if (streak > 0.84) color = pick3(v, DEBRIS.singed);
        else if (streak > 0.78) color = tint(pick3(v, CRASH.dirt), 0.9);
        else if (v > 0.7) color = DEBRIS.grass[0];
        else color = rand3(x, y >> 1, 0x61) > 0.955 ? tint(DEBRIS.grass[2], 1.24) : rand3(x >> 1, y >> 2, 0x77) > 0.986 ? 0x2f3528 : pick3(v, DEBRIS.grass);
        b.px(x, y, color);
      }
    }
  }

  protected cluster(kind: DebrisKind, x: number, y: number, rnd: Rand, out: Feature[]): void {
    const h = this.heading;
    const near = (d: number): number => rnd.range(-d, d);
    const soil = [this.tones[1], this.tones[2], CRASH.dirt[2]];
    const T = this.tones;
    // 시작 화면의 큰 토막과 겹치는 묶음은 옆으로 비킨다
    const lr = chunkRadius(this.site.ufoClass, this.lead.which) + 40;
    if (Math.hypot(x - this.lead.x, y - this.lead.y) < lr) {
      const side = this.off(x, y) < this.off(this.lead.x, this.lead.y) ? -1 : 1;
      x = Math.round(this.lead.x - this.sin * side * (lr + 30));
      y = Math.round(this.lead.y + this.cos * side * (lr + 30));
    }
    const along = (u: number, v: number): [number, number] => [x + this.cos * u - this.sin * v, y + this.sin * u + this.cos * v];
    // 띠에서 먼 칸은 조용하다: 풀숲이거나 멀리 튄 조각 하나
    const far = Math.abs(this.off(x, y)) > BAND + 50;
    if (far && kind !== 'thicket' && kind !== 'burnt') {
      if (rnd.chance(0.4)) kind = 'thicket';
      else {
        out.push(scorch(x, y, 34, rnd.seed(), 0.66), furrow(x, y, 30, h), shard(x, y, rnd.range(9, 15), h + near(0.8), rnd.seed(), T));
        if (rnd.chance(0.5)) out.push(shard(x + near(90), y + near(60), rnd.range(6, 10), h + near(1.4), rnd.seed(), T));
        return;
      }
    } else if (!far) {
      // 띠 안에서는 어느 묶음 곁에나 잔 조각이 두엇 더 박혀 있다
      for (let k = rnd.int(1, 3); k > 0; k--) {
        const [px, py] = along(rnd.range(-150, 150), rnd.range(46, 84) * (rnd.chance(0.5) ? 1 : -1));
        const r = rnd.range(5, 10);
        out.push(furrow(px, py, r * 2.4, h), shard(px, py, r, h + near(1), rnd.seed(), T));
      }
    }
    switch (kind) {
      case 'plate': {
        // 큰 외피 판: 짧은 고랑 끝에 비스듬히 박혀 있다
        const r = rnd.range(26, 38);
        out.push(scorch(x, y, r * 2.1, rnd.seed(), 0.62), furrow(x, y, rnd.range(46, 74), h), plate(x, y, r, h + Math.PI / 2 + near(0.5), rnd.seed(), T));
        out.push(shard(x + near(60), y + near(40), rnd.range(9, 15), h + near(1.2), rnd.seed(), T), rubble(x, y, 50, 30, rnd.seed(), soil));
        if (rnd.chance(0.4)) out.push(...fire(x + near(26), y + near(18), 44, rnd.seed()));
        else if (rnd.chance(0.6)) out.push(ooze(x + near(14), y + near(10), 54, DEBRIS.cool, rnd.seed()));
        break;
      }
      case 'spray': {
        // 잘게 부서진 조각이 날아온 방향으로 줄지어 박혔다
        const n = rnd.int(6, 9);
        for (let k = 0; k < n; k++) {
          const [px, py] = along(rnd.range(-120, 120), near(34));
          const r = rnd.range(6, 13);
          out.push(furrow(px, py, r * 2.2, h), shard(px, py, r, h + near(0.9), rnd.seed(), T));
        }
        for (const u of [-70, 0, 70]) out.push(rubble(...along(u, 0), 40, 14, rnd.seed(), soil));
        if (rnd.chance(0.3)) out.push(...fire(...along(near(80), near(20)), 40, rnd.seed()));
        break;
      }
      case 'cooling':
        // 아직 식지 않은 조각 무더기: 푸른 빛이 고여 있다
        for (let k = 0; k < 3; k++) out.push(shard(x + near(30), y + near(22), rnd.range(12, 20), h + near(1.5), rnd.seed(), T));
        out.push(scorch(x, y, 60, rnd.seed(), 0.6), ooze(x, y, 66, DEBRIS.cool, rnd.seed()), specks(x, y, 44, 16, rnd.seed(), [0x2f5266, 0x3d6a82, T[2]]));
        break;
      case 'crate': {
        // 놈들이 거두다 만 자리: 수거 상자 둘, 곁에 모아 둔 조각, 끌고 간 자국
        const a = near(0.5);
        out.push(stain(x, y, 60, rnd.seed(), 0.82), crate(x - 12, y, a, rnd.seed()), crate(x + 14, y + 6, a + 0.4, rnd.seed()));
        out.push(shard(x + near(14), y - 22, rnd.range(8, 12), near(3), rnd.seed(), T), shard(x + 30, y - 12, rnd.range(7, 10), near(3), rnd.seed(), T));
        out.push({ kind: 'drag', x, y: y + 26, r: 70, z: 0, draw: (b) => { for (const dv of [0, 5]) b.line(x - 60, y + 22 + dv, x + 4, y + 8 + dv, CRASH.dirt[0], 0.8); } });
        out.push(ooze(x, y, 38, 'bio', rnd.seed()));
        break;
      }
      case 'blaze':
        out.push(scorch(x, y, 92, rnd.seed(), 0.58), shard(x, y, rnd.range(14, 22), h + near(1), rnd.seed(), T));
        for (let k = 0; k < 2; k++) out.push(...fire(x + near(34), y + near(24), 48, rnd.seed()));
        for (let k = 0; k < 4; k++) out.push(stump(x + near(70), y + near(50), rnd.range(3, 6), rnd.seed()));
        break;
      case 'chunk': {
        // 큰 토막: 날아온 쪽으로 긴 고랑을 내고 멈췄다. 등급의 윤곽이 남아 있다
        const cls = this.site.ufoClass;
        const which = rnd.int(0, chunkKinds(cls) - 1);
        const r = chunkRadius(cls, which);
        out.push(scorch(x, y, Math.min(120, r * 1.1), rnd.seed(), 0.6), furrow(x, y, Math.min(110, r * 1.3), h, 1.8), hullChunk(cls, which, x, y, h + near(1.3), rnd.seed()));
        out.push(rubble(x, y, r * 0.9, 34, rnd.seed(), soil));
        for (let k = 0; k < 2; k++) out.push(shard(...along(near(r), (r * 0.7 + rnd.range(8, 26)) * (k ? 1 : -1)), rnd.range(8, 14), h + near(1.2), rnd.seed(), T));
        if (rnd.chance(0.45)) out.push(...fire(...along(-r * 0.5, near(r * 0.4)), 46, rnd.seed()));
        else if (rnd.chance(0.5)) out.push(ooze(...along(r * 0.3, near(r * 0.4)), 56, DEBRIS.cool, rnd.seed()));
        break;
      }
      case 'pit':
        out.push(crater(x, y, rnd.range(26, 40), rnd.seed(), CRASH.dirt[1]), shard(x + 2, y - 2, rnd.range(11, 16), h + near(1.2), rnd.seed(), T), rubble(x, y, 62, 30, rnd.seed(), [CRASH.dirt[2], T[1]]));
        break;
      case 'burnt':
        out.push(scorch(x, y, 80, rnd.seed(), 0.62));
        for (let k = 0; k < 3; k++) out.push(log(x + near(70), y + near(50), h + near(0.5), rnd.range(40, 62), rnd.seed()), stump(x + near(76), y + near(54), rnd.range(4, 8), rnd.seed()));
        break;
      case 'thicket':
        for (let k = 0; k < 9; k++) out.push(shrub(x + near(76), y + near(50), rnd.range(4, 10), rnd.seed(), 0x2a3829));
        break;
    }
  }
}

/** 등급을 모를 때의 외피 색 */
const HULL_TONES: Tones = [PROP.hullDark, PROP.hull, PROP.hullLight];

/** 자국 곁에서 진행 방향으로 꺾여 누운 나무: 밑동은 그루터기로 남고 줄기 끝에 잎 무더기가 눌려 있다 */
function felled(x: number, y: number, ang: number, len: number, rnd: Rand): Feature[] {
  const c = Math.cos(ang);
  const n = Math.sin(ang);
  const out: Feature[] = [stump(x - c * 4, y - n * 4, rnd.range(4, 6), rnd.seed()), log(x + c * len * 0.5, y + n * len * 0.5, ang, len, rnd.seed())];
  for (let k = 0; k < 3; k++) out.push(shrub(x + c * len * (0.78 + k * 0.12) + rnd.range(-7, 7), y + n * len * (0.78 + k * 0.12) + rnd.range(-7, 7), rnd.range(6, 10), rnd.seed(), k === 1 ? 0x2a2a21 : 0x27321f));
  return out;
}

/** 조각이 박히며 낸 짧은 고랑: (x, y) 에서 끝나고 날아온 쪽으로 좁아진다 */
function furrow(x: number, y: number, len: number, heading: number, wide = 1): Feature {
  const cx = x - Math.cos(heading) * len * 0.5;
  const cy = y - Math.sin(heading) * len * 0.5;
  return {
    kind: 'furrow', x: cx, y: cy, r: len * 0.6 + 8 * wide, z: 0,
    draw: (b) => b.stamp(cx, cy, heading, len * 0.5, 9 * wide, (u, v) => {
      const w = (1.5 + 5.5 * ((u + len * 0.5) / len)) * wide;
      return Math.abs(v) < w * 0.55 ? CRASH.ash[0] : Math.abs(v) < w ? (v < 0 ? CRASH.dirt[0] : CRASH.dirt[2]) : SKIP;
    }),
  };
}

/** 큰 외피 판: 휘어진 선체 가장자리 한 토막. 갈비뼈 같은 골과 깨진 양 끝이 보이고 한쪽이 흙에 묻혔다 */
function plate(x: number, y: number, r: number, ang: number, seed: number, tone: Tones = HULL_TONES): Feature {
  const bow = (u: number): number => (u / r) * (u / r) * r * 0.34;
  const inside = (u: number, v: number): boolean => Math.abs(v - bow(u)) < r * 0.27 * (1 - 0.45 * (u / r) * (u / r)) && Math.abs(u) < r * (0.78 + 0.22 * vnoise(v / 4 + 30, u > 0 ? 0.5 : 4.5, seed));
  return {
    kind: 'plate', x, y, r: r * 1.2 + 6, z: 2,
    // 적 탄을 막는다 (몸은 지나간다)
    solids: () => [{ kind: 'hull', x: x + Math.sin(ang) * -r * 0.1, y: y + Math.cos(ang) * r * 0.1, w: r * 1.4, h: r * 0.42, angle: ang }],
    draw: (b) => {
      b.shade(x + 2, y + 4, ang, r, r * 0.7, (u, v) => (inside(u, v) ? 0.56 : 1));
      b.stamp(x, y, ang, r, r * 0.7, (u, v) => {
        if (!inside(u, v)) return SKIP;
        const t = (v - bow(u)) / (r * 0.27);
        if (vnoise((u + 300) / 6, (v + 300) / 6, seed) > 0.8) return tone[0];
        if (t < -0.55) return tint(tone[2], 1.12);
        if (mod(Math.floor(u), 9) === 0) return tone[0];
        return t > 0.45 ? tint(tone[1], 0.74) : t < -0.1 ? tone[2] : tone[1];
      });
      // 묻힌 끝을 덮은 흙
      b.stamp(x + Math.cos(ang) * r * 0.78, y + Math.sin(ang) * r * 0.78 + 3, 0, r * 0.4, r * 0.24, (u, v) => (Math.hypot(u / 0.4, v / 0.24) > r + (vnoise(u / 3 + 9, v / 3, seed) - 0.5) * r * 0.5 ? SKIP : v < -1 ? CRASH.dirt[2] : CRASH.dirt[0]));
    },
  };
}

/** 외계 수거 상자: 모서리를 깎은 납작한 함. 가운데 표시등이 약하게 켜져 있다 */
function crate(x: number, y: number, ang: number, seed: number): Feature {
  return {
    kind: 'crate', x, y, r: 16, z: 2,
    draw: (b) => {
      const inside = (u: number, v: number): boolean => Math.abs(u) + Math.abs(v) * 0.6 < 13;
      b.shade(x + 2, y + 3, ang, 11, 7, (u, v) => (inside(u, v) ? 0.58 : 1));
      b.stamp(x, y, ang, 11, 7, (u, v) => {
        if (!inside(u, v)) return SKIP;
        if (Math.abs(u) > 9.5 || Math.abs(v) > 5.8 || Math.abs(u) + Math.abs(v) * 0.6 > 11.8) return PROP.hullDark;
        if (Math.abs(u) < 1.6 && Math.abs(v) < 1.6) return tint(PROP.bio, seed & 1 ? 0.62 : 0.4);
        if (Math.abs(Math.abs(u) - 5) < 0.6) return PROP.hullDark;
        return v < -2.4 ? PROP.hullLight : v > 2.6 ? tint(PROP.hull, 0.78) : PROP.hull;
      });
    },
  };
}

function shard(x: number, y: number, r: number, ang: number, seed: number, t: Tones = HULL_TONES): Feature {
  return {
    kind: 'shard', x, y, r: r + 4, z: 2,
    draw: (b) => {
      const inside = (u: number, v: number): boolean => Math.abs(v) < (r * 0.55 * (u + r)) / (2 * r) + 1 && u < r * (0.5 + 0.5 * vnoise(v / 5 + 40, 0.5, seed));
      b.shade(x + 1, y + 3, ang, r, r * 0.6, (u, v) => (inside(u, v) ? 0.6 : 1));
      b.stamp(x, y, ang, r, r * 0.6, (u, v) => (!inside(u, v) ? SKIP : Math.abs(v) < 0.8 || mod(Math.floor(u), 10) === 0 ? t[0] : v < 0 ? t[2] : t[1]));
    },
  };
}

// ─── 산간 숲 ───

type ForestKind = 'logs' | 'clearing' | 'camp' | 'relay' | 'rocks' | 'thicket' | 'cabin' | 'scar';
const FOREST = {
  litter: [0x1b2119, 0x20271d, 0x262d22] as Tones,
  trail: [0x2a251d, 0x312b22, 0x393228] as Tones,
  water: [0x182630, 0x1c2c37, 0x22343f] as Tones,
};

export class ForestScene extends OpenScene<ForestKind> {
  protected readonly kinds: readonly ForestKind[] = ['logs', 'relay', 'thicket', 'clearing', 'rocks', 'camp', 'thicket', 'cabin', 'logs', 'scar'];

  constructor(seed: number) {
    super(seed, { fog: 0x8fa39a, fogAlpha: 0.15, mote: 0x8c8a5c, moteAlpha: 0.45, motes: 26, windX: 11, windY: 9 }, NIGHT);
  }

  private streamAt(x: number, y: number): number {
    return nearestWind(y, x, 620, 60, this.seed ^ 0x71);
  }
  private trailAt(x: number, y: number): number {
    return nearestWind(x, y, 560, 54, this.seed ^ 0x91);
  }

  /** 묶음이 개울과 길 위에 놓이지 않게 옆으로 비킨다 */
  override spot(i: number, j: number): [number, number] {
    const [x0, y0] = super.spot(i, j);
    const y = y0 + aside(this.streamAt(x0, y0), 78);
    return [x0 + aside(this.trailAt(x0, y), 84), y];
  }

  protected ground(b: PixelBuf): void {
    const n = b.size;
    const big = b.noise(0, 40, this.seed ^ 0x13);
    const mid = b.noise(1, 9, this.seed ^ 0x29);
    const canopy = b.noise(2, 30, this.seed ^ 0x35);
    const leaf = b.noise(3, 5, this.seed ^ 0x36);
    // 길·개울 중심선은 진행 좌표마다 한 번만 구한다
    const cols = Array.from({ length: n }, (_, c) => {
      const x = b.x0 + c;
      return { stream: b.y0 + n / 2 - this.streamAt(x, b.y0 + n / 2) };
    });
    for (let r = 0; r < n; r++) {
      const y = b.y0 + r;
      const trail = b.x0 + n / 2 - this.trailAt(b.x0 + n / 2, y);
      for (let c = 0; c < n; c++) {
        const x = b.x0 + c;
        const o = r * n + c;
        const grain = rand3(x, y, 0x9b);
        const v = big[o] * 0.6 + mid[o] * 0.4 + (grain - 0.5) * 0.16;
        const ds = Math.abs(y - cols[c].stream) + (mid[o] - 0.5) * 7;
        const dt = Math.abs(x - trail) + (mid[o] - 0.5) * 8;
        let color: number;
        if (ds < 15) {
          if (dt < 11) color = mod(y, 6) === 0 ? PROP.woodDark : dt > 9 ? tint(PROP.wood, 1.15) : PROP.wood; // 널다리
          else color = ds > 12 ? tint(FOREST.trail[0], 0.8) : mid[o] > 0.72 && mod(y, 4) === 0 ? tint(FOREST.water[2], 1.25) : pick3(v, FOREST.water);
        } else if (ds < 20) color = tint(FOREST.trail[2], 1.1);
        else if (dt < 11) color = pick3(v, FOREST.trail);
        else {
          color = pick3(v, FOREST.litter);
          if (grain > 0.965) color = grain > 0.985 ? 0x3b3724 : 0x33301f; // 낙엽
          else if (dt < 15) color = tint(color, 0.9);
        }
        // 나뭇가지 그림자: 잎 사이로 빛이 새는 얼룩
        const shade = canopy[o] * 0.72 + leaf[o] * 0.28;
        if (shade > 0.56) color = tint(color, 0.74);
        b.px(x, y, color);
      }
    }
  }

  protected cluster(kind: ForestKind, x: number, y: number, rnd: Rand, out: Feature[]): void {
    const near = (d: number): number => rnd.range(-d, d);
    const wind0 = rand3(5, 6, this.seed) * Math.PI; // 바람에 쓰러진 방향은 숲 전체가 비슷하다
    switch (kind) {
      case 'logs':
        for (let k = 0; k < 4; k++) out.push(log(x + near(74), y + near(50), wind0 + near(0.3), rnd.range(44, 84), rnd.seed()));
        for (let k = 0; k < 4; k++) out.push(stump(x + near(80), y + near(56), rnd.range(4, 9), rnd.seed()), shrub(x + near(80), y + near(56), rnd.range(4, 8), rnd.seed()));
        break;
      case 'clearing':
        // 벌목지: 그루터기 여러 개와 쌓인 통나무
        for (let k = 0; k < 10; k++) out.push(stump(x + near(90), y + near(62), rnd.range(4, 9), rnd.seed()));
        for (let k = 0; k < 3; k++) out.push(log(x + 24, y + 30 + k * 7, near(0.06), 62, rnd.seed()));
        out.push(specks(x, y, 90, 90, rnd.seed(), [0x4a3f2e, 0x3f3627]));
        break;
      case 'camp':
        out.push(slab(x - 34, y - 14, 46, 32, near(0.4), rnd.seed(), 0x3d4634, 0x566046), slab(x + 42, y - 20, 42, 30, near(0.5), rnd.seed(), 0x4a4132, 0x5f5742));
        out.push(...fire(x + 4, y + 26, 54, rnd.seed()), log(x + 4, y + 48, near(0.2), 34, rnd.seed()), rubble(x + 30, y + 18, 20, 10, rnd.seed(), [PROP.sand, PROP.metal, PROP.wood]));
        break;
      case 'relay': {
        // 송신소: 콘크리트 기초, 쓰러진 철탑, 끊긴 전선
        const a = wind0 * 0.4 - 0.5;
        out.push(basin(x - 40, y, 62, 46, rnd.seed(), PROP.concrete, 0x2f3331), mast(x + 46, y + 8, 150, a, rnd.seed()));
        out.push(ruin(x - 46, y - 62, 58, 38, rnd.seed(), 0x4b4d4a, [0x30342f, 0x34362f]), ...lamp(x - 84, y + 20, 0, 'on', 0xffb866, 4));
        out.push(fence(x - 96, y + 46, x + 40, y + 46, rnd.seed()), fence(x - 96, y - 88, x - 96, y + 46, rnd.seed()));
        break;
      }
      case 'rocks':
        for (let k = 0; k < 7; k++) out.push(rock(x + near(76), y + near(50), rnd.range(6, 17), rnd.seed()));
        break;
      case 'thicket':
        for (let k = 0; k < 14; k++) out.push(shrub(x + near(92), y + near(62), rnd.range(4, 12), rnd.seed(), rnd.chance(0.3) ? 0x363a26 : PROP.foliage));
        out.push(stump(x + near(40), y + near(30), 7, rnd.seed()));
        break;
      case 'cabin':
        out.push(...litRuin(x, y, 84, 58, rnd.seed(), PROP.wood, [0x352b20, 0x30281f, 0x382e23], 0xffbc70), rubble(x + 20, y + 26, 38, 26, rnd.seed(), [PROP.wood, PROP.woodDark]), fence(x - 78, y + 48, x + 74, y + 52, rnd.seed(), PROP.wood));
        for (let k = 0; k < 3; k++) out.push(log(x + 72, y - 14 + k * 7, near(0.05), 34, rnd.seed()));
        break;
      case 'scar':
        out.push(crater(x, y, rnd.range(30, 44), rnd.seed(), FOREST.trail[1]), ...plants(x, y, 5, 60, rnd));
        for (let k = 0; k < 3; k++) out.push(log(x + near(80), y + near(56), Math.atan2(near(1), near(1)), 52, rnd.seed()));
        break;
    }
  }
}

function rock(x: number, y: number, r: number, seed: number): Feature {
  return {
    kind: 'rock', x, y, r: r + 3, z: 2,
    solids: () => [{ kind: 'rock', x, y, w: r * 1.7, h: r * 1.3, angle: 0 }],
    draw: (b) => {
      const inside = (u: number, v: number): number => Math.hypot(u, v * 1.3) / r + (vnoise(Math.atan2(v, u) * 1.8 + 10, 0.5, seed) - 0.5) * 0.5;
      b.shade(x + 1, y + 2, 0, r, r, (u, v) => (inside(u, v) < 0.92 ? 0.66 : 1));
      b.stamp(x, y, 0, r, r, (u, v) => {
        const d = inside(u, v);
        return d > 0.9 ? SKIP : v < -r * 0.22 && d > 0.4 ? 0x474b48 : vnoise((u + 50) / 5, (v + 50) / 5, seed) > 0.66 ? 0x2f3d2e : v > r * 0.25 ? 0x2d3130 : 0x3a3f3d;
      });
    },
  };
}

/** 쓰러진 철탑: 가늘어지는 격자 골조 */
function mast(x: number, y: number, len: number, ang: number, seed: number): Feature {
  return {
    kind: 'mast', x, y, r: len / 2 + 8, z: 2,
    draw: (b) => {
      const w = (u: number): number => 3 + 7 * (0.5 - u / len);
      b.stamp(x + 1, y + 3, ang, len / 2, 11, (u, v) => (Math.abs(Math.abs(v) - w(u)) < 1 ? 0x101210 : SKIP), 0.6);
      b.stamp(x, y, ang, len / 2, 11, (u, v) => {
        const h = w(u);
        const av = Math.abs(v);
        if (av > h + 1) return SKIP;
        if (av > h - 1) return PROP.metalLight;
        const t = mod(u, 16) / 16;
        return Math.abs(v / h - (t * 2 - 1)) < 0.2 || mod(u, 16) < 1 ? (rand3(Math.floor(u / 16), 1, seed) > 0.2 ? PROP.metal : SKIP) : SKIP;
      });
    },
  };
}

/** 외계 빛 웅덩이: 새어 나온 체액(연두)이나 정신 능력의 잔광(보라). 적 탄보다 크고 흐려서 헷갈리지 않는다 */
export function ooze(x: number, y: number, r: number, color: 'bio' | 'plant' | number, seed: number): Feature {
  const c = typeof color === 'number' ? color : PROP[color];
  return {
    kind: 'ooze', x, y, r, z: 3,
    glow: { kind: 'plant', x, y, r: r * 0.7, color: c, phase: (seed % 628) / 100 },
    draw: (b) => {
      b.light(x, y, r, c, 0.85);
      b.stamp(x, y, 0, r * 0.3, r * 0.22, (u, v) => {
        const d = Math.hypot(u / 0.3, v / 0.22) / r + (vnoise((u + 200) / 6, (v + 200) / 6, seed) - 0.5) * 0.9;
        return d > 0.75 ? SKIP : tint(c, d > 0.55 ? 0.24 : 0.34);
      }, 0.7);
    },
  };
}

/** 외계 식물: 낮은 줄기와 은은한 빛. 묶음마다 보라나 연두 하나를 띤다 */
export function plants(x: number, y: number, n: number, spread: number, rnd: Rand): Feature[] {
  const out: Feature[] = [];
  const bio = (hash3(x, y, 0x6b) & 1) === 1;
  const color = bio ? PROP.bio : PROP.plant;
  for (let k = 0; k < n; k++) {
    const px = x + rnd.range(-spread, spread);
    const py = y + rnd.range(-spread, spread) * 0.7;
    const r = rnd.range(5, 11);
    const seed = rnd.seed();
    out.push({
      kind: 'plant', x: px, y: py, r: r + 2, z: 2,
      draw: (b) => {
        const arms = 5 + (seed % 3);
        for (let a = 0; a < arms; a++) {
          const t = (a / arms) * TAU + (seed % 7);
          b.line(px, py, px + Math.cos(t) * r, py + Math.sin(t) * r * 0.8, a & 1 ? (bio ? 0x33442f : 0x3c3358) : bio ? 0x26342a : 0x2e2844);
          b.rect(Math.round(px + Math.cos(t) * r) - 1, Math.round(py + Math.sin(t) * r * 0.8) - 1, 2, 2, bio ? 0x55783a : 0x5d529a);
        }
        b.rect(px - 1, py - 1, 3, 3, bio ? 0x64893f : 0x6a5fae);
      },
    });
  }
  const seed = rnd.seed();
  out.push({ kind: 'plantlight', x, y, r: spread + 20, z: 3, draw: (b) => b.light(x, y, spread + 20, color, 0.7), glow: { kind: 'plant', x, y, r: spread, color, phase: (seed % 628) / 100 } });
  return out;
}

// ─── 농지 ───

type FarmKind = 'bales' | 'barn' | 'silo' | 'ring' | 'turbine' | 'tractor' | 'none' | 'shed';
type Crop = 'ploughed' | 'green' | 'stubble' | 'fallow';
const CROPS: readonly Crop[] = ['ploughed', 'green', 'stubble', 'fallow', 'green'];
const FARM = {
  soil: [0x29221b, 0x302820, 0x382f26] as Tones,
  green: [0x1c271a, 0x212e1f, 0x283626] as Tones,
  straw: [0x302c1f, 0x373324, 0x3f3a2a] as Tones,
  grass: [0x1e241a, 0x232a1f, 0x293024] as Tones,
  water: [0x1a2830, 0x1e2e37, 0x243740] as Tones,
};
const FX = 430;
const FY = 310;

export class FarmScene extends OpenScene<FarmKind> {
  protected readonly kinds: readonly FarmKind[] = ['barn', 'none', 'ring', 'bales', 'tractor', 'turbine', 'none', 'silo', 'bales', 'shed'];

  constructor(seed: number) {
    super(seed, { fog: 0xa3a08c, fogAlpha: 0.12, mote: 0xa89c70, moteAlpha: 0.4, motes: 28, windX: 20, windY: 4 }, NIGHT);
  }

  private laneX(k: number): number {
    return Math.round(k * FX + (k === 0 ? 60 : (rand3(k, 1, this.seed) - 0.5) * 200));
  }
  private laneY(k: number): number {
    return Math.round(k * FY + (k === 0 ? 40 : (rand3(k, 2, this.seed) - 0.5) * 140));
  }
  /** 묶음을 농로·수로 밖 밭 안쪽으로 옮긴다 */
  override spot(i: number, j: number): [number, number] {
    const [x, y] = super.spot(i, j);
    const fit = (v: number, gap: number, at: (k: number) => number, room: number): number => {
      let k = Math.floor(v / gap) + 1;
      while (at(k) > v) k--;
      const a = at(k) + room;
      const b = at(k + 1) - room;
      return Math.round(a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
    };
    return [fit(x, FX, (k) => this.laneX(k), 104), fit(y, FY, (k) => this.laneY(k), 84)];
  }

  crop(i: number, j: number): Crop {
    return CROPS[(hash3(i, 0, this.seed) + j * 2 + (hash3(i, j, this.seed) % 2)) % CROPS.length];
  }

  protected ground(b: PixelBuf): void {
    const n = b.size;
    const big = b.noise(0, 44, this.seed ^ 0x13);
    const mid = b.noise(1, 10, this.seed ^ 0x29);
    const idx = (v: number, gap: number, at: (k: number) => number): { cell: number; d: number; k: number } => {
      let cell = Math.floor(v / gap) + 1;
      while (at(cell) > v) cell--;
      const l = v - at(cell);
      const r = at(cell + 1) - v;
      return l < r ? { cell, d: l, k: cell } : { cell, d: r, k: cell + 1 };
    };
    const cols = Array.from({ length: n }, (_, c) => idx(b.x0 + c, FX, (k) => this.laneX(k)));
    for (let r = 0; r < n; r++) {
      const y = b.y0 + r;
      const ry = idx(y, FY, (k) => this.laneY(k));
      const canal = mod(ry.k, 3) === 2; // 세 줄마다 하나는 수로
      let cropAt = NaN;
      let crop: Crop = 'fallow';
      let turned = false;
      for (let c = 0; c < n; c++) {
        const x = b.x0 + c;
        const o = r * n + c;
        const rx = cols[c];
        if (rx.cell !== cropAt) {
          cropAt = rx.cell;
          crop = this.crop(rx.cell, ry.cell);
          turned = (hash3(rx.cell, ry.cell, this.seed ^ 0x19) & 1) === 1;
        }
        const grain = rand3(x, y, 0x9b);
        const v = big[o] * 0.6 + mid[o] * 0.4 + (grain - 0.5) * 0.16;
        const wob = (mid[o] - 0.5) * 5;
        const dx = rx.d + wob;
        const dy = ry.d + wob;
        let color: number;
        if (canal && dy < 11 && dx >= 9) color = dy > 8 ? tint(FARM.soil[0], 0.75) : mid[o] > 0.74 && mod(y, 4) === 0 ? tint(FARM.water[2], 1.25) : pick3(v, FARM.water);
        else if (dx < 9 || (!canal && dy < 9)) {
          // 농로: 바퀴 자국 두 줄과 가운데 풀
          const t = dx < 9 ? rx.d : ry.d;
          color = t < 2 && mid[o] > 0.42 ? FARM.grass[2] : t > 3 && t < 6 ? tint(FARM.soil[1], 0.86) : pick3(v + 0.1, FARM.soil);
        } else if (dx < 16 || dy < 16) color = rand3(x, y >> 1, 0x61) > 0.93 ? tint(FARM.grass[2], 1.2) : pick3(v, FARM.grass);
        else {
          const p = mod((turned ? y : x) + Math.round((big[o] - 0.5) * 5), 10);
          const q = turned ? x : y;
          const bare = v > 0.7;
          if (crop === 'ploughed') color = p < 2 ? tint(FARM.soil[0], 0.8) : p < 4 ? tint(FARM.soil[2], 1.05) : pick3(v, FARM.soil);
          else if (crop === 'green') color = p < 5 && !bare ? (rand3(x >> 1, q >> 1, 0x44) > 0.55 ? FARM.green[2] : FARM.green[1]) : p === 5 ? tint(FARM.soil[0], 0.82) : FARM.soil[0];
          else if (crop === 'stubble') color = p < 3 && mod(q + hash3(x, 1, 2), 4) < 2 ? FARM.straw[2] : pick3(v, FARM.straw);
          else color = bare ? FARM.soil[1] : rand3(x, y >> 1, 0x61) > 0.95 ? tint(FARM.grass[2], 1.25) : pick3(v, FARM.grass);
        }
        b.px(x, y, color);
      }
    }
  }

  protected cluster(kind: FarmKind, x: number, y: number, rnd: Rand, out: Feature[]): void {
    const near = (d: number): number => rnd.range(-d, d);
    switch (kind) {
      case 'none':
        out.push(specks(x, y, 60, 30, rnd.seed(), [FARM.straw[2], FARM.grass[2]]), scorch(x + near(40), y + near(30), 34, rnd.seed(), 0.7));
        break;
      case 'bales':
        for (let k = 0; k < 7; k++) out.push(bale(x + near(80), y + near(54), rnd.range(8, 11), near(1.6), rnd.seed()));
        break;
      case 'barn':
        out.push(...litRuin(x, y, 150, 92, rnd.seed(), 0x4b3d32, [0x342b22, 0x382f26, 0x302a23], 0xffbc70), slab(x + 24, y - 6, 78, 50, 0.14, rnd.seed(), 0x453a35));
        out.push(rubble(x - 30, y + 20, 60, 44, rnd.seed(), [PROP.wood, PROP.woodDark, 0x4b3d32]), fence(x - 120, y + 70, x + 110, y + 70, rnd.seed(), PROP.wood));
        break;
      case 'shed':
        out.push(...litRuin(x, y, 60, 44, rnd.seed(), PROP.wood, [0x342b22], 0xffbc70), basin(x + 66, y + 8, 40, 26, rnd.seed(), PROP.concrete, 0x22333b), stain(x + 66, y + 30, 30, rnd.seed()));
        break;
      case 'silo':
        out.push(tankBase(x - 34, y, 34, rnd.seed()), tankBase(x + 40, y + 6, 28, rnd.seed()), slab(x + 6, y - 50, 96, 22, near(0.2), rnd.seed(), 0x464b4d), rubble(x, y + 30, 46, 40, rnd.seed(), [FARM.straw[2], PROP.sand]));
        break;
      case 'tractor':
        out.push(car(x, y, near(1.5), rnd.seed(), rnd.chance(0.5)), slab(x + 44, y + 16, 40, 24, near(0.8), rnd.seed(), PROP.rust), stain(x, y + 12, 28, rnd.seed()), wallRun(x - 90, y + 60, x + 90, y + 56, rnd.seed(), 0x474540));
        break;
      case 'turbine':
        out.push(basin(x - 70, y + 20, 34, 34, rnd.seed(), PROP.concrete, PROP.concreteDark), turbine(x + 20, y, near(0.5), rnd.seed()), crack(x + 100, y - 10, 26, rnd.seed()));
        break;
      case 'ring':
        out.push(cropRing(x, y, rnd.range(84, 108), rnd.seed()), ...plants(x, y, 3, 18, rnd));
        break;
    }
  }
}

function bale(x: number, y: number, r: number, ang: number, seed: number): Feature {
  return {
    kind: 'bale', x, y, r: r + 4, z: 2,
    solids: () => [{ kind: 'bale', x, y, w: r * 2, h: r * 1.44, angle: ang }],
    draw: (b) => {
      b.shade(x + 1, y + 2, ang, r, r * 0.72, () => 0.64);
      b.stamp(x, y, ang, r, r * 0.72, (u, v) => (Math.abs(u) > r - 1 || Math.abs(v) > r * 0.72 - 1 ? 0x3f3825 : mod(Math.floor(v), 3) === 0 ? 0x4a422c : rand3(Math.floor(u), Math.floor(v), seed) > 0.8 ? 0x625738 : 0x564c32));
    },
  };
}

/** 눌려 쓰러진 작물이 만든 동심원 무늬 */
function cropRing(x: number, y: number, r: number, seed: number): Feature {
  const spokes = 3 + (seed % 3);
  return {
    kind: 'cropring', x, y, r, z: 1,
    draw: (b) =>
      b.stamp(x, y, 0, r, r, (u, v) => {
        const d = Math.hypot(u, v);
        const a = Math.atan2(v, u);
        const hit = (d < r && d > r * 0.88) || (d < r * 0.62 && d > r * 0.52) || d < r * 0.2 || (d < r * 0.88 && d > r * 0.62 && mod(a * spokes, TAU) < 0.5);
        if (!hit) return SKIP;
        return mod(Math.floor(a * d * 0.4 + d), 5) === 0 ? FARM.straw[0] : rand3(Math.floor(u), Math.floor(v), seed) > 0.75 ? tint(FARM.straw[2], 1.2) : FARM.straw[2];
      }),
  };
}

/** 쓰러진 풍력 발전기 */
function turbine(x: number, y: number, ang: number, seed: number): Feature {
  return {
    kind: 'turbine', x, y, r: 130, z: 2,
    draw: (b) => {
      const hx = x + Math.cos(ang) * 60;
      const hy = y + Math.sin(ang) * 60;
      const bar = (cx: number, cy: number, a: number, half: number, w0: number, w1: number): void => {
        const w = (u: number): number => w0 + ((w1 - w0) * (u + half)) / (2 * half);
        b.shade(cx + 1, cy + 3, a, half, Math.max(w0, w1), (u, v) => (Math.abs(v) < w(u) ? 0.62 : 1));
        b.stamp(cx, cy, a, half, Math.max(w0, w1), (u, v) => (Math.abs(v) > w(u) ? SKIP : v < -w(u) * 0.3 ? 0x5d6262 : v > w(u) * 0.4 ? 0x3c4142 : 0x4d5253));
      };
      bar(x, y, ang, 60, 6, 3.5);
      for (let k = 0; k < 3; k++) {
        const a = ang + 0.4 + (k * TAU) / 3 + (seed % 5) * 0.1;
        bar(hx + Math.cos(a) * 33, hy + Math.sin(a) * 33, a, 32, 3.6, 1);
      }
      b.rect(hx - 4, hy - 4, 8, 8, 0x43484a);
    },
  };
}
