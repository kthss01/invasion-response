// 외계 비행체 그림: 작은 비행체 5종과 등급별 모선 7종, 포탑·출격구 부품.
// 외형은 모두 자체 디자인이다. 공통 언어는 "흑요석 갑각 + 발광 틈"이고, 등급마다 몸의 형태가 다르다
// (낫·세 갈래·열린 고리·마디 갑각·도끼·왕관·두 갈래 바늘). 원작 비행체의 모양을 쓰지 않는다.
import type { EscortKind } from '../../content/airWaves';
import type { UfoClass } from '../../squad/contract';
import { Mesh, addOutline, cellFor, glow, hash, matte, pose, renderMesh, type Material, type PixelImage } from './airPixels';

const TAU = Math.PI * 2;
export const ESCORT_DIRS = 32;

const A = {
  shell: matte('#150f1f', '#2a1f3b', '#46355e', '#6d568a', '#a48fc0'),
  shellDeep: matte('#0c0914', '#181224', '#291f3a', '#403256', '#6a5886'),
  magenta: matte('#3a1540', '#672a72', '#9c42a8', '#cc6ad4', '#f3b4f5'),
  olive: matte('#1a2212', '#334220', '#54692f', '#7f9a42', '#bcd572'),
  steel: matte('#0e2030', '#1c3d56', '#356585', '#5f9bbd', '#b5e2f2'),
  rust: matte('#1d1016', '#3d2029', '#663440', '#94505a', '#cf8a88'),
  gun: matte('#0c0d12', '#181a22', '#2a2d38', '#434856', '#6d7484'),
  scorch: matte('#060507', '#0d0b0e', '#171317', '#241c1f', '#332829'),
  lime: glow('#a6ff4d'),
  limeDim: glow('#5d9a2c'),
  limeCore: glow('#f4ffe0'),
  red: glow('#ff5d6c'),
  redDim: glow('#7a2433'),
  blue: glow('#7fd4ff'),
  blueCore: glow('#e8fbff'),
  amber: glow('#ffb547'),
  ember: glow('#ff7a36'),
  emberDim: glow('#a83a1e'),
};

// ─── 작은 비행체 ───

/** 돌격정: 앞으로 휜 낫 두 자루를 단 좁은 화살. 꽁무니가 밝게 탄다 */
function rusher(f: number): Mesh {
  const m = new Mesh();
  const h = new Mesh();
  h.plate([-9, 1, 1, 1, 0, 8, 6, 13, 18, 12, 10, 17, -1, 16, -9, 9], -1, 1.8, A.magenta, 0.8);
  m.addMirrored(h, 'y');
  m.body([[18, 0.6, 0.6, 1], [8, 3.4, 3, 1.2], [-4, 4.6, 4, 1.4], [-13, 2.4, 2.2, 1]], A.shell, 7);
  m.plate([7, -1.3, 7, 1.3, -5, 2, -5, -2], 4.6, 6, A.lime);
  m.plate([-12, -2.2, -12, 2.2, f % 2 ? -21 : -17, 0], 0, 1.4, f % 2 ? A.lime : A.limeDim);
  return m;
}

/** 사격정: 넓적한 게딱지, 앞으로 나온 굵은 포신, 양옆 집게 */
function gunship(f: number): Mesh {
  const m = new Mesh();
  const h = new Mesh();
  const p = f % 2;
  h.plate([3, 8, 9, 13 + p, 19, 11 + p, 14, 15 + p, 6, 18 + p, -3, 13], -1, 1.6, A.olive, 0.8);
  h.plate([-6, 7, -16, 13, -13, 6], -1, 1.4, A.shell, 0.4);
  m.addMirrored(h, 'y');
  m.dome(-1, 0, 11.5, 11, 0, 6.4, A.olive, 12, 3);
  m.body([[2, 3, 2.8, 4.6], [13, 2.6, 2.4, 4], [14, 3.2, 3, 4], [19, 3, 2.8, 4]], A.gun, 7);
  m.plate([18, -1.6, 21, -1.6, 21, 1.6, 18, 1.6], 4, 6.6, A.red);
  m.dome(-5, 0, 3.2, 3.2, 6, 1.8, A.red, 8, 2);
  return m;
}

/** 군집 드론: 지느러미 셋 달린 작은 구슬 (프레임마다 돈다) */
function swarm(f: number): Mesh {
  const m = new Mesh();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + (f / 4) * (TAU / 3);
    const at = (r: number, d: number) => [Math.cos(a + d) * r, Math.sin(a + d) * r];
    m.plate([...at(3, -0.6), ...at(10, 0.1), ...at(8, 0.55), ...at(3, 0.7)], 0, 1.4, A.shell, 0.3);
  }
  m.dome(0, 0, 5, 5, 1, 4, A.olive, 8, 2);
  m.dome(0, 0, 2.6, 2.6, 5, 1.6, A.lime, 6, 1);
  return m;
}

