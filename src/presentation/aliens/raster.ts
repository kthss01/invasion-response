// 외계인 그림용 픽셀 래스터라이저 (순수 계산, DOM 없음).
// 몸을 공·관절·판(상자)으로 짠 작은 3차원 뼈대로 두고, 3/4 시점(대원 그림과 같은 시점)에서 본 모습을 아트 픽셀로 바로 찍는다.
// 벡터를 회전해 굽는 방식과 달리 빛이 늘 왼쪽 위에서 오고(디자인 공통 기준 3절), 한 번 짠 몸에서 여덟 방향과 모든 동작이 나온다.
// 단위는 모두 아트 픽셀(1px = PIXEL.wuPerPx 월드 단위). 몸 좌표: +x 앞, +y 오른쪽, +z 위, 원점은 발밑 바닥.

/** 재질: 짙은 그늘 · 그늘 · 기본 · 밝은 면. glow 면 빛 계산 없이 [둘레색, 심] 두 색만 쓴다 */
export interface Material {
  tones: readonly [string, string, string, string];
  glow?: boolean;
}

export function mat(deep: string, shade: string, base: string, light: string): Material {
  return { tones: [deep, shade, base, light] };
}

export function glow(color: string, core: string): Material {
  return { tones: [color, color, color, core], glow: true };
}

export type Vec = readonly [number, number, number];

/** 3×4 아핀 행렬 (행 우선) */
type Affine = readonly number[];

const IDENTITY: Affine = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function mul(a: Affine, b: Affine): number[] {
  const o = new Array<number>(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    }
  }
  return o;
}

interface Prim {
  kind: 'ball' | 'box';
  m: Affine;
  mat: Material;
  /** 같은 무리끼리는 사이 그늘(접힌 선)을 넣지 않는다 */
  group: number;
}

/** 몸을 짜는 도구. push/pop 으로 관절을 옮기고 돌린다. */
export class Rig {
  readonly prims: Prim[] = [];
  private stack: Affine[] = [];
  private cur: Affine = IDENTITY;
  private group = 0;

  /** 관절 하나: 안에서 그린 것은 (x, y, z)로 옮기고 yaw(좌우)·pitch(+ = 앞으로 숙임)·roll(+ = 오른쪽으로 기욺) 만큼 돈다 */
  at(pos: Vec, rot: { yaw?: number; pitch?: number; roll?: number; scale?: number }, body: () => void): void {
    this.stack.push(this.cur);
    const { yaw = 0, pitch = 0, roll = 0, scale: s = 1 } = rot;
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    let m = mul(this.cur, [1, 0, 0, pos[0], 0, 1, 0, pos[1], 0, 0, 1, pos[2]]);
    m = mul(m, [cy, -sy, 0, 0, sy, cy, 0, 0, 0, 0, 1, 0]);
    m = mul(m, [cp, 0, sp, 0, 0, 1, 0, 0, -sp, 0, cp, 0]);
    m = mul(m, [s, 0, 0, 0, 0, s * cr, s * sr, 0, 0, -s * sr, s * cr, 0]);
    this.cur = m;
    body();
    this.cur = this.stack.pop()!;
  }

  /** 새 부품 무리 시작: 앞 무리와 겹치는 경계에 그늘이 생긴다 */
  part(): this {
    this.group += 1;
    return this;
  }

  ball(p: Vec, r: Vec | number, m: Material): this {
    const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
    this.prims.push({ kind: 'ball', m: mul(this.cur, [rx, 0, 0, p[0], 0, ry, 0, p[1], 0, 0, rz, p[2]]), mat: m, group: this.group });
    return this;
  }

  /** 상자 (h = 반쪽 길이) */
  box(p: Vec, h: Vec, m: Material): this {
    this.prims.push({ kind: 'box', m: mul(this.cur, [h[0], 0, 0, p[0], 0, h[1], 0, p[1], 0, 0, h[2], p[2]]), mat: m, group: this.group });
    return this;
  }

