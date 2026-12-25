// 감응병 능력 효과 (18 문서 6절) [잠정]. 색은 보라, 모양은 끊기지 않은 각진 도형(마름모·육각·팔각), 그리고 "떠 있는 것"이다.
//   적 통제체의 정신 교란: 자홍(#e070ff), 끊긴 점이 도는 둥근 고리
//   전기의 푸른 줄기와 충격파의 흰 둥근 고리: 둥글거나 지그재그 → 감응은 곧은 변과 꼭짓점만 쓴다
// 새 그라데이션은 쓰지 않는다: 돔은 한 번 구운 그림, 나머지는 단색 사각형과 획이다.
import { PIXEL } from '../../content/visuals';
import { isCrowd } from '../../simulation/psiCrowd';
import type { Enemy, RunState, Soldier } from '../../simulation/state';
import { drawLabel } from '../fx/bake';
import { zigzag, type FxKit } from '../fx/kit';
import { visualSettings } from '../visualSettings';
import { PSI_LIFT_HEIGHT, enemyPsiOf, isPsi, liftsOf, psiLevelOf, psiLiftOf, steadyOf, wardsOf, type EnhancedEvent, type LiftState, type WardState } from './sources';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;
type Ctx = CanvasRenderingContext2D;

export const PSI_INK = { deep: '#3a2f8f', main: '#8f7bff', core: '#e9e5ff', dark: '#0b0a1a', pale: '#c9bfff' } as const;
const RGB = '143, 123, 255';
/** 공포 = 짙은 남보라. 편을 바꾼 적의 아군 표시는 파랑(--c-ally) */
const DREAD = '#5a46d8';
const ALLY = '#5aa8ff';

const rnd = (n: number): number => {
  const v = Math.sin(n * 57.3 + 4.1) * 1743.21;
  return v - Math.floor(v);
};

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

export interface Shot { kind: string; x: number; y: number; tx: number; ty: number; radius: number; t0: number; life: number; burst?: boolean; crowd?: boolean }
const LIFE: Readonly<Record<string, number>> = { psi_rupture: 0.6, psi_courage: 0.75, psi_dread: 0.7, psi_dominate: 0.7, psi_ward: 0.5, psi_rift: 1.5 };

interface Timed { t0: number }
interface Spot extends Timed { x: number; y: number }
interface Thread extends Timed { x: number; y: number; tx: number; ty: number }
interface Ripple extends Timed { x: number; y: number; angle: number }
interface Wave extends Timed { x: number; y: number; r: number }

function age(it: Timed, time: number): number {
  if (it.t0 < 0) it.t0 = time;
  return time - it.t0;
}
/** 수명이 남은 것만 남기고 하나씩 그린다 */
function each<T extends Timed>(list: T[], time: number, life: number, draw: (it: T, k: number) => void): void {
  let w = 0;
  for (const it of list) {
    const k = age(it, time) / life;
    if (k < 0 || k >= 1) continue;
    list[w++] = it;
    draw(it, k);
  }
  list.length = w;
}

