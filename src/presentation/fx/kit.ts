// 이펙트 공용 도구: 입자·섬광·충격파 고리·연기·얼룩·전기 줄기·지연 실행. 모두 상한이 있고 화면 밖이면 만들지 않는다.
import { PIXEL } from '../../content/visuals';
import { drawDisc, drawSplat, SPLAT_VARIANTS } from './bake';
import { ParticlePool, type ParticleInit } from './particles';
import { fxCount, fxRand, fxRange } from './rand';
import { fxLimits, MAX_PARTICLES } from './settings';
import { crowd } from '../shift/crowd';

const PX = PIXEL.wuPerPx;
export const snapPx = (v: number): number => Math.round(v / PX) * PX;

const MAX_RINGS = 28;
const MAX_FLASHES = 40;
const MAX_ARCS = 24;
const MAX_LATER = 64;
const DECAL_LIFE = 7;

interface Timed {
  life: number;
  max: number;
}
interface Flash extends Timed {
  x: number;
  y: number;
  r: number;
  color: string;
}
interface Ring extends Timed {
  x: number;
  y: number;
  r: number;
  rgb: string;
  width: number;
}
interface Smoke extends Timed {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  alpha: number;
}
interface Decal extends Timed {
  x: number;
  y: number;
  r: number;
  color: string;
  variant: number;
  alpha: number;
}
interface Arc extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
}

function tick<T extends Timed>(list: T[], dt: number): void {
  let w = 0;
  for (const it of list) {
    it.life -= dt;
    if (it.life > 0) list[w++] = it;
  }
  list.length = w;
}

export interface BurstOptions {
  n: number;
  colors: readonly string[];
  speed: readonly [number, number];
  life: readonly [number, number];
  size?: readonly number[];
  /** 방향과 퍼짐 (없으면 사방) */
  angle?: number;
  spread?: number;
  drag?: number;
  streak?: number;
  /** 튀어 올랐다 떨어지는 파편 */
  hop?: number;
  layer?: 'ground' | 'air';
  important?: boolean;
}

export class FxKit {
  readonly pool = new ParticlePool(MAX_PARTICLES);
  readonly flashes: Flash[] = [];
  readonly rings: Ring[] = [];
  readonly smokes: Smoke[] = [];
  readonly decals: Decal[] = [];
  readonly arcs: Arc[] = [];
  private readonly queue: { t: number; fn: () => void }[] = [];
  /** 화면 범위 (월드 좌표). 렌더러가 매 프레임 갱신한다 */
  view = { x: 0, y: 0, hw: 680, hh: 400 };
  /** 이번 프레임에 요청된 흔들림 (초) */
  shake = 0;

  visible(x: number, y: number, m = 60): boolean {
    const v = this.view;
    return Math.abs(x - v.x) < v.hw + m && Math.abs(y - v.y) < v.hh + m;
  }

  particle(p: ParticleInit, important = false): void {
    if (this.visible(p.x, p.y)) this.pool.spawn(p, fxLimits().particles, important);
  }

  burst(x: number, y: number, o: BurstOptions): void {
    if (!this.visible(x, y)) return;
    const lim = fxLimits();
    const n = fxCount(o.n, lim.density);
    for (let i = 0; i < n; i++) {
      const a = o.angle === undefined ? fxRand() * Math.PI * 2 : o.angle + (fxRand() - 0.5) * (o.spread ?? 1);
      const v = fxRange(o.speed[0], o.speed[1]);
      this.pool.spawn(
        {
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          life: fxRange(o.life[0], o.life[1]),
          size: o.size ? o.size[i % o.size.length] : PX,
          color: o.colors[i % o.colors.length],
          drag: o.drag ?? 3,
          streak: o.streak,
          layer: o.layer,
          ...(o.hop ? { z: 4, vz: o.hop * fxRange(0.6, 1.2), gravity: 420 } : {}),
        },
        lim.particles,
        o.important,
      );
    }
  }

  flash(x: number, y: number, r: number, life: number, color = '#ffffff'): void {
    if (this.flashes.length < MAX_FLASHES && this.visible(x, y)) this.flashes.push({ x, y, r, life, max: life, color });
  }

  ring(x: number, y: number, r: number, life: number, rgb: string, width = 6): void {
    if (this.rings.length < MAX_RINGS && this.visible(x, y, r)) this.rings.push({ x, y, r, life, max: life, rgb, width });
  }

  smoke(x: number, y: number, r: number, life: number, color: string, alpha = 0.3, vx = 0, vy = -14): void {
    if (this.smokes.length < fxLimits().smoke && this.visible(x, y)) this.smokes.push({ x, y, vx, vy, r, life, max: life, color, alpha });
  }

