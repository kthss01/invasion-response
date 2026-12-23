// 총 모형: 총기 9종 × 무기 단계 3종. 총마다 길이·탄창·개머리판이 달라 색을 빼도 구별된다. 자체 도안이며 원작 총을 옮기지 않는다.
// 좌표: +x 총구, +y 보는 사람 쪽(총의 옆면), +z 위.
import type { GunId, WeaponTier } from '../../squad/contract';
import type { Rig, Vec } from '../aliens/raster';
import { BRASS, CHROME, DARK, GLASS, METAL, RUBBER, TIER_LOOK } from './materials';
import type { Model } from './paint';
import { cannonModel } from '../enhanced/itemModels';

interface GunShape {
  /** 몸통 반길이·반높이 */
  body: [number, number];
  /** 총열 길이·굵기 */
  barrel: [number, number];
  /** 총열 덮개 길이 (0 = 없음) */
  guard: number;
  stock: 'full' | 'wire' | 'thumb' | 'spade';
  mag: 'curved' | 'box' | 'short' | 'tube' | 'drum' | 'belt';
  sight: 'rail' | 'dot' | 'scope' | 'bigScope' | 'none';
  bipod?: boolean;
  /** 앞으로 당기는 펌프 손잡이 */
  pump?: boolean;
  /** 옆에 겹친 총열 */
  shroud?: boolean;
}

export const GUN_SHAPES: Readonly<Record<GunId, GunShape>> = {
  assaultRifle: { body: [8, 2.6], barrel: [11, 0.9], guard: 8, stock: 'full', mag: 'curved', sight: 'rail' },
  battleRifle: { body: [8.5, 2.8], barrel: [15, 1], guard: 10, stock: 'full', mag: 'box', sight: 'scope' },
  carbine: { body: [6.5, 2.4], barrel: [6, 0.9], guard: 5, stock: 'wire', mag: 'curved', sight: 'dot' },
  pumpShotgun: { body: [7, 2.4], barrel: [18, 1.3], guard: 0, stock: 'full', mag: 'tube', sight: 'none', pump: true },
  autoShotgun: { body: [8, 3.2], barrel: [9, 1.7], guard: 7, stock: 'wire', mag: 'drum', sight: 'rail' },
  sniperRifle: { body: [8, 2.2], barrel: [25, 0.9], guard: 9, stock: 'thumb', mag: 'short', sight: 'bigScope', bipod: true },
  dmr: { body: [8, 2.5], barrel: [18, 0.9], guard: 11, stock: 'thumb', mag: 'box', sight: 'scope' },
  lmg: { body: [9.5, 3.1], barrel: [14, 1.1], guard: 8, stock: 'full', mag: 'drum', sight: 'rail', bipod: true },
  hmg: { body: [11, 4.1], barrel: [18, 1.7], guard: 0, stock: 'spade', mag: 'belt', sight: 'none', bipod: true, shroud: true },
  // 기갑병 전용. 그림은 cannonModel 이 맡고, 이 값은 목록을 채우는 자리다
  rotaryCannon: { body: [11, 4.4], barrel: [16, 2.2], guard: 0, stock: 'spade', mag: 'belt', sight: 'none', shroud: true },
};

