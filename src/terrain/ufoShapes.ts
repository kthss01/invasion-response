// 비행체 등급별 윤곽 (19 문서 12절, 결정 120): 위에서 내려다본 평면 모양. 앞이 +y, 옆이 x, 단위는 선체 반지름 1.
// 공중전 모선(presentation/air/ufoArt.ts BUILD)의 판·띠·몸통을 그대로 옮겨 적은 것이라 땅에 떨어진 선체와 토막이
// 하늘에서 본 그 비행체로 읽힌다. terrain 은 presentation 을 import 하지 않으므로 수치를 따로 둔다 (한쪽을 고치면 함께 고친다).
import type { UfoClass } from '../squad/contract';

const TAU = Math.PI * 2;

/** 껍질 재질: 바탕, 테두리·날개 장식, 화물 주머니, 불빛이 도는 자리, 뼈대 */
export type ShipMat = 'hull' | 'trim' | 'pod' | 'lit' | 'frame';

export interface ShipPart {
  mat: ShipMat;
  /** 높이 (겹치는 순서와 밝기) */
  z: number;
  /** 토막을 고를 때 쓰는 이름 */
  tag: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  has: (x: number, y: number) => boolean;
  /** 둥근 몸통이면 y 에서의 반폭 (옆으로 굴린 음영에 쓴다) */
  width?: (y: number) => number;
  /** 불룩한 주머니면 중심과 반지름 (cx, cy, rx, ry) */
  dome?: readonly [number, number, number, number];
}

/** 땅에 떨어진 토막 하나: 선체의 어느 부분을 어디서 끊어 낸 것인지 */
export interface ChunkDef {
  /** 이 이름으로 시작하는 부분만 남긴다 */
  tags: readonly string[];
  /** 토막 중심 (선체 좌표) */
  cx: number;
  cy: number;
  /** 둘러싸는 반지름 (선체 단위) */
  r: number;
  /** 끊긴 자리: 양수면 남는 쪽 (선체 단위의 거리) */
  clip?: (x: number, y: number) => number;
  /** 적 탄을 막는 사각형: 길이(y 방향)·폭(x 방향), 선체 단위 */
  solid: readonly [number, number];
}

export interface ShipShape {
  /** 높은 것부터 */
  parts: readonly ShipPart[];
  /** 가장자리 불빛 자리 */
  lights: readonly (readonly [number, number])[];
  /** 핵: x, y, 반지름 */
  core: readonly [number, number, number];
  /**
   * 선체 타원(a = 진행 방향 반길이, b = 옆 반폭)에 앉히는 법: 옆 1 단위 = b × side, 앞뒤는 그 stretch 배.
   * 코(y = front)가 nose × a 에 오고, bury × a 보다 앞은 흙에 묻히고, -cut × a 보다 뒤는 부러져 골조만 남는다
   */
  fit: { side: number; stretch: number; front: number; nose: number; bury: number; cut: number };
  chunks: readonly ChunkDef[];
}

function poly(pts: readonly number[], mat: ShipMat, z: number, tag: string): ShipPart {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]);
    x1 = Math.max(x1, pts[i]);
    y0 = Math.min(y0, pts[i + 1]);
    y1 = Math.max(y1, pts[i + 1]);
  }
  const n = pts.length;
  return {
    mat, z, tag, x0, x1, y0, y1,
    has: (x, y) => {
      let inside = false;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const yi = pts[i + 1];
        const yj = pts[j + 1];
        if (yi > y !== yj > y && x < ((pts[j] - pts[i]) * (y - yi)) / (yj - yi) + pts[i]) inside = !inside;
      }
      return inside;
    },
  };
}

const flip = (pts: readonly number[]): number[] => pts.map((v, i) => (i % 2 === 0 ? -v : v));
/** 좌우 한 쌍. 이름 끝에 R(+x)·L(-x)이 붙는다 */
const both = (pts: readonly number[], mat: ShipMat, z: number, tag: string): ShipPart[] => [poly(pts, mat, z, `${tag}R`), poly(flip(pts), mat, z, `${tag}L`)];

