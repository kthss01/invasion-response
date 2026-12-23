// 소품과 지형물 그림. 모두 코드로 그리는 납작한 픽셀 그림이며 판정은 solids 로 낸 자리만 쓴다.
// 규칙: 유닛 스프라이트와 구별되게 검은 외곽선을 쓰지 않고, 그림자는 1~2px 로 짧게, 색은 어둡고 탁하게 둔다.
import { hash3, mod, rand3, Rand, vnoise } from './noise';
import { SKIP } from './pixelBuf';
import type { Feature, Solid } from './scene';

const TAU = Math.PI * 2;

/** 소품 색 (장소 공통, 저채도) */
export const PROP = {
  metal: 0x3f464c,
  metalLight: 0x565e64,
  metalDark: 0x2a3035,
  rust: 0x4a372c,
  rustDark: 0x34281f,
  char: 0x121315,
  glass: 0x1a2128,
  concrete: 0x4a4e50,
  concreteDark: 0x35393b,
  brick: 0x4a3a33,
  brickDark: 0x35292a,
  wood: 0x46392a,
  woodDark: 0x33291f,
  hazard: 0x7a662c,
  sand: 0x544b37,
  sandDark: 0x3f392b,
  foliage: 0x2f3f2c,
  foliageDark: 0x222e21,
  paint: 0x6d6f68,
  hull: 0x3a3a4c,
  hullLight: 0x515269,
  hullDark: 0x232331,
  lamp: 0xffd9a0,
  fire: 0xff9a4a,
  /** 정신 능력 계열의 보라 */
  plant: 0x8a7cff,
  /** 외계 체액의 연두. 적 탄보다 훨씬 어둡게만 쓴다 */
  bio: 0x8fd84a,
};

/** 차체 색: 바랜 도색 */
const CAR_COLORS = [0x4a4f54, 0x3a4753, 0x50463a, 0x43392f, 0x3c4a42, 0x55534c, 0x4b3634];

const mk = (kind: string, x: number, y: number, r: number, z: number, draw: Feature['draw'], glow?: Feature['glow']): Feature => ({ kind, x, y, r, z, draw, glow });

/** 직선 벽에서 실제로 남은 토막만 고른다. standing(u) 은 중심에서 u 떨어진 자리에 벽이 남았는지 */
function runs(cx: number, cy: number, ang: number, half: number, thick: number, standing: (u: number) => boolean): Solid[] {
  const out: Solid[] = [];
  let from = NaN;
  for (let u = -half; u <= half + 1; u++) {
    const on = u <= half && standing(u);
    if (on && Number.isNaN(from)) from = u;
    if (on || Number.isNaN(from)) continue;
    const len = u - from;
    const mid = from + len / 2;
    if (len >= 8) out.push({ kind: 'wall', x: cx + Math.cos(ang) * mid, y: cy + Math.sin(ang) * mid, w: len, h: thick, angle: ang });
    from = NaN;
  }
  return out;
}

/** 색 밝기 조절 */
export function tint(c: number, f: number): number {
  const k = (v: number): number => Math.max(0, Math.min(255, Math.round(v * f)));
  return (k(c >> 16) << 16) | (k((c >> 8) & 255) << 8) | k(c & 255);
}

// ─── 바닥 얼룩·표식 (z 0) ───

export function scorch(x: number, y: number, r: number, seed: number, dark = 0.45): Feature {
  return mk('scorch', x, y, r, 0, (b) =>
    b.shade(x, y, 0, r, r, (u, v) => {
      const d = Math.hypot(u, v * 1.15) / r + (vnoise((u + 900) / 6, (v + 900) / 6, seed) - 0.5) * 0.55;
      return d < 0.45 ? dark : d < 0.7 ? (dark + 1) / 2 : d < 0.85 ? 0.88 : 1;
    }),
  );
}

