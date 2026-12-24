// 적끼리 겹침 해소. 적이 수백 마리일 때 시뮬레이션에서 가장 무거운 계산이라, 객체를 짝마다 읽지 않고 숫자 배열과 촘촘한 격자로 푼다.
// 짝을 푸는 순서가 결과를 바꾸므로 순서를 지킨다: 목록 순서의 a 마다, 칸은 x → y 순, 칸 안은 목록 순서 (SpatialHash.query 와 같다).
import { isAirborne } from './gliders';
import type { Enemy, RunState } from './state';

const CELL = 64;
/** 격자 한 변의 최대 칸 수. 넘는 곳은 가장자리 칸에 모은다 (거리 검사는 그대로라 놓치는 짝은 없다) */
const MAX_SIDE = 512;

const bodies: Enemy[] = [];
let px = new Float64Array(256);
let py = new Float64Array(256);
let pr = new Float64Array(256);
let ids = new Float64Array(256);
/** 밀리지 않는 몸 (보스, 제압된 포획 대상, 고정된 개체) */
let fixed = new Uint8Array(256);
/** 격자 칸 번호. 공중 강하체는 -1: 밀리는 쪽으로 찾지 않는다 */
let cellOf = new Int32Array(256);
let order = new Int32Array(256);
let start = new Int32Array(1024);

function reserve(n: number): void {
  if (px.length >= n) return;
  const size = n * 2;
  px = new Float64Array(size);
  py = new Float64Array(size);
  pr = new Float64Array(size);
  ids = new Float64Array(size);
  fixed = new Uint8Array(size);
  cellOf = new Int32Array(size);
  order = new Int32Array(size);
}

/** 적끼리 겹침을 가볍게 밀어낸다. 보스는 밀리지 않는다. */
export function separateEnemies(state: RunState): void {
  const strength = state.balance.world.separationStrength;
  const maxR = state.balance.boss.radius;
  reserve(state.enemies.length);
  let n = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const e of state.enemies) {
    if (!e.alive) continue;
    bodies[n] = e;
    px[n] = e.x;
    py[n] = e.y;
    pr[n] = e.radius;
    ids[n] = e.id;
    fixed[n] = e.kind === 'boss' || e.suppressed || e.fixed === true ? 1 : 0;
    cellOf[n] = isAirborne(e) ? -1 : 0;
    if (e.x < x0) x0 = e.x;
    if (e.x > x1) x1 = e.x;
    if (e.y < y0) y0 = e.y;
    if (e.y > y1) y1 = e.y;
    n++;
  }
  if (n === 0) return;

  // 칸별로 모은 목록 (한 x 줄의 칸들이 이어져 있어 y 범위를 한 번에 훑는다)
  const cx0 = Math.floor(x0 / CELL);
  const cy0 = Math.floor(y0 / CELL);
  const w = Math.min(MAX_SIDE, Math.floor(x1 / CELL) - cx0 + 1);
  const h = Math.min(MAX_SIDE, Math.floor(y1 / CELL) - cy0 + 1);
  const cells = w * h;
  if (start.length < cells + 1) start = new Int32Array(cells * 2 + 1);
  else start.fill(0, 0, cells + 1);
  for (let i = 0; i < n; i++) {
    if (cellOf[i] < 0) continue;
    const c = Math.min(w - 1, Math.floor(px[i] / CELL) - cx0) * h + Math.min(h - 1, Math.floor(py[i] / CELL) - cy0);
    cellOf[i] = c;
    start[c + 1]++;
  }
  for (let c = 0; c < cells; c++) start[c + 1] += start[c];
  // 뒤에서부터 채우면 칸 안의 목록 순서가 지켜진다. 끝나면 start[c] 가 칸의 시작, start[c + 1] 이 끝이다
  for (let c = cells; c > 0; c--) start[c] = start[c - 1];
  start[0] = 0;
  for (let i = 0; i < n; i++) if (cellOf[i] >= 0) order[start[cellOf[i] + 1]++] = i;

  for (let a = 0; a < n; a++) {
    const id = ids[a];
    const ra = pr[a];
    const rr0 = ra + maxR;
    // 찾는 범위는 이 적의 차례가 온 순간의 자리에서 정한다
    const ax = px[a];
    const ay = py[a];
    const fromX = Math.max(0, Math.min(w - 1, Math.floor((ax - rr0) / CELL) - cx0));
    const toX = Math.min(w - 1, Math.floor((ax + rr0) / CELL) - cx0);
    const fromY = Math.max(0, Math.min(h - 1, Math.floor((ay - rr0) / CELL) - cy0));
    const toY = Math.min(h - 1, Math.floor((ay + rr0) / CELL) - cy0);
    if (toY < 0) continue;
    for (let cx = fromX; cx <= toX; cx++) {
      const end = start[cx * h + toY + 1];
      for (let k = start[cx * h + fromY]; k < end; k++) {
        const b = order[k];
        if (ids[b] <= id) continue; // 한 쌍은 한 번만 처리
        const dx = px[b] - px[a];
        const dy = py[b] - py[a];
        const rr = ra + pr[b];
        const dSq = dx * dx + dy * dy;
        if (dSq >= rr * rr) continue;
        if (fixed[a] && fixed[b]) continue;
        let d = Math.sqrt(dSq);
        let nx: number;
        let ny: number;
        if (d < 1e-6) {
          // 완전히 겹친 경우 id 기반 결정적 방향
          const ang = (id * 2.399963) % (Math.PI * 2);
          nx = Math.cos(ang);
          ny = Math.sin(ang);
          d = 0;
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        const push = (rr - d) * strength;
        if (fixed[a]) {
          px[b] += nx * push;
          py[b] += ny * push;
        } else if (fixed[b]) {
          px[a] -= nx * push;
          py[a] -= ny * push;
        } else {
          px[a] -= nx * push * 0.5;
          py[a] -= ny * push * 0.5;
          px[b] += nx * push * 0.5;
          py[b] += ny * push * 0.5;
        }
      }
    }
  }

  const grid = state.walls?.grid;
  for (let i = 0; i < n; i++) {
    const e = bodies[i];
    e.x = px[i];
    e.y = py[i];
    if (grid && !e.fixed) grid.pushOut(e, e.radius); // 밀려서 벽에 박힌 몸을 뺀다
  }
  bodies.length = n; // 지난 틱의 적을 붙들고 있지 않는다
}
