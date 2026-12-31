// 총이 이기는 자리를 보이는 작은 그림 (19 문서 3절, 결정 111). 장비 창의 주무기 카드가 쓴다.
// 위에서 내려다본 전장에 대원 한 명과 적, 탄만 그려서 글을 읽지 않아도 "언제 좋은가"가 통하게 한다.
// - 120×48 도트를 정수 배로 키워 보인다(CSS). 장면은 시각 t 만으로 그려서 어느 순간이든 다시 그릴 수 있다.
// - 움직이는 그림은 한 타이머가 함께 돌리고, 문서에서 떨어진 캔버스는 다음 장에서 빼며, 남은 것이 없으면 타이머도 멈춘다.
// - 움직임 줄이기(화면 설정·운영체제)면 뜻이 통하는 한 순간(still)에 멈춘 그림만 그린다.
import type { GunScene } from '../../content/guns';
import { ALIEN_PALETTES, CLASS_COLORS, TIER_FX } from '../../content/visuals';
import type { ClassId, WeaponTier } from '../../squad/contract';
import { onVisualSettings, visualSettings } from '../visualSettings';

export const GUN_SCENE_W = 120;
export const GUN_SCENE_H = 48;
/** 움직일 때 1초에 그리는 장수 */
const FPS = 15;
/** 대원이 서는 줄 */
const MID = 24;

type G = CanvasRenderingContext2D;

export interface GunSceneLook {
  classId?: ClassId;
  tier?: WeaponTier;
}

interface Ctx {
  g: G;
  t: number;
  body: { main: string; shade: string };
  fx: { round: string; core: string; muzzle: string };
}

const C = {
  ground: '#0b1119',
  grid: '#131d27',
  dark: '#07070c',
  steel: '#c9ced6',
  steelDark: '#5b636e',
  wall: '#22303d',
  wallEdge: '#3a4f60',
  ally: '#5aa8ff',
  slow: '#7fc4ff',
  target: '#ffd166',
  white: '#ffffff',
} as const;
const [SMALL, SMALL_SHADE, , GLOW] = ALIEN_PALETTES.chaser;
const [BRUTE, BRUTE_SHADE] = ALIEN_PALETTES.brute;
const [ELITE, ELITE_SHADE, , , , ELITE_EYE] = ALIEN_PALETTES.boss;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const within = (t: number, a: number, b: number): boolean => t >= a && t < b;
/** t 를 period 로 되풀이한 자리 (0 이상 period 미만) */
const wrap = (t: number, period: number): number => ((t % period) + period) % period;

function box(g: G, color: string, x: number, y: number, w: number, h: number): void {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

/** 도트 선 */
function seg(g: G, color: string, x0: number, y0: number, x1: number, y1: number, thick = 1): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) box(g, color, lerp(x0, x1, i / n), lerp(y0, y1, i / n) - (thick > 1 ? 1 : 0), 1, thick);
}

/** 어두운 군용 화면 바닥. scroll 만큼 왼쪽으로 흐른다 (대원이 오른쪽으로 걷는다) */
function ground(g: G, scroll = 0): void {
  box(g, C.ground, 0, 0, GUN_SCENE_W, GUN_SCENE_H);
  for (let x = -wrap(scroll, 12); x < GUN_SCENE_W; x += 12) box(g, C.grid, x, 0, 1, GUN_SCENE_H);
  for (let y = 0; y < GUN_SCENE_H; y += 12) box(g, C.grid, 0, y, GUN_SCENE_W, 1);
}

/** 위에서 본 대원: 어깨, 철모, 오른쪽을 겨눈 총. 총구 자리를 돌려준다 */
function soldier(c: Ctx, x: number, y: number, gun: number, o: { planted?: boolean; bipod?: boolean; thick?: boolean } = {}): [number, number] {
  const { g } = c;
  if (o.planted) {
    // 자리를 잡았다: 발밑의 네 모서리
    for (const [dx, dy] of [[-7, -9], [5, -9], [-7, 8], [5, 8]] as const) box(g, C.ally, x + dx, y + dy, 3, 1);
    for (const [dx, dy] of [[-7, -9], [7, -9], [-7, 6], [7, 6]] as const) box(g, C.ally, x + dx, y + dy, 1, 3);
  }
  box(g, C.dark, x - 3, y - 6, 7, 13);
  box(g, c.body.shade, x - 2, y - 5, 5, 11);
  box(g, c.body.main, x + 2, y - 4, 3, 2);
  box(g, c.body.main, x + 2, y + 3, 3, 2);
  box(g, C.steelDark, x + 1, y - 1, 4, 2 + (o.thick ? 1 : 0));
  box(g, C.steel, x + 4, y - 1, gun, o.thick ? 3 : 2);
  if (o.bipod) {
    seg(g, C.steel, x + gun, y - 1, x + gun + 3, y - 5);
    seg(g, C.steel, x + gun, y + 1, x + gun + 3, y + 5);
  }
  box(g, C.dark, x - 3, y - 3, 6, 7);
  box(g, c.body.main, x - 2, y - 2, 4, 5);
  box(g, C.white, x - 1, y - 1, 1, 1);
  return [x + 4 + gun, y];
}

