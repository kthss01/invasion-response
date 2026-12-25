// 분대 고유 스킬의 장면 (squadSpecialties.ts, id 는 squad_<특기>). 분대 스킬은 파랑과 흰색으로 나타낸다.
// 한 사람이 아니라 분대가 쓰는 스킬이므로 대원 넷을 함께 세우고, 스킬이 나가는 순간 네 사람의 발밑에서 파란 고리가 함께 퍼진다.
import type { WeaponKind } from '../../../content/visuals';
import { SQUAD_SKILL } from '../../../content/squadSpecialties';
import type { ClassId, GunId } from '../../../squad/contract';
import { INK, beat, blastAt, bolt, box, cellsBar, chest, ease, easeOut, foe, frost, guardRing, gunTip, hash, killMark, lerp, line, link, lob, pushArrow, ringAt, scorch, shellDrop, shockRing, smooth, sparks, speedLines, targetMark, tracer, within, type SceneArt, type SoldierOpt, type Stage } from '../stage';

interface Member {
  cls: ClassId;
  x: number;
  g: number;
  kind: WeaponKind;
  gun: GunId;
  lead?: boolean;
}
const sniper = (x: number, g: number): Member => ({ cls: 'sniper', x, g, kind: 'sniper', gun: 'sniperRifle' });
const assault = (x: number, g: number): Member => ({ cls: 'assault', x, g, kind: 'shotgun', gun: 'pumpShotgun', lead: true });
const support = (x: number, g: number): Member => ({ cls: 'support', x, g, kind: 'rifle', gun: 'assaultRifle' });
const heavy = (x: number, g: number): Member => ({ cls: 'heavy', x, g, kind: 'mg', gun: 'hmg' });

/** 왼쪽에 두 줄로 선 분대 (뒤에 선 대원부터) */
const LINE: readonly Member[] = [sniper(14, 47), assault(36, 58), support(14, 71), heavy(36, 83)];
/** 쐐기꼴로 달리는 분대 (돌파구) */
const WEDGE: readonly Member[] = [support(28, 54), sniper(12, 65), assault(46, 66), heavy(28, 79)];
/** 한가운데 모여 선 분대 (지뢰 고리) */
const HUDDLE: readonly Member[] = [sniper(52, 46), assault(72, 52), support(52, 64), heavy(72, 72)];

function team(s: Stage, t: number, who: readonly Member[], opt?: (m: Member, i: number) => SoldierOpt): void {
  for (const [i, m] of who.entries()) s.soldier(m.cls, m.x, m.g, t, { gun: m.gun, leader: m.lead, ...opt?.(m, i) });
}

/** 분대 스킬이 나가는 순간: 모두의 발밑에서 파란 고리가 함께 퍼진다. k 0→1 */
function cue(s: Stage, who: readonly Member[], k: number): void {
  for (const m of who) shockRing(s, INK.ally, m.x, m.g - 3, 13, k);
}

/** 되풀이의 이음매: 끝 0.5초 동안 지금 무리는 옅어지고 다음 바퀴의 무리가 나타난다. draw 는 외계인만 그린다 */
function waves(s: Stage, t: number, loop: number, draw: (tt: number) => void): void {
  const k = ease(t, loop - 0.5, loop);
  s.globalAlpha = 1 - k;
  draw(t);
  if (k > 0) {
    s.globalAlpha = k;
    draw(t - loop);
  }
  s.globalAlpha = 1;
}

/** 전술을 골랐다: 머리 위로 솟는 전술 카드 한 장 (흰 테, 번개 무늬). 고르는 순간 하얗게 번쩍인다. k 0→1 */
function tacticCard(s: Stage, x: number, ground: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const [x0, y0] = [Math.round(x) - 5, Math.round(ground - 38 - easeOut(k * 2.5) * 5)];
  s.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
  box(s, INK.dark, x0 - 1, y0 - 1, 13, 15);
  box(s, INK.white, x0, y0, 11, 13);
  if (!within(k, 0.3, 0.42)) {
    box(s, '#16263a', x0 + 1, y0 + 1, 9, 11);
    // 번개 무늬
    for (const [dx, dy, w] of [[6, 2, 2], [5, 3, 2], [4, 4, 2], [3, 5, 5], [6, 6, 2], [5, 7, 2], [4, 8, 2], [3, 9, 2]] as const) box(s, dy < 6 ? INK.white : INK.spark, x0 + dx, y0 + dy, w, 1);
  }
  s.globalAlpha = 1;
}

