// 실내 맵의 문 (결정 61) [잠정]. 벽과 바닥은 terrain/interior.ts 가, 문 그림은 missionArt/wallParts.ts 가 만든다.
import { PIXEL } from '../content/visuals';
import { CELL } from '../interior/layout';
import { PathField } from '../interior/field';
import type { RunState } from '../simulation/state';
import type { WallsState } from '../simulation/walls';
import { drawDoorPlate } from './missionArt/view';
import { DOOR_STEPS } from './missionArt/wallParts';
import { visualSettings } from './visualSettings';

/** 문이 다 열려 보이기까지의 시간(초). 표시만 그렇고, 지나갈 수 있는지는 시뮬레이션이 곧바로 정한다 */
const OPEN_TIME = 0.7;
/**
 * 문마다 여는 동작을 시작한 때. 닫힌 모습이 마지막이었던 문은 열린 뒤 처음 화면에 들어올 때 움직인다
 * (격문은 분대가 멀리 있을 때 열린다). null = 닫힌 것을 봤다, -1 = 움직임이 끝났다
 */
const openings = new WeakMap<WallsState, (number | null)[]>();

/** 여는 동작의 장 번호 */
function openStep(walls: WallsState, i: number, time: number): number {
  const seen = openings.get(walls);
  const from = seen?.[i];
  if (!seen || from === undefined || from === -1) return DOOR_STEPS;
  if (from === null) seen[i] = time;
  const k = (time - (from ?? time)) / OPEN_TIME;
  if (k < 1 && !visualSettings().reduceMotion) return 1 + Math.floor(Math.max(0, k) * (DOOR_STEPS - 1));
  seen[i] = -1;
  return DOOR_STEPS;
}

/** 문: 닫힘(잠겼으면 죔쇠가 물려 있다) → 여는 중(두 짝이 벽 속으로 물러난다) → 열림(문틀과 바닥 레일). 부서지면 밑동과 조각만 남는다 */
export function drawDoors(ctx: CanvasRenderingContext2D, state: RunState, inView: (x: number, y: number, m: number) => boolean): void {
  const walls = state.walls;
  if (!walls) return;
  const { originX, originY, skin } = walls.layout;
  const doors = walls.grid.doors;
  let seen = openings.get(walls);
  if (!seen) openings.set(walls, (seen = doors.map((d) => (d.state === 'closed' ? null : -1))));
  for (let i = 0; i < doors.length; i++) {
    const { def, state: st, hp } = doors[i];
    if (st !== 'open') seen[i] = st === 'closed' ? null : -1;
    const x = originX + def.cx * CELL;
    const y = originY + def.cy * CELL;
    const w = def.w * CELL;
    const h = def.h * CELL;
    if (!inView(x + w / 2, y + h / 2, Math.max(w, h))) continue;
    const locked = !def.hp;
    const step = st === 'broken' ? 'broken' : st === 'closed' ? 0 : openStep(walls, i, state.time);
    const blink = locked && step === 0 && !visualSettings().reduceMotion ? Math.floor(state.time * 2) % 2 : 1;
    drawDoorPlate(ctx, { skin, w: w / PIXEL.wuPerPx, h: h / PIXEL.wuPerPx, locked, step, blink }, x, y);
    if (st === 'closed' && def.hp && hp < def.hp) {
      const tall = h >= w;
      ctx.fillStyle = '#07070c';
      ctx.fillRect(x + w / 2 - 34, y + (tall ? h / 2 : 0) - 5, 68, 10);
      ctx.fillStyle = '#ff9a4a';
      ctx.fillRect(x + w / 2 - 32, y + (tall ? h / 2 : 0) - 3, 64 * (hp / def.hp), 6);
    }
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
