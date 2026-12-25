// 표시 전용 연기 자국: 다친 요격기와 모선이 흘리는 연기, 추락 연출이 뿌리는 파편·불꽃.
// 개수 상한이 있고 게임 RNG 를 쓰지 않는다.
import type { AirArt, DebrisKind } from './airSprites';

interface Puff {
  kind: 'smoke' | 'dark' | 'fire' | DebrisKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  seed: number;
}

/** 공중 폭파 때 조각 열 개 안팎이 저마다 연기 꼬리를 끌어도 모자라지 않을 만큼 */
const MAX_PUFFS = 240;

export class AirTrails {
  private puffs: Puff[] = [];
  private carry = new Map<string, number>();

  get count(): number {
    return this.puffs.length;
  }

  add(kind: Puff['kind'], x: number, y: number, vx: number, vy: number, life: number): void {
    if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
    this.puffs.push({ kind, x, y, vx, vy, life, max: life, seed: Math.random() * 1000 });
  }

  /** key 가 초당 rate 개씩 연기를 흘린다 */
  emit(key: string, rate: number, dt: number, kind: 'smoke' | 'dark' | 'fire', x: number, y: number, spread: number): void {
    let n = (this.carry.get(key) ?? 0) + rate * dt;
    for (; n >= 1; n--) this.add(kind, x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, (Math.random() - 0.5) * 24, 46 + Math.random() * 30, 0.7 + Math.random() * 0.5);
    this.carry.set(key, n);
  }

  /** 파편을 사방으로 뿌린다 */
  scatter(kind: DebrisKind, x: number, y: number, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.add(kind, x, y, Math.cos(a) * v, Math.sin(a) * v + 30, 0.6 + Math.random() * 0.6);
    }
  }

  update(dt: number): void {
    for (const p of this.puffs) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.puffs = this.puffs.filter((p) => p.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D, art: AirArt, clock: number): void {
    for (const p of this.puffs) {
      const k = 1 - p.life / p.max;
      if (p.kind === 'smoke' || p.kind === 'dark') {
        ctx.globalAlpha = 0.75 * (1 - k * 0.7);
        art.smoke(ctx, p.x, p.y, k, p.seed, p.kind === 'dark');
      } else if (p.kind === 'fire') {
        ctx.globalAlpha = 1;
        art.fire(ctx, p.x, p.y, clock, p.seed);
      } else {
        ctx.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1;
        art.debris(ctx, p.kind, p.seed, p.seed + (p.max - p.life) * 2.2, p.x, p.y);
      }
    }
    ctx.globalAlpha = 1;
  }
}
