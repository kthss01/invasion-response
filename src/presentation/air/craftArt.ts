// 요격기 그림: 기체 등급별 모형, 무장이 달린 모습, 손상 단계, 편대 표식, 엔진 불꽃.
// 좌표는 월드 단위이고 +x 가 기수, y 가 좌우, +z 가 위(보는 쪽)다. 모든 외형은 자체 제작이다.
import { Mesh, glow, hash, matte, pose, renderMesh, cellFor, type Material, type PixelImage } from './airPixels';

/** 기수 방향 수 */
export const CRAFT_DIRS = 32;
/** 구르기 자세 수 (한 바퀴를 똑같이 나눈다). 0 = 수평, 1~3 = 오른쪽으로 기움, 13~15 = 왼쪽으로 기움 */
export const CRAFT_ROLLS = 16;
/** 손상 단계 수: 0 정상, 1 그을음, 2 날개 파손·불씨 */
export const CRAFT_DAMAGES = 3;

export type CraftHull = 'interceptor' | 'interceptor-adv';
/** 출격 때 정한 편대 자리(끝까지 바뀌지 않는다). 날개 줄 수와 꼬리 색이 다르다. 편대장 표식은 따로 붙인다 */
export type CraftSlot = 0 | 1 | 2;

const M = {
  steel: matte('#2b3542', '#4d5b6b', '#8493a2', '#b9c5ce', '#eef3f5'),
  wing: matte('#232f40', '#3b4c62', '#5d7690', '#87a0b8', '#bcd0df'),
  navy: matte('#151c28', '#273243', '#3f4e62', '#62758b', '#9db0c1'),
  navyWing: matte('#111823', '#1e2939', '#324258', '#4c627c', '#8198af'),
  dark: matte('#0d1117', '#171d26', '#262f3b', '#38434f', '#54616d'),
  glass: matte('#0c2236', '#154063', '#2a76a0', '#5fc0e6', '#d5f6ff'),
  white: matte('#6d7882', '#98a4ad', '#c6d0d6', '#e6edf0', '#ffffff'),
  red: matte('#4a1218', '#7d1f28', '#c23842', '#ff5d6c', '#ffb1b6'),
  coil: matte('#0d3140', '#16566c', '#2590aa', '#54cfe6', '#c9f8ff'),
  scorch: matte('#07080a', '#0f1013', '#1a1a1d', '#262425', '#353031'),
  alien: matte('#150f1f', '#2a1f3b', '#46355e', '#6d568a', '#a48fc0'),
  barb: matte('#3a1540', '#672a72', '#9c42a8', '#cc6ad4', '#f3b4f5'),
  lead: matte('#c9d4da', '#e6edf0', '#ffffff', '#ffffff', '#ffffff'),
  ember: glow('#ff8a3c'),
  teal: glow('#3ff0d2'),
  cyan: glow('#9fe8ff'),
  lens: glow('#ff7a86'),
  violet: glow('#c38bff'),
};

/** 편대 자리별 표식 색. 편대 상태판(airWingHud 의 SLOT_COLORS)과 같은 계열이고, 줄 수도 달라 색 없이도 구분된다 */
const SLOT_MARK: Record<CraftSlot, Material> = {
  0: matte('#173a66', '#2459a0', '#3f8be8', '#6db6ff', '#cfe8ff'),
  1: matte('#0f4a2c', '#1b7a45', '#36b868', '#6cf08a', '#d2ffdf'),
  2: matte('#5c4213', '#946d22', '#d6a43c', '#ffd27a', '#fff2cc'),
};

/** 좌우 대칭으로 붙인다 */
function both(m: Mesh, build: (half: Mesh) => void): void {
  const half = new Mesh();
  build(half);
  m.addMirrored(half, 'y');
}

/** 날개 위 편대 줄무늬 (자리 번호 + 1 줄) */
function stripes(m: Mesh, slot: CraftSlot, at: (i: number) => number[]): void {
  both(m, (h) => {
    for (let i = 0; i <= slot; i++) h.plate(at(i), 1.3, 1.9, SLOT_MARK[slot]);
  });
}