export class PsiFx {
  private shots: Shot[] = [];
  private shouts: Spot[] = [];
  private hits: Spot[] = [];
  /** 내리꽂힌 자리, 그 무리를 감싸는 큰 고리 */
  private impacts: Spot[] = [];
  private quakes: Wave[] = [];
  /** 공포가 옮는 실, 지배가 풀려 끊어지는 실 */
  private threads: Thread[] = [];
  private snaps: Thread[] = [];
  /** 돔이 무리를 밀어낸 자리, 용기의 파동이 밀어낸 물결 */
  private ripples: Ripple[] = [];
  private pushes: Wave[] = [];
  private casts = new Map<number, number>();
  /** 지배된 적 id → 실이 이어진 감응병의 자리 (풀릴 때 끊어지는 실을 그린다) */
  private bonds = new Map<number, { x: number; y: number }>();
  /** 이번 프레임에 편을 바꾼 채 보이는 적 (실을 이을 때만 쓴다) */
  private held: Enemy[] = [];

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.shots.length = this.shouts.length = this.hits.length = this.impacts.length = this.quakes.length = this.threads.length = this.snaps.length = this.ripples.length = this.pushes.length = 0;
    this.casts.clear();
    this.bonds.clear();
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
        const crowd = ev.abilityId === 'psi_rupture' && ev.ids !== undefined;
        if (this.shots.length < 12) this.shots.push({ kind: ev.abilityId, x: ev.x, y: ev.y, tx: ev.tx, ty: ev.ty, radius: ev.radius, t0: -1, life: LIFE[ev.abilityId] ?? 0.6, crowd });
        if (ev.abilityId === 'psi_rupture' && !crowd) {
          // 옛 규칙(뱀서 전환이 꺼진 런): 강한 적 하나가 바로 터진다
          kit.later(0.14, () => {
            kit.flash(ev.tx, ev.ty, 14, 0.08, PSI_INK.core);
            kit.burst(ev.tx, ev.ty, { n: 14, colors: [PSI_INK.core, PSI_INK.main, PSI_INK.deep], speed: [110, 260], life: [0.2, 0.42], size: [4, 2], streak: 1, important: true });
          });
        }
        break;
      }
      case 'psiSlam': {
        // 떠 있던 무리가 내리꽂혔다: 자리마다 각진 충격, 무리 전체에 한 번의 큰 고리
        for (let i = 0; i + 1 < ev.points.length && this.impacts.length < 40; i += 2) {
          const [x, y] = [ev.points[i], ev.points[i + 1]];
          this.impacts.push({ x, y, t0: -1 });
          if (i < 16) kit.burst(x, y + 6, { n: 4, colors: [PSI_INK.core, PSI_INK.main, PSI_INK.deep], speed: [70, 190], life: [0.18, 0.36], size: [4, 2], hop: 60 });
        }
        if (this.quakes.length < 4) this.quakes.push({ x: ev.x, y: ev.y, r: ev.radius, t0: -1 });
        kit.flash(ev.x, ev.y, 30, 0.08, PSI_INK.core);
        kit.shake = Math.max(kit.shake, 0.18);
        break;
      }
      case 'psiFearSpread':
        if (this.threads.length < 16) this.threads.push({ x: ev.x, y: ev.y, tx: ev.tx, ty: ev.ty, t0: -1 });
        break;
      case 'psiWardPush':
        for (let i = 0; i + 1 < ev.points.length && i < 12 && this.ripples.length < 24; i += 2) {
          const a = Math.atan2(ev.points[i + 1] - ev.y, ev.points[i] - ev.x);
          this.ripples.push({ x: ev.x + Math.cos(a) * ev.radius, y: ev.y + Math.sin(a) * ev.radius, angle: a, t0: -1 });
        }
        break;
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
        if (this.pushes.length < 8) this.pushes.push({ x: ev.x, y: ev.y, r: ev.radius ?? 34, t0: -1 });
        break;
      case 'psiEnded': {
        kit.burst(ev.x, ev.y - 10, { n: 5, colors: [ev.kind === 'fear' ? DREAD : PSI_INK.main, PSI_INK.core], speed: [30, 80], life: [0.2, 0.35] });
        const bond = this.bonds.get(ev.id);
        if (ev.kind === 'dominate' && bond) {
          this.bonds.delete(ev.id);
          if (this.snaps.length < 10) this.snaps.push({ x: ev.x, y: ev.y - 10, tx: bond.x, ty: bond.y, t0: -1 });
        }
        break;
      }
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

  /** 바닥: 감응병의 발밑 고리, 띄운 자리의 고리, 방어 구역의 테, 지배된 적의 발밑 표시 */
  drawGround(ctx: Ctx, state: RunState, time: number, inView: InView): void {
    const still = visualSettings().reduceMotion;
    for (const l of liftsOf(state) ?? []) if (inView(l.x, l.y, l.radius)) liftGround(ctx, l, still ? 0 : time);
    each(this.quakes, time, 0.4, (q, k) => {
      // 내리꽂힌 무리 둘레로 퍼지는 팔각 (둥근 폭발 고리와 다르다)
      ctx.globalAlpha = 1 - k;
      const r = q.r * (0.7 + 0.5 * Math.sqrt(k));
      polygon(ctx, q.x, q.y, r, r * 0.9, 8, Math.PI / 8);
      twice(ctx, k < 0.3 ? PSI_INK.core : PSI_INK.main, PX * (2 - k));
      ctx.globalAlpha = 1;
    });
    for (const w of wardsOf(state) ?? []) if (inView(w.x, w.y, w.radius)) wardGround(ctx, w, time);
    for (const e of state.enemies) {
      const p = enemyPsiOf(e);
      if (!p || p.dominateLeft <= 0 || !e.alive || !inView(e.x, e.y, 30)) continue;
      // 편을 바꾼 적: 발밑의 보라 육각 테 (둥근 보호막·감속 고리와 모양이 다르다)
      polygon(ctx, e.x, e.y + e.radius * 0.6, e.radius + 9, (e.radius + 9) * 0.55, 6, 0);
      twice(ctx, PSI_INK.main, PX * 1.5);
    }
    for (const s of state.squad) {
      if (s.state !== 'active' || !isPsi(s) || !inView(s.x, s.y, 40)) continue;
      casterGround(ctx, s, this.castOf(s.index, time), still ? 0 : time);
    }
  }

  /** 적과 대원 위 */
  drawOver(ctx: Ctx, state: RunState, time: number, inView: InView): void {
    const still = visualSettings().reduceMotion;
    const t = still ? 0 : time;
    for (const e of state.enemies) {
      const p = enemyPsiOf(e);
      if (!p || !e.alive || !inView(e.x, e.y, 60)) continue;
      if (p.liftLeft) lifted(ctx, e, psiLiftOf(e), 1 - p.liftLeft / Math.max(0.1, p.liftMax ?? 1));
      if (p.dominateLeft > 0) this.held.push(e);
      else if (p.fearLeft > 0) afraid(ctx, e, p.fearLeft, t);
    }
    for (const e of this.held) {
      const p = enemyPsiOf(e)!;
      const by = p.by === undefined ? undefined : state.squad[p.by];
      const strong = isElite(e);
      if (by?.state === 'active') {
        // 실: 감응병 → 정예, 정예 → 곁의 무리. 무리마다 감응병까지 그으면 화면을 가로지르는 줄이 여덟이 된다.
        // 정예에서 멀어진 무리는 실 없이 발밑 육각과 눈빛만 남는다
        let [ax, ay] = [by.x, by.y - 16];
        let tied = strong;
        if (!strong) {
          let best = 170 * 170;
          for (const o of this.held) {
            if (!isElite(o) || enemyPsiOf(o)?.by !== p.by) continue;
            const d = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
            if (d < best) [best, ax, ay, tied] = [d, o.x, o.y - o.radius, true];
          }
        }
        if (tied) {
          bond(ctx, ax, ay, e.x, e.y - e.radius, strong, t);
          this.bonds.set(e.id, { x: ax, y: ay });
        } else this.bonds.delete(e.id);
      }
      dominated(ctx, e, p.dominateLeft / Math.max(0.1, p.dominateMax), time);
    }
    this.held.length = 0;
    for (const l of liftsOf(state) ?? []) {
      // 감응병의 치켜든 손에서 띄운 자리 쪽으로 흘러 나가는 마름모 셋 (긴 줄은 화면을 가른다)
      const by = state.squad[l.by];
      if (by?.state !== 'active' || !inView(by.x, by.y, 80)) continue;
      const [hx, hy] = [by.x + (by.faceX >= 0 ? -9 : 9), by.y - 22];
      const [dx, dy] = [l.x - hx, l.y - PSI_LIFT_HEIGHT - hy];
      const d = Math.hypot(dx, dy) || 1;
      const k = 1 - l.left / Math.max(0.1, l.max);
      for (let i = 0; i < 3; i++) {
        const q = still ? (i + 1) / 4 : (k * 2.4 + i / 3) % 1;
        ctx.globalAlpha = 1 - q * 0.8;
        diamond(ctx, hx + (dx / d) * q * 50, hy + (dy / d) * q * 50, i === 0 ? 2 : 1, PSI_INK.core);
      }
      ctx.globalAlpha = 1;
    }
    for (const s of state.squad) {
      if (s.state !== 'active') continue;
      if (steadyOf(s) > 0) steady(ctx, s, steadyOf(s), t);
      if (isPsi(s)) casterOver(ctx, s, this.castOf(s.index, time), t);
    }
    each(this.pushes, time, 0.3, (p, k) => {
      // 용기의 파동이 닿은 적을 민다: 대원 발밑에서 퍼지는 팔각 물결
      ctx.globalAlpha = 1 - k;
      // 대원 발밑에서 닿는 거리(이벤트의 radius)까지 퍼진다
      const r = 14 + Math.sqrt(k) * p.r;
      polygon(ctx, p.x, p.y + 10, r, r * 0.5, 8, Math.PI / 8);
      twice(ctx, PSI_INK.core, PX * (2 - k));
      ctx.globalAlpha = 1;
    });
    for (const w of wardsOf(state) ?? []) if (inView(w.x, w.y, w.radius)) wardDome(ctx, w, time);
    each(this.ripples, time, 0.28, (r, k) => {
      // 돔에 부딪힌 자리: 바깥으로 내민 꺾쇠가 밀려 나간다
      ctx.globalAlpha = 1 - k;
      const out = 2 + k * 12;
      const [c, s] = [Math.cos(r.angle), Math.sin(r.angle)];
      ctx.beginPath();
      ctx.moveTo(r.x + c * out + s * 9, r.y + s * out - c * 9);
      ctx.lineTo(r.x + c * (out + 6), r.y + s * (out + 6));
      ctx.lineTo(r.x + c * out - s * 9, r.y + s * out + c * 9);
      twice(ctx, PSI_INK.core, PX);
      ctx.globalAlpha = 1;
    });
    each(this.hits, time, 0.28, (h, k) => {
      ctx.globalAlpha = 1 - k;
      polygon(ctx, h.x, h.y, 5 + k * 13, 5 + k * 13, 6, Math.PI / 6);
      twice(ctx, PSI_INK.core, PX);
      ctx.globalAlpha = 1;
    });
    each(this.impacts, time, 0.34, (p, k) => {
      // 내리꽂힌 자리: 납작한 마름모가 퍼지고 가운데에서 보라 금이 위로 튄다
      ctx.globalAlpha = 1 - k * k;
      const r = 7 + k * 17;
      polygon(ctx, p.x, p.y + 6, r, r * 0.5, 4, 0);
      twice(ctx, k < 0.35 ? PSI_INK.core : PSI_INK.main, PX * 1.5);
      ctx.fillStyle = PSI_INK.core;
      const h = snap((1 - k) * 16);
      ctx.fillRect(snap(p.x) - PX / 2, snap(p.y + 4) - h, PX, h);
      ctx.globalAlpha = 1;
    });
    each(this.threads, time, 0.34, (th, k) => {
      // 공포가 옆 무리로 옮는 실: 곧은 선 위로 작은 마름모가 건너간다
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      ctx.moveTo(th.x, th.y - 12);
      ctx.lineTo(th.tx, th.ty - 12);
      twice(ctx, DREAD, PX);
      const q = Math.min(1, k * 1.8);
      diamond(ctx, th.x + (th.tx - th.x) * q, th.y - 12 + (th.ty - th.y) * q, 1, PSI_INK.core);
      ctx.globalAlpha = 1;
    });
    each(this.snaps, time, 0.3, (sn, k) => {
      // 지배가 풀렸다: 실이 가운데에서 끊겨 양쪽으로 말려 들어간다
      ctx.globalAlpha = 1 - k;
      const [mx, my] = [(sn.x + sn.tx) / 2, (sn.y + sn.ty) / 2];
      const gap = 0.08 + k * 0.42;
      ctx.beginPath();
      ctx.moveTo(sn.x, sn.y);
      ctx.lineTo(sn.x + (mx - sn.x) * (1 - gap * 2), sn.y + (my - sn.y) * (1 - gap * 2) + k * 10);
      ctx.moveTo(sn.tx, sn.ty);
      ctx.lineTo(sn.tx + (mx - sn.tx) * (1 - gap * 2), sn.ty + (my - sn.ty) * (1 - gap * 2) + k * 10);
      twice(ctx, PSI_INK.pale, PX);
      if (k < 0.4) diamond(ctx, mx, my, 2, PSI_INK.core);
      ctx.globalAlpha = 1;
    });
    let w = 0;
    for (const q of this.shots) {
      if (q.t0 < 0) q.t0 = time;
      if (q.kind === 'psi_rift' && !q.burst && time - q.t0 >= state.balance.psi.rift.delay) {
        q.burst = true;
        this.burstRift(q);
      }
      const k = (time - q.t0) / q.life;
      if (k < 0 || k >= 1) continue;
      this.shots[w++] = q;
      drawShot(ctx, q, k);
    }
    this.shots.length = w;
    if (this.bonds.size > 24) this.bonds.clear();
  }

  /** 글: 강한 적이 버텼다는 말풍선. 분대의 막대와 느낌표보다 나중에 그려 가려지지 않게 한다 */
  drawLabels(ctx: Ctx, time: number): void {
    each(this.shouts, time, 0.9, (q, k) => shout(ctx, q.x, q.y - 34 - k * 6, k));
  }
}

