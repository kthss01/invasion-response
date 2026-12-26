// 방어구와 소형 장비 모형 (장비 ID 별). 자체 도안이며 원작 장비를 옮기지 않는다.
// 좌표: +x 오른쪽, +y 보는 사람 쪽(앞면), +z 위.
import { glow, mat, type Rig } from '../aliens/raster';
import type { ArmorTier } from '../soldier/armorLook';
import {
  ALLOY, BONE, BRASS, CHITIN, CHROME, CLOTH, DARK, GLASS, G_ACID, G_BLUE, G_FIRE, G_GREEN, G_PSI, G_RED, G_SAMPLE, G_WARM,
  KHAKI, LEATHER, METAL, OLIVE, ORANGE, REDCROSS, RUBBER, WHITE, armorMaterial,
} from './materials';
import type { Model } from './paint';

/** 앞면이 잘 보이게 살짝 눕힌다 */
const facing = (body: Model, roll = -0.28): Model => (g) => g.at([0, 0, 0], { roll }, () => body(g));

/** 방어구: 몸통 받침에 걸친 상반신. 단계가 오르면 견갑·목 보호대·배 판이 커진다 */
export function armorModel(tier: ArmorTier): Model {
  const m = armorMaterial(tier);
  const seam = tier === 3 ? G_SAMPLE : tier === 2 ? CHROME : DARK;
  return facing((g) => {
    // 받침대
    g.limb([0, 0, -14], 1, [0, 0, -9], 1, METAL);
    g.ball([0, 0, -14.5], [5.5, 4, 0.9], DARK);
    // 몸통
    g.part().ball([0, 0, 0], [7.2, 4.4, 8], m);
    g.ball([0, 0, -5.5], [5.8, 3.8, 4.5], tier === 0 ? m : DARK);
    // 목
    g.part().ball([0, 0, 8], [2.9, 2.6, 2], RUBBER);
    if (tier >= 2) g.box([0, -1.2, 8.4], [4.2, 1.6, 2.1], m);
    // 견갑
    const sr = 2.6 + tier * 0.75;
    for (const k of [-1, 1]) {
      g.part().ball([k * (7.2 + tier * 0.5), 0, 4.8], [sr, sr * 0.95, sr * 0.9], m);
      if (tier >= 2) g.ball([k * (8.4 + tier * 0.5), 0, 1.8], [sr * 0.8, sr * 0.8, sr * 0.7], m);
      if (tier === 3) g.box([k * (7.4 + tier * 0.5), sr * 0.9, 4.8], [sr * 0.5, 0.5, 0.45], seam);
    }
    if (tier === 0) {
      // 천 조끼: 주머니와 멜빵
      for (const x of [-3.6, 0, 3.6]) g.part().box([x, 3.8, -2.4], [1.4, 1, 1.8], KHAKI);
      g.part().box([-3, 3.9, 3.6], [0.7, 0.8, 3], DARK);
      g.box([3, 3.9, 3.6], [0.7, 0.8, 3], DARK);
    } else {
      // 가슴 판 두 장과 배 판
      for (const k of [-1, 1]) g.part().at([k * 3, 3.6, 2.6], { yaw: -k * 0.22 }, () => g.box([0, 0, 0], [2.7, 1, 3], m));
      for (let i = 0; i < tier; i++) g.part().box([0, 4.1, -2.4 - i * 2.4], [4.4 - i * 0.6, 0.9, 0.95], m);
      g.box([0, 4.9, 2.6], [0.4, 0.4, 2.6], seam);
      if (tier === 3) g.ball([0, 5, 2.4], [1.5, 0.8, 1.5], G_SAMPLE);
    }
    g.part().box([0, 0, -8.4], [5.6, 3.7, 0.8], LEATHER);
    g.box([0, 3.8, -8.4], [1.2, 0.4, 0.9], tier === 0 ? BRASS : CHROME);
  });
}

function cross(g: Rig, x: number, y: number, z: number, s: number): void {
  g.box([x, y, z], [s, 0.35, s * 0.34], REDCROSS);
  g.box([x, y, z], [s * 0.34, 0.35, s], REDCROSS);
}

