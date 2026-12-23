// 공중전 픽셀 그림 굽기 도구: 작은 다면체 모형을 위에서 내려다본 2D 픽셀 스프라이트로 바꾼다.
// 게임은 그대로 2D 다. 모형은 굽는 순간에만 쓰며, 선회 기울기·회피 구르기·추락 자세를 같은 모형에서 뽑고
// 빛을 화면 왼쪽 위에 고정하기 위한 것이다 (디자인 공통 기준 3절).
// render* 함수는 DOM 을 쓰지 않아 단위 테스트에서 그대로 돌릴 수 있다.

/** 아트 픽셀 하나 = 2 월드 단위 (지상 스프라이트와 같다). 공중전의 모든 그림이 이 크기를 쓴다 */
export const AIR_WU = 2;

export type Rgb = readonly [number, number, number];

export interface Material {
  /** 어두움 → 밝음 5단계 */
  ramp: readonly Rgb[];
  /** 스스로 빛나는 면: 명암·그림자를 받지 않고, 작아도 지워지지 않게 가중치를 준다 */
  glow: boolean;
}

export function hex(s: string): Rgb {
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 명암 재질 (어두움 → 밝음 5색) */
export function matte(...colors: [string, string, string, string, string]): Material {
  return { ramp: colors.map(hex), glow: false };
}

/** 발광 재질 (한 가지 색) */
export function glow(color: string): Material {
  const c = hex(color);
  return { ramp: [c, c, c, c, c], glow: true };
}

const TAU = Math.PI * 2;

/** 삼각형 목록. 좌표는 월드 단위, +z 가 보는 사람 쪽(위) */
export class Mesh {
  readonly pos: number[] = [];
  readonly mats: Material[] = [];

  get triangles(): number {
    return this.mats.length;
  }

  tri(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, m: Material): this {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.mats.push(m);
    return this;
  }

  quad(a: number[], b: number[], c: number[], d: number[], m: Material): this {
    this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], m);
    return this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], m);
  }

  /** 다각형 판: 아래 z0, 위 z1. inset 만큼 윗면을 안으로 줄여 모서리에 빛이 걸리게 한다 */
  plate(pts: readonly number[], z0: number, z1: number, m: Material, inset = 0): this {
    const n = pts.length / 2;
    const top = inset > 0 ? insetPolygon(pts, inset) : pts;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.quad([pts[i * 2], pts[i * 2 + 1], z0], [pts[j * 2], pts[j * 2 + 1], z0], [top[j * 2], top[j * 2 + 1], z1], [top[i * 2], top[i * 2 + 1], z1], m);
    }
    for (const [a, b, c] of triangulate(top)) {
      this.tri(top[a * 2], top[a * 2 + 1], z1, top[b * 2], top[b * 2 + 1], z1, top[c * 2], top[c * 2 + 1], z1, m);
      this.tri(pts[a * 2], pts[a * 2 + 1], z0, pts[b * 2], pts[b * 2 + 1], z0, pts[c * 2], pts[c * 2 + 1], z0, m);
    }
    return this;
  }

  /** x 축을 따라가는 몸통. 단면 [x, 반폭, 반높이, 중심 높이, 중심 y?] 를 이어 붙인다 */
  body(sections: readonly (readonly number[])[], m: Material, seg = 8): this {
    const ring = (s: readonly number[], k: number) => {
      const a = ((k + 0.5) / seg) * TAU;
      return [s[0], (s[4] ?? 0) + Math.cos(a) * s[1], (s[3] ?? 0) + Math.sin(a) * s[2]];
    };
    for (let i = 0; i + 1 < sections.length; i++) {
      for (let k = 0; k < seg; k++) this.quad(ring(sections[i], k), ring(sections[i], k + 1), ring(sections[i + 1], k + 1), ring(sections[i + 1], k), m);
    }
    for (const s of [sections[0], sections[sections.length - 1]]) {
      for (let k = 0; k < seg; k++) {
        const a = ring(s, k);
        const b = ring(s, k + 1);
        this.tri(s[0], s[4] ?? 0, s[3] ?? 0, a[0], a[1], a[2], b[0], b[1], b[2], m);
      }
    }
    return this;
  }

  /** 타원 돔 (z 에서 h 만큼 솟는다) */
  dome(cx: number, cy: number, rx: number, ry: number, z: number, h: number, m: Material, seg = 14, rings = 4): this {
    const p = (r: number, k: number) => {
      const t = (r / rings) * (Math.PI / 2);
      const a = (k / seg) * TAU;
      return [cx + Math.cos(a) * rx * Math.cos(t), cy + Math.sin(a) * ry * Math.cos(t), z + Math.sin(t) * h];
    };
    for (let r = 0; r < rings; r++) for (let k = 0; k < seg; k++) this.quad(p(r, k), p(r, k + 1), p(r + 1, k + 1), p(r + 1, k), m);
    return this;
  }

  /**
   * 부푼 띠(고리·초승달·낫 모양). 각도 a0→a1 을 따라가며 안쪽 r0(t)·바깥 r1(t) 사이가 볼록하다 (t 는 0~1).
   * ky 는 세로 눌림.
   */
  band(cx: number, cy: number, r0: (t: number) => number, r1: (t: number) => number, a0: number, a1: number, z: number, h: number, m: Material, seg = 20, ky = 1): this {
    const at = (i: number, f: number, zz: number) => {
      const t = i / seg;
      const a = a0 + (a1 - a0) * t;
      const r = r0(t) + (r1(t) - r0(t)) * f;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * ky, zz];
    };
    for (let i = 0; i < seg; i++) {
      this.quad(at(i, 0, z), at(i + 1, 0, z), at(i + 1, 0.35, z + h), at(i, 0.35, z + h), m);
      this.quad(at(i, 0.35, z + h), at(i + 1, 0.35, z + h), at(i + 1, 0.65, z + h), at(i, 0.65, z + h), m);
      this.quad(at(i, 0.65, z + h), at(i + 1, 0.65, z + h), at(i + 1, 1, z), at(i, 1, z), m);
    }
    return this;
  }

  /** 다른 모형을 좌우 뒤집어(axis 기준) 함께 붙인다 */
  addMirrored(part: Mesh, axis: 'x' | 'y'): this {
    this.add(part);
    const k = axis === 'y' ? 1 : 0;
    for (let i = 0; i < part.pos.length; i++) this.pos.push(i % 3 === k ? -part.pos[i] : part.pos[i]);
    this.mats.push(...part.mats);
    return this;
  }

  add(part: Mesh): this {
    for (const v of part.pos) this.pos.push(v);
    this.mats.push(...part.mats);
    return this;
  }
}