  /** 끝이 가늘어지는 팔다리: 두 점을 공으로 촘촘히 잇는다 */
  limb(a: Vec, ra: number, b: Vec, rb: number, m: Material): this {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.ceil(len / Math.max(0.6, Math.min(ra, rb) * 0.9)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.ball([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], ra + (rb - ra) * t, m);
    }
    return this;
  }

  /** 두 마디 팔다리 (어깨 → 팔꿈치 → 손) */
  joint(a: Vec, b: Vec, c: Vec, r: Vec, m: Material, m2: Material = m): this {
    this.limb(a, r[0], b, r[1], m);
    return this.limb(b, r[1], c, r[2], m2);
  }
}

/** 시점: 바닥 깊이 0.5 · 높이 0.87 (30도 내려다봄) */
const TILT_S = 0.5;
const TILT_C = 0.866;
/** 빛: 화면 왼쪽 위에서 보는 쪽으로 */
const LIGHT: Vec = [-0.48, -0.66, 0.58];
/** 픽셀 하나를 SUB × SUB 점으로 재서 다수결로 정한다 */
const SUB = 2;
/** 이보다 앞에 있는 다른 부품 옆 픽셀은 한 단계 어둡게 (픽셀 단위 깊이 차) */
const CREASE = 1.6;

export interface FrameSpec {
  /** 셀 한 변 (px) */
  cell: number;
  /** 셀 안에서 발밑 바닥이 놓일 세로 자리 (셀 가운데에서 아래로 px) */
  ground: number;
  /** 바닥 그림자 반지름 [가로, 세로] px. 없으면 그림자를 넣지 않는다 */
  shadow?: readonly [number, number];
  /** 외곽선 색과 두께 */
  outline: string;
  outlinePx: number;
  /** 검은 외곽선 바깥에 한 겹 더 두르는 색 (정예) */
  rim?: string;
}

/** 구운 그림 한 칸: RGBA, cell × cell */
export type Pixels = Uint8ClampedArray<ArrayBuffer>;

const rgbCache = new Map<string, number>();
function rgb(hex: string): number {
  let v = rgbCache.get(hex);
  if (v === undefined) {
    v = parseInt(hex.slice(1), 16);
    rgbCache.set(hex, v);
  }
  return v;
}

/** 매번 새로 만들지 않도록 돌려 쓰는 작업 버퍼 (셀 크기가 커지면 다시 만든다) */
let depth = new Float32Array(0);
let tone = new Int32Array(0);
let groupAt = new Int16Array(0);

