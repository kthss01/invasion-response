// 감응병 능력 효과. 적 통제체의 정신 교란과 색·모양으로 구별한다.
//   적: 자홍(#e070ff), 끊긴 점이 도는 둥근 고리
//   아군: 청보라(#8f7bff)와 흰 심, 끊기지 않은 각진 도형(마름모·육각)
// 새 그라데이션은 쓰지 않는다: 돔은 한 번 구운 그림, 나머지는 단색 사각형과 획이다.
import { psiCastText } from '../../content/psi';
import { PIXEL } from '../../content/visuals';
import type { Enemy, RunState, Soldier } from '../../simulation/state';
import { zigzag, type FxKit } from '../fx/kit';
import { visualSettings } from '../visualSettings';
import { enemyPsiOf, isPsi, steadyOf, wardsOf, type EnhancedEvent, type WardState } from './sources';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;
type Ctx = CanvasRenderingContext2D;

export const PSI_INK = { deep: '#3a2f8f', main: '#8f7bff', core: '#e9e5ff', dark: '#0b0a1a' } as const;
const RGB = '143, 123, 255';
/** 용기 = 청보라 + 하늘빛 흰색, 공포 = 짙은 남보라. 아군 표시는 파랑(--c-ally) */
const DREAD = '#5a46d8';
const ALLY = '#5aa8ff';

/** 각진 고리(변이 sides 개). 꼭짓점부터 이어 그려 끊긴 데가 없다 */
function polygon(ctx: Ctx, x: number, y: number, rx: number, ry: number, sides: number, turn: number): void {
  ctx.beginPath();
  for (let i = 0; i <= sides; i++) {
    const a = turn + (i / sides) * Math.PI * 2;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry);
    else ctx.lineTo(x + Math.cos(a) * rx, y + Math.sin(a) * ry);
  }
}