/** 다각형을 안쪽으로 줄인다 (모서리마다 양옆 변의 평균 법선 방향) */
export function insetPolygon(pts: readonly number[], d: number): number[] {
  const n = pts.length / 2;
  const sign = signedArea(pts) > 0 ? 1 : -1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n;
    const q = (i + 1) % n;
    const e1 = unit(pts[i * 2] - pts[p * 2], pts[i * 2 + 1] - pts[p * 2 + 1]);
    const e2 = unit(pts[q * 2] - pts[i * 2], pts[q * 2 + 1] - pts[i * 2 + 1]);
    const nx = -(e1[1] + e2[1]) * sign;
    const ny = (e1[0] + e2[0]) * sign;
    const l = Math.hypot(nx, ny) || 1;
    // 날카로운 꼭짓점은 너무 멀리 밀리지 않게 제한한다
    const k = Math.min(2, 2 / l) * d;
    out.push(pts[i * 2] + (nx / l) * k, pts[i * 2 + 1] + (ny / l) * k);
  }
  return out;
}

function unit(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

function signedArea(p: readonly number[]): number {
  let s = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  return s / 2;
}

/** 오목 다각형도 되는 귀 자르기 삼각 분할 */
export function triangulate(p: readonly number[]): [number, number, number][] {
  const n = p.length / 2;
  const idx = Array.from({ length: n }, (_, i) => i);
  const sign = signedArea(p) > 0 ? 1 : -1;
  const cross = (a: number, b: number, c: number) => (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]);
  const out: [number, number, number][] = [];
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length];
      const b = idx[i];
      const c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) * sign <= 0) continue;
      const inside = idx.some((q) => q !== a && q !== b && q !== c && cross(a, b, q) * sign >= 0 && cross(b, c, q) * sign >= 0 && cross(c, a, q) * sign >= 0);
      if (inside) continue;
      out.push([a, b, c]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  for (let i = 1; i + 1 < idx.length; i++) out.push([idx[0], idx[i], idx[i + 1]]);
  return out;
}