/** 공병의 둥근 지뢰: 납작한 원반과 깜박이는 파란 등 */
function mine(s: Stage, x: number, y: number, t: number, i: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 4, cy - 2, 9, 5);
  box(s, INK.dark, cx - 3, cy - 3, 7, 7);
  box(s, '#4b5661', cx - 3, cy - 2, 7, 5);
  box(s, INK.steel, cx - 3, cy - 2, 7, 1);
  box(s, INK.dark, cx - 1, cy - 1, 3, 3);
  box(s, beat(t, 0.4, i * 0.05) < 0.5 ? INK.white : INK.ally, cx - 1, cy - 1, 2, 2);
}

/** 지뢰 고리의 가운데와 반지름. 아래쪽 폭발이 화면 밖으로 잘리지 않게 위로 올리고 납작하게 눕혔다 */
const RING = { x: 62, y: 54, rx: 54, ry: 20 };
/** 지뢰 고리의 지뢰 (1단계의 수): [x, y, 바깥쪽 x, 바깥쪽 y] */
const MINE_RING = Array.from({ length: SQUAD_SKILL.sapper.mines[0] }, (_, i) => {
  const a = ((i + 0.5) / SQUAD_SKILL.sapper.mines[0]) * Math.PI * 2;
  const [dx, dy] = [Math.cos(a) * RING.rx, Math.sin(a) * RING.ry];
  const d = Math.hypot(dx, dy);
  return [RING.x + dx, RING.y + dy, dx / d, dy / d] as const;
});
/** 지뢰마다 밟히는 시각. 1단계는 이어 터지지 않으므로 고리를 따라 차례로가 아니라 밟히는 대로 제각각 터진다 */
const MINE_STEP = [0.34, 0, 0.62, 0.2, 0.78, 0.1, 0.5, 0.9] as const;

