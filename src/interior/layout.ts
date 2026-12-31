// 실내 맵 데이터 (결정 61: 벽과 통로는 실내 임무에만). 40 단위 칸 배치와 문·적 생성 지점·구역으로 이루어진다.
// 임무 규칙을 모른다: 비행체 돌입(content/interiors.ts)과 기지 방어전이 같은 자료형으로 맵을 만들어 넘긴다.
// JSON 으로 옮길 수 있는 값만 담는다 (RunLaunch.interior 로 전달·저장 가능).
import type { UfoClass } from '../squad/contract';
import type { Solid } from '../terrain/scene';

/** 칸 한 변 (월드 단위) */
export const CELL = 40;

/** 바닥 글자. ROCK 과 WALL 은 규칙이 같고 겉모습만 다르다 */
export const ROCK = ' '; // 파지 않은 곳 (맵 밖과 같다)
export const WALL = '#';
export const FLOOR = '.';
export const YARD = '~'; // 실내로 치지 않는 바깥 바닥 (착륙장)
/** 벽과 규칙이 같고 겉모습만 다른 칸 (불시착한 비행체, 19 문서 12절): 방이 없는 선체 속, 마당을 두른 숲과 흙둑 */
export const HULL = '%';
export const BANK = '^';
export type CellChar = typeof ROCK | typeof WALL | typeof FLOOR | typeof YARD | typeof HULL | typeof BANK;

/** 칸 단위 사각형 (cx, cy 는 왼쪽 위 칸) */
export interface CellRect {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface InteriorDoor extends CellRect {
  id: string;
  /** 시작할 때 열려 있는가 */
  open: boolean;
  /** 닫힌 문을 적이 두드려 부술 수 있는 내구. 없으면 잠긴 문이라 적도 돌아간다 */
  hp?: number;
}

/** 적이 나오는 곳 (환기구·문·굴) */
export interface InteriorSpawn {
  id: string;
  cx: number;
  cy: number;
  /** 고를 때의 비중 (기본 1) */
  weight?: number;
  /** 분대가 보고 있어도 나온다 (뚫린 굴·문). 기본은 보이지 않을 때만 나온다 */
  visible?: boolean;
}

/** 이름 붙은 구역 (방·통로). 목표 배치와 표시가 쓴다 */
export interface InteriorZone extends CellRect {
  id: string;
}

/** 그림으로만 나타내는 방 안의 물건. 막는 것은 같은 자리의 벽 칸이다 (seat 는 바닥 위의 그림) */
export interface InteriorProp extends CellRect {
  kind: 'reactor' | 'tank' | 'cargo' | 'gun' | 'pod' | 'helm' | 'seat';
}

export interface InteriorLayout {
  /** 겉모습 묶음 (presentation/terrain/interiorScene.ts) */
  skin: 'ship' | 'base';
  cols: number;
  rows: number;
  /** (0, 0) 칸 왼쪽 위의 월드 좌표. 분대는 항상 월드 원점에서 시작한다 */
  originX: number;
  originY: number;
  /** 줄마다 cols 글자 */
  cells: string[];
  doors: InteriorDoor[];
  spawns: InteriorSpawn[];
  zones: InteriorZone[];
  /** 적 탄만 막는 낮은 엄폐물. 이동·길 찾기는 막지 않는다 (cover.ts 와 같은 규칙) */
  covers: Solid[];
  /** 수송기 착륙 지점 (월드 좌표). 없으면 분대 시작 지점 */
  landing?: { x: number; y: number };
  /** 비행체 등급: 벽과 바닥, 선체의 색을 정한다 (terrain/ufoPaint.ts) */
  ufoClass?: UfoClass;
  /** 마당(YARD)이 숲에 둘러싸인 바깥이다: 선체가 바깥에서도 보인다 */
  outdoor?: true;
  props?: InteriorProp[];
}

/** 칸 단위로 맵을 짓는 도구. 처음에는 전부 암반이고, 파낸 곳만 바닥이 된다 */
export class InteriorBuilder {
  private readonly grid: CellChar[][];
  readonly doors: InteriorDoor[] = [];
  readonly spawns: InteriorSpawn[] = [];
  readonly zones: InteriorZone[] = [];
  private readonly props: InteriorProp[] = [];
  private readonly coverCells: (CellRect & { kind: Solid['kind'] })[] = [];