// ─── 자세 ───

/** 3×3 회전 행렬 (행 우선) */
export type Pose = readonly number[];

/** 기체 자세: 기수 방향(+x) 축으로 roll, 기수 들림 pitch, 화면에서 heading 만큼 회전 */
export function pose(heading: number, roll = 0, pitch = 0): Pose {
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  // Rz(heading) · Ry(pitch) · Rx(roll)
  return [ch * cp, ch * sp * sr - sh * cr, ch * sp * cr + sh * sr, sh * cp, sh * sp * sr + ch * cr, sh * sp * cr - ch * sr, -sp, cp * sr, cp * cr];
}

// ─── 래스터화 ───

export interface PixelImage {
  size: number;
  data: Uint8ClampedArray;
}

export interface RenderOptions {
  /** 외곽선 두께(픽셀) */
  outline?: number;
  outlineColor?: Rgb;
  /** 모형 좌표(x, y)에서 재질을 바꾼다 (그을음·불씨). null 이면 원래 재질 */
  paint?: (x: number, y: number, m: Material) => Material | null;
  /** 던지는 그림자 (기본 켬) */
  castShadow?: boolean;
}

const SS = 3; // 픽셀 하나를 3×3 으로 찍어 다수결로 색을 정한다 (반투명 가장자리가 없다)
const LIGHT = [-0.45, -0.6, 0.66];
const DARK: Rgb = [10, 12, 18];

let depth = new Float32Array(0);
let shade = new Int16Array(0);

/** 지름(월드 단위) → 셀 한 변(픽셀) */
export function cellFor(diameterWu: number, outline = 1): number {
  const c = Math.ceil(diameterWu / AIR_WU) + outline * 2 + 2;
  return c + (c % 2);
}

export function renderMesh(mesh: Mesh, p: Pose, cell: number, opts: RenderOptions = {}): PixelImage {
  const n = cell * SS;
  if (depth.length < n * n) {
    depth = new Float32Array(n * n);
    shade = new Int16Array(n * n);
  }
  depth.fill(-1e9, 0, n * n);
  shade.fill(-1, 0, n * n);
  const k = SS / AIR_WU;
  const half = n / 2;
  const palette: Material[] = [];
  const palIdx = new Map<Material, number>();
  const matIndex = (m: Material) => {
    let i = palIdx.get(m);
    if (i === undefined) {
      i = palette.length;
      palette.push(m);
      palIdx.set(m, i);
    }
    return i;
  };
  const v = mesh.pos;
  const paint = opts.paint;
  for (let t = 0; t < mesh.mats.length; t++) {
    const o = t * 9;
    const m = mesh.mats[t];
    const lx = [v[o], v[o + 3], v[o + 6]];
    const ly = [v[o + 1], v[o + 4], v[o + 7]];
    const X: number[] = [];
    const Y: number[] = [];
    const Z: number[] = [];
    for (let i = 0; i < 3; i++) {
      const x = v[o + i * 3];
      const y = v[o + i * 3 + 1];
      const z = v[o + i * 3 + 2];
      X.push((p[0] * x + p[1] * y + p[2] * z) * k + half);
      Y.push((p[3] * x + p[4] * y + p[5] * z) * k + half);
      Z.push(p[6] * x + p[7] * y + p[8] * z);
    }
    const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    if (Math.abs(area) < 1e-6) continue;
    // 보는 쪽을 향하게 뒤집은 법선으로 명암을 정한다
    const ux = (X[1] - X[0]) / k;
    const uy = (Y[1] - Y[0]) / k;
    const uz = Z[1] - Z[0];
    const wx = (X[2] - X[0]) / k;
    const wy = (Y[2] - Y[0]) / k;
    const wz = Z[2] - Z[0];
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const flip = nz < 0 ? -1 : 1;
    nx = (nx / nl) * flip;
    ny = (ny / nl) * flip;
    nz = (nz / nl) * flip;
    const lit = 0.22 + 0.8 * Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const tone = Math.max(0, Math.min(4, Math.floor(lit * 5)));
    const base = matIndex(m) * 5 + tone;
    const x0 = Math.max(0, Math.floor(Math.min(X[0], X[1], X[2])));
    const x1 = Math.min(n - 1, Math.ceil(Math.max(X[0], X[1], X[2])));
    const y0 = Math.max(0, Math.floor(Math.min(Y[0], Y[1], Y[2])));
    const y1 = Math.min(n - 1, Math.ceil(Math.max(Y[0], Y[1], Y[2])));
    const inv = 1 / area;
    // 무게중심 좌표는 x 에 대해 일차식이므로 줄마다 안쪽 구간만 구해 그 사이만 훑는다
    const d1 = (Y[2] - Y[0]) * inv;
    const d2 = -(Y[1] - Y[0]) * inv;
    const d0 = -d1 - d2;
    const zx = d0 * Z[0] + d1 * Z[1] + d2 * Z[2];
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - Y[0];
      const w1at = -X[0] * d1 - (X[2] - X[0]) * py * inv;
      const w2at = -X[0] * d2 + (X[1] - X[0]) * py * inv;
      const w0at = 1 - w1at - w2at;
      let lo = x0 + 0.5;
      let hi = x1 + 0.5;
      for (let e = 0; e < 3; e++) {
        const g = e === 0 ? d0 : e === 1 ? d1 : d2;
        const at = (e === 0 ? w0at : e === 1 ? w1at : w2at) + 1e-6;
        if (g > 1e-12) lo = Math.max(lo, -at / g);
        else if (g < -1e-12) hi = Math.min(hi, -at / g);
        else if (at < 0) hi = -1;
      }
      const from = Math.ceil(lo - 0.5);
      const to = Math.floor(hi - 0.5);
      let z = (from + 0.5) * zx + w0at * Z[0] + w1at * Z[1] + w2at * Z[2];
      for (let x = from; x <= to; x++, z += zx) {
        const i = y * n + x;
        if (z <= depth[i]) continue;
        depth[i] = z;
        let s = base;
        if (paint) {
          const px = x + 0.5;
          const w1 = w1at + px * d1;
          const w2 = w2at + px * d2;
          const w0 = 1 - w1 - w2;
          const alt = paint(w0 * lx[0] + w1 * lx[1] + w2 * lx[2], w0 * ly[0] + w1 * ly[1] + w2 * ly[2], m);
          if (alt) s = matIndex(alt) * 5 + tone;
        }
        shade[i] = s;
      }
    }
  }
  return resolve(cell, n, palette, opts);
}

