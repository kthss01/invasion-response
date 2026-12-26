// 일반 작전 전용 목표 표시 (docs/design/11-missions-and-maps.md 3.1) : 확산 저지의 전원 장치·본체, 호송의 차량과 막힌 길.
// 물체 그림은 missionArt/ 의 픽셀 모형이고, 여기서는 상태에 맞는 모습을 고르고 머무는 구역·길·막대를 그린다.
// objectiveView.ts 가 카메라 변환이 걸린 상태에서 부른다. 상태를 읽기만 하고 애니메이션은 시뮬레이션 시간을 쓴다.
import { OBJECTIVE_COLORS } from '../content/visuals';
import { drawDefendUnder } from './arenaView';
import { coreExposed, type DefuseObjectiveState } from '../simulation/defuse';
import { escortGoal, type EscortObjectiveState } from '../simulation/escort';
import { holdFrac, type HoldPoint } from '../simulation/holdPoint';
import type { RaidObjectiveState } from '../simulation/raid';
import { ticksPerSecond, type RunState } from '../simulation/state';
import { visualSettings } from './visualSettings';
import { drawBeam, drawIcon, drawMarkedBar, drawModel, drawShield, drawSmoke, quarterOf } from './missionArt/view';

const GOAL = OBJECTIVE_COLORS.goal;
const DONE = OBJECTIVE_COLORS.extract;
const DANGER = '#ff6b4a';

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

