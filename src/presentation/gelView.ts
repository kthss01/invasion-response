// 전장의 공생 겔 통 (강화 병사 09 3절). 상태를 읽기만 한다. 통 그림은 enhanced/gelCan.ts.
import { LOOT_COLORS } from '../content/visuals';
import { GEL_HOLD_RADIUS } from '../content/gel';
import { gelWaiting } from '../simulation/gel';
import type { RunState } from '../simulation/state';
import { drawGelCan } from './enhanced/gelCan';
import { drawHoldZone } from './fieldObjectiveView';

export function drawGelUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const { viewWidth, viewHeight } = state.balance.world;
  for (const c of state.gel?.cans ?? []) {
    if (Math.abs(c.x - state.player.x) > viewWidth / 2 + 180 || Math.abs(c.y - state.player.y) > viewHeight / 2 + 180) continue;
    if (c.broken) drawGelCan(ctx, { x: c.x, y: c.y, state: 'broken', hurry: false, take: 0 }, time); // 부서진 통은 자리에 남는다
    if (!gelWaiting(c)) continue;
    drawHoldZone(ctx, c, GEL_HOLD_RADIUS, LOOT_COLORS.gel, time);
    const sec = Math.ceil(c.left * state.balance.run.fixedDt);
    drawGelCan(ctx, { x: c.x, y: c.y, state: c.ticks > 0 ? 'taking' : 'ready', hurry: sec <= 10, take: c.ticks / c.need }, time);
    // 남은 시간
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.font = "800 15px 'Pretendard', 'Malgun Gothic', system-ui, sans-serif";
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(4, 8, 12, 0.9)';
    ctx.strokeText(`${sec}초`, 0, -38);
    ctx.fillStyle = sec <= 10 ? '#ff6b4a' : LOOT_COLORS.gel;
    ctx.fillText(`${sec}초`, 0, -38);
    ctx.restore();
  }
}
