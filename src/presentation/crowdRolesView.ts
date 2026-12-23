// 군중 역할 표시 (03 3.6.4·3.6.7) [잠정, 벡터 임시 그림]. 상태를 읽기만 한다.
// 무리장: 감각 띠 2줄(자홍) + 무리원과 잇는 1px 자홍 선. 굳은 무리원: 회색 막과 끊긴 띠.
// 전용 그림은 alien-art 가 role·pack 상태로 고르게 바꿀 수 있다(같은 상태 필드를 쓰면 된다).
import { isPackLeader } from '../simulation/crowdRoles';
import type { Enemy, RunState } from '../simulation/state';

const MAGENTA = '#e05cff';
const FROZEN = '#9aa3ad';

const leaders = new Map<number, Enemy>();

/** 적 몸 위에 덧그린다 (카메라 변환이 걸린 상태) */
export function drawCrowdRoles(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: (x: number, y: number, m: number) => boolean): void {
  if (!state.crowd) return;
  leaders.clear();
  for (const e of state.enemies) if (e.alive && isPackLeader(e)) leaders.set(e.id, e);
  ctx.save();
  // 무리원 → 무리장 연결선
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
  ctx.globalAlpha = 1;
  // 무리장: 머리 위 감각 띠 2줄 (깜빡이지 않게 고정, 무리원과 구분)
  for (const l of leaders.values()) {
    if (!inView(l.x, l.y, l.radius + 12)) continue;
    const w = l.radius * 1.1;
    const y0 = l.y - l.radius - 6;
    ctx.fillStyle = MAGENTA;
    ctx.fillRect(Math.round(l.x - w / 2), Math.round(y0), Math.round(w), 2);
    ctx.fillRect(Math.round(l.x - w / 2), Math.round(y0 - 4), Math.round(w), 2);
  }
  // 굳은 무리원: 회색 막 + 끊긴 띠(점선)
  for (const e of state.enemies) {
    const p = e.pack;
    if (!e.alive || !p || p.frozen <= 0 || !inView(e.x, e.y, e.radius + 8)) continue;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius + 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(154,163,173,0.45)';
    ctx.fill();
    ctx.setLineDash([3, 3]);
    ctx.lineDashOffset = time * 6;
    ctx.strokeStyle = FROZEN;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