function magazine(g: Rig, s: GunShape, tier: WeaponTier): void {
  const look = TIER_LOOK[tier];
  const z = -s.body[1];
  const cell = (p: Vec, h: Vec): void => {
    // 레이저·펄스는 탄창 대신 빛나는 전지
    g.box(p, h, look.grip);
    if (tier !== 'conventional') g.box([p[0], p[1] + h[1], p[2]], [h[0] * 0.45, 0.35, h[2] * 0.6], look.light);
  };
  g.part();
  if (s.mag === 'curved') {
    if (tier !== 'conventional') return cell([2.5, 0, z - 3], [1.7, 1, 3.2]);
    for (let i = 0; i < 4; i++) g.at([2.4 + i * i * 0.16, 0, z - 1 - i * 1.7], { pitch: -0.1 - i * 0.1 }, () => g.box([0, 0, 0], [1.6, 0.9, 1.1], look.grip));
  } else if (s.mag === 'box') cell([2.6, 0, z - 2.4], [2, 1, 2.6]);
  else if (s.mag === 'short') cell([2.2, 0, z - 1], [1.8, 0.9, 1.3]);
  else if (s.mag === 'drum') {
    g.ball([2.6, 0.3, z - 3.2], [4, 1.8, 4], look.grip);
    g.ball([2.6, 1.7, z - 3.2], [1.5, 0.7, 1.5], tier === 'conventional' ? CHROME : look.light);
    g.box([2.6, 0, z - 0.4], [1.5, 1, 1.2], look.grip);
  } else if (s.mag === 'tube') g.limb([s.body[0], 0, -0.9], 1.1, [s.body[0] + s.barrel[0] * 0.8, 0, -0.9], 1.1, look.body);
  else {
    // 탄띠와 탄통
    g.box([1, 1, z - 4.4], [4, 2, 3.4], look.grip);
    g.box([1, 3, z - 4.4], [2.6, 0.3, 0.7], look.light);
    for (let i = 0; i < 4; i++) g.box([4.4 - i * 0.9, 2.2, z + 1.8 - i * 0.9], [0.34, 1.5, 0.55], tier === 'conventional' ? BRASS : look.light);
  }
}

function stock(g: Rig, s: GunShape, tier: WeaponTier): void {
  const { grip } = TIER_LOOK[tier];
  const x = -s.body[0];
  g.part();
  if (s.stock === 'full') {
    g.at([x - 4.5, 0, -0.6], { pitch: -0.1 }, () => g.box([0, 0, 0], [5, 0.9, 1.4], grip));
    g.box([x - 9, 0, -1.4], [1, 1, 3], RUBBER);
  } else if (s.stock === 'wire') {
    g.box([x - 4, 0, 1], [4.4, 0.6, 0.5], METAL);
    g.box([x - 4, 0, -1.9], [4.2, 0.6, 0.5], METAL);
    g.box([x - 8.4, 0, -0.8], [0.7, 0.9, 2.6], RUBBER);
  } else if (s.stock === 'thumb') {
    g.box([x - 5.5, 0, 0.6], [6, 0.9, 1.1], grip);
    g.at([x - 5.6, 0, -2.4], { pitch: -0.32 }, () => g.box([0, 0, 0], [5, 0.8, 0.8], grip));
    g.box([x - 11, 0, -1.4], [1, 1, 3.2], RUBBER);
    g.box([x - 7, 0, 2.2], [2.6, 0.9, 0.6], RUBBER);
  } else {
    // 두 손 손잡이
    g.box([x - 1.6, 0, 0.2], [1.8, 1.2, 1.2], METAL);
    g.box([x - 3.4, 0, 0], [0.8, 1.2, 4.4], grip);
  }
}

function sight(g: Rig, s: GunShape, tier: WeaponTier): void {
  const { light } = TIER_LOOK[tier];
  const z = s.body[1];
  g.part();
  if (s.sight === 'rail') {
    g.box([0, 0, z + 0.5], [s.body[0] * 0.8, 0.7, 0.5], DARK);
    g.box([-s.body[0] * 0.6, 0, z + 1.6], [0.7, 0.6, 0.9], DARK);
  } else if (s.sight === 'dot') {
    g.box([0, 0, z + 0.4], [2.6, 0.8, 0.5], DARK);
    g.box([0.2, 0, z + 2.2], [1.7, 1, 1.5], DARK);
    g.box([0.2, 0.9, z + 2.3], [0.8, 0.3, 0.7], tier === 'conventional' ? GLASS : light);
  } else if (s.sight === 'scope' || s.sight === 'bigScope') {
    const L = s.sight === 'bigScope' ? 7 : 4.6;
    g.box([-1.6, 0, z + 0.9], [0.7, 0.6, 0.9], METAL);
    g.box([2, 0, z + 0.9], [0.7, 0.6, 0.9], METAL);
    g.limb([-L * 0.75, 0, z + 2.8], 1.1, [L * 0.75, 0, z + 2.8], 1.1, DARK);
    g.box([L * 0.85, 0, z + 2.8], [1.4, 1.6, 1.6], DARK);
    g.box([-L * 0.85, 0, z + 2.8], [1, 1.4, 1.4], DARK);
    g.box([L * 0.85 + 1.5, 0, z + 2.8], [0.4, 1.2, 1.2], tier === 'conventional' ? GLASS : light);
  }
}

