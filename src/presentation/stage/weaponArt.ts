// 화기 병과(돌격·보병·로켓·기관총) 장면이 함께 쓰는 그리기 도우미. 무대(stage.ts)의 함수만 부른다.
// 로켓과 걸어 들어오는 무리는 scenes/heavy.ts 에 있던 것을 옮겼다 (heavy.ts 가 같은 이름으로 다시 내보낸다).
// 이 파일도 장면과 같은 규칙을 지킨다: 시각만으로 그리고 난수·시계·그라데이션을 쓰지 않는다.
import { INK, beat, box, ease, easeOut, hash, lerp, line, lob, puff, tracer, within, type Stage } from './stage';
import type { LookId } from '../aliens/bake';

/** 적이 선 자리 [x, 발밑 y] */
export type Spot = readonly [number, number];

export const LAUNCH_SMOKE = '#8a8880';
export const BRASS = '#ffd27a';
const TRAIL = '#c9ced6';

/** 걷는 적의 걸음 진행 (foe 와 같은 식이라 이어 붙는다) */
export const stepOf = (i: number, t: number): number => t * (1.6 + hash(i + 11) * 0.6) + hash(i) * 3;

/** 되풀이의 끝 0.45초: 다음 무리가 옅게 걸어 들어와 t = 0 의 자리에 닿는다 (이음매가 튀지 않게) */
export function arrive(s: Stage, spots: readonly Spot[], t: number, loop: number, speed = 6, look: LookId = 'chaser'): void {
  const k = ease(t, loop - 0.45, loop);
  if (k <= 0) return;
  s.globalAlpha = k;
  for (const [i, [x, y]] of spots.entries()) s.alien(look, x + speed * (loop - t), y, { act: 'move', k: stepOf(i, t - loop) });
  s.globalAlpha = 1;
}

/** 로켓 한 발: at 에 (x0, y0) 어깨에서 떠나 hit 에 (x1, y1) 에 닿는다. arc 만큼 휘고 꼬리 연기를 끈다 */
export function rocket(s: Stage, t: number, at: number, hit: number, x1: number, y1: number, arc = 0, x0 = 40, y0 = 51): void {
  const k = (t - at) / (hit - at);
  if (k <= 0 || k >= 1) return;
  for (let i = 4; i >= 1; i--) {
    const q = k - i * 0.07;
    if (q <= 0) continue;
    const [px, py] = lob(x0, y0, x1, y1, q, arc);
    puff(s, px, py + 1, 3, i / 5, LAUNCH_SMOKE);
  }
  const [x, y] = lob(x0, y0, x1, y1, k, arc);
  const [nx, ny] = lob(x0, y0, x1, y1, k + 0.03, arc);
  s.shot('rocket', x, y, Math.atan2(ny - y, nx - x), t);
}

/** 로켓을 쏘는 동작 (0.35초 동안 뒤로 밀린다) */
export const launching = (t: number, at: number): { kind: 'rocket'; k: number } | null => (within(t, at, at + 0.35) ? { kind: 'rocket', k: ease(t, at, at + 0.35) } : null);

// ─── 유도탄 ───────────────────────────────────────────────────────

/** 날아가는 길: k 0~1 의 자리 */
export type Path = (k: number) => [number, number];

/** 한 번 휘는 길 (시작, 당기는 점, 끝) */
export const bend = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number): Path => (k) => {
  const u = 1 - k;
  return [u * u * x0 + 2 * u * k * cx + k * k * x1, u * u * y0 + 2 * u * k * cy + k * k * y1];
};

/**
 * 유도탄 한 발: 흰 몸통과 빨간 코가 길을 따라 휘고, 지나온 길에 가는 흰 연기 줄이 남는다 (로켓의 뭉게 연기와 다르다).
 * size 0 = 벌집의 작은 로켓, 1 = 유도탄, 2 = 상공 강습탄. 닿은 뒤에도 linger 초 동안 연기 줄이 옅어지며 남는다
 */
