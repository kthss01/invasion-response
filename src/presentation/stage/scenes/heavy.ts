// 중화기병 능력의 장면 (classes.ts 의 heavy_*). 로켓은 폭발, 기관총은 탄 줄기로 읽힌다.
import { beat, blastAt, ease, firingAt, foe, gunTip, hash, lerp, puff, scorch, stunStars, tracer, within, type SceneArt } from '../stage';

/** 로켓이 떨어지는 무리 (오른쪽 가운데) */
const CLUSTER = [[112, 50], [128, 47], [120, 58], [137, 56], [109, 66], [127, 68], [142, 66]] as const;

export const HEAVY_SCENES: readonly SceneArt[] = [
  {
    // 로켓 발사기: 밀집한 무리에 로켓 한 발. 0.3초에 쏘고 0.75초에 터진다
    id: 'heavy_rocket_launcher',
    loop: 2.6,
    still: 0.95,
    draw(s, t) {
      const hit = 0.75;
      if (t > hit) scorch(s, 124, 58, 20, 0.5 * (1 - ease(t, 2.1, 2.6)));
      for (const [i, [x, y]] of CLUSTER.entries()) foe(s, x + 4, y, t, { i, hitAt: hit + hash(i) * 0.06, push: [(x - 124) * 0.5, (y - 58) * 0.4] });
      s.soldier('heavy', 26, 64, t, { gun: 'hmg', act: within(t, 0.3, 0.65) ? { kind: 'rocket', k: ease(t, 0.3, 0.65) } : null });
      const k = ease(t, 0.3, hit);
      if (k > 0 && k < 1) {
        for (let i = 1; i <= 4; i++) puff(s, lerp(40, 122, k - i * 0.07), lerp(51, 57, k - i * 0.07) + 1, 3, k - i * 0.07 > 0 ? i / 5 : 0, '#8a8880');
        s.shot('rocket', lerp(40, 122, k), lerp(51, 57, k), 0.07, t);
      }
      puff(s, 20, 54, 5, ease(t, 0.3, 0.9), '#8a8880'); // 뒤로 빠지는 발사 연기
      blastAt(s, 124, 58, 32, ease(t, hit, hit + 0.85));
    },
  },
  {
    // 탄막: 2초 동안 기관총이 위아래로 훑으며 두 배로 쏜다. 맞은 원거리 적은 조준이 끊긴다
    id: 'heavy_suppress',
    loop: 3,
    still: 1.2,
    draw(s, t) {
      const [from, to, every] = [0.4, 2.4, 0.05];
      /** 훑는 높이 */
      const sweep = (at: number): number => 58 + Math.sin((at - from) * 4.2) * 17;
      const row = [[118, 44], [131, 50], [112, 58], [126, 64], [136, 71], [116, 74]] as const;
      for (const [i, [x, y]] of row.entries()) {
        // 훑는 줄이 그 높이를 처음 지나는 때에 맞는다
        let hitAt = to;
        for (let at = from; at < to; at += every) {
          if (Math.abs(sweep(at) - (y - 6)) < 3) {
            hitAt = at + 0.3;
            break;
          }
        }
        foe(s, x + 6, y, t, { i, hitAt, push: [5, 0] });
      }
      // 원거리 적: 조준(wind)하다가 맞고 멈춘다
      const aimBroken = t >= 0.75 && t < 2.6;
      s.alien('spitter', 146, 58, { act: aimBroken ? (t < 1 ? 'hurt' : 'move') : 'wind', k: aimBroken ? 0 : beat(t, 0.6), flash: within(t, 0.75, 0.83) });
      if (aimBroken) stunStars(s, 146, 40, t);
      const firing = firingAt(t, from, to, every);
      s.soldier('heavy', 28, 66, t, { gun: 'hmg', firing, spin: ease(t, from, from + 0.5), aimX: 1, aimY: (sweep(t) - 59) / 100 });
      const [mx, my] = gunTip(28, 66, 'mg');
      for (let i = 0; from + i * every < to; i++) {
        const at = from + i * every;
        tracer(s, mx, my + (sweep(at) - 58) * 0.12, 152, sweep(at), (t - at) / 0.32, 'conventional', i % 3 ? 7 : 12, true);
      }
    },
  },
];
