// 도로망이 있는 장소: 도시 외곽·도심 주거 구역·산업 구역·연구 단지.
// 불규칙한 간격의 도로가 이어지고, 일부 구간은 끊겨 T자·막다른 길이 된다. 도로 사이 구획마다 쓰임새가 하나씩 있다.
import { hash3, mod, Rand, rand3, vnoise } from './noise';
import { SKIP, type Grade, type PixelBuf } from './pixelBuf';
import {
  arrow, barrier, basin, car, court, crack, crater, fence, fire, helipad, lamp, litRuin, manhole, patch, plaza, pothole, PROP, rubble, ruin, sandbags, scorch, shrub, skid, slab, specks, stain, stump, tankBase, tint, wallRun,
} from './props';
import { Scene, type Ambience, type Feature } from './scene';

export type Lot = 'homes' | 'court' | 'parking' | 'park' | 'station' | 'vacant' | 'site' | 'flats' | 'market' | 'plaza' | 'yard' | 'tanks' | 'depot' | 'rail' | 'lab' | 'pad' | 'solar';
type Soil = 'grass' | 'dirt' | 'concrete' | 'asphalt';
type Tones = readonly [number, number, number];

export interface StreetStyle {
  asphalt: Tones;
  walk: Tones;
  grass: Tones;
  dirt: Tones;
  concrete: Tones;
  curb: number;
  line: number;
  light: number;
  wall: number;
  floors: readonly number[];
  /** 켜진 가로등 비율 */
  lit: number;
  /** 구획 쓰임새 (같은 값을 여러 번 넣어 비중을 준다) */
  lots: readonly Lot[];
  ambience: Ambience;
  night: Grade;
}

const LOT_SOIL: Record<Lot, Soil> = {
  homes: 'grass', court: 'grass', parking: 'asphalt', park: 'grass', station: 'concrete', vacant: 'dirt', site: 'dirt', flats: 'concrete', market: 'concrete',
  plaza: 'concrete', yard: 'concrete', tanks: 'dirt', depot: 'concrete', rail: 'dirt', lab: 'grass', pad: 'concrete', solar: 'grass',
};

