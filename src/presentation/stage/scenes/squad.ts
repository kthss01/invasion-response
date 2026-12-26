// 분대 스킬 "본부 지원"의 장면 (squadSpecialties.ts, id 는 squad_<특기>). 본부에서 오는 지원이므로 예고와 표시는 분대의 파랑으로 나타낸다.
// 대원 넷을 함께 세우고, 지원을 부르는 순간 네 사람의 발밑에서 파란 고리가 함께 퍼진다. 지원 장비는 대원을 덮지 않는 자리에 그린다.
import type { WeaponKind } from '../../../content/visuals';
import { SQUAD_SKILL } from '../../../content/squadSpecialties';
import type { ClassId, GunId } from '../../../squad/contract';
import { INK, beat, blastAt, box, ease, easeOut, foe, gunTip, hash, healCross, lerp, line, puff, ringAt, scorch, shellDrop, shockRing, sparks, stream, targetMark, tracer, within, type SceneArt, type SoldierOpt, type Stage } from '../stage';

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
/** 한가운데 모여 선 분대 (헬기 엄호, 방어 진지) */
const HUDDLE: readonly Member[] = [sniper(70, 48), assault(90, 52), support(70, 64), heavy(90, 68)];

function team(s: Stage, t: number, who: readonly Member[], opt?: (m: Member, i: number) => SoldierOpt): void {
  for (const [i, m] of who.entries()) s.soldier(m.cls, m.x, m.g, t, { gun: m.gun, leader: m.lead, ...opt?.(m, i) });
}

/** 본부를 부르는 순간: 모두의 발밑에서 파란 고리가 함께 퍼진다. k 0→1 */
function cue(s: Stage, who: readonly Member[], k: number): void {
  for (const m of who) shockRing(s, INK.ally, m.x, m.g - 3, 13, k);
}
/** 분대장이 손을 들어 지원을 부른다 */
const calling = (m: Member, t: number): SoldierOpt => (m.lead && within(t, 0.2, 0.75) ? { act: { kind: 'psi', k: 0.4 } } : {});

/** 되풀이의 이음매: 끝 0.5초 동안 지금 무리는 옅어지고 다음 바퀴의 무리가 나타난다 (마지막 장에서는 다 나타나 있다). draw 는 외계인만 그린다 */
function waves(s: Stage, t: number, loop: number, draw: (tt: number) => void): void {
  const k = ease(t, loop - 0.5, loop - 0.1);
  s.globalAlpha = 1 - k;
  draw(t);
  if (k > 0) {
    s.globalAlpha = k;
    draw(t - loop);
  }
  s.globalAlpha = 1;
}

/** 위에서 본 몸통: (x, y) 가 머리, (ux, uy) 가 가는 쪽. profile 은 [머리에서 뒤로 잰 거리, 반폭] 의 꺾은선 */
function hull(s: Stage, color: string, x: number, y: number, ux: number, uy: number, profile: readonly (readonly [number, number])[]): void {
  for (let j = 1; j < profile.length; j++) {
    const [[d0, h0], [d1, h1]] = [profile[j - 1], profile[j]];
    for (let d = d0; d <= d1; d += 0.5) {
      const h = lerp(h0, h1, (d - d0) / (d1 - d0 || 1));
      const [px, py] = [x - ux * d, y - uy * d];
      line(s, color, px + uy * h, py - ux * h, px - uy * h, py + ux * h, 2);
    }
  }
}

/** 공격기: 뾰족한 머리, 삼각 날개, 꼬리 날개 */
const JET = [[0, 0.5], [7, 1.5], [10, 2.5], [22, 13], [24, 13], [25, 3], [29, 3], [30, 6.5], [32, 6.5]] as const;
/** 바닥을 가로지르는 공격기의 그림자 (인물보다 먼저) */
function jetShadow(s: Stage, x: number, y: number, ux: number, uy: number): void {
  s.globalAlpha = 0.6;
  hull(s, '#000000', x + 9, y + 12, ux, uy, JET);
  s.globalAlpha = 1;
}
function jet(s: Stage, x: number, y: number, ux: number, uy: number): void {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) hull(s, INK.dark, x + dx, y + dy, ux, uy, JET);
  hull(s, '#9aa7b3', x, y, ux, uy, JET);
  line(s, '#dfe6ec', x - ux * 3, y - uy * 3, x - ux * 27, y - uy * 27, 2);
  line(s, INK.ally, x - ux * 7, y - uy * 7, x - ux * 11, y - uy * 11, 2);
  // 배기 불꽃
  line(s, INK.fire, x - ux * 33, y - uy * 33, x - ux * 39, y - uy * 39, 2);
  line(s, INK.fireCore, x - ux * 33, y - uy * 33, x - ux * 36, y - uy * 36, 2);
}