export function missile(s: Stage, t: number, at: number, hit: number, path: Path, size: 0 | 1 | 2 = 1, linger = 0.45): void {
  const k = (t - at) / (hit - at);
  if (k <= 0 || t >= hit + linger) return;
  const head = Math.min(1, k);
  const fade = t < hit ? 1 : 1 - (t - hit) / linger;
  const dot = size === 0 ? 1 : 2;
  // 연기 줄: 머리에서 멀수록 옅다
  for (let q = head; q > 0; q -= 0.028) {
    const far = (head - q) / 0.8;
    if (far >= 1) break;
    const [px, py] = path(q);
    s.globalAlpha = (1 - far * 0.85) * fade;
    box(s, Math.round(q / 0.028) % 4 ? TRAIL : INK.white, px - (dot >> 1), py - (dot >> 1) + (size > 0 && Math.round(q / 0.028) % 3 === 0 ? 1 : 0), dot, dot);
  }
  s.globalAlpha = 1;
  if (k >= 1) return;
  const [x, y] = path(k);
  const [bx, by] = path(Math.max(0, k - 0.03));
  const d = Math.hypot(x - bx, y - by) || 1;
  const [ux, uy] = [(x - bx) / d, (y - by) / d];
  const len = size === 0 ? 3 : size === 1 ? 6 : 9;
  const wide = size === 2 ? 3 : 2;
  const off = wide >> 1;
  // 불꽃 꼬리
  const flick = 2 + (Math.floor(t * 24) % 2) * 2;
  line(s, INK.fire, x - ux * (len + flick) - off, y - uy * (len + flick) - off, x - ux * len - off, y - uy * len - off, wide);
  line(s, INK.fireCore, x - ux * (len + 1) - off, y - uy * (len + 1) - off, x - ux * len - off, y - uy * len - off, wide);
  if (size > 0) line(s, INK.dark, x - ux * len - off - 1, y - uy * len - off - 1, x - off - 1, y - off - 1, wide + 2);
  line(s, INK.white, x - ux * len - off, y - uy * len - off, x - off, y - off, wide);
  line(s, INK.risk, x - ux * (size === 0 ? 1 : 2) - off, y - uy * (size === 0 ? 1 : 2) - off, x - off, y - off, wide);
}

/** 총열 유탄 한 발: at 에 (x0, y0) 총구에서 떠나 hit 에 (x1, y1) 에 떨어진다. 높이 h 의 포물선, 바닥에 그림자 */
export function grenadeShot(s: Stage, t: number, at: number, hit: number, x0: number, y0: number, x1: number, y1: number, h = 14): void {
  const k = (t - at) / (hit - at);
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = 0.35;
  box(s, INK.dark, lerp(x0, x1, k) - 2, lerp(y0 + 7, y1 + 4, k), 4, 2);
  s.globalAlpha = 1;
  const [x, y] = lob(x0, y0, x1, y1, k, h);
  const [nx, ny] = lob(x0, y0, x1, y1, k + 0.03, h);
  // 지나온 길의 짧은 흰 꼬리
  for (let i = 1; i <= 3; i++) {
    if (k - i * 0.05 <= 0) break;
    const [px, py] = lob(x0, y0, x1, y1, k - i * 0.05, h);
    s.globalAlpha = 0.6 - i * 0.15;
    box(s, INK.white, px, py, 1, 1);
  }
  s.globalAlpha = 1;
  s.shot('grenade', x, y, Math.atan2(ny - y, nx - x), t);
}

// ─── 연사 ─────────────────────────────────────────────────────────

/** 연사에 쓰러지는 적: [쓰러지는 시각, 그때의 x, 발밑 y] */
export type Kill = readonly [number, number, number];

export interface GunlineOpt {
  from: number;
  to: number;
  every: number;
  /** 적이 다가오는 빠르기 (도트/초) */
  speed: number;
  thick?: boolean;
  /** 탄이 날아가는 시간 (초). 기본 0.2 */
  flight?: number;
  len?: number;
  seed?: number;
}