/** 방패정: 두꺼운 육각 갑판과 바깥을 감싼 세 조각 방패, 가운데 푸른 발생기 */
function shieldCraft(f: number): Mesh {
  const m = new Mesh();
  const hexPts: number[] = [];
  for (let i = 0; i < 6; i++) hexPts.push(Math.cos((i / 6) * TAU) * 13, Math.sin((i / 6) * TAU) * 13);
  m.plate(hexPts, -2, 3, A.steel, 3);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    m.band(0, 0, () => 15, () => 20, a - 0.75, a + 0.75, 0, 4, A.steel, 6);
    m.band(0, 0, () => 17, () => 18.4, a - 0.55, a + 0.55, 4.4, 0.8, f % 2 ? A.blue : A.blueCore, 5);
  }
  m.dome(0, 0, 6.4, 6.4, 3, 4, A.blue, 10, 2);
  m.dome(0, 0, 3, 3, 7, 1.4, A.blueCore, 8, 1);
  return m;
}

/** 기뢰: 굵은 가시 여덟 개가 난 공, 가운데 점화등이 깜박인다 */
function mine(f: number): Mesh {
  const m = new Mesh();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const at = (r: number, d: number) => [Math.cos(a + d) * r, Math.sin(a + d) * r];
    m.plate([...at(5, -0.5), ...at(14, 0), ...at(5, 0.5)], 0, 2, A.shell, 0.2);
  }
  m.dome(0, 0, 8, 8, 0, 6, A.rust, 10, 3);
  m.dome(0, 0, 3.4, 3.4, 5.4, 2, f % 2 ? A.redDim : A.red, 8, 1);
  return m;
}

export const ESCORT_ART: Record<EscortKind, { cell: number; frames: number; dirs: number; build: (f: number) => Mesh }> = {
  rusher: { cell: cellFor(46), frames: 2, dirs: ESCORT_DIRS, build: rusher },
  gunship: { cell: cellFor(50), frames: 2, dirs: ESCORT_DIRS, build: gunship },
  swarm: { cell: cellFor(24), frames: 4, dirs: 1, build: swarm },
  shield: { cell: cellFor(46), frames: 2, dirs: 8, build: shieldCraft },
  mine: { cell: cellFor(32), frames: 2, dirs: 1, build: mine },
};

const escortMeshes = new Map<string, Mesh>();

export function renderEscort(kind: EscortKind, frame: number, dir: number): PixelImage {
  const def = ESCORT_ART[kind];
  const key = `${kind}:${frame}`;
  let m = escortMeshes.get(key);
  if (!m) {
    m = def.build(frame);
    escortMeshes.set(key, m);
  }
  // 방패정은 세 갈래 대칭이라 1/3 바퀴만 나눠 굽는다
  const turn = kind === 'shield' ? TAU / 3 : TAU;
  return renderMesh(m, pose((dir / def.dirs) * turn), def.cell);
}

// ─── 모선 ───

export const BOSS_FRAMES = 4;
export const BOSS_DAMAGES = 3;
/** 기울기 5단계: 가운데(2)가 수평, 0·4 는 추락용 큰 기울기 */
export const BOSS_TILTS = 5;
const TILT = [-0.62, -0.2, 0, 0.2, 0.62];

interface BossStyle {
  hull: Material;
  trim: Material;
  light: Material;
  dim: Material;
  core: Material;
}

const STYLE: Record<UfoClass, BossStyle> = {
  scoutSmall: { hull: A.shell, trim: A.magenta, light: A.lime, dim: glow('#33501f'), core: A.limeCore },
  scoutLarge: { hull: matte('#11132a', '#212649', '#384071', '#5c669e', '#9aa6d6'), trim: A.magenta, light: A.lime, dim: glow('#33501f'), core: A.limeCore },
  abductor: { hull: matte('#0d1a26', '#19303f', '#2c4f60', '#4b7a8a', '#93c3cb'), trim: A.steel, light: A.blue, dim: glow('#1d4a62'), core: A.blueCore },
  transport: { hull: matte('#1c150e', '#38291a', '#5c452b', '#8a6c44', '#c9a872'), trim: matte('#2a1c10', '#51371d', '#80592e', '#b38446', '#e8bf7c'), light: A.amber, dim: glow('#6a4218'), core: glow('#fff0c8') },
  warship: { hull: matte('#170c12', '#2d1821', '#4b2a34', '#754550', '#b07d82'), trim: matte('#3d1018', '#6e1e29', '#a5343f', '#d85a5f', '#ffa59c'), light: glow('#ff8a5c'), dim: glow('#6e2a1a'), core: glow('#ffe6d0') },
  command: { hull: matte('#0f0b1c', '#1f1736', '#352857', '#574583', '#9181c0'), trim: matte('#33104d', '#5e2189', '#9038c8', '#c268f0', '#eebcff'), light: glow('#ff5dc8'), dim: glow('#6a1f55'), core: glow('#ffe3f6') },
  hunter: { hull: matte('#10180f', '#202f1d', '#374d30', '#587549', '#97b67d'), trim: A.olive, light: glow('#e8ff5c'), dim: glow('#59651f'), core: glow('#fbffd8') },
};

