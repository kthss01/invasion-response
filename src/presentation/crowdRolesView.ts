// 군중 역할 표시 (03 3.6.4·3.6.7). 상태를 읽기만 한다.
// 무리장 몸(띠 2줄·볏·1.2배), 굳은 무리원, 갑주가 깨지는 순간은 외계인 그림(aliens/, alien-art 95cab10)이 pack·armorBroken 으로 그린다.
// 여기서는 무리원과 무리장을 잇는 1px 자홍 선과 보수 드론의 흰 점선 수리 빔(03 3.5 F1)을 그린다.
import { isPackLeader } from '../simulation/crowdRoles';
import type { Enemy, RunState } from '../simulation/state';

const MAGENTA = '#e05cff';

const leaders = new Map<number, Enemy>();

/** 적 몸 위에 덧그린다 (카메라 변환이 걸린 상태) */
export function drawCrowdRoles(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: (x: number, y: number, m: number) => boolean): void {
  drawRepairBeams(ctx, state, time, inView);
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
