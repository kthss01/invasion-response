// 장면에 쓰는 장비 그림: 기술병의 포탑·어깨 포탑·폭약·지뢰·탄약 상자·방벽, 의무병의 드론. 이름과 수치는 [잠정]이다.
// 무대(Stage)의 단색 사각형과 원판만 쓴다. 포탑과 드론의 실루엣은 어느 장면에서나 같다:
// 포탑 = 벌린 세 다리 위의 네모 몸통과 한 줄 포신, 호박색 등. 드론 = 양쪽 회전 날개와 납작한 몸통, 배의 등(치료 초록 십자 / 공격 빨간 눈).
import { INK, beat, box, clamp01, hash, lerp, line, smooth, sparks, type Stage } from './stage';

const TAU = Math.PI * 2;
/** 장비의 강철색과 그늘 */
const HULL = '#7f8c96';
const HULL_DARK = '#4a545e';
const HULL_LIGHT = '#c9d2d8';
/** 장비의 등 (호박색: 켜져 있다) */
export const LAMP = '#ffb547';
const BRASS = '#ffd27a';

// ─── 길 ───────────────────────────────────────────────────────────

/** 시각표 [초, x, y] 를 따라 부드럽게 옮겨 가는 자리. 처음 전과 끝 뒤에는 그 자리에 머문다 */
export function path(t: number, pts: readonly (readonly [number, number, number])[]): [number, number] {
  if (t <= pts[0][0]) return [pts[0][1], pts[0][2]];
  for (let i = 1; i < pts.length; i++) {
    if (t >= pts[i][0]) continue;
    const k = smooth((t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
    return [lerp(pts[i - 1][1], pts[i][1], k), lerp(pts[i - 1][2], pts[i][2], k)];
  }
  const last = pts[pts.length - 1];
  return [last[1], last[2]];
}

// ─── 포탑 ─────────────────────────────────────────────────────────

export interface TurretOpt {
  /** 포신이 향하는 각도(라디안). 기본 0 = 오른쪽 */
  angle?: number;
  /** 쏘는 순간 (총구 불꽃, 포신이 밀린다) */
  firing?: boolean;
  /** 중포탑: 같은 모양의 큰 것, 굵은 포신 */
  heavy?: boolean;
  /** 걷는 포탑: 세 다리 대신 걷는 네 다리. 값은 걸음 진행 (되풀이) */
  legs?: number;
  /** 몸통 위의 로켓 통 */
  pod?: boolean;
  /** 펼쳐지는 중 0→1 (다리 → 몸통 → 포신). 기본 1 */
  k?: number;
  /** 남은 시간 0~1. 넘기면 발밑에 눈금이 붙고, 0.2 아래면 빨갛게 깜박인다 */
  left?: number;
  /** 눈금의 덤 (전문화): 왼쪽 끝의 흰 테 칸 */
  bonus?: boolean;
  /** 하얗게 번쩍인다 */
  flash?: boolean;
}

/** 포탑의 포신 길이 */
const barrelOf = (heavy = false): number => (heavy ? 13 : 9);

/** 포탑의 포구 자리 */
export function turretTip(x: number, ground: number, angle = 0, heavy = false): [number, number] {
  const len = barrelOf(heavy) + 1;
  return [x + Math.cos(angle) * len, ground - (heavy ? 11 : 8) + Math.sin(angle) * len];
}

/** 포탑 한 대. (x, ground) 는 다리 가운데의 발밑 */
export function turret(s: Stage, x: number, ground: number, t: number, o: TurretOpt = {}): void {
  const [cx, g] = [Math.round(x), Math.round(ground)];
  const k = o.k ?? 1;
  if (k <= 0) return;
  const big = o.heavy ? 1 : 0;
  const [hw, bh, py] = [5 + big * 3, 7 + big * 3, g - 8 - big * 3];
  const body = o.flash ? INK.white : HULL;
  // 그림자
  s.globalAlpha = 0.35;
  s.disc(INK.dark, cx, g, 7 + big * 3);
  s.globalAlpha = 1;
  // 다리
  if (o.legs === undefined) {
    for (const dx of [-hw - 2, 0, hw + 2]) {
      line(s, INK.dark, cx, g - 4, cx + dx, g + (dx ? 0 : 1), 3);
      line(s, HULL_DARK, cx, g - 4, cx + dx, g + (dx ? 0 : 1), 1);
      box(s, HULL_LIGHT, cx + dx - 1, g + (dx ? 0 : 1), 2, 1);
    }
  } else {
    const step = Math.floor(o.legs * 4) % 2;
    for (const [i, dx] of [-hw - 2, -2, 2, hw + 2].entries()) {
      const up = (i + step) % 2;
      const fx = cx + dx + (up ? 2 : -1);
      line(s, INK.dark, cx + Math.sign(dx) * 3, g - 5, fx, g - up * 2, 3);
      line(s, HULL_DARK, cx + Math.sign(dx) * 3, g - 5, fx, g - up * 2, 1);
      box(s, HULL_LIGHT, fx - 1, g - up * 2, 2, 1);
    }
  }
  if (k < 0.4) return;
  // 몸통
  box(s, INK.dark, cx - hw - 1, py - bh + 3, hw * 2 + 3, bh + 2);
  box(s, body, cx - hw, py - bh + 4, hw * 2 + 1, bh);
  box(s, o.flash ? INK.white : HULL_LIGHT, cx - hw, py - bh + 4, hw * 2 + 1, 1);
  box(s, o.flash ? INK.white : HULL_DARK, cx - hw, py + 3, hw * 2 + 1, 1);
  const low = o.left !== undefined && o.left < 0.2;
  box(s, low ? (beat(t, 0.2) < 0.5 ? INK.risk : INK.white) : beat(t, 0.8) < 0.7 ? LAMP : '#7a5a26', cx - hw + 1, py - bh + 6, 2, 2);
  if (o.pod) {
    box(s, INK.dark, cx - hw - 1, py - bh - 2, 8, 6);
    box(s, HULL_DARK, cx - hw, py - bh - 1, 6, 4);
    box(s, INK.risk, cx - hw + 4, py - bh - 1, 2, 1);
    box(s, INK.risk, cx - hw + 4, py - bh + 1, 2, 1);
  }
  if (k >= 0.8) {
    // 포신
    const a = o.angle ?? 0;
    const len = barrelOf(o.heavy) - (o.firing ? 2 : 0);
    const [ex, ey] = [cx + Math.cos(a) * len, py + Math.sin(a) * len];
    line(s, INK.dark, cx - 1, py - 1, ex - 1, ey - 1, 3 + big);
    line(s, o.flash ? INK.white : HULL_LIGHT, cx, py, ex, ey, 1 + big);
    box(s, HULL_DARK, cx - 1, py - 1, 3, 3);
    if (o.firing) {
      const [fx, fy] = [ex + Math.cos(a) * 3, ey + Math.sin(a) * 3];
      box(s, INK.fire, fx - 2 - big, fy - 2 - big, 5 + big * 2, 5 + big * 2);
      box(s, INK.white, fx - 1, fy - 1, 3 + big, 3 + big);
    }
  }
  if (o.left !== undefined) lifeBar(s, cx, g + 3, o.left, low ? INK.risk : LAMP, o.bonus);
}

/** 남은 시간의 눈금 (설치물 발밑). frac 1→0 으로 오른쪽부터 닳는다. bonus 면 왼쪽 끝 넉 칸이 흰 테의 덤이다 */
export function lifeBar(s: Stage, x: number, y: number, frac: number, color: string = LAMP, bonus = false): void {
  const w = 14;
  const x0 = Math.round(x) - w / 2;
  box(s, bonus ? INK.white : INK.dark, x0 - 1, y - 1, bonus ? 6 : w + 2, 4);
  box(s, INK.dark, x0 - 1 + (bonus ? 6 : 0), y - 1, w + 2 - (bonus ? 6 : 0), 4);
  box(s, '#3a2a14', x0, y, w, 2);
  box(s, color, x0, y, Math.round(w * clamp01(frac)), 2);
  if (bonus) box(s, INK.dark, x0 + 4, y, 1, 2);
}

/** 어깨 포탑: 대원의 등 위에 얹힌 작은 포탑 (같은 호박색 등과 한 줄 포신). (x, ground) 는 그 대원의 자리 */
export function shoulderGun(s: Stage, x: number, ground: number, t: number, angle = 0, firing = false): void {
  const [cx, cy] = [Math.round(x) - 6, Math.round(ground) - 25];
  box(s, INK.dark, cx - 4, cy - 4, 9, 8);
  box(s, HULL, cx - 3, cy - 3, 7, 6);
  box(s, HULL_LIGHT, cx - 3, cy - 3, 7, 1);
  box(s, beat(t, 0.8) < 0.7 ? LAMP : '#7a5a26', cx - 2, cy - 1, 2, 2);
  box(s, INK.dark, cx - 1, cy + 3, 3, 4);
  box(s, HULL_DARK, cx, cy + 3, 1, 3);
  const len = firing ? 7 : 9;
  const [ex, ey] = [cx + Math.cos(angle) * len, cy + Math.sin(angle) * len];
  line(s, INK.dark, cx - 1, cy - 1, ex - 1, ey - 1, 3);
  line(s, HULL_LIGHT, cx, cy, ex, ey, 1);
  if (firing) {
    box(s, INK.fire, ex + Math.cos(angle) * 3 - 2, ey + Math.sin(angle) * 3 - 2, 5, 5);
    box(s, INK.white, ex + Math.cos(angle) * 3 - 1, ey + Math.sin(angle) * 3 - 1, 3, 3);
  }
}

/** 어깨 포탑의 포구 자리 */
export function shoulderTip(x: number, ground: number, angle = 0): [number, number] {
  return [x - 6 + Math.cos(angle) * 11, ground - 25 + Math.sin(angle) * 11];
}

// ─── 드론 ─────────────────────────────────────────────────────────

export interface DroneOpt {
  /** medic = 배에 초록 십자(기본), attack = 빨간 눈과 아래 총열 */
  kind?: 'medic' | 'attack';
  /** 그림자가 떨어지는 바닥 y. 없으면 그리지 않는다 */
  shadow?: number;
  flash?: boolean;
  /** 쏘는 순간 (공격 드론의 총구 불꽃) */
  firing?: boolean;
  /** 번호 (떠 있는 흔들림을 엇갈리게) */
  n?: number;
}

/** 드론 한 대. (x, y) 는 몸통 가운데. 떠 있는 동안 조금씩 흔들린다 */
export function drone(s: Stage, x: number, y: number, t: number, o: DroneOpt = {}): void {
  const bob = Math.round(Math.sin(t * 7 + (o.n ?? 0) * 2.1));
  const [cx, cy] = [Math.round(x), Math.round(y) + bob];
  if (o.shadow !== undefined) {
    s.globalAlpha = 0.35;
    box(s, INK.dark, cx - 4, Math.round(o.shadow), 9, 2);
    s.globalAlpha = 1;
  }
  const hull = o.flash ? INK.white : HULL_LIGHT;
  // 팔과 회전 날개 (번갈아 길어졌다 짧아진다)
  box(s, INK.dark, cx - 7, cy - 2, 15, 3);
  box(s, HULL_DARK, cx - 6, cy - 1, 13, 1);
  const wide = Math.floor(t * 12 + (o.n ?? 0)) % 2;
  for (const side of [-1, 1]) {
    const w = wide ? 7 : 3;
    box(s, INK.dark, cx + side * 6 - (w >> 1) - 1, cy - 4, w + 2, 3);
    box(s, wide ? '#aeb8c0' : INK.white, cx + side * 6 - (w >> 1), cy - 3, w, 1);
  }
  // 몸통
  box(s, INK.dark, cx - 4, cy - 2, 9, 7);
  box(s, hull, cx - 3, cy - 1, 7, 5);
  box(s, o.flash ? INK.white : HULL, cx - 3, cy + 3, 7, 1);
  if (o.kind === 'attack') {
    box(s, INK.dark, cx - 1, cy, 3, 3);
    box(s, INK.risk, cx, cy + 1, 1, 1);
    box(s, INK.risk, cx - 1, cy + 1, 3, 1);
    box(s, INK.dark, cx + 2, cy + 4, 4, 3);
    box(s, HULL_DARK, cx + 3, cy + 5, 3, 1);
    if (o.firing) {
      box(s, INK.fire, cx + 5, cy + 4, 4, 3);
      box(s, INK.white, cx + 6, cy + 5, 2, 1);
    }
  } else {
    box(s, INK.safe, cx - 1, cy + 1, 3, 1);
    box(s, INK.safe, cx, cy, 1, 3);
  }
}

/** 드론이 대원에게 내리쬐는 치료 줄기: 드론 배에서 대원 몸까지의 초록 기둥. k 0→1 */
export function careBeam(s: Stage, x: number, y: number, tx: number, ty: number, k: number, color: string = INK.safe): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
  line(s, INK.dark, x - 1, y + 3, tx - 1, ty - 1, 3);
  line(s, color, x, y + 4, tx, ty, 1);
  const q = beat(k, 0.34);
  box(s, INK.white, lerp(x, tx, q) - 1, lerp(y + 4, ty, q) - 1, 3, 3);
  s.globalAlpha = 1;
}

// ─── 폭약·지뢰·상자·방벽 ──────────────────────────────────────────

/** 지향성 폭약: 두 다리로 선 굽은 판. 터지는 쪽(오른쪽)에 호박색 띠가 있다. armed 면 등이 깜박인다 */
export function claymore(s: Stage, x: number, ground: number, t: number, armed = true): void {
  const [cx, g] = [Math.round(x), Math.round(ground)];
  box(s, INK.dark, cx - 2, g - 8, 6, 9);
  box(s, INK.dark, cx - 3, g - 6, 2, 5);
  box(s, '#5d6b48', cx - 1, g - 7, 3, 6);
  box(s, '#5d6b48', cx - 2, g - 5, 1, 3);
  box(s, LAMP, cx + 2, g - 7, 1, 6);
  box(s, HULL_DARK, cx - 1, g - 1, 1, 2);
  box(s, HULL_DARK, cx + 1, g - 1, 1, 2);
  if (armed && beat(t, 0.4) < 0.5) box(s, INK.risk, cx, g - 9, 1, 1);
}

/** 폭약이 덮는 부채꼴 (바닥의 성긴 점선). 인물보다 먼저 그린다 */
export function coneZone(s: Stage, x: number, y: number, angle: number, half: number, range: number, color: string = LAMP, alpha = 0.6): void {
  s.globalAlpha = alpha;
  for (const side of [-1, 1]) for (let d = 5; d < range; d += 4) box(s, color, x + Math.cos(angle + side * half) * d, y + Math.sin(angle + side * half) * d * 0.8, 2, 1);
  for (let a = -half; a <= half; a += 0.09) box(s, color, x + Math.cos(angle + a) * range, y + Math.sin(angle + a) * range * 0.8, 2, 1);
  s.globalAlpha = 1;
}

/** 부채꼴 폭발: (x, y) 에서 angle 쪽으로 range 까지 불과 알갱이가 퍼진다. k 0→1 */
export function coneBlast(s: Stage, x: number, y: number, angle: number, half: number, range: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const reach = range * (0.35 + 0.65 * Math.min(1, k * 2.2));
  if (k < 0.12) s.disc(INK.white, x + Math.cos(angle) * 6, y + Math.sin(angle) * 6, 7);
  s.globalAlpha = k < 0.5 ? 1 : (1 - k) / 0.5;
  for (let i = 0; i < 9; i++) {
    const a = angle + (i / 8 - 0.5) * 2 * half;
    const d = reach * (0.35 + hash(i + 3) * 0.65);
    s.disc(i % 3 === 0 ? INK.fireCore : i % 3 === 1 ? INK.fire : INK.fireDeep, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, Math.max(2, (range / 6) * (1 - k * 0.6) * (0.7 + hash(i) * 0.6)));
  }
  s.globalAlpha = 1;
  // 쇠구슬
  for (let i = 0; i < 16; i++) {
    const a = angle + (hash(i + 20) - 0.5) * 2 * half;
    const d = range * Math.min(1, k * 1.8) * (0.5 + hash(i + 30) * 0.6);
    if (hash(i + 40) < k * 0.7) continue;
    box(s, i % 2 ? INK.white : BRASS, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, 2, 1);
  }
}

/** 사방으로 튀는 파편: 가운데에서 r 까지 뻗는 밝은 줄 n 개. k 0→1 */
export function shrapnel(s: Stage, x: number, y: number, r: number, k: number, n = 12): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + hash(i + 7) * 0.3;
    const d = r * Math.min(1, k * 1.7) * (0.75 + hash(i + 17) * 0.25);
    const [ux, uy] = [Math.cos(a), Math.sin(a) * 0.8];
    line(s, INK.dark, x + ux * (d - 6), y + uy * (d - 6) + 1, x + ux * d, y + uy * d + 1, 2);
    line(s, BRASS, x + ux * (d - 6), y + uy * (d - 6), x + ux * d, y + uy * d, 1);
    box(s, INK.white, x + ux * d - 1, y + uy * d - 1, 2, 2);
  }
  s.globalAlpha = 1;
}

