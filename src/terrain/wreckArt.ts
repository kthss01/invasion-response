// 땅에 떨어진 비행체의 그림 (19 문서 12절, 결정 120): 추락 현장의 부서진 선체와 잔해 지대의 큰 토막.
// 등급별 윤곽(ufoShapes.ts)을 화면 방향 그대로 한 번 구워 두고 구획마다 찍는다. 위쪽 모서리가 밝고 아래가 어두워 높이가 읽힌다.
import { PIXEL } from '../content/visuals';
import type { UfoClass } from '../squad/contract';
import { clamp01, mod, Rand, rand3, vnoise } from './noise';
import { SKIP } from './pixelBuf';
import { fire, scorch, tint } from './props';
import type { Feature, Solid } from './scene';
import { UFO_PAINT, type UfoPaint } from './ufoPaint';
import { SHIPS, type ChunkDef, type ShipPart } from './ufoShapes';
import { HULL_SIZE, type WreckSite } from './wreck';

/** 밀려 올라온 흙과 탄 흙 (어두운 면, 바탕, 밝은 면) */
const SOIL = { dirt: [0x241e18, 0x352c22, 0x4b3f30], ash: [0x161514, 0x211f1c, 0x302b25] } as const;
/** 그을린 골조와 갈라진 틈 */
const CHAR = 0x15151b;
const VOID = 0x0d0d13;
const EMBER = 0x6e3a1e;

/** 구운 그림에서 픽셀이 무엇인지 */
const Px = { none: 0, shell: 1, rim: 2, frame: 3, deck: 4, crack: 5, soil: 6, core: 7, light: 8 } as const;