/** 도로 간격과 흔들림 (아트 픽셀). 화면은 640×360 이므로 보통 가로·세로 도로가 하나씩 보인다 */
const PX = 540;
const PY = 410;
const WALK = 11;
const CORNER = 12;

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export class StreetScene extends Scene {
  constructor(seed: number, private readonly style: StreetStyle) {
    super(seed, style.ambience, style.night);
  }

  private jitter(k: number, salt: number): number {
    return rand3(k, salt, this.seed) - 0.5;
  }
  /** 세로 도로 k 의 중심 x. 0번 도로는 출발 지점 가까이(좌우 어느 쪽이든) 두어 첫 화면에 길이 보이게 한다 */
  roadX(k: number): number {
    const j = this.jitter(k, 101);
    return Math.round(k * PX + (k === 0 ? Math.sign(j) * 60 + j * 190 : j * 210));
  }
  roadY(k: number): number {
    return Math.round(k * PY + this.jitter(k, 102) * (k === 0 ? 180 : 150));
  }
  /** 도로 반폭: 큰길·골목 */
  halfX(k: number): number {
    return k === 0 || rand3(k, 103, this.seed) < 0.45 ? 40 : 27;
  }
  halfY(k: number): number {
    return k === 0 || rand3(k, 104, this.seed) < 0.45 ? 40 : 27;
  }
  /** 세로 도로 k 의 j 구간(가로 도로 j ~ j+1 사이)이 있는가 */
  hasX(k: number, j: number): boolean {
    return k === 0 || rand3(k, j, this.seed ^ 0x31) < 0.8;
  }
  hasY(k: number, i: number): boolean {
    return k === 0 || rand3(k, i, this.seed ^ 0x47) < 0.8;
  }
  lot(i: number, j: number): Lot {
    const raw = (a: number, b: number): number => hash3(a, b, this.seed ^ 0x5d) % this.style.lots.length;
    const lots = this.style.lots;
    let n = raw(i, j);
    // 이웃 구획과 쓰임새가 겹치지 않게 넘긴다
    for (let t = 0; t < lots.length && (lots[n] === lots[raw(i - 1, j)] || lots[n] === lots[raw(i, j - 1)]); t++) n = (n + 1) % lots.length;
    return lots[n];
  }
  /** 구획 안쪽 (보도 안) */
  block(i: number, j: number): Rect {
    return {
      x0: this.roadX(i) + this.halfX(i) + WALK,
      x1: this.roadX(i + 1) - this.halfX(i + 1) - WALK,
      y0: this.roadY(j) + this.halfY(j) + WALK,
      y1: this.roadY(j + 1) - this.halfY(j + 1) - WALK,
    };
  }

  private indexX(x: number): number {
    let i = Math.floor(x / PX) + 1;
    while (this.roadX(i) > x) i--;
    return i;
  }
  private indexY(y: number): number {
    let j = Math.floor(y / PY) + 1;
    while (this.roadY(j) > y) j--;
    return j;
  }

  protected cellsIn(x0: number, y0: number, x1: number, y1: number): [number, number][] {
    const out: [number, number][] = [];
    for (let j = this.indexY(y0); j <= this.indexY(y1); j++) for (let i = this.indexX(x0); i <= this.indexX(x1); i++) out.push([i, j]);
    return out;
  }

  protected ground(b: PixelBuf): void {
    const s = this.style;
    const seed = this.seed;
    const n = b.size;
    // 열마다: 속한 칸, 가까운 도로, 도로 중심까지 거리
    const col = Array.from({ length: n }, (_, k) => {
      const x = b.x0 + k;
      const cell = this.indexX(x);
      const near = x - this.roadX(cell) < this.roadX(cell + 1) - x ? cell : cell + 1;
      return { cell, near, d: x - this.roadX(near), h: this.halfX(near) };
    });
    // 0·1 흙 얼룩, 2 깨진 보도, 3 노면 얼룩, 4 닳은 도색
    const f = [b.noise(0, 38, seed ^ 0x13), b.noise(1, 11, seed ^ 0x29), b.noise(2, 26, seed ^ 0x77), b.noise(3, 44, seed ^ 0x41), b.noise(4, 9, seed ^ 0x67)];
    for (let row = 0; row < n; row++) {
      const y = b.y0 + row;
      const cj = this.indexY(y);
      const nj = y - this.roadY(cj) < this.roadY(cj + 1) - y ? cj : cj + 1;
      const dy = y - this.roadY(nj);
      const hy = this.halfY(nj);
      const ay = Math.abs(dy);
      let cache: { key: number; vx: boolean; hl: boolean; soil: Tones } | null = null;
      for (let k = 0; k < n; k++) {
        const c = col[k];
        const x = b.x0 + k;
        const o = row * n + k;
        const key = c.cell * 4 + (c.near - c.cell);
        if (!cache || cache.key !== key) {
          cache = { key, vx: this.hasX(c.near, cj), hl: this.hasY(nj, c.cell), soil: s[LOT_SOIL[this.lot(c.cell, cj)]] };
        }
        const ax = Math.abs(c.d);
        const onX = cache.vx && ax < c.h;
        const onY = cache.hl && ay < hy;
        const grain = rand3(x, y, 0x9b);
        let color: number;
        // 모퉁이를 둥글게: 두 도로가 만나는 바깥 모서리
        const cx = ax - c.h;
        const cy = ay - hy;
        const corner = cache.vx && cache.hl && cx >= 0 && cy >= 0 && cx < CORNER && cy < CORNER;
        const cd = corner ? Math.hypot(CORNER - cx, CORNER - cy) - CORNER : 0;
        if (onX || onY || cd > 0) {
          color = this.road(x, y, c.d, dy, c.h, hy, onX, onY, cache.vx, cache.hl, grain, f[3][o], f[4][o]);
        } else {
          const gap = Math.min(cache.vx ? cx : 999, cache.hl ? cy : 999);
          const edge = corner ? -cd : gap;
          const broken = f[2][o] > 0.79;
          if (edge < 2 && !broken) color = edge < 1 ? tint(s.curb, 0.74) : s.curb;
          else if (gap < WALK && !broken) {
            const joint = mod(cache.vx && cx < WALK && cx <= cy ? y : x, 13) === 0 || gap > WALK - 1;
            color = joint ? s.walk[0] : grain > 0.92 ? s.walk[2] : s.walk[1];
          } else {
            const soil = gap < WALK ? s.dirt : cache.soil;
            color = this.soil(x, y, soil, grain, f[0][o] * 0.65 + f[1][o] * 0.35);
          }
        }
        b.px(x, y, color);
      }
    }
  }

  /** 세 단계 색을 큰 얼룩으로 섞는다. 경계만 알갱이로 흩뜨린다 */
  private soil(x: number, y: number, t: Tones, grain: number, blot: number): number {
    const v = blot + (grain - 0.5) * 0.14;
    if (t === this.style.grass) {
      if (v > 0.69) return this.style.dirt[1];
      // 풀포기: 짧은 세로 획
      if (rand3(x, y >> 1, 0x61) > 0.955) return tint(t[2], 1.16);
    }
    return v < 0.4 ? t[0] : v < 0.6 ? t[1] : t[2];
  }

  private road(x: number, y: number, dx: number, dy: number, hx: number, hy: number, onX: boolean, onY: boolean, vx: boolean, hl: boolean, grain: number, blot: number, worn: number): number {
    const s = this.style;
    const v = blot + (grain - 0.5) * 0.16;
    let base = v < 0.36 ? s.asphalt[0] : v < 0.68 ? s.asphalt[1] : s.asphalt[2];
    if (grain > 0.985) base = tint(base, 1.3);
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const cross = vx && hl;
    // 가장자리는 흙먼지로 어둡다
    const edge = onX && onY ? 99 : onX ? hx - ax : onY ? hy - ay : 99;
    if (edge < 4) base = tint(base, 0.86);
    if (worn > 0.66) return base; // 닳아 없어진 도색
    if (cross && ax < hx + 26 && ay < hy + 26) {
      // 횡단보도: 교차로에서 도로 하나씩
      const toY = ay - hy;
      const toX = ax - hx;
      if (onX && toY > 7 && toY < 18 && edge > 3) return mod(dx, 9) < 5 ? tint(s.line, 0.92) : base;
      if (onY && toX > 7 && toX < 18 && edge > 3) return mod(dy, 9) < 5 ? tint(s.line, 0.92) : base;
      return base;
    }
    const along = onX ? y : x;
    const off = onX ? ax : ay;
    const half = onX ? hx : hy;
    if (half > 30) {
      if (off < 3 && off >= 1) return s.line; // 큰길: 두 줄 중앙선
      if (off > half - 7 && off < half - 5) return tint(s.line, 0.8);
    } else if (off < 1 && mod(along, 26) < 13) return tint(s.line, 0.85);
    return base;
  }

  // ─── 배치 ───

  protected populate(i: number, j: number): Feature[] {
    const out: Feature[] = [];
    const rnd = new Rand(hash3(i, j, this.seed ^ 0x3c1));
    this.roadside(i, j, rnd, out);
    const r = this.block(i, j);
    // 옆 도로가 끊긴 구획은 경계에 낮은 담을 둔다
    if (!this.hasX(i + 1, j)) {
      const x = this.roadX(i + 1);
      out.push(wallRun(x, r.y0 + 8, x, r.y1 - 8, rnd.seed(), this.style.wall));
    }
    if (!this.hasY(j + 1, i)) {
      const y = this.roadY(j + 1);
      out.push(wallRun(r.x0 + 8, y, r.x1 - 8, y, rnd.seed(), this.style.wall));
    }
    const lot = this.lot(i, j);
    this.fill(lot, r, rnd, out);
    this.litter(LOT_SOIL[lot], r, rnd, out);
    return out;
  }

  /** 도로 위·보도: 가로등 줄, 노면 파손, 그리고 구간마다 많아야 한 장면(사고·검문소·버려진 차량 줄) */
  private roadside(i: number, j: number, rnd: Rand, out: Feature[]): void {
    const s = this.style;
    const rx = this.roadX(i);
    const ry = this.roadY(j);
    const hx = this.halfX(i);
    const hy = this.halfY(j);
    const nx = this.roadX(i + 1) - this.halfX(i + 1);
    const ny = this.roadY(j + 1) - this.halfY(j + 1);
    const lampAt = (x: number, y: number, dir: number): void => {
      const roll = rnd.next();
      out.push(...lamp(x, y, dir, roll < s.lit ? 'on' : roll < s.lit + 0.2 ? 'fallen' : 'off', s.light, rnd.seed()));
    };
    const vertical = this.hasX(i, j);
    const horizontal = this.hasY(j, i);
    if (vertical) {
      let side = rnd.chance(0.5) ? 1 : -1;
      for (let y = ry + hy + 40; y < ny - 30; y += rnd.range(125, 165)) {
        lampAt(rx + side * (hx + 6), y, side > 0 ? Math.PI : 0);
        side = -side;
      }
      this.wear(rx, hx, ry + hy + 34, ny - 30, true, rnd, out);
      this.scene(rx, (ry + hy + ny) / 2 + rnd.range(-40, 40), hx, true, rnd, out, i === 0 && j === 0);
    }
    if (horizontal) {
      let side = rnd.chance(0.5) ? 1 : -1;
      for (let x = rx + hx + 50; x < nx - 34; x += rnd.range(135, 180)) {
        lampAt(x, ry + side * (hy + 6), side > 0 ? -Math.PI / 2 : Math.PI / 2);
        side = -side;
      }
      this.wear(ry, hy, rx + hx + 34, nx - 30, false, rnd, out);
      this.scene(ry, (rx + hx + nx) / 2 + rnd.range(-50, 50), hy, false, rnd, out, false);
    }
    if (vertical && horizontal) out.push(manhole(rx + rnd.int(-14, 14), ry + rnd.int(-14, 14)));
  }

  /** 도로 좌표 (가로지르는 위치 c + off, 진행 위치 t) → 월드 */
  private wear(c: number, half: number, t0: number, t1: number, vertical: boolean, rnd: Rand, out: Feature[]): void {
    const at = (off: number, t: number): [number, number] => (vertical ? [c + off, t] : [t, c + off]);
    const n = rnd.int(1, 3);
    for (let k = 0; k < n; k++) {
      const [x, y] = at(rnd.range(-half * 0.6, half * 0.6), rnd.range(t0, t1));
      const roll = rnd.next();
      if (roll < 0.35) out.push(crack(x, y, rnd.range(18, 40), rnd.seed()));
      else if (roll < 0.6) out.push(pothole(x, y, rnd.range(5, 11), rnd.seed()), crack(x, y, 20, rnd.seed()));
      else if (roll < 0.85) out.push(patch(x, y, rnd.int(18, 46), rnd.int(14, 34), this.style.asphalt[0]));
      else out.push(manhole(x, y));
    }
  }

  /** 빈 곳을 채우는 작은 묶음: 한자리에 몇 가지를 모아 두고, 묶음 사이는 비워 둔다 */
  private litter(soil: Soil, r: Rect, rnd: Rand, out: Feature[]): void {
    const s = this.style;
    const n = Math.round(((r.x1 - r.x0) * (r.y1 - r.y0)) / 26000);
    for (let k = 0; k < n; k++) {
      const x = rnd.range(r.x0 + 30, r.x1 - 30);
      const y = rnd.range(r.y0 + 26, r.y1 - 26);
      const near = (d: number): number => rnd.range(-d, d);
      if (soil === 'grass') {
        for (let t = rnd.int(2, 4); t > 0; t--) out.push(shrub(x + near(20), y + near(14), rnd.range(3, 8), rnd.seed()));
        if (rnd.chance(0.4)) out.push(stump(x + near(26), y + near(18), rnd.range(4, 7), rnd.seed()));
      } else if (soil === 'dirt') {
        out.push(rubble(x, y, rnd.range(16, 34), rnd.int(10, 24), rnd.seed(), [s.wall, s.dirt[2], PROP.concreteDark]));
        if (rnd.chance(0.5)) out.push(specks(x + near(30), y + near(20), 24, 26, rnd.seed(), [s.grass[2], s.grass[1]]));
        if (rnd.chance(0.4)) out.push(shrub(x + near(30), y + near(20), rnd.range(4, 8), rnd.seed()));
      } else {
        out.push(stain(x, y, rnd.range(18, 40), rnd.seed()));
        const roll = rnd.next();
        if (roll < 0.4) out.push(crack(x, y, rnd.range(24, 46), rnd.seed()), specks(x, y, 22, 18, rnd.seed(), [s.grass[2], tint(s.grass[2], 1.2)]));
        else if (roll < 0.7) out.push(specks(x, y, 26, 20, rnd.seed(), [s.walk[2], 0x4b4d49, s.walk[1]]), patch(x + near(20), y + near(14), rnd.int(20, 48), rnd.int(16, 36), s[soil][0]));
        else out.push(rubble(x, y, 20, 14, rnd.seed(), [s.wall, s.walk[2], PROP.metalDark]));
      }
    }
  }

  private scene(c: number, t: number, half: number, vertical: boolean, rnd: Rand, out: Feature[], checkpoint: boolean): void {
    const at = (off: number, d: number): [number, number] => (vertical ? [c + off, t + d] : [t + d, c + off]);
    const along = vertical ? Math.PI / 2 : 0;
    const roll = checkpoint ? 0 : rnd.next();
    if (roll < 0.07) {
      // 검문소: 엇갈린 방호벽, 모래주머니, 옆으로 세운 차, 초소 바닥
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const [x, y] = at(side * (half - 13 - k * 25 * (half > 30 ? 1 : 0.6)), side * 26 + rnd.range(-2, 2));
          out.push(barrier(x, y, along + Math.PI / 2 + rnd.range(-0.12, 0.12), true));
        }
      }
      const [bx, by] = at(-half + 14, -6);
      out.push(sandbags(bx, by, vertical ? -Math.PI / 2 : Math.PI, 15));
      const [sx, sy] = at(half + 24, 4);
      out.push(ruin(sx, sy, 32, 28, rnd.seed(), this.style.wall, this.style.floors), ...lamp(sx, sy + 20, along + Math.PI, 'on', this.style.light, 1));
      const [ax, ay] = at(half * 0.45, 62);
      out.push(arrow(ax, ay, vertical ? -Math.PI / 2 : Math.PI, this.style.line));
      const [vx, vy] = at(-half * 0.35, 74);
      out.push(car(vx, vy, along + rnd.range(-0.25, 0.25), rnd.seed()));
    } else if (roll < 0.28) {
      // 추돌 사고: 미끄러진 자국 끝에 차 두 대
      const [x, y] = at(rnd.range(-half * 0.3, half * 0.3), 0);
      const a = along + rnd.range(-0.5, 0.5);
      const burned = rnd.chance(0.45);
      out.push(skid(x - Math.cos(a) * 52, y - Math.sin(a) * 52, a, 46, rnd.range(-1, 1)));
      out.push(car(x, y, a + rnd.range(0.4, 0.9), rnd.seed(), burned), car(x + Math.cos(a) * 34, y + Math.sin(a) * 30, a - rnd.range(0.3, 1), rnd.seed()));
      out.push(rubble(x + 12, y + 8, 24, 16, rnd.seed(), [0x46525a, PROP.metal, PROP.metalDark]));
      if (burned) out.push(...fire(x + 16, y - 6, 44, rnd.seed()));
    } else if (roll < 0.46) {
      // 피난 행렬: 한 차선에 멈춘 차들
      const lane = (rnd.chance(0.5) ? 1 : -1) * half * 0.48;
      const n = rnd.int(2, 4);
      for (let k = 0; k < n; k++) {
        const [x, y] = at(lane + rnd.range(-4, 4), (k - n / 2) * 54 + rnd.range(-6, 6));
        out.push(car(x, y, along + rnd.range(-0.12, 0.12) + (k === n - 1 ? 0.4 : 0), rnd.seed()));
      }
    } else if (roll < 0.58) {
      const [x, y] = at(rnd.range(-half * 0.4, half * 0.4), 0);
      out.push(crater(x, y, rnd.range(18, 30), rnd.seed(), this.style.dirt[1]), rubble(x, y, 46, 22, rnd.seed(), [this.style.asphalt[2], this.style.walk[1], this.style.dirt[2]]));
    }
  }

  private fill(lot: Lot, r: Rect, rnd: Rand, out: Feature[]): void {
    const s = this.style;
    const w = r.x1 - r.x0;
    const h = r.y1 - r.y0;
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    const debris = [s.wall, tint(s.wall, 0.75), s.floors[0], PROP.concreteDark];
    const inX = (m: number): number => rnd.range(r.x0 + m, r.x1 - m);
    const inY = (m: number): number => rnd.range(r.y0 + m, r.y1 - m);
    const shrubs = (n: number, x: number, y: number, spread: number): void => {
      for (let k = 0; k < n; k++) out.push(shrub(x + rnd.range(-spread, spread), y + rnd.range(-spread, spread) * 0.7, rnd.range(4, 9), rnd.seed()));
    };
    switch (lot) {
      case 'homes': {
        // 도로를 바라보는 집 두 줄, 사이에 마당
        const n = Math.max(2, Math.floor(w / 130));
        for (let k = 0; k < n; k++) {
          const hx = r.x0 + (w * (k + 0.5)) / n + rnd.range(-8, 8);
          for (const row of h > 210 ? [0, 1] : [0]) {
            const hw = rnd.int(66, 88);
            const hh = rnd.int(48, 62);
            const hy = row === 0 ? r.y0 + 20 + hh / 2 : r.y1 - 20 - hh / 2;
            if (rnd.chance(0.14)) {
              out.push(scorch(hx, hy, 44, rnd.seed()), rubble(hx, hy, 34, 40, rnd.seed(), debris));
              continue;
            }
            out.push(patch(hx + hw * 0.28, row === 0 ? r.y0 + 10 : r.y1 - 10, 16, 21, s.walk[1])); // 현관 앞 포장
            out.push(...litRuin(hx, hy, hw, hh, rnd.seed(), s.wall, s.floors, s.light), rubble(hx + rnd.range(-20, 20), hy + rnd.range(-12, 12), 20, 14, rnd.seed(), debris));
          }
          if (k > 0) out.push(fence(r.x0 + (w * k) / n, r.y0 + 6, r.x0 + (w * k) / n, r.y1 - 6, rnd.seed(), PROP.wood));
        }
        if (rnd.chance(0.55)) out.push(basin(cx + rnd.range(-50, 50), cy, 52, 26, rnd.seed(), s.walk[2], 0x2b3d42));
        shrubs(5, cx, cy, w * 0.3);
        break;
      }
      case 'court':
        out.push(court(cx, cy - 6, rnd.seed(), 0x3a332b, s.line), fence(cx - 100, cy - 66, cx + 100, cy - 66, rnd.seed()), fence(cx - 100, cy - 66, cx - 100, cy + 54, rnd.seed()));
        shrubs(6, r.x1 - 40, r.y1 - 34, 26);
        if (w > 330) out.push(basin(r.x0 + 44, r.y1 - 40, 48, 34, rnd.seed(), PROP.wood, PROP.sandDark));
        break;
      case 'parking': {
        // 주차 구획선과 띄엄띄엄 남은 차
        const rows = Math.max(1, Math.floor((h - 50) / 110));
        for (let a = 0; a < rows; a++) {
          const y = r.y0 + 44 + a * 110;
          const n = Math.floor((w - 60) / 27);
          const x0 = cx - (n * 27) / 2;
          out.push({ kind: 'stalls', x: cx, y, r: (n * 27) / 2 + 30, z: 0, draw: (b) => b.stamp(cx, y, 0, (n * 27) / 2 + 1, 24, (u, v) => ((mod(Math.floor(u + (n * 27) / 2), 27) < 1.5 || v < -22.5) && vnoise((u + 900) / 9, (v + 900) / 9, 31 + a) < 0.62 ? tint(s.line, 0.8) : SKIP)) });
          for (let k = 0; k < n; k++) if (vnoise(k / 2.2, a, this.seed ^ hash3(Math.round(cx), Math.round(cy), 3)) > 0.62) out.push(car(x0 + k * 27 + 14, y + rnd.range(-2, 3), Math.PI / 2 + rnd.range(-0.07, 0.07), rnd.seed(), rnd.chance(0.1)));
          out.push(arrow(cx + rnd.range(-60, 60), y + 46, rnd.chance(0.5) ? 0 : Math.PI, s.line));
        }
        out.push(crack(inX(50), inY(40), 44, rnd.seed()));
        break;
      }
      case 'park':
      case 'plaza': {
        const big = Math.min(w, h) * 0.4;
        out.push(plaza(cx, cy, Math.min(78, big), rnd.seed(), s.walk[1], s.walk[0]));
        for (let k = 0; k < 4; k++) shrubs(4, k & 1 ? r.x1 - 42 : r.x0 + 42, k & 2 ? r.y1 - 32 : r.y0 + 32, 20);
        if (rnd.chance(0.5)) out.push(sandbags(cx + 40, cy + 20, 0.6, 17), sandbags(cx - 34, cy - 22, 3.6, 17));
        break;
      }
      case 'station': {
        // 주유소: 내려앉은 차양, 주유대, 그을음
        const a = rnd.range(-0.09, 0.09);
        out.push(slab(cx - 30, cy + 8, 124, 66, a, rnd.seed(), 0x3f4548, 0x5c4a34));
        for (const k of [-1, 1]) out.push(barrier(cx - 30 + k * 34, cy + 62, 0, false));
        out.push(...litRuin(Math.min(r.x1 - 48, cx + 104), r.y0 + 46, 84, 56, rnd.seed(), s.wall, s.floors, s.light));
        out.push(car(cx - 74, cy + 74, 0.2, rnd.seed(), true), scorch(cx - 40, cy + 60, 52, rnd.seed()), ...fire(cx - 52, cy + 62, 50, rnd.seed()));
        break;
      }
      case 'vacant': {
        const x = cx + rnd.range(-40, 40);
        const y = cy + rnd.range(-20, 20);
        out.push(crater(x, y, rnd.range(40, 56), rnd.seed(), s.dirt[1]), rubble(x, y, 86, 50, rnd.seed(), debris));
        out.push(crater(inX(40), inY(34), 18, rnd.seed(), s.dirt[1]));
        out.push(wallRun(r.x0 + 6, r.y0 + 5, r.x1 - 40, r.y0 + 5, rnd.seed(), s.wall));
        shrubs(5, inX(50), inY(40), 26);
        break;
      }
      case 'site': {
        // 공사 터: 기초만 있는 건물, 자재, 철망
        out.push(basin(cx, cy, Math.min(210, w - 70), Math.min(130, h - 60), rnd.seed(), PROP.concrete, s.dirt[1]));
        for (let k = -2; k <= 2; k++) out.push(barrier(cx + k * 34, cy + rnd.range(-30, 30), rnd.range(0, 3), false));
        out.push(fence(r.x0 + 6, r.y0 + 6, r.x1 - 6, r.y0 + 6, rnd.seed()), fence(r.x0 + 6, r.y1 - 6, r.x1 - 6, r.y1 - 6, rnd.seed()));
        break;
      }
      case 'flats': {
        // 공동주택 바닥 평면과 안뜰
        const bw = Math.min(150, w * 0.42);
        const bh = Math.min(200, h - 34);
        out.push(...litRuin(r.x0 + 14 + bw / 2, cy, bw, bh, rnd.seed(), s.wall, s.floors, s.light), ...litRuin(r.x1 - 14 - bw / 2, cy - 14, bw, bh - 28, rnd.seed(), s.wall, s.floors, s.light));
        for (let k = 0; k < 3; k++) out.push(rubble(inX(40), inY(30), 34, 34, rnd.seed(), debris));
        shrubs(5, cx, cy, 22);
        if (rnd.chance(0.5)) out.push(...fire(cx, r.y1 - 26, 50, rnd.seed()));
        break;
      }
      case 'market': {
        // 시장: 내려앉은 천막 줄
        const colors = [0x4a3b35, 0x35424a, 0x47432f, 0x3c4438];
        for (let y = r.y0 + 32; y < r.y1 - 22; y += 58) {
          for (let x = r.x0 + 40; x < r.x1 - 30; x += rnd.range(62, 92)) {
            if (rnd.chance(0.75)) out.push(slab(x, y + rnd.range(-5, 5), rnd.int(38, 54), 28, rnd.range(-0.16, 0.16), rnd.seed(), rnd.pick(colors), 0x5a5646));
            else out.push(rubble(x, y, 18, 14, rnd.seed(), [PROP.wood, PROP.woodDark, PROP.sand]));
          }
        }
        break;
      }
      case 'yard': {
        // 적치장: 칠한 구역 선, 찌그러져 눕힌 화물 상자
        const colors = [0x4b392f, 0x34434b, 0x47452f, 0x3b423f];
        for (let y = r.y0 + 36; y < r.y1 - 26; y += 62) {
          const n = rnd.int(2, 4);
          const x0 = rnd.range(r.x0 + 54, Math.max(r.x0 + 55, r.x1 - 60 - n * 30));
          for (let k = 0; k < n; k++) out.push(slab(x0 + k * rnd.range(76, 88), y + rnd.range(-6, 6), 74, 28, rnd.range(-0.06, 0.06) + (rnd.chance(0.2) ? 0.5 : 0), rnd.seed(), rnd.pick(colors)));
        }
        out.push(arrow(cx, cy, 0, s.line), scorch(inX(50), inY(40), 36, rnd.seed(), 0.6));
        break;
      }
      case 'tanks': {
        const R = Math.min(60, h * 0.25);
        out.push(tankBase(cx - R - 26, cy - 10, R, rnd.seed()), tankBase(cx + R + 10, cy + 16, R * 0.86, rnd.seed()), tankBase(cx + 6, cy - R - 26, R * 0.45, rnd.seed()));
        out.push(scorch(cx - R, cy + R * 0.7, 54, rnd.seed()), ...fire(cx - R * 0.6, cy + R * 0.7, 54, rnd.seed()));
        out.push(wallRun(r.x0 + 6, r.y1 - 6, r.x1 - 6, r.y1 - 6, rnd.seed(), PROP.concrete));
        break;
      }
      case 'depot':
        out.push(...litRuin(cx, cy - 10, Math.min(280, w - 44), Math.min(150, h - 62), rnd.seed(), PROP.metal, [0x33383b, 0x383b3a, 0x303437], s.light));
        out.push(slab(cx + 40, cy, 110, 58, 0.12, rnd.seed(), 0x3d4447), rubble(cx - 40, cy, 52, 40, rnd.seed(), [PROP.metal, PROP.rust, PROP.concrete]));
        for (let k = 0; k < 3; k++) out.push(barrier(r.x0 + 50 + k * 60, r.y1 - 14, 0, true));
        break;
      case 'rail':
        for (let k = 0; k < 3; k++) {
          const y = r.y0 + (h * (k + 0.7)) / 3.3;
          out.push({ kind: 'rail', x: cx, y, r: w / 2, z: 0, draw: (b) => b.stamp(cx, y, 0, w / 2 - 4, 13, (u, v) => (Math.abs(Math.abs(v) - 7) < 1 ? 0x5a5f61 : Math.abs(v) < 11 && mod(u, 12) < 5 ? (rand3(Math.floor(u / 12), k, 7) > 0.9 ? SKIP : PROP.woodDark) : rand3(Math.floor(u), Math.floor(v), 5) > 0.8 ? 0x3c3a37 : SKIP)) });
          if (k !== 1) out.push(slab(cx + rnd.range(-w / 4, w / 4), y, 92, 27, rnd.range(-0.04, 0.04), rnd.seed(), rnd.pick([0x4a382e, 0x39454a])));
        }
        break;
      case 'lab':
        out.push(...litRuin(cx, cy, Math.min(230, w - 60), Math.min(140, h - 60), rnd.seed(), 0x50575b, [0x343b40, 0x3a4043, 0x2f373b], s.light));
        out.push(patch(cx, r.y1 - 12, 26, 30, s.walk[1]), rubble(cx, cy, 60, 34, rnd.seed(), [0x50575b, PROP.glass, 0x46525a]));
        shrubs(4, r.x0 + 26, r.y1 - 26, 14);
        shrubs(4, r.x1 - 26, r.y1 - 26, 14);
        break;
      case 'pad':
        out.push(helipad(cx, cy, rnd.seed(), s.asphalt[1], s.line));
        for (const k of [-1, 1]) for (const q of [-1, 1]) out.push(barrier(cx + k * 84, cy + q * 58, (k * q * Math.PI) / 4, true));
        break;
      case 'solar':
        for (let y = r.y0 + 34; y < r.y1 - 22; y += 44) for (let x = r.x0 + 52; x < r.x1 - 44; x += 82) if (!rnd.chance(0.2)) out.push(slab(x, y, 72, 24, rnd.chance(0.15) ? 0.3 : 0, rnd.seed(), 0x27333f, 0x3a4853));
        break;
    }
  }
}
