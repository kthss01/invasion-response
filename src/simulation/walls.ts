// 실내 맵을 시뮬레이션에 붙이는 규칙 (결정 61). 맵 자체는 src/interior/ 에 있고 임무 종류를 모른다.
// state.walls 가 없으면(평소 작전) 아래 함수는 바로 돌아가 결과가 벽이 없던 때와 똑같다.
import type { ChapterDef } from '../content/chapters';
import { INTERIORS } from '../content/interiors';
import { distSq } from '../core/math';
import { PathField } from '../interior/field';
import { WallGrid } from '../interior/grid';
import { CELL, cellCenter, type InteriorLayout, type InteriorSpawn } from '../interior/layout';
import type { RunLaunch } from '../squad/contract';
import type { Enemy, RunState } from './state';
import { blockByWreck } from './wreckBlock';

/** 곧장 갈 수 있는지 다시 보는 간격 (틱). 적 id 로 엇갈리게 본다 */
const DIRECT_EVERY = 10;
/** 생성 지점을 고르는 길 거리 범위와 화면 밖으로 치는 거리 [잠정] */
const SPAWN_NEAR = 420;
const SPAWN_FAR = 1700;
const VIEW_X = 700;
const VIEW_Y = 420;

export interface PathGoal {
  x: number;
  y: number;
  field: PathField;
}

export interface WallsState {
  layout: InteriorLayout;
  grid: WallGrid;
  /** 분대로 가는 길 */
  squadField: PathField;
  /** 분대 말고 다른 목적지로 가는 길 (장치 등). Enemy.goal 이 이 이름을 가리킨다 */
  goals: Map<string, PathGoal>;
  /** 지금 쓰지 않는 생성 지점 */
  closedSpawns: Set<string>;
}

export function createWalls(layout: InteriorLayout): WallsState {
  const grid = new WallGrid(layout);
  return { layout, grid, squadField: new PathField(grid), goals: new Map(), closedSpawns: new Set() };
}

/** 이 출격의 실내 맵. 출격 입력에 담긴 맵(기지 방어전)이 먼저고, 없으면 작전 정의가 고른 맵을 시드로 만든다 */
export function resolveInterior(launch: RunLaunch, chapter: ChapterDef, seed: number): InteriorLayout | null {
  if (launch.interior || !chapter.interior) return launch.interior ?? null;
  const layout = INTERIORS[chapter.interior](seed);
  // 착륙지 돌입도 비행체 등급의 색을 따른다
  if (!layout.ufoClass && launch.mission.ufoClass) layout.ufoClass = launch.mission.ufoClass;
  return layout;
}

/** 적이 분대 대신 향할 목적지를 등록한다. 적에게 goal 이름을 주면 그 길을 따른다 */
export function setPathGoal(walls: WallsState, id: string, x: number, y: number): void {
  const field = walls.goals.get(id)?.field ?? new PathField(walls.grid);
  field.update(x, y);
  walls.goals.set(id, { x, y, field });
}

/** 문을 열거나 닫는다. 닫히는 문에 걸친 몸은 다음 이동 때 가까운 쪽으로 밀려난다 */
export function setDoor(state: RunState, id: string, open: boolean): boolean {
  if (!state.walls?.grid.setDoor(id, open)) return false;
  const d = state.walls.grid.doors[state.walls.grid.doorIndex(id)].def;
  const c = cellCenter(state.walls.layout, d.cx + (d.w - 1) / 2, d.cy + (d.h - 1) / 2);
  state.events.push({ type: 'doorMoved', id, open, x: c.x, y: c.y });
  return true;
}

/** 벽이나 닫힌 문에 가리지 않고 보이는가. 벽이 없는 작전이면 항상 참 */
export function sees(state: RunState, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return !state.walls || state.walls.grid.clear(a.x, a.y, b.x, b.y);
}

/** 이 자리가 벽 속인가 (탄 판정) */
export function hitsWall(state: RunState, x: number, y: number): boolean {
  return state.walls !== null && state.walls.grid.blockedAt(x, y);
}

/** 밀려나기: 벽이 없으면 그대로 옮기고, 있으면 벽을 뚫지 않게 짧게 나누어 옮긴다 */
export function shove(state: RunState, e: { x: number; y: number; radius: number }, dx: number, dy: number): void {
  if (!state.walls) {
    e.x += dx;
    e.y += dy;
    return;
  }
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (CELL / 3)));
  for (let i = 0; i < n; i++) {
    e.x += dx / n;
    e.y += dy / n;
    state.walls.grid.pushOut(e, e.radius);
  }
}

/** 이동을 마친 몸을 벽 밖으로 뺀다. 적이 닫힌 문에 막혔으면 문을 두드린다 */
export function settle(state: RunState, e: Enemy, dt: number, t: { x: number; y: number } = state.player): void {
  if (state.wreck) blockByWreck(state, e, e.radius, t.x, t.y, e.speed * dt, e.id);
  const walls = state.walls;
  if (!walls) return;
  const door = walls.grid.pushOut(e, e.radius);
  if (door < 0) return;
  if (!walls.grid.damageDoor(door, e.contactDamage * dt)) return;
  const d = walls.grid.doors[door].def;
  const c = cellCenter(walls.layout, d.cx + (d.w - 1) / 2, d.cy + (d.h - 1) / 2);
  state.events.push({ type: 'doorBroken', id: d.id, x: c.x, y: c.y });
}

const way = { x: 0, y: 0 };