/** 기본 요격기: 두툼한 몸통, 뒤로 젖힌 넓은 삼각 날개, 엔진 하나, 꼬리 날개 둘 */
function basicHull(slot: CraftSlot, broken: boolean): Mesh {
  const m = new Mesh();
  const wing = (h: Mesh, cut: boolean) => {
    if (cut) h.plate([9, 4, -1, 13, -5, 11, -8, 15, -14, 13, -16, 4], -0.8, 1.2, M.wing, 0.6);
    else h.plate([9, 4, -7, 25, -15, 26, -16, 4], -0.8, 1.2, M.wing, 0.6);
  };
  const right = new Mesh();
  wing(right, false);
  m.add(right);
  const left = new Mesh();
  wing(left, broken);
  for (let i = 1; i < left.pos.length; i += 3) left.pos[i] = -left.pos[i];
  m.add(left);
  // 몸통과 흡입구
  m.body([[30, 0.7, 0.7, 0.4], [23, 2.6, 2.2, 0.6], [13, 4.6, 3.8, 1], [0, 5.8, 4.4, 1.2], [-13, 5.4, 4, 1], [-23, 3.9, 3.2, 0.8]], M.steel);
  both(m, (h) => {
    h.plate([6, 4, 5, 8.5, -11, 8.5, -13, 4], -1, 3.6, M.steel, 0.8);
    h.plate([6.6, 4.6, 5.6, 8.2, 3.6, 8.2, 3.6, 4.6], 0, 3.2, M.dark);
    // 꼬리 수평 날개와 바깥으로 기운 수직 날개
    h.plate([-17, 3, -25, 13, -30, 13, -26, 3], 0, 1.4, M.wing, 0.5);
    h.tri(-12, 5, 3, -24, 6, 3, -26, 10, 10, SLOT_MARK[slot]);
    h.tri(-12, 5, 3, -21, 8.5, 9, -26, 10, 10, SLOT_MARK[slot]);
  });
  m.dome(14, 0, 6.4, 3, 3.4, 3.2, M.glass, 10, 3);
  m.plate([3, -1.2, -16, -1.2, -16, 1.2, 3, 1.2], 4.6, 6, SLOT_MARK[slot]); // 등줄
  m.body([[-22, 3.6, 3, 0.8], [-26, 3, 2.6, 0.8]], M.dark);
  if (!broken) stripes(m, slot, (i) => [-2 - i * 0.4, 15 + i * 3.4, -3.4 - i * 0.4, 16.8 + i * 3.4, -15, 16.8 + i * 3.4, -15, 15 + i * 3.4]);
  else both(m, (h) => h.plate([-2, 9, -3, 11, -14, 11, -14, 9], 1.3, 1.9, SLOT_MARK[slot]));
  return m;
}

/** 상위 요격기: 앞으로 젖힌 날개, 귀 날개, 엔진 둘, 발광 띠 */
function advancedHull(slot: CraftSlot, broken: boolean): Mesh {
  const m = new Mesh();
  const wing = (cut: boolean) => {
    const h = new Mesh();
    if (cut) h.plate([-3, 5, 5, 15, 0, 14, -3, 18, -9, 13, -18, 6], -0.6, 1.4, M.navyWing, 0.6);
    else h.plate([-3, 5, 14, 28, 6, 29, -10, 16, -19, 6], -0.6, 1.4, M.navyWing, 0.6);
    return h;
  };
  m.add(wing(false));
  const left = wing(broken);
  for (let i = 1; i < left.pos.length; i += 3) left.pos[i] = -left.pos[i];
  m.add(left);
  m.body([[34, 0.6, 0.6, 0.4], [26, 2.4, 2, 0.6], [14, 4.4, 3.6, 1], [0, 5.4, 4.4, 1.2], [-16, 4.2, 3.4, 1]], M.navy);
  both(m, (h) => {
    h.body([[4, 2.2, 2.4, 0.8, 7], [-6, 3.6, 3.4, 0.8, 7], [-20, 3.4, 3.2, 0.8, 7], [-26, 2.6, 2.4, 0.8, 7]], M.navy, 7);
    h.body([[-25, 2.4, 2.2, 0.8, 7], [-28, 2.2, 2, 0.8, 7]], M.dark, 7);
    h.plate([18, 3, 11, 15, 6, 15, 7, 3], 0.4, 1.8, M.navyWing, 0.5); // 귀 날개
    h.tri(-10, 8, 3.6, -24, 9, 3.6, -27, 13, 11, SLOT_MARK[slot]);
    h.tri(-10, 8, 3.6, -20, 11, 9, -27, 13, 11, SLOT_MARK[slot]);
  });
  // 날개 앞전 발광 띠
  const strip = new Mesh();
  strip.plate([1, 9.5, 13, 26, 11.4, 26.4, -1, 9.8], 1.4, 2.2, M.teal);
  m.add(strip);
  if (!broken) {
    for (let i = 1; i < strip.pos.length; i += 3) strip.pos[i] = -strip.pos[i];
    m.add(strip);
  }
  m.dome(17, 0, 7, 2.8, 3, 3, M.glass, 10, 3);
  m.plate([4, -1.2, -15, -1.2, -15, 1.2, 4, 1.2], 4.8, 6, SLOT_MARK[slot]);
  if (!broken) stripes(m, slot, (i) => [-2 + i * 2.4, 13 + i * 3.6, -0.4 + i * 2.4, 14.8 + i * 3.6, -9 + i * 3, 14.8 + i * 3.6, -11 + i * 3, 13 + i * 3.6]);
  return m;
}