export function crack(x: number, y: number, len: number, seed: number, color = 0x14171a): Feature {
  return mk('crack', x, y, len, 0, (b) => {
    const rnd = new Rand(seed);
    const arms = 2 + (seed % 3);
    for (let a = 0; a < arms; a++) {
      let ang = (a / arms) * TAU + rnd.range(-0.5, 0.5);
      let px = x;
      let py = y;
      const n = (len * rnd.range(0.5, 0.95)) / 4;
      for (let i = 0; i < n; i++) {
        ang += rnd.range(-0.55, 0.55);
        const nx = px + Math.cos(ang) * 4;
        const ny = py + Math.sin(ang) * 4;
        b.line(px, py, nx, ny, color, i > n * 0.7 ? 0.5 : 0.85);
        px = nx;
        py = ny;
      }
    }
  });
}

export function pothole(x: number, y: number, r: number, seed: number): Feature {
  return mk('pothole', x, y, r + 2, 0, (b) =>
    b.stamp(x, y, 0, r + 2, r + 2, (u, v) => {
      const d = Math.hypot(u, v * 1.3) / r + (vnoise((u + 500) / 4, (v + 500) / 4, seed) - 0.5) * 0.6;
      if (d > 1) return SKIP;
      if (d > 0.8) return v < 0 ? 0x15181b : 0x343a3f;
      return rand3(Math.floor(u), Math.floor(v), seed) > 0.8 ? 0x3a3733 : 0x211f1d;
    }),
  );
}

/** 기름·물 얼룩 */
export function stain(x: number, y: number, r: number, seed: number, f = 0.78): Feature {
  return mk('stain', x, y, r, 0, (b) => b.shade(x, y, 0, r, r * 0.7, (u, v) => (Math.hypot(u, v / 0.7) / r + (vnoise((u + 400) / 7, (v + 400) / 7, seed) - 0.5) * 0.8 < 0.7 ? f : 1)));
}

/** 금이 간 틈으로 올라온 잡초·흩날린 종이 */
export function specks(x: number, y: number, r: number, n: number, seed: number, colors: readonly number[]): Feature {
  return mk('specks', x, y, r + 3, 0, (b) => {
    const rnd = new Rand(seed);
    for (let i = 0; i < n; i++) b.rect(Math.round(x + rnd.range(-r, r) * rnd.next()), Math.round(y + rnd.range(-r, r) * rnd.next()), rnd.int(1, 2), rnd.int(1, 2), rnd.pick(colors), 0.85);
  });
}

/** 덧씌운 아스팔트 */
export function patch(x: number, y: number, w: number, h: number, color: number): Feature {
  return mk('patch', x, y, Math.max(w, h), 0, (b) =>
    b.stamp(x, y, 0, w / 2, h / 2, (u, v) => (w / 2 - Math.abs(u) < 1 || h / 2 - Math.abs(v) < 1 ? tint(color, 0.78) : rand3(Math.floor(u + 99), Math.floor(v + 99), 5) > 0.9 ? tint(color, 1.12) : color)),
  );
}

export function skid(x: number, y: number, ang: number, len: number, bend: number): Feature {
  return mk('skid', x, y, len, 0, (b) =>
    b.shade(x, y, ang, len, 26, (u, v) => {
      const c = bend * (u / len) ** 2 * 18;
      const fade = Math.abs(u) > len * 0.75 && (Math.floor(u) & 1) === 0;
      return !fade && (Math.abs(v - c - 6) < 1.6 || Math.abs(v - c + 6) < 1.6) ? 0.66 : 1;
    }),
  );
}

export function manhole(x: number, y: number): Feature {
  return mk('manhole', x, y, 6, 0, (b) =>
    b.stamp(x, y, 0, 6, 6, (u, v) => {
      const d = Math.hypot(u, v);
      return d > 5.5 ? SKIP : d > 4.2 ? PROP.metalDark : (Math.floor(u) + Math.floor(v)) % 3 === 0 ? 0x23282c : 0x363c41;
    }),
  );
}

/** 바닥에 칠한 화살표 */
export function arrow(x: number, y: number, ang: number, color: number): Feature {
  return mk('arrow', x, y, 20, 0, (b) =>
    b.stamp(x, y, ang, 18, 8, (u, v) => (vnoise((u + x) / 5, (v + y) / 5, 11) > 0.7 ? SKIP : (u < 5 && Math.abs(v) < 2.5) || (u >= 5 && Math.abs(v) < (18 - u) * 0.62) ? color : SKIP), 0.75),
  );
}