/** 지배의 중심이 되는 강한 적인가 (규칙과 같은 기준: 무리가 아닌 적) */
const isElite = (e: Enemy): boolean => !isCrowd(e);

/** 감응병의 발밑: 각진 보라 육각 고리. 능력을 쓰는 동안 밝게 번쩍이며 벌어진다. 뒤쪽 마름모는 몸보다 먼저 그린다 */
function casterGround(ctx: Ctx, s: Soldier, cast: number | null, time: number): void {
  const y = s.y + s.radius * 0.7;
  const grow = cast === null ? 0 : Math.sin(Math.min(1, cast * 1.6) * Math.PI) * 6;
  const rx = s.radius + 10 + grow;
  polygon(ctx, s.x, y, rx, rx * 0.5, 6, 0);
  twice(ctx, cast !== null && cast < 0.5 ? PSI_INK.core : PSI_INK.main, PX * 1.5);
  orbit(ctx, s, time, false);
}

/** 단계 수만큼의 마름모가 고리를 따라 떠서 돈다. front = 몸 앞쪽에 오는 것 */
function orbit(ctx: Ctx, s: Soldier, time: number, front: boolean): void {
  const n = Math.max(1, Math.min(3, psiLevelOf(s)));
  const rx = s.radius + 12;
  for (let i = 0; i < n; i++) {
    const a = time * 1.1 + s.index + (i / n) * Math.PI * 2;
    if (Math.sin(a) > 0 !== front) continue;
    const bob = Math.sin(time * 2.4 + i * 2.1) > 0 ? PX : 0;
    const x = s.x + Math.cos(a) * rx;
    const y = s.y + s.radius * 0.7 + Math.sin(a) * rx * 0.5 - 8 - bob;
    diamond(ctx, x, y, 2, PSI_INK.main);
    ctx.fillStyle = PSI_INK.core;
    ctx.fillRect(snap(x), snap(y) - PX, PX, PX * 2);
  }
}