/** 편대장 표식: 흰 날개 끝과 기수 띠. 편대장이 바뀌면 다른 기체로 옮겨 간다 */
function leadMark(m: Mesh, adv: boolean, broken: boolean): void {
  const tip = new Mesh();
  tip.plate(adv ? [9.4, 24, 14, 28, 6, 29, 1.4, 25] : [-4.4, 21.8, -7, 25, -15, 26, -15.2, 21.8], 1.3, 2.2, M.lead);
  m.add(tip);
  if (!broken) {
    for (let i = 1; i < tip.pos.length; i += 3) tip.pos[i] = -tip.pos[i];
    m.add(tip);
  }
  if (adv) m.body([[28, 2.4, 2, 0.6], [23, 3.4, 2.8, 0.7]], M.lead);
  else m.body([[25, 2.4, 2.1, 0.6], [20, 3.6, 3, 0.8]], M.lead);
}

/** 미사일 부품 ID 인가 (미사일은 날개 바깥쪽, 주무장은 등과 날개 안쪽에 단다) */
export function isMissile(id: string): boolean {
  return id.startsWith('air-missile');
}

/** 날개 바깥쪽에 단 미사일. ready 가 아니면 빈 걸이만 보인다 */
function mountMissile(m: Mesh, id: string, adv: boolean, ready: boolean): void {
  // 매단 수는 무장 규칙과 같다: 다연장 발사관 한 쌍, 중형은 날개마다 1발, 대형은 오른쪽에 1발.
  // 대형은 원래 동체 아래 무장이지만 위에서 보이지 않으므로 동체 옆으로 비켜 단다
  const [x, y] = adv ? [7, 18] : [2, 17];
  const heavy = id === 'air-missile-heavy';
  const pod = (h: Mesh) => {
    if (id === 'air-missile-multi') {
      // 소형 다연장: 네모난 발사통에 탄두가 두 줄
      h.plate([x - 13, y - 4, x, y - 4, x, y + 4, x - 13, y + 4], 0, 4.4, M.dark, 0.8);
      if (ready) for (const dy of [-2.4, 0.6]) h.plate([x - 1, y + dy, x + 2.4, y + dy, x + 2.4, y + dy + 2, x - 1, y + dy + 2], 2, 4.8, M.red);
      return;
    }
    h.plate([x - 11, y - 1.2, x - 2, y - 1.2, x - 2, y + 1.2, x - 11, y + 1.2], 1, 2, M.dark);
    if (!ready) return;
    const r = heavy ? 3.2 : 1.9;
    const len = heavy ? 21 : 14;
    h.body([[x - len, r, r, 2.6, y], [x, r, r, 2.6, y]], M.white, 6);
    h.body([[x, r, r, 2.6, y], [x + r * 2.4, r * 0.4, r * 0.4, 2.6, y]], M.red, 6);
    if (heavy) h.plate([x - len, y - 5, x - len + 5, y - 2, x - len + 5, y + 2, x - len, y + 5], 2, 3, M.dark, 0.3);
  };
  if (heavy) pod(m);
  else both(m, pod);
}