function twice(ctx: Ctx, color: string, width: number): void {
  ctx.strokeStyle = PSI_INK.dark;
  ctx.lineWidth = width + PX * 2;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** 속이 찬 픽셀 마름모 (검은 테) */
export function diamond(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  x = snap(x);
  y = snap(y);
  for (const [pad, c] of [[1, PSI_INK.dark], [0, color]] as const) {
    ctx.fillStyle = c;
    const n = r + pad;
    for (let j = -n; j <= n; j++) {
      const w = n - Math.abs(j);
      ctx.fillRect(x - w * PX, y + j * PX, (w * 2 + 1) * PX, PX);
    }
  }
}

/** 위(+1)·아래(−1)를 가리키는 갈매기표 */
export function chevron(ctx: Ctx, x: number, y: number, up: number, color: string, half = 3): void {
  x = snap(x);
  y = snap(y);
  for (const [pad, c] of [[1, PSI_INK.dark], [0, color]] as const) {
    ctx.fillStyle = c;
    for (let i = -half; i <= half; i++) ctx.fillRect(x + (i - pad) * PX, y + (Math.abs(i) * up - pad) * PX, PX * (1 + pad * 2), PX * (2 + pad * 2));
  }
}

export interface Shot { kind: string; x: number; y: number; tx: number; ty: number; radius: number; t0: number; life: number; burst?: boolean }
const LIFE: Readonly<Record<string, number>> = { psi_rupture: 0.6, psi_courage: 0.75, psi_dread: 0.7, psi_dominate: 0.7, psi_ward: 0.5, psi_rift: 1.5 };

export class PsiFx {
  private shots: Shot[] = [];
  private shouts: { x: number; y: number; t0: number }[] = [];
  private hits: { x: number; y: number; t0: number }[] = [];
  /** 능력을 쓴 이유 말풍선 (대원마다 하나) */
  private reasons = new Map<number, { text: string; t0: number }>();
  private casts = new Map<number, number>();

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.shots.length = this.shouts.length = this.hits.length = 0;
    this.casts.clear();
    this.reasons.clear();
  }

  /** 능력을 쓴 이유. 분대의 막대와 느낌표보다 나중에 그려 가려지지 않게 한다 */
  drawReasons(ctx: Ctx, state: RunState, time: number): void {
    for (const [i, r] of this.reasons) {
      if (r.t0 < 0) r.t0 = time;
      const s = state.squad[i];
      const k = (time - r.t0) / 1.5;
      if (k < 0 || k >= 1 || s?.state !== 'active') this.reasons.delete(i);
      else shout(ctx, s.x, s.y - s.radius - 40 - k * 5, k, r.text);
    }
  }

  /** 균열이 터지는 순간. 피해와 같은 시뮬레이션 시각에 부른다: 첫 조우의 느린 화면에서도 판정보다 먼저 터지지 않는다 */
  private burstRift(q: Shot): void {
    const { kit } = this;
    kit.flash(q.tx, q.ty, 60, 0.1, PSI_INK.core);
    kit.ring(q.tx, q.ty, q.radius, 0.5, RGB, 14);
    kit.burst(q.tx, q.ty, { n: 40, colors: [PSI_INK.core, PSI_INK.main, DREAD], speed: [200, 520], life: [0.3, 0.7], size: [6, 4, 2], streak: 2, important: true });
    kit.shake = Math.max(kit.shake, 0.3);
    kit.later(0.15, () => kit.ring(q.tx, q.ty, q.radius * 0.8, 0.45, '233, 229, 255', 5));
  }

  note(ev: EnhancedEvent): void {
    const { kit } = this;
    switch (ev.type) {
      case 'psiCast': {
        this.casts.set(ev.index, -1);
        this.reasons.set(ev.index, { text: psiCastText(ev.abilityId, ev.reason), t0: -1 });
        if (this.shots.length < 12) this.shots.push({ kind: ev.abilityId, x: ev.x, y: ev.y, tx: ev.tx, ty: ev.ty, radius: ev.radius, t0: -1, life: LIFE[ev.abilityId] ?? 0.6 });
        if (ev.abilityId === 'psi_rupture') {
          kit.later(0.14, () => {
            kit.flash(ev.tx, ev.ty, 14, 0.08, PSI_INK.core);
            kit.burst(ev.tx, ev.ty, { n: 14, colors: [PSI_INK.core, PSI_INK.main, PSI_INK.deep], speed: [110, 260], life: [0.2, 0.42], size: [4, 2], streak: 1, important: true });
          });
        }
        break;
      }
      case 'psiResisted':
        this.shouts.push({ x: ev.x, y: ev.y, t0: -1 });
        break;
      case 'psiWardBlocked':
        if (this.hits.length < 16) this.hits.push({ x: ev.x, y: ev.y, t0: -1 });
        if (ev.dash) {
          kit.ring(ev.x, ev.y, 34, 0.25, RGB, 7);
          kit.shake = Math.max(kit.shake, 0.08);
        }
        break;
      case 'psiWardEnded':
        if (ev.broken) {
          // 깨짐: 테를 따라 조각이 바깥으로 튄다
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            kit.burst(ev.x + Math.cos(a) * ev.radius, ev.y + Math.sin(a) * ev.radius * 0.9, { n: 2, colors: [PSI_INK.core, PSI_INK.main], speed: [60, 170], life: [0.25, 0.5], size: [4, 3], angle: a, spread: 1 });
          }
        } else kit.ring(ev.x, ev.y, ev.radius, 0.3, RGB, 3);
        break;
      case 'psiAllyStrike':
        // 아군이 된 적의 공격: 파란 줄기로 적 탄과 구별한다
        if (ev.ranged) kit.arc(ev.x, ev.y - 6, ev.tx, ev.ty, 0.12, ALLY);
        kit.burst(ev.tx, ev.ty, { n: 5, colors: [ALLY, PSI_INK.core], speed: [60, 160], life: [0.12, 0.25], angle: Math.atan2(ev.ty - ev.y, ev.tx - ev.x), spread: 1.2 });
        break;
      case 'psiSteadyPush':
        kit.ring(ev.x, ev.y, 34, 0.2, '185, 212, 255', 4);
        break;
      case 'psiEnded':
        kit.burst(ev.x, ev.y - 10, { n: 5, colors: [ev.kind === 'fear' ? DREAD : ALLY, PSI_INK.core], speed: [30, 80], life: [0.2, 0.35] });
        break;
      default:
        break;
    }
  }

  /** 능력을 쓰는 중인가 (0~1 진행, 아니면 null). 대원의 발동 자세에 쓴다 */
  castOf(index: number, time: number): number | null {
    const t0 = this.casts.get(index);
    if (t0 === undefined) return null;
    if (t0 < 0) this.casts.set(index, time);
    const k = (time - (t0 < 0 ? time : t0)) / 0.55;
    if (k >= 0 && k < 1) return k;
    this.casts.delete(index);
    return null;
  }

  /** 바닥: 방어 구역의 테, 퍼지는 파동, 지배된 적의 발밑 표시 */
  drawGround(ctx: Ctx, state: RunState, time: number, inView: InView): void {
    for (const w of wardsOf(state) ?? []) if (inView(w.x, w.y, w.radius)) wardGround(ctx, w, time);
    for (const e of state.enemies) {
      const p = enemyPsiOf(e);
      if (!p || p.dominateLeft <= 0 || !e.alive || !inView(e.x, e.y, 30)) continue;
      // 아군이 된 적: 발밑의 파란 육각 테 (둥근 보호막·감속 고리와 모양이 다르다)
      polygon(ctx, e.x, e.y + e.radius * 0.6, e.radius + 9, (e.radius + 9) * 0.55, 6, 0);
      twice(ctx, ALLY, PX * 1.5);
    }
  }

  /** 적과 대원 위 */
  drawOver(ctx: Ctx, state: RunState, time: number, inView: InView): void {
    const still = visualSettings().reduceMotion;
    for (const e of state.enemies) {
      const p = enemyPsiOf(e);
      if (!p || !e.alive || !inView(e.x, e.y, 40)) continue;
      if (p.dominateLeft > 0) dominated(ctx, e, p.dominateLeft / Math.max(0.1, p.dominateMax), time);
      else if (p.fearLeft > 0) afraid(ctx, e, p.fearLeft, still ? 0 : time);
    }
    for (const s of state.squad) {
      if (s.state !== 'active') continue;
      if (steadyOf(s) > 0) steady(ctx, s, steadyOf(s), still ? 0 : time);
      if (isPsi(s)) this.caster(ctx, s, time, still);
    }
    for (const w of wardsOf(state) ?? []) if (inView(w.x, w.y, w.radius)) wardDome(ctx, w, time);
    this.hits = this.hits.filter((h) => {
      if (h.t0 < 0) h.t0 = time;
      const k = (time - h.t0) / 0.28;
      if (k < 0 || k >= 1) return false;
      ctx.globalAlpha = 1 - k;
      polygon(ctx, h.x, h.y, 5 + k * 13, 5 + k * 13, 6, Math.PI / 6);
      twice(ctx, PSI_INK.core, PX);
      ctx.globalAlpha = 1;
      return true;
    });
    this.shots = this.shots.filter((q) => {
      if (q.t0 < 0) q.t0 = time;
      if (q.kind === 'psi_rift' && !q.burst && time - q.t0 >= state.balance.psi.rift.delay) {
        q.burst = true;
        this.burstRift(q);
      }
      const k = (time - q.t0) / q.life;
      if (k < 0 || k >= 1) return false;
      drawShot(ctx, q, k);
      return true;
    });
    this.shouts = this.shouts.filter((q) => {
      if (q.t0 < 0) q.t0 = time;
      const k = (time - q.t0) / 0.9;
      if (k < 0 || k >= 1) return false;
      shout(ctx, q.x, q.y - 34 - k * 6, k);
      return true;
    });
  }

  /** 감응병: 평소에는 어깨 곁에 뜬 작은 마름모 하나, 쓰는 동안에는 치켜든 손의 빛과 머리 둘레의 닫힌 육각 */
  private caster(ctx: Ctx, s: Soldier, time: number, still: boolean): void {
    const k = this.castOf(s.index, time);
    if (k === null) {
      const a = still ? 0.6 : time * 1.6 + s.index;
      diamond(ctx, s.x + Math.cos(a) * 15, s.y - 14 + Math.sin(a) * 4, 1, PSI_INK.main);
      return;
    }
    const side = s.faceX >= 0 ? -1 : 1;
    const grow = Math.min(1, k * 4) * (k > 0.7 ? (1 - k) / 0.3 : 1);
    ctx.globalAlpha = grow;
    polygon(ctx, s.x, s.y - 13, 17 + k * 4, 13 + k * 3, 6, still ? 0 : k * 1.2);
    twice(ctx, PSI_INK.main, PX);
    diamond(ctx, s.x + side * 9, s.y - 20, 3, PSI_INK.main);
    diamond(ctx, s.x + side * 9, s.y - 20, 1, PSI_INK.core);
    ctx.globalAlpha = 1;
  }
}