/** 흩어진 파편 묶음 */
export function rubble(x: number, y: number, r: number, n: number, seed: number, colors: readonly number[]): Feature {
  return mk('rubble', x, y, r + 5, 2, (b) => {
    const rnd = new Rand(seed);
    for (let i = 0; i < n; i++) {
      const a = rnd.next() * TAU;
      const d = r * rnd.next() ** 1.4;
      const px = Math.round(x + Math.cos(a) * d);
      const py = Math.round(y + Math.sin(a) * d * 0.85);
      const w = rnd.int(1, d < r * 0.4 ? 5 : 3);
      const h = rnd.int(1, d < r * 0.4 ? 4 : 2);
      const c = rnd.pick(colors);
      b.rect(px, py + h, w + 1, 1, 0x101214, 0.55);
      b.rect(px, py, w, h, c);
      if (w > 1) b.rect(px, py, w, 1, tint(c, 1.22));
    }
  });
}

/** 구덩이: 가운데가 어둡고 가장자리에 흙이 밀려 올라온다 */
export function crater(x: number, y: number, r: number, seed: number, soil: number): Feature {
  const R = r * 1.7;
  return mk('crater', x, y, R, 1, (b) => {
    b.shade(x, y, 0, R, R, (u, v) => {
      const a = Math.atan2(v, u);
      const ray = vnoise(a * 2.6 + 20, 0.5, seed) * 0.7 + 0.75;
      const d = Math.hypot(u, v * 1.1) / (R * ray);
      return d < 0.75 ? 0.68 : d < 0.95 ? 0.84 : 1;
    });
    b.stamp(x, y, 0, r * 1.15, r * 1.15, (u, v) => {
      const d = Math.hypot(u, v * 1.18) / r + (vnoise((u + 700) / 9, (v + 700) / 9, seed) - 0.5) * 0.3;
      if (d > 1) return SKIP;
      if (d > 0.84) return tint(soil, v > 0 ? 1.4 : 1.1);
      if (d > 0.62) return tint(soil, v > 0 ? 0.95 : 0.62);
      if (d > 0.32) return tint(soil, v > 0 ? 0.68 : 0.46);
      return tint(soil, 0.36);
    });
  });
}

// ─── 큰 지형물·건물 바닥 (z 1) ───

/** 무너진 건물의 바닥 평면: 방마다 다른 바닥재, 무릎 높이로 남은 벽, 끊긴 구간 */
export function ruin(x: number, y: number, w: number, h: number, seed: number, wall: number, floors: readonly number[]): Feature {
  const splitX = Math.round((rand3(seed, 1, 3) - 0.5) * w * 0.34);
  const splitY = Math.round((rand3(seed, 2, 3) - 0.5) * h * 0.34);
  const hw = w / 2;
  const hh = h / 2;
  const goneAt = (u: number, v: number): number => vnoise((u + 800) / 20, (v + 800) / 20, seed);
  const f = mk('ruin', x, y, Math.hypot(hw, hh) + 4, 1, (b) => {
    b.shade(x + 2, y + 3, 0, hw + 1, hh + 1, () => 0.7);
    b.stamp(x, y, 0, hw, hh, (u, v) => {
      const iu = Math.floor(u);
      const iv = Math.floor(v);
      const room = (u < splitX ? 0 : 1) + (v < splitY ? 0 : 2);
      const edge = Math.min(hw - Math.abs(u), hh - Math.abs(v));
      const inner = Math.min(Math.abs(u - splitX), Math.abs(v - splitY));
      const gone = goneAt(u, v);
      // 무너져 뚫린 자리: 바닥도 흙이 드러난다
      if (gone > 0.8 && edge < 30) return SKIP;
      // 벽: 남은 구간만, 문 자리는 비운다
      const door = inner < 2 && ((Math.abs(v - splitY) > hh * 0.35 && Math.abs(v - splitY) < hh * 0.35 + 12) || (Math.abs(u - splitX) > hw * 0.35 && Math.abs(u - splitX) < hw * 0.35 + 12));
      if ((edge < 4 || (inner < 2 && !door)) && gone < 0.62) return edge < 4 ? (edge < 1 ? tint(wall, 0.7) : edge > 3 ? tint(wall, 0.8) : tint(wall, 1.12)) : wall;
      if (edge < 4) return tint(wall, 0.6);
      const base = floors[(room + (seed & 3)) % floors.length];
      // 바닥재: 널판 / 큰 타일 / 콘크리트
      const style = hash3(seed, room, 7) % 3;
      let c = base;
      if (style === 0) c = mod(iv, 5) === 0 || (mod(iu + hash3(Math.floor(iv / 5), room, 4), 31) === 0) ? tint(base, 0.8) : base;
      else if (style === 1) c = (Math.floor(iu / 8) + Math.floor(iv / 8)) & 1 ? tint(base, 0.86) : base;
      else if (rand3(iu, iv, seed) > 0.93) c = tint(base, 0.8);
      return gone > 0.7 ? tint(c, 0.72) : c;
    });
  });
  f.solids = () => [
    { kind: 'building', x, y, w, h, angle: 0 },
    ...[-1, 1].flatMap((k) => [
      ...runs(x, y + k * (hh - 2), 0, hw, 4, (u) => goneAt(u, k * (hh - 2)) < 0.62),
      ...runs(x + k * (hw - 2), y, Math.PI / 2, hh, 4, (v) => goneAt(k * (hw - 2), v) < 0.62),
    ]),
  ];
  return f;
}

