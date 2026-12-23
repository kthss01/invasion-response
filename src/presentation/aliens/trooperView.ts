// 강습체 덧그림 (03 3.6.4): 손을 떠나 착탄 원까지 포물선으로 나는 투척탄, 포효 시작에 몸 둘레로 퍼지는 붉은 원 둘과 이어지는 소리 결.
// 투척은 grenadeThrown 이벤트, 포효는 Enemy.assault.roarLeft 를 읽기만 한다.
import { PIXEL } from '../../content/visuals';
import type { RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';

const P = PIXEL.wuPerPx;
/** 던진 손의 높이와 가장 높이 뜨는 정도 (월드 단위) */
const LOB = { hand: 30, rise: 70 };
/** 포효 시작의 원 (03 3.5 B3): 0.6초 동안 둘이 잇따라 퍼진다. from·to = 판정 반지름 배수 */
const ROAR = { time: 0.6, lag: 0.3, from: 1.2, to: 3.4 };
const snap = (v: number): number => Math.round(v / P) * P;

/** 투척탄의 높이. k = 0 손, 1 땅 */
export const lobHeight = (k: number): number => LOB.hand * (1 - k) + LOB.rise * 4 * k * (1 - k);

/** 포효를 시작한 뒤 지난 시간에 보이는 원의 진행도(0~1) 목록 */
export function roarRings(since: number): number[] {
  if (since < 0 || since >= ROAR.time) return [];
  const k = since / ROAR.time;
  return [k / (1 - ROAR.lag), (k - ROAR.lag) / (1 - ROAR.lag)].filter((v) => v >= 0 && v < 1);
}

export class TrooperView {
  private lobs: { x: number; y: number; tx: number; ty: number; t0: number }[] = [];

  reset(): void {
    this.lobs.length = 0;
  }

  noteThrow(x: number, y: number, tx: number, ty: number): void {
    this.lobs.push({ x, y, tx, ty, t0: -1 }); // 시작 시각은 다음에 그릴 때 정한다
  }

  /** 몸 위에 그린다 (카메라 변환이 걸린 상태) */
  draw(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
    for (const e of state.enemies) {
      const left = e.assault?.roarLeft ?? 0;
      if (left <= 0 || !e.alive) continue;
      const rings = roarRings(state.balance.trooper.roarTime - left);
      for (const k of rings) {
        const r = e.radius * (ROAR.from + (ROAR.to - ROAR.from) * k);
        ctx.fillStyle = `rgba(255, 58, 74, ${1 - k * 0.7})`;
        const n = Math.round((Math.PI * 2 * r) / (P * 2));
        for (let i = 0; i < n; i++) ctx.fillRect(snap(e.x + Math.cos((i / n) * Math.PI * 2) * r), snap(e.y + Math.sin((i / n) * Math.PI * 2) * r), P * 2, P * 2);
      }
      if (rings.length > 0) continue;
      // 원이 걷힌 뒤에는 머리에서 양옆으로 퍼지는 끊긴 호. 끝나기 직전에는 옅어진다
      const v = visualSettings().reduceMotion ? 0.5 : (time * 1.6 + e.id * 0.31) % 1;
      ctx.fillStyle = `rgba(255, 72, 88, ${0.85 * (1 - v) * Math.min(1, left * 2)})`;
      const r = e.radius * (1.3 + v * 1.1);
      for (const side of [0, Math.PI]) {
        for (let i = -4; i <= 4; i++) {
          const a = side + i * 0.17;
          ctx.fillRect(snap(e.x + Math.cos(a) * r), snap(e.y - e.radius + Math.sin(a) * r), P * 2, P * 2);
        }
      }
    }
    if (this.lobs.length === 0) return;
    const fuse = state.balance.trooper.fuse;
    for (const l of this.lobs) if (l.t0 < 0) l.t0 = time;
    this.lobs = this.lobs.filter((l) => time >= l.t0 && time - l.t0 < fuse);
    for (const l of this.lobs) {
      const k = (time - l.t0) / fuse;
      const x = l.x + (l.tx - l.x) * k;
      const y = l.y + (l.ty - l.y) * k;
      const h = lobHeight(k);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(snap(x) - P * 2, snap(y), P * 5, P * 2);
      // 뒤에 남는 짧은 꼬리
      for (let i = 3; i >= 1; i--) {
        const q = k - i * 0.03;
        if (q < 0) continue;
        ctx.fillStyle = `rgba(143, 255, 106, ${0.55 - i * 0.13})`;
        ctx.fillRect(snap(l.x + (l.tx - l.x) * q) - P, snap(l.y + (l.ty - l.y) * q - lobHeight(q)) - P, P * 2, P * 2);
      }
      const gx = snap(x);
      const gy = snap(y - h);
      ctx.fillStyle = '#07070c';
      ctx.fillRect(gx - P * 3, gy - P * 2, P * 7, P * 5);
      ctx.fillRect(gx - P * 2, gy - P * 3, P * 5, P * 7);
      ctx.fillStyle = '#40454f';
      ctx.fillRect(gx - P * 2, gy - P * 2, P * 5, P * 5);
      ctx.fillStyle = Math.floor(k * 12) % 2 ? '#ffffff' : '#8fff6a';
      ctx.fillRect(gx - P, gy - P, P * 3, P * 3);
    }
  }
}
