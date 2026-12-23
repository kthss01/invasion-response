// 군중 역할 표시 (03 3.6.4·3.6.7). 상태를 읽기만 한다.
// 무리장 몸(띠 2줄·볏·1.2배), 굳은 무리원, 갑주가 깨지는 순간은 외계인 그림(aliens/, alien-art 95cab10)이 pack·armorBroken 으로 그린다.
// 여기서는 무리원과 무리장을 잇는 1px 자홍 선, 보수 드론의 흰 점선 수리 빔(03 3.5 F1),
// 통제체의 정신 교란 예고 자홍 선(03 2.7 정신 계열 = 자홍), 측면 우회 중인 추진 척후체 뒤의 짧은 분사 꼬리(30° 는 몸 방향만으로는 곧장 오는 것과 구분이 어려워 진행 방향을 보여 준다)를 그린다.
import { isPackLeader } from '../simulation/crowdRoles';
import type { Enemy, RunState } from '../simulation/state';

const MAGENTA = '#e05cff';

const leaders = new Map<number, Enemy>();

/** 적 몸 위에 덧그린다 (카메라 변환이 걸린 상태) */
export function drawCrowdRoles(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: (x: number, y: number, m: number) => boolean): void {
  drawRepairBeams(ctx, state, time, inView);
  drawFlankTrails(ctx, state, inView);
  drawMindLines(ctx, state, time);
  if (!state.crowd) return;
  leaders.clear();
  for (const e of state.enemies) if (e.alive && isPackLeader(e)) leaders.set(e.id, e);
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = MAGENTA;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  for (const e of state.enemies) {
    const p = e.pack;
    if (!e.alive || !p || p.leaderId === e.id || p.leaderId < 0) continue;
    const l = leaders.get(p.leaderId);
    if (!l || (!inView(e.x, e.y, 20) && !inView(l.x, l.y, 20))) continue;
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(e.x, e.y);
  }
  ctx.stroke();
  ctx.restore();
}

const byId = new Map<number, Enemy>();

/** 보수 드론 → 고치는 기계: 흰 점선 (초록은 후송 색이라 쓰지 않는다) */
function drawRepairBeams(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: (x: number, y: number, m: number) => boolean): void {
  let any = false;
  for (const e of state.enemies) if (e.alive && e.drone && e.drone.repairingId >= 0) any = true;
  if (!any) return;
  byId.clear();
  for (const e of state.enemies) if (e.alive && e.role !== 'repair_drone' && (e.role === 'outpost_spire' || e.role === 'walker')) byId.set(e.id, e);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.lineDashOffset = -time * 24;
  ctx.beginPath();
  for (const e of state.enemies) {
    const id = e.alive && e.drone ? e.drone.repairingId : -1;
    const m = id >= 0 ? byId.get(id) : undefined;
    if (!m || (!inView(e.x, e.y, 20) && !inView(m.x, m.y, m.radius))) continue;
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(m.x, m.y);
  }
  ctx.stroke();
  ctx.restore();
}

/** 측면 우회 중(곧장 달려들기 전)인 추진 척후체: 몸 뒤로 진행 방향을 따라 주황 분사 꼬리 */
function drawFlankTrails(ctx: CanvasRenderingContext2D, state: RunState, inView: (x: number, y: number, m: number) => boolean): void {
  const straight = state.balance.crowdRoles.flank.straightDistance;
  if (state.balance.crowdRoles.flank.angleDeg <= 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (const e of state.enemies) {
    if (!e.alive || !e.flankSide || e.moveAngle === undefined || !inView(e.x, e.y, 30)) continue;
    // 곧장 달려드는 거리 안이면 그리지 않는다 (가장 가까운 대원 기준)
    let near = Infinity;
    for (const s of state.squad) if (s.state === 'active') near = Math.min(near, Math.hypot(s.x - e.x, s.y - e.y));
    if (near <= straight) continue;
    const bx = -Math.cos(e.moveAngle);
    const by = -Math.sin(e.moveAngle);
    const len = e.radius * 2.2;
    const g = ctx.createLinearGradient(e.x + bx * e.radius * 0.6, e.y + by * e.radius * 0.6, e.x + bx * len, e.y + by * len);
    g.addColorStop(0, 'rgba(255,179,71,0.75)');
    g.addColorStop(1, 'rgba(255,179,71,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(e.x + bx * e.radius * 0.6, e.y + by * e.radius * 0.6);
    ctx.lineTo(e.x + bx * len, e.y + by * len);
    ctx.stroke();
  }
  ctx.restore();
}

/** 통제체 → 노리는 대원: 자홍 선, 예고가 끝날수록 굵고 진해진다 */
function drawMindLines(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const aim = state.balance.controller.aimTime;
  let started = false;
  for (const e of state.enemies) {
    const m = e.mind;
    if (!e.alive || !m || m.phase !== 'aim') continue;
    const s = state.squad[m.target];
    if (!s) continue;
    if (!started) {
      ctx.save();
      ctx.strokeStyle = MAGENTA;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -time * 40;
      started = true;
    }
    const k = 1 - Math.max(0, m.timer) / aim;
    ctx.globalAlpha = 0.45 + 0.5 * k;
    ctx.lineWidth = 1 + k * 1.5;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
  }
  if (started) ctx.restore();
}