type FoeKind = 'small' | 'armor' | 'elite';
const FOE_R: Readonly<Record<FoeKind, number>> = { small: 3, armor: 6, elite: 7 };

/** 위에서 본 적. 왼쪽(대원)을 본다. flash 면 맞아서 하얗게, slow 면 느려져 파랗게 */
function foe(g: G, x: number, y: number, kind: FoeKind = 'small', o: { flash?: boolean; slow?: boolean } = {}): void {
  const r = FOE_R[kind];
  const paint = (color: string, dx: number, dy: number, w: number, h: number): void => box(g, o.flash ? C.white : color, x + dx, y + dy, w, h);
  box(g, C.dark, x - r + 1, y - r, r * 2 - 1, r * 2 + 1);
  box(g, C.dark, x - r, y - r + 1, r * 2 + 1, r * 2 - 1);
  if (kind === 'small') {
    paint(SMALL, -2, -2, 5, 5);
    paint(SMALL_SHADE, -2, 1, 5, 2);
    paint(GLOW, -2, -1, 2, 2);
    // 앞으로 뻗은 발톱
    paint(SMALL, -4, -3, 2, 1);
    paint(SMALL, -4, 3, 2, 1);
  } else if (kind === 'armor') {
    paint(BRUTE, -5, -5, 11, 11);
    paint(BRUTE_SHADE, 0, 2, 6, 4);
    // 갑주: 앞을 덮은 두꺼운 판과 양옆의 판
    paint(SMALL, -6, -5, 3, 11);
    paint(C.steel, -6, -5, 1, 11);
    paint(SMALL, -3, -6, 7, 2);
    paint(SMALL, -3, 5, 7, 2);
    paint(GLOW, -1, -1, 3, 3);
  } else {
    paint(ELITE_SHADE, -6, -6, 13, 13);
    paint(ELITE, -5, -5, 10, 8);
    paint(ELITE_EYE, -5, -1, 4, 2);
    // 정예 표식: 머리 위의 금빛 관
    box(g, C.target, x - 3, y - 10, 7, 1);
    for (const dx of [-3, 0, 3]) box(g, C.target, x + dx, y - 12, 1, 2);
  }
  if (o.slow && !o.flash) {
    g.globalAlpha = 0.55;
    box(g, C.slow, x - r + 1, y - r + 1, r * 2 - 1, r * 2 - 1);
    g.globalAlpha = 1;
    // 느려짐: 뒤에 끌리는 줄
    for (const dy of [-2, 2]) box(g, C.slow, x + r + 2, y + dy, 3, 1);
  }
}

/** 쓰러지는 순간: 사방으로 튀는 조각 (k 0→1) */
function pop(g: G, x: number, y: number, k: number, size = 5): void {
  if (k < 0 || k >= 1) return;
  const r = 1 + k * size;
  g.globalAlpha = 1 - k * 0.7;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    box(g, i % 2 ? GLOW : C.white, x + Math.cos(a) * r, y + Math.sin(a) * r, k < 0.5 ? 2 : 1, k < 0.5 ? 2 : 1);
  }
  g.globalAlpha = 1;
}

/** 날아가는 탄: from 에서 to 로 k(0~1)만큼 간 자리에 꼬리 len */
function round(c: Ctx, x0: number, y0: number, x1: number, y1: number, k: number, len = 6, thick = false): void {
  if (k < 0 || k >= 1) return;
  const d = Math.hypot(x1 - x0, y1 - y0) || 1;
  const k0 = Math.max(0, k - len / d);
  seg(c.g, c.fx.round, lerp(x0, x1, k0), lerp(y0, y1, k0), lerp(x0, x1, k), lerp(y0, y1, k), thick ? 2 : 1);
  box(c.g, c.fx.core, lerp(x0, x1, k) - 1, lerp(y0, y1, k) - (thick ? 1 : 0), 2, thick ? 2 : 1);
}