  decal(x: number, y: number, r: number, color: string, alpha = 0.34, life = DECAL_LIFE): void {
    if (this.decals.length >= fxLimits().decals) this.decals.shift();
    this.decals.push({ x, y, r, color, variant: Math.floor(fxRand() * SPLAT_VARIANTS), alpha, life, max: life });
  }

  arc(x0: number, y0: number, x1: number, y1: number, life: number, color: string): void {
    if (this.arcs.length < MAX_ARCS && this.visible(x0, y0)) this.arcs.push({ x0, y0, x1, y1, life, max: life, color });
  }

  later(t: number, fn: () => void): void {
    if (this.queue.length < MAX_LATER) this.queue.push({ t, fn });
  }

  update(dt: number): void {
    if (this.queue.length > 0) {
      const due: (() => void)[] = [];
      for (let i = this.queue.length - 1; i >= 0; i--) {
        this.queue[i].t -= dt;
        if (this.queue[i].t <= 0) due.push(...this.queue.splice(i, 1).map((q) => q.fn));
      }
      for (const fn of due) fn();
    }
    this.pool.update(dt);
    tick(this.flashes, dt);
    tick(this.rings, dt);
    tick(this.smokes, dt);
    tick(this.decals, dt);
    tick(this.arcs, dt);
    for (const s of this.smokes) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
  }

  clear(): void {
    this.pool.clear();
    this.queue.length = this.flashes.length = this.rings.length = this.smokes.length = this.decals.length = this.arcs.length = 0;
    this.shake = 0;
  }

  /** 바닥층: 얼룩·그을음, 떨어진 탄피·파편 */
  drawGround(ctx: CanvasRenderingContext2D): void {
    for (const d of this.decals) {
      if (!this.visible(d.x, d.y)) continue;
      ctx.globalAlpha = d.alpha * Math.min(1, d.life / 1.5);
      drawSplat(ctx, d.color, d.variant, d.x, d.y, d.r);
    }
    ctx.globalAlpha = 1;
    this.pool.draw(ctx, 'ground');
  }

  /** 적 위: 연기 → 충격파 → 섬광 → 전기 → 입자 */
  drawAir(ctx: CanvasRenderingContext2D): void {
    for (const s of this.smokes) {
      const t = 1 - s.life / s.max;
      ctx.globalAlpha = s.alpha * Math.min(1, t * 6) * (1 - t);
      drawDisc(ctx, s.color, s.x, s.y, s.r * (0.6 + 0.6 * t));
    }
    ctx.globalAlpha = 1;
    // 무리가 수백일 때: 옅은 색 고리는 희끄무레한 적의 몸에 묻힌다. 굵은 고리에는 어두운 받침을 먼저 깔아 읽히게 한다
    const inked = crowd() > 0;
    for (const r of this.rings) {
      const t = 1 - r.life / r.max;
      const rr = r.r * (0.3 + 0.7 * Math.sqrt(t));
      const w = r.width * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rr, 0, Math.PI * 2);
      if (inked && r.width >= 4) {
        ctx.strokeStyle = `rgba(5, 8, 12, ${(0.6 * (1 - t)).toFixed(2)})`;
        ctx.lineWidth = w + 4;
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(${r.rgb}, ${(0.85 * (1 - t)).toFixed(2)})`;
      ctx.lineWidth = w;
      ctx.stroke();
    }
    const bright = fxLimits().flash;
    for (const f of this.flashes) {
      const k = f.life / f.max;
      ctx.globalAlpha = Math.min(1, k * 1.6) * bright;
      drawDisc(ctx, f.color, f.x, f.y, f.r * (0.6 + 0.4 * k));
    }
    ctx.globalAlpha = 1;
    this.drawArcs(ctx);
    this.pool.draw(ctx, 'air');
  }

  private drawArcs(ctx: CanvasRenderingContext2D): void {
    if (this.arcs.length === 0) return;
    for (const a of this.arcs) {
      ctx.globalAlpha = Math.min(1, (a.life / a.max) * 1.8);
      ctx.strokeStyle = a.color;
      ctx.lineWidth = PX;
      ctx.beginPath();
      zigzag(ctx, a.x0, a.y0, a.x1, a.y1, 5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  counts() {
    return { particles: this.pool.count, flashes: this.flashes.length, rings: this.rings.length, smokes: this.smokes.length, decals: this.decals.length, arcs: this.arcs.length };
  }
}

/** 매 프레임 모양이 바뀌는 전기 줄기 (경로에 이어 붙인다) */
export function zigzag(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, amp: number): void {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len;
  const ny = (x1 - x0) / len;
  const n = Math.max(2, Math.min(5, Math.round(len / 9)));
  ctx.moveTo(x0, y0);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const o = (fxRand() - 0.5) * 2 * amp;
    ctx.lineTo(x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o);
  }
  ctx.lineTo(x1, y1);
}