export function drawShot(ctx: Ctx, q: Shot, k: number): void {
  switch (q.kind) {
    case 'psi_rupture': {
      // 손에서 뻗는 줄기 → 대상을 죄는 육각 → 터짐
      if (k < 0.45) {
        ctx.globalAlpha = 1 - k / 0.45;
        ctx.beginPath();
        zigzag(ctx, q.x, q.y - 18, q.tx, q.ty, 7);
        twice(ctx, PSI_INK.main, PX * 2);
        ctx.strokeStyle = PSI_INK.core;
        ctx.lineWidth = PX * 0.75;
        ctx.stroke();
      }
      const r = k < 0.3 ? 40 - (k / 0.3) * 26 : 14 + (k - 0.3) * 44;
      ctx.globalAlpha = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.7;
      polygon(ctx, q.tx, q.ty, r, r, 6, k * 1.4);
      twice(ctx, k < 0.3 ? PSI_INK.core : PSI_INK.main, PX * 1.5);
      break;
    }
    case 'psi_courage': {
      // 바깥으로 퍼지는 닫힌 팔각과 위로 솟는 갈매기표
      const r = q.radius * Math.sqrt(k);
      ctx.globalAlpha = 1 - k;
      polygon(ctx, q.x, q.y, r, r, 8, Math.PI / 8);
      twice(ctx, '#b9d4ff', PX * 2);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        chevron(ctx, q.x + Math.cos(a) * r * 0.72, q.y + Math.sin(a) * r * 0.72 - k * 18, 1, '#e2f2ff');
      }
      break;
    }
    case 'psi_dread': {
      // 가시가 바깥으로 돋은 고리: 무리를 밀어낸다
      const r = q.radius * (0.15 + 0.85 * Math.sqrt(k));
      ctx.globalAlpha = 1 - k * k;
      ctx.beginPath();
      const n = 28;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const d = i % 2 ? r : r * 0.86;
        if (i === 0) ctx.moveTo(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d);
        else ctx.lineTo(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d);
      }
      twice(ctx, DREAD, PX * 2);
      ctx.strokeStyle = PSI_INK.core;
      ctx.lineWidth = PX * 0.5;
      ctx.stroke();
      break;
    }
    case 'psi_dominate': {
      ctx.globalAlpha = 1 - k;
      for (const p of [k, k - 0.2]) {
        if (p < 0) continue;
        polygon(ctx, q.tx, q.ty, 46 * (1 - p) + 10, 46 * (1 - p) + 10, 4, p * 1.6);
        twice(ctx, p === k ? PSI_INK.main : ALLY, PX * 1.5);
      }
      break;
    }
    case 'psi_ward': {
      ctx.globalAlpha = 1 - k;
      polygon(ctx, q.tx, q.ty, q.radius * Math.sqrt(k), q.radius * Math.sqrt(k), 12, 0);
      twice(ctx, PSI_INK.core, PX * 1.5);
      break;
    }
    case 'psi_rift':
      rift(ctx, q, k);
      break;
    default:
      break;
  }
  ctx.globalAlpha = 1;
}

