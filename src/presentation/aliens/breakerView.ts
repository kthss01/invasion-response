// 돌진 예고 띠(선봉 돌파체와 돌파체가 함께 쓴다)와 돌파체의 바닥 표시 (03 3.5 B2): 노리는 대원의 발밑 꺾쇠, 돌진 자취.
// 상태(Enemy.breach)를 읽기만 한다. 규칙은 simulation/breakers.ts.
import { COLORS } from '../../content/content';
import { PIXEL } from '../../content/visuals';
import type { RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';

const P = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / P) * P;
type InView = (x: number, y: number, m: number) => boolean;

/** 붉은 직선 예고: 몸 폭의 띠가 끝까지 차오르면 돌진한다. progress 0~1 */
export function drawDashLane(ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, dirY: number, len: number, radius: number, progress: number): void {
  const w = radius * 2;
  const head = radius * 0.6;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dirY, dirX));
  ctx.fillStyle = 'rgba(255, 61, 110, 0.16)';
  ctx.fillRect(0, -w / 2, len, w);
  ctx.fillStyle = 'rgba(255, 61, 110, 0.35)';
  ctx.fillRect(0, -w / 2, len * Math.max(0, Math.min(1, progress)), w);
  ctx.strokeStyle = COLORS.telegraph;
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(0, -w / 2, len, w);
  ctx.setLineDash([]);
  // 화살촉
  ctx.fillStyle = COLORS.telegraph;
  ctx.beginPath();
  ctx.moveTo(len + head, 0);
  ctx.lineTo(len, -head * 0.75);
  ctx.lineTo(len, head * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 노리는 대원의 발밑: 안쪽을 향한 진홍 꺾쇠 넷. 돌진을 예고하면 바짝 조인다 */
function lockMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const arm = P * 4;
  for (const [pad, color] of [[P, '#07070c'], [0, COLORS.telegraph]] as const) {
    ctx.fillStyle = color;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = snap(x + sx * r);
        const cy = snap(y + sy * r * 0.62);
        ctx.fillRect((sx > 0 ? cx - arm : cx) - pad, cy - pad, arm + P + pad * 2, P + pad * 2);
        ctx.fillRect(cx - pad, (sy > 0 ? cy - arm : cy) - pad, P + pad * 2, arm + P + pad * 2);
      }
    }
  }
}

/** 몸보다 아래에 그린다 */
export function drawBreakerGround(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView): void {
  const c = state.balance.breaker;
  /** 노리는 대원 → 돌진 예고 중인가. 여러 마리가 한 대원을 노려도 표시는 하나다 */
  let marks: Map<number, boolean> | null = null;
  for (const e of state.enemies) {
    const b = e.breach;
    if (!b || !e.alive) continue;
    if (b.target >= 0) (marks ??= new Map()).set(b.target, (marks.get(b.target) ?? false) || b.phase === 'aim');
    if (!inView(e.x, e.y, c.dashDistance + 60)) continue;
    if (b.phase === 'aim') drawDashLane(ctx, e.x, e.y, b.dirX, b.dirY, c.dashDistance, e.radius, 1 - b.timer / c.aimTime);
    else if (b.phase === 'dash') {
      // 지나온 길에 남는 먼지와 진홍 줄. 지나온 거리보다 길게 끌지 않는다
      const back = Math.min(110, c.dashDistance - b.left);
      for (let d = 10; d < back; d += 10) {
        const k = 1 - d / 110;
        for (const s of [-1, 0, 1]) {
          const side = s * e.radius * 0.7;
          const n = s === 0 ? 2 : 3;
          ctx.fillStyle = s === 0 ? `rgba(255, 61, 110, ${0.7 * k})` : `rgba(150, 140, 130, ${0.6 * k})`;
          ctx.fillRect(snap(e.x - b.dirX * d - b.dirY * side) - P, snap(e.y - b.dirY * d + b.dirX * side) - P, P * n, P * n);
        }
      }
    }
  }
  if (!marks) return;
  for (const [i, aiming] of marks) {
    const s = state.squad[i];
    if (!s || s.state !== 'active') continue;
    const pulse = aiming || visualSettings().reduceMotion || Math.floor(time * 3) % 2 ? 0 : P;
    lockMark(ctx, s.x, s.y + s.radius * 0.5, s.radius + (aiming ? 6 : 12) + pulse);
  }
}