/** 지뢰 한 개: 납작한 원판과 빨간 등. armed 면 깜박인다 */
export function landmine(s: Stage, x: number, y: number, t: number, armed = true, n = 0): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 4, cy - 2, 9, 5);
  box(s, INK.dark, cx - 3, cy - 3, 7, 7);
  box(s, '#5d6b48', cx - 3, cy - 1, 7, 3);
  box(s, '#5d6b48', cx - 2, cy - 2, 5, 5);
  box(s, '#8a9666', cx - 2, cy - 2, 5, 1);
  box(s, armed && beat(t, 0.5, n * 0.13) < 0.5 ? INK.risk : '#5a1f24', cx - 1, cy - 1, 3, 3);
  if (armed && beat(t, 0.5, n * 0.13) < 0.5) box(s, INK.white, cx, cy, 1, 1);
}

/** 심어 둔 폭약 한 덩이 (줄폭약): 호박색 띠를 두른 작은 통 */
export function satchel(s: Stage, x: number, y: number, t: number, n = 0): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 3, cy - 4, 7, 7);
  box(s, '#5d6b48', cx - 2, cy - 3, 5, 5);
  box(s, LAMP, cx - 2, cy - 1, 5, 1);
  if (beat(t, 0.3, n * 0.06) < 0.5) box(s, INK.risk, cx, cy - 5, 1, 2);
}