/** 불 켜진 창: 남은 벽에 난 밝은 창살과, 바깥 바닥으로 번진 빛. ruin 과 같은 크기·시드를 넘긴다 */
function windows(x: number, y: number, w: number, h: number, seed: number, light: number): Feature[] {
  const out: Feature[] = [];
  const n = 1 + (seed % 3) + Math.floor(w / 80);
  for (let k = 0; k < n; k++) {
    const side = rand3(seed, k, 21) < 0.5 ? -1 : 1;
    const u = Math.round((rand3(seed, k, 22) - 0.5) * (w - 26));
    const v = side * (h / 2 - 2);
    if (vnoise((u + 800) / 20, (v + 800) / 20, seed) >= 0.58) continue; // 벽이 무너진 자리
    const wx = x + u;
    const wy = y + v;
    const reach = 34;
    out.push(mk('window', wx, wy + (side * reach) / 2, reach, 3, (b) => {
      b.light(wx, wy + side * 14, 40, light, 0.75);
      // 창틀 모양으로 벌어지는 빛줄기
      b.stamp(wx, wy + (side * reach) / 2, 0, 16, reach / 2, (p, q) => {
        const t = (q * side + reach / 2) / reach;
        return Math.abs(p) < 5 + t * 8 && Math.abs(p) > 0.8 && rand3(Math.floor(p + 40), Math.floor(q + 40), seed) > t * 0.9 ? tint(light, 0.4) : SKIP;
      }, 0.4);
      b.rect(wx - 6, wy - 1, 12, 3, tint(light, 0.62));
      b.rect(wx - 1, wy - 1, 1, 3, tint(light, 0.3));
    }));
  }
  return out;
}

/** 아직 불이 남은 집터. 셋 중 둘꼴로 창에 불이 켜져 있다 */
export function litRuin(x: number, y: number, w: number, h: number, seed: number, wall: number, floors: readonly number[], light: number): Feature[] {
  return [ruin(x, y, w, h, seed, wall, floors), ...(rand3(seed, 9, 23) < 0.68 ? windows(x, y, w, h, seed, light) : [])];
}

