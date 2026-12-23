// 임무 물체 모형 (순수 계산, DOM 없음): 확산 저지 전원 장치·본체, 호송 차량·막힌 길, 부서진 거점 구조물.
// 외계인 그림과 같은 뼈대 래스터라이저(aliens/raster.ts)를 써서 시점·빛·외곽선·픽셀 크기를 맞춘다.
// 모양 규칙 (docs/design/10-art-direction.md 3절, 색을 빼도 구분되게):
//  - 끄거나 부술 것(외계 장치) = 바닥에서 솟아 휘어진 뿔과 떠 있는 핵. 곧은 선이 없다
//  - 지킬 것(차량) = 각진 상자, 바퀴, 짐칸을 두른 띠
//  - 치울 것(막힌 길) = 낮고 넓게 누운 판 더미와 줄무늬 가로대
// 몸 좌표: +x 앞, +y 오른쪽, +z 위. 단위는 아트 픽셀(1px = PIXEL.wuPerPx 월드 단위).
import { glow, mat, rasterize, Rig, type Material, type Pixels } from '../aliens/raster';

const TAU = Math.PI * 2;
const OUTLINE = '#07070c';

// ─── 재질 ───
const SHELL = mat('#1b1829', '#332e4b', '#565079', '#8a82b4');
const HORN = mat('#2b2131', '#4d3c56', '#7b6584', '#b09cb6');
const VIOLET = glow('#a457e8', '#f3e2ff');
const HOT = glow('#ff4f3a', '#ffe6d0');
const EMBER = glow('#c2491f', '#ffb060');
const DEAD = mat('#121318', '#23262d', '#3b4049', '#5c626c');
const CHAR = mat('#0b0b0d', '#191817', '#2b2826', '#443f3a');
const STEEL = mat('#1d2127', '#383f49', '#5d6773', '#8f9ba8');
const ORANGE_IRON = mat('#23262c', '#3c424b', '#5f6771', '#8b939d');

const OLIVE = mat('#1e271b', '#36452e', '#566c48', '#84a06c');
const CANVAS = mat('#3b392b', '#5f5b44', '#8b8662', '#bab488');
const ALLY = mat('#1b3c63', '#2b609c', '#4a92dd', '#93caff');
const WHITE = mat('#7d828a', '#a9afb8', '#d3d8de', '#f4f6f8');
const TIRE = mat('#08090b', '#121417', '#1e2126', '#32363d');
const HUB = mat('#2c3036', '#4a5059', '#737b86', '#a3acb8');
const GLASS = mat('#0f1a22', '#1c303d', '#33566b', '#7fb2c9');
const CRATE = mat('#3a2c1c', '#5e482c', '#8c6d44', '#bd9864');
const LAMP = glow('#ffd27a', '#fff6d8');
const AMBER = glow('#ff9d2e', '#ffe2a6');
const RED = glow('#ff3b2e', '#ffc2b0');

const CONCRETE = mat('#2c2e30', '#4b4e50', '#74787a', '#a2a6a6');
const CONCRETE_WARM = mat('#2f2b27', '#524b43', '#7e756a', '#aca294');
/** 치운 조각: 바닥 잔해와 같은 밝기 */
const DUST = mat('#1f2123', '#303335', '#45494b', '#5a5f60');
const DUST_WARM = mat('#211e1b', '#35302b', '#4b453e', '#605a50');
const REBAR = mat('#2b1b13', '#4a2f20', '#714a32', '#96694a');
const WOOD = mat('#2a2018', '#473727', '#6d563c', '#947755');
const HAZARD = mat('#5c4512', '#92701c', '#d6a62a', '#ffd76a');
const BLACK = mat('#0d0e10', '#17191c', '#24272b', '#363a40');

export interface Model {
  /** 셀 한 변 (px) */
  cell: number;
  /** 발밑 바닥이 판정 중심에서 아래로 내려온 정도 (px) */
  ground: number;
  /** 바닥 그림자 반지름: 물체 앞뒤 길이 절반, 좌우 폭 절반 (px) */
  size: readonly [number, number];
  /** 동작 장수 */
  frames: number;
  /** 바닥에 깔린 잔해는 유닛처럼 튀지 않게 외곽선을 넣지 않는다 */
  flat?: boolean;
  draw: (g: Rig, frame: number) => void;
}

