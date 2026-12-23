// 기갑병 품목 그림 (정비소·개조 화면·연구 그림): 슈트 세 단계와 회전 기관포. 이름과 ID 는 [잠정]이다.
// 슈트는 전장 그림(mechBody.ts)의 뼈대를 그대로 써서, 고른 물건과 전장에서 보는 모습이 같다.
import type { WeaponTier } from '../../squad/contract';
import type { Rig } from '../aliens/raster';
import { BRASS, CHROME, DARK, METAL, TIER_LOOK } from '../art/materials';
import type { Model } from '../art/paint';
import { MECH_POSES, drawMechBody, type MechGear, type MechStage } from './mechBody';

const NONE: MechGear = { arm: null, shoulder: null, back: null };

/** 슈트 한 벌 (장비를 달지 않은 상태, 앞 오른쪽에서 본 모습) */
export function suitModel(stage: MechStage, tier: WeaponTier = 'conventional'): Model {
  // 품목 그림의 +y 는 보는 사람 쪽이고 전장 뼈대의 앞은 +x 다: 앞이 보이게 돌린다
  return (g) => g.at([0, 0, 0], { yaw: 0.95 }, () => drawMechBody(g, { stage, classId: 'rookie', tier, gear: NONE }, MECH_POSES[0]));
}

/** 회전 기관포: 여러 총열을 묶은 굵은 포신과 드럼 탄통. 어떤 보병 총보다 굵고 손잡이 대신 팔 고정대가 있다 */
export function cannonModel(tier: WeaponTier): Model {
  const look = TIER_LOOK[tier];
  return (g: Rig) =>
    g.at([0, 0, 0], { pitch: -0.3 }, () =>
      g.at([0, 0, 0], { roll: -0.3 }, () => {
        // 총열 묶음
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.part().limb([7, Math.cos(a) * 2.6, Math.sin(a) * 2.6], 1, [27, Math.cos(a) * 2.6, Math.sin(a) * 2.6], 1, tier === 'conventional' ? METAL : look.light);
        }
        for (const x of [11, 18, 25.5]) {
          g.part().ball([x, 0, 0], [0.9, 4.4, 4.4], look.body);
        }
        // 몸통과 덮개
        g.part().box([0, 0, 0], [7.5, 3.8, 4.6], look.body);
        g.box([0, 3.9, 1.2], [5, 0.3, 1.2], DARK);
        g.box([4, 3.9, -2], [2, 0.35, 0.9], look.light);
        // 위쪽 팔 고정대
        g.part().box([-1, 0, 6.6], [4.6, 1.6, 1.2], DARK);
        for (const x of [-4.4, 2.4]) g.box([x, 0, 5.4], [0.9, 1.8, 1.4], METAL);
        // 뒤쪽 전동기
        g.part().limb([-8, 0, 0], 3.2, [-13, 0, 0], 2.6, DARK);
        g.ball([-13.6, 0, 0], [0.9, 2.2, 2.2], CHROME);
        // 드럼 탄통과 급탄띠
        g.part().ball([-2, 1, -9.4], [6, 3.4, 6], look.grip);
        g.ball([-2, 4, -9.4], [2.4, 0.9, 2.4], tier === 'conventional' ? CHROME : look.light);
        for (let i = 0; i < 4; i++) g.part().box([4.4 - i * 0.2, 3.4, -3.4 - i * 1.6], [1.2, 0.8, 0.6], tier === 'conventional' ? BRASS : look.light);
      }),
    );
}

/** 품목 ID → 모형. mech 세션이 다른 ID 를 쓰면 여기 열쇠만 바꾼다 */
export const ENHANCED_MODELS: Readonly<Record<string, Model>> = {
  mech_suit_1: suitModel(1),
  mech_suit_2: suitModel(2),
  mech_suit_3: suitModel(3),
  mech_cannon_conventional: cannonModel('conventional'),
  mech_cannon_laser: cannonModel('laser'),
  mech_cannon_pulse: cannonModel('pulse'),
};