/** 적이 지금 향하는 다른 목적지 (장치). 없으면 undefined */
export function pathGoalOf(state: RunState, e: Enemy): PathGoal | undefined {
  return e.goal !== undefined ? state.walls?.goals.get(e.goal) : undefined;
}

/**
 * 적이 나아갈 방향. 표적까지 곧장 갈 수 있으면 null(부르는 쪽의 직선 방향을 쓴다), 가려 있으면 길 방향.
 * 돌려준 값은 다음 호출 때 덮어쓴다.
 */
export function pathDirection(state: RunState, e: Enemy, t: { x: number; y: number }): { x: number; y: number } | null {
  const walls = state.walls;
  if (!walls) return null;
  if (e.blockedView === undefined || (state.tick + e.id) % DIRECT_EVERY === 0) e.blockedView = !walls.grid.clearWide(e.x, e.y, t.x, t.y, e.radius);
  if (!e.blockedView) return null;
  const field = pathGoalOf(state, e)?.field ?? walls.squadField;
  return field.direction(e.x, e.y, way) ? way : null;
}

/** 분대가 움직인 뒤, 적이 움직이기 전에 길을 새로 맞춘다. 분대가 다른 칸으로 옮겼거나 문이 바뀌었을 때만 계산한다 */
export function updatePaths(state: RunState): void {
  const walls = state.walls;
  if (!walls) return;
  walls.squadField.update(state.player.x, state.player.y);
  for (const g of walls.goals.values()) g.field.update(g.x, g.y);
}

/** 대원 이동: 막힌 대형 자리는 분대 중심 쪽으로 당긴다 (좁은 통로에서 대형이 줄어든다) */
export function pullSlot(walls: WallsState, p: { x: number; y: number }, slot: { x: number; y: number }, r: number): void {
  for (let k = 0; k < 4 && !walls.grid.clearWide(p.x, p.y, slot.x, slot.y, r); k++) {
    slot.x = p.x + (slot.x - p.x) * 0.5;
    slot.y = p.y + (slot.y - p.y) * 0.5;
  }
}

/** 대원 이동: 벽에 가려 뒤처졌으면 분대로 돌아가는 길 방향 (곧장 갈 수 있으면 null) */
export function regroupDirection(walls: WallsState, s: { x: number; y: number }, tx: number, ty: number, r: number): { x: number; y: number } | null {
  if (walls.grid.clearWide(s.x, s.y, tx, ty, r)) return null;
  return walls.squadField.direction(s.x, s.y, way) ? way : null;
}

/** 분대가 이 자리를 보고 있는가 (화면 안이고 벽에 가리지 않음) */
function inView(state: RunState, x: number, y: number): boolean {
  const p = state.player;
  return Math.abs(x - p.x) < VIEW_X && Math.abs(y - p.y) < VIEW_Y && sees(state, p, { x, y });
}

/**
 * 적이 나올 자리. 정해진 생성 지점 가운데 분대에게 보이지 않고 길 거리가 알맞은 곳을 비중대로 고른다.
 * 알맞은 곳이 없으면 보이지 않는 곳 가운데 길이 가장 가까운 곳, 그것도 없으면 가장 먼 곳이다.
 */
export function pickSpawn(state: RunState, walls: WallsState): { x: number; y: number } {
  walls.squadField.update(state.player.x, state.player.y);
  const { layout, squadField } = walls;
  const good: InteriorSpawn[] = [];
  let hidden: InteriorSpawn | null = null;
  let hiddenLen = Infinity;
  let far: InteriorSpawn | null = null;
  let farLen = -1;
  let total = 0;
  for (const s of layout.spawns) {
    if (walls.closedSpawns.has(s.id)) continue;
    const c = cellCenter(layout, s.cx, s.cy);
    const len = squadField.lengthFrom(c.x, c.y);
    if (len === Infinity) continue; // 잠긴 문 너머
    if (len > farLen) {
      farLen = len;
      far = s;
    }
    if (!s.visible && inView(state, c.x, c.y)) continue;
    if (len < hiddenLen) {
      hiddenLen = len;
      hidden = s;
    }
    if (len < SPAWN_NEAR || len > SPAWN_FAR) continue;
    good.push(s);
    total += s.weight ?? 1;
  }
  let pick = hidden ?? far;
  if (good.length > 0) {
    let roll = state.rng.next() * total;
    pick = good[good.length - 1];
    for (const s of good) {
      roll -= s.weight ?? 1;
      if (roll < 0) {
        pick = s;
        break;
      }
    }
  }
  const c = pick ? cellCenter(layout, pick.cx, pick.cy) : { x: state.player.x, y: state.player.y };
  return walls.grid.findClear(c.x + state.rng.range(-CELL, CELL), c.y + state.rng.range(-CELL, CELL), 20);
}

/** 벽과 부서진 선체 밖의 빈자리로 옮긴 좌표 (없으면 그대로) */
export function clearSpot(state: RunState, x: number, y: number, r: number): { x: number; y: number } {
  if (state.wreck) {
    const o = { x, y };
    blockByWreck(state, o, r, x, y, 0);
    return o;
  }
  return state.walls ? state.walls.grid.findClear(x, y, r) : { x, y };
}

/** 재배치 거리를 넘은 적인가. 다른 목적지로 가는 적과, 실내의 지휘 개체는 옮기지 않는다 (방을 지키던 개체가 분대 곁으로 순간 이동한다) */
export function tooFar(state: RunState, e: Enemy, farSq: number): boolean {
  if (state.walls && e.elite) return false;
  return e.goal === undefined && distSq(state.player.x, state.player.y, e.x, e.y) > farSq;
}