// ─── 확산 저지: 전원 장치 ───

/** 소리굽쇠처럼 마주 선 두 뿔 사이에 핵이 뜬다. drop: 0 = 서 있음, 1 = 힘이 빠져 바깥으로 처짐 */
function prongs(g: Rig, drop: number, m: Material): void {
  for (const s of [-1, 1]) {
    const mid = [0, s * (11.5 + drop * 0.5), 13 - drop * 5] as const;
    const tip = [0, s * (5 + drop * 11), 28 - drop * 24] as const;
    g.part().joint([0, s * 4, 2.4], mid, tip, [2.4, 2.1, 0.9], m);
    if (drop === 0) g.part().limb([1.6, s * 10.6, 10], 1.0, [2.0, s * 11.4, 15], 0.8, SHELL); // 마디 갑
  }
}

function nodeBase(g: Rig, m: Material): void {
  g.part().ball([0, 0, 1.2], [6.5, 7, 2.2], m);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + TAU / 8;
    g.part().limb([Math.cos(a) * 5, Math.sin(a) * 5.5, 1.6], 1.6, [Math.cos(a) * 10, Math.sin(a) * 11, 0.2], 0.7, m);
  }
  g.part().ball([0, 0, 3.4], [4.4, 5, 2], m);
}

const nodeOn = (g: Rig, f: number): void => {
  const beat = [0, 1, 0, -1][f];
  nodeBase(g, SHELL);
  g.part().ball([0, 0, 5.4], [2.6, 3, 0.9], VIOLET);
  prongs(g, 0, HORN);
  g.part().ball([0, 0, 16 + beat * 0.9], 4.0 + (f === 2 ? 0.7 : 0), VIOLET);
  for (const s of [-1, 1]) g.ball([1, s * 5.2, 28], 0.9, f === 2 ? HOT : VIOLET);
};

const nodeOff = (g: Rig): void => {
  nodeBase(g, DEAD);
  prongs(g, 1, DEAD);
  g.part().ball([3, 1, 5.6], 3.0, CHAR); // 떨어져 식은 핵
};

const nodeDestroyed = (g: Rig): void => {
  nodeBase(g, CHAR);
  g.part().limb([0, -6, 2], 2.4, [0, -8, 8], 1.8, CHAR);
  g.ball([0, -8, 9], 1.1, EMBER);
  g.part().limb([4, 5, 1], 1.8, [9, 15, 1], 0.9, CHAR); // 부러져 누운 뿔
  for (const [x, y] of [[-6, 11], [8, -10], [10, 1]] as const) g.part().ball([x, y, 0.8], [1.6, 1.2, 1], CHAR);
  g.part().ball([0, 0, 4.6], [2.2, 2.4, 0.9], EMBER);
};

// ─── 확산 저지: 본체 ───

/** 핵을 감싼 다섯 갈래 껍질. open: 0 = 봉오리처럼 닫힘, 1 = 벌어짐, 2 = 바닥에 처짐 */
function petals(g: Rig, open: 0 | 1 | 2, m: Material): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + TAU / 20;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const at = (r: number, z: number): readonly [number, number, number] => [c * r, s * r, z];
    if (open === 0) g.part().joint(at(14, 2), at(15.5, 17), at(4, 30), [3.3, 3.4, 1.2], m);
    else if (open === 1) g.part().joint(at(14, 2), at(20, 12), at(23, 22), [3.3, 2.8, 0.9], m);
    else g.part().joint(at(14, 2), at(19, 5), at(24, 1), [3.0, 2.5, 1.0], m);
  }
}

function coreBase(g: Rig, m: Material): void {
  g.part().ball([0, 0, 1.6], [17.5, 17.5, 3.2], m);
  g.part().ball([0, 0, 4], [12, 12, 2.6], m);
}

