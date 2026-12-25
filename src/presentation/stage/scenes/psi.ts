// 감응병 능력의 장면 (psi.ts 의 psi_*). 보라와 흰색. 감응병은 총을 내리고 한 손을 치켜든다.
// 여섯 장이 서로 다르게 읽히도록 도형을 나눈다: 파열 = 띄웠다 내리꽂는 육각, 용기 = 대원 발밑의 팔각과 밀어내기,
// 공포 = 가시 고리와 달아나는 무리, 방어 구역 = 돔, 지배 = 편이 바뀐 무리의 파란 화살표, 균열 = 세로로 찢어지는 땅.
import { INK, box, chest, crack, diamond, ease, easeOut, foe, hash, hexFlash, inOrder, lerp, line, link, psiHand, psiHold, pushArrow, shockRing, smooth, sparks, stunStars, within, type SceneArt, type Stage } from '../stage';

/** 고리의 이음매를 감춘다: 처음 0.25초에 나타나고 마지막 0.3초에 사라진다 (적에게 건다) */
const seam = (t: number, loop: number): number => Math.min(ease(t, 0, 0.25), 1 - ease(t, loop - 0.3, loop));

/** 발밑의 눕힌 육각 테 (감응병의 보라, 지배된 적의 파랑) */
function footHex(s: Stage, color: string, x: number, y: number, r: number): void {
  for (const [pad, c] of [[1, INK.dark], [0, color]] as const) {
    for (let i = 0; i < 6; i++) {
      const [a0, a1] = [(i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2];
      line(s, c, x + Math.cos(a0) * r, y + pad + Math.sin(a0) * r * 0.45, x + Math.cos(a1) * r, y + pad + Math.sin(a1) * r * 0.45, 1);
    }
  }
}

/** 감응병: 발밑의 보라 육각, 평소에는 어깨 곁을 도는 마름모, 쓰는 동안에는 치켜든 손의 빛 */
function psion(s: Stage, x: number, g: number, t: number, casting: boolean): void {
  footHex(s, INK.psi, x, g - 1, 10);
  s.soldier('support', x, g, t, { act: casting ? { kind: 'psi', k: 0.4 } : null });
  if (casting) psiHand(s, x, g);
  else diamond(s, x + Math.cos(t * 1.6) * 9, g - 19 + Math.sin(t * 1.6) * 2, 1, INK.psi);
}

/** 벽이나 대원에게 닿아 튕겨 나갔다가 다시 다가오는 거리 (0 = 닿은 자리). arrive 부터 every 초마다 튕긴다 */
function bounce(t: number, arrive: number, every: number, far: number): number {
  if (t < arrive) return 0;
  const u = (t - arrive) % every;
  return u < 0.22 ? far * easeOut(u / 0.22) : far * (1 - smooth((u - 0.22) / (every - 0.22)));
}

export const PSI_SCENES: readonly SceneArt[] = [
  {
    // 정신 파열: 가장 몰린 무리를 1초 동안 띄웠다가 내리꽂는다. 무리 속의 강한 적은 뜨지 않고, 그 자리에서 하던 공격이 끊기고 멈춘다(별)
    id: 'psi_rupture',
    loop: 3,
    still: 1.1,
    draw(s, t) {
      const [cast, slam] = [0.35, 1.45];
      const pack = [[106, 56], [120, 51], [134, 57], [110, 68], [124, 66], [138, 69], [116, 78], [128, 79]] as const;
      /** 강한 적이 서는 자리 */
      const [bx, by] = [150, 84];
      const grab = cast + 0.1;
      const up = easeOut(ease(t, grab, grab + 0.35)) * (1 - ease(t, slam - 0.08, slam) ** 2);
      const held = within(t, grab, slam);
      const fade = seam(t, 3);
      if (t >= slam) {
        s.globalAlpha = 1 - ease(t, 2.4, 2.9);
        crack(s, 124, 66, 22, ease(t, slam, slam + 0.12), 7);
        s.globalAlpha = 1;
      }
      for (const [i, [x, y]] of pack.entries()) {
        const x0 = x + 5 - 5 * grab; // 붙잡힌 자리
        s.globalAlpha = fade;
        if (t < grab) foe(s, x + 5, y, t, { i, speed: 5 });
        else if (held) {
          // 떠오른 동안 바닥에 남는 그림자
          s.globalAlpha = 0.4;
          s.disc(INK.dark, x0, y - 1, 4);
          s.globalAlpha = 1;
          s.alien('chaser', x0, y - up * (14 + hash(i) * 6) - Math.sin(t * 9 + i) * 1.2, { act: 'hurt', flash: t < grab + 0.08 });
        } else foe(s, x0, y, t, { i, speed: 0, hitAt: slam, push: [(x - 124) * 0.3, (y - 66) * 0.3] });
      }
      // 특수 개체: 쏘려고 몸을 부풀리던 참에 얻어맞아 움찔하고는, 뜨지 않고 땅에 선 채로 멈춘다
      s.globalAlpha = fade;
      if (t < grab) s.alien('spitter', bx, by, { act: 'wind', k: ease(t, 0.05, grab) });
      else s.alien('spitter', bx + (t < grab + 0.2 ? 3 : 0), by, { act: t < grab + 0.3 ? 'hurt' : 'move', k: 0, flash: t < grab + 0.1 || within(t, slam, slam + 0.08) });
      s.globalAlpha = 1;
      // 끊긴 공격: 모으던 빛이 흩어진다
      sparks(s, bx - 8, by - 12, ease(t, grab, grab + 0.35), INK.risk, 8, 10);
      if (within(t, grab + 0.2, 2.75)) stunStars(s, bx, by - 24, t);
      const [px, pg] = [30, 66];
      const [cx, cy] = chest(px, pg);
      const casting = within(t, cast, slam + 0.2);
      psion(s, px, pg, t, casting);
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
    // 용기의 파동: 팔각 파동이 분대를 덮고, 그동안 대원에게 닿은 적은 1초마다 밀려난다
    id: 'psi_courage',
    loop: 3.4,
    still: 1.14,
    draw(s, t) {
      const [cast, on, off] = [0.45, 0.8, 3.1];
      const pulses = [1, 2];
      const [px, pg] = [60, 64];
      const [cx, cy] = chest(px, pg);
      const squad = [[26, 46], [px, pg], [28, 82]] as const;
      // [닿는 자리, 붙은 대원]
      const pack = [[44, 44, 0], [41, 56, 0], [78, 58, 1], [77, 72, 1], [46, 82, 2], [43, 70, 2]] as const;
      const fade = seam(t, 3.4);
      const steady = within(t, on, off);
      const draws: (readonly [number, () => void])[] = [];
      for (const [i, [fx, fy, who]] of pack.entries()) {
        const [sx, sg] = squad[who];
        const d = Math.hypot(fx - sx, fy - sg) || 1;
        const [ux, uy] = [(fx - sx) / d, (fy - sg) / d];
        const last = pulses.filter((p) => t >= p).pop();
        const u = last === undefined ? -1 : t - last;
        const far = last === undefined ? lerp(16, 0, smooth(ease(t, 0, 0.6))) : u < 0.22 ? 15 * easeOut(u / 0.22) : 15 * (1 - smooth((u - 0.22) / 0.75));
        const [x, y] = [fx + ux * far, fy + uy * far];
        draws.push([y, () => {
          s.globalAlpha = fade;
          s.alien('chaser', x, y, { act: u >= 0 && u < 0.25 ? 'hurt' : 'move', k: far > 0.5 ? t * 2 + i * 0.3 : 0, dir: ux > 0 ? 4 : 0, flash: u >= 0 && u < 0.08 });
          s.globalAlpha = 1;
          if (u >= 0) pushArrow(s, fx + ux * 4, fy - 9 + uy * 4, ux, uy, u / 0.4, '#e2f2ff');
        }]);
      }
      draws.push([squad[0][1], () => s.soldier('assault', squad[0][0], squad[0][1], t, { gun: 'pumpShotgun' })]);
      draws.push([pg, () => psion(s, px, pg, t, within(t, cast - 0.1, cast + 0.7))]);
      draws.push([squad[2][1], () => s.soldier('heavy', squad[2][0], squad[2][1], t, { gun: 'hmg' })]);
      inOrder(draws);
      s.psi('psi_courage', ease(t, cast, cast + 0.75), cx, cy, cx, cy, 56);
      for (const [x, g] of squad) {
        if (steady) s.mark('steady', x, g, t, off - t);
        // 밀어내는 순간: 대원에게서 퍼지는 옅은 파랑 고리
        for (const p of pulses) {
          const k = ease(t, p, p + 0.4);
          if (k <= 0 || k >= 1) continue;
          s.globalAlpha = 1 - k * k;
          const r = 8 + 14 * easeOut(k);
          for (let i = 0; i < 40; i++) {
            const a = (i / 40) * Math.PI * 2;
            box(s, k < 0.4 ? INK.white : '#b9d4ff', Math.round(x + Math.cos(a) * r), Math.round(g - 3 + Math.sin(a) * r * 0.5), 2, k < 0.5 ? 2 : 1);
          }
          s.globalAlpha = 1;
        }
      }
    },
  },
  {
    // 공포의 파동: 가시 돋친 고리가 퍼지고, 닿은 무리가 돌아서 달아난다
    id: 'psi_dread',
    loop: 3.2,
    still: 0.92,
    draw(s, t) {
      const [cast, sec, reach] = [0.5, 0.65, 62];
      const [px, pg] = [56, 62];
      const [cx, cy] = chest(px, pg);
      const fade = seam(t, 3.2);
      const horde = [[86, 44], [98, 60], [88, 78], [108, 48], [112, 72], [118, 60], [128, 84], [134, 46], [146, 66]] as const;
      const farOf = (x: number, y: number): number => Math.hypot(x - cx, y - 8 - cy) / reach;
      for (const [i, [x, y]] of horde.entries()) {
        // 고리가 그 적에게 닿는 때 (고리 반경은 제곱근으로 퍼진다). 고리 밖의 무리는 달아나는 무리에게서 공포가 옮는다
        const far = farOf(x, y);
        const scared = far > 1 ? cast + sec + 0.3 + (far - 1) * 0.5 : cast + sec * ((far - 0.15) / 0.85) ** 2;
        if (far > 1) {
          // 옮는 순간: 겁먹은 가장 가까운 적에게서 보라 실이 건너오고 작은 고리가 인다
          const [nx, ny] = horde.filter(([ox, oy]) => farOf(ox, oy) <= 1).reduce((best, p) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? p : best));
          if (within(t, scared - 0.22, scared + 0.1)) link(s, INK.psiLight, nx + 10, ny - 9, x + 8 - t * 7, y - 9, t);
          shockRing(s, INK.psi, x + 8 - scared * 7, y - 8, 11, ease(t, scared, scared + 0.4));
        }
        s.globalAlpha = fade;
        if (t < scared) {
          foe(s, x + 8, y, t, { i, speed: 7 });
          continue;
        }
        // 감응병에게서 멀어지는 쪽으로 흩어져 달아난다
        const run = (t - scared) * (28 + hash(i + 3) * 6);
        const fx = x + 8 - scared * 7 + run;
        const fy = y + run * ((y - 8 - cy) / (reach * Math.max(far, 0.4))) * 0.35;
        s.alien('chaser', fx, fy, { act: 'move', k: t * 3.2 + i * 0.3, dir: 0 });
        s.mark('afraid', fx, fy, t, 2);
      }
      s.globalAlpha = 1;
      psion(s, px, pg, t, within(t, cast - 0.15, cast + 0.7));
      s.psi('psi_dread', ease(t, cast, cast + sec), cx, cy, cx, cy, reach);
    },
  },
  {
    // 방어 구역: 분대 위에 돔을 세운다. 날아오는 탄이 겉에서 부서지고, 걸어오는 무리도 테에서 밀려난다
    id: 'psi_ward',
    loop: 3.6,
    still: 1.68,
    draw(s, t) {
      const [cast, up, down] = [0.3, 0.55, 3.2];
      const [wx, wy, r] = [42, 60, 36];
      const [px, pg] = [54, 70];
      const [cx, cy] = chest(px, pg);
      const fade = seam(t, 3.6);
      const on = within(t, up, down);
      const shots = [0.95, 1.55, 2.25];
      const strength = 1 - 0.2 * shots.filter((at) => t > at + 0.4).length;
      if (on) s.ward('ground', wx, wy, r, t, strength);
      // 테에 닿는 자리 (적의 몸 가운데가 테에 닿는다)
      const mob = [[54, 0.9, 1.0], [67, 1.15, 0.85], [80, 1.0, 0.95]] as const;
      s.soldier('assault', 26, 56, t, { gun: 'pumpShotgun' });
      const bumps: [number, number, number][] = [];
      for (const [i, [gy, arrive, every]] of mob.entries()) {
        const edge = wx + Math.sqrt(Math.max(0, (r + 5) ** 2 - (gy - 8 - wy) ** 2));
        const walked = lerp(edge + 46, edge, ease(t, 0, arrive));
        const far = on ? bounce(t, arrive, every, 13) : 0;
        const u = t >= arrive && on ? (t - arrive) % every : -1;
        s.globalAlpha = fade;
        s.alien('chaser', (t < arrive ? walked : edge) + far, gy, { act: u >= 0 && u < 0.2 ? 'hurt' : 'move', k: u >= 0 && u < 0.22 ? 0 : t * 2 + i * 0.4, flash: u >= 0 && u < 0.07 });
        if (u >= 0) bumps.push([edge - 6, gy - 8, u]);
      }
      s.alien('spitter', 146, 44, shots.some((at) => within(t, at - 0.3, at)) ? { act: 'wind', k: 0.5 } : shots.some((at) => within(t, at, at + 0.2)) ? { act: 'strike', k: 0 } : { act: 'move', k: 0 });
      s.globalAlpha = 1;
      psion(s, px, pg, t, within(t, cast, up + 0.5));
      s.soldier('sniper', 30, 84, t, { gun: 'sniperRifle' });
      if (on) s.ward('dome', wx, wy, r, t, strength);
      s.psi('psi_ward', ease(t, cast, up + 0.15), cx, cy, wx, wy, r);
      // 돔이 꺼지는 순간: 테가 흩어진다
      shockRing(s, INK.psi, wx, wy, r + 6, ease(t, down, down + 0.35));
      // 날아오는 탄은 겉에서 부서진다
      const [ex, ey] = [wx + r * 0.97, wy - r * 0.26];
      for (const at of shots) {
        const k = ease(t, at, at + 0.4);
        if (k > 0 && k < 1) s.shot('plasma', lerp(138, ex + 2, k), lerp(38, ey, k), Math.PI, t);
        hexFlash(s, ex - 1, ey, 9, ease(t, at + 0.4, at + 0.8), INK.psiLight);
        sparks(s, ex + 2, ey, ease(t, at + 0.4, at + 0.75), INK.psiLight, 9, 11);
      }
      // 걸어온 무리가 테에 부딪힌 자리
      for (const [bx, by, u] of bumps) {
        hexFlash(s, bx, by, 7, u / 0.35, INK.psiLight);
        pushArrow(s, bx + 8, by, 1, 0, u / 0.4, INK.psiLight);
      }
    },
  },
  {
    // 지배: 정예와 둘레의 무리가 함께 편을 바꿔, 뒤따라오던 무리에게 덤빈다
    id: 'psi_dominate',
    loop: 3.8,
    still: 2.2,
    draw(s, t) {
      const [cast, turn, meet, end] = [0.4, 0.95, 1.75, 3.45];
      const [px, pg] = [22, 66];
      const [cx, cy] = chest(px, pg);
      const fade = seam(t, 3.8);
      // [자리(편이 바뀌는 순간), 외형]
      const pack = [[82, 66, 1], [62, 50, 0], [64, 84, 0], [98, 46, 0], [102, 84, 0]] as const;
      const mine = t >= turn;
      const left = 1 - 0.8 * ease(t, turn, end);
      const walked = mine ? 16 * Math.min(t - turn, meet - turn) : -6 * (turn - t);
      const draws: (readonly [number, () => void])[] = [];
      const marks: [number, number, number][] = [];
      for (const [i, [x0, y, elite]] of pack.entries()) {
        const x = x0 + walked;
        const look = elite ? 'trooper' : 'chaser';
        if (mine && t < end) marks.push([x, y, elite ? 18 : 12]);
        draws.push([y, () => {
          s.globalAlpha = fade;
          if (mine && t < end) footHex(s, INK.ally, x, y - 1, elite ? 13 : 9);
          if (!mine) s.alien(look, x, y, { act: 'move', k: t * 1.6 + i * 0.3, elite: !!elite, flash: within(t, turn - 0.1, turn) });
          else if (t < meet) s.alien(look, x, y, { act: 'move', k: t * 2.2 + i * 0.3, dir: 0, elite: !!elite, flash: t < turn + 0.08 });
          else {
            // 옛 편에게 덤빈다
            const b = (((t - meet) / 0.55 + i * 0.37) % 1 + 1) % 1;
            const fight = t < 3;
            s.alien(look, x + (fight && b > 0.4 && b < 0.6 ? 3 : 0), y, { act: fight && b < 0.4 ? 'wind' : fight && b < 0.6 ? 'strike' : 'move', k: fight && b < 0.4 ? b / 0.4 : 0, dir: 0, elite: !!elite });
          }
          s.globalAlpha = 1;
        }]);
      }
      // 뒤따라오던 무리: 편이 바뀐 무리와 맞붙어 쓰러진다
      const rest = [[126, 48], [112, 66], [128, 82], [140, 62], [146, 76]] as const;
      for (const [j, [x, y]] of rest.entries()) {
        draws.push([y, () => {
          s.globalAlpha = fade;
          if (t < meet) foe(s, x + 16 * meet, y, t, { i: j + 5, speed: 16 });
          else foe(s, x, y, t, { i: j + 5, speed: 0, hitAt: meet + 0.25 + j * 0.24, push: [10, 0] });
          s.globalAlpha = 1;
          // 편이 바뀐 무리의 공격은 파랗다
          sparks(s, x - 4, y - 9, ease(t, meet + 0.25 + j * 0.24, meet + 0.6 + j * 0.24), INK.ally, 8, 10);
        }]);
      }
      inOrder(draws);
      psion(s, px, pg, t, within(t, cast, turn + 0.35));
      if (within(t, cast, turn + 0.1)) link(s, INK.psi, px - 4, pg - 22, 80, 52, t);
      s.psi('psi_dominate', ease(t, cast, cast + 0.7), cx, cy, 80, 56, 20);
      for (const [x, y, radius] of marks) s.mark('dominated', x, y, t, left, radius);
      if (within(t, turn, turn + 0.45)) for (const [x0, y] of pack) sparks(s, x0, y - 10, ease(t, turn, turn + 0.45), INK.ally, 5, 8);
    },
  },
  {
    // 균열: 가장 몰린 곳의 땅이 갈라지고 세로로 찢어져, 넓은 범위가 한꺼번에 쓸려 나간다 (마지막 작전)
    id: 'psi_rift',
    loop: 3.6,
    still: 1.2,
    draw(s, t) {
      const [cast, burst] = [0.35, 0.92];
      const [px, pg] = [24, 66];
      const [cx, cy] = chest(px, pg);
      const [rx, ry] = [108, 60];
      const fade = seam(t, 3.6);
      const pack = [[84, 54], [90, 70], [98, 46], [102, 82], [112, 56], [116, 72], [126, 46], [128, 64], [124, 82], [140, 56], [142, 74]] as const;
      if (t >= burst) {
        s.globalAlpha = 1 - ease(t, 2.9, 3.4);
        crack(s, rx, ry + 2, 44, ease(t, burst, burst + 0.15), 11);
        s.globalAlpha = 1;
      }
      for (const [i, [x, y]] of pack.entries()) {
        s.globalAlpha = fade;
        foe(s, x + 4 * burst, y, t, { i, look: i === 5 ? 'brute' : i % 4 === 2 ? 'runner' : 'chaser', speed: 4, hitAt: burst + Math.hypot(x - rx, y - ry) * 0.004, push: [(x - rx) * 0.45, (y - ry) * 0.45] });
      }
      s.globalAlpha = 1;
      const casting = within(t, cast, burst + 0.5);
      psion(s, px, pg, t, casting);
      if (within(t, cast, burst)) link(s, INK.psi, px - 4, pg - 22, rx, ry - 12, t);
      s.psi('psi_rift', ease(t, cast, cast + 1.5), cx, cy, rx, ry, 44);
      // 터지는 순간: 흰 섬광, 두 겹의 고리, 사방으로 튀는 조각
      if (within(t, burst, burst + 0.09)) s.disc(INK.white, rx, ry - 4, 20);
      shockRing(s, INK.psi, rx, ry, 52, ease(t, burst, burst + 0.6));
      shockRing(s, INK.psiLight, rx, ry, 40, ease(t, burst + 0.12, burst + 0.6));
      sparks(s, rx, ry - 4, ease(t, burst, burst + 0.6), INK.psiLight, 22, 44);
      for (let i = 0; i < 6; i++) {
        const k = ease(t, burst, burst + 0.55 + hash(i) * 0.2);
        const a = (i / 6) * Math.PI * 2 + 0.4;
        if (k > 0 && k < 1) diamond(s, rx + Math.cos(a) * 46 * easeOut(k), ry - 6 + Math.sin(a) * 30 * easeOut(k), 2, i % 2 ? INK.psi : INK.psiLight);
      }
    },
  },
];
