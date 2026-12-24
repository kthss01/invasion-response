// 분대 고유 스킬의 장면 (squadSpecialties.ts, id 는 squad_<특기>). 분대 스킬은 파랑과 흰색으로 나타낸다.
// 한 사람이 아니라 분대가 쓰는 스킬이므로 대원 셋을 함께 세운다.
import { INK, blastAt, bolt, chest, ease, foe, ringAt, scorch, shellDrop, shockRing, within, type SceneArt, type Stage } from '../stage';

/** 왼쪽에 선 분대 셋 (저격, 분대장 돌격, 중화기) */
function squad(s: Stage, t: number, firing = false): void {
  s.soldier('sniper', 16, 50, t, { gun: 'sniperRifle' });
  s.soldier('assault', 38, 64, t, { gun: 'pumpShotgun', leader: true, firing });
  s.soldier('heavy', 18, 80, t, { gun: 'hmg' });
}

export const SQUAD_SCENES: readonly SceneArt[] = [
  {
    // 이동 탄막: 포탄이 적이 많은 쪽으로 걸어 나가듯 줄지어 떨어진다
    id: 'squad_battery',
    loop: 3.2,
    still: 1.42,
    draw(s, t) {
      const shells = [[66, 60], [86, 56], [106, 62], [126, 57], [146, 63]] as const;
      /** i 번째 포탄이 땅에 닿는 시각 */
      const land = (i: number): number => 0.7 + i * 0.24;
      for (const [i, [x, y]] of shells.entries()) {
        if (t > land(i)) scorch(s, x, y, 9, 0.5 * (1 - ease(t, 2.7, 3.2)));
        // 떨어질 자리를 먼저 알리는 파란 고리
        else if (t > land(i) - 0.6) ringAt(s, INK.ally, x, y, 10, 2, 3);
      }
      const horde = [[70, 52], [78, 68], [92, 62], [100, 48], [112, 70], [118, 56], [130, 66], [136, 50], [148, 58], [152, 72]] as const;
      for (const [i, [x, y]] of horde.entries()) {
        // 가장 가까운 포탄에 맞는다
        const near = shells.reduce((best, p, j) => (Math.abs(p[0] - x) < Math.abs(shells[best][0] - x) ? j : best), 0);
        foe(s, x + 5, y, t, { i, speed: 4, hitAt: land(near) + 0.04, push: [(x - shells[near][0]) * 0.6, (y - shells[near][1]) * 0.5] });
      }
      squad(s, t);
      for (const [i, [x, y]] of shells.entries()) {
        shellDrop(s, x, y, ease(t, land(i) - 0.45, land(i)), 7);
        blastAt(s, x, y, 20, ease(t, land(i), land(i) + 0.6));
      }
    },
  },
  {
    // 방전 폭풍: 분대 레벨이 오르는 순간 대원들에게서 번개가 뻗어 적에게 옮겨 붙는다
    id: 'squad_storm',
    loop: 2.8,
    still: 0.92,
    draw(s, t) {
      const [up, zap, end] = [0.35, 0.7, 1.3];
      const from = [chest(16, 50), chest(38, 64), chest(18, 80)];
      const chains = [
        [[84, 46], [108, 42], [132, 50]],
        [[80, 62], [102, 60], [124, 66], [146, 60]],
        [[86, 78], [110, 76], [134, 78]],
      ] as const;
      for (const [c, chain] of chains.entries()) {
        for (const [i, [x, y]] of chain.entries()) foe(s, x + 6, y, t, { i: c * 4 + i, speed: 5, hitAt: zap + i * 0.1, kill: i < 2, stun: 0.7, push: [3, 0] });
      }
      // 레벨이 올랐다: 대원 발밑에서 흰 고리가 솟는다
      for (const [x, g] of [[16, 50], [38, 64], [18, 80]] as const) shockRing(s, INK.white, x, g - 4, 13, ease(t, up, up + 0.4));
      squad(s, t);
      if (within(t, zap, end)) {
        const seed = Math.floor(t * 12);
        for (const [c, chain] of chains.entries()) {
          let [px, py] = from[c];
          for (const [i, [x, y]] of chain.entries()) {
            if (t < zap + i * 0.1) break;
            const [qx, qy] = [x + 6 - 5 * (zap + i * 0.1), y - 8];
            bolt(s, px, py, qx, qy, seed + c * 5 + i, i ? INK.spark : INK.ally);
            [px, py] = [qx, qy];
          }
        }
      }
    },
  },
];