/** 앞뒤로 누운 둥근 몸통 (단면 [y, 반폭]) */
function body(sections: readonly (readonly [number, number])[], z: number, tag: string): ShipPart {
  const width = (y: number): number => {
    for (let i = 1; i < sections.length; i++) {
      const [ya, wa] = sections[i - 1];
      const [yb, wb] = sections[i];
      if (y <= yb) return wa + ((wb - wa) * (y - ya)) / (yb - ya);
    }
    return 0;
  };
  const yA = sections[0][0];
  const yB = sections[sections.length - 1][0];
  const w = Math.max(...sections.map((s) => s[1]));
  // 단면 사이를 둥글게 잇는다
  const round = (y: number): number => {
    const t = (y - yA) / (yB - yA);
    return width(y) * (0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))));
  };
  return { mat: 'hull', z, tag, x0: -w, x1: w, y0: yA, y1: yB, has: (x, y) => y >= yA && y <= yB && Math.abs(x) <= round(y), width: round };
}

/** 고리나 낫 모양의 띠: 각도 a0→a1 사이, 안쪽·바깥 반지름이 진행도 t(0~1)에 따라 변한다. squash 는 앞뒤로 눌린 비율 */
function band(cx: number, cy: number, r0: (t: number) => number, r1: (t: number) => number, a0: number, a1: number, squash: number, mat: ShipMat, z: number, tag: string): ShipPart {
  let rMax = 0;
  for (let i = 0; i <= 16; i++) rMax = Math.max(rMax, r1(i / 16));
  const span = a1 - a0;
  return {
    mat, z, tag, x0: cx - rMax, x1: cx + rMax, y0: cy - rMax * squash, y1: cy + rMax * squash,
    has: (x, y) => {
      const dx = x - cx;
      const dy = (y - cy) / squash;
      const t = ((((Math.atan2(dy, dx) - a0) % TAU) + TAU) % TAU) / span;
      if (t > 1) return false;
      const r = Math.hypot(dx, dy);
      return r >= r0(t) && r <= r1(t);
    },
  };
}

