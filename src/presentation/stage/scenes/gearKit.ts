// 소형 장비 장면(gear.ts, gearGuard.ts)이 함께 쓰는 도우미. 이름과 수치는 [잠정]이다.
// 장비 장면은 [곤란한 상황] → [장비를 씀] → [좋아진 결과] 순서로 읽혀야 한다. 쓰는 순간에는 머리 위로 그 장비의 작은 그림이 솟는다(iconPop).
import type { WeaponKind } from '../../../content/visuals';
import type { ClassId, GunId } from '../../../squad/contract';
import { ring } from '../../shift/scenePen';
import { INK, box, diamond, ease, easeOut, gunTip, hash, healCross, line, shockRing, sparks, tracer, within, type SoldierOpt, type Stage } from '../stage';

export const TAU = Math.PI * 2;
/** 외계 산의 연두 (회복의 초록과 다르게 노란 기가 돈다) */
export const ACID = '#b6f03c';
export const ACID_DEEP = '#5f9a1e';
/** 자극제의 호박색 */
export const STIM = '#ffb547';
/** 약제 구름의 청록 */
export const TEAL = '#5fd6c0';

export interface Member {
  cls: ClassId;
  x: number;
  g: number;
  kind: WeaponKind;
  gun: GunId;
}
export const sniper = (x: number, g: number): Member => ({ cls: 'sniper', x, g, kind: 'sniper', gun: 'sniperRifle' });
export const assault = (x: number, g: number): Member => ({ cls: 'assault', x, g, kind: 'shotgun', gun: 'pumpShotgun' });
export const support = (x: number, g: number): Member => ({ cls: 'support', x, g, kind: 'rifle', gun: 'assaultRifle' });
export const heavy = (x: number, g: number): Member => ({ cls: 'heavy', x, g, kind: 'mg', gun: 'hmg' });

export function stand(s: Stage, m: Member, t: number, o: SoldierOpt = {}): void {
  s.soldier(m.cls, m.x, m.g, t, { gun: m.gun, ...o });
}

/** 되풀이의 이음매: 끝 0.5초 동안 지금 무리는 옅어지고 다음 바퀴의 무리가 나타난다. draw 는 외계인만 그린다 */
export function waves(s: Stage, t: number, loop: number, draw: (tt: number) => void): void {
  const k = ease(t, loop - 0.5, loop);
  s.globalAlpha = 1 - k;
  draw(t);
  if (k > 0) {
    s.globalAlpha = k;
    draw(t - loop);
  }
  s.globalAlpha = 1;
}

/** 한 발씩 쏘는 사격: [맞는 시각, 표적 x, 표적 y] */
export type Shots = readonly (readonly [number, number, number])[];
export function volley(s: Stage, m: Member, t: number, shots: Shots): void {
  const [tx, ty] = gunTip(m.x, m.g, m.kind);
  for (const [at, x, y] of shots) tracer(s, tx, ty, x, y, ease(t, at - 0.1, at), 'conventional', 9, m.kind === 'mg');
}
export const firingIn = (t: number, shots: Shots): boolean => shots.some(([at]) => within(t, at - 0.12, at - 0.03));

/** 쓰러진 대원과 핏자국 */
export function fallen(s: Stage, m: Member, t: number, n = 0): void {
  s.globalAlpha = 0.7;
  s.disc('#5c141e', m.x + 1, m.g - 5, 8);
  s.globalAlpha = 1;
  s.soldier(m.cls, m.x, m.g, t, { life: 'downed', n });
}

/** 일어나는 순간: 초록 고리와 솟는 빛줄기, 큰 십자. k 0→1 */
export function riseUp(s: Stage, x: number, ground: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  shockRing(s, INK.safe, x, ground - 6, 24, k);
  s.globalAlpha = 1 - k;
  for (const [dx, h] of [[-8, 9], [-4, 14], [0, 18], [4, 13], [8, 8]] as const) box(s, dx ? INK.safe : INK.white, x + dx, ground - 6 - easeOut(k) * 22 - h, dx % 8 ? 1 : 2, h);
  s.globalAlpha = 1;
  healCross(s, x, ground - 30, k, 5);
}

// ─── 장비의 작은 그림 (가운데가 (x, y)) ─────────────────────────────

export type Icon = (s: Stage, x: number, y: number) => void;

/** 장비를 쓰는 순간 머리 위로 솟는 그림. k 0→1 */
export function iconPop(s: Stage, x: number, ground: number, k: number, icon: Icon): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
  icon(s, Math.round(x), Math.round(ground - 34 - easeOut(k * 2.5) * 5));
  s.globalAlpha = 1;
}

/** 구급 상자: 흰 상자에 초록 십자 */
export const medBox: Icon = (s, x, y) => {
  box(s, INK.dark, x - 6, y - 5, 13, 11);
  box(s, INK.white, x - 5, y - 4, 11, 9);
  box(s, INK.safe, x - 1, y - 3, 3, 7);
  box(s, INK.safe, x - 3, y - 1, 7, 3);
};

/** 주사기 (약 색은 color) */
export const syringe = (color: string): Icon => (s, x, y) => {
  box(s, INK.dark, x - 7, y - 3, 15, 7);
  box(s, INK.steel, x - 6, y - 2, 1, 5);
  box(s, INK.steel, x - 5, y, 2, 1);
  box(s, INK.white, x - 3, y - 2, 7, 5);
  box(s, color, x - 2, y - 1, 5, 3);
  box(s, INK.white, x + 4, y, 3, 1);
};