/** 채도를 t 만큼 뺀다 */
function mute(c: number, t: number): number {
  const l = Math.round((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11);
  return mix(c, (l << 16) | (l << 8) | l, t);
}

export function mix(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** 적 탄을 막는 선체 몸통: 몸을 막는 타원(simulation/wreckBlock.ts)을 회전 사각형 셋으로 어림한다 (아트 픽셀) */
export function hullSolids(x: number, y: number, a: number, b: number, angle: number): Solid[] {
  return ([[1.2, 1.9 * 0.82], [1.7, 1.02], [1.94, 0.46]] as const).map(([w, h]) => ({ kind: 'hull', x, y, w: a * w, h: b * h, angle }));
}

interface BakeOpts {
  cls: UfoClass;
  /** 선체 1 단위의 크기 (아트 픽셀): 옆, 앞뒤 */
  kx: number;
  ky: number;
  /** 그림 한가운데에 오는 선체 좌표 */
  ox: number;
  oy: number;
  /** 그림의 반 변 (아트 픽셀) */
  half: number;
  /** 코가 향하는 화면 방향 */
  ang: number;
  seed: number;
  keep?: (p: ShipPart) => boolean;
  /** 끊긴 자리: 양수면 남는 쪽 (아트 픽셀 거리) */
  cut: (u: number, v: number) => number;
  /** 끊긴 자리 너머로 골조가 남는 깊이 */
  frame: number;
  /** 이 진행 좌표보다 앞은 흙에 묻힌다 */
  bury: number;
  /** 선체 타원: 빈 곳을 흙더미와 부서진 판으로 메운다 */
  mound?: { a: number; b: number };
  wounds: number;
  cracks: number;
}

interface Baked {
  half: number;
  n: number;
  color: Int32Array;
  /** 그림자를 드리우는 높은 자리 */
  tall: Uint8Array;
}

/** 선체나 토막을 화면 방향 그대로 굽는다 */
function bake(o: BakeOpts): Baked {
  const { half, seed, kx, ky } = o;
  const n = half * 2 + 1;
  const ship = SHIPS[o.cls];
  const P = UFO_PAINT[o.cls];
  const parts = o.keep ? ship.parts.filter(o.keep) : ship.parts;
  const cos = Math.cos(o.ang);
  const sin = Math.sin(o.ang);
  const kind = new Uint8Array(n * n);
  const part = new Int16Array(n * n).fill(-1);
  const partAt = (u: number, v: number): number => {
    const x = v / kx + o.ox;
    const y = u / ky + o.oy;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1 && p.has(x, y)) return i;
    }
    return -1;
  };

  // 뚫린 자리: 껍질 위에서만 고른다
  const rnd = new Rand(seed ^ 0x6b1);
  const wounds: [number, number, number, number, number][] = [];
  const reach = o.mound ? [o.mound.a * 0.7, o.mound.b * 0.7] : [half * 0.6, half * 0.6];
  for (let t = 0; t < 60 && wounds.length < o.wounds; t++) {
    const u = rnd.range(-reach[0], reach[0]);
    const v = rnd.range(-reach[1], reach[1]);
    const r = rnd.range(0.1, 0.17) * (o.mound ? o.mound.b : half) + 4;
    if (partAt(u, v) < 0 || o.cut(u, v) < r * 0.6 || u > o.bury - r) continue;
    if (wounds.some(([wu, wv, wr]) => Math.hypot(u - wu, v - wv) < (r + wr) * 1.1)) continue;
    const tilt = rnd.range(0, Math.PI);
    wounds.push([u, v, r, Math.cos(tilt), Math.sin(tilt)]);
  }
  // 갈라진 금: 선체를 가로지르는 굽은 선
  const cracks: [number, number, number, number][] = [];
  for (let i = 0; i < o.cracks; i++) {
    const a = Math.PI / 2 + rnd.range(-0.7, 0.7);
    cracks.push([Math.cos(a), Math.sin(a), rnd.range(-0.55, 0.45) * (o.mound ? o.mound.a : half), rnd.seed()]);
  }

  for (let iy = 0; iy < n; iy++) {
    const dy = iy - half;
    for (let ix = 0; ix < n; ix++) {
      const dx = ix - half;
      if (dx * dx + dy * dy > half * half) continue;
      const u = dx * cos + dy * sin;
      const v = dy * cos - dx * sin;
      const i = iy * n + ix;
      const p = partAt(u, v);
      const buried = u > o.bury + (vnoise(v / 7 + 31, u / 19, seed ^ 0x21) - 0.5) * 18;
      if (p >= 0 && !buried) {
        const c = o.cut(u, v);
        if (c < 0) {
          // 끊긴 뒤쪽: 갈비뼈와 등뼈만 드문드문 남는다
          const thin = rand3(Math.floor(u / 7), Math.floor(v / 11), seed ^ 0x4d) - (-c / o.frame) * 0.8;
          if (c > -o.frame && thin > 0.12 && (mod(Math.floor(u), 7) < 2 || mod(Math.floor(v), 15) < 2)) {
            kind[i] = Px.frame;
            part[i] = p;
          }
        } else {
          part[i] = p;
          kind[i] = Px.shell;
          for (const [wu, wv, wr, wc, ws] of wounds) {
            const pu = (u - wu) * wc + (v - wv) * ws;
            const pv = (v - wv) * wc - (u - wu) * ws;
            const d = Math.hypot(pu * 0.72, pv * 1.5) / (wr * (0.5 + 1.0 * vnoise((u + 200) / 10, (v + 200) / 10, seed ^ 0x35)));
            if (d < 1) kind[i] = Px.deck;
          }
          for (const [cu, cv, at, cs] of cracks) {
            const s = u * cu + v * cv;
            const w = v * cu - u * cv;
            const off = s - at - (vnoise(w / 21 + 5, 0.5, cs) - 0.5) * 46 - (vnoise(w / 5, 3.5, cs) - 0.5) * 7;
            if (Math.abs(off) < 0.9 + 1.3 * vnoise(w / 15, 9.5, cs)) kind[i] = Px.crack;
          }
        }
      }
      if (kind[i] === Px.none) {
        if (o.mound) {
          const q = Math.hypot(u / o.mound.a, v / o.mound.b) + (vnoise((u + 300) / 9, (v + 300) / 9, seed ^ 0x17) - 0.5) * 0.09;
          if (q < (u > o.mound.a * 0.3 ? 1.05 : 1)) kind[i] = Px.soil;
        } else if (p >= 0 && buried) kind[i] = Px.soil;
      }
    }
  }

  // 핵과 가장자리 불빛: 껍질이 남은 자리에만 찍는다
  const at = (x: number, y: number): [number, number] => {
    const u = (y - o.oy) * ky;
    const v = (x - o.ox) * kx;
    return [u * cos - v * sin + half, u * sin + v * cos + half];
  };
  const [cx, cy] = at(ship.core[0], ship.core[1]);
  const cr = Math.max(3, ship.core[2] * kx);
  const coreAt = new Float32Array(n * n).fill(9);
  for (let iy = Math.max(0, Math.floor(cy - cr)); iy <= Math.min(n - 1, Math.ceil(cy + cr)); iy++) {
    for (let ix = Math.max(0, Math.floor(cx - cr)); ix <= Math.min(n - 1, Math.ceil(cx + cr)); ix++) {
      const d = Math.hypot(ix - cx, iy - cy) / cr;
      if (d > 1 || (kind[iy * n + ix] !== Px.shell && kind[iy * n + ix] !== Px.deck)) continue;
      kind[iy * n + ix] = Px.core;
      coreAt[iy * n + ix] = d;
    }
  }
  for (const [lx, ly] of ship.lights) {
    const [px, py] = at(lx, ly);
    for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
      const ix = Math.round(px) + k;
      const iy = Math.round(py) + j;
      if (ix >= 0 && iy >= 0 && ix < n && iy < n && kind[iy * n + ix] === Px.shell) kind[iy * n + ix] = Px.light;
    }
  }

  const tall = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) tall[i] = kind[i] === Px.shell || kind[i] === Px.rim || kind[i] === Px.core || kind[i] === Px.light ? 2 : kind[i] === Px.frame ? 1 : 0;
  /** 높이: 껍질은 부분 높이, 골조는 낮게, 뚫린 속은 더 낮게 */
  const zAt = (ix: number, iy: number): number => {
    if (ix < 0 || iy < 0 || ix >= n || iy >= n) return -1;
    const k = kind[iy * n + ix];
    if (k === Px.shell || k === Px.rim || k === Px.light || k === Px.core) return parts[part[iy * n + ix]].z;
    return k === Px.frame ? 0.02 : k === Px.soil ? -0.1 : k === Px.none ? -1 : -0.3;
  };
  const MAT = { hull: mute(P.hull, 0.26), trim: mute(mix(P.trim, P.dark, 0.42), 0.24), pod: mute(mix(P.trim, P.hull, 0.5), 0.26), lit: mix(P.glow, P.dark, 0.72), frame: mix(P.dark, CHAR, 0.4) } as const;
  const LIGHT = mute(P.light, 0.3);
  const soilH = (u: number, v: number): number => {
    const m = o.mound;
    const q = m ? Math.hypot(u / m.a, v / m.b) : 0.8;
    // 가장자리에 둔덕이 서고, 코 앞쪽은 더 높이 밀려 올라왔다
    const ridge = Math.exp(-(((q - 0.9) / 0.09) ** 2)) * (0.5 + (m ? clamp01(u / m.a + 0.2) * 0.5 : 0));
    const heap = m ? clamp01((u - o.bury + 26) / 34) * 0.5 : 0;
    return vnoise(u / 15 + 40, v / 15 + 40, seed ^ 0x7) * 0.85 + vnoise(u / 5, v / 5, seed ^ 0x9) * 0.2 + ridge + heap + Math.min(0.2, Math.max(0, 1.06 - q)) * 3;
  };

  const color = new Int32Array(n * n).fill(SKIP);
  for (let iy = 0; iy < n; iy++) {
    const dy = iy - half;
    for (let ix = 0; ix < n; ix++) {
      const i = iy * n + ix;
      const k = kind[i];
      if (k === Px.none) continue;
      const dx = ix - half;
      const u = dx * cos + dy * sin;
      const v = dy * cos - dx * sin;
      const grain = rand3(ix, iy, seed ^ 0x5f);
      if (k === Px.soil) {
        const lit = soilH(u, v) - soilH(u + sin * 3.5, v + cos * 3.5);
        const c = o.cut(u, v);
        const m = o.mound;
        const tones = c < 6 || (m && u < -m.a * 0.25) ? SOIL.ash : SOIL.dirt;
        let col: number = lit + (grain - 0.5) * 0.04 > 0.04 ? tones[2] : lit < -0.045 ? tones[0] : tones[1];
        if (m) {
          // 흙더미에 섞인 부서진 판과 골조 토막
          const pl = vnoise(u / 12 + 90, v / 7 + 17, seed ^ 0x33);
          if (pl > 0.82) col = lit > 0.01 ? mix(MAT.hull, SOIL.ash[2], 0.45) : mix(P.dark, CHAR, 0.45);
          else if (u > m.a * 0.3 && tones === SOIL.dirt) col = tint(col, 1.12);
          // 선체 아래로 드리운 그림자
          if (ix >= 2 && iy >= 5 && tall[i - 5 * n - 2] === 2) col = tint(col, 0.6);
          else if (iy >= 2 && tall[i - 2 * n] === 2) col = tint(col, 0.7);
        }
        color[i] = col;
        continue;
      }
      if (k === Px.frame) {
        color[i] = grain < 0.035 ? EMBER : zAt(ix, iy - 1) < 0 ? mix(P.dark, CHAR, 0.2) : CHAR;
        continue;
      }
      if (k === Px.crack) {
        color[i] = grain < 0.05 ? mix(P.glow, VOID, 0.55) : VOID;
        continue;
      }
      if (k === Px.deck) {
        // 드러난 속: 갑판 바닥, 갈비뼈, 꺼져 가는 불빛
        const fu = Math.floor(u);
        const fv = Math.floor(v);
        const lamp = mod(fu, 9) === 4 && mod(fv, 9) === 4 ? rand3(Math.floor(u / 9), Math.floor(v / 9), seed ^ 0x71) : 0;
        if (zAt(ix, iy - 1) > 0 || zAt(ix, iy - 2) > 0) color[i] = VOID; // 위쪽 껍질 밑은 그늘
        else if (lamp > 0.62) color[i] = mix(P.glow, P.dark, lamp > 0.85 ? 0.3 : 0.6);
        else if (mod(fu + Math.floor(vnoise(v / 9, 0.5, seed) * 4), 7) === 0) color[i] = mix(P.dark, P.hull, 0.4);
        else color[i] = grain < 0.03 ? EMBER : mix(P.dark, VOID, vnoise(u / 6, v / 6, seed ^ 0x3) > 0.55 ? 0.75 : 0.45);
        continue;
      }
      if (k === Px.core) {
        const d = coreAt[i];
        color[i] = d < 0.4 ? mix(P.glow, P.dark, 0.2) : d < 0.7 ? mix(P.glow, P.dark, 0.6) : VOID;
        continue;
      }
      if (k === Px.light) {
        color[i] = rand3(Math.round(u / 3), Math.round(v / 3), seed ^ 0x1d) < 0.45 ? VOID : mix(P.glow, P.dark, 0.45);
        continue;
      }
      const p = parts[part[i]];
      const z = p.z;
      const up = zAt(ix, iy - 1);
      const down = zAt(ix, iy + 1);
      const c = o.cut(u, v);
      let f = 0.76 + 0.5 * z;
      if (p.width) {
        // 둥근 몸통: 화면 위쪽 옆구리가 밝다
        const t = clamp01(Math.abs(v / kx + o.ox) / Math.max(0.02, p.width(u / ky + o.oy))) * (v * cos < 0 ? -1 : 1);
        f *= t < -0.75 ? 0.94 : t < -0.2 ? 1.2 : t < 0.35 ? 1 : t < 0.7 ? 0.8 : 0.64;
      } else if (p.dome) {
        // 불룩한 주머니: 화면 위쪽이 밝다
        const nx = (v / kx + o.ox - p.dome[0]) / p.dome[2];
        const ny = (u / ky + o.oy - p.dome[1]) / p.dome[3];
        const t = ny * sin + nx * cos;
        f *= t < -0.5 ? 1.22 : t < 0.15 ? 1 : t < 0.55 ? 0.8 : 0.62;
      }
      let col: number = MAT[p.mat];
      const soot = vnoise(u / 13 + 7, v / 13, seed ^ 0x51) + clamp01(1 - c / 34) * 0.24;
      // 판 이음매
      if (mod(Math.floor(u) + part[i] * 5, p.width ? 9 : 13) === 0) f *= 0.76;
      else if (mod(Math.floor(v) + part[i] * 3, 23) === 0 && !p.width) f *= 0.84;
      if (soot > 0.7) col = mix(col, CHAR, 0.62);
      else if (soot > 0.58) f *= 0.78;
      if (up < z - 0.004) {
        col = mix(MAT[p.mat], LIGHT, p.mat === 'trim' ? 0.4 : 0.85);
        f = soot > 0.7 ? 0.8 : 1.1;
      } else if (zAt(ix, iy - 2) < z - 0.004) f *= 1.14;
      else if (up > z + 0.004 || zAt(ix, iy - 3) > z + 0.004) f *= 0.66; // 윗갑판의 그늘
      if (down < z - 0.004) {
        col = mix(P.dark, CHAR, 0.3);
        f = 1;
      }
      color[i] = tint(col, f);
    }
  }
  return { half, n, color, tall };
}