function muzzle(c: Ctx, x: number, y: number, big = false): void {
  box(c.g, c.fx.muzzle, x, y - (big ? 3 : 2), big ? 3 : 2, big ? 6 : 4);
  box(c.g, c.fx.core, x, y - 1, big ? 5 : 3, 2);
}

/** 맞은 자리의 불티 */
function spark(c: Ctx, x: number, y: number): void {
  box(c.g, c.fx.core, x - 2, y, 5, 1);
  box(c.g, c.fx.core, x, y - 2, 1, 5);
}

/** 걷는 대원의 흔들림과 방향 표시(dir: 1 오른쪽, -1 왼쪽) */
function stride(c: Ctx, x: number, dir: 1 | -1): number {
  const step = Math.floor(c.t * 8);
  // 가는 쪽 반대편에 끌리는 바람 줄
  for (let i = 0; i < 3; i++) {
    const len = 4 + ((step + i * 2) % 3) * 2;
    const back = x - dir * (9 + ((step * 3 + i * 5) % 6));
    box(c.g, C.ally, dir > 0 ? back - len : back, MID - 5 + i * 5, len, 1);
  }
  return MID + (step % 2);
}

interface SceneDef {
  /** 되풀이 길이(초) */
  loop: number;
  /** 멈춘 그림의 순간 */
  still: number;
  draw(c: Ctx): void;
}

const STEADY_LANES = [14, 32, 22, 40, 8, 27, 36, 18, 44, 11] as const;

