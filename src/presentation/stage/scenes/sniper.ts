// 저격병 능력의 장면 (classes.ts 의 sniper_*). 저격은 무리 너머의 한 표적을 긴 줄 하나로 꿰뚫는다.
import { INK, beam, ease, foe, gunTip, link, sparks, targetMark, within, type SceneArt } from '../stage';

export const SNIPER_SCENES: readonly SceneArt[] = [
  {
    // 정밀 사수: 무리 뒤의 정예를 겨눴다가 빗나가지 않는 강한 한 발로 쓰러뜨린다
    id: 'sniper_marksman',
    loop: 2.8,
    still: 1.1,
    draw(s, t) {
      const shot = 1;
      const [ex, eg] = [132, 54];
      for (const [i, [x, y]] of ([[96, 50], [104, 66], [114, 74], [150, 72]] as const).entries()) foe(s, x + 6, y, t, { i, speed: 4 });
      const elite = foe(s, ex, eg, t, { look: 'trooper', elite: true, speed: 2, hitAt: shot + 0.03, push: [8, 0] });
      s.soldier('sniper', 24, 66, t, { gun: 'sniperRifle', firing: within(t, shot, shot + 0.1), aimX: 1, aimY: -0.09 });
      const [mx, my] = gunTip(24, 66, 'sniper');
      // 겨누는 동안: 표적을 죄는 노란 꺾쇠와 가는 조준선
      if (t < shot) {
        s.globalAlpha = ease(t, 0.15, 0.5) * 0.7;
        link(s, INK.target, mx, my - 1, elite.x - 8, elite.ground - 16, t);
        s.globalAlpha = 1;
        targetMark(s, elite.x, elite.ground - 14, 20 - ease(t, 0.15, 0.8) * 8, t);
      }
      beam(s, mx, my - 1, 160, my - 1 - (160 - mx) * 0.085, ease(t, shot, shot + 0.5));
      sparks(s, elite.x - 4, elite.ground - 15, ease(t, shot + 0.02, shot + 0.4), INK.target, 12, 14);
    },
  },
];