/** 3×3 표본 → 픽셀, 던지는 그림자, 외곽선 */
function resolve(cell: number, n: number, palette: Material[], opts: RenderOptions): PixelImage {
  const data = new Uint8ClampedArray(cell * cell * 4);
  const idx = new Int16Array(cell * cell).fill(-1);
  const dep = new Float32Array(cell * cell).fill(-1e9);
  const seen: number[] = [];
  const count: number[] = [];
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      seen.length = count.length = 0;
      let solid = 0;
      let hasGlow = 0;
      let d = -1e9;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = (y * SS + sy) * n + x * SS + sx;
          const s = shade[i];
          if (s < 0) continue;
          solid++;
          if (depth[i] > d) d = depth[i];
          const g = palette[(s / 5) | 0].glow ? 2 : 1;
          if (g === 2) hasGlow++;
          const at = seen.indexOf(s);
          if (at < 0) {
            seen.push(s);
            count.push(g);
          } else count[at] += g;
        }
      }
      if (solid < 4 && hasGlow < 2) continue;
      let best = 0;
      for (let i = 1; i < seen.length; i++) if (count[i] > count[best]) best = i;
      idx[y * cell + x] = seen[best];
      dep[y * cell + x] = d;
    }
  }
  const cast = opts.castShadow ?? true;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const i = y * cell + x;
      let s = idx[i];
      if (s < 0) continue;
      const m = palette[(s / 5) | 0];
      if (cast && !m.glow) {
        // 빛이 오는 왼쪽 위로 걸어가며 더 높은 면이 가리는지 본다
        for (let step = 1; step <= 6; step++) {
          const xx = Math.round(x - 0.6 * step);
          const yy = Math.round(y - 0.8 * step);
          if (xx < 0 || yy < 0) break;
          if (dep[yy * cell + xx] > dep[i] + step * AIR_WU * 0.9 + 0.8) {
            s = Math.max(((s / 5) | 0) * 5, s - 2);
            break;
          }
        }
      }
      const c = m.ramp[s % 5];
      const o = i * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
  addOutline(data, cell, opts.outline ?? 1, opts.outlineColor ?? DARK);
  return { size: cell, data };
}