function disc(cx: number, cy: number, rx: number, ry: number, mat: ShipMat, z: number, tag: string): ShipPart {
  return { mat, z, tag, x0: cx - rx, x1: cx + rx, y0: cy - ry, y1: cy + ry, dome: [cx, cy, rx, ry], has: (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 };
}

/** 톱니처럼 들쭉날쭉한 고리 판 */
function ring(n: number, r: number, ky: number, off: number, notch: number): number[] {
  const p: number[] = [];
  for (let i = 0; i < n; i++) {
    const q = r * (i % 2 ? notch : 1);
    p.push(Math.cos((i / n) * TAU + off) * q, Math.sin((i / n) * TAU + off) * q * ky);
  }
  return p;
}

const sorted = (parts: ShipPart[]): ShipPart[] => parts.map((p, i) => ({ ...p, z: p.z + i * 1e-4 })).sort((a, b) => b.z - a.z);
const sickle = (t: number): number => Math.sin(Math.PI * t);

// ─── 등급별 모양 ───

const scoutSmall: ShipShape = {
  // 앞으로 휜 낫 한 자루와 외눈
  parts: sorted([
    band(0, 0.1, (t) => 0.98 - 0.52 * sickle(t), (t) => 1.04 + 0.18 * sickle(t), Math.PI * 0.86, Math.PI * 2.14, 0.95, 'trim', 0.16, 'sickle'),
    band(0, 0.1, (t) => 1.0 - 0.38 * sickle(t), (t) => 1.0 + 0.02 * sickle(t), Math.PI * 0.95, Math.PI * 2.05, 0.95, 'hull', 0.24, 'sickle'),
    body([[-1.12, 0.05], [-0.7, 0.24], [0, 0.36], [0.55, 0.28], [0.84, 0.1]], 0.4, 'body'),
  ]),
  lights: [-2.5, -1.7, -0.9, 0.9, 1.7, 2.5].map((k) => [Math.sin(k * 0.52) * 0.86, 0.1 - Math.cos(k * 0.52) * 0.82] as const),
  core: [0, 0.2, 0.17],
  fit: { side: 0.9, stretch: 1.34, front: 0.84, nose: 0.90, bury: 0.72, cut: 0.42 },
  chunks: [
    { tags: ['sickle'], cx: 0.66, cy: -0.36, r: 0.86, clip: (x) => x - 0.14, solid: [1.1, 0.5] },
    { tags: ['body'], cx: 0, cy: 0.2, r: 0.72, clip: (_x, y) => y + 0.42, solid: [0.9, 0.5] },
  ],
};

const scoutLarge: ShipShape = {
  // 앞뒤로 벌린 날개 두 쌍과 세 갈래 뿔
  parts: sorted([
    ...both([0.2, -0.35, 0.75, -0.95, 1.32, -0.8, 1.0, -0.45, 0.3, 0.1], 'trim', 0.14, 'wing'),
    ...both([0.25, 0.0, 0.95, -0.12, 1.22, 0.55, 0.92, 1.0, 0.86, 0.5, 0.3, 0.42], 'hull', 0.24, 'wing'),
    ...both([0.14, 0.5, 0.34, 0.55, 0.3, 1.12], 'trim', 0.12, 'horn'),
    body([[-0.95, 0.08], [-0.5, 0.3], [0.1, 0.42], [0.6, 0.3], [0.95, 0.06]], 0.5, 'body'),
  ]),
  lights: [[-0.95, -0.72], [-0.6, -0.6], [0.6, -0.6], [0.95, -0.72], [0.98, 0.6], [-0.98, 0.6]],
  core: [0, 0.12, 0.16],
  fit: { side: 0.78, stretch: 1.4, front: 1.12, nose: 0.94, bury: 0.78, cut: 0.42 },
  chunks: [
    { tags: ['wingR'], cx: 0.78, cy: 0.02, r: 1.08, clip: (x) => x - 0.3, solid: [1.3, 0.6] },
    { tags: ['body', 'horn'], cx: 0, cy: 0.5, r: 0.72, clip: (_x, y) => y + 0.1, solid: [0.9, 0.55] },
    { tags: ['wingL'], cx: -0.84, cy: -0.5, r: 0.62, clip: (x, y) => Math.min(-x - 0.3, -y - 0.08), solid: [0.6, 0.6] },
  ],
};

const hunter: ShipShape = {
  // 앞으로 길게 뻗은 두 갈래 바늘과 뒤로 벌린 안테나
  parts: sorted([
    ...both([0.12, -0.3, 0.44, -0.2, 0.46, 0.5, 0.34, 1.62, 0.26, 0.6, 0.14, 0.4], 'trim', 0.2, 'needle'),
    ...both([0.1, -0.4, 0.9, -1.2, 1.02, -1.06, 0.3, -0.1], 'hull', 0.12, 'antenna'),
    ...both([0.3, -0.16, 0.8, -0.2, 0.86, 0.14, 0.3, 0.18], 'hull', 0.21, 'side'),
    body([[-0.95, 0.06], [-0.6, 0.24], [0.1, 0.32], [0.75, 0.18], [0.86, 0.06]], 0.46, 'body'),
  ]),
  lights: [[-0.86, -1.02], [0.86, -1.02], [0.6, -0.76], [-0.6, -0.76]],
  core: [0, 0.08, 0.15],
  fit: { side: 0.88, stretch: 1.1, front: 1.62, nose: 0.96, bury: 0.78, cut: 0.5 },
  chunks: [
    { tags: ['needleR', 'sideR'], cx: 0.5, cy: 0.62, r: 1.1, clip: (x, y) => Math.min(x - 0.2, y + 0.22), solid: [1.6, 0.4] },
    { tags: ['antennaL', 'sideL'], cx: -0.6, cy: -0.55, r: 0.82, clip: (x) => -x - 0.2, solid: [0.9, 0.6] },
    { tags: ['body'], cx: 0, cy: -0.1, r: 0.9, solid: [1.3, 0.45] },
  ],
};

const hookAt = (i: number): number[] => {
  const a = Math.PI / 6 + (i / 3) * TAU + Math.PI;
  const at = (d: number, rr: number): number[] => [Math.cos(a + d) * rr, Math.sin(a + d) * rr * 0.86];
  return [...at(-0.3, 0.85), ...at(-0.22, 1.25), ...at(0.12, 1.5), ...at(0.02, 1.18), ...at(0.3, 0.85)];
};
const spokeAt = (i: number): number[] => {
  const a = Math.PI / 2 + (i / 3) * TAU;
  const c = Math.cos(a);
  const n = Math.sin(a) * 0.84;
  return [c * 0.5 - n * 0.06, n * 0.5 + c * 0.06, c * 0.5 + n * 0.06, n * 0.5 - c * 0.06, n * 0.05, -c * 0.05, -n * 0.05, c * 0.05];
};
/** 고리에서 각도 mid 둘레 half 만큼만 남긴다 */
const sector = (mid: number, half: number) => (x: number, y: number): number => {
  const d = Math.abs(((((Math.atan2(y / 0.84, x) - mid) % TAU) + TAU + Math.PI) % TAU) - Math.PI);
  return (half - d) * Math.hypot(x, y);
};

const abductor: ShipShape = {
  // 가운데가 뚫린 고리와 바깥 갈고리 셋
  parts: sorted([
    ...[0, 1, 2].map((i) => poly(hookAt(i), 'trim', 0.16, `hook${i}`)),
    band(0, 0, () => 0.44, () => 1.02, 0, TAU, 0.84, 'hull', 0.26, 'ring'),
    band(0, 0, () => 0.68, () => 0.78, 0, TAU, 0.84, 'trim', 0.3, 'ring'),
    band(0, 0, () => 0.42, () => 0.49, 0, TAU, 0.84, 'lit', 0.14, 'ring'),
    ...[0, 1, 2].map((i) => poly(spokeAt(i), 'frame', 0.1, 'spoke')),
  ]),
  lights: Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * TAU) * 0.9, Math.sin((i / 12) * TAU) * 0.9 * 0.84] as const),
  core: [0, 0, 0.15],
  fit: { side: 0.8, stretch: 1.2, front: 1.29, nose: 0.97, bury: 0.80, cut: 0.52 },
  chunks: [
    { tags: ['ring', 'hook1'], cx: 0.62, cy: -0.42, r: 0.98, clip: sector(-Math.PI / 6, 0.8), solid: [0.6, 1.1] },
    { tags: ['ring'], cx: -0.6, cy: 0.3, r: 0.8, clip: sector(Math.PI * 0.85, 0.6), solid: [0.9, 0.5] },
    { tags: ['hook2', 'ring'], cx: 0, cy: 0.98, r: 0.62, clip: (_x, y) => y - 0.6, solid: [0.5, 0.7] },
  ],
};