/** 갑각 가장자리를 따라 도는 불빛 */
function lights(m: Mesh, s: BossStyle, frame: number, pts: readonly (readonly [number, number, number])[], size: number): void {
  pts.forEach(([x, y, z], i) => m.plate([x - size, y - size, x + size, y - size, x + size, y + size, x - size, y + size], z, z + 0.8, (i + frame) % 4 === 0 ? s.core : (i + frame) % 2 === 0 ? s.light : s.dim));
}

function mirrorX(m: Mesh, build: (half: Mesh) => void): void {
  const half = new Mesh();
  build(half);
  m.addMirrored(half, 'x');
}

/** 반지름 1 기준 점 목록을 r 배 한다 */
function sc(r: number, pts: readonly number[]): number[] {
  return pts.map((v) => v * r);
}

/** 앞(+y)을 보는 핵: 어두운 테두리 안에서 뛰는 눈 */
function core(m: Mesh, s: BossStyle, x: number, y: number, r: number, z: number, frame: number): void {
  const pulse = [1, 1.12, 1, 0.86][frame % 4];
  m.dome(x, y, r * 1.5, r * 1.5, z, r * 0.5, A.gun, 12, 2);
  m.dome(x, y, r * pulse, r * pulse, z + r * 0.45, r * 0.5, s.light, 10, 2);
  m.dome(x, y, r * 0.45, r * 0.45, z + r, r * 0.3, s.core, 8, 1);
}

/** 몸통을 y 축으로 눕힌 body (단면 [y, 반폭, 반높이, 중심 높이]) */
function hullY(m: Mesh, r: number, sections: readonly (readonly [number, number, number, number])[], mat: Material, seg = 10): void {
  const t = new Mesh();
  t.body(sections.map(([y, w, h, z]) => [y * r, w * r, h * r, z * r]), mat, seg);
  for (let i = 0; i < t.pos.length; i += 3) {
    const x = t.pos[i];
    t.pos[i] = t.pos[i + 1];
    t.pos[i + 1] = x;
  }
  m.add(t);
}

type BossBuilder = (m: Mesh, r: number, s: BossStyle, f: number) => void;

