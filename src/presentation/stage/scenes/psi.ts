// 감응병 능력의 장면 (psi.ts 의 psi_*). 보라. 감응병은 총을 내리고 한 손을 치켜든다.
import { INK, chest, ease, easeOut, foe, hash, link, psiHand, psiHold, shockRing, sparks, within, type SceneArt } from '../stage';

export const PSI_SCENES: readonly SceneArt[] = [
  {
    // 정신 파열: 가장 몰린 무리를 1초 동안 띄웠다가 내리꽂는다
    id: 'psi_rupture',
    loop: 3,
    still: 1.1,
    draw(s, t) {
      const [cast, slam] = [0.35, 1.45];
      const pack = [[108, 56], [122, 52], [134, 58], [112, 68], [126, 66], [140, 70], [118, 78], [132, 78]] as const;
      const grab = cast + 0.1;
      const up = easeOut(ease(t, grab, grab + 0.35)) * (1 - ease(t, slam - 0.08, slam) ** 2);
      const held = within(t, grab, slam);
      for (const [i, [x, y]] of pack.entries()) {
        const x0 = x + 5 - 5 * grab; // 붙잡힌 자리
        if (t < grab) foe(s, x + 5, y, t, { i, speed: 5 });
        else if (held) {
          // 떠오른 동안 바닥에 남는 그림자
          s.globalAlpha = 0.4;
          s.disc(INK.dark, x0, y - 1, 4);
          s.globalAlpha = 1;
          s.alien('chaser', x0, y - up * (14 + hash(i) * 6) - Math.sin(t * 9 + i) * 1.2, { act: 'hurt', flash: t < grab + 0.08 });
        } else foe(s, x0, y, t, { i, speed: 0, hitAt: slam, push: [(x - 124) * 0.3, (y - 66) * 0.3] });
      }
      const [px, pg] = [30, 66];
      const [cx, cy] = chest(px, pg);
      const casting = within(t, cast, slam + 0.2);
      s.soldier('support', px, pg, t, { act: casting ? { kind: 'psi', k: 0.4 } : null });
      if (casting) psiHand(s, px, pg);
      s.psi('psi_rupture', ease(t, cast, cast + 0.6), cx, cy, 124, 50, 30);
      if (held) {
        link(s, INK.psi, px - 4, pg - 22, 98, 52 - up * 14, t);
        psiHold(s, 124, 56 - up * 16, 27, t);
      }
      shockRing(s, INK.psi, 124, 66, 36, ease(t, slam, slam + 0.5));
      sparks(s, 124, 64, ease(t, slam, slam + 0.45), INK.psiLight, 14, 30);
    },
  },
  {
    // 공포의 파동: 가시 돋친 고리가 퍼지고, 닿은 무리가 돌아서 달아난다
    id: 'psi_dread',
    loop: 3.2,
    still: 1.05,
    draw(s, t) {
      const [cast, sec, reach] = [0.5, 1, 62];
      const [px, pg] = [56, 62];
      const [cx, cy] = chest(px, pg);
      for (const [i, [x, y]] of ([[86, 44], [98, 60], [88, 78], [108, 48], [112, 72], [118, 60]] as const).entries()) {
        // 고리가 그 적에게 닿는 때 (고리 반경은 제곱근으로 퍼진다)
        const far = Math.hypot(x - cx, y - 8 - cy) / reach;
        const scared = cast + sec * ((far - 0.15) / 0.85) ** 2;
        if (t < scared) {
          foe(s, x + 8, y, t, { i, speed: 7 });
          continue;
        }
        const fx = x + 8 - scared * 7 + (t - scared) * 34;
        s.alien('chaser', fx, y, { act: 'move', k: t * 3.2 + i * 0.3, dir: 0 });
        s.mark('afraid', fx, y, t, 2);
      }
      const casting = within(t, cast - 0.15, cast + 0.7);
      s.soldier('support', px, pg, t, { act: casting ? { kind: 'psi', k: 0.4 } : null });
      if (casting) psiHand(s, px, pg);
      s.psi('psi_dread', ease(t, cast, cast + sec), cx, cy, cx, cy, reach);
    },
  },
];