/** 무장 헬기 (위에서 본 모습): 둥근 몸통, 가는 꼬리. 머리에서 8 뒤가 날개 축이다 */
const HELI = [[0, 1.5], [3, 4], [12, 4.5], [15, 2], [17, 1], [29, 0.6]] as const;
const HELI_HUB = 8;
function heliBody(s: Stage, color: string, x: number, y: number, ux: number, uy: number): void {
  hull(s, color, x, y, ux, uy, HELI);
  // 무장 날개와 꼬리 날개
  for (const [d, h] of [[9, 8], [29, 4]] as const) line(s, color, x - ux * d + uy * h, y - uy * d - ux * h, x - ux * d - uy * h, y - uy * d + ux * h, 2);
}
function heliShadow(s: Stage, x: number, y: number, ux: number, uy: number): void {
  s.globalAlpha = 0.5;
  heliBody(s, '#000000', x + 7, y + 10, ux, uy);
  s.globalAlpha = 0.2;
  s.disc('#000000', x - ux * HELI_HUB + 7, y - uy * HELI_HUB + 10, 11);
  s.globalAlpha = 1;
}
function heli(s: Stage, x: number, y: number, ux: number, uy: number, t: number): void {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) heliBody(s, INK.dark, x + dx, y + dy, ux, uy);
  heliBody(s, '#74866c', x, y, ux, uy);
  line(s, '#b4c4a6', x - ux * 6, y - uy * 6, x - ux * 28, y - uy * 28, 1);
  line(s, INK.allyLight, x - ux * 2, y - uy * 2, x - ux * 5, y - uy * 5, 3);
  // 도는 날개: 옅은 원판과 두 줄
  const [hx, hy] = [x - ux * HELI_HUB, y - uy * HELI_HUB];
  s.globalAlpha = 0.55;
  ringAt(s, INK.allyLight, hx, hy, 13, 1, 3);
  s.globalAlpha = 0.9;
  const a = t * 23;
  for (const b of [a, a + Math.PI / 2]) line(s, INK.white, hx - Math.cos(b) * 13, hy - Math.sin(b) * 13, hx + Math.cos(b) * 13, hy + Math.sin(b) * 13, 1);
  s.globalAlpha = 1;
  box(s, INK.dark, hx - 1, hy - 1, 3, 3);
}

/** 자폭 드론: 네 날개의 작은 쿼드콥터와 깜박이는 빨간 등, 바닥의 그림자 */
function quad(s: Stage, x: number, y: number, t: number, i: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  s.globalAlpha = 0.4;
  box(s, '#000000', cx - 4, cy + 9, 9, 2);
  s.globalAlpha = 1;
  const flat = beat(t, 0.17, i * 0.04) < 0.5;
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const [rx, ry] = [cx + dx * 4, cy + dy * 4];
    // 날개 원판과 그 안에서 도는 날
    box(s, INK.dark, rx - 2, ry - 1, 5, 3);
    box(s, INK.dark, rx - 1, ry - 2, 3, 5);
    box(s, '#56616d', rx - 1, ry - 1, 3, 3);
    if (flat) box(s, INK.allyLight, rx - 1, ry, 3, 1);
    else box(s, INK.allyLight, rx, ry - 1, 1, 3);
  }
  box(s, INK.dark, cx - 3, cy - 3, 7, 7);
  box(s, '#c9ced6', cx - 2, cy - 2, 5, 5);
  box(s, INK.steel, cx - 2, cy + 1, 5, 2);
  box(s, beat(t, 0.25, i * 0.06) < 0.5 ? INK.risk : INK.fireCore, cx - 1, cy - 1, 3, 2);
}

