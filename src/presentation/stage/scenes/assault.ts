// 돌격병 능력의 장면 (classes.ts 의 assault_*). 돌격병은 산탄총을 들고 무리 코앞에서 싸운다.
import { INK, cellsBar, ease, foe, guardRing, gunTip, hexFlash, lerp, pellets, pushArrow, shockRing, smooth, speedLines, within, type SceneArt } from '../stage';

export const ASSAULT_SCENES: readonly SceneArt[] = [
  {
    // 돌입: 가까운 적 쪽으로 뛰쳐나가 코앞에서 빠르게 쏘고, 끝나면 제자리로 돌아온다
    id: 'assault_close_quarters',
    loop: 3,
    still: 0.84,
    draw(s, t) {
      const [home, front] = [30, 70];
      const out = smooth(ease(t, 0.3, 0.6));
      const back = smooth(ease(t, 2.1, 2.55));
      const x = lerp(home, front, out - back);
      const shots = [0.75, 1.15, 1.55];
      const pack = [[104, 56], [112, 66], [118, 50], [124, 62], [132, 56], [140, 68]] as const;
      for (const [i, [px, py]] of pack.entries()) foe(s, px, py, t, { i, speed: 5, hitAt: shots[i >> 1] + 0.06 + (i & 1) * 0.05, push: [9, (py - 60) * 0.3] });
      // 떠난 자리 (돌아올 곳)
      if (out > 0 && back < 1) {
        s.globalAlpha = 0.5;
        for (const dx of [-5, -2, 1, 4]) s.fillRect(home + dx, 63, 2, 1);
        s.globalAlpha = 1;
      }
      const running = within(t, 0.3, 0.6);
      const returning = within(t, 2.1, 2.55);
      const firing = shots.some((at) => within(t, at, at + 0.09));
      s.soldier('assault', x, 62, t, { gun: 'pumpShotgun', moving: running || returning, firing, act: !firing && shots.some((at) => within(t, at + 0.12, at + 0.3)) ? { kind: 'pump', k: 0.5 } : null });
      if (running) speedLines(s, x, 62, t, 1, INK.white);
      const [mx, my] = gunTip(x, 62, 'shotgun');
      for (const at of shots) pellets(s, mx, my, 0, ease(t, at, at + 0.25), { n: 7, spread: 0.7, range: 44 });
    },
  },
  {
    // 반격 충격: 맞거나 막는 순간 둘레의 적을 밀어낸다
    id: 'assault_counter',
    loop: 2.6,
    still: 0.92,
    draw(s, t) {
      const hit = 0.7;
      const [x, g] = [66, 62];
      const ring = [[92, 58], [88, 72], [44, 74], [40, 56], [70, 44], [100, 68]] as const;
      for (const [i, [px, py]] of ring.entries()) {
        const d = Math.hypot(px - x, py - g) || 1;
        const push = [((px - x) / d) * 26, ((py - g) / d) * 18] as const;
        // 먼저 덤벼든 한 마리는 팔을 휘두른다
        if (i === 0 && t < hit) s.alien('chaser', px - t * 8, py, { act: t < 0.45 ? 'wind' : 'strike', k: ease(t, 0, 0.45) });
        else foe(s, px - (i === 0 ? hit * 8 : 0), py, t, { i, dir: px < x ? 0 : 4, speed: px < x ? -6 : 6, hitAt: hit + 0.05, kill: i % 3 === 1, push, stun: 0.9 });
        pushArrow(s, lerp(x, px, 0.75), lerp(g - 8, py - 8, 0.75), push[0], push[1], ease(t, hit + 0.02, hit + 0.5), INK.fire);
      }
      s.soldier('assault', x, g, t, { gun: 'pumpShotgun', hitFlash: within(t, hit - 0.05, hit + 0.04), act: within(t, hit - 0.05, hit + 0.17) ? { kind: 'hit', k: ease(t, hit - 0.05, hit + 0.17) } : null });
      cellsBar(s, x, g, t < hit - 0.05 || t > 2.3 ? 3 : 2, 3, { lost: ease(t, hit - 0.05, hit + 0.45) });
      guardRing(s, x, g, ease(t, hit - 0.05, hit + 0.3), 'lost');
      hexFlash(s, x, g - 10, 13, ease(t, hit, hit + 0.3), INK.fire);
      shockRing(s, INK.fire, x, g - 6, 38, ease(t, hit, hit + 0.5));
    },
  },
];