/** 약병이 든 주사기 */
const injector = (liquid: ReturnType<typeof glow>, body = CHROME): Model => (g) =>
  g.at([0, 0, 0], { pitch: 0.65 }, () => {
    g.box([-7.5, 0, 0], [0.8, 2.4, 2.4], DARK);
    g.box([-5.6, 0, 0], [1.8, 0.8, 0.8], CHROME);
    g.part().limb([-3.6, 0, 0], 2.5, [4, 0, 0], 2.5, body);
    g.box([0.2, 1.8, 0], [2.9, 0.9, 1.1], liquid);
    g.part().limb([4.8, 0, 0], 1.5, [6.4, 0, 0], 1.1, DARK);
    g.limb([6.6, 0, 0], 0.45, [11, 0, 0], 0.4, CHROME);
  });

/** 막대 모양 투척물 + 안전 손잡이 */
const lever = (g: Rig, z: number): void => {
  g.part().box([0, 0, z], [1.5, 1.3, 1.1], METAL);
  g.at([2.2, 0, z - 0.6], { pitch: 0.5 }, () => g.box([1.4, 0, 0], [2.6, 0.7, 0.4], CHROME));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    g.ball([-3.1 + Math.cos(a) * 1.5, 0.4, z + 0.6 + Math.sin(a) * 1.5], 0.42, BRASS);
  }
};

const INNER = mat('#1a2a26', '#2c463e', '#446a5e', '#6d9a8a');
const PINK = glow('#ff7a9a', '#ffe0e8');
const NAVY = mat('#16233d', '#243a63', '#34558f', '#5b7fc0');
const SHELL = mat('#2c1b26', '#4a2f40', '#6d4659', '#99708a');