  constructor(readonly cols: number, readonly rows: number) {
    this.grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ROCK as CellChar));
  }

  /** 사각형을 한 글자로 채운다 */
  fill(r: CellRect, ch: CellChar): this {
    for (let y = r.cy; y < r.cy + r.h; y++) {
      for (let x = r.cx; x < r.cx + r.w; x++) {
        if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) throw new Error(`맵을 벗어난 칸 (${x}, ${y})`);
        this.grid[y][x] = ch;
      }
    }
    return this;
  }

  /** 방: 안쪽 크기 그대로 파고 이름을 붙인다. 벽은 build() 가 두른다 */
  room(id: string, cx: number, cy: number, w: number, h: number, ch: CellChar = FLOOR): InteriorZone {
    const z = { id, cx, cy, w, h };
    this.fill(z, ch);
    this.zones.push(z);
    return z;
  }

  /** 이름 없는 통로 */
  hall(cx: number, cy: number, w: number, h: number): this {
    return this.fill({ cx, cy, w, h }, FLOOR);
  }

  /** 문: 자리를 바닥으로 파고 문을 단다 */
  door(d: InteriorDoor): this {
    this.fill(d, FLOOR);
    this.doors.push(d);
    return this;
  }

  /** 방 안의 기둥·기계 (이동·탄·시야를 막는다) */
  block(cx: number, cy: number, w: number, h: number): this {
    return this.fill({ cx, cy, w, h }, WALL);
  }

  spawn(id: string, cx: number, cy: number, opt: Pick<InteriorSpawn, 'weight' | 'visible'> = {}): this {
    this.spawns.push({ id, cx, cy, ...opt });
    return this;
  }

  /** 그림으로만 나타내는 물건. 막으려면 같은 자리에 block 도 둔다 */
  prop(kind: InteriorProp['kind'], cx: number, cy: number, w: number, h: number): this {
    this.props.push({ kind, cx, cy, w, h });
    return this;
  }

  cover(cx: number, cy: number, w: number, h: number, kind: Solid['kind'] = 'barrier'): this {
    this.coverCells.push({ cx, cy, w, h, kind });
    return this;
  }

  /** (startCx, startCy) 칸 중심이 월드 원점이 되도록 맵을 완성한다 */
  build(skin: InteriorLayout['skin'], startCx: number, startCy: number, landing?: { cx: number; cy: number }): InteriorLayout {
    // 바닥에 닿은 암반을 벽으로 바꾼다. 선체가 있는 맵에서는 선체가 벽이 되고, 마당에만 닿은 바깥은 숲이 된다
    const touches = (x: number, y: number, ch: CellChar): boolean => {
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (this.grid[y + v]?.[x + u] === ch) return true;
      return false;
    };
    const outdoor = this.grid.some((row) => row.includes(HULL));
    const cells = this.grid.map((row, y) =>
      row
        .map((c, x) => {
          if (c === HULL) return touches(x, y, FLOOR) || touches(x, y, YARD) ? WALL : HULL;
          if (c !== ROCK) return c;
          if (outdoor) return touches(x, y, FLOOR) ? WALL : BANK;
          return touches(x, y, FLOOR) || touches(x, y, YARD) ? WALL : ROCK;
        })
        .join(''),
    );
    const originX = -(startCx + 0.5) * CELL;
    const originY = -(startCy + 0.5) * CELL;
    const layout: InteriorLayout = {
      skin,
      cols: this.cols,
      rows: this.rows,
      originX,
      originY,
      cells,
      doors: this.doors.map((d) => ({ ...d })),
      spawns: this.spawns.map((s) => ({ ...s })),
      zones: this.zones.map((z) => ({ ...z })),
      covers: this.coverCells.map((c) => ({
        kind: c.kind,
        x: originX + (c.cx + c.w / 2) * CELL,
        y: originY + (c.cy + c.h / 2) * CELL,
        w: c.w * CELL,
        h: c.h * CELL,
        angle: 0,
      })),
    };
    if (this.props.length > 0) layout.props = this.props.map((q) => ({ ...q }));
    if (landing) layout.landing = cellCenter(layout, landing.cx, landing.cy);
    return layout;
  }
}