/** 다 차오를수록 핵이 부풀고(swell 0~2) 붉어진다 */
const core = (open: boolean, swell: number) => (g: Rig, f: number): void => {
  const r = 8.6 + swell * 1.7 + [0, 0.7, 1.2, 0.5][f];
  coreBase(g, SHELL);
  g.part().ball([0, 0, 13 + swell], [r, r, r * 1.08], swell === 2 ? HOT : VIOLET);
  // 핵을 두른 힘줄: 속이 찬 공이 아니라 묶인 주머니로 읽히게 한다
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.4;
    g.part().limb([Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98, 7], 1.0, [Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, 13 + swell + r * 0.75], 0.7, HORN);
  }
  petals(g, open ? 1 : 0, HORN);
};

const coreOff = (g: Rig): void => {
  coreBase(g, DEAD);
  g.part().ball([0, 0, 7], [8.5, 8.5, 4.4], CHAR); // 꺼져 주저앉은 핵
  for (const a of [0.5, 2.2, 4.4]) g.part().limb([Math.cos(a) * 2, Math.sin(a) * 2, 11], 0.7, [Math.cos(a) * 8, Math.sin(a) * 8, 7], 0.6, DEAD);
  petals(g, 2, DEAD);
};

const coreDestroyed = (g: Rig): void => {
  coreBase(g, CHAR);
  g.part().ball([0, 0, 5.4], [8.4, 8.4, 1.4], HOT); // 핵이 터지고 남은 웅덩이
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    g.part().limb([Math.cos(a) * 9.5, Math.sin(a) * 9.5, 4], 1.7, [Math.cos(a) * 11.5, Math.sin(a) * 11.5, 7 + (i % 3) * 2.4], 0.7, CHAR); // 찢긴 가장자리
  }
  // 껍질은 높이가 제각각인 밑동만 남고, 한 갈래는 통째로 떨어져 나갔다
  for (const [i, r, z] of [[0, 17.5, 9], [1, 16, 17], [3, 18, 13], [4, 15.5, 5]] as const) {
    const a = (i / 5) * TAU + TAU / 20;
    g.part().limb([Math.cos(a) * 14, Math.sin(a) * 14, 2], 3.2, [Math.cos(a) * r, Math.sin(a) * r, z], 1.7, CHAR);
  }
  for (const [x, y] of [[21, 6], [-14, 19], [6, -23]] as const) g.part().ball([x, y, 1], [2.2, 1.6, 1.3], CHAR);
};

// ─── 호송 차량 ───

type Damage = 0 | 1 | 2;

function wheels(g: Rig, f: number, xs: readonly number[]): void {
  for (const x of xs) {
    for (const s of [-1, 1]) {
      g.part().ball([x, s * 6.6, 2.7], [2.9, 1.3, 2.9], TIRE);
      const a = f ? TAU / 8 : 0; // 바퀴살 자리로 구르는 것을 보인다
      g.ball([x + Math.cos(a) * 1.1, s * 7.7, 2.7 + Math.sin(a) * 1.1], 0.8, HUB);
      g.ball([x - Math.cos(a) * 1.1, s * 7.7, 2.7 - Math.sin(a) * 1.1], 0.8, HUB);
    }
  }
}

function cargo(g: Rig): void {
  g.part().box([-10.5, -2.4, 11.4], [2.8, 2.8, 2.6], CRATE);
  g.part().box([-10.5, 3.4, 10.6], [2.6, 2.2, 1.8], ALLY);
  g.part().box([-3.6, 1.6, 11.6], [3.2, 3.4, 2.8], CRATE);
  g.part().box([1.4, -2.8, 10.6], [2.0, 2.4, 1.8], WHITE);
}

/** 짐칸 덮개 살 */
function hoop(g: Rig, x: number, m: Material): void {
  for (const s of [-1, 1]) g.part().joint([x, s * 6.2, 9], [x, s * 6.0, 14.4], [x, 0, 16.6], [0.7, 0.7, 0.7], m);
}