const BUILD: Record<UfoClass, BossBuilder> = {
  /** 소형 정찰선: 앞으로 휜 낫 한 자루와 외눈 */
  scoutSmall(m, r, s, f) {
    const width = (t: number) => Math.sin(Math.PI * t);
    m.band(0, 0.1 * r, (t) => r * (0.98 - 0.52 * width(t)), (t) => r * (1.04 + 0.18 * width(t)), Math.PI * 0.86, Math.PI * 2.14, 0, r * 0.16, s.trim, 22, 0.95);
    m.band(0, 0.1 * r, (t) => r * (1.0 - 0.38 * width(t)), (t) => r * (1.0 + 0.02 * width(t)), Math.PI * 0.95, Math.PI * 2.05, r * 0.14, r * 0.1, s.hull, 20, 0.95);
    hullY(m, r, [[-1.12, 0.05, 0.05, 0.1], [-0.7, 0.24, 0.18, 0.14], [0, 0.36, 0.3, 0.16], [0.55, 0.28, 0.22, 0.12], [0.84, 0.1, 0.1, 0.08]], s.hull);
    lights(m, s, f, [-2.5, -1.7, -0.9, 0.9, 1.7, 2.5].map((k) => [Math.sin(k * 0.52) * r * 0.86, 0.1 * r - Math.cos(k * 0.52) * r * 0.82, r * 0.26] as const), r * 0.045);
    core(m, s, 0, r * 0.2, r * 0.17, r * 0.4, f);
  },
  /** 대형 정찰선: 앞뒤로 벌린 날개 두 쌍과 세 갈래 뿔 */
  scoutLarge(m, r, s, f) {
    mirrorX(m, (h) => {
      h.plate(sc(r, [0.2, -0.35, 0.75, -0.95, 1.32, -0.8, 1.0, -0.45, 0.3, 0.1]), 0, r * 0.14, s.trim, r * 0.06);
      h.plate(sc(r, [0.25, 0.0, 0.95, -0.12, 1.22, 0.55, 0.92, 1.0, 0.86, 0.5, 0.3, 0.42]), r * 0.04, r * 0.2, s.hull, r * 0.07);
      h.plate(sc(r, [0.14, 0.5, 0.34, 0.55, 0.3, 1.12]), 0, r * 0.12, s.trim, r * 0.03);
    });
    hullY(m, r, [[-0.95, 0.08, 0.06, 0.12], [-0.5, 0.3, 0.2, 0.18], [0.1, 0.42, 0.34, 0.2], [0.6, 0.3, 0.22, 0.16], [0.95, 0.06, 0.06, 0.1]], s.hull);
    lights(m, s, f, [[-0.95, -0.72, 0.16], [-0.6, -0.6, 0.16], [0.6, -0.6, 0.16], [0.95, -0.72, 0.16], [0.98, 0.6, 0.22], [-0.98, 0.6, 0.22]].map(([x, y, z]) => [x * r, y * r, z * r] as const), r * 0.045);
    core(m, s, 0, r * 0.12, r * 0.16, r * 0.5, f);
  },
  /** 포획선: 가운데가 뚫린 고리와 바깥 갈고리 셋. 구멍 안에서 견인 광선이 빛난다 */
  abductor(m, r, s, f) {
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 6 + (i / 3) * TAU + Math.PI;
      const at = (d: number, rr: number) => [Math.cos(a + d) * rr * r, Math.sin(a + d) * rr * r * 0.86];
      m.plate([...at(-0.3, 0.85), ...at(-0.22, 1.25), ...at(0.12, 1.5), ...at(0.02, 1.18), ...at(0.3, 0.85)], 0, r * 0.16, s.trim, r * 0.04);
    }
    m.band(0, 0, () => r * 0.44, () => r * 1.02, 0, TAU, 0, r * 0.26, s.hull, 26, 0.84);
    m.band(0, 0, () => r * 0.68, () => r * 0.78, 0, TAU, r * 0.24, r * 0.05, s.trim, 26, 0.84);
    m.band(0, 0, () => r * 0.42, () => r * 0.49, 0, TAU, r * 0.1, r * 0.04, s.light, 22, 0.84);
    const pts: [number, number, number][] = [];
    for (let i = 0; i < 12; i++) pts.push([Math.cos((i / 12) * TAU) * r * 0.9, Math.sin((i / 12) * TAU) * r * 0.9 * 0.84, r * 0.17]);
    lights(m, s, f, pts, r * 0.035);
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i / 3) * TAU;
      const [c, n] = [Math.cos(a), Math.sin(a) * 0.84];
      m.plate([c * r * 0.5 - n * r * 0.06, n * r * 0.5 + c * r * 0.06, c * r * 0.5 + n * r * 0.06, n * r * 0.5 - c * r * 0.06, n * r * 0.05, -c * r * 0.05, -n * r * 0.05, c * r * 0.05], r * 0.02, r * 0.1, s.hull);
    }
    core(m, s, 0, 0, r * 0.15, r * 0.08, f);
  },
  /** 수송선: 마디진 갑각과 양옆 화물 주머니 */
  transport(m, r, s, f) {
    mirrorX(m, (h) => {
      for (const [y, x, k] of [[-0.62, 0.92, 0.85], [0, 1.06, 1], [0.58, 0.88, 0.85]] as const) {
        h.plate(sc(r, [0.5, y - 0.1, x + 0.3 * k, y - 0.16, x + 0.36 * k, y + 0.02, 0.5, y + 0.12]), 0, r * 0.08, A.gun, r * 0.02);
        h.dome(x * r, y * r, r * 0.26 * k, r * 0.23 * k, 0, r * 0.26 * k, s.trim, 12, 3);
        h.dome(x * r, y * r, r * 0.09 * k, r * 0.09 * k, r * 0.24 * k, r * 0.05, (f + Math.round(y * 2) + 4) % 4 < 2 ? s.light : s.dim, 8, 1);
      }
    });
    const seg: [number, number, number][] = [[-1.0, 0.42, 0.18], [-0.62, 0.68, 0.24], [-0.2, 0.8, 0.28], [0.22, 0.78, 0.28], [0.62, 0.62, 0.24]];
    for (const [y, w, z] of seg) m.plate(sc(r, [-w, y - 0.02, -w * 0.72, y - 0.22, w * 0.72, y - 0.22, w, y - 0.02, w * 0.86, y + 0.24, 0, y + 0.36, -w * 0.86, y + 0.24]), r * (z - 0.24), r * z, s.hull, r * 0.09);
    m.plate(sc(r, [-0.06, -1.1, 0.06, -1.1, 0.08, 0.7, -0.08, 0.7]), r * 0.26, r * 0.36, s.trim, r * 0.02);
    m.plate(sc(r, [-0.4, 0.78, 0.4, 0.78, 0.24, 1.08, -0.24, 1.08]), 0, r * 0.2, s.trim, r * 0.05);
    core(m, s, 0, r * 0.84, r * 0.13, r * 0.18, f);
  },
  /** 전투함: 앞으로 내민 충각 셋과 넓은 도끼날 날개, 겹갑판 */
  warship(m, r, s, f) {
    mirrorX(m, (h) => {
      h.plate(sc(r, [0.1, -0.62, 0.8, -0.8, 1.42, -0.42, 1.5, 0.3, 1.2, 0.72, 1.08, 0.22, 0.62, 0.12, 0.2, 0.36]), 0, r * 0.15, s.trim, r * 0.06);
      h.plate(sc(r, [0.1, -0.5, 0.78, -0.62, 1.22, -0.3, 1.26, 0.12, 0.9, 0.02, 0.5, 0.0, 0.2, 0.3]), r * 0.13, r * 0.28, s.hull, r * 0.07);
      h.plate(sc(r, [0.26, 0.2, 0.52, 0.16, 0.5, 0.7, 0.38, 1.22, 0.3, 0.7]), r * 0.05, r * 0.2, s.trim, r * 0.05);
      h.plate(sc(r, [0.3, -0.66, 0.52, -0.7, 0.62, -1.1, 0.44, -0.98]), 0, r * 0.12, s.hull, r * 0.03);
    });
    hullY(m, r, [[-1.08, 0.16, 0.1, 0.12], [-0.7, 0.32, 0.24, 0.2], [0, 0.42, 0.36, 0.26], [0.6, 0.28, 0.26, 0.22], [1.05, 0.14, 0.12, 0.14], [1.34, 0.03, 0.03, 0.1]], s.hull);
    m.plate(sc(r, [-0.1, -0.95, 0.1, -0.95, 0.14, -0.2, -0.14, -0.2]), r * 0.46, r * 0.62, s.trim, r * 0.03);
    lights(m, s, f, [[-1.3, 0.3, 0.16], [-1.32, -0.1, 0.18], [-0.95, -0.55, 0.18], [0.95, -0.55, 0.18], [1.32, -0.1, 0.18], [1.3, 0.3, 0.16]].map(([x, y, z]) => [x * r, y * r, z * r] as const), r * 0.045);
    core(m, s, 0, r * 0.14, r * 0.16, r * 0.58, f);
  },
  /** 지휘함: 톱니처럼 갈라진 갑판 위에 겹겹이 솟은 왕관, 앞으로 벌린 큰 턱, 뒤로 뻗은 첨탑 */
  command(m, r, s, f) {
    // 옆·뒤 첨탑 다섯 (앞쪽은 턱이 차지한다)
    for (const [deg, long] of [[0, 1.6], [180, 1.6], [-52, 1.5], [-128, 1.5], [-90, 1.3]] as const) {
      const a = (deg * Math.PI) / 180;
      const at = (d: number, rr: number) => [Math.cos(a + d) * rr * r, Math.sin(a + d) * rr * r * 0.9];
      m.plate([...at(-0.24, 0.75), ...at(-0.09, 1.15), ...at(0, long), ...at(0.09, 1.15), ...at(0.24, 0.75)], r * 0.02, r * 0.22, s.trim, r * 0.03);
      const tip = at(0, long - 0.16);
      m.dome(tip[0], tip[1], r * 0.05, r * 0.05, r * 0.18, r * 0.06, (deg + f) % 2 ? s.light : s.core, 8, 1);
    }
    mirrorX(m, (h) => {
      h.plate(sc(r, [0.3, 0.5, 0.78, 0.5, 1.02, 0.86, 0.86, 1.3, 0.34, 1.52, 0.62, 1.16, 0.62, 0.9]), r * 0.02, r * 0.24, s.trim, r * 0.06);
      h.plate(sc(r, [0.5, 0.62, 0.72, 0.6, 0.86, 0.88, 0.76, 1.1]), r * 0.22, r * 0.3, s.hull, r * 0.03);
    });
    const ring = (n: number, rr: number, ky: number, off: number, notch = 1) => {
      const p: number[] = [];
      for (let i = 0; i < n; i++) {
        const q = rr * (i % 2 ? notch : 1) * r;
        p.push(Math.cos((i / n) * TAU + off) * q, Math.sin((i / n) * TAU + off) * q * ky);
      }
      return p;
    };
    m.plate(ring(20, 1.12, 0.84, TAU / 40, 0.86), 0, r * 0.2, s.hull, r * 0.05);
    m.plate(ring(16, 0.86, 0.84, 0, 0.84), r * 0.19, r * 0.26, s.trim, r * 0.02);
    m.plate(ring(16, 0.78, 0.84, 0, 0.84), r * 0.25, r * 0.4, s.hull, r * 0.05);
    m.plate(ring(6, 0.5, 0.86, 0), r * 0.37, r * 0.43, s.trim, r * 0.02);
    m.plate(ring(6, 0.44, 0.86, 0), r * 0.42, r * 0.56, s.hull, r * 0.08);
    const pts: [number, number, number][] = [];
    for (let i = 0; i < 10; i++) pts.push([Math.cos(((i + 0.25) / 10) * TAU) * r * 0.94, Math.sin(((i + 0.25) / 10) * TAU) * r * 0.94 * 0.84, r * 0.2]);
    lights(m, s, f, pts, r * 0.035);
    core(m, s, 0, 0, r * 0.2, r * 0.54, f);
  },
  /** 위성 사냥선: 앞으로 길게 뻗은 두 갈래 바늘과 뒤로 벌린 안테나 */
  hunter(m, r, s, f) {
    mirrorX(m, (h) => {
      h.plate(sc(r, [0.12, -0.3, 0.44, -0.2, 0.46, 0.5, 0.34, 1.62, 0.26, 0.6, 0.14, 0.4]), 0, r * 0.2, s.trim, r * 0.05);
      h.plate(sc(r, [0.1, -0.4, 0.9, -1.2, 1.02, -1.06, 0.3, -0.1]), 0, r * 0.12, s.hull, r * 0.04);
      h.plate(sc(r, [0.3, -0.16, 0.8, -0.2, 0.86, 0.14, 0.3, 0.18]), 0, r * 0.2, s.hull, r * 0.06);
      h.plate(sc(r, [0.3, 1.2, 0.4, 1.2, 0.36, 1.5, 0.32, 1.5]), r * 0.16, r * 0.22, f % 2 ? s.light : s.core);
    });
    hullY(m, r, [[-0.95, 0.06, 0.06, 0.14], [-0.6, 0.24, 0.2, 0.18], [0.1, 0.32, 0.3, 0.2], [0.75, 0.18, 0.16, 0.14], [0.86, 0.06, 0.06, 0.1]], s.hull);
    lights(m, s, f, [[-0.86, -1.02, 0.12], [0.86, -1.02, 0.12], [0.6, -0.76, 0.12], [-0.6, -0.76, 0.12]].map(([x, y, z]) => [x * r, y * r, z * r] as const), r * 0.05);
    core(m, s, 0, r * 0.08, r * 0.15, r * 0.46, f);
  },
};