const SCENES: Readonly<Record<GunScene, SceneDef>> = {
  // 돌격소총: 서서 멀리 오는 무리를 하나씩 꾸준히
  steady: {
    loop: 3,
    still: 1.05,
    draw(c) {
      const { g, t } = c;
      ground(g);
      const [mx, my] = soldier(c, 16, MID, 7, { planted: true });
      // 멀리서 끊임없이 밀려오는 무리. 다가오기 전에 앞에서부터 하나씩 쓰러진다
      STEADY_LANES.forEach((y, i) => {
        const p = wrap(t + i * 0.3, 3);
        const dies = 2.1 + (i % 3) * 0.2;
        const x = 128 - 14 * Math.min(p, dies);
        if (p < dies) foe(g, x, y, 'small', { flash: within(p, dies - 0.3, dies - 0.24) || within(p, dies - 0.15, dies - 0.09) });
        pop(g, x, y, (p - dies) / 0.3);
        for (const lead of [0.3, 0.15, 0]) {
          const k = (p - (dies - lead - 0.14)) / 0.14;
          round(c, mx, my, 128 - 14 * (dies - lead), y, k, 10);
          if (within(k, 0, 0.4)) muzzle(c, mx, my);
        }
      });
    },
  },
  // 전투소총: 무거운 한 발이 갑주 두른 적 둘을 뚫는다
  punch: {
    loop: 3.2,
    still: 0.7,
    draw(c) {
      const { g, t } = c;
      ground(g);
      const [mx, my] = soldier(c, 16, MID, 8, { planted: true, thick: true });
      const shots = [0.55, 1.65];
      const dead = shots[1] + 0.12;
      const xs = [68 - t * 3, 93 - t * 3];
      g.globalAlpha = clamp01(t / 0.3);
      xs.forEach((x, i) => {
        const hit = shots.some((s) => within(t, s + 0.04 + i * 0.04, s + 0.14 + i * 0.04));
        if (t < dead + i * 0.05) foe(g, x, MID, 'armor', { flash: hit });
        pop(g, xs[i], MID, (t - dead - i * 0.05) / 0.4, 9);
      });
      g.globalAlpha = 1;
      for (const s of shots) {
        const k = (t - s) / 0.22;
        round(c, mx, my, 116, my, k, 16, true);
        if (within(k, 0, 0.35)) muzzle(c, mx, my, true);
        // 뚫고 나간 자리: 적마다 뒤로 튀는 조각
        xs.forEach((x, i) => {
          const u = (t - s - 0.06 - i * 0.04) / 0.25;
          if (!within(u, 0, 1)) return;
          spark(c, x - 7, MID);
          for (const dy of [-3, 0, 3]) box(g, SMALL, x + 8 + u * 8, MID + dy * (1 + u), 2, 1);
        });
        // 꿰뚫은 줄이 잠깐 남는다
        const fade = 1 - (t - s - 0.22) / 0.3;
        if (within(fade, 0, 1)) {
          g.globalAlpha = fade * 0.6;
          box(g, c.fx.round, mx, my, 116 - mx, 1);
          g.globalAlpha = 1;
        }
      }
    },
  },
  // 카빈: 달리면서 앞에 나타나는 적을 쏜다
  move: {
    loop: 2.4,
    still: 1.32,
    draw(c) {
      const { g, t } = c;
      ground(g, t * 40);
      const y = stride(c, 36, 1);
      const [mx, my] = soldier(c, 36, y, 5);
      // 가는 쪽 화살
      for (let i = 0; i < 2; i++) {
        const x = 52 + i * 5 + (Math.floor(t * 8) % 2);
        seg(g, C.ally, x, MID - 12, x + 2, MID - 10);
        seg(g, C.ally, x + 2, MID - 10, x, MID - 8);
      }
      [16, 33, 11, 30].forEach((fy, i) => {
        const p = wrap(t - i * 0.6, 2.4);
        const dies = 1.3;
        const x = 132 - 40 * Math.min(p, dies);
        if (p < dies) foe(g, x, fy, 'small', { flash: within(p, dies - 0.2, dies - 0.14) || within(p, dies - 0.1, dies - 0.04) });
        pop(g, x - (p - dies) * 40, fy, (p - dies) / 0.3);
        for (const lead of [0.2, 0.1, 0]) {
          const k = (p - (dies - lead - 0.08)) / 0.08;
          round(c, mx, my, 132 - 40 * (dies - lead), fy, k, 6);
          if (within(k, 0, 0.6)) muzzle(c, mx, my);
        }
      });
    },
  },
  // 펌프 산탄총: 붙은 적이 한 방에 뒤로 밀려난다
  shove: {
    loop: 3,
    still: 0.62,
    draw(c) {
      const { g, t } = c;
      ground(g);
      const [mx, my] = soldier(c, 24, MID, 5, { thick: true });
      const u = wrap(t - 0.5, 1.5);
      const push = u < 0.2 ? easeOut(u / 0.2) : 1 - (u - 0.2) / 1.3;
      for (const [fx, fy] of [[41, 12], [44, 24], [41, 36], [52, 17], [53, 32]] as const) {
        const d = Math.hypot(fx - 24, fy - MID);
        const x = fx + ((fx - 24) / d) * 30 * push;
        const y = fy + ((fy - MID) / d) * 12 * push;
        foe(g, x, y, 'small', { flash: within(u, 0.02, 0.12) });
        // 밀려나는 쪽 화살
        if (within(u, 0.04, 0.5)) {
          seg(g, C.white, x + 6, y - 2, x + 8, y);
          seg(g, C.white, x + 8, y, x + 6, y + 2);
        }
      }
      if (u < 0.16) {
        muzzle(c, mx, my, true);
        for (let i = 0; i < 9; i++) {
          const a = (i / 8 - 0.5) * 1.1;
          const r = 4 + (u / 0.16) * 20;
          box(g, i % 2 ? c.fx.round : c.fx.core, mx + Math.cos(a) * r, my + Math.sin(a) * r, 2, 2);
        }
      }
    },
  },
  // 자동 산탄총: 넓은 부채꼴로 밀려오는 잔챙이를 쉬지 않고 쓸어낸다
  sweep: {
    loop: 2.4,
    still: 0.5,
    draw(c) {
      const { g, t } = c;
      ground(g);
      const HALF = 0.5;
      const RANGE = 50;
      // 부채꼴: 총구에서 퍼지는 옅은 바탕과 가장자리
      const [mx, my] = [27, MID];
      g.globalAlpha = 0.14;
      for (let dx = 3; dx < RANGE; dx += 1) {
        const h = Math.round(Math.min(Math.tan(HALF) * dx, Math.sqrt(RANGE * RANGE - dx * dx)));
        box(g, c.fx.round, mx + dx, my - h, 1, h * 2 + 1);
      }
      g.globalAlpha = 0.6;
      for (const s of [-1, 1]) for (let r = 6; r < RANGE; r += 3) box(g, c.fx.round, mx + Math.cos(HALF) * r, my + s * Math.sin(HALF) * r, 1, 1);
      for (let a = -HALF; a <= HALF; a += 0.09) box(g, c.fx.round, mx + Math.cos(a) * RANGE, my + Math.sin(a) * RANGE, 1, 1);
      g.globalAlpha = 1;
      [8, 40, 18, 30, 12, 24, 36, 10, 27, 42, 15, 33].forEach((fy, i) => {
        const p = wrap(t + i * 0.2, 2.4);
        const dies = 1.75 + (i % 3) * 0.12;
        const x = 126 - 28 * Math.min(p, dies);
        if (p < dies) foe(g, x, fy, 'small', { flash: p > dies - 0.08 });
        pop(g, x, fy, (p - dies) / 0.25, 4);
      });
      soldier(c, 18, MID, 5, { thick: true });
      const shot = Math.floor(t / 0.2);
      const u = wrap(t, 0.2) / 0.2;
      if (u < 0.35) muzzle(c, mx, my, true);
      for (let i = 0; i < 7; i++) {
        const a = ((i + ((shot * 3) % 5) * 0.2) / 7 - 0.5) * 2 * HALF * 0.95;
        const r = 5 + u * (RANGE - 6);
        box(g, i % 2 ? c.fx.round : c.fx.core, mx + Math.cos(a) * r, my + Math.sin(a) * r, 2, 2);
      }
    },
  },
  // 저격총: 겨눈 뒤 멀리 있는 큰 정예 하나에 긴 한 줄
  single: {
    loop: 3.2,
    still: 1.46,
    draw(c) {
      const { g, t } = c;
      ground(g);
      const [mx, my] = soldier(c, 12, MID, 11, { planted: true });
      const SHOT = 1.4;
      const ex = 104 - Math.min(t, SHOT) * 2;
      // 잔챙이는 그대로 지나간다
      foe(g, 76 - t * 5, 8, 'small');
      foe(g, 86 - t * 5, 41, 'small');
      if (t < SHOT) {
        // 겨누기: 점선이 이어지고 표적 틀이 조여 든다
        const aim = clamp01((t - 0.25) / 0.95);
        for (let x = mx + 2; x < mx + (ex - 8 - mx) * aim; x += 4) box(g, C.target, x, my, 2, 1);
        const r = Math.round(lerp(15, 9, aim));
        if (t > 0.25) {
          for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
            box(g, C.target, ex + sx * r - (sx > 0 ? 2 : 0), MID + sy * r, 3, 1);
            box(g, C.target, ex + sx * r, MID + sy * r - (sy > 0 ? 2 : 0), 1, 3);
          }
        }
      }
      g.globalAlpha = clamp01(t / 0.3);
      if (t < SHOT + 0.14) foe(g, ex, MID, 'elite', { flash: t >= SHOT });
      g.globalAlpha = 1;
      const k = (t - SHOT) / 0.5;
      if (within(k, 0, 1)) {
        // 한 발: 화면을 가로지르는 굵은 줄이 가늘어지며 사라진다
        g.globalAlpha = 1 - k;
        box(g, c.fx.round, mx, my - 1, ex - mx, k < 0.3 ? 3 : 1);
        box(g, c.fx.core, mx, my, ex - mx, 1);
        g.globalAlpha = 1;
        if (k < 0.25) muzzle(c, mx, my, true);
      }
      pop(g, ex, MID, (t - SHOT - 0.14) / 0.5, 14);
      pop(g, ex, MID, (t - SHOT - 0.2) / 0.5, 8);
    },
  },
  // 지정사수 소총: 한 줄로 선 적 셋을 한 발이 꿰뚫는다
  pierce: {
    loop: 2.4,
    still: 0.47,
    draw(c) {
      const { g } = c;
      ground(g);
      const [mx, my] = soldier(c, 12, MID, 10, { planted: true });
      const p = wrap(c.t + 1.2, 2.4);
      const off = p < 1.2 ? 64 * (1 - easeOut(p / 1.2)) : -(Math.min(p, 1.6) - 1.2) * 6;
      const shots = [1.25, 1.55];
      const speed = (118 - mx) / 0.2;
      [60, 77, 94].forEach((bx, i) => {
        const x = bx + off;
        const at = (x - mx) / speed;
        const dies = shots[1] + at;
        if (p < dies) foe(g, x, MID, 'small', { flash: within(p, shots[0] + at, shots[0] + at + 0.07) });
        pop(g, x, MID, (p - dies) / 0.3, 6 + i);
      });
      for (const s of shots) {
        const k = (p - s) / 0.2;
        const fade = 1 - (p - s - 0.2) / 0.25;
        // 꿰뚫은 줄이 잠깐 남아 셋을 잇는다
        if (within(k, 0, 1) || within(fade, 0, 1)) {
          g.globalAlpha = k < 1 ? 0.7 : fade * 0.7;
          box(g, c.fx.round, mx, my, (118 - mx) * Math.min(1, k), 1);
          g.globalAlpha = 1;
        }
        round(c, mx, my, 118, my, k, 12, true);
        if (within(k, 0, 0.4)) muzzle(c, mx, my);
      }
    },
  },
  // 경기관총: 뒤로 물러서면서도 쫓아오는 적에게 그대로 쏟아붓는다
  walkfire: {
    loop: 2.4,
    still: 1,
    draw(c) {
      const { g, t } = c;
      ground(g, -t * 30);
      const y = stride(c, 40, -1);
      // 물러서는 쪽 화살
      for (let i = 0; i < 2; i++) {
        const x = 24 - i * 5 - (Math.floor(t * 8) % 2);
        seg(g, C.ally, x, MID - 12, x - 2, MID - 10);
        seg(g, C.ally, x - 2, MID - 10, x, MID - 8);
      }
      const [mx, my] = soldier(c, 40, y, 8, { thick: true });
      const lanes = [15, 32, 22, 37];
      const DIES = 1.9;
      const at = (i: number, time: number): number => wrap(time + i * 0.6, 2.4);
      lanes.forEach((fy, i) => {
        const p = at(i, t);
        const x = 126 - 16 * Math.min(p, DIES);
        if (p < DIES) foe(g, x, fy, 'small', { flash: p > DIES - 0.5 && Math.floor(p * 10) % 2 === 0 });
        pop(g, x, fy, (p - DIES) / 0.3);
      });
      // 연사: 가장 가까이 온 적에게 줄지어 날아가는 탄
      for (let n = 0; n < 3; n++) {
        const k = wrap(t / 0.24 + n / 3, 1);
        const fired = t - k * 0.24;
        let aim = 0;
        for (let i = 1; i < lanes.length; i++) if (at(i, fired) < DIES && (at(aim, fired) >= DIES || at(i, fired) > at(aim, fired))) aim = i;
        round(c, mx, my, 126 - 16 * Math.min(at(aim, fired) + 0.2, DIES), lanes[aim], k, 7);
      }
      if (Math.floor(t * 15) % 2 === 0) muzzle(c, mx, my);
      // 탄피
      for (let i = 0; i < 3; i++) {
        const k = wrap(t / 0.3 + i / 3, 1);
        box(g, C.target, 46 + k * 8, y - 3 - Math.sin(k * Math.PI) * 5 + k * 3, 1, 1);
      }
    },
  },
  // 중기관총: 양각대로 거치하고 길목으로 들어오는 적을 느리게 묶는다
  brace: {
    loop: 3,
    still: 1.5,
    draw(c) {
      const { g, t } = c;
      ground(g);
      // 길목: 위아래 벽 사이의 좁은 틈
      for (const wy of [0, 33]) {
        box(g, C.wall, 78, wy, 12, 15);
        box(g, C.wallEdge, 78, wy, 12, 1);
        box(g, C.wallEdge, 78, wy, 1, 15);
        box(g, C.dark, 78, wy + 14, 12, 1);
      }
      const DIES = 2.5;
      const pos = (i: number, time: number): { p: number; x: number; y: number; slow: boolean } => {
        const p = wrap(time + i * 0.75, 3);
        const fast = Math.min(p, 0.7);
        const x = 128 - 50 * fast - 9 * Math.min(Math.max(0, p - 0.7), DIES - 0.7);
        return { p, x, y: lerp([8, 40, 14, 36][i], MID + (i % 2 ? 3 : -3), clamp01(p / 0.7)), slow: p > 0.7 };
      };
      for (let i = 0; i < 4; i++) {
        const f = pos(i, t);
        if (f.p < DIES) foe(g, f.x, f.y, 'small', { slow: f.slow, flash: f.slow && Math.floor(f.p * 12) % 4 === 0 });
        pop(g, f.x, f.y, (f.p - DIES) / 0.3);
      }
      const [mx, my] = soldier(c, 16, MID, 10, { planted: true, bipod: true, thick: true });
      for (let n = 0; n < 4; n++) {
        const k = wrap(t / 0.28 + n / 4, 1);
        const fired = t - k * 0.28;
        let aim = -1;
        for (let i = 0; i < 4; i++) {
          const f = pos(i, fired);
          if (f.slow && f.p < DIES && (aim < 0 || f.p > pos(aim, fired).p)) aim = i;
        }
        const f = aim < 0 ? { x: 84, y: MID } : pos(aim, fired);
        round(c, mx, my, f.x, f.y, k, 8, true);
      }
      if (Math.floor(t * 15) % 2 === 0) muzzle(c, mx, my, true);
    },
  },
};