const PODS = [[-0.62, 0.92, 0.85], [0, 1.06, 1], [0.58, 0.88, 0.85]] as const;
const SEGMENTS = [[-1.0, 0.42, 0.18], [-0.62, 0.68, 0.24], [-0.2, 0.8, 0.28], [0.22, 0.78, 0.28], [0.62, 0.62, 0.24]] as const;

const transport: ShipShape = {
  // 마디진 갑각과 양옆 화물 주머니
  parts: sorted([
    ...PODS.flatMap(([y, x, k], i) => [
      ...both([0.5, y - 0.1, x + 0.3 * k, y - 0.16, x + 0.36 * k, y + 0.02, 0.5, y + 0.12], 'frame', 0.08, `pod${i}`),
      disc(x, y, 0.26 * k, 0.23 * k, 'pod', 0.3 * k, `pod${i}R`),
      disc(-x, y, 0.26 * k, 0.23 * k, 'pod', 0.3 * k, `pod${i}L`),
      disc(x, y, 0.09 * k, 0.09 * k, 'lit', 0.4 * k, `pod${i}R`),
      disc(-x, y, 0.09 * k, 0.09 * k, 'lit', 0.4 * k, `pod${i}L`),
    ]),
    ...SEGMENTS.map(([y, w, z], i) => poly([-w, y - 0.02, -w * 0.72, y - 0.22, w * 0.72, y - 0.22, w, y - 0.02, w * 0.86, y + 0.24, 0, y + 0.36, -w * 0.86, y + 0.24], 'hull', z + i * 0.004, `seg${i}`)),
    poly([-0.06, -1.1, 0.06, -1.1, 0.08, 0.7, -0.08, 0.7], 'trim', 0.36, 'spine'),
    poly([-0.4, 0.78, 0.4, 0.78, 0.24, 1.08, -0.24, 1.08], 'trim', 0.2, 'head'),
  ]),
  lights: [],
  core: [0, 0.84, 0.13],
  fit: { side: 0.76, stretch: 1.5, front: 1.08, nose: 0.92, bury: 0.82, cut: 0.44 },
  chunks: [
    { tags: ['pod1R', 'seg2'], cx: 0.86, cy: -0.02, r: 0.62, clip: (x) => x - 0.42, solid: [0.5, 0.8] },
    { tags: ['seg3', 'seg2', 'spine'], cx: 0, cy: 0.16, r: 0.92, clip: (_x, y) => Math.min(y + 0.36, 0.56 - y), solid: [0.55, 1.4] },
    { tags: ['seg0', 'seg1', 'spine', 'pod0L'], cx: -0.2, cy: -0.72, r: 1.02, clip: (_x, y) => -0.3 - y, solid: [0.6, 1.2] },
    { tags: ['pod2L'], cx: -0.9, cy: 0.58, r: 0.44, clip: (x) => -x - 0.56, solid: [0.4, 0.5] },
  ],
};