/** 감응병의 몸 위: 앞쪽 마름모와 손끝의 빛. 쓰는 동안에는 치켜든 손의 큰 빛과 머리 둘레의 닫힌 육각 */
function casterOver(ctx: Ctx, s: Soldier, k: number | null, time: number): void {
  orbit(ctx, s, time, true);
  const side = s.faceX >= 0 ? 1 : -1;
  if (k === null) {
    // 손끝의 빛: 총을 쥔 손 곁에서 깜박이는 작은 마름모
    if (Math.floor(time * 3 + s.index) % 4 !== 0) {
      const x = snap(s.x + side * 9);
      const y = snap(s.y + 5);
      ctx.fillStyle = PSI_INK.main;
      ctx.fillRect(x - PX, y, PX * 3, PX);
      ctx.fillRect(x, y - PX, PX, PX * 3);
      ctx.fillStyle = PSI_INK.core;
      ctx.fillRect(x, y, PX, PX);
    }
    return;
  }
  const grow = Math.min(1, k * 4) * (k > 0.7 ? (1 - k) / 0.3 : 1);
  ctx.globalAlpha = grow;
  polygon(ctx, s.x, s.y - 13, 17 + k * 4, 13 + k * 3, 6, k * 1.2);
  twice(ctx, PSI_INK.main, PX);
  diamond(ctx, s.x - side * 9, s.y - 22, 4, PSI_INK.main);
  diamond(ctx, s.x - side * 9, s.y - 22, 2, PSI_INK.core);
  ctx.globalAlpha = 1;
}

