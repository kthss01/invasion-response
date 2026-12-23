// 기지(BaseLayout) → 실내 맵과 방어 배치 (결정 65, docs/design/13-base-defense.md 2.2). 단면도의 층과 열을 평면도의 줄과 칸으로 눕힌다.
// 순수 함수다. 같은 기지와 같은 시드면 같은 전장이 나온다. 크기는 모두 [잠정].
import { facilityDef } from '../content/facilities';
import { Rng } from '../core/rng';
import { CELL, cellCenter, InteriorBuilder, type CellRect, type InteriorLayout } from '../interior/layout';
import { cellAt, type BaseCell, type BaseLayout } from '../meta/facilities';
import type { DefenseBreach, DefenseDevice, DefenseMap, DefenseRoom, Rect } from './plan';

// 칸(40) 단위 크기. 벽 한 칸을 더해 방은 960×640, 승강 통로는 폭 480 간격으로 놓인다
const ROOM_W = 23;
const ROOM_H = 15;
const HALL_W = 11;
const DOOR = 5;
/** 승강 통로 열 (0부터 7열 중 가운데) */
const SHAFT = 3;
const HALL_CX = 1 + SHAFT * (ROOM_W + 1);
const SEED_SALT = 0x2c1b3c6d;

/** 한 칸이 차지하는 방 안쪽. row 0 = 지상, 1~ = 지하층 */
function roomCells(row: number, col: number): CellRect {
  const cx = col < SHAFT ? 1 + col * (ROOM_W + 1) : HALL_CX + HALL_W + 1 + (col - SHAFT - 1) * (ROOM_W + 1);
  return { cx, cy: 1 + row * (ROOM_H + 1), w: ROOM_W, h: ROOM_H };
}

function worldRect(l: InteriorLayout, r: CellRect): Rect {
  return { x0: l.originX + r.cx * CELL, y0: l.originY + r.cy * CELL, x1: l.originX + (r.cx + r.w) * CELL, y1: l.originY + (r.cy + r.h) * CELL };
}

const middle = (r: CellRect): { cx: number; cy: number } => ({ cx: r.cx + (r.w >> 1), cy: r.cy + (r.h >> 1) });

/** 노려질 시설 2곳: 무작위로 하나, 둘째는 되도록 다른 층이나 반대쪽에서 */
export function pickTargets(layout: BaseLayout, seed: number): BaseCell[] {
  const rng = new Rng((seed ^ SEED_SALT) >>> 0);
  const built = layout.cells.filter((c) => c.facility && c.col !== SHAFT);
  if (built.length === 0) return [];
  const first = built[Math.floor(rng.next() * built.length)];
  const rest = built.filter((c) => c !== first);
  const apart = rest.filter((c) => c.floor !== first.floor || Math.sign(c.col - SHAFT) !== Math.sign(first.col - SHAFT));
  const pool = apart.length > 0 ? apart : rest;
  return pool.length > 0 ? [first, pool[Math.floor(rng.next() * pool.length)]] : [first];
}

/** 방 하나짜리 전장 (0단계): 가운데 장치 하나, 침입 지점 3곳 */
export function singleRoomArena(): DefenseMap {
  const area: CellRect = { cx: 1, cy: 1, w: 35, h: 21 };
  const b = new InteriorBuilder(37, 23);
  b.room('room-0', area.cx, area.cy, area.w, area.h);
  const c = middle(area);
  const interior = b.build('base', c.cx, c.cy + 2);
  const r = worldRect(interior, area);
  const at = cellCenter(interior, c.cx, c.cy - 1);
  return {
    interior,
    defense: {
      scenario: 'room',
      rooms: [{ ...r, kind: 'command', name: '지휘실' }],
      devices: [{ id: 'device-0', room: 0, ...at, name: '지휘실', key: true, act: 0 }],
      breaches: [
        { room: 0, x: r.x0 + 40, y: at.y, dirX: 1, dirY: 0, act: 0, delay: 5 },
        { room: 0, x: r.x1 - 40, y: at.y - 120, dirX: -1, dirY: 0, act: 0, delay: 25 },
        { room: 0, x: at.x + 260, y: r.y1 - 40, dirX: 0, dirY: -1, act: 0, delay: 50 },
      ],
      sealed: [],
    },
  };
}