/** 뼈대를 yaw(라디안, 0 = 화면 오른쪽, 시계 방향) 로 돌려 한 칸을 찍는다 */
export function rasterize(rig: Rig, yaw: number, spec: FrameSpec): Pixels {
  const n = spec.cell;
  const sn = n * SUB;
  if (depth.length < sn * sn) {
    depth = new Float32Array(sn * sn);
    tone = new Int32Array(sn * sn);
    groupAt = new Int16Array(sn * sn);
  }
  depth.fill(-1e9, 0, sn * sn);
  // 점마다 재질 번호 × 4 + 밝기 단계, 없으면 -1
  tone.fill(-1, 0, sn * sn);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  // 화면 x = 오른쪽, 화면 y = 아래, w = 보는 쪽
  const view: Affine = [cy, -sy, 0, 0, sy * TILT_S, cy * TILT_S, -TILT_C, 0, sy * TILT_C, cy * TILT_C, TILT_S, 0];
  const mats: Material[] = [];
  const ox = n / 2;
  const oy = n / 2 + spec.ground;

  for (const p of rig.prims) {
    let mi = mats.indexOf(p.mat);
    if (mi < 0) mi = mats.push(p.mat) - 1;
    const a = mul(view, p.m);
    // 역행렬 (화면 → 단위 도형)
    const [a00, a01, a02, tx, a10, a11, a12, ty, a20, a21, a22, tw] = a;
    const c00 = a11 * a22 - a12 * a21;
    const c01 = a02 * a21 - a01 * a22;
    const c02 = a01 * a12 - a02 * a11;
    const det = a00 * c00 + a10 * c01 + a20 * c02;
    if (Math.abs(det) < 1e-9) continue;
    const k = 1 / det;
    const i00 = c00 * k;
    const i01 = c01 * k;
    const i02 = c02 * k;
    const i10 = (a12 * a20 - a10 * a22) * k;
    const i11 = (a00 * a22 - a02 * a20) * k;
    const i12 = (a02 * a10 - a00 * a12) * k;
    const i20 = (a10 * a21 - a11 * a20) * k;
    const i21 = (a01 * a20 - a00 * a21) * k;
    const i22 = (a00 * a11 - a01 * a10) * k;
    const ball = p.kind === 'ball';
    const ex = ball ? Math.hypot(a00, a01, a02) : Math.abs(a00) + Math.abs(a01) + Math.abs(a02);
    const ey = ball ? Math.hypot(a10, a11, a12) : Math.abs(a10) + Math.abs(a11) + Math.abs(a12);
    const x0 = Math.max(0, Math.floor((ox + tx - ex) * SUB));
    const x1 = Math.min(sn - 1, Math.ceil((ox + tx + ex) * SUB));
    const y0 = Math.max(0, Math.floor((oy + ty - ey) * SUB));
    const y1 = Math.min(sn - 1, Math.ceil((oy + ty + ey) * SUB));
    const qa = i02 * i02 + i12 * i12 + i22 * i22;
    for (let py = y0; py <= y1; py++) {
      const dy = (py + 0.5) / SUB - oy - ty;
      for (let px = x0; px <= x1; px++) {
        const dx = (px + 0.5) / SUB - ox - tx;
        const u0 = i00 * dx + i01 * dy;
        const v0 = i10 * dx + i11 * dy;
        const w0 = i20 * dx + i21 * dy;
        let w: number;
        let nx: number;
        let ny: number;
        let nz: number;
        if (ball) {
          const b = u0 * i02 + v0 * i12 + w0 * i22;
          const c = u0 * u0 + v0 * v0 + w0 * w0 - 1;
          const d = b * b - qa * c;
          if (d < 0) continue;
          w = (-b + Math.sqrt(d)) / qa;
          nx = u0 + i02 * w;
          ny = v0 + i12 * w;
          nz = w0 + i22 * w;
        } else {
          // 상자: 보는 쪽에서 처음 만나는 면
          let near = 1e9;
          let far = -1e9;
          let axis = 0;
          let miss = false;
          for (let j = 0; j < 3; j++) {
            const sj = j === 0 ? u0 : j === 1 ? v0 : w0;
            const tj = j === 0 ? i02 : j === 1 ? i12 : i22;
            if (Math.abs(tj) < 1e-9) {
              if (Math.abs(sj) > 1) miss = true;
              continue;
            }
            const h1 = (1 - sj) / tj;
            const h2 = (-1 - sj) / tj;
            const hi = Math.max(h1, h2);
            if (hi < near) {
              near = hi;
              axis = j;
            }
            far = Math.max(far, Math.min(h1, h2));
          }
          if (miss || far > near) continue;
          w = near;
          const sign = (axis === 0 ? i02 : axis === 1 ? i12 : i22) > 0 ? 1 : -1;
          nx = axis === 0 ? sign : 0;
          ny = axis === 1 ? sign : 0;
          nz = axis === 2 ? sign : 0;
        }
        const z = w + tw;
        const o = py * sn + px;
        if (z <= depth[o]) continue;
        depth[o] = z;
        groupAt[o] = p.group;
        // 법선 = 역행렬 전치 × 단위 도형 법선
        const gx = i00 * nx + i10 * ny + i20 * nz;
        const gy = i01 * nx + i11 * ny + i21 * nz;
        const gz = i02 * nx + i12 * ny + i22 * nz;
        const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
        const l = (gx * LIGHT[0] + gy * LIGHT[1] + gz * LIGHT[2]) / len;
        tone[o] = mi * 4 + (p.mat.glow ? (gz / len > 0.8 ? 3 : 1) : l > 0.8 ? 3 : l > 0.3 ? 2 : l > -0.2 ? 1 : 0);
      }
    }
  }

  // 점 → 픽셀: 덮인 점이 절반 이상이면 칠하고, 가장 많은 색을 고른다. 빛나는 재질은 두 배로 센다
  const pix = new Int32Array(n * n).fill(-1);
  const pd = new Float32Array(n * n).fill(-1e9);
  const pg = new Int16Array(n * n);
  const need = Math.ceil(SUB * SUB * 0.5);
  const cnt = new Int32Array(mats.length * 4);
  const touched: number[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let cover = 0;
      touched.length = 0;
      let best = -1;
      let bestN = 0;
      let dMax = -1e9;
      let g = 0;
      for (let j = 0; j < SUB; j++) {
        for (let i = 0; i < SUB; i++) {
          const o = (y * SUB + j) * sn + x * SUB + i;
          const t = tone[o];
          if (t < 0) continue;
          cover += 1;
          if (cnt[t] === 0) touched.push(t);
          cnt[t] += mats[t >> 2].glow ? 2 : 1;
          if (cnt[t] > bestN) {
            bestN = cnt[t];
            best = t;
          }
          if (depth[o] > dMax) {
            dMax = depth[o];
            g = groupAt[o];
          }
        }
      }
      for (const t of touched) cnt[t] = 0;
      if (cover < need) continue;
      const o = y * n + x;
      pix[o] = best;
      pd[o] = dMax;
      pg[o] = g;
    }
  }

  const out: Pixels = new Uint8ClampedArray(n * n * 4);
  const put = (o: number, hex: string, alpha = 255): void => {
    const v = rgb(hex);
    out[o * 4] = v >> 16;
    out[o * 4 + 1] = (v >> 8) & 255;
    out[o * 4 + 2] = v & 255;
    out[o * 4 + 3] = alpha;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = y * n + x;
      if (pix[o] < 0) continue;
      const m = mats[pix[o] >> 2];
      let t = pix[o] & 3;
      if (!m.glow && t > 0) {
        // 앞 부품에 가린 자리: 접힌 선처럼 한 단계 어둡게 해서 팔다리가 몸에서 떨어져 보이게 한다
        const near = (q: number): boolean => pix[q] >= 0 && pg[q] !== pg[o] && pd[q] - pd[o] > CREASE;
        if ((x > 0 && near(o - 1)) || (x < n - 1 && near(o + 1)) || (y > 0 && near(o - n)) || (y < n - 1 && near(o + n))) t = Math.max(0, t - 2);
      }
      put(o, m.tones[t]);
    }
  }
  // 외곽선 → 정예 테두리
  let solid = new Uint8Array(n * n);
  for (let o = 0; o < solid.length; o++) solid[o] = pix[o] >= 0 ? 1 : 0;
  const ring = (hex: string): void => {
    const next = solid.slice();
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const o = y * n + x;
        if (solid[o]) continue;
        if (!((x > 0 && solid[o - 1]) || (x < n - 1 && solid[o + 1]) || (y > 0 && solid[o - n]) || (y < n - 1 && solid[o + n]))) continue;
        put(o, hex);
        next[o] = 1;
      }
    }
    solid = next;
  };
  for (let i = 0; i < spec.outlinePx; i++) ring(spec.outline);
  if (spec.rim) ring(spec.rim);
  // 바닥 그림자 (그림 뒤, 반투명 한 단계)
  if (spec.shadow) {
    const [rx, ry] = spec.shadow;
    for (let y = Math.floor(oy - ry); y <= Math.ceil(oy + ry); y++) {
      for (let x = Math.floor(ox - rx); x <= Math.ceil(ox + rx); x++) {
        if (x < 0 || y < 0 || x >= n || y >= n || solid[y * n + x]) continue;
        if (((x + 0.5 - ox) / rx) ** 2 + ((y + 0.5 - oy) / ry) ** 2 <= 1) put(y * n + x, '#000000', 92);
      }
    }
  }
  return out;
}