/** 소형 장비와 제작품. 키는 items.ts 의 장비 ID 와 같다 */
export const GEAR_MODELS: Readonly<Record<string, Model>> = {
  medkit: facing((g) => {
    g.box([0, 0, 0], [8, 3, 5.6], WHITE);
    g.box([0, 0, 1.4], [8.2, 3.2, 0.35], METAL);
    cross(g, 0, 3.2, -1.2, 3);
    g.part().box([-2.6, 0, 6.6], [0.6, 0.8, 1.2], DARK);
    g.box([2.6, 0, 6.6], [0.6, 0.8, 1.2], DARK);
    g.box([0, 0, 7.8], [3.3, 0.9, 0.6], DARK);
    g.box([-5.4, 3.1, 1.4], [0.8, 0.5, 0.9], CHROME);
    g.box([5.4, 3.1, 1.4], [0.8, 0.5, 0.9], CHROME);
  }),
  grenade: (g) => {
    g.ball([0, 0, -1.4], [4.4, 4.4, 5.2], OLIVE);
    for (const z of [-3.4, -0.8, 1.6]) for (const x of [-2.4, 0, 2.4]) g.box([x, 3.5 - Math.abs(x) * 0.35, z], [0.9, 0.7, 0.9], OLIVE);
    lever(g, 4.4);
  },
  scope: (g) =>
    g.at([0, 0, 0], { pitch: -0.3, yaw: 0.3 }, () => {
      g.limb([-6, 0, 0], 2.1, [6, 0, 0], 2.1, DARK);
      g.part().limb([6, 0, 0], 3, [9.6, 0, 0], 3.3, METAL);
      g.ball([10.8, 0.6, 0], [1.8, 2.8, 2.8], G_BLUE);
      g.part().limb([-8.6, 0, 0], 2.7, [-6.4, 0, 0], 2.7, METAL);
      g.part().ball([0, 0, 2.7], [1.4, 1.4, 1.4], METAL);
      g.part().box([-3.4, 0, -3], [1, 1.4, 1.4], METAL);
      g.box([3.4, 0, -3], [1, 1.4, 1.4], METAL);
      g.box([0, 0, -4.4], [6, 1.6, 0.6], DARK);
    }),
  extended_mag: facing((g) => {
    for (let i = 0; i < 7; i++) g.at([-1.6 + i * i * 0.13, 0, 6 - i * 2.2], { pitch: -0.1 - i * 0.07 }, () => g.box([0, 0, 0], [3, 1.9, 1.3], i % 2 ? DARK : METAL));
    g.part().at([-1.2, 0, 8.2], { pitch: 0.12 }, () => {
      g.limb([-2, 0.2, 0], 1, [1.2, 0.2, 0.2], 1, BRASS);
      g.limb([1.4, 0.2, 0.2], 0.85, [3.2, 0.2, 0.4], 0.35, ORANGE);
    });
    g.part().at([7, 1, -5.6], { pitch: -1.45 }, () => g.limb([-2, 0, 0], 0.8, [2, 0, 0], 0.5, BRASS));
    g.at([9.2, 1, -5.6], { pitch: -1.45 }, () => g.limb([-2, 0, 0], 0.8, [2, 0, 0], 0.5, BRASS));
  }),
  vest: facing((g) => {
    // 방어구보다 납작한 덧조끼: 앞판, 어깨끈, 탄 주머니
    g.box([0, 0, -1], [6, 1.6, 6], KHAKI);
    g.part().box([-3.8, 0, 6.6], [1.5, 1.3, 2.4], KHAKI);
    g.box([3.8, 0, 6.6], [1.5, 1.3, 2.4], KHAKI);
    g.part().box([0, 1.7, 2.2], [4.6, 0.5, 1.8], LEATHER);
    for (const x of [-3.8, 0, 3.8]) {
      g.part().box([x, 2.2, -3.6], [1.5, 1.1, 2.2], OLIVE);
      g.box([x, 3.3, -2.2], [1.5, 0.3, 0.6], DARK);
    }
    g.part().box([-6.6, 0, -2], [0.9, 1.2, 2.6], DARK);
    g.box([6.6, 0, -2], [0.9, 1.2, 2.6], DARK);
  }),
  stun_device: (g) =>
    g.at([0, 0, 0], { pitch: -0.3, roll: -0.25 }, () => {
      g.box([-2, 0, 0], [5.4, 2, 2.4], ORANGE);
      g.box([-2, 2, 0.2], [2.4, 0.4, 1], DARK);
      g.part().at([-5, 0, -4.6], { pitch: 0.25 }, () => g.box([0, 0, 0], [1.9, 1.7, 3.8], RUBBER));
      g.part().box([5, 0, 1.6], [2.6, 0.7, 0.7], CHROME);
      g.box([5, 0, -1.6], [2.6, 0.7, 0.7], CHROME);
      // 두 침 사이의 방전
      g.part().limb([8, 0, 1.9], 0.55, [9.6, 0, 0.5], 0.55, G_BLUE);
      g.limb([9.6, 0, 0.5], 0.55, [8, 0, -0.4], 0.55, G_BLUE);
      g.limb([8, 0, -0.4], 0.55, [9.4, 0, -1.9], 0.55, G_BLUE);
      g.limb([11.5, 0, 2.6], 0.4, [13, 0, 3.4], 0.4, G_BLUE);
      g.limb([11.6, 0, -1], 0.4, [13.4, 0, -1.2], 0.4, G_BLUE);
    }),
  reflex_stim: injector(G_WARM),
  // 방탄 방패: 군청 판에 흰 띠와 관찰창
  riot_shield: facing((g) => {
    g.box([0, 0, 0], [7, 0.9, 9.4], NAVY);
    g.part().box([0, 0, 9.7], [7.2, 1.1, 0.5], METAL);
    g.part().box([0, 1, -8.7], [7, 0.5, 0.8], METAL);
    g.part().box([0, 1, -1.4], [7, 0.4, 1.4], WHITE);
    g.part().box([0, 1, 4.2], [4.6, 0.4, 2.3], METAL);
    g.box([0, 1.4, 4.2], [3.8, 0.3, 1.5], G_BLUE);
    for (const k of [-1, 1]) g.part().box([k * 5.6, 1.1, -5.2], [0.6, 0.4, 0.6], CHROME);
  }),
  // 갑주 방패: 외계 껍질 세 장을 덧댄 판, 뼈색 띠와 두 뿔
  carapace_shield: facing((g) => {
    g.box([0, 0, 0], [7.6, 0.9, 9], SHELL);
    for (const x of [-5, 0, 5]) g.part().ball([x, 1, -4.8], [2.5, 1.3, 4], CHITIN);
    g.part().box([0, 1.3, 0.2], [7.4, 0.4, 1], BONE);
    g.part().box([0, 1, 4.6], [3.6, 0.5, 2], BONE);
    g.box([0, 1.5, 4.6], [2.7, 0.3, 1.1], DARK);
    for (const k of [-1, 1]) g.part().limb([k * 6.2, 0, 8.4], 1.4, [k * 7.6, 0, 12.6], 0.3, BONE);
  }),
  alien_grenade: (g) => {
    g.ball([0, 0, 0], [5.6, 4.6, 4.6], CHITIN);
    for (const a of [-0.75, 0, 0.75]) g.part().limb([Math.sin(a) * 5, 3.2 * Math.cos(a), 2.8], 0.65, [Math.sin(a) * 5.2, 3.4 * Math.cos(a) + 1, -1.6], 0.65, G_ACID);
    g.part().ball([0, 0, 4.8], [2.2, 2, 1.4], DARK);
    g.ball([0, 0.4, 6], 1.1, G_ACID);
    for (const k of [-1, 1]) g.part().limb([k * 5, 0, -1], 1, [k * 7.4, 0, -4.4], 0.4, CHITIN);
  },
  thrust_pack: facing((g) => {
    g.box([0, 0, 2], [3.4, 2, 5], METAL);
    for (const k of [-1, 1]) {
      g.part().limb([k * 5.2, 0, 5], 2.5, [k * 5.2, 0, -1.6], 2.5, CLOTH);
      g.box([k * 5.2, 2.2, 2], [0.8, 0.5, 2.6], ORANGE);
      g.part().limb([k * 5.2, 0, -4], 1.6, [k * 5.2, 0, -5.8], 2.4, DARK);
      g.part().limb([k * 5.2, 0, -7.4], 1.8, [k * 5.2, 0, -11.6], 0.5, G_FIRE);
    }
    g.part().box([0, 2, 3], [1.6, 0.6, 1.6], G_BLUE);
  }),
  mimic_sensor: facing((g) => {
    g.box([0, 0, -2], [4.8, 1.6, 6.4], CLOTH);
    g.box([0, 1.7, 0.6], [3.7, 0.3, 2.9], DARK);
    // 화면: 숨은 표적
    g.box([0, 2, 0.6], [3.2, 0.2, 0.35], G_GREEN);
    g.box([0, 2, 0.6], [0.35, 0.2, 2.4], G_GREEN);
    g.ball([1.6, 2.2, 1.9], [0.8, 0.4, 0.8], G_RED);
    for (const x of [-2.4, 0, 2.4]) g.box([x, 1.8, -5.4], [0.8, 0.4, 0.8], ORANGE);
    g.part().limb([3.6, 0, 4.6], 0.6, [3.6, 0, 9], 0.5, METAL);
    g.ball([3.6, 0, 10], [2.6, 1, 1.5], CHROME);
  }),
  toxin_liner: facing((g) => {
    // 얇은 내피: 소매 없는 웃옷 + 옆구리 여과관
    g.ball([0, 0, -1], [5.6, 2.8, 7.6], INNER);
    g.box([0, 0, 6.8], [4, 1.6, 1.4], INNER);
    for (const k of [-1, 1]) g.part().ball([k * 5, 0, 5.2], [2.1, 2, 2.5], INNER);
    for (let i = 0; i < 4; i++) g.part().box([0, 2.9 - i * 0.12, 2.8 - i * 2.5], [4.2, 0.4, 0.45], CLOTH);
    g.box([0, 3.1, -1], [0.45, 0.5, 6], CHROME);
    g.part().limb([-4, 2.6, -2], 1.1, [-3.4, 2.4, -6], 1.1, G_GREEN);
  }),
  brood_inhibitor: (g) => {
    // 마개 달린 약병 둘
    for (const [x, z, s] of [[-2.8, 0, 1], [4, -1.2, 0.78]] as const) {
      g.part().at([x, 0, z], { scale: s, roll: -0.15 }, () => {
        g.limb([0, 0, -4], 3.1, [0, 0, 2.4], 3.1, GLASS);
        g.limb([0, 1.2, -3.8], 2.3, [0, 1.2, 0.2], 2.3, PINK);
        g.part().limb([0, 0, 4.6], 1.6, [0, 0, 5.6], 1.6, CHROME);
        g.box([0, 0, 7.2], [2.3, 2.3, 0.9], DARK);
        g.part().box([0, 3.2, -0.6], [1.9, 0.5, 1.1], WHITE);
      });
    }
  },
  repair_drone: (g) => {
    g.ball([0, 0, 0], [5, 4.4, 3.4], WHITE);
    g.box([0, 0, 0.2], [5.3, 4.7, 0.5], METAL);
    g.part().ball([0, 4, 0.6], [2, 1.2, 1.6], G_BLUE);
    cross(g, 0, 1.6, 3.4, 1.5);
    for (const k of [-1, 1]) {
      g.part().limb([k * 4.6, 0, 1], 0.7, [k * 8.4, 0, 3], 0.7, METAL);
      g.ball([k * 8.6, 0, 3.8], [3.6, 3.6, 0.5], CLOTH);
      g.ball([k * 8.6, 0, 4.2], 0.9, DARK);
      g.part().joint([k * 2, 2, -2.6], [k * 3.6, 3, -5], [k * 1.6, 3.4, -7], [0.6, 0.55, 0.5], CHROME);
    }
  },
  deploy_plate: facing((g) => {
    g.box([0, 0, 0], [8, 0.9, 6.4], METAL);
    g.part().box([-4.1, 1, 0], [3.4, 0.5, 5.6], CLOTH);
    g.box([4.1, 1, 0], [3.4, 0.5, 5.6], CLOTH);
    g.part().box([0, 1.6, 3.2], [2.6, 0.4, 1], GLASS);
    for (let i = -3; i <= 3; i++) g.box([i * 2.2, 1.6, -4.6], [0.7, 0.3, 0.6], i % 2 ? BRASS : DARK);
    for (const k of [-1, 1]) g.part().limb([k * 6, -0.6, -5], 0.8, [k * 7.6, 4.2, -8.2], 0.8, DARK);
  }),
  impact_plate: facing((g) => {
    // 가슴판 + 충격 흡수 기둥
    g.ball([0, 0, 1], [7.4, 2.6, 7], METAL);
    g.part().box([0, 2.2, 5], [4.6, 0.7, 1.2], ORANGE);
    for (const [x, z] of [[-3.2, 1.4], [3.2, 1.4], [0, -1.2], [-3, -3.6], [3, -3.6]] as const) {
      g.part().ball([x, 2.4, z], [1.7, 1.2, 1.7], DARK);
      g.ball([x, 3.5, z], [0.9, 0.5, 0.9], CHROME);
    }
  }),
  combat_stim: (g) =>
    g.at([0, 0, 0], { pitch: 0.65 }, () => {
      // 굵은 자동 주사기 세 자루 묶음
      for (const y of [-3.2, 3.2]) g.part().limb([-4, y * 0.4, y * 0.75], 2, [4.6, y * 0.4, y * 0.75], 2, REDCROSS);
      g.part().limb([-4, 1.6, 0], 2.2, [4.6, 1.6, 0], 2.2, REDCROSS);
      g.box([0.6, 3.6, 0], [1.6, 0.4, 0.9], WHITE);
      g.part().box([0, 1.4, 0], [1, 3, 5], DARK);
      g.limb([6, 1.6, 0], 1.3, [7.6, 1.6, 0], 1, G_RED);
      g.limb([-6.4, 1.6, 0], 1.4, [-5.4, 1.6, 0], 1.6, CHROME);
    }),
  rebreather: facing((g) => {
    g.ball([0, 0, 0], [5.4, 4, 6], RUBBER);
    // 눈창과 양쪽 여과통
    for (const k of [-1, 1]) {
      g.part().ball([k * 2.4, 3, 2.4], [1.9, 1.2, 1.7], METAL);
      g.ball([k * 2.4, 3.8, 2.4], [1.3, 0.8, 1.1], G_WARM);
      g.part().limb([k * 3.2, 3, -3], 1.9, [k * 5.8, 4, -4.8], 2.3, OLIVE);
      g.ball([k * 6.6, 4.6, -5.3], [1.5, 1.4, 1.5], DARK);
    }
    g.part().ball([0, 4.2, -2.4], [1.6, 1.1, 1.6], CHROME);
    g.part().limb([-5, -1, 3.4], 0.8, [-7, -2, 6], 0.7, LEATHER);
    g.limb([5, -1, 3.4], 0.8, [7, -2, 6], 0.7, LEATHER);
  }),
  flashbang: (g) => {
    // 구멍 뚫린 원통과 흰 띠, 사방으로 튀는 불꽃
    g.limb([0, 0, -6], 3.4, [0, 0, 2.6], 3.4, METAL);
    for (const z of [-4.6, -1.4, 1.6]) g.part().limb([0, 0, z - 0.5], 3.7, [0, 0, z + 0.5], 3.7, z === -1.4 ? WHITE : DARK);
    for (const z of [-3, 0.2]) for (const x of [-1.8, 1.8]) g.box([x, 3.2, z], [0.8, 0.6, 0.8], DARK);
    lever(g, 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      g.part().ball([Math.cos(a) * 9, 0, Math.sin(a) * 8 - 1], [1.1, 1.1, 1.1], G_BLUE);
    }
  },
  stealth_smoke: (g) => {
    const SMOKE = mat('#4c5660', '#717d88', '#9ba7b1', '#cdd6dd');
    for (const [x, z, r] of [[5, 2, 3.4], [8, 5, 3], [4.6, 7, 3.6], [9.4, 0.4, 2.2], [0.6, 9.4, 2.4]] as const) g.part().ball([x, -3, z], r, SMOKE);
    g.part().at([-2, 0, 0], { pitch: -0.12 }, () => {
      g.limb([0, 0, -5], 3, [0, 0, 2.4], 3, CLOTH);
      g.box([0, 2.4, -1.4], [2.2, 0.9, 0.7], WHITE);
      g.box([0, 0, -7.6], [3, 3, 0.6], DARK);
      lever(g, 6);
    });
  },
  personal_shield: (g) => {
    // 허리 발생기와 그 위의 반구 막
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      g.ball([Math.cos(a) * 10.4, 0, Math.sin(a) * 10.4 - 2], 0.75, G_BLUE);
    }
    for (let i = 1; i < 12; i++) {
      const a = (i / 12) * Math.PI;
      g.ball([Math.cos(a) * 6.4, 3, Math.sin(a) * 7.6 - 2], 0.5, G_BLUE);
    }
    g.part().ball([0, 0, -4.4], [6.4, 5, 2.4], METAL);
    g.ball([0, 0.6, -2.6], [3.6, 2.8, 1.6], DARK);
    g.ball([0, 1, -1.4], [2, 1.8, 1.4], G_BLUE);
    for (const k of [-1, 1]) g.part().box([k * 6.6, 1, -4.6], [1.6, 1.6, 1.4], LEATHER);
  },
  mind_shield: (g) => {
    // 관자놀이에 두르는 띠
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      g.box([Math.cos(a) * 8, Math.sin(a) * 8, 0], [1.2, 1.2, 1.5], METAL);
    }
    for (const a of [0.45, Math.PI - 0.45]) {
      g.part().ball([Math.cos(a) * 8.4, Math.sin(a) * 8.4, 0.4], [2.3, 1.7, 2.6], WHITE);
      g.ball([Math.cos(a) * 9.4, Math.sin(a) * 9.8, 0.6], 1.2, G_PSI);
    }
    g.part().ball([0, 8.6, 0.6], [2, 1.2, 2], DARK);
    g.ball([0, 9.8, 0.8], 1.2, G_PSI);
  },
  psi_guard: facing((g) => {
    // 머리를 감싸는 투구와 결정 셋
    g.ball([0, 0, 1.6], [6, 5.6, 6.4], WHITE);
    g.part().box([0, 4.6, -0.6], [3.9, 1.4, 1.5], DARK);
    g.box([0, 6, -0.6], [3.2, 0.3, 0.6], G_PSI);
    g.part().ball([0, 1, -5.6], [4.4, 3.8, 2.4], METAL);
    for (const [x, z, h] of [[0, 8.4, 3.4], [-4.4, 6.4, 2.6], [4.4, 6.4, 2.6]] as const) g.part().limb([x, 0.6, z], 1.2, [x * 1.35, 0.6, z + h], 0.4, G_PSI);
    for (const k of [-1, 1]) g.part().ball([k * 6, 0.8, 0], [1.5, 2.2, 2.4], METAL);
  }),
  // 진입 열쇠: 고리 달린 외계 합금 열쇠
  nest_key: (g) =>
    g.at([0, 0, 0], { pitch: 0.7 }, () => {
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        g.ball([-6 + Math.cos(a) * 3.8, 0, Math.sin(a) * 3.8], 1.3, ALLOY);
      }
      g.part().ball([-6, 0, 0], 1.9, G_PSI);
      g.part().limb([-1.6, 0, 0], 1.3, [9.4, 0, 0], 1.1, ALLOY);
      g.box([5.6, 0, -2.2], [0.8, 0.9, 1.7], ALLOY);
      g.box([8.6, 0, -2.8], [0.8, 0.9, 2.3], ALLOY);
      g.limb([0.4, 1.2, 0], 0.5, [8, 1.1, 0], 0.5, G_PSI);
    }),
};