/** 지붕만 남아 내려앉은 큰 판 (창고·주유소 차양) */
export function slab(x: number, y: number, w: number, h: number, ang: number, seed: number, color: number, stripe = -1): Feature {
  return mk('slab', x, y, Math.hypot(w, h) / 2 + 4, 1, (b) => {
    b.shade(x + 2, y + 3, ang, w / 2 + 1, h / 2 + 1, () => 0.62);
    b.stamp(x, y, ang, w / 2, h / 2, (u, v) => {
      const e = Math.min(w / 2 - Math.abs(u), h / 2 - Math.abs(v));
      const n = vnoise((u + 600) / 13, (v + 600) / 13, seed);
      if (n > 0.8) return e < 8 ? SKIP : tint(color, 0.5);
      if (e < 1.5) return tint(color, 1.25);
      if (stripe >= 0 && e < 7 && e > 3) return stripe;
      if (mod(Math.floor(u), 11) === 0) return tint(color, 0.84);
      return n > 0.62 ? tint(color, 0.9) : color;
    });
  });
}

/** 줄무늬 경기장: 바랜 코트 선 */
export function court(x: number, y: number, seed: number, base: number, line: number): Feature {
  const hw = 86;
  const hh = 50;
  return mk('court', x, y, 102, 1, (b) =>
    b.stamp(x, y, 0, hw, hh, (u, v) => {
      const n = vnoise((u + 300) / 11, (v + 300) / 11, seed);
      if (n > 0.84) return SKIP;
      const au = Math.abs(u);
      const av = Math.abs(v);
      const d = Math.hypot(u, v);
      const arc = Math.hypot(au - (hw - 12), v);
      const mark = au > hw - 7 && au < hw - 5 && av < hh - 5 ? 1 : av > hh - 7 && av < hh - 5 && au < hw - 5 ? 1 : au < 1 && av < hh - 5 ? 1 : d > 13 && d < 15 ? 1 : au < hw - 5 && arc > 33 && arc < 35 ? 1 : au > hw - 38 && au < hw - 6 && av > 11 && av < 13 ? 1 : 0;
      if (mark && n < 0.66) return line;
      return au > hw - 38 && au < hw - 6 && av < 12 ? tint(base, 0.86) : rand3(Math.floor(u), Math.floor(v), seed) > 0.95 ? tint(base, 1.12) : base;
    }),
  );
}

/** 원형 광장과 마른 분수 */
export function plaza(x: number, y: number, r: number, seed: number, a: number, c: number): Feature {
  return mk('plaza', x, y, r, 1, (b) =>
    b.stamp(x, y, 0, r, r, (u, v) => {
      const d = Math.hypot(u, v);
      if (d > r) return SKIP;
      const n = vnoise((u + 400) / 12, (v + 400) / 12, seed);
      if (n > 0.82) return SKIP;
      if (d < r * 0.3) return d > r * 0.26 ? tint(c, 1.35) : d > r * 0.23 ? tint(a, 0.6) : d < 5 ? tint(c, 1.2) : tint(a, 0.72);
      const ring = Math.floor(d / 9);
      const seg = Math.floor(((Math.atan2(v, u) + Math.PI) / TAU) * (8 + ring * 4));
      if (d % 9 < 1) return tint(a, 0.82);
      return (ring + seg) & 1 ? a : c;
    }),
  );
}

/** 물 빠진 수영장·저수조 */
export function basin(x: number, y: number, w: number, h: number, seed: number, rim: number, bed: number): Feature {
  return mk('basin', x, y, Math.hypot(w, h) / 2, 1, (b) =>
    b.stamp(x, y, 0, w / 2, h / 2, (u, v) => {
      const e = Math.min(w / 2 - Math.abs(u), h / 2 - Math.abs(v));
      if (e < 3) return e < 1 ? tint(rim, 0.8) : rim;
      if (e < 5) return tint(bed, v < 0 ? 0.6 : 1.2);
      const n = vnoise((u + 200) / 15, (v + 200) / 15, seed);
      if (n > 0.58) return tint(bed, 0.72);
      return mod(Math.floor(u), 9) === 0 || mod(Math.floor(v), 9) === 0 ? tint(bed, 0.9) : bed;
    }),
  );
}