/** 띄운 자리의 바닥: 무리를 감싸는 팔각과 꼭짓점의 마름모, 위로 떠오르는 부스러기 */
function liftGround(ctx: Ctx, l: LiftState, time: number): void {
  const k = 1 - l.left / Math.max(0.1, l.max);
  ctx.globalAlpha = Math.min(1, k * 6);
  const r = l.radius + 10;
  // 넓은 자리이므로 테는 가늘게: 뜬 몸과 그 밑의 마름모가 주인공이다
  polygon(ctx, l.x, l.y + 6, r, r * 0.9, 8, Math.PI / 8);
  ctx.strokeStyle = PSI_INK.main;
  ctx.lineWidth = PX;
  ctx.stroke();
  polygon(ctx, l.x, l.y + 6, r * 0.82, r * 0.74, 8, Math.PI / 8 + time * 0.8);
  ctx.strokeStyle = PSI_INK.deep;
  ctx.lineWidth = PX / 2;
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
    diamond(ctx, l.x + Math.cos(a) * r, l.y + 6 + Math.sin(a) * r * 0.9, 1, PSI_INK.core);
  }
  // 바닥에서 뜯겨 오르는 부스러기
  ctx.fillStyle = PSI_INK.pale;
  for (let i = 0; i < 10; i++) {
    const up = (k * 1.4 + rnd(i * 3.1 + l.x)) % 1;
    const a = rnd(i * 7.7 + l.y) * Math.PI * 2;
    const d = Math.sqrt(rnd(i * 1.9 + l.x)) * l.radius;
    ctx.globalAlpha = (1 - up) * 0.9;
    ctx.fillRect(snap(l.x + Math.cos(a) * d), snap(l.y + Math.sin(a) * d * 0.9 - up * 34), PX, PX * (i % 2 ? 2 : 1));
  }
  ctx.globalAlpha = 1;
}

