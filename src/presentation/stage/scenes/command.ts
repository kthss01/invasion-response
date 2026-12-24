// 지휘 명령의 장면 (commandOrders.ts 의 order_*). 명령은 흰 겹갈매기(계급장 모양)로 나타낸다.
// 명령을 내리는 대원은 장교 차림(officer)에 분대장 표식(leader)을 단다.
import { INK, ease, firingAt, foe, gunTip, orderCall, orderMark, pushArrow, smooth, speedLines, stream, within, type SceneArt } from '../stage';

export const COMMAND_SCENES: readonly SceneArt[] = [
  {
    // 돌격 앞으로: 분대가 빨라지고, 모두의 탄이 맞은 적을 밀어내며 나아간다
    id: 'order_charge',
    loop: 3.4,
    still: 1.5,
    draw(s, t) {
      const [call, go, end] = [0.35, 0.8, 2.6];
      const on = within(t, go, end);
      const adv = smooth(ease(t, go, end)) * 22 - smooth(ease(t, 3, 3.4)) * 22;
      // 탄에 맞을 때마다 뒤로 밀리는 무리
      const shove = Math.floor(ease(t, go + 0.2, end) * 5) * 5 + ease(t, go + 0.2, end) * 4;
      for (const [i, [x, y]] of ([[98, 50], [110, 60], [102, 72], [122, 48], [130, 66], [140, 56], [148, 74]] as const).entries()) {
        const at = foe(s, x + shove, y, t, { i, speed: on ? 0 : 5, hitAt: i === 1 || i === 4 ? 1.3 + i * 0.2 : undefined });
        if (on && at.alive && i % 2 === 0) pushArrow(s, at.x + 4, y - 10, 1, 0, ease(t % 0.5, 0, 0.5));
      }
      const team = [['support', 16, 48, 'rifle'], ['assault', 40, 63, 'shotgun'], ['heavy', 18, 80, 'mg']] as const;
      for (const [i, [cls, x, g, kind]] of team.entries()) {
        const firing = firingAt(t, go, end, 0.16) && (i + Math.floor(t / 0.16)) % 2 === 0;
        s.soldier(cls, x + adv, g, t, { moving: on, firing, ...(i === 1 ? { officer: 3 as const, leader: true, gun: 'pumpShotgun' as const } : {}) });
        if (on) {
          speedLines(s, x + adv, g, t + i * 0.07, 1, INK.white, 2);
          orderMark(s, x + adv, g, t);
          const [mx, my] = gunTip(x + adv, g, kind);
          stream(s, mx, my, 150, g - 8, t, { from: go, to: end, every: 0.32, spread: 10, seed: i });
        }
      }
      orderCall(s, 40, 63, ease(t, call, call + 0.7));
    },
  },
];
