// 일반 작전 전용 목표 표시 (docs/design/11-missions-and-maps.md 3.1) [잠정, 벡터 임시 그림]: 확산 저지의 전원 장치·본체, 호송의 차량과 막힌 길.
// objectiveView.ts 가 카메라 변환이 걸린 상태에서 부른다. 상태를 읽기만 하고 애니메이션은 시뮬레이션 시간을 쓴다.
import { OBJECTIVE_COLORS } from '../content/visuals';
import { coreExposed, type DefuseObjectiveState } from '../simulation/defuse';
import { escortGoal, type EscortObjectiveState } from '../simulation/escort';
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

/** 막힌 길: 무너진 잔해 더미. 치우면 사라진다 */
function drawBlock(ctx: CanvasRenderingContext2D, x: number, y: number, vertical: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  if (!vertical) ctx.rotate(Math.PI / 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-52, -10, 104, 26);
  for (const [bx, by, w, h, c] of [[-50, -14, 34, 22, '#5d584f'], [-20, -18, 30, 26, '#746d60'], [8, -12, 40, 20, '#4b4740'], [-8, 0, 26, 12, '#8a8272'], [-44, 4, 18, 8, '#3a3732']] as const) {
    ctx.fillStyle = c;
    ctx.fillRect(bx, by, w, h);
  }
  ctx.restore();
}

/** 호송 차량: 위에서 본 화물차. 길이 60, 폭 30 (판정 반경 30) */
function drawVehicle(ctx: CanvasRenderingContext2D, o: EscortObjectiveState, time: number): void {
  const v = o.vehicle;
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(Math.atan2(o.dirY, o.dirX));
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(-32, -13, 66, 32);
  ctx.fillStyle = '#14171c';
  for (const wx of [-24, -10, 18]) for (const wy of [-18, 14]) ctx.fillRect(wx, wy, 10, 4);
  ctx.fillStyle = o.failed ? '#25221f' : '#4e6146';
  ctx.fillRect(-32, -15, 44, 30); // 짐칸
  ctx.fillStyle = o.failed ? '#1a1816' : '#5f7555';
  for (let x = -28; x < 10; x += 10) ctx.fillRect(x, -13, 5, 26); // 덮개 골
  ctx.fillStyle = o.failed ? '#2e2a26' : '#6d7f62';
  ctx.fillRect(14, -13, 18, 26); // 운전석
  ctx.fillStyle = '#26333d';
  ctx.fillRect(24, -10, 5, 20);
  if (!o.failed && v.halt === null) {
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(31, -11, 3, 5);
    ctx.fillRect(31, 6, 3, 5);
  } else if (!o.failed && Math.floor(time * 3) % 2 === 0) {
    ctx.fillStyle = DANGER; // 멈춤 등
    ctx.fillRect(-34, -13, 3, 6);
    ctx.fillRect(-34, 7, 3, 6);
  }
  ctx.restore();
}

function drawEscortUnder(ctx: CanvasRenderingContext2D, o: EscortObjectiveState, time: number): void {
  const v = o.vehicle;
  const goal = escortGoal(o);
  if (!o.arrived && !o.failed) {
    // 남은 길
    ctx.setLineDash([14, 14]);
    ctx.lineDashOffset = -time * 24;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.4)';
    ctx.beginPath();
    ctx.moveTo(v.x, v.y);
    ctx.lineTo(goal.x, goal.y);
    ctx.stroke();
    // 분대가 있어야 하는 범위: 멈췄을 때 붉게
    circle(ctx, v.x, v.y, o.def.escortRadius);
    ctx.lineWidth = 2;
    ctx.strokeStyle = v.halt === 'squad' ? DANGER : 'rgba(255, 209, 102, 0.3)';
    ctx.stroke();
    ctx.setLineDash([]);
    circle(ctx, goal.x, goal.y, 60);
    ctx.strokeStyle = DONE;
    ctx.stroke();
  }
  for (const b of o.blocks) {
    if (b.done) continue;
    if (!o.failed) drawHoldZone(ctx, b, o.def.clearRadius, GOAL, time);
    drawBlock(ctx, b.x, b.y, o.dirY !== 0);
  }
  drawVehicle(ctx, o, time);
  if (o.arrived || o.failed) return;
  const f = v.hp / v.maxHp;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(v.x - 33, v.y - 41, 66, 8);
  ctx.fillStyle = f > 0.35 ? DONE : DANGER;
  ctx.fillRect(v.x - 32, v.y - 40, 64 * f, 6);
}

export function drawFieldObjectiveUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const o = state.objective;
  if (o.kind === 'escort') drawEscortUnder(ctx, o, time);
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

/** 화면 밖 화살표 대상: 확산 저지는 가장 가까운 전원 장치나 본체, 호송은 차량 */
export function fieldObjectivePointer(state: RunState): { x: number; y: number; text: string } | null {
  const o = state.objective;
  if (o.kind === 'escort' && !o.arrived && !o.failed) return { x: o.vehicle.x, y: o.vehicle.y, text: '차량' };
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
