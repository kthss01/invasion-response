// 픽셀 입자 풀. 미리 만든 객체를 재사용하고, 상한을 넘으면 새 입자를 버린다(중요한 입자는 오래된 자리를 덮어쓴다).
import { PIXEL } from '../../content/visuals';
import { fxRand } from './rand';

const PX = PIXEL.wuPerPx;

/** ground = 적 아래(탄피·파편이 떨어진 자리), air = 적 위 */
export type ParticleLayer = 'ground' | 'air';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 바닥에서 뜬 높이와 수직 속도 (탄피·파편 포물선). gravity 가 0 이면 쓰지 않는다 */
  z: number;
  vz: number;
  gravity: number;
  drag: number;
  life: number;
  max: number;
  size: number;
  color: string;
  /** 진행 방향으로 늘어나는 불꽃 줄기 (픽셀 조각 수) */
  streak: number;
  layer: ParticleLayer;
}

export interface ParticleInit {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  z?: number;
  vz?: number;
  gravity?: number;
  drag?: number;
  life: number;
  size?: number;
  color: string;
  streak?: number;
  layer?: ParticleLayer;
}

export class ParticlePool {
  private readonly items: Particle[] = [];
  private n = 0;

  constructor(readonly capacity: number) {
    for (let i = 0; i < capacity; i++) {
      this.items.push({ x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, gravity: 0, drag: 0, life: 0, max: 1, size: PX, color: '#fff', streak: 0, layer: 'air' });
    }
  }

  get count(): number {
    return this.n;
  }

  /** 상한(limit)까지 채워지면 버린다. important 면 아무 자리나 덮어쓴다 */
  spawn(p: ParticleInit, limit = this.capacity, important = false): boolean {
    const max = Math.min(limit, this.capacity);
    let it: Particle;
    if (this.n < max) it = this.items[this.n++];
    else if (important && this.n > 0) it = this.items[Math.floor(fxRand() * this.n)];
    else return false;
    it.x = p.x;
    it.y = p.y;
    it.vx = p.vx ?? 0;
    it.vy = p.vy ?? 0;
    it.z = p.z ?? 0;
    it.vz = p.vz ?? 0;
    it.gravity = p.gravity ?? 0;
    it.drag = p.drag ?? 0;
    it.life = it.max = p.life;
    it.size = p.size ?? PX;
    it.color = p.color;
    it.streak = p.streak ?? 0;
    it.layer = p.layer ?? 'air';
    return true;
  }

  update(dt: number): void {
    for (let i = 0; i < this.n; ) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        // 마지막 입자와 자리를 바꿔 빈칸 없이 유지한다
        const last = this.items[--this.n];
        this.items[this.n] = p;
        this.items[i] = last;
        continue;
      }
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k;
      p.vy *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity > 0) {
        p.vz -= p.gravity * dt;
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0;
          if (p.vz < -40) {
            // 한 번 튀고 멈춘다
            p.vz *= -0.35;
            p.vx *= 0.45;
            p.vy *= 0.45;
          } else {
            p.vz = p.vx = p.vy = 0;
          }
        }
      }
      i++;
    }
  }

  clear(): void {
    this.n = 0;
  }

  draw(ctx: CanvasRenderingContext2D, layer: ParticleLayer): void {
    let color = '';
    let alpha = -1;
    for (let i = 0; i < this.n; i++) {
      const p = this.items[i];
      if (p.layer !== layer) continue;
      // 투명도는 4단계로 나눠 상태 변경을 줄인다
      const a = Math.min(1, Math.ceil((p.life / p.max) * 2.4 * 4) / 4);
      if (a !== alpha) ctx.globalAlpha = alpha = a;
      if (p.color !== color) ctx.fillStyle = color = p.color;
      const x = Math.round((p.x - p.size / 2) / PX) * PX;
      const y = Math.round((p.y - p.z - p.size / 2) / PX) * PX;
      ctx.fillRect(x, y, p.size, p.size);
      if (p.streak > 0) {
        const sp = Math.hypot(p.vx, p.vy) || 1;
        for (let k = 1; k <= p.streak; k++) {
          ctx.fillRect(Math.round((x - (p.vx / sp) * PX * k) / PX) * PX, Math.round((y - (p.vy / sp) * PX * k) / PX) * PX, PX, PX);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}