const truck = (damage: Damage, halted: boolean) => (g: Rig, f: number): void => {
  wheels(g, halted ? 0 : f, [-11.5, -5.5, 10.5]);
  g.part().box([0, 0, 4.6], [15.8, 5.4, 1.2], STEEL);
  g.at([0, 0, !halted && f ? 0.6 : 0], { roll: damage === 2 ? 0.05 : 0 }, () => {
    // 짐칸
    g.part().box([-5, 0, 7.6], [10.8, 6.6, 1.9], OLIVE);
    if (damage === 0) {
      g.part().box([-5, 0, 12], [10.6, 6.3, 2.8], CANVAS);
      g.box([-5, 0, 15.2], [10.6, 4.4, 0.9], CANVAS);
    } else {
      cargo(g);
      if (damage === 1) {
        // 뒤쪽 덮개가 찢겨 짐이 보인다
        g.part().box([-0.6, 0, 12], [6.2, 6.3, 2.8], CANVAS);
        g.box([-0.6, 0, 15.2], [6.2, 4.4, 0.9], CANVAS);
        g.part().at([-8.6, 5.6, 10.6], { roll: 0.5 }, () => g.box([0, 0, 0], [2.4, 0.5, 2.6], CANVAS));
      }
      for (const x of damage === 1 ? [-15, -10.6] : [-15, -10, -5, 0, 5]) hoop(g, x, HUB);
    }
    if (damage < 2) {
      // 짐칸을 두른 파란 띠와 지붕의 흰 줄: 아군 물자라는 표지
      const x = damage ? 0.4 : -5;
      g.part().box([x, 0, 12.1], [3.6, 6.5, 2.9], ALLY);
      g.box([x, 0, 15.5], [3.6, 4.5, 0.9], ALLY);
      g.part().box([x, 0, 16.4], [1.3, 4.0, 0.4], WHITE);
    } else g.part().box([5.4, 0, 12], [0.6, 6.4, 3.0], ALLY);
    // 운전석
    g.part().box([10.6, 0, 8], [4.0, 6.0, 3.2], OLIVE);
    g.part().box([15.2, 0, 6.8], [1.7, 5.4, 2.2], OLIVE);
    g.part().box([10.8, 0, 12.6], [3.2, 5.4, 1.8], damage === 2 ? BLACK : GLASS);
    g.part().box([10, 0, 14.8], [3.4, 5.8, 0.7], OLIVE);
    for (const s of [-1, 1]) g.part().box([13.7, s * 5.4, 12.4], [0.5, 0.5, 1.9], OLIVE);
    if (damage > 0) g.part().ball([13, -3.4, 10.4], [1.8, 1.4, 1.2], CHAR);
    if (damage === 2) for (const [x, y] of [[8, 5.8], [15.6, 2]] as const) g.part().ball([x, y, 8.4], [2.2, 1.4, 1.6], CHAR);
    for (const s of [-1, 1]) {
      const lit = !(damage === 2 && s < 0);
      g.ball([17, s * 3.9, 7.2], [0.9, 1.4, 1.3], !lit ? BLACK : halted ? (f ? AMBER : BLACK) : LAMP);
      // 뒤 등: 멈추면 깜빡인다
      g.ball([-16, s * 5, 8], [0.7, 1.3, 1.2], halted && f ? RED : BLACK);
    }
    g.part().ball([9.4, 0, 16.4], [1.2, 1.2, 1], halted && f ? RED : AMBER);
  });
};

const truckWreck = (g: Rig): void => {
  g.at([0, 0, -0.8], { roll: 0.16, pitch: 0.07 }, () => {
    for (const [x, s] of [[-11.5, 1], [-5.5, -1], [-11.5, -1]] as const) g.part().ball([x, s * 6.6, 2.7], [2.6, 1.2, 2.4], BLACK);
    g.part().box([-1, 0, 4.4], [15, 5.4, 1.2], CHAR);
    g.part().box([-5, 0, 7.4], [10.8, 6.6, 1.7], CHAR);
    g.part().box([-9, 2, 9.8], [3, 3, 1.6], BLACK);
    for (const x of [-15, -10, -1]) hoop(g, x, CHAR);
    g.part().box([10.6, 0, 7.8], [4.0, 6.0, 3.0], CHAR);
    g.part().box([10.6, 0, 11.8], [2.6, 5.0, 1.2], BLACK);
    for (const s of [-1, 1]) g.part().box([13, s * 5.4, 12], [0.6, 0.6, 1.8], CHAR);
    g.part().box([9.6, 1, 13.6], [3.2, 5.0, 0.6], CHAR);
    g.part().ball([-4, -1, 9.6], [3.4, 2.6, 1.0], EMBER);
    g.ball([11.4, 0, 12.4], [1.6, 2.6, 0.9], EMBER);
  });
  g.part().ball([15, 11, 1.4], [2.6, 2.6, 1.3], BLACK); // 빠진 바퀴
  g.part().box([-17, -9, 0.8], [2.4, 1.4, 0.6], CHAR);
};

