// 실내 임무 물체 모형 (순수 계산, DOM 없음): 비행체 돌입의 제어반, 기지 방어전의 장치.
// 모양 규칙은 models.ts 와 같다. 제어반(끌 것)은 휘어진 줄기와 굽은 책상, 기지 장치(지킬 것)는 각진 상자와 파란 띠다.
// 몸 좌표: +x 앞, +y 오른쪽, +z 위. 두 종류 모두 앞면이 화면 아래를 본다 (view.ts 의 quarter 1).
import { glow, mat, type Material, type Rig } from '../aliens/raster';
import { ALLY, AMBER, BLACK, CHAR, CONCRETE, CRATE, DEAD, EMBER, GLASS, HAZARD, HORN, HOT, HUB, LAMP, RED, SHELL, STEEL, VIOLET, WHITE } from './materials';
import type { Model } from './models';

const TAU = Math.PI * 2;
const PANEL = mat('#262b33', '#454d59', '#6f7a89', '#a5b1bf');
const SCREEN = glow('#3f9be0', '#d6f0ff');
const FLUID = glow('#3a86b8', '#a9dcf2');
const COPPER = mat('#3a2016', '#6b3d26', '#a5643c', '#dc9c66');

// ─── 비행체 돌입: 제어반 ───

/** 앞이 트인 초승달 책상. 확산 저지의 전원 장치(높이 솟은 두 뿔)와 달리 낮고 넓다 */
function desk(g: Rig, m: Material): void {
  g.part().ball([-1, 0, 1], [9, 15, 1.8], m);
  for (let i = -4; i <= 4; i++) {
    const a = Math.PI + (i / 4) * 1.75;
    g.part().ball([Math.cos(a) * 7 + 3, Math.sin(a) * 15, 4.4], [3.6, 3.8, 3.6 - Math.abs(i) * 0.25], m);
  }
}

/** 등 뒤에서 넘어와 화면을 들고 있는 줄기. lit = 켜짐, 꺼지면 책상 위로 고꾸라진다 */
function stalk(g: Rig, s: number, lit: boolean, m: Material, eye: Material): void {
  const y = s * 10.5;
  if (lit) {
    // 화면은 납작한 비늘판이고, 갈퀴 같은 줄기 끝이 위로 넘어와 붙든다
    const z = 15 + (s === 0 ? 7 : 0);
    g.part().joint([-5, y * 0.7, 5], [-8, y * 1.1, z], [-3, y * 1.05, z + 8.5], [2, 1.6, 0.8], m);
    g.at([-1, y, z], { yaw: -s * 0.35, pitch: -0.25 }, () => {
      g.part().ball([0, 0, 0], [1.1, 6, 5.4], m);
      g.part().ball([1, 0, 0], [0.6, 4.9, 4.3], BLACK);
      for (const [i, w] of [[-2, 2.6], [0, 3.8], [2, 2]] as const) g.part().box([1.7, -(3.8 - w) * 0.6, i], [0.2, w, 0.6], eye);
    });
  } else {
    // 책상 밖으로 고꾸라져 바닥에 닿는다
    g.part().joint([-5, y * 0.7, 5], [-3, y * 1.45, 9], [5, y * 1.75, 3], [1.9, 1.4, 0.9], m);
    g.part().ball([7, y * 1.75, 2], [3.6, 4, 1.4], BLACK);
  }
}

/** 끈 정도: 0 = 켜짐, 1·2 = 끄는 중(가운데 심이 뽑혀 올라오고 화면이 하나씩 고꾸라진다), 3 = 꺼짐 */
const raidConsole = (cut: 0 | 1 | 2 | 3) => (g: Rig, f: number): void => {
  const off = cut === 3;
  const m = off ? DEAD : SHELL;
  desk(g, m);
  const horn = off ? DEAD : HORN;
  const eye = cut > 0 && f % 2 === 1 ? HOT : VIOLET;
  stalk(g, 0, cut < 3, horn, eye);
  stalk(g, -1, cut < 1, cut < 1 ? horn : DEAD, eye);
  stalk(g, 1, cut < 2, cut < 2 ? horn : DEAD, eye);
  // 책상 위 조작판의 빛줄
  if (!off) for (const s of [-1, 1]) g.part().ball([1.5, s * 9.5, 8.2], [1.4, 2.6, 0.7], cut === 0 || (cut === 1 && s > 0) ? VIOLET : BLACK);
  if (cut === 0) g.part().ball([3, 0, 5.6], [4, 4, 1.4], VIOLET);
  else if (!off) {
    // 뽑혀 올라오는 심: 갈고리 네 개가 벌어진다
    const z = cut === 1 ? 9 : 15;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + TAU / 8;
      g.part().limb([4 + Math.cos(a) * 3.4, Math.sin(a) * 3.4, 3], 1.1, [4 + Math.cos(a) * 6, Math.sin(a) * 6, 7], 0.7, HORN);
    }
    g.part().limb([4, 0, 3], 2, [4, 0, z], 2.3, f % 2 ? HOT : VIOLET);
    g.part().ball([4, 0, z + 2.4], [2.8, 2.8, 1.5], HORN);
    const a = f * 2.1;
    g.ball([4 + Math.cos(a) * 6, Math.sin(a) * 7, z - 1 + (f % 2) * 3], 0.8, LAMP); // 불티
  } else {
    g.part().ball([3, 0, 4.6], [3.6, 3.6, 0.9], BLACK); // 빈 구멍
    g.part().limb([10, -7, 1.2], 1.9, [12, 1, 1.2], 1.9, CHAR); // 바닥에 놓인 심
    g.part().ball([12, 2.6, 1.4], [2.2, 1.5, 2], DEAD);
  }
};