/** 연사가 차례로 쓰러뜨린다: 쏘는 시각마다 다음에 쓰러질 적을 겨눈 탄 줄기. kills 는 쓰러지는 순서 */
export function gunline(s: Stage, t: number, mx: number, my: number, kills: readonly Kill[], o: GunlineOpt): void {
  const flight = o.flight ?? 0.2;
  for (let n = 0; o.from + n * o.every < o.to; n++) {
    const at = o.from + n * o.every;
    const f = kills.find((k) => k[0] > at + 0.04) ?? kills[kills.length - 1];
    tracer(s, mx, my, f[1] + o.speed * (f[0] - at - flight), f[2] - 7 + (hash(n + (o.seed ?? 0) * 31) - 0.5) * 4, (t - at) / flight, 'conventional', o.len ?? (o.thick ? 9 : 7), o.thick);
  }
}

/** 지금 겨누는 적 쪽의 조준 (aimX, aimY 로 펼쳐 넣는다) */
export function aimOf(mx: number, my: number, kills: readonly Kill[], t: number, speed: number): { aimX: number; aimY: number } {
  const f = kills.find((k) => k[0] > t) ?? kills[kills.length - 1];
  const [dx, dy] = [f[1] + speed * Math.max(0, f[0] - t) - mx, f[2] - 7 - my];
  const d = Math.hypot(dx, dy) || 1;
  return { aimX: dx / d, aimY: dy / d };
}

export interface Sweep {
  /** 총을 든 자리 (부채의 꼭짓점) */
  x: number;
  y: number;
  from: number;
  to: number;
  every: number;
  /** 훑는 반각 (라디안) */
  half: number;
  /** 훑는 빠르기 (라디안/초 의 위상 속도) */
  rate: number;
  reach: number;
  thick?: boolean;
  /** 1 = 앞(오른쪽), -1 = 등 뒤 */
  dir?: 1 | -1;
}

/** 훑는 각 (0 = 정면) */
export const sweepAngle = (c: Sweep, at: number): number => Math.sin((at - c.from) * c.rate) * c.half;

/** 좌우로 훑는 탄 줄기 */
export function sweepFire(s: Stage, t: number, c: Sweep): void {
  const dir = c.dir ?? 1;
  for (let i = 0; c.from + i * c.every < c.to; i++) {
    const at = c.from + i * c.every;
    const a = sweepAngle(c, at);
    const [ux, uy] = [Math.cos(a) * dir, Math.sin(a)];
    tracer(s, c.x + ux * 16, c.y + uy * 16, c.x + ux * c.reach, c.y + uy * c.reach, (t - at) / 0.3, 'conventional', c.thick ? (i % 3 ? 8 : 13) : 10, c.thick);
  }
}

/** 각 a, 거리 dist 에 선 적이 훑는 줄에 맞는 시각 (after 뒤로 처음 지날 때). 지나지 않으면 c.to */
export function sweepHit(c: Sweep, a: number, dist: number, after = c.from): number {
  for (let at = Math.max(c.from, after); at < c.to; at += 0.02) if (Math.abs(sweepAngle(c, at) - a) < 0.04) return at + (0.3 * dist) / c.reach;
  return c.to;
}

/** 부채의 두 변 (꼭짓점에서 half 라디안씩 벌어진다). dotted 면 점선 */
export function cone(s: Stage, color: string, x: number, y: number, half: number, len: number, dotted: boolean, dir: 1 | -1 = 1): void {
  for (const side of [-1, 1]) {
    const [dx, dy] = [Math.cos(half * side) * dir, Math.sin(half * side)];
    if (!dotted) line(s, color, x + dx * 8, y + dy * 8, x + dx * len, y + dy * len, 1);
    else for (let d = 8; d < len; d += 4) box(s, color, x + dx * d, y + dy * d, 2, 1);
  }
}