/** 어두운 외곽선 (첫 겹은 4방향만 넓혀 계단 모양을 살린다) */
export function addOutline(data: Uint8ClampedArray, w: number, outline: number, color: Rgb): void {
  const h = data.length / 4 / w;
  let ring = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ring[i] = data[i * 4 + 3] > 0 ? 1 : 0;
  for (let pass = 0; pass < outline; pass++) {
    const next = ring.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (ring[i]) continue;
        const near = (x > 0 && ring[i - 1]) || (x < w - 1 && ring[i + 1]) || (y > 0 && ring[i - w]) || (y < h - 1 && ring[i + w]);
        const diag = pass > 0 && ((x > 0 && y > 0 && ring[i - w - 1]) || (x < w - 1 && y > 0 && ring[i - w + 1]) || (x > 0 && y < h - 1 && ring[i + w - 1]) || (x < w - 1 && y < h - 1 && ring[i + w + 1]));
        if (!near && !diag) continue;
        next[i] = 1;
        data[i * 4] = color[0];
        data[i * 4 + 1] = color[1];
        data[i * 4 + 2] = color[2];
        data[i * 4 + 3] = 255;
      }
    }
    ring = next;
  }
}

// ─── 무늬 공용 ───

export function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ─── 시트 ───

/** 칸을 처음 쓸 때 굽는 스프라이트 시트. 피격 섬광(흰색)과 그림자(검은색)는 같은 칸에서 만든다 */
export class LazySheet {
  private readonly base: Layer;
  private flash: Layer | null = null;
  private dark: Layer | null = null;
  baked = 0;

  constructor(
    readonly cell: number,
    readonly cols: number,
    readonly rows: number,
    private readonly bake: (col: number, row: number) => PixelImage,
  ) {
    this.base = makeLayer(cell * cols, cell * rows, cols * rows);
  }

  private ensure(col: number, row: number): void {
    const i = row * this.cols + col;
    if (this.base.done[i]) return;
    this.base.done[i] = 1;
    this.baked++;
    const img = this.bake(col, row);
    this.base.ctx.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.size, img.size), col * this.cell, row * this.cell);
  }

  /** 미리 구워 둔다 (전투 중 끊김 방지) */
  warm(cols: readonly number[], rows: readonly number[]): this {
    for (const r of rows) for (const c of cols) this.ensure(c, r);
    return this;
  }

  private tinted(layer: Layer, col: number, row: number, v: number): void {
    const i = row * this.cols + col;
    if (layer.done[i]) return;
    layer.done[i] = 1;
    const c = this.cell;
    const img = this.base.ctx.getImageData(col * c, row * c, c, c);
    for (let o = 0; o < img.data.length; o += 4) {
      // 섬광은 어두운 외곽선을 남겨 모양이 뭉개지지 않게 한다
      if (v > 0 && img.data[o] + img.data[o + 1] + img.data[o + 2] < 48) continue;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v;
    }
    layer.ctx.putImageData(img, col * c, row * c);
  }

  draw(ctx: CanvasRenderingContext2D, col: number, row: number, x: number, y: number, mode: 'normal' | 'flash' | 'shadow' = 'normal', scale = 1): void {
    this.ensure(col, row);
    let layer = this.base;
    if (mode === 'flash') {
      layer = this.flash ??= makeLayer(this.cell * this.cols, this.cell * this.rows, this.cols * this.rows);
      this.tinted(layer, col, row, 255);
    } else if (mode === 'shadow') {
      layer = this.dark ??= makeLayer(this.cell * this.cols, this.cell * this.rows, this.cols * this.rows);
      this.tinted(layer, col, row, 0);
    }
    const c = this.cell;
    const size = c * AIR_WU * scale;
    ctx.drawImage(layer.canvas, col * c, row * c, c, c, x - size / 2, y - size / 2, size, size);
  }
}

interface Layer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  done: Uint8Array;
}

export function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('공중전 스프라이트용 2D 컨텍스트를 만들 수 없습니다');
  return { canvas, ctx };
}

function makeLayer(w: number, h: number, cells: number): Layer {
  return { ...makeCanvas(w, h), done: new Uint8Array(cells) };
}
