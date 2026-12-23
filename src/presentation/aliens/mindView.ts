// 정신 교란 표시 (03 3.6.7 통제체): 교란된 대원 머리 둘레의 끊긴 자홍 고리와, 의지로 버틴 대원의 "저항!" 외침.
// 상태를 읽기만 한다. 교란 시간(Soldier.mindLeft)은 enemy-design 이 시뮬레이션에 넣는 필드라 없으면 아무것도 그리지 않는다.
import { PIXEL } from '../../content/visuals';
import type { RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';

const P = PIXEL.wuPerPx;
const RING = { dots: 12, rx: 18, ry: 7, spin: 2.4, colors: ['#e070ff', '#ffd6ff'] };
const SHOUT = { life: 0.9, text: '저항!' };
const snap = (v: number): number => Math.round(v / P) * P;

/** 이 대원에게 남은 교란 시간(초) */
export function mindLeft(s: object): number {
  return (s as { mindLeft?: number }).mindLeft ?? 0;
}

export class MindView {
  private shouts: { index: number; t0: number }[] = [];

  reset(): void {
    this.shouts.length = 0;
  }

  /** 의지 판정에 성공한 대원이 외친다 */
  noteResist(index: number, time: number): void {
    this.shouts = this.shouts.filter((s) => s.index !== index);
    this.shouts.push({ index, t0: time });
  }

  /** 대원 몸 위에 그린다 (카메라 변환이 걸린 상태) */
  draw(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
    const spin = visualSettings().reduceMotion ? 0 : time * RING.spin;
    for (const s of state.squad) {
      const left = mindLeft(s);
      if (left <= 0 || s.state !== 'active') continue;
      const cy = s.y - s.radius - 8; // 투구 둘레
      for (let i = 0; i < RING.dots; i++) {
        if (i % 4 === 3) continue; // 끊긴 자리가 있어 도는 것이 보인다
        if (left < 0.5 && i % 2) continue; // 풀리기 직전에는 성기어진다
        const a = spin + (i / RING.dots) * Math.PI * 2;
        const x = snap(s.x + Math.cos(a) * RING.rx);
        const y = snap(cy + Math.sin(a) * RING.ry);
        ctx.fillStyle = '#07070c';
        ctx.fillRect(x - P, y - P, P * 4, P * 4);
      }
      for (let i = 0; i < RING.dots; i++) {
        if (i % 4 === 3 || (left < 0.5 && i % 2)) continue;
        const a = spin + (i / RING.dots) * Math.PI * 2;
        ctx.fillStyle = RING.colors[i % 4 === 1 ? 1 : 0];
        ctx.fillRect(snap(s.x + Math.cos(a) * RING.rx), snap(cy + Math.sin(a) * RING.ry), P * 2, P * 2);
      }
    }
    if (this.shouts.length === 0) return;
    this.shouts = this.shouts.filter((s) => time >= s.t0 && time - s.t0 < SHOUT.life);
    for (const shout of this.shouts) {
      const s = state.squad[shout.index];
      if (!s || s.state !== 'active') continue;
      const k = (time - shout.t0) / SHOUT.life;
      ctx.save();
      ctx.globalAlpha *= k > 0.75 ? (1 - k) * 4 : 1;
      // 고리 바로 위. 더 높이면 뒤에 선 대원을 가린다
      ctx.translate(snap(s.x), snap(s.y - s.radius - 30 - k * 6));
      ctx.font = "bold 11px 'Cascadia Mono', 'D2Coding', Consolas, monospace"; // "접촉!" 말풍선과 같은 글꼴
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = Math.ceil(ctx.measureText(SHOUT.text).width) + 10;
      ctx.fillStyle = '#000000';
      ctx.fillRect(-w / 2 - 2, -10, w + 4, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2, -8, w, 16);
      ctx.fillStyle = '#8a2fb0';
      ctx.fillText(SHOUT.text, 0, 1);
      ctx.restore();
    }
  }
}
