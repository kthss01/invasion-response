// 전장의 공생 겔 통 (강화 병사 09 3절). 상태를 읽기만 한다. 통 그림은 임시로 전리품 그림(drawLoot)을 키워 쓰고 enhanced-art 가 바꾼다.
import { LOOT_COLORS } from '../content/visuals';
import { GEL_HOLD_RADIUS } from '../content/gel';
import { gelWaiting } from '../simulation/gel';
import type { RunState } from '../simulation/state';
import { drawHoldZone } from './fieldObjectiveView';
import { drawLoot } from './shapes';

export function drawGelUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const { viewWidth, viewHeight } = state.balance.world;
  for (const c of state.gel?.cans ?? []) {
    if (!gelWaiting(c)) continue;
    if (Math.abs(c.x - state.player.x) > viewWidth / 2 + 180 || Math.abs(c.y - state.player.y) > viewHeight / 2 + 180) continue;
    drawHoldZone(ctx, c, GEL_HOLD_RADIUS, LOOT_COLORS.gel, time);
    ctx.save();
    ctx.translate(c.x, c.y);
    drawLoot(ctx, 'gel', 20, Math.floor(time * 2) % 4 === 0);
    // 남은 시간
    const sec = Math.ceil(c.left * state.balance.run.fixedDt);
    ctx.font = "800 15px 'Pretendard', 'Malgun Gothic', system-ui, sans-serif";
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(4, 8, 12, 0.9)';
    ctx.strokeText(`${sec}초`, 0, -30);
    ctx.fillStyle = sec <= 10 ? '#ff6b4a' : LOOT_COLORS.gel;
    ctx.fillText(`${sec}초`, 0, -30);
    ctx.restore();
  }
}