/** 장면의 되풀이 길이와 멈춘 그림의 순간 (확인용) */
export function gunSceneTiming(scene: GunScene): { loop: number; still: number } {
  return { loop: SCENES[scene].loop, still: SCENES[scene].still };
}

/** 장면의 t 초 순간을 그린다 (120×48 도트) */
export function paintGunScene(g: G, scene: GunScene, t: number, look: GunSceneLook = {}): void {
  const fx = TIER_FX[look.tier ?? 'conventional'];
  g.imageSmoothingEnabled = false;
  g.globalAlpha = 1;
  SCENES[scene].draw({ g, t: wrap(t, SCENES[scene].loop), body: CLASS_COLORS[look.classId ?? 'rookie'], fx });
  g.globalAlpha = 1;
}

interface Live {
  el: HTMLCanvasElement;
  g: G;
  scene: GunScene;
  look: GunSceneLook;
  /** 문서에 붙은 적이 있다 */
  attached: boolean;
  born: number;
}

/** 확인용 집계 (E2E 가 읽는다): 움직이는 그림 수와 그린 장수 */
export const gunSceneStats = { live: 0, frames: 0 };

const live = new Set<Live>();
let raf = 0;
let lastFrame = -1;
/** 만들고 이만큼 지나도록 문서에 붙지 않은 그림은 버린다 (ms) */
const ORPHAN_MS = 2000;