/** 둥근 저장고 기초 */
export function tankBase(x: number, y: number, r: number, seed: number): Feature {
  return mk('tank', x, y, r + 5, 1, (b) => {
    b.shade(x + 2, y + 3, 0, r + 2, r + 2, (u, v) => (Math.hypot(u, v) < r + 1 ? 0.7 : 1));
    b.stamp(x, y, 0, r, r, (u, v) => {
      const d = Math.hypot(u, v);
      if (d > r) return SKIP;
      const n = vnoise((u + 150) / 14, (v + 150) / 14, seed);
      if (d > r - 4) return n > 0.68 ? PROP.rustDark : d > r - 2 ? PROP.metal : PROP.metalLight;
      const a = Math.atan2(v, u);
      if (mod(a * 4, Math.PI / 2) < 0.05 + 0.6 / Math.max(4, d)) return 0x24292d;
      return n > 0.6 ? 0x35302b : n > 0.4 ? 0x2f3438 : 0x343a3e;
    });
  });
}

/** 착륙장 표시 */
export function helipad(x: number, y: number, seed: number, base: number, line: number): Feature {
  const r = 62;
  return mk('helipad', x, y, r, 1, (b) =>
    b.stamp(x, y, 0, r, r, (u, v) => {
      const d = Math.hypot(u, v);
      if (d > r) return SKIP;
      const wear = vnoise((u + 80) / 8, (v + 80) / 8, seed) > 0.68;
      const au = Math.abs(u);
      const mark = (d > r - 9 && d < r - 6) || (au > 14 && au < 20 && Math.abs(v) < 25) || (au <= 14 && Math.abs(v) < 3);
      return mark && !wear ? line : d > r - 2 ? tint(base, 1.25) : base;
    }),
  );
}

// ─── 소품 (z 2) ───

/** 버려진 차. 높이가 없어 보이게 짧은 그림자만 둔다 */
export function car(x: number, y: number, ang: number, seed: number, burned = false): Feature {
  const body = burned ? 0x25221f : CAR_COLORS[seed % CAR_COLORS.length];
  const long = seed % 5 === 0 ? 25 : 20;
  const hw = 10;
  return { ...mk('car', x, y, long + 5, 2, (b) => {
    b.shade(x + 1, y + 2, ang, long + 1, hw + 1, () => 0.6);
    b.stamp(x, y, ang, long, hw, (u, v) => {
      const au = Math.abs(u);
      const av = Math.abs(v);
      if (au > long - 3 && av > hw - 3 && au - long + av - hw > -3) return SKIP;
      // 바퀴
      if (av > hw - 1.2) return au > long * 0.4 && au < long * 0.72 ? 0x141618 : SKIP;
      const n = rand3(Math.floor(u + 50), Math.floor(v + 50), seed);
      const roof = u > -long * 0.55 && u < long * 0.22;
      const glass = (u >= long * 0.22 && u < long * 0.42) || (u > -long * 0.72 && u <= -long * 0.55);
      if (glass && av < hw - 2.5) return n > 0.86 ? 0x46525a : burned ? 0x101113 : PROP.glass;
      if (roof && av > hw - 3 && av < hw - 2) return PROP.glass;
      if (roof) return n > 0.94 ? tint(body, 0.75) : tint(body, burned ? 0.8 : 1.16);
      if (u > long - 1.5 && av > 4 && !burned) return 0x6a6652;
      if (Math.abs(u - long * 0.45) < 0.6) return tint(body, 0.72);
      return n > 0.9 ? PROP.rust : v < -hw + 2.4 ? tint(body, 1.2) : body;
    });
  }), solids: () => [{ kind: 'vehicle', x, y, w: long * 2, h: hw * 2, angle: ang }] };
}

