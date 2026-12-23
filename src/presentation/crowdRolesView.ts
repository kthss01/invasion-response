// 군중 역할 표시 (03 3.6.4·3.6.7). 상태를 읽기만 한다.
// 무리장 몸(띠 2줄·볏·1.2배), 굳은 무리원, 갑주가 깨지는 순간은 외계인 그림(aliens/, alien-art 95cab10)이 pack·armorBroken 으로 그린다.
// 여기서는 무리원과 무리장을 잇는 1px 자홍 선만 그린다.
import { isPackLeader } from '../simulation/crowdRoles';
import type { Enemy, RunState } from '../simulation/state';

const MAGENTA = '#e05cff';

const leaders = new Map<number, Enemy>();

/** 적 몸 위에 덧그린다 (카메라 변환이 걸린 상태) */
export function drawCrowdRoles(ctx: CanvasRenderingContext2D, state: RunState, _time: number, inView: (x: number, y: number, m: number) => boolean): void {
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