/** 보급 상자: 국방색 나무 상자에 탄 그림 셋. (x, y) 는 바닥 가운데 */
function crate(s: Stage, x: number, y: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 8, cy - 11, 17, 12);
  box(s, '#5d6b3c', cx - 7, cy - 10, 15, 10);
  box(s, '#8a9a5c', cx - 7, cy - 10, 15, 2);
  box(s, '#3e4829', cx - 7, cy - 3, 15, 1);
  for (const dx of [-4, 0, 4]) {
    box(s, INK.target, cx + dx, cy - 6, 1, 3);
    box(s, INK.white, cx + dx, cy - 7, 1, 1);
  }
}
/** 낙하산: 흰색과 파랑 줄무늬의 둥근 지붕과 줄. (x, y) 는 상자 윗면 가운데. fold 0→1 로 내려앉으며 옅어진다 */
function chute(s: Stage, x: number, y: number, fold = 0): void {
  if (fold >= 1) return;
  const [cx, top] = [Math.round(x), Math.round(y - 27 + fold * 14)];
  s.globalAlpha = 1 - fold;
  for (const side of [-1, 1]) {
    line(s, INK.steel, cx + side * 13, top + 9, cx + side * 6, y, 1);
    line(s, INK.steel, cx + side * 5, top + 9, cx + side * 2, y, 1);
  }
  for (const [j, half] of [6, 9, 11, 12, 13, 13, 13, 13, 13].entries()) {
    box(s, INK.dark, cx - half - 1, top + j, half * 2 + 3, 1);
    for (let dx = -half; dx <= half; dx++) box(s, Math.floor((dx + 13) / 5.4) % 2 ? INK.ally : INK.white, cx + dx, top + j, 1, 1);
  }
  box(s, INK.dark, cx - 14, top + 9, 29, 1);
  s.globalAlpha = 1;
}
/** 대원 곁에 뜨는 탄창: fill 0 이면 빈 탄창이 빨갛게 깜박이고, 0→1 로 아래부터 찬다. glow 는 가득 찬 뒤의 반짝임 */
function magazine(s: Stage, x: number, y: number, fill: number, t: number, glow = false): void {
  const [x0, y0] = [Math.round(x) - 3, Math.round(y)];
  box(s, fill <= 0 ? (beat(t, 0.4) < 0.5 ? INK.risk : '#8a2f3a') : INK.dark, x0, y0, 7, 10);
  box(s, '#20242e', x0 + 1, y0 + 1, 5, 8);
  const h = Math.round(8 * Math.min(1, fill));
  box(s, glow && beat(t, 0.18) < 0.5 ? INK.white : INK.target, x0 + 1, y0 + 9 - h, 5, h);
  for (let j = 2; j < h; j += 2) box(s, '#a8782c', x0 + 1, y0 + 9 - j, 5, 1);
}

/** 모래주머니 한 무더기: 아래 둘, 위 하나. (x, y) 는 바닥 가운데 */
function sandbags(s: Stage, x: number, y: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  const bag = (bx: number, by: number, w: number): void => {
    box(s, INK.dark, bx - 1, by - 1, w + 2, 6);
    box(s, '#a58f5c', bx, by, w, 4);
    box(s, '#cdb983', bx + 1, by, w - 2, 1);
    box(s, '#6f5f3a', bx, by + 3, w, 1);
  };
  bag(cx - 8, cy - 4, 8);
  bag(cx + 1, cy - 4, 8);
  bag(cx - 4, cy - 9, 9);
}
/** 기관총 거치대: 세 다리 위의 기관총과 탄통. (ux, uy) 는 겨눈 쪽 */
function turret(s: Stage, x: number, y: number, ux: number, uy: number, firing: boolean): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  for (const [dx, dy] of [[-7, 0], [7, 0], [0, 3]] as const) {
    line(s, INK.dark, cx, cy - 7, cx + dx, cy + dy, 3);
    line(s, INK.steel, cx, cy - 7, cx + dx, cy + dy, 1);
  }
  const [px, py] = [cx, cy - 9];
  line(s, INK.dark, px - ux * 4 - 1, py - uy * 4 - 1, px + ux * 17 - 1, py + uy * 17 - 1, 4);
  line(s, '#c9ced6', px, py, px + ux * 16, py + uy * 16, 2);
  line(s, '#5d6b3c', px - ux * 4 - 1, py - uy * 4 - 1, px + ux * 4 - 1, py + uy * 4 - 1, 4);
  // 탄통
  box(s, INK.dark, cx - 3, cy - 7, 7, 5);
  box(s, INK.target, cx - 2, cy - 6, 5, 3);
  if (firing) {
    box(s, INK.fireCore, px + ux * 19 - 2, py + uy * 19 - 2, 5, 5);
    box(s, INK.white, px + ux * 19 - 1, py + uy * 19 - 1, 3, 3);
  }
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

/** 방어 진지의 가운데 */
const POST = { x: 80, y: 54 };
/** 방어 진지의 지뢰 (1단계의 수): [x, y, 바깥쪽 x, 바깥쪽 y]. 아래쪽 폭발이 화면 밖으로 덜 잘리게 납작하게 눕혔다 */
const MINE_RING = Array.from({ length: SQUAD_SKILL.sapper.mines[0] }, (_, i) => {
  const a = ((i + 0.5) / SQUAD_SKILL.sapper.mines[0]) * Math.PI * 2;
  const [dx, dy] = [Math.cos(a) * 64, Math.sin(a) * 32];
  const d = Math.hypot(dx, dy);
  return [POST.x + dx, POST.y + dy, dx / d, dy / d] as const;
});
/** 지뢰마다 밟히는 시각. 고리를 따라 차례로가 아니라 밟히는 대로 제각각 터진다 */
const MINE_STEP = [0.34, 0, 0.62, 0.2, 0.78, 0.1, 0.5, 0.9] as const;
/** 모래주머니 (1단계의 수). 지뢰 사이사이, 지뢰보다 안쪽 */
const BAG_RING = Array.from({ length: SQUAD_SKILL.sapper.bags[0] }, (_, i) => {
  const a = (i / SQUAD_SKILL.sapper.bags[0]) * Math.PI * 2;
  return [POST.x + Math.cos(a) * 43, POST.y + 2 + Math.sin(a) * 28] as const;
});