/** 탄약 상자: 국방색 상자와 놋쇠 탄. (x, ground) 는 상자 가운데의 발밑 */
export function crate(s: Stage, x: number, ground: number): void {
  const [cx, g] = [Math.round(x), Math.round(ground)];
  box(s, INK.dark, cx - 8, g - 10, 17, 12);
  box(s, '#4f5a3a', cx - 7, g - 9, 15, 10);
  box(s, '#8a9666', cx - 7, g - 9, 15, 2);
  box(s, '#3a4329', cx - 7, g - 3, 15, 1);
  for (let i = 0; i < 4; i++) box(s, BRASS, cx - 5 + i * 3, g - 6, 2, 3);
  box(s, INK.dark, cx - 1, g - 10, 3, 1);
}

/**
 * 방벽 한 장: (x0, y0) 에서 (x1, y1) 까지 바닥에 선 강철판 줄. k 0→1 로 땅에서 솟는다. (y 는 판의 발밑)
 * hit 0→1 을 넘기면 막아 낸 순간 하얗게 번쩍인다
 */
export function barricade(s: Stage, x0: number, y0: number, x1: number, y1: number, k = 1, hit = 0): void {
  if (k <= 0) return;
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6));
  const h = Math.round(13 * smooth(k));
  const lit = hit > 0 && hit < 0.3;
  for (let i = 0; i <= n; i++) {
    const [px, py] = [Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n))];
    box(s, INK.dark, px - 4, py - h - 1, 8, h + 3);
    box(s, lit ? INK.white : HULL, px - 3, py - h, 6, h + 1);
    box(s, lit ? INK.white : HULL_LIGHT, px - 3, py - h, 6, 1);
    box(s, lit ? INK.white : HULL_DARK, px + 2, py - h + 1, 1, h);
    if (h > 8) for (let j = 0; j < 3; j++) box(s, i % 2 ? LAMP : INK.dark, px - 3 + j * 2, py - 4 + (j % 2), 2, 2);
  }
  if (k < 1) sparks(s, (x0 + x1) / 2, (y0 + y1) / 2, k, '#8a8a96', 8, 14);
}

/** 막힌 자리에서 튀는 흰 불티와 짧은 금 (방벽이 탄이나 적을 막았다). k 0→1 */
export function blocked(s: Stage, x: number, y: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  sparks(s, x, y, k, INK.white, 7, 8);
  s.globalAlpha = 1 - k;
  box(s, INK.white, x - 1, y - 4, 2, 8);
  s.globalAlpha = 1;
}