const warship: ShipShape = {
  // 앞으로 내민 충각 셋과 넓은 도끼날 날개, 겹갑판
  parts: sorted([
    ...both([0.1, -0.62, 0.8, -0.8, 1.42, -0.42, 1.5, 0.3, 1.2, 0.72, 1.08, 0.22, 0.62, 0.12, 0.2, 0.36], 'trim', 0.15, 'axe'),
    ...both([0.1, -0.5, 0.78, -0.62, 1.22, -0.3, 1.26, 0.12, 0.9, 0.02, 0.5, 0.0, 0.2, 0.3], 'hull', 0.28, 'axe'),
    ...both([0.26, 0.2, 0.52, 0.16, 0.5, 0.7, 0.38, 1.22, 0.3, 0.7], 'trim', 0.2, 'ram'),
    ...both([0.3, -0.66, 0.52, -0.7, 0.62, -1.1, 0.44, -0.98], 'hull', 0.12, 'fin'),
    body([[-1.08, 0.16], [-0.7, 0.32], [0, 0.42], [0.6, 0.28], [1.05, 0.14], [1.34, 0.03]], 0.5, 'body'),
    poly([-0.1, -0.95, 0.1, -0.95, 0.14, -0.2, -0.14, -0.2], 'trim', 0.62, 'body'),
  ]),
  lights: [[-1.3, 0.3], [-1.32, -0.1], [-0.95, -0.55], [0.95, -0.55], [1.32, -0.1], [1.3, 0.3]],
  core: [0, 0.14, 0.16],
  fit: { side: 0.7, stretch: 1.5, front: 1.34, nose: 0.94, bury: 0.80, cut: 0.5 },
  chunks: [
    { tags: ['axeR'], cx: 0.9, cy: -0.05, r: 0.98, clip: (x) => x - 0.36, solid: [1.0, 0.8] },
    { tags: ['body', 'ram'], cx: 0, cy: 0.78, r: 0.76, clip: (_x, y) => y - 0.14, solid: [1.0, 0.7] },
    { tags: ['axeL', 'finL'], cx: -0.86, cy: -0.36, r: 0.9, clip: (x, y) => Math.min(-x - 0.3, 0.14 - y), solid: [0.7, 0.9] },
    { tags: ['body', 'fin'], cx: 0, cy: -0.66, r: 0.66, clip: (_x, y) => -0.16 - y, solid: [0.8, 0.7] },
  ],
};