/** 구운 그림을 (x, y)에 찍는 지형물. 처음 그릴 때 한 번만 굽는다 */
function stampBaked(x: number, y: number, r: number, opts: () => BakeOpts): Feature['draw'] {
  let baked: Baked | null = null;
  return (buf) => {
    const g = (baked ??= bake(opts()));
    const at = (u: number, v: number): number => (Math.floor(v) + g.half) * g.n + Math.floor(u) + g.half;
    buf.shade(x + 2, y + 5, 0, r, r, (u, v) => (g.tall[at(u, v)] === 2 ? 0.56 : g.tall[at(u, v)] === 1 ? 0.8 : 1));
    buf.stamp(x, y, 0, r, r, (u, v) => g.color[at(u, v)]);
  };
}

/** 선체가 타원에 앉은 자리: 선체 좌표 → 진행·옆 좌표 (아트 픽셀) */
function hullFit(cls: UfoClass, a: number, b: number): { kx: number; ky: number; oy: number } {
  const f = SHIPS[cls].fit;
  const kx = b * f.side;
  const ky = kx * f.stretch;
  return { kx, ky, oy: f.front - (f.nose * a) / ky };
}

/** 추락 현장의 선체와 그 둘레 (아트 픽셀 좌표의 지형물 목록) */
export function crashedHull(site: WreckSite, seed: number): Feature[] {
  const k = PIXEL.wuPerPx;
  const x = Math.round(site.x / k);
  const y = Math.round(site.y / k);
  const a = site.a / k;
  const b = site.b / k;
  const cls = site.ufoClass;
  const P = UFO_PAINT[cls];
  const ship = SHIPS[cls];
  const { kx, ky, oy } = hullFit(cls, a, b);
  const fit = ship.fit;
  const half = Math.min(278, Math.ceil(Math.max(a * 1.12, b * 1.22)));
  const cos = Math.cos(site.heading);
  const sin = Math.sin(site.heading);
  const to = (u: number, v: number): [number, number] => [x + cos * u - sin * v, y + sin * u + cos * v];
  // 뒤쪽 한 귀퉁이가 부러져 나갔다: 끊긴 선은 옆으로 조금 기운다
  const lean = (rand3(11, 12, seed) < 0.5 ? -1 : 1) * (0.25 + rand3(13, 14, seed) * 0.3);
  const cu = Math.cos(lean);
  const cv = Math.sin(lean);
  const big = a > 150 ? 2 : a > 100 ? 1 : 0;
  const cutAt = a * fit.cut;
  const cut = (u: number, v: number): number => u * cu + v * cv + cutAt + (vnoise((v * cu - u * cv) / 11 + 60, 0.5, seed ^ 0x2b) - 0.5) * 26;
  const [gx, gy] = to((ship.core[1] - oy) * ky, ship.core[0] * kx);
  const [fx, fy] = to(-cu * cutAt * 0.96, -cv * cutAt * 0.96);
  const out: Feature[] = [
    scorch(x, y, Math.min(270, a * 1.3), seed, 0.6),
    {
      kind: 'hull', x, y, r: half, z: 1,
      glow: { kind: 'plant', x: gx, y: gy, r: 44 + big * 12, color: P.glow, phase: 1 },
      solids: () => hullSolids(x, y, a, b, site.heading),
      draw: stampBaked(x, y, half, () => ({
        cls, kx, ky, ox: 0, oy, half, ang: site.heading, seed, cut, frame: a * 0.5, bury: a * fit.bury, mound: { a, b }, wounds: 1 + big, cracks: 2 + big,
      })),
    },
    ...fire(fx, fy, 52, seed ^ 5),
  ];
  // 큰 선체는 옆구리에서도 탄다
  if (big) out.push(...fire(...to(-a * 0.12, b * 0.5 * (lean < 0 ? 1 : -1)), 40 + big * 4, seed ^ 9));
  return out;
}