/** 손상 자리 (반지름 1 기준). 단계가 오르면 늘고 불씨가 보인다 */
const WOUNDS: [number, number, number][] = [
  [-0.62, -0.3, 0.24],
  [0.7, 0.18, 0.22],
  [0.2, -0.66, 0.2],
  [-0.3, 0.5, 0.26],
  [0.95, -0.3, 0.26],
  [-0.98, 0.16, 0.26],
  [0.36, 0.3, 0.2],
];

/** 손상 무늬를 2wu 칸 표로 미리 계산해 두고 찾아 쓴다 (면마다 거리를 다시 재지 않게) */
function woundPaint(r: number, damage: number, frame: number): ((x: number, y: number, m: Material) => Material | null) | undefined {
  if (damage <= 0) return undefined;
  const list = WOUNDS.slice(0, damage === 1 ? 3 : 7);
  const half = Math.ceil(r);
  const n = half * 2;
  const map = new Uint8Array(n * n); // 0 없음, 1 그을음, 2 불씨, 3 꺼져 가는 불씨, 4 꺼진 불빛 자리
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      const x = (gx - half + 0.5) * 2;
      const y = (gy - half + 0.5) * 2;
      for (let i = 0; i < list.length; i++) {
        const [wx, wy, wr] = list[i];
        const d = Math.hypot(x / r - wx, y / r - wy) / wr;
        if (d > 1) continue;
        const h = hash(gx + i * 17, gy + 5);
        if (d < 0.5 && h > (damage > 1 ? 0.35 : 0.6)) map[gy * n + gx] = hash(i + frame * 7, gx) > 0.45 ? 2 : 3;
        else map[gy * n + gx] = d + (h - 0.5) * 0.4 < 0.8 ? 1 : 4;
        break;
      }
    }
  }
  return (x, y, m) => {
    const gx = Math.floor(x / 2) + half;
    const gy = Math.floor(y / 2) + half;
    if (gx < 0 || gy < 0 || gx >= n || gy >= n) return null;
    const v = map[gy * n + gx];
    if (v === 0) return null;
    if (v === 2) return A.ember;
    if (v === 3) return A.emberDim;
    if (m.glow) return damage > 1 ? A.scorch : null; // 부서진 자리의 불빛은 꺼진다
    return v === 1 ? A.scorch : null;
  };
}