/** 가로등: 서 있으면 빛 웅덩이가 생기고, 쓰러지면 기둥이 바닥에 눕는다. dir = 도로 쪽 방향 */
export function lamp(x: number, y: number, dir: number, state: 'on' | 'off' | 'fallen', light: number, seed: number): Feature[] {
  const dx = Math.cos(dir);
  const dy = Math.sin(dir);
  const len = state === 'fallen' ? 34 : 13;
  const out = [
    mk(state === 'fallen' ? 'lamp-fallen' : 'lamp', x, y, 40, 2, (b) => {
      b.line(x + 1, y + 2, x + dx * len + 1, y + dy * len + 2, 0x101214, 0.6);
      b.line(x, y, x + dx * len, y + dy * len, PROP.metalLight);
      b.rect(x - 2, y - 2, 4, 4, PROP.metal);
      b.rect(x - 1, y - 2, 2, 1, PROP.metalLight);
      b.rect(x + dx * len - 2, y + dy * len - 2, 4, 3, PROP.metalDark);
    }),
  ];
  if (state === 'on') {
    const lx = x + dx * 22;
    const ly = y + dy * 22;
    const flicker = seed % 4 === 0;
    out.push(mk('lamplight', lx, ly, 84, 3, (b) => {
      b.light(lx, ly, 84, light, flicker ? 0.7 : 1);
      b.rect(x + dx * len - 2, y + dy * len - 2, 4, 3, tint(light, 0.78)); // 켜진 등: 색조 위에 다시 그린다
    }, flicker ? { kind: 'lamp', x: lx, y: ly, r: 60, color: light, phase: (seed % 628) / 100 } : undefined));
  }
  return out;
}

/** 콘크리트 방호벽 한 토막 (위에서 본 납작한 모양) */
export function barrier(x: number, y: number, ang: number, striped: boolean): Feature {
  return { ...mk('barrier', x, y, 14, 2, (b) => {
    b.shade(x + 1, y + 2, ang, 12, 3, () => 0.6);
    b.stamp(x, y, ang, 12, 3, (u, v) => {
      if (striped && Math.abs(v) < 2 && mod(u + v, 8) < 4) return PROP.hazard;
      return Math.abs(v) < 1 ? 0x5a5e5e : v < 0 ? PROP.concrete : PROP.concreteDark;
    });
  }), solids: () => [{ kind: 'barrier', x, y, w: 24, h: 6, angle: ang }] };
}

/** 모래주머니 반원 */
export function sandbags(x: number, y: number, ang: number, r: number, span = 2.6): Feature {
  return { ...mk('sandbags', x, y, r + 6, 2, (b) => {
    const n = Math.round((r * span) / 8);
    for (let i = 0; i < n; i++) {
      const a = ang - span / 2 + (span * i) / Math.max(1, n - 1);
      if (rand3(i, Math.round(x), 3) < 0.12) continue; // 빠진 자리
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      b.stamp(px, py, a + Math.PI / 2, 4.4, 2.8, (u, v) => (Math.abs(u) > 3.6 && Math.abs(v) > 1.8 ? SKIP : v > 1.6 || Math.abs(u) > 3.7 ? PROP.sandDark : i & 1 ? PROP.sand : tint(PROP.sand, 0.88)));
    }
  }), solids: () => {
    // 반원을 곧은 토막 셋으로 근사한다
    const w = (r * span) / 3;
    return [-1, 0, 1].map((k) => {
      const a = ang + (k * span) / 3;
      return { kind: 'sandbag' as const, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, w, h: 5.6, angle: a + Math.PI / 2 };
    });
  } };
}

/** 무너진 담: 끊긴 낮은 벽 줄과 옆에 떨어진 벽돌 */
export function wallRun(x0: number, y0: number, x1: number, y1: number, seed: number, color: number): Feature {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const half = Math.hypot(x1 - x0, y1 - y0) / 2;
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const at = (u: number): number => vnoise((u + 1000) / 16, 0.5, seed);
  return { ...mk('wall', cx, cy, half + 8, 2, (b) => {
    b.shade(cx + 1, cy + 2, ang, half, 2.5, (u) => (at(u) < 0.52 ? 0.62 : 1));
    b.stamp(cx, cy, ang, half, 9, (u, v) => {
      const n = at(u);
      const av = Math.abs(v);
      if (n < 0.52) {
        if (av > 2.2) return SKIP;
        return mod(Math.floor(u), 7) === 0 ? tint(color, 0.72) : av < 1 ? tint(color, 1.2) : color;
      }
      return rand3(Math.floor(u / 2), Math.floor(v / 2), seed) > 0.93 ? color : SKIP;
    });
  }), solids: () => runs(cx, cy, ang, half, 5, (u) => at(u) < 0.52) };
}

