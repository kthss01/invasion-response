// 실내 맵의 벽 판정. 칸 조회가 배열 한 번이라 이동·탄·시야 판정이 싸다.
// 높은 벽과 닫힌 문은 이동, 모든 탄, 시야를 막는다. 낮은 엄폐물은 simulation/cover.ts 가 맡는다.
import { CELL, FLOOR, YARD, type InteriorDoor, type InteriorLayout } from './layout';

export interface DoorState {
  def: InteriorDoor;
  state: 'open' | 'closed' | 'broken';
  /** 닫힌 문의 남은 내구 (부술 수 없는 문은 Infinity) */
  hp: number;
}

/** 칸 값: 0 열림, 1 벽, 2 이상은 닫힌 문 (doors 의 index + 2) */
const SOLID = 1;

export class WallGrid {
  readonly cols: number;
  readonly rows: number;
  readonly originX: number;
  readonly originY: number;
  readonly doors: DoorState[];
  /** 문이 바뀔 때마다 는다. 길 계산은 이 값이 달라지면 다시 만든다 */
  revision = 1;
  private readonly cells: Uint8Array;

  constructor(readonly layout: InteriorLayout) {
    this.cols = layout.cols;
    this.rows = layout.rows;
    this.originX = layout.originX;
    this.originY = layout.originY;
    this.cells = new Uint8Array(this.cols * this.rows);
    layout.cells.forEach((row, y) => {
      for (let x = 0; x < this.cols; x++) this.cells[y * this.cols + x] = row[x] === FLOOR || row[x] === YARD ? 0 : SOLID;
    });
    this.doors = layout.doors.map((def) => ({ def, state: def.open ? 'open' : 'closed', hp: def.hp ?? Infinity }));
    this.doors.forEach((_, i) => this.stamp(i));
  }

  private stamp(i: number): void {
    const { def, state } = this.doors[i];
    for (let y = def.cy; y < def.cy + def.h; y++) for (let x = def.cx; x < def.cx + def.w; x++) this.cells[y * this.cols + x] = state === 'closed' ? i + 2 : 0;
  }

  cellX(x: number): number {
    return Math.floor((x - this.originX) / CELL);
  }

  cellY(y: number): number {
    return Math.floor((y - this.originY) / CELL);
  }

  /** 막힌 칸인가 (맵 밖은 막힘) */
  blocked(cx: number, cy: number): boolean {
    return cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows || this.cells[cy * this.cols + cx] !== 0;
  }

  blockedAt(x: number, y: number): boolean {
    return this.blocked(this.cellX(x), this.cellY(y));
  }

  /** 이 칸을 막고 있는 닫힌 문의 index (없으면 -1) */
  doorAt(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return -1;
    return Math.max(-1, this.cells[cy * this.cols + cx] - 2);
  }

  doorIndex(id: string): number {
    return this.doors.findIndex((d) => d.def.id === id);
  }

  /** 문을 열거나 닫는다. 부서진 문은 움직이지 않는다. 바뀌었으면 true */
  setDoor(id: string, open: boolean): boolean {
    const i = this.doorIndex(id);
    const d = this.doors[i];
    if (!d || d.state === 'broken' || d.state === (open ? 'open' : 'closed')) return false;
    d.state = open ? 'open' : 'closed';
    if (!open) d.hp = d.def.hp ?? Infinity; // 다시 닫은 문은 새 내구로 선다
    this.stamp(i);
    this.revision += 1;
    return true;
  }

  /** 닫힌 문을 두드린다. 부서졌으면 true */
  damageDoor(i: number, amount: number): boolean {
    const d = this.doors[i];
    if (!d || d.state !== 'closed' || !Number.isFinite(d.hp)) return false;
    d.hp -= amount;
    if (d.hp > 0) return false;
    d.hp = 0;
    d.state = 'broken';
    this.stamp(i);
    this.revision += 1;
    return true;
  }