/** 정신 파열에 뜬 적: 바닥에 남은 자리의 마름모, 거기서 몸까지 팽팽한 실, 머리 위에서 자라는 보라 균열 */
function lifted(ctx: Ctx, e: Enemy, up: number, k: number): void {
  const x = snap(e.x);
  const gy = snap(e.y + e.radius * 0.7);
  const h = snap(up * PSI_LIFT_HEIGHT);
  polygon(ctx, e.x, gy, e.radius + 6, (e.radius + 6) * 0.45, 4, 0);
  twice(ctx, k > 0.8 ? PSI_INK.core : PSI_INK.main, PX);
  if (h > PX * 2) {
    ctx.fillStyle = PSI_INK.pale;
    ctx.fillRect(x - PX / 2, gy - h, PX, h - PX);
  }
  // 균열: 머리에서 아래로 갈라져 내려온다
  const top = snap(e.y - e.radius * 1.5) - h;
  const steps = 1 + Math.floor(Math.min(1, k * 1.6) * 4);
  let ox = 0;
  for (let i = 0; i < steps; i++) {
    const dx = (i % 2 ? 1 : -1) * PX;
    ctx.fillStyle = PSI_INK.dark;
    ctx.fillRect(x + ox - PX, top + i * PX * 2 - PX, PX * 4, PX * 4);
    ctx.fillStyle = i === steps - 1 ? PSI_INK.core : PSI_INK.pale;
    ctx.fillRect(x + ox, top + i * PX * 2, PX, PX * 2);
    ctx.fillRect(x + ox + dx, top + i * PX * 2 + PX, PX, PX);
    ox += dx;
  }
}