/** 균열: 땅에 금이 뻗고(0~0.35) 가운데가 세로로 찢어져 열린 뒤(0.35~) 닫힌다 */
function rift(ctx: Ctx, q: Shot, k: number): void {
  const seed = (i: number): number => {
    const v = Math.sin(i * 57.3 + 4.1) * 1743.21;
    return v - Math.floor(v);
  };
  const reach = Math.min(1, k / 0.35);
  ctx.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    let a = (i / 9) * Math.PI * 2 + seed(i) * 0.4;
    let x = q.tx;
    let y = q.ty;
    ctx.moveTo(x, y);
    for (let j = 0; j < 6; j++) {
      a += (seed(i * 7 + j) - 0.5) * 0.9;
      x += (Math.cos(a) * q.radius * reach) / 6;
      y += (Math.sin(a) * q.radius * reach) / 6;
      ctx.lineTo(x, y);
    }
  }
  twice(ctx, PSI_INK.main, PX * 2);
  ctx.strokeStyle = PSI_INK.core;
  ctx.lineWidth = PX * 0.75;
  ctx.stroke();
  // 찢어진 틈: 위아래로 뾰족한 톱니 렌즈
  const open = k < 0.2 ? 0 : k < 0.4 ? (k - 0.2) / 0.2 : 1 - (k - 0.4) / 0.6;
  if (open <= 0) return;
  const h = Math.min(150, q.radius * 0.6);
  const w = 34 * open;
  for (const [grow, color] of [[6, PSI_INK.main], [3, PSI_INK.core], [0, PSI_INK.dark]] as const) {
    ctx.fillStyle = color;
    for (let j = -h; j <= h; j += PX) {
      const e = 1 - Math.abs(j) / h;
      const half = (w * e + grow) * (0.8 + 0.4 * seed(Math.floor(j / 8) + 300));
      if (e * w + grow > 1) ctx.fillRect(snap(q.tx - half), snap(q.ty - 20 + j), Math.max(PX, snap(half * 2)), PX);
    }
  }
}