// ─── 기지 방어전: 장치 ───

type Wear = 0 | 1;

/** 모든 기지 장치의 받침: 모서리가 각진 강철 판, 앞면의 파란 띠, 네 귀퉁이 말뚝 */
function plinth(g: Rig, worn: Wear, hx = 10, hy = 16): void {
  g.part().box([0, 0, 1.4], [hx, hy, 1.4], STEEL);
  g.part().box([hx + 0.2, 0, 1.4], [0.4, hy - 1.5, 0.8], worn ? CHAR : ALLY);
  for (const x of [-1, 1]) for (const y of [-1, 1]) g.part().box([x * (hx - 1), y * (hy - 1), 3.4], [1, 1, 2], worn && x * y > 0 ? CHAR : HAZARD);
}

const soot = (g: Rig, list: readonly (readonly [number, number, number])[]): void => {
  for (const [x, y, z] of list) g.part().ball([x, y, z], [1.4, 2.6, 2], CHAR);
};

/** 격납고: 요격기 발진대. 연료통 두 개와 조작 상자, 굵은 호스 */
const hangar = (worn: Wear) => (g: Rig, f: number): void => {
  plinth(g, worn);
  for (const y of [-10, -3]) {
    g.part().limb([-3, y, 5], 3.2, [-3, y, worn && y === -3 ? 11 : 16], 3.2, WHITE);
    g.part().box([0.4, y, 10], [0.3, 1.6, 2.4], worn && y === -3 ? CHAR : RED);
  }
  g.part().box([-3, 8.5, 8.5], [4.6, 5, 5.6], PANEL);
  g.part().box([1.8, 8.5, 10.6], [0.4, 3.6, 2], worn && f ? BLACK : SCREEN);
  g.part().box([1.9, 8.5, 6], [0.4, 3.6, 0.9], ALLY);
  g.part().joint([-1, -10, 15], [6, -4, 12], [5, 5, 4], [1.1, 1.1, 1.1], BLACK);
  g.part().limb([-6, 12, 13], 0.6, [-6, 12, 20], 0.6, HUB);
  g.ball([-6, 12, 21], 1.4, f ? AMBER : BLACK);
  if (worn) soot(g, [[2, -6, 6], [2, 5, 13]]);
};

/** 지휘실: 넓은 지휘 탁자 위에 뜬 작전 지도와 뒤쪽 화면 벽. 다른 장치보다 크다 */
const command = (worn: Wear) => (g: Rig, f: number): void => {
  plinth(g, worn, 12, 20);
  // 뒤쪽 화면 세 칸
  for (const s of [-1, 0, 1]) {
    const dead = worn && s === 1;
    // 손상되면 한 칸이 떨어져 비스듬히 기댄다
    g.part().at([dead ? -4 : -8, s * 12, dead ? 8 : 14.5], { roll: dead ? 0.7 : 0 }, () => {
      g.box([0, 0, 0], [1.2, 5.4, 5.6], PANEL);
      g.part().box([1.4, 0, 0.4], [0.3, 4.2, 4], dead ? BLACK : worn && f % 2 ? BLACK : SCREEN);
    });
    g.part().box([-8, s * 12, 5], [1.2, 2, 4], STEEL);
  }
  // 탁자
  g.part().box([4, 0, 5.6], [5.4, 11, 3], PANEL);
  g.part().box([9.6, 0, 5.4], [0.4, 9, 1.2], ALLY);
  g.part().box([4, 0, 9], [4.4, 9.6, 0.5], BLACK);
  // 떠 있는 지도: 각진 판 조각
  for (const [y, h] of [[-6, 1.2], [-2, 2.6], [2, 1.8], [6, worn ? 0 : 3.2]] as const) if (h > 0 && !(worn && f % 2)) g.part().box([3.5, y, 10.6 + h], [2.2, 1.4, h], SCREEN);
  for (const s of [-1, 1]) {
    const bent = worn && s > 0; // 꺾인 경광등 기둥
    g.part().limb([-9, s * 18, 3], 0.7, [-9, s * 18, bent ? 10 : 22], 0.6, HUB);
    if (!bent) g.ball([-9, s * 18, 23], 1.5, f % 2 ? AMBER : BLACK);
  }
  if (worn) soot(g, [[8, -7, 8], [-6, 8, 18]]);
};

