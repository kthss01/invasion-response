// 장비를 쓴 뒤의 결과 글 (19 문서 6절): 일이 벌어진 자리 위에 짧게 뜬다. 단추 위의 같은 글은 tacticalControls.ts 가 그린다.
// 상태를 읽기만 한다. 시간은 시뮬레이션 시각이라 정지 중에는 멈춘다.
import type { GameEvent, RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import { resultText } from './itemAdvice';

/** 떠 있는 시간(초), 떠오르는 높이(wu), 한꺼번에 보이는 수 [잠정] */
const SHOW = { sec: 1.7, rise: 22, max: 3 } as const;
const FONT = "800 17px 'Cascadia Mono', 'D2Coding', Consolas, monospace";

interface Pop {
  text: string;
  x: number;
  y: number;
  born: number;
  big: boolean;
}

/** 쓴 순간에만 알 수 있는 장비의 글 (한 일이 숫자로 남지 않는 것) */
export function usedText(state: RunState, itemId: string): string {
  const it = state.balance.items;
  if (itemId === 'combat_stim') return `${it.stimInvuln}초 무적`;
  if (itemId === 'reflex_stim') return `${it.hasteSec}초 질주`;
  if (itemId === 'stun_device') return '제압!';
  return '';
}

export class ItemResults {
  private pops: Pop[] = [];

  reset(): void {
    this.pops = [];
  }

  /** 이벤트 → 전장에 띄울 글. 단추에도 쓸 수 있게 (대원, 장비, 글)을 돌려준다 */
  handleEvents(events: readonly GameEvent[], state: RunState): { index: number; itemId: string; text: string }[] {
    const out: { index: number; itemId: string; text: string }[] = [];
    for (const ev of events) {
      if (ev.type !== 'itemResult' && ev.type !== 'itemUsed') continue;
      const text = ev.type === 'itemResult' ? resultText(ev) : usedText(state, ev.itemId);
      if (!text) continue;
      out.push({ index: ev.index, itemId: ev.itemId, text });
      const big = ev.type === 'itemResult' && ((ev.kills ?? 0) >= 10 || (ev.stopped ?? 0) >= 20 || (ev.pushed ?? 0) >= 12);
      this.pops.push({ text, x: ev.x, y: ev.y - 34, born: state.time, big });
      if (this.pops.length > SHOW.max) this.pops.shift();
    }
    return out;
  }

  draw(ctx: CanvasRenderingContext2D, state: RunState): void {
    this.pops = this.pops.filter((p) => state.time - p.born < SHOW.sec);
    if (this.pops.length === 0) return;
    ctx.save();
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of this.pops) {
      const k = (state.time - p.born) / SHOW.sec;
      const y = p.y - (visualSettings().reduceMotion ? 0 : SHOW.rise * (1 - (1 - k) ** 3));
      ctx.globalAlpha = Math.min(1, (1 - k) * 4);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#05080c';
      ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = p.big ? '#ffe08a' : '#dff6ff';
      ctx.fillText(p.text, p.x, y);
    }
    ctx.restore();
  }
}
