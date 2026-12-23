// 실내 맵의 문 (결정 61) [잠정, 벡터 임시 그림]. 벽과 바닥은 terrain/interior.ts 가 구획 그림으로 그린다.
import { CELL } from '../interior/layout';
import type { RunState } from '../simulation/state';

const FRAME = '#8b90b4';
const LEAF = '#4a4f6b';
const LOCKED = '#ff9a4a';

/** 문: 열리면 양 끝 틀만, 닫히면 두 짝과 가운데 틈, 부서지면 조각만 남는다 */
export function drawDoors(ctx: CanvasRenderingContext2D, state: RunState, inView: (x: number, y: number, m: number) => boolean): void {
  const walls = state.walls;
  if (!walls) return;
  const { originX, originY } = walls.layout;
  for (const { def, state: st, hp } of walls.grid.doors) {
    const x = originX + def.cx * CELL;
    const y = originY + def.cy * CELL;
    const w = def.w * CELL;
    const h = def.h * CELL;
    if (!inView(x + w / 2, y + h / 2, Math.max(w, h))) continue;
    const tall = h >= w;
    const part = (a: number, len: number, inset = 0): void => {
      if (tall) ctx.fillRect(x + inset, y + a, w - inset * 2, len);
      else ctx.fillRect(x + a, y + inset, len, h - inset * 2);
    };
    const span = tall ? h : w;
    if (st === 'closed') {
      ctx.fillStyle = LEAF;
      part(0, span, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (let a = 20; a < span; a += 40) part(a, 3, 6);
      const locked = !Number.isFinite(hp);
      ctx.fillStyle = locked ? LOCKED : FRAME;
      ctx.globalAlpha = locked ? 0.6 + 0.4 * Math.sin(state.time * 3) : 1;
      part(span / 2 - 3, 6, 2);
      ctx.globalAlpha = 1;
      if (!locked && def.hp && hp < def.hp) {
        ctx.fillStyle = '#000000';
        part(span * 0.2, 4, 4);
        ctx.fillStyle = LOCKED;
        part(span * 0.2, 4 * (hp / def.hp), 4);
      }
    } else if (st === 'broken') {
      ctx.fillStyle = LEAF;
      for (let i = 0; i < 6; i++) part(((i * 37 + 11) % 100) * (span / 110), 7, 6 + (i % 3) * 8);
    }
    ctx.fillStyle = FRAME;
    part(0, 5);
    part(span - 5, 5);
  }
}

/** 바닥 구획을 그릴 수 없는 환경의 대비책: 벽만 단색으로 채운다. 막는 벽이 보이지 않는 일은 없어야 한다 */
export function drawPlainWalls(ctx: CanvasRenderingContext2D, state: RunState, halfW: number, halfH: number): void {
  const g = state.walls?.grid;
  if (!g) return;
  const p = state.player;
  ctx.fillStyle = '#4e5470';
  for (let cy = g.cellY(p.y - halfH); cy <= g.cellY(p.y + halfH); cy++) {
    for (let cx = g.cellX(p.x - halfW); cx <= g.cellX(p.x + halfW); cx++) if (g.blocked(cx, cy) && g.doorAt(cx, cy) < 0) ctx.fillRect(g.originX + cx * CELL, g.originY + cy * CELL, CELL, CELL);
  }
}