export const SQUAD_SCENES: readonly SceneArt[] = [
  {
    // 이동 탄막: 포탄 여섯 발이 적이 많은 쪽으로 걸어 나가듯 줄지어 떨어진다
    id: 'squad_battery',
    loop: 3.4,
    still: 1.6,
    draw(s, t) {
      const shells = ([[64, 60], [81, 54], [98, 64], [115, 56], [132, 65], [149, 58]] as const).slice(0, SQUAD_SKILL.battery.shells[0]);
      /** i 번째 포탄이 땅에 닿는 시각 */
      const land = (i: number): number => 0.8 + i * 0.22;
      for (const [i, [x, y]] of shells.entries()) {
        if (t > land(i)) scorch(s, x, y, 10, 0.5 * (1 - ease(t, 2.9, 3.4)));
        // 떨어질 자리를 한 줄로 먼저 알리는 파란 고리
        else if (t > 0.3 + i * 0.07) ringAt(s, INK.ally, x, y, 9, 2, 3);
      }
      const horde = [[68, 52], [74, 70], [86, 60], [92, 46], [98, 76], [108, 58], [114, 72], [122, 48], [128, 62], [138, 74], [142, 52], [152, 64]] as const;
      waves(s, t, 3.4, (tt) => {
        for (const [i, [x, y]] of horde.entries()) {
          // 가장 가까운 포탄에 맞는다
          const near = shells.reduce((best, p, j) => (Math.abs(p[0] - x) < Math.abs(shells[best][0] - x) ? j : best), 0);
          foe(s, x + 4, y, tt, { i, speed: 4, hitAt: land(near) + 0.04, push: [(x - shells[near][0]) * 0.6, (y - shells[near][1]) * 0.5] });
        }
      });
      cue(s, LINE, ease(t, 0.2, 0.7));
      // 분대장이 손을 들어 포격을 부른다
      team(s, t, LINE, (m) => (m.lead && within(t, 0.2, 0.75) ? { act: { kind: 'psi', k: 0.4 } } : {}));
      for (const [i, [x, y]] of shells.entries()) {
        shellDrop(s, x, y, ease(t, land(i) - 0.45, land(i)), 7);
        blastAt(s, x, y, 26, ease(t, land(i), land(i) + 0.6));
      }
    },
  },
  {
    // 돌파구: 가는 쪽으로 쐐기 충격이 달려 무리를 양옆으로 가르고, 분대가 그 틈으로 빠르게 지나간다
    id: 'squad_breach',
    loop: 3.4,
    still: 0.96,
    draw(s, t) {
      const [go, pass, end, cy] = [0.6, 1.25, 2.8, 64];
      const apex = lerp(54, 196, ease(t, go, pass));
      /** 분대가 달려 나가는 만큼 갈라진 무리가 뒤로 흐른다 */
      const scroll = (tt: number): number => 36 * smooth(ease(tt, pass - 0.2, end + 0.2));
      const pack = [[76, 50], [80, 76], [88, 62], [96, 46], [98, 82], [106, 68], [112, 54], [120, 78], [126, 60], [134, 48], [140, 72], [150, 58]] as const;
      /** 쐐기가 그 적에게 닿는 시각 */
      const hitAt = (x: number, y: number): number => go + ((pass - go) * (x + Math.abs(y - cy) - 54)) / 142;
      const horde = (tt: number, side: 1 | -1): void => {
        for (const [i, [x, y]] of pack.entries()) {
          if ((y < cy ? -1 : 1) !== side) continue;
          const hit = hitAt(x, y);
          if (tt < hit) {
            foe(s, x + 3, y, tt, { i, speed: 4 });
            continue;
          }
          const k = tt - hit;
          const out = easeOut(k / 0.35);
          const px = x + 3 - 4 * hit + 5 * out - scroll(tt);
          const py = lerp(y, side < 0 ? 38 - hash(i) * 5 : 91 + hash(i) * 3, out);
          if (i % 4 === 2) {
            if (k < 0.45) s.alien('chaser', px, py, { act: 'die', k: k / 0.45, flash: k < 0.08 });
          } else s.alien('chaser', px, py, { act: k < 0.3 ? 'hurt' : 'move', k: tt * 1.8 + i * 0.3, flash: k < 0.08 });
        }
      };
      // 열린 길의 두 가장자리 (뒤로 흐르는 파란 점선)
      if (t > go) {
        s.globalAlpha = 0.85 * (1 - ease(t, end, end + 0.4));
        const flow = Math.floor(t * 40);
        for (let x = 4; x < Math.min(160, apex - 24); x++) {
          if ((x + flow) % 6 > 2) continue;
          box(s, INK.ally, x, cy - 24, 1, 2);
          box(s, INK.ally, x, cy + 23, 1, 2);
        }
        s.globalAlpha = 1;
      }
      cue(s, WEDGE, ease(t, 0.2, 0.7));
      waves(s, t, 3.4, (tt) => horde(tt, -1));
      const run = within(t, pass - 0.2, end);
      team(s, t, WEDGE, () => ({ moving: run }));
      if (run) for (const [i, m] of WEDGE.entries()) speedLines(s, m.x, m.g, t + i * 0.07, 1, INK.allyLight, 2);
      waves(s, t, 3.4, (tt) => horde(tt, 1));
      // 쐐기: 굵은 파란 꺾쇠와 흰 날, 뒤따르는 옅은 꺾쇠
      if (within(t, go, pass)) {
        for (const side of [-1, 1]) {
          line(s, INK.allyLight, apex - 12, cy, apex - 34, cy + side * 22, 1);
          line(s, INK.ally, apex - 1, cy - 1, apex - 25, cy - 1 + side * 24, 3);
          line(s, INK.white, apex, cy, apex - 22, cy + side * 22, 1);
        }
        box(s, INK.white, apex - 1, cy - 2, 4, 4);
      }
      for (const [i, [x, y]] of pack.entries()) if (i % 2 === 0) pushArrow(s, x - 4 * hitAt(x, y), y - 8, 0.2, y < cy ? -1 : 1, ease(t, hitAt(x, y), hitAt(x, y) + 0.45));
    },
  },
  {
    // 방전 폭풍: 전술을 고르는 순간(분대장 머리 위의 전술 카드) 대원들에게서 번개가 뻗어 적에서 적으로 옮겨 붙는다.
    // 실제로는 스물넷(SQUAD_SKILL.storm.targets)에게 번진다. 화면에는 네 줄기가 넷씩 건너뛰는 열여섯을 그렸다
    id: 'squad_storm',
    loop: 3,
    still: 1.02,
    draw(s, t) {
      const [up, zap, end] = [0.25, 0.75, 1.5];
      const chains = [
        [[78, 44], [98, 50], [119, 43], [140, 49]],
        [[82, 59], [103, 55], [124, 61], [146, 56]],
        [[76, 73], [97, 70], [118, 75], [139, 71]],
        [[86, 87], [107, 83], [128, 88], [148, 84]],
      ] as const;
      const hitAt = (j: number): number => zap + j * 0.08;
      cue(s, LINE, ease(t, up, up + 0.5));
      waves(s, t, 3, (tt) => {
        for (const [c, chain] of chains.entries()) for (const [j, [x, y]] of chain.entries()) foe(s, x + 5, y, tt, { i: c * 4 + j, speed: 5, hitAt: hitAt(j), push: [4, 0] });
      });
      team(s, t, LINE);
      const seed = Math.floor(t * 12);
      for (const [c, chain] of chains.entries()) {
        let [px, py] = chest(LINE[c].x + 6, LINE[c].g);
        for (const [j, [x, y]] of chain.entries()) {
          const [qx, qy] = [x + 5 - 5 * hitAt(j), y - 8];
          if (within(t, hitAt(j), end)) bolt(s, px, py, qx, qy, seed + c * 5 + j, j ? INK.spark : INK.ally);
          sparks(s, qx, qy, ease(t, hitAt(j), hitAt(j) + 0.45), INK.spark, 7, 10);
          [px, py] = [qx, qy];
        }
      }
      const lead = LINE.find((m) => m.lead)!;
      tacticCard(s, lead.x, lead.g - 4, ease(t, up - 0.15, up + 0.95));
    },
  },
  {
    // 지뢰 고리: 분대 둘레에 지뢰 여덟 개를 한꺼번에 묻고, 다가오던 무리가 밟는 대로 하나씩 터진다 (이어 터지는 것은 3단계)
    id: 'squad_sapper',
    loop: 3.4,
    still: 1.86,
    draw(s, t) {
      const [toss, set] = [0.38, 0.8];
      const boom = (i: number): number => 1.45 + MINE_STEP[i % MINE_STEP.length];
      const last = Math.max(...MINE_RING.map((_, i) => boom(i)));
      for (const [i, [x, y]] of MINE_RING.entries()) if (t >= boom(i)) scorch(s, x, y, 8, 0.5 * (1 - ease(t, 2.9, 3.4)));
      // 지뢰를 잇는 파란 점선 고리
      if (within(t, set, last)) {
        const flow = Math.floor(t * 10);
        for (let i = 0; i < 120; i++) if ((i + flow) % 4 < 2) box(s, INK.ally, RING.x + Math.cos((i / 120) * Math.PI * 2) * RING.rx, RING.y + Math.sin((i / 120) * Math.PI * 2) * RING.ry, 2, 1);
      }
      for (const [i, [x, y]] of MINE_RING.entries()) {
        shockRing(s, INK.ally, x, y, 8, ease(t, set, set + 0.4));
        if (!within(t, set, boom(i))) continue;
        // 묻힌 지뢰마다 파란 테
        ringAt(s, INK.ally, x, y, 6, 1, 2);
        mine(s, x, y, t, i);
      }
      /** 고리 밖에서 분대 쪽으로 걸어와 지뢰를 밟는 무리 */
      const horde = (tt: number, side: 1 | -1): void => {
        for (const [i, [x, y, ox, oy]] of MINE_RING.entries()) {
          if ((oy < 0 ? -1 : 1) !== side) continue;
          const dir = ((Math.round(Math.atan2(-oy, -ox) / (Math.PI / 4)) % 8) + 8) % 8;
          for (const far of i % 3 === 0 ? [0, 11] : [0]) {
            const k = tt - boom(i);
            if (k < 0) {
              const d = far - 14 * k;
              s.alien('chaser', x + ox * d, y + oy * d, { act: 'move', k: tt * 2 + i * 0.37 + far, dir });
            } else if (k < 0.45) {
              const d = far + 8 * easeOut(k / 0.3);
              s.alien('chaser', x + ox * d, y + oy * d, { act: 'die', k: k / 0.45, flash: k < 0.08, dir });
            }
          }
        }
      };
      cue(s, HUDDLE, ease(t, 0.15, 0.65));
      waves(s, t, 3.4, (tt) => horde(tt, -1));
      // 뒤쪽(위쪽) 지뢰의 폭발은 대원 뒤에 그려 대원을 가리지 않는다
      for (const [i, [x, y, , oy]] of MINE_RING.entries()) if (oy < 0) blastAt(s, x, y, 18, ease(t, boom(i), boom(i) + 0.55));
      team(s, t, HUDDLE, () => (within(t, 0.15, 0.6) ? { act: { kind: 'throw', k: ease(t, 0.15, 0.6) } } : {}));
      waves(s, t, 3.4, (tt) => horde(tt, 1));
      if (within(t, toss, set)) {
        for (const [x, y] of MINE_RING) {
          const [px, py] = lob(RING.x + 2, RING.y - 15, x, y, ease(t, toss, set), 12);
          box(s, INK.dark, px - 2, py - 2, 5, 5);
          box(s, INK.steel, px - 1, py - 1, 3, 3);
          box(s, INK.ally, px, py, 1, 1);
        }
      }
      for (const [i, [x, y, , oy]] of MINE_RING.entries()) if (oy >= 0) blastAt(s, x, y, 18, ease(t, boom(i), boom(i) + 0.55));
    },
  },
  {
    // 긴급 냉각: 대원의 칸이 닳는 순간 둘레가 얼어붙고, 얼어 멈춘 무리를 분대가 깨뜨린다
    id: 'squad_frost',
    loop: 3.6,
    still: 0.9,
    draw(s, t) {
      const [hit, burst, thaw] = [0.48, 0.6, 3];
      const [fx, fy, r] = [34, 62, 80];
      // 첫째가 분대장을 때리는 적이다
      const pack = [[53, 59], [68, 46], [72, 76], [86, 60], [92, 84], [100, 46], [106, 70], [90, 34]] as const;
      const order = [0, 2, 4, 1, 6, 3, 5, 7];
      const iceAt = (x: number, y: number): number => burst + (0.3 * Math.hypot(x - fx, y - 6 - fy)) / r;
      const shotAt = (i: number): number => 1.5 + order[i] * 0.17;
      frost(s, fx, fy, r, ease(t, burst, burst + 0.45) * (1 - ease(t, thaw, thaw + 0.3)));
      shockRing(s, INK.frost, fx, fy, r, ease(t, burst, burst + 0.55));
      guardRing(s, 36, 58, ease(t, hit, hit + 0.5), 'lost');
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y]] of pack.entries()) {
          const [ice, shot] = [iceAt(x, y), shotAt(i)];
          if (tt >= shot) {
            if (tt - shot < 0.45) s.alien('chaser', x + 4 * easeOut((tt - shot) / 0.3), y, { frozen: true, act: 'die', k: (tt - shot) / 0.45, flash: tt - shot < 0.08 });
          } else if (tt >= ice) s.alien('chaser', x, y, { frozen: true, act: i ? 'move' : 'strike', k: 0.3 + i * 0.2 });
          else if (i === 0 && tt >= 0.25) s.alien('chaser', x, y, { act: tt < hit - 0.05 ? 'wind' : 'strike', k: tt < hit - 0.05 ? (tt - 0.25) / 0.18 : 0.5 });
          else foe(s, x + 9 * (i ? ice : 0.25), y, tt, { i, speed: 9 });
        }
      });
      team(s, t, LINE, (m, i) => ({
        ...(m.lead ? { hitFlash: within(t, hit, hit + 0.12), act: within(t, hit, hit + 0.25) ? ({ kind: 'hit', k: ease(t, hit, hit + 0.25) } as const) : null } : {}),
        firing: pack.some((_, j) => order[j] % 4 === i && within(t, shotAt(j) - 0.1, shotAt(j) - 0.02)),
      }));
      cellsBar(s, 36, 58, t < hit ? 3 : 2, 3, { lost: ease(t, hit, hit + 0.6) });
      for (const [i, [x, y]] of pack.entries()) {
        const m = LINE[order[i] % 4];
        const [mx, my] = gunTip(m.x, m.g, m.kind);
        tracer(s, mx, my, x, y - 8, ease(t, shotAt(i) - 0.1, shotAt(i)), 'conventional', 12);
        sparks(s, x, y - 8, ease(t, shotAt(i), shotAt(i) + 0.4), INK.frost, 9, 11);
      }
    },
  },
  {
    // 일제 사격: 정예가 나타나면 모두가 그 한 점에 세 번 맞춰 쏜다. 탄은 길목의 무리도 뚫는다
    id: 'squad_drill',
    loop: 3.2,
    still: 1.4,
    draw(s, t) {
      const [spot, v0, gap, n] = [0.3, 0.95, 0.42, 3];
      const [ex0, eg] = [134, 68];
      /** v 번째 일제 사격이 표적에 닿는 시각 */
      const impact = (v: number): number => v0 + v * gap + 0.1;
      const landed = (tt: number): number => (tt < impact(0) ? 0 : Math.min(n, 1 + Math.floor((tt - impact(0)) / gap)));
      const ex = (tt: number): number => ex0 - 3 * Math.min(tt, v0) + 2 * landed(tt);
      const last = impact(n - 1);
      const pack = [[86, 56], [98, 72], [106, 60], [112, 84], [116, 44], [152, 50], [154, 84]] as const;
      waves(s, t, 3.2, (tt) => {
        for (const [i, [x, y]] of pack.entries()) foe(s, x + 4, y, tt, { i, speed: 4, hitAt: i < 3 ? impact(i === 0 ? 0 : 1) - 0.05 + i * 0.02 : undefined, push: [5, 0] });
        const since = tt - (landed(tt) > 0 ? impact(landed(tt) - 1) : -9);
        if (tt < last) s.alien('trooper', ex(tt), eg, { elite: true, act: since < 0.2 ? 'hurt' : 'move', k: tt * 1.2, flash: since >= 0 && since < 0.07 });
        else if (tt - last < 0.5) s.alien('trooper', ex(tt) + 5 * easeOut((tt - last) / 0.3), eg, { elite: true, act: 'die', k: (tt - last) / 0.5, flash: tt - last < 0.08 });
      });
      const [tx, ty] = [ex(t), eg - 12];
      /** 표적을 겨눈 대원의 총구 */
      const tip = (m: Member): [number, number, number, number] => {
        const d = Math.hypot(tx - m.x, ty - (m.g - 7));
        const [ux, uy] = [(tx - m.x) / d, (ty - (m.g - 7)) / d];
        const reach = gunTip(0, 0, m.kind)[0];
        return [m.x + ux * reach, m.g - 7 + uy * reach, ux, uy];
      };
      const aiming = within(t, spot + 0.15, last + 0.2);
      cue(s, LINE, ease(t, spot, spot + 0.5));
      team(s, t, LINE, (m) => {
        const [, , ux, uy] = tip(m);
        return aiming ? { aimX: ux, aimY: uy, firing: [0, 1, 2].some((v) => within(t, v0 + v * gap, v0 + v * gap + 0.09)) } : {};
      });
      // 사격 통제: 네 총구에서 표적으로 모이는 파란 조준선
      if (aiming && t < last) {
        for (const m of LINE) {
          const [mx, my] = tip(m);
          link(s, INK.ally, mx, my, tx, ty, t);
        }
      }
      for (let v = 0; v < n; v++) {
        for (const m of LINE) {
          const [mx, my] = tip(m);
          tracer(s, mx, my, tx, ty, ease(t, v0 + v * gap, impact(v)), 'conventional', 30, true);
        }
        shockRing(s, INK.white, tx, ty, 13, ease(t, impact(v), impact(v) + 0.3));
        sparks(s, tx, ty, ease(t, impact(v), impact(v) + 0.35), INK.white, 12, 14);
      }
      if (within(t, spot, last)) {
        targetMark(s, tx, ty, 14, t);
        // 맞춘 횟수: 표적 위의 칸 셋이 하나씩 켜진다
        for (let v = 0; v < n; v++) {
          box(s, INK.dark, tx - 10 + v * 7, eg - 38, 6, 5);
          box(s, v < landed(t) ? INK.white : '#2c5a92', tx - 9 + v * 7, eg - 37, 4, 3);
        }
      }
      killMark(s, tx, eg - 22, ease(t, last, last + 0.7));
    },
  },
];