/** 칸 중심의 월드 좌표 */
export function cellCenter(l: Pick<InteriorLayout, 'originX' | 'originY'>, cx: number, cy: number): { x: number; y: number } {
  return { x: l.originX + (cx + 0.5) * CELL, y: l.originY + (cy + 0.5) * CELL };
}

/** 구역 중심의 월드 좌표 */
export function zoneCenter(l: InteriorLayout, id: string): { x: number; y: number } {
  const z = l.zones.find((q) => q.id === id);
  if (!z) throw new Error(`없는 구역: ${id}`);
  return { x: l.originX + (z.cx + z.w / 2) * CELL, y: l.originY + (z.cy + z.h / 2) * CELL };
}

/** 이 칸 너비보다 좁은 문은 6명 대형이 지나가기 어렵다 (13 문서 6.1: 200 이상) */
export const MIN_DOOR_CELLS = 5;

/** 맵의 잘못을 모두 모아 돌려준다. 비어 있으면 쓸 수 있는 맵이다 */
export function validateLayout(l: InteriorLayout): string[] {
  const bad: string[] = [];
  if (l.cells.length !== l.rows || l.cells.some((r) => r.length !== l.cols)) return ['칸 배치의 크기가 cols × rows 와 다르다'];
  if (l.cells.some((r) => /[^ #.~%^]/.test(r))) bad.push('모르는 칸 글자가 있다');
  const walk = (x: number, y: number): boolean => {
    const c = l.cells[y]?.[x];
    return c === FLOOR || c === YARD;
  };
  for (let x = 0; x < l.cols; x++) if (walk(x, 0) || walk(x, l.rows - 1)) bad.push(`맵 위아래 끝이 열려 있다 (${x})`);
  for (let y = 0; y < l.rows; y++) if (walk(0, y) || walk(l.cols - 1, y)) bad.push(`맵 양옆 끝이 열려 있다 (${y})`);
  const ids = new Set<string>();
  for (const it of [...l.doors, ...l.spawns, ...l.zones]) {
    if (ids.has(it.id)) bad.push(`이름이 겹친다: ${it.id}`);
    ids.add(it.id);
  }
  for (const d of l.doors) {
    if (Math.max(d.w, d.h) < MIN_DOOR_CELLS) bad.push(`문이 좁다: ${d.id}`);
    for (let y = d.cy; y < d.cy + d.h; y++) for (let x = d.cx; x < d.cx + d.w; x++) if (!walk(x, y)) bad.push(`문 자리가 막혀 있다: ${d.id}`);
  }
  // 시작 칸에서 문을 모두 연 상태로 모든 바닥에 닿아야 한다
  const sx = Math.floor(-l.originX / CELL);
  const sy = Math.floor(-l.originY / CELL);
  if (!walk(sx, sy)) return [...bad, '시작 지점이 바닥이 아니다'];
  const seen = new Uint8Array(l.cols * l.rows);
  const queue = [sy * l.cols + sx];
  seen[queue[0]] = 1;
  for (let k = 0; k < queue.length; k++) {
    const x = queue[k] % l.cols;
    const y = (queue[k] / l.cols) | 0;
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = (y + v) * l.cols + x + u;
      if (!walk(x + u, y + v) || seen[i]) continue;
      seen[i] = 1;
      queue.push(i);
    }
  }
  for (let y = 0; y < l.rows; y++) for (let x = 0; x < l.cols; x++) if (walk(x, y) && !seen[y * l.cols + x]) return [...bad, `닿을 수 없는 바닥이 있다 (${x}, ${y})`];
  for (const s of l.spawns) if (!walk(s.cx, s.cy)) bad.push(`생성 지점이 막혀 있다: ${s.id}`);
  if (l.landing) {
    const x = Math.floor((l.landing.x - l.originX) / CELL);
    const y = Math.floor((l.landing.y - l.originY) / CELL);
    if (!walk(x, y)) bad.push('착륙 지점이 막혀 있다');
  }
  return bad;
}
