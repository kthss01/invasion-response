// 기갑병의 장면 (mech.ts 의 모듈과 흔적, 타고난 막아서기 mech_guard, 기관포 mech_gun). 주황 불꽃과 강철색.
import { INK, crack, ease, foe, hash, lerp, mechLook, mechSpot, mechWalk, shockRing, smooth, sparks, speedLines, within, type SceneArt } from '../stage';

const FIST = mechLook({ stage: 1, classId: 'assault', modules: ['mech_charge_punch'] });
const FLAMER = mechLook({ stage: 1, classId: 'heavy', modules: ['mech_flamer'] });

export const MECH_SCENES: readonly SceneArt[] = [
  {
    // 돌진 주먹: 달려들며 지나는 길의 적을 치고, 끝에서 땅을 내리쳐 둘레를 밀어낸다
    id: 'mech_charge_punch',
    loop: 2.8,
    still: 0.92,
    draw(s, t) {
      const [go, hit] = [0.45, 0.8];
      const x = lerp(30, 96, smooth(ease(t, go, hit)));
      const g = 68;
      if (t >= hit) crack(s, 112, 66, 26, ease(t, hit, hit + 0.15), 3);
      // 지나는 길의 적은 옆으로 튕겨 나가고, 끝의 무리는 밀려나 쓰러진다
      for (const [i, [px, py]] of ([[62, 60], [76, 74]] as const).entries()) foe(s, px + 4, py, t, { i, hitAt: go + 0.1 + i * 0.12, push: [10, py < g ? -14 : 12] });
      for (const [i, [px, py]] of ([[112, 56], [124, 64], [116, 74], [134, 54], [138, 72]] as const).entries()) {
        foe(s, px + 5, py, t, { i: i + 2, hitAt: hit + 0.04, kill: i < 3, stun: 0.8, push: [16 + hash(i) * 8, (py - 66) * 0.7] });
      }
      const pose = t < go ? mechWalk(t) : t < hit ? { pose: 'punch' as const, i: 0 } : t < hit + 0.5 ? { pose: 'punch' as const, i: 1 } : { pose: 'idle' as const };
      s.mech(FIST, x, g, t, pose);
      if (within(t, go, hit)) speedLines(s, x - 10, g - 6, t, 1, INK.allyLight, 4);
      shockRing(s, INK.allyLight, 112, 66, 34, ease(t, hit, hit + 0.5));
      sparks(s, 112, 62, ease(t, hit, hit + 0.45), INK.allyLight, 14, 26);
    },
  },
  {
    // 화염 방사: 앞쪽 부채꼴에 길게 불을 뿜고, 불탄 자리가 잠깐 남는다
    id: 'mech_flamer',
    loop: 3.4,
    still: 1.3,
    draw(s, t) {
      const [from, to] = [0.4, 2.2];
      const [x, g] = [30, 68];
      const patches = [[78, 66], [104, 62], [130, 68]] as const;
      for (const [i, [px, py]] of patches.entries()) if (t > from + 0.4 + i * 0.25) s.fire(px, py, 11, t, 3.4 - t);
      for (const [i, [px, py]] of ([[84, 60], [98, 70], [112, 56], [122, 68], [136, 60], [146, 72]] as const).entries()) foe(s, px + 6, py, t, { i, speed: 5, hitAt: from + 0.35 + i * 0.22 });
      s.mech(FLAMER, x, g, t, { pose: within(t, from, to) ? 'flame' : 'idle' });
      const [hx, hy] = mechSpot(x, g, 'hand');
      if (within(t, from, to)) s.flame(hx + 2, hy, 0.03, 104, 0.3, t);
    },
  },
];