/** 던지는 통 (섬광탄·연막탄·약제) */
export function can(s: Stage, x: number, y: number, color: string): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 3, cy - 4, 6, 9);
  box(s, INK.steel, cx - 2, cy - 3, 4, 7);
  box(s, color, cx - 2, cy - 1, 4, 2);
  box(s, INK.white, cx - 2, cy - 3, 1, 1);
}

/** 3×5 도트 글자 (검은 바탕). rows 는 '#' 이 찍히는 줄들 */
function glyph(s: Stage, x: number, y: number, rows: readonly string[], color: string): void {
  const [cx, cy] = [Math.round(x) - 1, Math.round(y) - 2];
  box(s, INK.dark, cx - 1, cy - 1, rows[0].length + 2, rows.length + 2);
  for (const [j, row] of rows.entries()) for (let i = 0; i < row.length; i++) if (row[i] === '#') box(s, color, cx + i, cy + j, 1, 1);
}
/** 물음표: 표적을 놓친 적의 머리 위 */
export function question(s: Stage, x: number, y: number, color: string = INK.white): void {
  glyph(s, x, y, ['###', '..#', '.##', '...', '.#.'], color);
}
/** 체크표: 해냈다 */
export function check(s: Stage, x: number, y: number, color: string = INK.target): void {
  glyph(s, x - 1, y, ['....#', '...##', '#.##.', '###..', '.#...'], color);
}
/** 금지 표시: 막힌 일 (부화·번식) */
export function noSign(s: Stage, x: number, y: number, color: string = INK.white): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 4, cy - 4, 9, 9);
  ring(s, color, cx, cy, 3, 3, 1, 1);
  line(s, color, cx - 2, cy + 2, cx + 2, cy - 2, 1);
}

/** 남은 시간 막대. left 1→0 */
export function timerBar(s: Stage, x: number, y: number, w: number, left: number, color: string): void {
  const x0 = Math.round(x - w / 2);
  box(s, INK.dark, x0 - 1, Math.round(y) - 1, w + 2, 4);
  box(s, '#22303a', x0, Math.round(y), w, 2);
  box(s, color, x0, Math.round(y), Math.round(w * Math.max(0, Math.min(1, left))), 2);
}

/** 탄창의 남은 탄: 세로 알 max 개 중 n 개가 찼다 */
export function pips(s: Stage, x: number, y: number, n: number, max: number, frame: string = INK.dark): void {
  const x0 = Math.round(x - (max * 3 - 1) / 2);
  box(s, frame, x0 - 2, Math.round(y) - 2, max * 3 + 3, 8);
  box(s, INK.dark, x0 - 1, Math.round(y) - 1, max * 3 + 1, 6);
  for (let i = 0; i < max; i++) box(s, i < n ? INK.target : '#3a3320', x0 + i * 3, Math.round(y), 2, 4);
}

/** 산성 침 한 방울 */
export function acidShot(s: Stage, x: number, y: number, r = 2): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - r - 1, cy - r - 1, r * 2 + 3, r * 2 + 3);
  box(s, ACID_DEEP, cx - r, cy - r, r * 2 + 1, r * 2 + 1);
  box(s, ACID, cx - r + 1, cy - r, r * 2 - 1, r * 2 - 1 || 1);
  box(s, INK.white, cx - r + 1, cy - r, 1, 1);
}

/** 산이 터진다: 흰 섬광 → 연두 덩이 → 튀는 방울. k 0→1 */
export function acidBlast(s: Stage, x: number, y: number, r: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  if (k < 0.12) s.disc(INK.white, x, y, r * (0.5 + k * 3));
  else {
    const q = (k - 0.12) / 0.6;
    if (q < 1) {
      for (const [color, size] of [[ACID_DEEP, 0.6], [ACID, 0.42], ['#f0ffc0', 0.22]] as const) {
        s.globalAlpha = 1 - q * q;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + hash(i);
          const d = r * (0.25 + q * 0.55) * (0.6 + hash(i + 9) * 0.6);
          s.disc(color, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, Math.max(1, Math.round(r * size * (1 - q * 0.5))));
        }
      }
    }
  }
  s.globalAlpha = 1;
  sparks(s, x, y, k, ACID, 16, r * 1.35);
}

/** 정신이 흐려진 대원 머리 위에서 도는 보라 마름모 */
export function dizzy(s: Stage, x: number, ground: number, t: number): void {
  for (let i = 0; i < 3; i++) {
    const a = t * 6 + (i / 3) * TAU;
    diamond(s, x + Math.cos(a) * 7, ground - 26 + Math.sin(a) * 2, 1, Math.sin(a) > 0 ? INK.psi : INK.psiLight);
  }
}

/** 네 갈래 반짝임 (렌즈, 불꽃) */
export function glint(s: Stage, x: number, y: number, r: number, color: string = INK.white): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, color, cx - r, cy, r * 2 + 1, 1);
  box(s, color, cx, cy - r, 1, r * 2 + 1);
}

/** 타원 고리 (묶는 띠, 범위) */
export function oval(s: Stage, color: string, x: number, y: number, rx: number, ry: number, dot = 1, gap = 1): void {
  ring(s, color, x, y, rx, ry, dot, Math.max(1, gap));
}
