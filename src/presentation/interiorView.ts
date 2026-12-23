// 실내 맵의 문 (결정 61) [잠정, 벡터 임시 그림]. 벽과 바닥은 terrain/interior.ts 가 구획 그림으로 그린다.
import { CELL } from '../interior/layout';
import { PathField } from '../interior/field';
import type { RunState } from '../simulation/state';
import type { WallsState } from '../simulation/walls';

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

/**
 * 화살표용 길: 시뮬레이션의 길을 건드리지 않게 표시층이 따로 계산해 둔다. 목표마다 하나씩 두고,
 * 목표가 다른 칸으로 가거나 문이 바뀔 때만 다시 계산한다.
 */
interface Route {
  key: number;
  field: PathField;
}
const routes = new WeakMap<WallsState, Route[]>();
const MAX_ROUTES = 8;
const STEP = CELL / 2;
/** 화살표가 가리키는 가장 먼 거리: 분대 둘레에서 한눈에 보이는 곳 */
const AHEAD = 260;

function routeField(walls: WallsState, x: number, y: number): PathField {
  let list = routes.get(walls);
  if (!list) routes.set(walls, (list = []));
  const key = walls.grid.cellY(y) * walls.grid.cols + walls.grid.cellX(x);
  let i = list.findIndex((r) => r.key === key);
  if (i < 0) {
    // 가득 차면 가장 오래 쓰지 않은 것을 새 목표에 쓴다
    const r = list.length < MAX_ROUTES ? { key, field: new PathField(walls.grid) } : list.shift()!;
    r.key = key;
    list.push(r);
    i = list.length - 1;
  }
  const [r] = list.splice(i, 1);
  list.push(r);
  r.field.update(x, y);
  return r.field;
}

/** 목표가 벽에 가려 있으면, 그리로 가는 길에서 분대가 지금 볼 수 있는 가장 먼 지점과 길의 길이. 곧장 보이거나 벽이 없으면 null */
export function routeAhead(state: RunState, tx: number, ty: number): { x: number; y: number; length: number } | null {
  const walls = state.walls;
  if (!walls) return null;
  const p = state.player;
  if (walls.grid.clear(p.x, p.y, tx, ty)) return null;
  const field = routeField(walls, tx, ty);
  const at = { x: p.x, y: p.y };
  const seen = { x: p.x, y: p.y, length: field.lengthFrom(p.x, p.y) };
  const dir = { x: 0, y: 0 };
  for (let n = 0; n < AHEAD / STEP; n++) {
    if (!field.direction(at.x, at.y, dir)) break;
    at.x += dir.x * STEP;
    at.y += dir.y * STEP;
    if (!walls.grid.clear(p.x, p.y, at.x, at.y)) break;
    seen.x = at.x;
    seen.y = at.y;
  }
  return (seen.x === p.x && seen.y === p.y) || seen.length === Infinity ? null : seen;
}

/** 미니맵에 그릴 벽: 바닥에 닿은 막힌 칸만 이어 붙인 사각형 (문은 닫혀 있을 때만). 문이 바뀔 때만 다시 만든다 */
interface WallBoxes {
  revision: number;
  walls: { x0: number; y0: number; x1: number; y1: number }[];
}
const boxes = new WeakMap<WallsState, WallBoxes>();
export function wallBoxes(w: WallsState): WallBoxes['walls'] {
  const g = w.grid;
  const old = boxes.get(w);
  if (old && old.revision === g.revision) return old.walls;
  const edge = (cx: number, cy: number): boolean => {
    if (!g.blocked(cx, cy)) return false;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) if (!g.blocked(x, y)) return true;
    return false;
  };
  const walls: WallBoxes['walls'] = [];
  for (let cy = 0; cy < g.rows; cy++) {
    for (let cx = 0; cx < g.cols; cx++) {
      if (!edge(cx, cy)) continue;
      const from = cx;
      while (cx + 1 < g.cols && edge(cx + 1, cy)) cx++;
      const x0 = g.originX + from * CELL;
      const x1 = g.originX + (cx + 1) * CELL;
      const y0 = g.originY + cy * CELL;
      const above = walls.find((b) => b.x0 === x0 && b.x1 === x1 && b.y1 === y0);
      if (above) above.y1 = y0 + CELL;
      else walls.push({ x0, y0, x1, y1: y0 + CELL });
    }
  }
  boxes.set(w, { revision: g.revision, walls });
  return walls;
}