// ─── 호송: 막힌 길 ───

/** 길을 가로질러(±y) 누운 콘크리트 판과 전신주. left = 남은 양 */
const block = (half: boolean) => (g: Rig): void => {
  const slab = (x: number, y: number, z: number, h: readonly [number, number, number], yaw: number, roll: number, m: Material): void => {
    g.part().at([x, y, z], { yaw, roll }, () => g.box([0, 0, 0], h, m));
  };
  slab(1, -20, 3, [5.6, 6.5, 2.4], 0.3, 0.16, CONCRETE);
  slab(-2, 19, 3, [5.4, 7, 2.2], -0.35, -0.2, CONCRETE_WARM);
  if (!half) {
    slab(0, -9, 4.2, [6.4, 6.4, 2.2], -0.25, -0.28, CONCRETE_WARM);
    slab(1.5, 3.5, 3.4, [6.2, 6.2, 2.8], 0.2, 0.12, CONCRETE);
    slab(-1, 9, 7.2, [4.8, 6.2, 1.6], 0.5, 0.34, CONCRETE);
    slab(0, -14, 7, [3.6, 5, 1.5], 0.7, 0.3, CONCRETE);
    for (const [y, z] of [[-6, 8], [-3.4, 9], [12, 9.6]] as const) g.part().joint([1, y, z - 3], [1.4, y + 1, z + 1.5], [3.4, y + 2.6, z + 3], [0.55, 0.5, 0.45], REBAR);
    g.part().limb([-5.5, -24, 3], 1.5, [-4, 22, 9.4], 1.2, WOOD); // 쓰러진 전신주
    g.part().limb([-8, 15.5, 8.4], 0.8, [-1, 17, 9.4], 0.8, WOOD);
  } else {
    slab(3.5, -9, 1.6, [3, 3.6, 1.4], 0.6, 0, CONCRETE_WARM);
    slab(-3, 8.5, 1.6, [2.6, 3.2, 1.3], -0.5, 0, CONCRETE);
  }
  // 줄무늬 가로대: 치울 것이라는 표지. 앞뒤 어느 쪽에서 와도 보이게 양쪽에 둔다
  if (!half) {
    for (const x of [-10.5, 10.5]) {
      for (const y of [-5.5, 5.5]) g.part().limb([x, y, 0.6], 0.7, [x, y, 6], 0.7, HUB);
      for (let i = -3; i <= 3; i++) g.part().box([x, i * 2.2, 6.8], [0.7, 1.1, 1.5], i & 1 ? HAZARD : BLACK);
    }
  }
};

/** 치운 뒤: 길 밖으로 밀린 납작한 조각. 엄폐물(낮은 물체)로 보이지 않게 아주 낮고 작다 */
const blockCleared = (g: Rig): void => {
  for (const [x, y, w, d, yaw] of [[2, -21, 3.4, 2.6, 0.4], [-4, -24, 2, 1.6, 1.1], [6, -17, 1.4, 1.2, 0.2], [-2, 21, 3.2, 2.8, -0.5], [4, 24.5, 2.2, 1.6, 0.8], [-6, 17.5, 1.4, 1, 0], [1, 14.5, 0.9, 0.8, 0.5]] as const) {
    g.part().at([x, y, 0.5], { yaw }, () => g.box([0, 0, 0], [w, d, 0.6], (x & 1) === 0 ? DUST : DUST_WARM));
  }
};

// ─── 거점 파괴: 부서진 구조물 ───