/** 지배: 머리 위에 뜬 파란 아래 화살표와 남은 시간만큼 줄어드는 띠 */
export function dominated(ctx: Ctx, e: Enemy, left: number, time: number): void {
  const y = e.y - e.radius * 1.7 - 16;
  const hop = visualSettings().reduceMotion || Math.floor(time * 3) % 2 ? 0 : PX;
  if (left < 0.25 && Math.floor(time * 8) % 2 === 0) return;
  const x = snap(e.x);
  const y0 = snap(y) - hop;
  for (const [pad, c] of [[1, PSI_INK.dark], [0, ALLY]] as const) {
    ctx.fillStyle = c;
    for (let j = 0; j < 5; j++) ctx.fillRect(x - (5 - j - 1 + pad) * PX, y0 + (j - pad) * PX, (9 - j * 2 + pad * 2) * PX, PX * (1 + pad * 2));
  }
  ctx.fillStyle = PSI_INK.core;
  ctx.fillRect(x - PX, y0 + PX, PX * 3, PX);
  const w = 22;
  ctx.fillStyle = PSI_INK.dark;
  ctx.fillRect(x - w / 2 - PX, y0 - PX * 5, w + PX * 2, PX * 3);
  ctx.fillStyle = PSI_INK.main;
  ctx.fillRect(x - w / 2, y0 - PX * 4, snap(w * left), PX);
}

/** 공포: 머리 위 양옆으로 벌어지는 떨림 획과 땀방울 */
export function afraid(ctx: Ctx, e: Enemy, left: number, time: number): void {
  if (left < 0.6 && Math.floor(time * 8) % 2) return;
  const jig = Math.floor(time * 14 + e.id) % 2 ? PX : 0;
  const x = snap(e.x) + jig;
  const y = snap(e.y - e.radius * 1.5 - 8);
  for (const [pad, c] of [[1, PSI_INK.dark], [0, '#a99bff']] as const) {
    ctx.fillStyle = c;
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++) ctx.fillRect(x + s * (3 + j) * PX - pad * PX, y - (j * 2 + pad) * PX, PX * (1 + pad * 2), PX * (2 + pad * 2));
    }
    ctx.fillRect(x - pad * PX, y - (5 + pad) * PX, PX * (1 + pad * 2), PX * (4 + pad * 2));
  }
}

/** 용기: 발밑의 닫힌 팔각 테와 옆에서 오르는 작은 갈매기표 */
export function steady(ctx: Ctx, s: Soldier, left: number, time: number): void {
  if (left < 1 && Math.floor(time * 6) % 2) return;
  polygon(ctx, s.x, s.y + s.radius * 0.7, s.radius + 8, (s.radius + 8) * 0.5, 8, Math.PI / 8);
  ctx.strokeStyle = '#b9d4ff';
  ctx.lineWidth = PX;
  ctx.stroke();
  const k = (time * 0.9 + s.index * 0.3) % 1;
  ctx.globalAlpha = 1 - k;
  chevron(ctx, s.x + s.radius + 8, s.y - k * 16, 1, '#e2f2ff', 2);
  ctx.globalAlpha = 1;
}

// ---------- 방어 구역 ----------
const domes = new Map<number, HTMLCanvasElement>();