// ─── 둘러싼 적 ────────────────────────────────────────────────────

export interface CloserOpt {
  i?: number;
  look?: LookId;
  /** 가운데로 다가오는 빠르기 (도트/초). 기본 5 */
  speed?: number;
  hitAt?: number;
  /** 맞으면 쓰러지는가. 기본 true. false 면 밀려나 멈칫했다가 다시 온다 */
  kill?: boolean;
  /** 맞을 때 바깥으로 밀리는 거리. 기본 10 */
  push?: number;
  stun?: number;
}

/**
 * (cx, cy) 를 향해 각 a 쪽에서 거리 r 로 다가오는 적. 맞으면 바깥으로 밀린다.
 * cy 는 발밑 높이다. 세로 거리는 0.7 로 눌러 둥근 둘레가 화면 안에 든다
 */
export function closer(s: Stage, cx: number, cy: number, a: number, r: number, t: number, o: CloserOpt = {}): { x: number; ground: number; alive: boolean } {
  const i = o.i ?? 0;
  const look = o.look ?? 'chaser';
  const speed = o.speed ?? 5;
  const dir = Math.cos(a) >= 0 ? 4 : 0;
  const at = (d: number): { x: number; ground: number; alive: boolean } => ({ x: cx + Math.cos(a) * d, ground: cy + Math.sin(a) * d * 0.7, alive: true });
  if (o.hitAt === undefined || t < o.hitAt) {
    const p = at(r - speed * t);
    s.alien(look, p.x, p.ground, { act: 'move', k: stepOf(i, t), dir });
    return p;
  }
  const since = t - o.hitAt;
  const out = r - speed * o.hitAt + (o.push ?? 10) * easeOut(since / 0.3);
  if (o.kill ?? true) {
    const p = at(out);
    p.alive = since < 0.45;
    if (p.alive) s.alien(look, p.x, p.ground, { act: 'die', k: since / 0.45, flash: since < 0.08, dir });
    return p;
  }
  const held = Math.max(0.25, o.stun ?? 0);
  const p = at(out - Math.max(0, since - held) * speed);
  s.alien(look, p.x, p.ground, since < held ? { act: since < 0.25 ? 'hurt' : 'move', k: 0, flash: since < 0.08, dir } : { act: 'move', k: stepOf(i, t), dir });
  return p;
}

// ─── 표시 ─────────────────────────────────────────────────────────

/** 머리 위 눈금: n / max 칸. extraFrom 번째 칸부터는 늘어난 몫이라 흰 테를 두른다 */
export function pips(s: Stage, x: number, y: number, n: number, max: number, color: string, w = 3, extraFrom = max, extraColor: string = INK.white): void {
  const total = max * (w + 1) - 1;
  const x0 = Math.round(x - total / 2);
  box(s, INK.dark, x0 - 1, y - 1, total + 2, 5);
  if (extraFrom < max) box(s, extraColor, x0 + extraFrom * (w + 1) - 1, y - 1, (max - extraFrom) * (w + 1) + 1, 5);
  for (let i = 0; i < max; i++) box(s, i < n ? (i >= extraFrom ? INK.fireCore : color) : '#3a3b48', x0 + i * (w + 1), y, w, 3);
}

/** 머리 위 시간 막대: frac 0~1 만큼 찼다. gain 0→1 을 넘기면 방금 늘어난 끝이 희게 번쩍이고 + 가 떠오른다 */
export function timeBar(s: Stage, x: number, y: number, frac: number, color: string = INK.fire, gain = 1, w = 26): void {
  const bx = Math.round(x) - (w >> 1);
  box(s, INK.dark, bx - 1, y - 1, w + 2, 6);
  box(s, '#3a3b48', bx, y, w, 4);
  const fill = Math.round(Math.max(0, Math.min(1, frac)) * w);
  box(s, color, bx, y, fill, 4);
  box(s, INK.fireCore, bx, y, fill, 1);
  if (gain > 0 && gain < 1) {
    box(s, INK.white, bx + Math.max(0, fill - 5), y, Math.min(5, fill), 4);
    s.globalAlpha = 1 - gain;
    const [px, py] = [bx + w + 5, y + 1 - gain * 5];
    box(s, INK.dark, px - 3, py - 1, 7, 3);
    box(s, INK.dark, px - 1, py - 3, 3, 7);
    box(s, INK.white, px - 2, py, 5, 1);
    box(s, INK.white, px, py - 2, 1, 5);
    s.globalAlpha = 1;
  }
}

