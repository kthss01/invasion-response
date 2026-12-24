// 의무병 능력의 장면 (classes.ts 의 support_*). 회복은 초록 십자와 차오르는 체력 칸으로 읽힌다.
import { INK, cellsBar, ease, firingAt, foe, gunTip, healCross, shockRing, stream, within, type SceneArt } from '../stage';

export const SUPPORT_SCENES: readonly SceneArt[] = [
  {
    // 의무 장비: 둘레의 다친 대원을 한 칸씩 회복한다
    id: 'support_medic_kit',
    loop: 3,
    still: 1.25,
    draw(s, t) {
      const heal = 0.9;
      const healed = t >= heal + 0.1 && t < 2.7;
      for (const [i, [x, y]] of ([[128, 52], [138, 64], [146, 48]] as const).entries()) foe(s, x + 8, y, t, { i, speed: 5, hitAt: 1.5 + i * 0.4 });
      shockRing(s, INK.safe, 52, 58, 40, ease(t, heal, heal + 0.6));
      s.soldier('sniper', 30, 76, t, { gun: 'sniperRifle' });
      s.soldier('support', 52, 62, t, { act: within(t, 0.4, heal + 0.3) ? { kind: 'heal', k: ease(t, 0.4, heal + 0.3) } : null });
      const firing = firingAt(t, 1.3, 2.5, 0.2);
      s.soldier('assault', 80, 66, t, { gun: 'autoShotgun', firing, hitFlash: within(t, 0.1, 0.18) });
      cellsBar(s, 30, 76, healed ? 3 : 2, 3);
      cellsBar(s, 52, 62, 3, 3);
      cellsBar(s, 80, 66, healed ? 2 : 1, 3);
      const [mx, my] = gunTip(80, 66, 'shotgun');
      stream(s, mx, my, 136, 50, t, { from: 1.3, to: 2.5, every: 0.2, spread: 16 });
      for (const [x, y, d] of [[80, 38, 0], [30, 48, 0.08], [52, 34, 0.16]] as const) healCross(s, x, y, ease(t, heal + d, heal + d + 0.9), 3);
    },
  },
];