/** 연구 계열: 받침대 사이에 세운 유리 배양통과 기록 상자 */
const lab = (worn: Wear) => (g: Rig, f: number): void => {
  plinth(g, worn);
  g.part().limb([-2, -6, 4], 5, [-2, -6, 5], 5, PANEL);
  g.part().limb([-2, -6, 8], 4.2, [-2, -6, worn ? 12 : 18], 4.2, worn ? GLASS : FLUID);
  if (!worn) {
    g.part().limb([-2, -6, 21.5], 5, [-2, -6, 22.5], 5, PANEL);
    g.ball([2.4, -6 + (f % 2), 11 + f * 2], 0.9, WHITE); // 올라오는 거품
  } else for (const [y, z] of [[-10, 15], [-7, 18], [-3, 14]] as const) g.part().box([-2, y, z], [0.5, 0.7, 3], GLASS); // 깨진 통
  for (const s of [-1, 1]) g.part().box([-2, -6 + s * 5.4, worn && s > 0 ? 8 : 13], [0.9, 0.7, worn && s > 0 ? 5 : 9], STEEL);
  g.part().box([-3, 8, 7.4], [4, 5.4, 4.6], PANEL);
  g.part().at([0, 8, 13.6], { pitch: -0.4 }, () => g.box([0, 0, 0], [0.8, 5, 2.6], PANEL));
  g.part().at([1.2, 8, 13.8], { pitch: -0.4 }, () => g.box([0, 0, 0], [0.3, 4, 1.9], worn && f % 2 ? BLACK : SCREEN));
  g.part().box([1.3, 8, 6.5], [0.4, 4, 0.9], ALLY);
  if (worn) soot(g, [[1.6, 10, 9], [3, -8, 5]]);
};

/** 제작 계열: 지붕틀에서 내려오는 압착기와 작업대 */
const shop = (worn: Wear) => (g: Rig, f: number): void => {
  plinth(g, worn);
  for (const s of [-1, 1]) g.part().box([-3, s * 12, worn && s > 0 ? 8 : 12], [1.6, 1.6, worn && s > 0 ? 6 : 10], HAZARD);
  g.part().at([-3, 0, worn ? 19 : 22], { roll: worn ? 0.22 : 0 }, () => g.box([0, 0, 0], [2.4, 14, 2], PANEL));
  g.part().box([-3, 0, 5], [5, 9.4, 2.4], STEEL);
  g.part().box([2.2, 0, 5], [0.4, 8, 0.9], ALLY);
  const z = worn ? 13 : 14 + [0, -2.5][f % 2];
  g.part().limb([-3, 0, z], 1.6, [-3, 0, 20], 1.6, HUB);
  g.part().box([-3, 0, z - 2], [3.4, 5, 1.8], STEEL);
  g.part().box([-3, 0, 8.2], [2.6, 3.6, 0.9], worn ? CHAR : EMBER); // 달군 판
  g.part().box([5, 11, 5], [2.4, 2.8, 2.2], CRATE);
  if (worn) soot(g, [[2, -6, 6], [0, 9, 18]]);
};

/** 발전 계열: 나란히 선 구리 코일 두 개와 굵은 전선 */
const power = (worn: Wear) => (g: Rig, f: number): void => {
  plinth(g, worn);
  for (const s of [-1, 1]) {
    const broken = worn && s > 0;
    const top = broken ? 11 : 19;
    g.part().limb([-2, s * 8, 4], 2.4, [-2, s * 8, top], 2.4, STEEL);
    for (let z = 6; z < top; z += 3.6) g.part().limb([-2, s * 8, z], 4.6, [-2, s * 8, z + 0.6], 4.6, broken ? CHAR : COPPER);
    if (!broken) g.part().ball([-2, s * 8, top + 2.4], [2.6, 2.6, 2], f % 2 ? LAMP : SCREEN);
  }
  g.part().box([2, 0, 7], [3, 2.8, 4.4], PANEL);
  g.part().box([5.2, 0, 8.4], [0.4, 1.6, 1.6], worn && f % 2 ? BLACK : AMBER);
  for (const s of [-1, 1]) g.part().joint([4, s * 2, 3], [8, s * 6, 3], [6, s * 12, 3], [0.9, 0.9, 0.9], BLACK);
  g.part().box([5.3, 0, 5], [0.4, 2.4, 0.8], ALLY);
  if (worn) soot(g, [[3, 9, 8], [5, -2, 9]]);
};