/** 느려짐 표시: 머리 위에서 내려앉는 푸른 겹꺾쇠 */
export function slowMark(s: Stage, x: number, y: number, t: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y) + (beat(t, 0.5) < 0.5 ? 0 : 1)];
  for (const [pad, c] of [[1, INK.dark], [0, INK.spark]] as const) {
    for (let j = 0; j < 2; j++) for (let i = -2; i <= 2; i++) box(s, c, cx + i - pad, cy + j * 3 + 2 - Math.abs(i) - pad, 1 + pad * 2, 1 + pad * 2);
  }
}

/** 자리를 지킨다는 표시: 발 양옆의 흰 꺾쇠 */
export function stand(s: Stage, x: number, g: number): void {
  const [cx, cy] = [Math.round(x), Math.round(g)];
  for (const side of [-1, 1]) {
    box(s, INK.dark, cx + side * 9 - 1, cy - 3, 3, 6);
    box(s, INK.dark, cx + (side < 0 ? -9 : 6) - 1, cy + 1, 6, 3);
    box(s, INK.white, cx + side * 9, cy - 2, 1, 4);
    box(s, INK.white, cx + (side < 0 ? -9 : 6), cy + 2, 4, 1);
  }
}

/** 불붙은 적의 몸에서 오르는 불꽃. k 0→1 */
export function burning(s: Stage, x: number, g: number, t: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  for (let j = 0; j < 3; j++) {
    const h = 4 + ((Math.floor(t * 14) + j) % 3) * 2;
    box(s, INK.fire, x - 4 + j * 3, g - 8 - h, 2, h);
    box(s, INK.fireCore, x - 4 + j * 3, g - 8 - (h >> 1), 1, h >> 1);
  }
}

/**
 * 방탄판 한 장: (x0, y0)~(x1, y1) 바닥 선 위에 선 강철 판. open 0→1 로 가운데에서 펴진다.
 * flash 면 방금 막아 내 희게 번쩍인다. 인물과 함께 발밑 y 순서로 그린다
 */
export function plate(s: Stage, x0: number, y0: number, x1: number, y1: number, open = 1, flash = false): void {
  if (open <= 0) return;
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [ax, ay, bx, by] = [lerp(mx, x0, open), lerp(my, y0, open), lerp(mx, x1, open), lerp(my, y1, open)];
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  const at = (i: number): [number, number] => [Math.round(lerp(ax, bx, i / n)), Math.round(lerp(ay, by, i / n))];
  // 가파르게 선 판은 옆면이 가는 줄로만 보여, 두께를 더 준다
  const w = Math.abs(bx - ax) < Math.abs(by - ay) ? 6 : 3;
  for (let i = 0; i <= n; i++) {
    const [px, py] = at(i);
    box(s, INK.dark, px - 1, py - 10, w + 2, 12);
  }
  for (let i = 0; i <= n; i++) {
    const [px, py] = at(i);
    box(s, flash ? INK.white : '#5d6873', px, py - 9, w, 10);
    box(s, flash ? INK.white : INK.steel, px, py - 9, w - 1, 8);
    box(s, flash ? INK.white : '#dfe6ee', px, py - 9, w - 1, 1);
    // 이음매와 못
    if (i % 8 === 4) box(s, '#3c444d', px, py - 7, 1, 6);
    if (i % 8 === 0) box(s, '#dfe6ee', px + 1, py - 5, 1, 1);
  }
}