/** 등급마다 떨어져 나오는 큰 토막의 가짓수 */
export const chunkKinds = (cls: UfoClass): number => SHIPS[cls].chunks.length;

/** 토막을 그릴 때 선체 1 단위의 크기 (아트 픽셀): 추락한 선체와 같은 축척 */
function chunkUnit(cls: UfoClass): number {
  const f = SHIPS[cls].fit;
  return (HULL_SIZE[cls].b / PIXEL.wuPerPx) * f.side * (1 + f.stretch) * 0.5;
}

/** 토막이 차지하는 반지름 (아트 픽셀) */
export function chunkRadius(cls: UfoClass, which: number): number {
  const def = SHIPS[cls].chunks[which % SHIPS[cls].chunks.length];
  return Math.min(200, Math.ceil(def.r * chunkUnit(cls)) + 2);
}

/**
 * 잔해 지대의 큰 토막: 등급의 윤곽 한 부분(날개, 고리 토막, 화물 주머니, 첨탑…)이 끊겨 떨어진 것.
 * 적 탄을 막지만(종류 hull 의 엄폐물) 몸은 지나간다. 지형물 종류는 chunk 다 (선체는 추락 현장에만 있다).
 */
export function hullChunk(cls: UfoClass, which: number, x: number, y: number, ang: number, seed: number): Feature {
  const def: ChunkDef = SHIPS[cls].chunks[which % SHIPS[cls].chunks.length];
  const unit = chunkUnit(cls);
  const half = chunkRadius(cls, which);
  x = Math.round(x);
  y = Math.round(y);
  const cut = (u: number, v: number): number => {
    if (!def.clip) return 99;
    return def.clip(v / unit + def.cx, u / unit + def.cy) * unit + (vnoise(u / 6 + 13, v / 6 + 7, seed ^ 0x2b) - 0.5) * 9;
  };
  return {
    kind: 'chunk', x, y, r: half, z: 2,
    solids: () => [{ kind: 'hull', x, y, w: def.solid[0] * unit * 0.85, h: def.solid[1] * unit * 0.85, angle: ang }],
    draw: stampBaked(x, y, half, () => ({
      cls, kx: unit, ky: unit, ox: def.cx, oy: def.cy, half, ang, seed, cut, frame: 0, bury: def.r * unit * 0.62,
      keep: (p) => def.tags.some((t) => p.tag.startsWith(t)), wounds: unit > 80 ? 1 : 0, cracks: 1,
    })),
  };
}

/** 등급 색으로 칠한 작은 조각의 색 (그늘, 바탕, 밝은 면) */
export const scrapTones = (P: UfoPaint): readonly [number, number, number] => [mix(P.dark, CHAR, 0.25), mix(P.hull, 0x3a3a4c, 0.3), mix(P.light, 0x515269, 0.35)];