/** 철망 울타리 */
export function fence(x0: number, y0: number, x1: number, y1: number, seed: number, color = PROP.metal): Feature {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 16));
  return mk('fence', (x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2 + 3, 2, (b) => {
    for (let i = 0; i < n; i++) {
      const ax = x0 + ((x1 - x0) * i) / n;
      const ay = y0 + ((y1 - y0) * i) / n;
      if (vnoise(i / 3, 0.5, seed) < 0.62) b.line(ax, ay, x0 + ((x1 - x0) * (i + 1)) / n, y0 + ((y1 - y0) * (i + 1)) / n, color, 0.7);
      b.rect(ax - 1, ay - 1, 2, 2, tint(color, 1.2));
    }
  });
}

/** 낮은 덤불 */
export function shrub(x: number, y: number, r: number, seed: number, color = PROP.foliage): Feature {
  return mk('shrub', x, y, r + 2, 2, (b) => {
    b.shade(x + 1, y + 2, 0, r, r, (u, v) => (Math.hypot(u, v) < r ? 0.7 : 1));
    b.stamp(x, y, 0, r, r, (u, v) => {
      const d = Math.hypot(u, v) / r + (vnoise((u + 60) / 3, (v + 60) / 3, seed) - 0.5) * 0.7;
      if (d > 0.9) return SKIP;
      const l = rand3(Math.floor((u + 60) / 2), Math.floor((v + 60) / 2), seed);
      return l > 0.72 ? tint(color, 1.28) : l < 0.3 || v > r * 0.4 ? tint(color, 0.74) : color;
    });
  });
}

/** 쓰러진 통나무 */
export function log(x: number, y: number, ang: number, len: number, seed: number): Feature {
  return { ...mk('log', x, y, len / 2 + 6, 2, (b) => {
    b.shade(x + 1, y + 3, ang, len / 2, 4, () => 0.62);
    b.stamp(x, y, ang, len / 2, 4, (u, v) => {
      const w = 4 - ((u + len / 2) / len) * 1.6;
      if (Math.abs(v) > w) return SKIP;
      if (u < -len / 2 + 2) return 0x5a4d3a;
      const bark = vnoise((u + 300) / 7, v / 1.5 + 30, seed);
      return v < -w + 1.6 ? tint(PROP.wood, 1.15) : bark > 0.6 ? PROP.woodDark : PROP.wood;
    });
    const k = ang + (seed & 1 ? 0.9 : -0.9);
    b.line(x + Math.cos(ang) * len * 0.15, y + Math.sin(ang) * len * 0.15, x + Math.cos(ang) * len * 0.15 + Math.cos(k) * 13, y + Math.sin(ang) * len * 0.15 + Math.sin(k) * 13, PROP.woodDark);
  }), solids: () => [{ kind: 'log', x, y, w: len, h: 7, angle: ang }] };
}

export function stump(x: number, y: number, r: number, seed: number): Feature {
  return mk('stump', x, y, r + 3, 2, (b) => {
    b.shade(x + 1, y + 2, 0, r + 1, r + 1, (u, v) => (Math.hypot(u, v) < r + 1 ? 0.65 : 1));
    b.stamp(x, y, 0, r, r, (u, v) => {
      const d = Math.hypot(u, v) + (rand3(Math.floor(u + 9), Math.floor(v + 9), seed) - 0.5);
      return d > r ? SKIP : d > r - 1.6 ? PROP.woodDark : Math.floor(d) & 1 ? 0x514533 : 0x453a2b;
    });
  });
}

/** 작은 불: 타다 남은 잔해와 불빛 */
export function fire(x: number, y: number, r: number, seed: number): Feature[] {
  return [
    scorch(x, y, r * 0.45, seed, 0.4),
    rubble(x, y, 7, 9, seed, [PROP.char, 0x1d1a18, 0x2a2420]),
    mk('fire', x, y, r, 3, (b) => b.light(x, y, r, PROP.fire, 0.7), { kind: 'fire', x, y, r: r * 0.7, color: PROP.fire, phase: (seed % 628) / 100 }),
  ];
}