/** 기지를 눕힌 전장: 격납고·지휘실·노려진 시설과 거기까지 가는 방만 열고 나머지는 막는다 */
export function baseArena(base: BaseLayout, seed: number): DefenseMap {
  const targets = pickTargets(base, seed);
  const depth = Math.max(0, ...targets.map((t) => t.floor));
  const b = new InteriorBuilder(HALL_CX + HALL_W + 1 + SHAFT * (ROOM_W + 1), 1 + (depth + 1) * (ROOM_H + 1));
  const rooms: { area: CellRect; info: Omit<DefenseRoom, keyof Rect> }[] = [];
  const add = (area: CellRect, info: Omit<DefenseRoom, keyof Rect>): number => {
    b.room(`room-${rooms.length}`, area.cx, area.cy, area.w, area.h);
    return rooms.push({ area, info }) - 1;
  };
  /** 방의 통로 쪽 벽을 뚫어 문을 단다 */
  const door = (area: CellRect, side: number): void => {
    b.door({ id: `door-${b.doors.length}`, cx: side > 0 ? area.cx - 1 : area.cx + area.w, cy: area.cy + (ROOM_H - DOOR) / 2, w: 1, h: DOOR, open: true });
  };
  add({ cx: HALL_CX, cy: 1, w: HALL_W, h: (depth + 1) * (ROOM_H + 1) - 1 }, { kind: 'hall', name: '승강 통로' });
  const hangarArea = roomCells(0, SHAFT - 1);
  const commandArea = roomCells(0, SHAFT + 1);
  const hangar = add(hangarArea, { kind: 'hangar', name: '격납고' });
  const command = add(commandArea, { kind: 'command', name: '지휘실' });
  door(hangarArea, -1);
  door(commandArea, 1);

  const info = (c: BaseCell): Omit<DefenseRoom, keyof Rect> =>
    c.facility ? { kind: 'facility', name: facilityDef(c.facility).name, facility: c.facility } : { kind: 'dug', name: '빈 방' };
  const index = new Map<BaseCell, number>();
  for (const t of targets) {
    const side = Math.sign(t.col - SHAFT);
    // 승강 통로에서 노려진 시설까지 한 칸씩 연다
    for (let col = SHAFT + side; ; col += side) {
      const cell = cellAt(base, t.floor, col)!;
      if (!index.has(cell)) {
        const area = roomCells(t.floor, col);
        index.set(cell, add(area, info(cell)));
        door(area, side);
      }
      if (col === t.col) break;
    }
  }

  // 분대는 격납고 장치 앞에서 시작한다
  const start = middle(hangarArea);
  const interior = b.build('base', start.cx + 3, start.cy + 3);
  const world = rooms.map((r) => ({ ...worldRect(interior, r.area), ...r.info }));
  const center = (i: number): { x: number; y: number } => {
    const m = middle(rooms[i].area);
    return cellCenter(interior, m.cx, m.cy);
  };
  const device = (room: number, act: number, key = false): Omit<DefenseDevice, 'id'> => ({ room, ...center(room), name: world[room].name, key, act });
  const c = world[command];
  const breaches: DefenseBreach[] = [
    { room: hangar, x: world[hangar].x0 + 40, y: center(hangar).y, dirX: 1, dirY: 0, act: 0, delay: 5 },
    // 시설의 굴: 승강 통로에서 먼 쪽 아래. 옆방으로 난 문과 겹치지 않는다
    ...targets.map((t, i) => {
      const room = index.get(t)!;
      const r = world[room];
      return { room, x: t.col > SHAFT ? r.x1 - 110 : r.x0 + 110, y: r.y1 - 40, dirX: 0, dirY: -1, act: 1, delay: i * 40 };
    }),
    { room: command, x: c.x1 - 40, y: center(command).y, dirX: -1, dirY: 0, act: 2, delay: 0 },
    { room: command, x: c.x0 + 220, y: c.y0 + 40, dirX: 0, dirY: 1, act: 2, delay: 15 },
    { room: command, x: c.x1 - 220, y: c.y1 - 40, dirX: 0, dirY: -1, act: 2, delay: 40 },
  ];
  const sealed = base.cells.filter((x) => x.excavated && x.col !== SHAFT && x.floor <= depth && !index.has(x)).map((x) => ({ ...worldRect(interior, roomCells(x.floor, x.col)), ...info(x) }));
  return {
    interior,
    defense: {
      scenario: 'base',
      rooms: world,
      devices: [device(hangar, 0), ...targets.map((t) => device(index.get(t)!, 1)), device(command, 2, true)].map((d, i) => ({ id: `device-${i}`, ...d })),
      breaches,
      sealed,
    },
  };
}