export const SQUAD_SCENES: readonly SceneArt[] = [
  {
    // 포병 사격: 무리가 몰린 한곳에 과녁이 뜨고, 포탄 여덟 발이 잇달아 떨어진다
    id: 'squad_battery',
    loop: 3.6,
    still: 1.52,
    draw(s, t) {
      const [cx, cy] = [112, 60];
      const shells = ([[0, 0], [-17, -9], [15, 8], [-7, 14], [19, -11], [-21, 7], [6, -15], [1, 11], [-12, 1], [22, 1], [-4, -6], [10, 17]] as const).slice(0, SQUAD_SKILL.battery.shells[0]).map(([dx, dy]) => [cx + dx, cy + dy] as const);
      /** i 번째 포탄이 땅에 닿는 시각 */
      const land = (i: number): number => 0.9 + (i * 1.5) / (shells.length - 1);
      const last = land(shells.length - 1);
      for (const [i, [x, y]] of shells.entries()) if (t > land(i)) scorch(s, x, y, 10, 0.5 * (1 - ease(t, 3, 3.6)));
      // 과녁 예고: 떨어질 곳을 두른 파란 고리와 가운데의 꺾쇠
      if (within(t, 0.3, last)) {
        ringAt(s, INK.ally, cx, cy, 30, 2, 3);
        ringAt(s, INK.ally, cx, cy, 16, 1, 3);
        targetMark(s, cx, cy, 7, t, INK.ally);
      }
      const horde = [[96, 50], [104, 66], [110, 46], [112, 58], [118, 72], [122, 52], [126, 64], [100, 78], [130, 44], [134, 58], [116, 84], [92, 62], [138, 72]] as const;
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y]] of horde.entries()) {
          // 가장 가까운 포탄에 맞는다
          const near = shells.reduce((best, p, j) => (Math.hypot(p[0] - x, p[1] - y + 8) < Math.hypot(shells[best][0] - x, shells[best][1] - y + 8) ? j : best), 0);
          foe(s, x + 5, y, tt, { i, speed: 4, hitAt: land(near) + 0.04, push: [(x - shells[near][0]) * 0.6, (y - 8 - shells[near][1]) * 0.5] });
        }
      });
      cue(s, LINE, ease(t, 0.2, 0.7));
      team(s, t, LINE, (m) => calling(m, t));
      for (const [i, [x, y]] of shells.entries()) {
        shellDrop(s, x, y, ease(t, land(i) - 0.45, land(i)), 7);
        blastAt(s, x, y, 22, ease(t, land(i), land(i) + 0.6));
      }
    },
  },
  {
    // 무장 헬기 엄호: 둘러싸인 분대의 둘레를 헬기가 한 바퀴 돌며 기총으로 쓸어 낸다
    id: 'squad_breach',
    loop: 4,
    still: 1.9,
    draw(s, t) {
      const [cx, cy, rx, ry] = [80, 49, 63, 34];
      const [a0, turn] = [-0.9, Math.PI * 2 + 0.6];
      const angle = (tt: number): number => a0 + turn * ease(tt, 0.45, 3.65);
      /** 헬기의 날개 축. 올 때와 갈 때는 고리 밖으로 벌어진다 */
      const at = (tt: number): [number, number] => {
        const far = 1 + 1.6 * (1 - easeOut(ease(tt, 0.3, 1))) + 1.6 * ease(tt, 3.2, 3.9) ** 2;
        return [cx + Math.cos(angle(tt)) * rx * far, cy + Math.sin(angle(tt)) * ry * far];
      };
      const [hx, hy] = at(t);
      const [nx, ny] = at(t + 0.03);
      const d = Math.hypot(nx - hx, ny - hy) || 1;
      const [ux, uy] = [(nx - hx) / d, (ny - hy) / d];
      const [gx, gy] = [hx + ux * HELI_HUB, hy + uy * HELI_HUB];
      const here = within(t, 0.3, 3.9);
      /** 둘러싼 무리: [각, 쓰러지는 시각, 쓰러지는 자리의 거리(고리의 몫)]. 헬기가 0.5 라디안 앞에 왔을 때 맞는다 */
      const pack = Array.from({ length: 10 }, (_, j) => {
        const a = a0 + 1.2 + j * 0.56;
        return [a, 0.45 + (3.2 * (a - 0.5 - a0)) / turn, 0.66 + 0.13 * (j % 2)] as const;
      });
      const spot = (j: number, tt: number): [number, number] => {
        const [a, hit, reach] = pack[j];
        const f = reach + 0.15 * Math.max(0, hit - tt);
        return [cx + Math.cos(a) * rx * f, cy + 8 + Math.sin(a) * ry * f];
      };
      const horde = (tt: number, side: 1 | -1): void => {
        for (const [j, [a, hit]] of pack.entries()) {
          if ((Math.sin(a) < 0 ? -1 : 1) !== side) continue;
          const dir = ((Math.round(Math.atan2(-Math.sin(a), -Math.cos(a)) / (Math.PI / 4)) % 8) + 8) % 8;
          const [x, y] = spot(j, tt);
          const k = tt - hit;
          if (k < 0) s.alien('chaser', x, y, { act: 'move', k: tt * 2 + j * 0.37, dir });
          else if (k < 0.45) s.alien('chaser', x + Math.cos(a) * 5 * easeOut(k / 0.3), y + Math.sin(a) * 3 * easeOut(k / 0.3), { act: 'die', k: k / 0.45, flash: k < 0.08, dir });
        }
      };
      if (here) heliShadow(s, gx, gy, ux, uy);
      cue(s, HUDDLE, ease(t, 0.2, 0.7));
      waves(s, t, 4, (tt) => horde(tt, -1));
      team(s, t, HUDDLE, (m) => calling(m, t));
      waves(s, t, 4, (tt) => horde(tt, 1));
      // 기총 줄기: 머리에서 표적으로 굵은 예광탄이 이어지고, 맞은 자리에서 흙이 튄다
      for (const [j, [, hit]] of pack.entries()) {
        const [x, y] = spot(j, hit);
        if (within(t, hit - 0.34, hit + 0.1)) {
          for (let b = 0; b < 4; b++) tracer(s, gx, gy, x + (hash(j * 4 + b) - 0.5) * 6, y - 7 + (hash(j * 4 + b + 9) - 0.5) * 6, beat(t, 0.13, b * 0.033), 'conventional', 9, true);
          box(s, INK.fireCore, gx - 1, gy - 1, 3, 3);
        }
        sparks(s, x, y - 7, ease(t, hit - 0.2, hit + 0.3), INK.fireCore, 8, 9);
      }
      if (here) heli(s, gx, gy, ux, uy, t);
    },
  },
  {
    // 공중 폭격: 띠 예고선이 먼저 뜨고, 공격기가 그 위를 빠르게 지나가며 뒤로 폭발이 긴 띠로 줄지어 터진다
    id: 'squad_storm',
    loop: 4,
    still: 1.5,
    draw(s, t) {
      const [ax, ay, bx, by] = [142, -6, 92, 96];
      const len = Math.hypot(bx - ax, by - ay);
      const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
      const [go, out] = [1.15, 1.8];
      /** 공격기의 머리가 띠를 따라 간 거리 */
      const nose = lerp(-40, len + 70, ease(t, go, out));
      const bombs = Array.from({ length: SQUAD_SKILL.storm.bombs }, (_, i) => lerp(0.09, 0.9, i / (SQUAD_SKILL.storm.bombs - 1)) * len);
      /** 공격기가 지나간 바로 뒤에 터진다 */
      const land = (i: number): number => go + ((out - go) * (bombs[i] + 40)) / (len + 110) + 0.12;
      for (const [i, d] of bombs.entries()) {
        if (t <= land(i)) continue;
        scorch(s, ax + ux * d, ay + uy * d, 9, 0.5 * (1 - ease(t, 3.4, 4)));
        // 폭탄이 떨어진 자리는 한동안 불탄다
        if (t > land(i) + 0.3 && t < 3.4) s.fire(ax + ux * d, ay + uy * d, 7, t, 3.4 - t);
      }
      // 띠 예고선: 흐르는 두 줄의 파란 점선과 폭탄이 떨어질 자리
      if (within(t, 0.3, out)) {
        const flow = Math.floor(t * 30);
        for (let d = Math.max(0, Math.ceil(nose)); d < len; d++) {
          if ((((d - flow) % 7) + 7) % 7 > 3) continue;
          for (const side of [-9, 9]) box(s, INK.ally, ax + ux * d - uy * side, ay + uy * d + ux * side, 2, 2);
        }
        for (const [i, d] of bombs.entries()) if (t < land(i)) ringAt(s, INK.allyLight, ax + ux * d, ay + uy * d, 3, 1, 2);
      }
      if (within(t, go, out)) jetShadow(s, ax + ux * nose, ay + uy * nose, ux, uy);
      const pack = [[-6, 38], [7, 45], [-3, 53], [10, 59], [0, 65], [-9, 71], [8, 77], [-2, 85], [15, 37], [17, 69], [-13, 61], [13, 89], [3, 31], [-11, 47]] as const;
      waves(s, t, 4, (tt) => {
        for (const [i, [off, y]] of pack.entries()) {
          // 띠에서 가장 가까운 폭탄에 맞는다
          const along = (y - 8 - ay) / uy;
          const near = bombs.reduce((best, d, j) => (Math.abs(d - along) < Math.abs(bombs[best] - along) ? j : best), 0);
          foe(s, ax + ux * along + off + 4 * land(near), y, tt, { i, speed: 4, hitAt: land(near) + 0.03, push: [off < 0 ? -7 : 7, 0] });
        }
      });
      cue(s, LINE, ease(t, 0.2, 0.7));
      team(s, t, LINE, (m) => calling(m, t));
      // 줄지어 터지므로 흰 섬광은 건너뛴다 (띠 전체가 하얗게 번쩍이지 않게)
      for (const [i, d] of bombs.entries()) if (t > land(i)) blastAt(s, ax + ux * d, ay + uy * d, 15, lerp(0.1, 1, ease(t, land(i), land(i) + 0.55)));
      if (within(t, go, out)) jet(s, ax + ux * nose, ay + uy * nose, ux, uy);
    },
  },
  {
    // 방어 진지: 분대 둘레에 모래주머니와 지뢰, 기관총 거치대가 놓인다. 거치대가 뒤쪽을 쏘고, 다가오던 무리가 지뢰를 밟는다
    id: 'squad_sapper',
    loop: 3.8,
    still: 2.08,
    draw(s, t) {
      const [drop, set, gone] = [0.45, 0.85, 3.3];
      const boom = (i: number): number => 1.5 + MINE_STEP[i % MINE_STEP.length];
      /** 진지가 걷히며 옅어진다 */
      const left = 1 - ease(t, gone, 3.75);
      for (const [i, [x, y]] of MINE_RING.entries()) if (t >= boom(i)) scorch(s, x, y, 8, 0.5 * left);
      for (const [i, [x, y]] of MINE_RING.entries()) {
        shockRing(s, INK.ally, x, y, 8, ease(t, set, set + 0.4));
        if (!within(t, set, boom(i))) continue;
        ringAt(s, INK.ally, x, y, 6, 1, 2);
        mine(s, x, y, t, i);
      }
      /** 거치대가 쏘는 뒤쪽(왼쪽)의 적: [쓰러지는 자리 x, y, 시각] */
      const rear = [[9, 57, 1.45], [29, 62, 1.9], [13, 49, 2.35], [31, 53, 2.8]] as const;
      const [gx, gy] = [51, 61];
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
        if (side < 0) return;
        for (const [j, [x, y, hit]] of rear.entries()) {
          const k = tt - hit;
          if (k < 0) s.alien('chaser', x + 13 * k, y, { act: 'move', k: tt * 2 + j * 0.4, dir: 0 });
          else if (k < 0.45) s.alien('chaser', x - 5 * easeOut(k / 0.3), y, { act: 'die', k: k / 0.45, flash: k < 0.08, dir: 0 });
        }
      };
      /** 놓이는 진지 장비: 위에서 툭 떨어져 자리 잡고, 끝에 옅어진다 */
      const gear = (i: number, draw: (dy: number) => void): void => {
        const k = ease(t, drop + i * 0.03, drop + 0.22 + i * 0.03);
        if (k <= 0 || left <= 0) return;
        s.globalAlpha = Math.min(1, k * 2) * left;
        draw(-7 * (1 - easeOut(k)));
        s.globalAlpha = 1;
      };
      cue(s, HUDDLE, ease(t, 0.15, 0.65));
      waves(s, t, 3.8, (tt) => horde(tt, -1));
      for (const [i, [x, y, , oy]] of MINE_RING.entries()) if (oy < 0 && t > boom(i)) blastAt(s, x, y, 17, lerp(0.12, 1, ease(t, boom(i), boom(i) + 0.55)));
      for (const [i, [x, y]] of BAG_RING.entries()) if (y < 66) gear(i, (dy) => sandbags(s, x, y + dy));
      team(s, t, HUDDLE, (m) => calling(m, t));
      // 거치대: 지금 다가오는 적을 겨누고 쏜다
      const now = rear.find(([, , hit]) => t < hit + 0.1) ?? rear[rear.length - 1];
      const aim = Math.hypot(now[0] - gx, now[1] - gy) || 1;
      const [ux, uy] = [(now[0] - gx) / aim, (now[1] - gy) / aim];
      const shooting = rear.some(([, , hit]) => within(t, hit - 0.4, hit));
      gear(3, (dy) => turret(s, gx, gy + dy, ux, uy, shooting && beat(t, 0.1) < 0.5));
      waves(s, t, 3.8, (tt) => horde(tt, 1));
      for (const [i, [x, y]] of BAG_RING.entries()) if (y >= 66) gear(i, (dy) => sandbags(s, x, y + dy));
      for (const [j, [x, y, hit]] of rear.entries()) {
        stream(s, gx + ux * 12, gy - 8 + uy * 12, x, y - 8, t, { from: hit - 0.4, to: hit, every: 0.07, spread: 5, thick: true, seed: j });
        sparks(s, x, y - 8, ease(t, hit - 0.15, hit + 0.3), INK.fireCore, 7, 8);
      }
      for (const [i, [x, y, , oy]] of MINE_RING.entries()) if (oy >= 0 && t > boom(i)) blastAt(s, x, y, 17, lerp(0.12, 1, ease(t, boom(i), boom(i) + 0.55)));
    },
  },
  {
    // 보급 투하: 탄이 바닥난 분대 앞에 낙하산 달린 상자가 내려와 쿵 놓이고, 대원마다 탄창이 차오른 뒤 쉬지 않고 쏜다
    id: 'squad_frost',
    loop: 4,
    still: 1.2,
    draw(s, t) {
      const [x, ground] = [70, 84];
      const [fall, land, full, fire, stop] = [0.3, 1.4, 2, 2.05, 3.35];
      const k = ease(t, fall, land);
      const pack = [[98, 46], [106, 62], [112, 78], [120, 52], [126, 68], [134, 44], [138, 82], [144, 58], [150, 72], [156, 50]] as const;
      const order = [0, 2, 1, 4, 3, 6, 5, 8, 7, 9];
      const shotAt = (i: number): number => fire + 0.12 + order[i] * 0.12;
      // 상자가 떨어질 자리: 파란 고리와 커지는 그림자
      if (within(t, 0.15, land)) {
        ringAt(s, INK.ally, x, ground - 3, 11, 1, 2);
        s.globalAlpha = 0.25 + 0.3 * k;
        s.disc('#000000', x, ground - 3, 3 + 6 * k);
        s.globalAlpha = 1;
      }
      cue(s, LINE, ease(t, 0.1, 0.6));
      waves(s, t, 4, (tt) => {
        for (const [i, [fx, fy]] of pack.entries()) foe(s, fx, fy, tt, { i, speed: 5, hitAt: shotAt(i), push: [6, 0] });
      });
      const firing = within(t, fire, stop);
      team(s, t, LINE, (m, i) => ({ ...calling(m, t), firing: firing && beat(t, 0.09, i * 0.02) < 0.5 }));
      // 쉬지 않고 쏘는 예광탄
      for (const [i, m] of LINE.entries()) {
        const [mx, my] = gunTip(m.x, m.g, m.kind);
        stream(s, mx, my, 158, my + (i % 2 ? 6 : -4), t, { from: fire, to: stop, every: 0.09, speed: 330, spread: 20, thick: m.kind === 'mg', seed: i });
      }
      for (const [i, [fx, fy]] of pack.entries()) sparks(s, fx - 5 * shotAt(i), fy - 8, ease(t, shotAt(i), shotAt(i) + 0.35), INK.fireCore, 7, 8);
      // 상자와 낙하산
      const y = lerp(-6, ground, k);
      if (t >= fall && t < 3.9) {
        s.globalAlpha = 1 - ease(t, 3.4, 3.9);
        crate(s, x + (k < 1 ? Math.sin(t * 5) * 2 : 0), y);
        s.globalAlpha = 1;
        chute(s, x + (k < 1 ? Math.sin(t * 5) * 3 : 0), y - 11, ease(t, land, land + 0.45));
      }
      shockRing(s, INK.white, x, ground - 3, 17, ease(t, land, land + 0.4));
      for (const side of [-1, 1]) puff(s, x + side * 10, ground - 2, 5, ease(t, land, land + 0.5));
      // 대원 곁의 탄창 (뒷줄은 등 뒤, 앞줄은 총 위: 다른 대원을 덮지 않는 자리): 비어 깜박이다가 상자가 닿으면 차오른다
      if (t < 3.9) {
        s.globalAlpha = Math.min(ease(t, 0.05, 0.2), 1 - ease(t, stop, stop + 0.4));
        for (const [i, m] of LINE.entries()) magazine(s, m.x + (i % 2 ? 14 : -11), m.g - (i % 2 ? 26 : 18), ease(t, land + 0.1 + i * 0.05, full - 0.15 + i * 0.05), t, firing);
        s.globalAlpha = 1;
      }
      healCross(s, LINE[2].x - 10, LINE[2].g - 22, ease(t, land + 0.2, land + 1));
    },
  },
  {
    // 드론 떼: 자폭 드론 열 대가 화면 뒤에서 날아와 분대 앞에 모였다가 저마다 다른 적에게 파고든다. 정예에게는 셋이 몰린다
    id: 'squad_drill',
    loop: 3.6,
    still: 1.72,
    draw(s, t) {
      const n = SQUAD_SKILL.drill.drones[0];
      const [ex0, eg] = [146, 64];
      const pack = [[100, 52], [104, 76], [112, 36], [118, 62], [122, 88], [134, 44], [152, 84], [132, 80], [154, 30]] as const;
      /** 드론마다의 표적 (pack 의 번호, -1 은 정예). 넷에 하나는 정예에게 가서 셋까지 몰린다 */
      const aim: number[] = [];
      for (let i = 0; i < n; i++) aim.push(i % 4 === 1 && i < 12 ? -1 : (aim.length - aim.filter((a) => a < 0).length) % pack.length);
      const hitAt = (i: number): number => 1.4 + (i * 1.2) / (n - 1);
      const strikes = aim.flatMap((a, i) => (a < 0 ? [hitAt(i)] : []));
      const last = strikes[strikes.length - 1];
      const landed = (tt: number): number => strikes.filter((h) => tt >= h).length;
      const ex = (tt: number): number => ex0 - 3 * Math.min(tt, strikes[0]) + 2 * landed(tt);
      /** 드론 i 가 터지는 자리 */
      const target = (i: number): [number, number] => (aim[i] < 0 ? [ex(hitAt(i)) + (hash(i) - 0.5) * 8, eg - 11 + (hash(i + 5) - 0.5) * 8] : [pack[aim[i]][0] + 4 - 4 * hitAt(i), pack[aim[i]][1] - 8]);
      waves(s, t, 3.6, (tt) => {
        for (const [j, [x, y]] of pack.entries()) foe(s, x + 4, y, tt, { i: j, speed: 4, hitAt: hitAt(aim.indexOf(j)), push: [5, 0] });
        const since = tt - (landed(tt) > 0 ? strikes[landed(tt) - 1] : -9);
        if (tt < last) s.alien('trooper', ex(tt), eg, { elite: true, act: since < 0.2 ? 'hurt' : 'move', k: tt * 1.2, flash: since >= 0 && since < 0.07 });
        else if (tt - last < 0.5) s.alien('trooper', ex(tt) + 5 * easeOut((tt - last) / 0.3), eg, { elite: true, act: 'die', k: (tt - last) / 0.5, flash: tt - last < 0.08 });
      });
      cue(s, LINE, ease(t, 0.2, 0.7));
      team(s, t, LINE, (m) => calling(m, t));
      // 표적 표시: 드론이 고른 적마다 파란 꺾쇠, 정예에는 노란 꺾쇠
      if (within(t, 1, last)) targetMark(s, ex(t), eg - 11, 11, t);
      for (const [j, [x, y]] of pack.entries()) if (within(t, 1 + j * 0.03, hitAt(aim.indexOf(j)))) targetMark(s, x + 4 - 4 * t, y - 8, 6, t, INK.ally);
      for (let i = 0; i < n; i++) {
        const hit = hitAt(i);
        const [tx, ty] = target(i);
        blastAt(s, tx, ty, i === aim.lastIndexOf(-1) ? 19 : 13, ease(t, hit, hit + 0.5));
        if (t >= hit) continue;
        // 위아래 가장자리에서 날아들어 분대 앞에 줄지어 떠 있다가 내리꽂는다
        const top = i < n / 2;
        const [sx, sy] = top ? [22 + i * 7, -8] : [52 + (i - n / 2) * 5, 99];
        const [wx, wy] = [60 + hash(i + 3) * 5 + (i % 3) * 11, 10 + (i * 74) / (n - 1) + Math.sin(t * 8 + i) * 1.2];
        const come = easeOut(ease(t, 0.3 + i * 0.03, 1 + i * 0.03));
        const dive = ease(t, hit - 0.32, hit) ** 2;
        const [px, py] = dive > 0 ? [lerp(wx, tx, dive), lerp(wy, ty, dive)] : [lerp(sx, wx, come), lerp(sy, wy, come)];
        if (come <= 0) continue;
        if (dive > 0) line(s, INK.allyLight, lerp(wx, tx, Math.max(0, dive - 0.25)), lerp(wy, ty, Math.max(0, dive - 0.25)), px, py, 1);
        quad(s, px, py, t, i);
      }
    },
  },
];
