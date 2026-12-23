// 일반 작전 전용 목표 표시 (docs/design/11-missions-and-maps.md 3.1) [잠정, 벡터 임시 그림]: 확산 저지의 전원 장치·본체.
// objectiveView.ts 가 카메라 변환이 걸린 상태에서 부른다. 상태를 읽기만 하고 애니메이션은 시뮬레이션 시간을 쓴다.
import { OBJECTIVE_COLORS } from '../content/visuals';
import { coreExposed, type DefuseObjectiveState } from '../simulation/defuse';
import { holdFrac, type HoldPoint } from '../simulation/holdPoint';
import { ticksPerSecond, type RunState } from '../simulation/state';

const GOAL = OBJECTIVE_COLORS.goal;
const DONE = OBJECTIVE_COLORS.extract;
const DANGER = '#ff6b4a';

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

/** 머무는 구역: 점선 원과, 머문 만큼 차오르는 호 */
function drawHoldZone(ctx: CanvasRenderingContext2D, p: HoldPoint, radius: number, color: string, time: number): void {
  circle(ctx, p.x, p.y, radius);
  ctx.fillStyle = 'rgba(255, 209, 102, 0.07)';
  ctx.fill();
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -time * 16;
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.75;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  if (p.ticks <= 0) return;
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * holdFrac(p));
  ctx.lineWidth = 5;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** 전원 장치: 네모난 받침과 기둥. 켜져 있으면 끝이 깜빡이고, 꺼지면 어둡다 */
function drawNode(ctx: CanvasRenderingContext2D, n: HoldPoint, active: boolean, time: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(n.x - 18, n.y + 6, 36, 12);
  ctx.fillStyle = '#2b2f38';
  ctx.fillRect(n.x - 16, n.y - 4, 32, 18);
  ctx.fillStyle = n.done ? '#4a4f58' : '#6b5a7e';
  ctx.fillRect(n.x - 8, n.y - 30, 16, 30);
  ctx.fillStyle = n.done ? '#23262d' : active && Math.floor(time * 4) % 2 === 0 ? '#ffffff' : DANGER;
  ctx.fillRect(n.x - 6, n.y - 38, 12, 8);
}

/** 확산기 본체: 큰 받침 위의 구. 남은 시간이 줄수록 크게 부풀고 빠르게 뛴다 */
function drawCore(ctx: CanvasRenderingContext2D, o: DefuseObjectiveState, tps: number, time: number): void {
  const { x, y } = o.core;
  const urgency = o.core.done ? 0 : 1 - Math.min(1, o.leftTicks / tps / o.def.startTime);
  const beat = o.core.done ? 0 : Math.sin(time * (3 + urgency * 9)) * 2;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x - 40, y + 14, 80, 16);
  ctx.fillStyle = '#2b2f38';
  ctx.fillRect(x - 36, y - 6, 72, 32);
  circle(ctx, x, y - 16, 24 + urgency * 8 + beat);
  ctx.fillStyle = o.core.done ? '#4a4f58' : '#8d3fae';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = o.core.done ? '#6b7280' : coreExposed(o) ? GOAL : OBJECTIVE_COLORS.shield;
  ctx.stroke();
  // 전원이 남아 있으면 보호막이 덮고 있다
  if (!coreExposed(o)) {
    circle(ctx, x, y - 8, 52);
    ctx.fillStyle = 'rgba(127, 212, 255, 0.14)';
    ctx.fill();
    ctx.stroke();
  }
}

export function drawFieldObjectiveUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const o = state.objective;
  if (o.kind !== 'defuse') return;
  const exposed = coreExposed(o);
  for (const n of o.nodes) {
    const active = !n.done && !exposed && !o.failed;
    if (active) drawHoldZone(ctx, n, o.def.holdRadius, GOAL, time);
    drawNode(ctx, n, active, time);
  }
  if (exposed && !o.core.done && !o.failed) drawHoldZone(ctx, o.core, o.def.holdRadius, DANGER, time);
  else if (o.core.done) {
    circle(ctx, o.core.x, o.core.y, 60);
    ctx.lineWidth = 2;
    ctx.strokeStyle = DONE;
    ctx.stroke();
  }
  drawCore(ctx, o, ticksPerSecond(state.balance), time);
}

/** 화면 밖 화살표 대상: 가장 가까운 전원 장치, 필요한 만큼 껐으면 본체 */
export function fieldObjectivePointer(state: RunState): { x: number; y: number; text: string } | null {
  const o = state.objective;
  if (o.kind !== 'defuse' || o.failed || o.core.done) return null;
  if (coreExposed(o)) return { x: o.core.x, y: o.core.y, text: '본체' };
  const p = state.player;
  let best: HoldPoint | null = null;
  let bd = Infinity;
  for (const n of o.nodes) {
    const d = (n.x - p.x) ** 2 + (n.y - p.y) ** 2;
    if (!n.done && d < bd) {
      bd = d;
      best = n;
    }
  }
  return best ? { x: best.x, y: best.y, text: '전원 장치' } : null;
}