const spireWreck = (g: Rig): void => {
  g.part().ball([0, 0, 1.2], [13, 13, 2.2], CHAR);
  g.part().ball([0, 0, 3.2], [8.6, 8.6, 2], ORANGE_IRON);
  g.part().ball([1, 0, 4.8], [4.4, 4.8, 1.2], EMBER); // 터지고 남은 핵 자리
  // 세 기둥: 밑동 하나, 꺾인 것 하나, 바깥으로 쓰러진 것 하나
  g.part().limb([6.5, 11.3, 1.5], 2.3, [5.4, 9.6, 8], 1.7, ORANGE_IRON);
  g.part().joint([-13, 0, 1.5], [-11, -1, 12], [-4, -7, 14], [2.4, 1.9, 1.0], ORANGE_IRON);
  g.part().joint([6.5, -11.3, 1.5], [12, -16, 3], [19, -21, 1], [2.3, 1.9, 0.9], ORANGE_IRON);
  for (const [x, y] of [[15, 4], [-8, 15], [-15, 9], [17, -9]] as const) g.part().box([x, y, 0.8], [1.9, 1.3, 0.8], CHAR);
};

const still = 1;

export const MODELS = {
  nodeOn: { cell: 64, ground: 6, size: [10, 11], frames: 4, draw: nodeOn },
  nodeOff: { cell: 64, ground: 6, size: [10, 12], frames: still, draw: nodeOff },
  nodeDestroyed: { cell: 64, ground: 6, size: [10, 11], frames: still, draw: nodeDestroyed },
  coreShielded: { cell: 80, ground: 9, size: [19, 19], frames: 4, draw: core(false, 0) },
  coreOpen0: { cell: 80, ground: 9, size: [19, 19], frames: 4, draw: core(true, 0) },
  coreOpen1: { cell: 80, ground: 9, size: [19, 19], frames: 4, draw: core(true, 1) },
  coreOpen2: { cell: 80, ground: 9, size: [19, 19], frames: 4, draw: core(true, 2) },
  coreShielded1: { cell: 80, ground: 9, size: [19, 19], frames: 4, draw: core(false, 1) },
  coreShielded2: { cell: 80, ground: 9, size: [19, 19], frames: 4, draw: core(false, 2) },
  coreOff: { cell: 80, ground: 9, size: [20, 20], frames: still, draw: coreOff },
  coreDestroyed: { cell: 80, ground: 9, size: [20, 20], frames: still, draw: coreDestroyed },
  truck0: { cell: 60, ground: 6, size: [17, 8], frames: 2, draw: truck(0, false) },
  truck1: { cell: 60, ground: 6, size: [17, 8], frames: 2, draw: truck(1, false) },
  truck2: { cell: 60, ground: 6, size: [17, 8], frames: 2, draw: truck(2, false) },
  truckHalt0: { cell: 60, ground: 6, size: [17, 8], frames: 2, draw: truck(0, true) },
  truckHalt1: { cell: 60, ground: 6, size: [17, 8], frames: 2, draw: truck(1, true) },
  truckHalt2: { cell: 60, ground: 6, size: [17, 8], frames: 2, draw: truck(2, true) },
  truckWreck: { cell: 60, ground: 6, size: [17, 9], frames: still, draw: truckWreck },
  block: { cell: 72, ground: 4, size: [11, 27], frames: still, draw: block(false) },
  blockHalf: { cell: 72, ground: 4, size: [7, 26], frames: still, draw: block(true) },
  blockCleared: { cell: 72, ground: 4, size: [0, 0], frames: still, flat: true, draw: blockCleared },
  spireWreck: { cell: 64, ground: 9, size: [15, 15], frames: still, draw: spireWreck },
} as const satisfies Record<string, Model>;

export type ModelId = keyof typeof MODELS;

/** 한 칸을 굽는다. quarter = 바라보는 쪽 (0 오른쪽, 1 아래, 2 왼쪽, 3 위) */
export function bakeModel(id: ModelId, frame: number, quarter: number): Pixels {
  const m: Model = MODELS[id];
  const g = new Rig();
  m.draw(g, frame);
  const [long, wide] = m.size;
  const side = quarter % 2 === 0;
  return rasterize(g, (quarter / 4) * TAU, {
    cell: m.cell,
    ground: m.ground,
    // 바닥은 깊이 방향으로 절반만 보인다 (raster.ts 의 시점)
    shadow: long > 0 ? [(side ? long : wide) + 1.5, (side ? wide : long) * 0.5 + 2] : undefined,
    outline: OUTLINE,
    outlinePx: m.flat ? 0 : 1,
  });
}