const SPIRES = [[0, 1.6], [180, 1.6], [-52, 1.5], [-128, 1.5], [-90, 1.3]] as const;
const spireAt = (deg: number, long: number): number[] => {
  const a = (deg * Math.PI) / 180;
  const at = (d: number, rr: number): number[] => [Math.cos(a + d) * rr, Math.sin(a + d) * rr * 0.9];
  return [...at(-0.24, 0.75), ...at(-0.09, 1.15), ...at(0, long), ...at(0.09, 1.15), ...at(0.24, 0.75)];
};

const command: ShipShape = {
  // 톱니처럼 갈라진 갑판 위에 겹겹이 솟은 왕관, 앞으로 벌린 큰 턱, 뒤로 뻗은 첨탑
  parts: sorted([
    ...SPIRES.map(([deg, long], i) => poly(spireAt(deg, long), 'trim', 0.22, `spire${i}`)),
    ...both([0.3, 0.5, 0.78, 0.5, 1.02, 0.86, 0.86, 1.3, 0.34, 1.52, 0.62, 1.16, 0.62, 0.9], 'trim', 0.24, 'jaw'),
    ...both([0.5, 0.62, 0.72, 0.6, 0.86, 0.88, 0.76, 1.1], 'hull', 0.3, 'jaw'),
    poly(ring(20, 1.12, 0.84, TAU / 40, 0.86), 'hull', 0.2, 'deck'),
    poly(ring(16, 0.86, 0.84, 0, 0.84), 'trim', 0.26, 'deck'),
    poly(ring(16, 0.78, 0.84, 0, 0.84), 'hull', 0.4, 'crown'),
    poly(ring(6, 0.5, 0.86, 0, 1), 'trim', 0.43, 'crown'),
    poly(ring(6, 0.44, 0.86, 0, 1), 'hull', 0.56, 'crown'),
  ]),
  lights: Array.from({ length: 10 }, (_, i) => [Math.cos(((i + 0.25) / 10) * TAU) * 0.94, Math.sin(((i + 0.25) / 10) * TAU) * 0.94 * 0.84] as const),
  core: [0, 0, 0.2],
  fit: { side: 0.68, stretch: 1.28, front: 1.52, nose: 0.94, bury: 0.82, cut: 0.52 },
  chunks: [
    { tags: ['spire0', 'deck'], cx: 1.08, cy: 0, r: 0.72, clip: (x) => x - 0.62, solid: [0.4, 0.9] },
    { tags: ['crown'], cx: 0.1, cy: 0.1, r: 0.84, clip: (x, y) => x * 0.8 + y * 0.6 + 0.2, solid: [0.9, 0.9] },
    { tags: ['jawR'], cx: 0.68, cy: 1.0, r: 0.66, solid: [0.9, 0.5] },
    { tags: ['spire4', 'deck', 'spire3'], cx: -0.2, cy: -0.86, r: 0.84, clip: (_x, y) => -0.5 - y, solid: [0.5, 1.1] },
    { tags: ['deck', 'spire1'], cx: -0.98, cy: 0.1, r: 0.86, clip: (x) => -x - 0.5, solid: [0.9, 0.7] },
  ],
};

export const SHIPS: Readonly<Record<UfoClass, ShipShape>> = { scoutSmall, scoutLarge, hunter, abductor, transport, warship, command };