/** 돔 한 장 (반지름별로 한 번 굽는다): 옅은 육각 격자, 위로 갈수록 밝은 테, 왼쪽 위 반사 */
function domeOf(radius: number): HTMLCanvasElement | null {
  const r = Math.round(radius / PX / 4) * 4;
  const hit = domes.get(r);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = r * 2 + 2;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(c.width, c.height);
  const [mr, mg, mb] = [143, 123, 255];
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const dx = (x + 0.5 - r - 1) / r;
      const dy = (y + 0.5 - r - 1) / r;
      const d = Math.hypot(dx, dy);
      if (d > 1) continue;
      // 구면처럼 가장자리로 갈수록 촘촘해지는 육각 격자
      const f = d > 0.001 ? Math.asin(d) / d : 1;
      const u = dx * f * r * 0.62;
      const v = dy * f * r * 0.62;
      const q = (v * 2) / 3 / 8;
      const p = (u * 0.57735 - v / 3) / 8;
      const [rq, rp, rs] = [Math.round(q), Math.round(p), Math.round(-p - q)];
      let [cq, cp] = [rq, rp];
      const [eq, ep, es] = [Math.abs(rq - q), Math.abs(rp - p), Math.abs(rs + p + q)];
      if (eq > ep && eq > es) cq = -rp - rs;
      else if (ep > es) cp = -rq - rs;
      const [fq, fp] = [q - cq, p - cp];
      const edge = Math.max(Math.abs(fq - fp), Math.abs(fp * 2 + fq), Math.abs(fq * 2 + fp)) > 0.86;
      let a = 0.05 + d ** 5 * 0.2;
      let white = 0;
      if (edge) a += 0.1 + d * d * 0.16;
      if (d > 1 - 2.2 / r) {
        a = 0.95;
        white = dy < 0 ? 0.55 : 0.15;
      }
      if (Math.hypot(dx + 0.42, dy + 0.5) < 0.16 && (x + y) % 2 === 0) {
        a = 0.4;
        white = 0.8;
      }
      const o = (y * c.width + x) * 4;
      img.data[o] = mr + (255 - mr) * white;
      img.data[o + 1] = mg + (255 - mg) * white;
      img.data[o + 2] = mb + (255 - mb) * white;
      img.data[o + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  if (domes.size > 12) domes.delete(domes.keys().next().value as number);
  domes.set(r, c);
  return c;
}

function wardAlpha(w: WardState, time: number): number {
  const open = Math.min(1, (w.max - w.left) * 4);
  const end = w.left < 1 && Math.floor(time * 8) % 2 ? 0.4 : 1;
  return open * end * (0.55 + 0.45 * Math.max(0, w.strength / Math.max(1, w.strengthMax)));
}

/** 바닥: 남은 힘만큼 이어진 테와 열두 개의 받침 마름모 */
export function wardGround(ctx: Ctx, w: WardState, time: number): void {
  ctx.globalAlpha = wardAlpha(w, time);
  const on = Math.ceil(12 * Math.max(0, w.strength / Math.max(1, w.strengthMax)));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    diamond(ctx, w.x + Math.cos(a) * w.radius, w.y + Math.sin(a) * w.radius, 2, i < on ? PSI_INK.core : PSI_INK.deep);
  }
  ctx.globalAlpha = 1;
}

export function wardDome(ctx: Ctx, w: WardState, time: number): void {
  const c = domeOf(w.radius);
  if (!c) return;
  ctx.globalAlpha = wardAlpha(w, time);
  const size = w.radius * 2 + PX * 2;
  ctx.drawImage(c, w.x - size / 2, w.y - size / 2, size, size);
  ctx.globalAlpha = 1;
}

// 장전 말풍선(reloadShout.ts)과 같은 글꼴
const SHOUT_FONT = "bold 11px 'Pretendard', 'Malgun Gothic', system-ui, sans-serif";
/** 강한 적이 버팀: 대원의 "저항!"과 같은 말풍선, 글자색만 청보라 */
function shout(ctx: Ctx, x: number, y: number, k: number, text = '저항!'): void {
  ctx.save();
  ctx.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1;
  ctx.translate(snap(x), snap(y));
  ctx.font = SHOUT_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000000';
  const w = Math.ceil(ctx.measureText(text).width / 2 / PX) * PX + 4;
  ctx.fillRect(-w - PX, -10, (w + PX) * 2, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-w, -8, w * 2, 16);
  ctx.fillStyle = PSI_INK.deep;
  ctx.fillText(text, 0, 1);
  ctx.restore();
}
