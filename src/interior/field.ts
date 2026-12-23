// 길 찾기: 목적지에서 맵 전체로 거리를 퍼뜨려 두고(흐름장), 적은 자기 칸에서 거리가 줄어드는 이웃으로 간다.
// 적 수와 상관없이 목적지마다 한 번만 계산한다. 목적지 칸이나 문이 바뀌지 않으면 다시 계산하지 않는다.
import type { WallGrid } from './grid';
import { CELL } from './layout';

export const UNREACHABLE = 0x7fffffff;
const STRAIGHT = 5;
const DIAGONAL = 7;
/** 벽에 붙은 칸을 지나는 추가 비용: 무리가 벽과 모서리를 긁지 않고 통로 가운데로 간다 */
const NEAR_WALL = 3;
/** 부술 수 있는 닫힌 문을 지나는 추가 비용: 이보다 짧게 돌아갈 길이 있으면 돌아가고, 없으면 문을 두드리러 간다 */
const DOOR = 50;
const BUCKETS = 64; // 한 걸음의 최대 비용(7 + 3 + 50)보다 커야 한다

export class PathField {
  readonly dist: Int32Array;
  /** 칸마다 들어갈 때의 추가 비용. -1 은 지나갈 수 없음 */
  private readonly extra: Int16Array;
  private readonly buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  private revision = 0;
  private goal = -1;
  /** 다시 계산한 횟수 (측정용) */
  builds = 0;

  constructor(private readonly grid: WallGrid) {
    this.dist = new Int32Array(grid.cols * grid.rows).fill(UNREACHABLE);
    this.extra = new Int16Array(grid.cols * grid.rows);
  }

  /** 목적지를 (x, y)로 맞춘다. 칸도 문도 그대로면 아무것도 하지 않는다 */
  update(x: number, y: number): void {
    const g = this.grid;
    const cx = g.cellX(x);
    const cy = g.cellY(y);
    if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return;
    const goal = cy * g.cols + cx;
    if (goal === this.goal && this.revision === g.revision) return;
    if (this.revision !== g.revision) this.readGrid();
    this.goal = goal;
    this.flood(goal);
    this.builds += 1;
  }

  private readGrid(): void {
    const g = this.grid;
    this.revision = g.revision;
    for (let y = 0; y < g.rows; y++) {
      for (let x = 0; x < g.cols; x++) {
        const i = y * g.cols + x;
        if (g.blocked(x, y)) {
          const d = g.doorAt(x, y);
          this.extra[i] = d >= 0 && Number.isFinite(g.doors[d].hp) ? DOOR : -1;
          continue;
        }
        this.extra[i] = g.blocked(x - 1, y) || g.blocked(x + 1, y) || g.blocked(x, y - 1) || g.blocked(x, y + 1) ? NEAR_WALL : 0;
      }
    }
  }

  /** 정수 비용 버킷 다익스트라. 맵 가장자리는 항상 벽이라 경계 검사가 필요 없다(목적지 칸이 가장자리면 이웃을 거른다) */
  private flood(goal: number): void {
    const { dist, extra, buckets } = this;
    const { cols, rows } = this.grid;
    dist.fill(UNREACHABLE);
    for (const q of buckets) q.length = 0;
    dist[goal] = 0;
    buckets[0].push(goal);
    let left = 1;
    for (let d = 0; left > 0; d++) {
      const q = buckets[d % BUCKETS];
      for (let k = 0; k < q.length; k++) {
        const c = q[k];
        left -= 1;
        if (dist[c] !== d) continue;
        const x = c % cols;
        const y = (c / cols) | 0;
        for (let v = -1; v <= 1; v++) {
          for (let u = -1; u <= 1; u++) {
            if ((u === 0 && v === 0) || x + u < 0 || y + v < 0 || x + u >= cols || y + v >= rows) continue;
            const o = c + v * cols + u;
            if (extra[o] < 0) continue;
            const diagonal = u !== 0 && v !== 0;
            if (diagonal && (extra[c + u] < 0 || extra[c + v * cols] < 0)) continue; // 모서리를 가로지르지 않는다
            const nd = d + (diagonal ? DIAGONAL : STRAIGHT) + extra[o];
            if (nd >= dist[o]) continue;
            dist[o] = nd;
            buckets[nd % BUCKETS].push(o);
            left += 1;
          }
        }
      }
      q.length = 0;
    }
  }

  /** (x, y)에서 목적지까지 길이 어림값 (월드 단위). 닿을 수 없으면 Infinity */
  lengthFrom(x: number, y: number): number {
    const g = this.grid;
    const cx = g.cellX(x);
    const cy = g.cellY(y);
    if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return Infinity;
    const d = this.dist[cy * g.cols + cx];
    return d === UNREACHABLE ? Infinity : (d / STRAIGHT) * CELL;
  }

  /** 다음에 갈 방향(단위 벡터)을 out 에 쓴다. 이미 목적지 칸이거나 길이 없으면 false */
  direction(x: number, y: number, out: { x: number; y: number }): boolean {
    const g = this.grid;
    const cx = g.cellX(x);
    const cy = g.cellY(y);
    if (cx < 1 || cy < 1 || cx >= g.cols - 1 || cy >= g.rows - 1) return false;
    const { dist, extra } = this;
    const here = cy * g.cols + cx;
    let best = extra[here] < 0 ? UNREACHABLE : dist[here];
    let bu = 0;
    let bv = 0;
    for (let v = -1; v <= 1; v++) {
      for (let u = -1; u <= 1; u++) {
        if (u === 0 && v === 0) continue;
        const o = here + v * g.cols + u;
        if (extra[o] < 0 || dist[o] === UNREACHABLE) continue;
        const diagonal = u !== 0 && v !== 0;
        if (diagonal && (extra[here + u] < 0 || extra[here + v * g.cols] < 0)) continue;
        const cost = dist[o] + (diagonal ? DIAGONAL - STRAIGHT : 0);
        if (cost >= best) continue;
        best = cost;
        bu = u;
        bv = v;
      }
    }
    if (bu === 0 && bv === 0) return false;
    const dx = g.originX + (cx + bu + 0.5) * CELL - x;
    const dy = g.originY + (cy + bv + 0.5) * CELL - y;
    const d = Math.hypot(dx, dy) || 1;
    out.x = dx / d;
    out.y = dy / d;
    return true;
  }
}