/** 주무장이 달린 모습. 모르는 ID 는 날개 안쪽 포드로 그린다 */
function mountWeapon(m: Mesh, weapon: string): void {
  switch (weapon) {
    case 'air-cannon':
      // 등 위 회전 포탑과 굵은 쌍열
      m.dome(-3, 0, 6.4, 6.4, 4.4, 4.4, M.dark, 12, 3);
      both(m, (h) => h.body([[-1, 1.5, 1.3, 7.6, 3.4], [18, 1.5, 1.3, 7.6, 3.4]], M.white, 6));
      m.plate([-8, -2, -4, -2, -4, 2, -8, 2], 8, 9.4, M.red);
      break;
    case 'air-laser':
      // 몸통 옆으로 길게 뻗은 가는 발진관 두 개
      both(m, (h) => {
        h.body([[-12, 2, 2, 3.4, 10], [8, 2, 2, 3.4, 10]], M.dark, 6);
        h.plate([7, 8.8, 19, 8.8, 19, 11.2, 7, 11.2], 3, 4.4, M.white); // 두 픽셀보다 가늘면 다수결에서 사라진다
        h.plate([18, 8.6, 22, 8.6, 22, 11.4, 18, 11.4], 3, 4.8, M.lens);
      });
      break;
    case 'air-pulse':
      // 등 위에 얹은 굵은 가속관과 코일
      m.body([[-15, 3.4, 3, 6.4], [10, 3.4, 3, 6.4]], M.dark, 8);
      for (const x of [-11, -5, 1]) m.body([[x, 4.2, 3.8, 6.4], [x + 3, 4.2, 3.8, 6.4]], M.coil, 8);
      m.plate([9, -1.8, 13, -1.8, 13, 1.8, 9, 1.8], 7, 9, M.cyan);
      break;
    case 'air-disruptor':
      // 등 위 접시 고리와 몸통 옆 송신기
      m.band(-4, 0, () => 5, () => 9, 0, Math.PI * 2, 5, 3, M.dark, 16);
      m.dome(-4, 0, 3.4, 3.4, 6, 2.4, M.violet, 8, 2);
      both(m, (h) => {
        h.body([[0, 1.5, 1.5, 3, 9.4], [13, 1.5, 1.5, 3, 9.4]], M.dark, 6);
        h.plate([12, 8, 16, 8, 16, 10.8, 12, 10.8], 3, 4.8, M.violet);
      });
      break;
    case 'air-lance':
      // 몸통을 관통해 기수 앞으로 길게 나온 창
      m.body([[-20, 2.6, 2.4, 6.6], [16, 2.2, 2, 5.4]], M.dark, 7);
      m.body([[16, 1.6, 1.6, 4.6], [42, 1.1, 1.1, 2.6]], M.white, 6);
      for (const x of [20, 27, 34]) m.plate([x, -2.6, x + 2, -2.6, x + 2, 2.6, x, 2.6], 3.4, 5.6, M.cyan);
      m.plate([41, -1.4, 45, -1.4, 45, 1.4, 41, 1.4], 2.4, 4, M.cyan);
      break;
    default:
      both(m, (h) => {
        h.body([[-10, 2.4, 2.4, 3, 10], [7, 2.4, 2.4, 3, 10]], M.dark, 7);
        h.plate([6, 8.4, 9, 8.4, 9, 11.6, 6, 11.6], 3, 4.8, M.cyan);
      });
  }
}

/** 손상 단계별 그을음·불씨 자리 (모형 좌표, 반지름) */
const SCORCH: Record<number, [number, number, number][]> = {
  1: [[-9, 13, 5], [-19, -5, 4.5], [7, -4, 3]],
  2: [[-9, 14, 7], [-2, -11, 7], [-19, -4, 6], [8, 4, 4.5]],
};

export function scorchPaint(damage: number): ((x: number, y: number, m: Material) => Material | null) | undefined {
  const spots = SCORCH[damage];
  if (!spots) return undefined;
  return (x, y, m) => {
    if (m.glow) return null;
    for (let i = 0; i < spots.length; i++) {
      const [sx, sy, r] = spots[i];
      const d = Math.hypot(x - sx, y - sy) / r;
      if (d > 1) continue;
      const h = hash(Math.floor(x / 2) + i * 31, Math.floor(y / 2));
      if (damage > 1 && d < 0.38 && h > 0.5) return M.ember;
      if (d + (h - 0.5) * 0.4 < 0.8) return M.scorch;
    }
    return null;
  };
}

export function hullKind(hullType: string): CraftHull {
  return hullType === 'interceptor-adv' ? 'interceptor-adv' : 'interceptor';
}

/** weapon 이 미사일 부품이면 미사일만 단 기체로 그린다 (주무장·미사일 칸이 나뉘기 전 저장 호환) */
export function craftMesh(hull: CraftHull, weapon: string, slot: CraftSlot, damage: number, missile = '', missileReady = true, lead = false): Mesh {
  const adv = hull === 'interceptor-adv';
  const m = adv ? advancedHull(slot, damage > 1) : basicHull(slot, damage > 1);
  const pod = missile || (isMissile(weapon) ? weapon : '');
  if (pod) mountMissile(m, pod, adv, missileReady);
  if (!isMissile(weapon)) mountWeapon(m, weapon);
  if (lead) leadMark(m, adv, damage > 1);
  return m;
}