/** 총 모형 */
export function gunModel(gun: GunId, tier: WeaponTier): Model {
  if (gun === 'rotaryCannon') return cannonModel(tier); // 기갑병의 팔에 다는 기관포 (enhanced/itemModels.ts)
  const s = GUN_SHAPES[gun];
  const look = TIER_LOOK[tier];
  const [L, H] = s.body;
  return (g) =>
    // 옆면이 잘 보이게 눕히고 총구를 살짝 든다
    g.at([0, 0, 0], { pitch: -0.32 }, () =>
      g.at([0, 0, 0], { roll: -0.34 }, () => {
        stock(g, s, tier);
        // 총열과 덮개
        const [bl, br] = s.barrel;
        const x1 = L + bl;
        g.part();
        if (tier === 'conventional') {
          g.box([L + bl / 2, 0, 0.5], [bl / 2 + 0.5, br, br], METAL);
          g.box([x1, 0, 0.5], [1.3, br + 0.5, br + 0.5], DARK);
        } else if (tier === 'laser') {
          // 집광 막대와 고리
          g.box([L + bl / 2, 0, 0.5], [bl / 2, br * 0.8, br * 0.8], look.light);
          for (let x = L + 1.5; x < x1; x += 3) g.box([x, 0, 0.5], [0.7, br + 0.7, br + 0.7], look.body);
          g.box([x1, 0, 0.5], [0.9, br + 1, br + 1], look.body);
        } else {
          // 두 갈래 가속 레일 사이에 빛
          g.box([L + bl / 2, 0, 0.5], [bl / 2, br * 0.6, br * 0.7], look.light);
          g.box([L + bl / 2, 0, 0.5 + br + 0.5], [bl / 2 + 0.6, br + 0.3, 0.6], look.body);
          g.box([L + bl / 2, 0, 0.5 - br - 0.5], [bl / 2 + 0.6, br + 0.3, 0.6], look.body);
        }
        if (s.shroud) for (let x = L + 3; x < x1 - 2; x += 3.4) g.box([x, 0, 0.5], [0.9, br + 1.1, br + 1.1], look.body);
        if (s.guard) {
          g.part().box([L + s.guard / 2, 0, 0], [s.guard / 2, 1.5, H * 0.72], look.grip);
          for (let x = L + 1.5; x < L + s.guard - 0.6; x += 2.2) g.box([x, 1.5, 0.2], [0.5, 0.25, H * 0.34], tier === 'conventional' ? DARK : look.light);
        }
        magazine(g, s, tier);
        if (s.pump) {
          g.part().box([L + bl * 0.42, 0, -0.8], [3.4, 1.9, 1.7], look.grip);
          for (let i = -1; i <= 1; i++) g.box([L + bl * 0.42 + i * 2, 1.9, -0.8], [0.4, 0.25, 1.3], DARK);
        }
        // 몸통
        g.part().box([0, 0, 0], [L, 1.6, H], look.body);
        g.box([-L * 0.1, 1.6, H * 0.25], [L * 0.32, 0.25, H * 0.3], DARK);
        g.box([L * 0.62, 1.6, -H * 0.25], [L * 0.2, 0.3, H * 0.24], look.light);
        // 손잡이와 방아쇠울
        if (s.stock !== 'spade') {
          g.part().at([-L * 0.55, 0, -H - 1.8], { pitch: 0.35 }, () => g.box([0, 0, 0], [1.2, 1, 2.5], look.grip));
          g.box([-L * 0.2, 0, -H - 1.3], [1.2, 0.5, 0.35], METAL);
        }
        sight(g, s, tier);
        if (s.bipod) {
          const x = L + bl * (s.stock === 'spade' ? 0.35 : 0.62);
          g.part().limb([x, 0.6, -0.4], 0.6, [x + 3.4, 1.8, -8.5], 0.55, METAL);
          g.limb([x, -0.6, -0.4], 0.6, [x - 2.4, -1.4, -8.5], 0.55, METAL);
        }
      }),
    );
}