/** 통신·관제·교육 계열: 기계 선반 두 칸과 접시 안테나 */
const comms = (worn: Wear) => (g: Rig, f: number): void => {
  plinth(g, worn);
  for (const y of [-11, -4]) {
    const tilt = worn && y === -4 ? 0.2 : 0;
    g.part().at([-3, y, 11.4], { roll: tilt }, () => {
      g.box([0, 0, 0], [4, 3.2, 8.6], PANEL);
      for (let i = 0; i < 4; i++) g.part().box([4.2, 0, -5.4 + i * 3.6], [0.3, 2.4, 0.9], worn && (i + f) % 2 ? BLACK : (i + f) % 3 === 0 ? AMBER : SCREEN);
    });
  }
  g.part().box([-3, 8, 5], [4, 4.4, 2.4], STEEL);
  g.part().box([1.3, 8, 5], [0.4, 3.6, 0.9], ALLY);
  g.part().limb([-3, 8, 7], 1.2, [-3, 8, 13], 1, HUB);
  g.part().at([-2, 8, worn ? 12 : 17], { pitch: worn ? 0.9 : -0.35, roll: worn ? 0.5 : 0 }, () => {
    g.ball([0, 0, 0], [2, 6.4, 6], WHITE);
    g.part().ball([1.4, 0, 0], [1.4, 4.8, 4.4], PANEL);
    g.part().limb([2, 0, 0], 0.6, [5.4, 0, 0], 0.6, HUB);
    g.ball([6, 0, 0], 1.1, worn ? CHAR : RED);
  });
  if (worn) soot(g, [[2, -6, 14], [2, 8, 8]]);
};

/** 부서진 장치: 그을린 받침, 주저앉은 상자, 남은 불씨. wide 는 지휘실 */
const lost = (wide: boolean) => (g: Rig): void => {
  const hy = wide ? 20 : 16;
  g.part().box([0, 0, 1.2], [wide ? 12 : 10, hy, 1.2], CHAR);
  g.part().at([-3, -hy * 0.4, 4.4], { roll: 0.35, yaw: 0.2 }, () => g.box([0, 0, 0], [4.4, 5, 2.6], DEAD));
  g.part().at([-4, hy * 0.35, 4], { roll: -0.5, yaw: -0.3 }, () => g.box([0, 0, 0], [3.6, 5.4, 2], CHAR));
  g.part().at([5, 1, 3], { yaw: 0.7 }, () => g.box([0, 0, 0], [3.4, 1.6, 0.8], DEAD));
  g.part().limb([-5, 1, 2], 0.9, [-2, 5, 11], 0.6, DEAD);
  g.part().limb([-5, -4, 5], 0.8, [-7, -10, 11], 0.5, DEAD);
  g.part().ball([1, -2, 2.8], [3, 4, 1], EMBER);
  for (const [x, y] of [[13, -9], [12, 8], [-9, hy + 1]] as const) g.part().box([x, y, 0.7], [1.6, 1.2, 0.7], CONCRETE);
};

const device = (draw: Model['draw'], frames = 2, wide = false): Model => ({ cell: wide ? 72 : 64, ground: 8, size: wide ? [13, 21] : [11, 17], frames, draw });
const consoleModel = (cut: 0 | 1 | 2 | 3): Model => ({ cell: 64, ground: 8, size: [11, 18], frames: cut === 3 ? 1 : 4, draw: raidConsole(cut) });

export const ROOM_MODELS = {
  raidConsole0: consoleModel(0),
  raidConsole1: consoleModel(1),
  raidConsole2: consoleModel(2),
  raidConsoleOff: consoleModel(3),
  deviceHangar: device(hangar(0)),
  deviceHangarHurt: device(hangar(1)),
  deviceCommand: device(command(0), 2, true),
  deviceCommandHurt: device(command(1), 2, true),
  deviceLab: device(lab(0), 4),
  deviceLabHurt: device(lab(1)),
  deviceShop: device(shop(0)),
  deviceShopHurt: device(shop(1)),
  devicePower: device(power(0)),
  devicePowerHurt: device(power(1)),
  deviceComms: device(comms(0)),
  deviceCommsHurt: device(comms(1)),
  deviceLost: device(lost(false), 1),
  deviceCommandLost: device(lost(true), 1, true),
} as const satisfies Record<string, Model>;