export const CRAFT_CELL = cellFor(94);

export function renderCraft(mesh: Mesh, dir: number, roll: number, damage: number, pitch = 0): PixelImage {
  return renderMesh(mesh, pose((dir / CRAFT_DIRS) * Math.PI * 2, (roll / CRAFT_ROLLS) * Math.PI * 2, pitch), CRAFT_CELL, { paint: scorchPaint(damage) });
}

// ─── 엔진 불꽃 ───

/** 분사구 위치 (모형 좌표) */
const NOZZLES: Record<CraftHull, [number, number][]> = { interceptor: [[-26, 0]], 'interceptor-adv': [[-28, 7], [-28, -7]] };
/** 출력 3단계 × 흔들림 3 */
export const FLAME_COLS = 9;

const FLAME = { outer: glow('#e0602a'), mid: glow('#ffb347'), core: glow('#fff3c4'), boostOuter: glow('#2f78d8'), boostMid: glow('#7fd4ff') };

export function renderFlame(hull: CraftHull, col: number, dir: number): PixelImage {
  const power = Math.floor(col / 3);
  const flick = [0, 3, 1][col % 3];
  const len = [9, 16, 29][power] + flick;
  const w = [2.6, 3.2, 3.8][power];
  const m = new Mesh();
  for (const [x, y] of NOZZLES[hull]) {
    const cone = (l: number, r: number, z: number, mat: Material) => m.plate([x + 1, y - r, x + 1, y + r, x - l * 0.45, y + r * 0.8, x - l, y, x - l * 0.45, y - r * 0.8], z, z + 0.5, mat);
    cone(len, w, 0, power === 2 ? FLAME.boostOuter : FLAME.outer);
    cone(len * 0.7, w * 0.7, 1, power === 2 ? FLAME.boostMid : FLAME.mid);
    cone(len * 0.4, w * 0.45, 2, FLAME.core);
  }
  return renderMesh(m, pose((dir / CRAFT_DIRS) * Math.PI * 2), FLAME_CELL, { outline: 0 });
}
export const FLAME_CELL = cellFor(130, 0);

// ─── 날아가는 미사일 ───

export const MISSILE_DIRS = 32;
export const MISSILE_CELL = cellFor(44);
export const MISSILE_KINDS = ['air-missile-multi', 'air-missile', 'air-missile-heavy', 'enemy'] as const;
export type MissileKind = (typeof MISSILE_KINDS)[number];

/** 아군 미사일 부품 ID → 날아가는 그림 종류 (모르는 ID 는 중형) */
export function missileKind(id: string): MissileKind {
  return id === 'air-missile-multi' || id === 'air-missile-heavy' ? id : 'air-missile';
}

/** 미사일 한 발. 적 미사일은 갈고리 지느러미와 연두 불꽃으로 모양과 색이 모두 다르다 */
export function renderMissile(kind: MissileKind, flick: number, dir: number): PixelImage {
  const m = new Mesh();
  const alien = kind === 'enemy';
  const [len, r] = { 'air-missile-multi': [9, 1.5], 'air-missile': [14, 2.2], 'air-missile-heavy': [20, 3.4], enemy: [15, 2.6] }[kind];
  const h = len / 2;
  m.body([[-h, r, r, 0], [h * 0.5, r, r, 0], [h, r * 0.3, r * 0.3, 0]], alien ? M.alien : M.white, 7);
  if (!alien) m.body([[h * 0.45, r * 1.05, r * 1.05, 0.1], [h * 1.02, r * 0.3, r * 0.3, 0.1]], M.red, 7);
  both(m, (p) => {
    if (alien) p.plate([h * 0.2, r, h * 0.9, r * 2.8, -h * 0.3, r * 2.4, -h * 0.7, r], -0.5, 0.8, M.barb);
    else p.plate([-h * 0.4, r * 0.8, -h * 1.05, r * 2.3, -h * 1.05, r * 0.8], -0.5, 0.8, M.dark);
  });
  const f = (alien ? 9 : 6 + r * 1.6) + flick * 3;
  m.plate([-h, -r * 0.8, -h, r * 0.8, -h - f, 0], 0, 0.6, alien ? glow('#6fb32e') : FLAME.outer);
  m.plate([-h, -r * 0.5, -h, r * 0.5, -h - f * 0.55, 0], 0.8, 1.4, alien ? glow('#e4ffb8') : FLAME.core);
  return renderMesh(m, pose((dir / MISSILE_DIRS) * Math.PI * 2), MISSILE_CELL);
}