/** 모선 그림이 차지하는 지름 (반지름 배수) */
export const BOSS_EXTENT = 3.5;

export function bossCell(radius: number): number {
  return cellFor(radius * BOSS_EXTENT, 2);
}

const bossMeshes = new Map<string, Mesh>();

export function bossMesh(cls: UfoClass, radius: number, frame: number): Mesh {
  const key = `${cls}:${radius}:${frame}`;
  let m = bossMeshes.get(key);
  if (!m) {
    m = new Mesh();
    BUILD[cls](m, radius, STYLE[cls], frame);
    bossMeshes.set(key, m);
  }
  return m;
}

export function renderBoss(cls: UfoClass, radius: number, frame: number, tilt: number, damage: number): PixelImage {
  // 모선은 화면을 기준으로 늘 아래(+y)를 본다. 기울기는 세로축을 따라 좌우로 준다
  const t = TILT[tilt] ?? 0;
  const c = Math.cos(t);
  const n = Math.sin(t);
  return renderMesh(bossMesh(cls, radius, frame), [c, 0, n, 0, 1, 0, -n, 0, c], bossCell(radius), { outline: 2, paint: woundPaint(radius, damage, frame) });
}

// ─── 공중 폭파 조각 ───
// 격추한 모선 그림(수평, 손상 2단계)을 그대로 여러 덩어리로 갈라 쓴다. 조각이 원래 선체의 색과 무늬를 지닌다.

/** 조각 하나가 도는 그림 수 */
export const CHUNK_ROTS = 12;
/** 부서지기 전 선체에 번지는 금의 단계 수 */
export const CRACK_LEVELS = 3;

/** 조각 하나: 모선 그림 중심에서 본 무게중심(아트 픽셀)과 둘러싸는 반지름 */
export interface BossChunk {
  x: number;
  y: number;
  r: number;
}