/** 머무는 구역: 점선 원과, 머문 만큼 차오르는 호 */
export function drawHoldZone(ctx: CanvasRenderingContext2D, p: HoldPoint, radius: number, color: string, time: number): void {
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

/** 전원 장치: 켜짐(핵이 떠서 뛴다) → 꺼짐(뿔이 처지고 핵이 떨어진다). 확산을 막지 못하면 부서진 모습 */
function drawNode(ctx: CanvasRenderingContext2D, n: HoldPoint, active: boolean, failed: boolean, time: number): void {
  drawModel(ctx, failed ? 'nodeDestroyed' : n.done ? 'nodeOff' : 'nodeOn', n.x, n.y, time, 1.2, 1); // 두 뿔이 좌우로 벌어져 보이는 쪽
  if (active) drawIcon(ctx, 'target', n.x, n.y - 58);
}

/** 확산기 본체: 전원이 남으면 껍질이 닫히고 보호막이 덮는다. 풀리면 벌어진다. 남은 시간이 줄수록 핵이 부풀고 빠르게 뛴다 */
function drawCore(ctx: CanvasRenderingContext2D, o: DefuseObjectiveState, tps: number, time: number): void {
  const { x, y, done } = o.core;
  if (o.failed) return drawModel(ctx, 'coreDestroyed', x, y);
  if (done) return drawModel(ctx, 'coreOff', x, y);
  const urgency = 1 - Math.min(1, o.leftTicks / tps / o.def.startTime);
  const swell = urgency < 0.4 ? 0 : urgency < 0.75 ? 1 : 2;
  const exposed = coreExposed(o);
  drawModel(ctx, exposed ? CORE_OPEN[swell] : CORE_SHUT[swell], x, y, time, 0.8 + swell * 0.7);
  if (exposed) drawIcon(ctx, 'target', x, y - 74);
  else drawShield(ctx, x, y - 10, time);
}
const CORE_OPEN = ['coreOpen0', 'coreOpen1', 'coreOpen2'] as const;
const CORE_SHUT = ['coreShielded', 'coreShielded1', 'coreShielded2'] as const;

/** 막힌 길: 절반 넘게 치우면 더미가 줄고, 다 치우면 길가로 밀린 납작한 조각만 남는다 */
function drawBlock(ctx: CanvasRenderingContext2D, b: HoldPoint, quarter: number): void {
  drawModel(ctx, b.done ? 'blockCleared' : holdFrac(b) >= 0.5 ? 'blockHalf' : 'block', b.x, b.y, 0, 0, quarter);
}

const TRUCK_MOVE = ['truck0', 'truck1', 'truck2'] as const;
const TRUCK_HALT = ['truckHalt0', 'truckHalt1', 'truckHalt2'] as const;

/** 호송 차량: 가는 중(전조등·바퀴) · 멈춤(깜빡이는 등, 막대 옆 세모 표지) · 손상 두 단계 · 부서짐. 판정 반경 30 은 그대로다 */
function drawVehicle(ctx: CanvasRenderingContext2D, o: EscortObjectiveState, quarter: number, time: number): void {
  const v = o.vehicle;
  if (o.failed) {
    drawModel(ctx, 'truckWreck', v.x, v.y, 0, 0, quarter);
    drawSmoke(ctx, v.x, v.y - 16, time, 5, true);
    return;
  }
  const f = v.hp / v.maxHp;
  const damage = f > 0.66 ? 0 : f > 0.35 ? 1 : 2;
  const halted = v.halt !== null || o.arrived;
  if (!halted) drawBeam(ctx, v.x, v.y, quarter);
  drawModel(ctx, (halted ? TRUCK_HALT : TRUCK_MOVE)[damage], v.x, v.y, time, halted ? 1.5 : 3, quarter);
  if (damage > 0) drawSmoke(ctx, v.x + o.dirX * 22, v.y + o.dirY * 14 - 20, time, damage * 2, damage === 2);
}

function drawEscortUnder(ctx: CanvasRenderingContext2D, o: EscortObjectiveState, time: number, inView: (p: { x: number; y: number }) => boolean): void {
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
  const quarter = quarterOf(o.dirX, o.dirY);
  for (const b of o.blocks) {
    if (!inView(b)) continue;
    if (!b.done && !o.failed) drawHoldZone(ctx, b, o.def.clearRadius, GOAL, time);
    drawBlock(ctx, b, quarter);
    if (!b.done && !o.failed) drawIcon(ctx, 'clear', b.x, b.y - (quarter % 2 === 0 ? 62 : 46));
  }
  if (!inView(v)) return;
  drawVehicle(ctx, o, quarter, time);
  if (o.arrived || o.failed) return;
  const f = v.hp / v.maxHp;
  drawMarkedBar(ctx, 'guard', v.x, v.y - 58, 64, f, f > 0.35 ? DONE : DANGER);
  if (v.halt !== null) drawIcon(ctx, 'halt', v.x + 46, v.y - 55);
}

const CONSOLE = ['raidConsole0', 'raidConsole1', 'raidConsole2'] as const;

/** 비행체 돌입: 제어반과 머무는 구역. 켜짐 → 끄는 중(심이 뽑혀 올라오고 화면이 하나씩 고꾸라진다) → 꺼짐 */
function drawRaidUnder(ctx: CanvasRenderingContext2D, o: RaidObjectiveState, time: number, inView: (p: { x: number; y: number }) => boolean): void {
  const hatch = o.hatch;
  if (hatch && inView(hatch)) {
    if (!hatch.done) drawHoldZone(ctx, hatch, o.def.hatch!.holdRadius, GOAL, time);
    // 출입구 제어 패널: 땅에 박힌 작은 기둥과 비스듬한 화면. 잠겨 있으면 주황으로 깜빡이고, 열고 나면 차분한 빛으로 남는다
    const r = (ax: number, ay: number, aw: number, ah: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(hatch.x + ax * 2, hatch.y + ay * 2, aw * 2, ah * 2);
    };
    const on = hatch.done || visualSettings().reduceMotion || Math.floor(time * 2) % 2 === 0;
    const screen = hatch.done ? '#9fd6e6' : on ? '#ffb45a' : '#b8641e';
    ctx.globalAlpha = 0.4;
    r(-6, 5, 13, 3, '#000000');
    ctx.globalAlpha = 1;
    r(-3, -2, 6, 8, '#0b0c11');
    r(-2, -2, 4, 7, '#3a3d4a');
    r(-2, -2, 1, 7, '#5a5e70');
    r(-7, -10, 14, 9, '#0b0c11');
    r(-6, -9, 12, 7, '#4a4e5e');
    r(-6, -9, 12, 1, '#8a90a6');
    r(-5, -7, 7, 4, '#10141c');
    r(-4, -6, 5, 2, screen);
    r(3, -7, 2, 1, screen);
    r(3, -5, 2, 1, '#8a90a6');
    r(3, -3, 2, 1, hatch.done ? '#5a5e70' : screen);
    if (!hatch.done) drawIcon(ctx, 'target', hatch.x, hatch.y - 38);
  }
  for (const c of o.consoles) {
    if (!inView(c)) continue;
    if (!c.done && (!hatch || hatch.done)) drawHoldZone(ctx, c, o.def.holdRadius, GOAL, time);
    const cutting = c.ticks > 0;
    drawModel(ctx, c.done ? 'raidConsoleOff' : CONSOLE[cutting ? (holdFrac(c) < 0.5 ? 1 : 2) : 0], c.x, c.y, time, cutting ? 2 : 1, 1);
    if (!c.done) drawIcon(ctx, 'target', c.x, c.y - 66);
  }
}

export function drawFieldObjectiveUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const o = state.objective;
  if (o.kind === 'defend') drawDefendUnder(ctx, state, o, time);
  // 화면에서 먼 물체는 그리지도 굽지도 않는다 (여유 180 = 머무는 구역 반경 + 그림 반쪽)
  const { viewWidth, viewHeight } = state.balance.world;
  const inView = (p: { x: number; y: number }): boolean => Math.abs(p.x - state.player.x) < viewWidth / 2 + 180 && Math.abs(p.y - state.player.y) < viewHeight / 2 + 180;
  if (o.kind === 'escort') drawEscortUnder(ctx, o, time, inView);
  if (o.kind === 'raid') drawRaidUnder(ctx, o, time, inView);
  if (o.kind !== 'defuse') return;
  const exposed = coreExposed(o);
  for (const n of o.nodes) {
    if (!inView(n)) continue;
    const active = !n.done && !exposed && !o.failed;
    if (active) drawHoldZone(ctx, n, o.def.holdRadius, GOAL, time);
    drawNode(ctx, n, active, o.failed, time);
  }
  if (!inView(o.core)) return;
  if (exposed && !o.core.done && !o.failed) drawHoldZone(ctx, o.core, o.def.holdRadius, DANGER, time);
  else if (o.core.done) {
    circle(ctx, o.core.x, o.core.y, 60);
    ctx.lineWidth = 2;
    ctx.strokeStyle = DONE;
    ctx.stroke();
  }
  drawCore(ctx, o, ticksPerSecond(state.balance), time);
}