/** 지배의 실: 감응병에서 편을 바꾼 적까지. 정예는 굵고 밝게, 무리는 가늘게 */
function bond(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, strong: boolean, time: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  if (strong) twice(ctx, PSI_INK.main, PX);
  else {
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = PSI_INK.main;
    ctx.lineWidth = PX / 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // 실을 따라 적 쪽으로 흐르는 마름모 (누가 누구를 붙들었는지)
  const q = (time * 0.9) % 1;
  if (strong) diamond(ctx, x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, 1, PSI_INK.core);
}

export function drawShot(ctx: Ctx, q: Shot, k: number): void {
  switch (q.kind) {
    case 'psi_rupture': {
      if (q.crowd) {
        // 무리를 띄운다: 자리 위에서 안으로 죄어드는 팔각 (뜬 몸과 실은 상태를 읽어 그린다)
        ctx.globalAlpha = 1 - k;
        const r = (q.radius || 90) * (1.25 - 0.3 * Math.min(1, k * 2.5));
        polygon(ctx, q.tx, q.ty + 6, r, r * 0.9, 8, Math.PI / 8 - k * 0.6);
        twice(ctx, PSI_INK.pale, PX);
        break;
      }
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
      twice(ctx, PSI_INK.pale, PX * 2);
      // 갈매기표는 고리가 벌어진 뒤에 솟는다 (처음부터 그리면 감응병의 몸 위에 뭉친다)
      if (r > 34) for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        chevron(ctx, q.x + Math.cos(a) * r * 0.8, q.y + Math.sin(a) * r * 0.8 - k * 18, 1, PSI_INK.core, 2);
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
        twice(ctx, p === k ? PSI_INK.core : PSI_INK.main, PX * 1.5);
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
  const seed = rnd;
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

/**
 * 지배: 보라로 바뀐 눈. 정예는 몸 둘레의 보라 꺾쇠(윤곽)와 머리 위에 아군의 파란 아래 화살표, 남은 시간 띠를 더한다.
 * 감응병과 잇는 실과 발밑 육각은 PsiFx 가 그린다.
 */
export function dominated(ctx: Ctx, e: Enemy, left: number, time: number): void {
  if (left < 0.25 && Math.floor(time * 8) % 2 === 0) return;
  const x = snap(e.x);
  const r = e.radius;
  // 윤곽: 네 귀의 꺾쇠 (정예만. 무리는 발밑 육각과 눈빛으로 충분하고, 여덟이 겹치면 어수선하다)
  const [x0, x1, y0, y1] = [snap(e.x - r - 4), snap(e.x + r + 4), snap(e.y - r * 1.5), snap(e.y + r * 0.7)];
  if (isElite(e)) for (const [pad, c] of [[1, PSI_INK.dark], [0, PSI_INK.main]] as const) {
    ctx.fillStyle = c;
    const p = pad * PX;
    for (const cx of [x0, x1]) for (const cy of [y0, y1]) {
      ctx.fillRect((cx === x0 ? cx : cx - PX * 3) - p, cy - p, PX * 4 + p * 2, PX + p * 2);
      ctx.fillRect(cx - p, (cy === y0 ? cy : cy - PX * 3) - p, PX + p * 2, PX * 4 + p * 2);
    }
  }
  // 눈: 머리 높이의 보라 두 점
  const ey = snap(e.y - r * 0.72);
  ctx.fillStyle = PSI_INK.dark;
  ctx.fillRect(x - PX * 3, ey - PX, PX * 7, PX * 3);
  ctx.fillStyle = PSI_INK.main;
  ctx.fillRect(x - PX * 2, ey, PX * 2, PX);
  ctx.fillRect(x + PX, ey, PX * 2, PX);
  ctx.fillStyle = PSI_INK.core;
  ctx.fillRect(x - PX, ey, PX, PX);
  ctx.fillRect(x + PX, ey, PX, PX);
  if (!isElite(e)) return;
  const hop = visualSettings().reduceMotion || Math.floor(time * 3) % 2 ? 0 : PX;
  const ay = snap(e.y - r * 1.7 - 16) - hop;
  for (const [pad, c] of [[1, PSI_INK.dark], [0, ALLY]] as const) {
    ctx.fillStyle = c;
    for (let j = 0; j < 5; j++) ctx.fillRect(x - (5 - j - 1 + pad) * PX, ay + (j - pad) * PX, (9 - j * 2 + pad * 2) * PX, PX * (1 + pad * 2));
  }
  ctx.fillStyle = PSI_INK.core;
  ctx.fillRect(x - PX, ay + PX, PX * 3, PX);
  const w = 22;
  ctx.fillStyle = PSI_INK.dark;
  ctx.fillRect(x - w / 2 - PX, ay - PX * 5, w + PX * 2, PX * 3);
  ctx.fillStyle = PSI_INK.main;
  ctx.fillRect(x - w / 2, ay - PX * 4, snap(w * left), PX);
}

/** 공포: 머리 위에 뜬 일그러진 눈. 눈꺼풀이 어긋나 떨리고 눈동자가 좌우로 흔들린다 */
export function afraid(ctx: Ctx, e: Enemy, left: number, time: number): void {
  if (left < 0.6 && Math.floor(time * 8) % 2) return;
  const f = Math.floor(time * 12 + e.id);
  const x = snap(e.x) + (f % 2 ? PX : 0);
  const y = snap(e.y - e.radius * 1.5 - 10);
  // 어긋난 마름모꼴 눈: 윗줄과 아랫줄이 한 칸씩 밀려 있다
  const rows: readonly (readonly [number, number, number])[] = [[-1, -2, 3], [-3, -1, 7], [-4, 0, 9], [-2, 1, 7], [0, 2, 3]];
  ctx.fillStyle = PSI_INK.dark;
  for (const [x0, dy, w] of rows) ctx.fillRect(x + (x0 - 1) * PX, y + (dy - 1) * PX, (w + 2) * PX, PX * 3);
  ctx.fillStyle = '#a99bff';
  for (const [x0, dy, w] of rows) ctx.fillRect(x + x0 * PX, y + dy * PX, w * PX, PX);
  // 눈동자
  const look = ((f >> 1) % 3) - 1;
  ctx.fillStyle = PSI_INK.dark;
  ctx.fillRect(x + (look - 1) * PX, y - PX, PX * 3, PX * 3);
  ctx.fillStyle = PSI_INK.core;
  ctx.fillRect(x + look * PX, y, PX, PX);
}

/** 용기: 발밑의 단단한 두 겹 팔각 고리와 옆에서 오르는 작은 갈매기표 */
export function steady(ctx: Ctx, s: Pick<Soldier, 'x' | 'y' | 'radius' | 'index'>, left: number, time: number): void {
  if (left < 1 && Math.floor(time * 6) % 2) return;
  const y = s.y + s.radius * 0.7;
  polygon(ctx, s.x, y, s.radius + 9, (s.radius + 9) * 0.5, 8, Math.PI / 8);
  twice(ctx, PSI_INK.pale, PX * 1.5);
  polygon(ctx, s.x, y, s.radius + 4, (s.radius + 4) * 0.5, 8, Math.PI / 8);
  ctx.strokeStyle = PSI_INK.core;
  ctx.lineWidth = PX / 2;
  ctx.stroke();
  const k = (time * 0.9 + s.index * 0.3) % 1;
  ctx.globalAlpha = 1 - k;
  chevron(ctx, s.x + s.radius + 9, s.y - k * 16, 1, PSI_INK.core, 2);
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

/** 바닥: 각진 열두각 테 두 겹과, 남은 힘만큼 밝은 열두 개의 받침 마름모 */
export function wardGround(ctx: Ctx, w: WardState, time: number): void {
  ctx.globalAlpha = wardAlpha(w, time);
  polygon(ctx, w.x, w.y, w.radius, w.radius, 12, -Math.PI / 2);
  twice(ctx, PSI_INK.main, PX);
  polygon(ctx, w.x, w.y, w.radius * 0.9, w.radius * 0.9, 12, -Math.PI / 2 + Math.PI / 12);
  ctx.strokeStyle = PSI_INK.deep;
  ctx.lineWidth = PX;
  ctx.stroke();
  const on = Math.ceil(12 * Math.max(0, w.strength / Math.max(1, w.strengthMax)));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    diamond(ctx, w.x + Math.cos(a) * w.radius, w.y + Math.sin(a) * w.radius, 2, i < on ? PSI_INK.core : PSI_INK.deep);
  }
  ctx.globalAlpha = 1;
}

/** 낮은 돔과, 내구가 닳을수록 테에서 안으로 번지는 금 (최대 일곱 줄) */
export function wardDome(ctx: Ctx, w: WardState, time: number): void {
  const c = domeOf(w.radius);
  if (!c) return;
  ctx.globalAlpha = wardAlpha(w, time);
  const size = w.radius * 2 + PX * 2;
  ctx.drawImage(c, w.x - size / 2, w.y - size / 2, size, size);
  const worn = 1 - Math.max(0, w.strength / Math.max(1, w.strengthMax));
  const n = Math.floor(worn * 7.99);
  if (n > 0) {
    ctx.globalAlpha = Math.min(1, ctx.globalAlpha + 0.25);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      // 금이 난 자리는 돔마다 정해져 있다 (프레임마다 바뀌지 않는다)
      let a = rnd(i * 5.1 + w.x * 0.01 + w.y * 0.013) * Math.PI * 2;
      let d = w.radius - PX;
      let [x, y] = [w.x + Math.cos(a) * d, w.y + Math.sin(a) * d];
      ctx.moveTo(x, y);
      const steps = 3 + (i % 3);
      for (let j = 0; j < steps; j++) {
        a += (rnd(i * 9.3 + j * 2.7) - 0.5) * 0.5;
        d -= w.radius * (0.1 + worn * 0.08);
        [x, y] = [w.x + Math.cos(a) * d, w.y + Math.sin(a) * d];
        ctx.lineTo(x, y);
      }
    }
    twice(ctx, PSI_INK.core, PX / 2);
  }
  ctx.globalAlpha = 1;
}

/** 강한 적이 버팀: 머리 위의 "저항!" (한 번 구운 글자) */
function shout(ctx: Ctx, x: number, y: number, k: number): void {
  ctx.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1;
  drawLabel(ctx, '저항!', snap(x), snap(y), 13, PSI_INK.pale);
  ctx.globalAlpha = 1;
}