interface ChunkData {
  size: number;
  src: Uint8ClampedArray;
  /** 픽셀 → 조각 번호 (빈 곳은 -1) */
  owner: Int8Array;
  /** 갈라진 금에 닿은 픽셀 */
  seam: Uint8Array;
  cell: number;
  pieces: BossChunk[];
}

const chunkCache = new Map<string, ChunkData>();
const SEAM_HOT = [[255, 247, 214], [255, 216, 102], [255, 154, 52]] as const;
const CHUNK_EDGE = [10, 12, 18] as const;

function chunkData(cls: UfoClass, radius: number): ChunkData {
  const key = `${cls}:${radius}`;
  let d = chunkCache.get(key);
  if (d) return d;
  const img = renderBoss(cls, radius, 0, 2, 2);
  const size = img.size;
  const src = img.data;
  const solid: number[] = [];
  for (let i = 0; i < size * size; i++) if (src[i * 4 + 3] > 0) solid.push(i);
  // 갈라질 자리: 선체 위에서 서로 가장 먼 점들 (가운데 핵에서 시작). 낫·고리 같은 모양에서도 조각이 선체 위에 놓인다
  const count = Math.max(6, Math.min(10, Math.round(radius / 9)));
  const mid = size / 2;
  const far = new Float32Array(solid.length).fill(1e9);
  const sites: number[] = [];
  let next = 0;
  let best = 1e9;
  solid.forEach((p, k) => {
    const q = Math.hypot((p % size) - mid, Math.floor(p / size) - mid);
    if (q < best) {
      best = q;
      next = k;
    }
  });
  for (let s = 0; s < count && solid.length > 0; s++) {
    const site = solid[next];
    sites.push(site);
    const sx = site % size;
    const sy = Math.floor(site / size);
    let top = -1;
    solid.forEach((p, k) => {
      const q = Math.hypot((p % size) - sx, Math.floor(p / size) - sy);
      if (q < far[k]) far[k] = q;
      if (far[k] > top) {
        top = far[k];
        next = k;
      }
    });
  }
  const owner = new Int8Array(size * size).fill(-1);
  for (const p of solid) {
    const x = p % size;
    const y = Math.floor(p / size);
    // 3px 칸마다 거리를 흔들어 깨진 면이 들쭉날쭉하게 한다
    const jag = (hash(Math.floor(x / 3) + 71, Math.floor(y / 3) + 13) - 0.5) * 7;
    let at = 0;
    let near = 1e9;
    sites.forEach((site, s) => {
      const q = Math.hypot(x - (site % size), y - Math.floor(site / size)) + (s % 2 ? jag : -jag);
      if (q < near) {
        near = q;
        at = s;
      }
    });
    owner[p] = at;
  }
  const seam = new Uint8Array(size * size);
  for (const p of solid) {
    const x = p % size;
    const o = owner[p];
    const other = (q: number): boolean => owner[q] >= 0 && owner[q] !== o;
    if ((x > 0 && other(p - 1)) || (x < size - 1 && other(p + 1)) || (p >= size && other(p - size)) || (p < size * (size - 1) && other(p + size))) seam[p] = 1;
  }
  const pieces: BossChunk[] = sites.map((_, s) => {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const p of solid) {
      if (owner[p] !== s) continue;
      sx += p % size;
      sy += Math.floor(p / size);
      n++;
    }
    const cx = sx / Math.max(1, n);
    const cy = sy / Math.max(1, n);
    let r = 1;
    for (const p of solid) if (owner[p] === s) r = Math.max(r, Math.hypot((p % size) - cx, Math.floor(p / size) - cy));
    return { x: cx + 0.5 - mid, y: cy + 0.5 - mid, r };
  });
  const cell = Math.ceil(Math.max(...pieces.map((p) => p.r))) * 2 + 6;
  d = { size, src, owner, seam, cell, pieces };
  chunkCache.set(key, d);
  return d;
}

/** 이 모선이 갈라지는 조각 목록과 조각 그림 한 변 (아트 픽셀) */
export function bossChunks(cls: UfoClass, radius: number): { cell: number; pieces: readonly BossChunk[] } {
  return chunkData(cls, radius);
}

/** 조각 하나를 rot 칸만큼 돌린 그림. 깨진 면은 달아올라 있다 */
export function renderChunk(cls: UfoClass, radius: number, piece: number, rot: number): PixelImage {
  const d = chunkData(cls, radius);
  const p = d.pieces[piece];
  const cell = d.cell;
  const data = new Uint8ClampedArray(cell * cell * 4);
  const a = (rot / CHUNK_ROTS) * TAU;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const mid = d.size / 2;
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const dx = x + 0.5 - cell / 2;
      const dy = y + 0.5 - cell / 2;
      const sx = Math.floor(p.x + mid + dx * cos + dy * sin);
      const sy = Math.floor(p.y + mid - dx * sin + dy * cos);
      if (sx < 0 || sy < 0 || sx >= d.size || sy >= d.size) continue;
      const i = sy * d.size + sx;
      if (d.owner[i] !== piece) continue;
      const o = (y * cell + x) * 4;
      const hot = d.seam[i] ? SEAM_HOT[1 + (hash(sx, sy) > 0.5 ? 1 : 0)] : null;
      data[o] = hot ? hot[0] : d.src[i * 4];
      data[o + 1] = hot ? hot[1] : d.src[i * 4 + 1];
      data[o + 2] = hot ? hot[2] : d.src[i * 4 + 2];
      data[o + 3] = 255;
    }
  }
  addOutline(data, cell, 1, CHUNK_EDGE);
  return { size: cell, data };
}