function reduced(): boolean {
  return visualSettings().reduceMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function tick(now: number): void {
  raf = 0;
  const frame = Math.floor((now / 1000) * FPS);
  for (const c of live) {
    if (c.el.isConnected) c.attached = true;
    else if (c.attached || now - c.born > ORPHAN_MS) {
      // 다시 그려져 문서에서 떨어졌다
      live.delete(c);
      continue;
    }
    if (frame === lastFrame || !c.attached) continue;
    paintGunScene(c.g, c.scene, frame / FPS, c.look);
    gunSceneStats.frames++;
  }
  lastFrame = frame;
  gunSceneStats.live = live.size;
  if (live.size > 0) raf = requestAnimationFrame(tick);
}

onVisualSettings(() => {
  if (!reduced()) return;
  for (const c of live) paintGunScene(c.g, c.scene, SCENES[c.scene].still, c.look);
  live.clear();
  gunSceneStats.live = 0;
});

/**
 * 총의 장면 그림 한 장 (class "lo-scene", data-gun-scene). 뜻은 옆의 한 줄이 함께 전하므로 보조 기술에는 숨긴다.
 * 문서에 붙어 있는 동안만 움직이고, 움직임 줄이기면 멈춘 그림이다.
 */
export function gunSceneCanvas(scene: GunScene, look: GunSceneLook = {}): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = GUN_SCENE_W;
  el.height = GUN_SCENE_H;
  el.className = 'lo-scene';
  el.dataset.gunScene = scene;
  el.setAttribute('aria-hidden', 'true');
  const g = el.getContext('2d');
  if (!g) return el;
  paintGunScene(g, scene, SCENES[scene].still, look);
  if (reduced() || typeof requestAnimationFrame !== 'function') return el;
  live.add({ el, g, scene, look, attached: false, born: performance.now() });
  gunSceneStats.live = live.size;
  if (!raf) raf = requestAnimationFrame(tick);
  return el;
}

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (globalThis as unknown as { __slGunScenes: unknown }).__slGunScenes = gunSceneStats;
}