  /** 원이 막힌 칸과 겹치면 밀어낸다. 마지막으로 닿은 닫힌 문의 index 를 돌려준다 (없으면 -1) */
  pushOut(o: { x: number; y: number }, r: number): number {
    let door = -1;
    for (let pass = 0; pass < 3; pass++) {
      const x0 = this.cellX(o.x - r);
      const x1 = this.cellX(o.x + r);
      const y0 = this.cellY(o.y - r);
      const y1 = this.cellY(o.y + r);
      let moved = false;
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          if (!this.blocked(cx, cy)) continue;
          const l = this.originX + cx * CELL;
          const t = this.originY + cy * CELL;
          const nx = Math.max(l, Math.min(o.x, l + CELL));
          const ny = Math.max(t, Math.min(o.y, t + CELL));
          const dx = o.x - nx;
          const dy = o.y - ny;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r - 1e-6) continue;
          moved = true;
          const hit = this.doorAt(cx, cy);
          if (hit >= 0) door = hit;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2);
            o.x = nx + (dx / d) * r;
            o.y = ny + (dy / d) * r;
          } else this.eject(o, r, cx, cy);
        }
      }
      if (!moved) break;
    }
    // 문이 몸 위로 닫히는 등 밀어낼 곳이 없으면 가장 가까운 빈자리로 옮긴다
    if (this.blockedAt(o.x, o.y)) Object.assign(o, this.findClear(o.x, o.y, r));
    return door;
  }

  /** 중심이 막힌 칸 안에 있을 때: 열린 이웃 쪽 가장 가까운 변으로 뺀다 */
  private eject(o: { x: number; y: number }, r: number, cx: number, cy: number): void {
    const l = this.originX + cx * CELL;
    const t = this.originY + cy * CELL;
    let best = Infinity;
    let bx = o.x;
    let by = o.y;
    const consider = (blocked: boolean, x: number, y: number): void => {
      const c = Math.abs(x - o.x) + Math.abs(y - o.y);
      if (blocked || c >= best) return;
      best = c;
      bx = x;
      by = y;
    };
    consider(this.blocked(cx - 1, cy), l - r, o.y);
    consider(this.blocked(cx + 1, cy), l + CELL + r, o.y);
    consider(this.blocked(cx, cy - 1), o.x, t - r);
    consider(this.blocked(cx, cy + 1), o.x, t + CELL + r);
    o.x = bx;
    o.y = by;
  }

  /** 선분이 막힌 칸을 지나지 않는가 (칸 단위로 따라간다). 모서리를 스치는 것은 지나간 것으로 본다 */
  clear(x0: number, y0: number, x1: number, y1: number): boolean {
    let cx = this.cellX(x0);
    let cy = this.cellY(y0);
    const ex = this.cellX(x1);
    const ey = this.cellY(y1);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const ix = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
    const iy = dy !== 0 ? Math.abs(CELL / dy) : Infinity;
    let tx = dx !== 0 ? (this.originX + (dx > 0 ? cx + 1 : cx) * CELL - x0) / dx : Infinity;
    let ty = dy !== 0 ? (this.originY + (dy > 0 ? cy + 1 : cy) * CELL - y0) / dy : Infinity;
    for (let n = Math.abs(ex - cx) + Math.abs(ey - cy); ; n--) {
      if (this.blocked(cx, cy)) return false;
      if (n <= 0) return true;
      if (tx < ty) {
        cx += sx;
        tx += ix;
      } else {
        cy += sy;
        ty += iy;
      }
    }
  }

  /** 반경 r 원이 폭을 유지한 채 곧장 갈 수 있는가 (양옆 선 두 개로 근사) */
  clearWide(x0: number, y0: number, x1: number, y1: number, r: number): boolean {
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d < 1e-6) return true;
    const ox = (-(y1 - y0) / d) * r;
    const oy = ((x1 - x0) / d) * r;
    return this.clear(x0 + ox, y0 + oy, x1 + ox, y1 + oy) && this.clear(x0 - ox, y0 - oy, x1 - ox, y1 - oy);
  }

  /** 반경 r 이 비어 있는가 (사각형으로 넉넉히 본다) */
  roomFor(x: number, y: number, r: number): boolean {
    for (let cy = this.cellY(y - r); cy <= this.cellY(y + r); cy++) for (let cx = this.cellX(x - r); cx <= this.cellX(x + r); cx++) if (this.blocked(cx, cy)) return false;
    return true;
  }

  /** (x, y)에서 가장 가까운, 반경 r 이 비어 있는 자리 (항상 같은 차례로 훑는다) */
  findClear(x: number, y: number, r: number): { x: number; y: number } {
    if (this.roomFor(x, y, r)) return { x, y };
    for (let ring = 1; ring < 80; ring++) {
      const n = 8 * ring;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const px = x + Math.cos(a) * ring * (CELL / 2);
        const py = y + Math.sin(a) * ring * (CELL / 2);
        if (this.roomFor(px, py, r)) return { x: px, y: py };
      }
    }
    return { x, y };
  }
}