/** 부서지기 직전 선체에 번지는 금: 갈라질 자리에서 빛이 샌다. level 이 오를수록 가운데에서 바깥으로 퍼진다 */
export function renderCracks(cls: UfoClass, radius: number, level: number): PixelImage {
  const d = chunkData(cls, radius);
  const size = d.size;
  const data = new Uint8ClampedArray(size * size * 4);
  const reach = ((level + 1) / CRACK_LEVELS) * size * 0.5;
  for (let i = 0; i < size * size; i++) {
    if (!d.seam[i]) continue;
    const q = Math.hypot((i % size) - size / 2, Math.floor(i / size) - size / 2) + (hash(i % size, Math.floor(i / size)) - 0.5) * 10;
    if (q > reach) continue;
    const c = SEAM_HOT[q < reach - size * 0.2 ? 0 : q < reach - size * 0.08 ? 1 : 2];
    data[i * 4] = c[0];
    data[i * 4 + 1] = c[1];
    data[i * 4 + 2] = c[2];
    data[i * 4 + 3] = 255;
  }
  return { size, data };
}

// ─── 모선 부품 (약점과 위협이 그림에서 보이게) ───

export const TURRET_DIRS = 16;
export const TURRET_CELL = cellFor(26);

/** 선체 포탑: 요격기를 따라 도는 포신. hot 이면 연사 중 */
export function renderTurret(dir: number, state: 'idle' | 'hot' | 'broken'): PixelImage {
  const m = new Mesh();
  const hot = state === 'hot';
  if (state === 'broken') {
    // 부서진 포탑: 포신이 꺾여 날아가고 받침에 불씨만 남는다
    m.plate([-5, -3, -1, -5, 4, -4, 5, 1, 2, 5, -4, 4], 0, 1.6, A.scorch, 0.8);
    m.plate([-2, -2, 1, -2.6, 2.4, 1, -1, 2.4], 1.6, 2.2, dir % 2 ? A.ember : A.emberDim);
    return renderMesh(m, pose((dir / TURRET_DIRS) * TAU), TURRET_CELL);
  }
  m.dome(0, 0, 5.4, 5.4, 0, 4.4, A.gun, 10, 2);
  m.body([[2, 1.8, 1.8, 4], [11, 1.5, 1.5, 4]], A.gun, 6);
  m.plate([9.5, -1.6, 12.5, -1.6, 12.5, 1.6, 9.5, 1.6], 4, 6, hot ? A.limeCore : A.limeDim);
  m.dome(-1, 0, 2.2, 2.2, 4.2, 1.6, hot ? A.lime : A.red, 6, 1);
  return renderMesh(m, pose((dir / TURRET_DIRS) * TAU), TURRET_CELL);
}

/** 출격구 열림 단계 (0 닫힘 → 4 활짝) */
export const HANGAR_FRAMES = 5;
/** 부서진 출격구 칸 */
export const HANGAR_BROKEN = 5;
export const HANGAR_CELL = cellFor(22);

export function renderHangar(open: number): PixelImage {
  const m = new Mesh();
  if (open === HANGAR_BROKEN) {
    m.plate([-7, -3, -3, -5, 2, -3.6, 6, -4.4, 6, 2, 3, 5, -2, 3.6, -6, 4], 0, 1.6, A.scorch, 0.8);
    m.plate([-3, -1.6, 0, -2.4, 3, -0.6, 1, 2, -2, 1.4], 1.6, 2.2, A.ember);
    return renderMesh(m, pose(0), HANGAR_CELL, { castShadow: false });
  }
  const k = open / (HANGAR_FRAMES - 1);
  m.plate([-7, -3, -5, -5, 5, -5, 7, -3, 7, 3, 5, 5, -5, 5, -7, 3], 0, 2, A.gun, 0.8);
  m.plate([-5, -3.4, 5, -3.4, 5, 3.4, -5, 3.4], 2, 2.4, k > 0.6 ? glow('#fff0c0') : k > 0 ? A.amber : A.scorch);
  const w = 5 * (1 - k);
  if (w > 0.8) {
    m.plate([-5, -3.6, -5 + w, -3.6, -5 + w, 3.6, -5, 3.6], 2.4, 3.4, A.shellDeep, 0.3);
    m.plate([5 - w, -3.6, 5, -3.6, 5, 3.6, 5 - w, 3.6], 2.4, 3.4, A.shellDeep, 0.3);
  }
  for (const x of [-7, 7]) m.plate([x - 1, -1, x + 1, -1, x + 1, 1, x - 1, 1], 2, 3, A.amber);
  return renderMesh(m, pose(0), HANGAR_CELL, { castShadow: false });
}
