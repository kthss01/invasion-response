// 군중 역할 표시 (03 3.6.4·3.6.7) [잠정, 벡터 임시 그림]. 상태를 읽기만 한다.
// 무리장: 감각 띠 2줄(자홍) + 무리원과 잇는 1px 자홍 선. 굳은 무리원: 회색 막과 끊긴 띠.
// 갑주 파괴: 깨진 갑주 돌격체는 몸 둘레에 갈라진 등껍질 조각(흰 선)과 드러난 붉은 살.
// 전용 그림은 alien-art 가 role·pack 상태로 고르게 바꿀 수 있다(같은 상태 필드를 쓰면 된다).
import { isPackLeader } from '../simulation/crowdRoles';
import type { Enemy, RunState } from '../simulation/state';

const MAGENTA = '#e05cff';
const FROZEN = '#9aa3ad';

const leaders = new Map<number, Enemy>();

/** 적 몸 위에 덧그린다 (카메라 변환이 걸린 상태) */
export function drawCrowdRoles(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: (x: number, y: number, m: number) => boolean): void {
  drawBrokenArmor(ctx, state, inView);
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

/** 깨진 등껍질: 몸 둘레 갈라진 조각 4개(흰 선)와 가운데 드러난 붉은 살 */
function drawBrokenArmor(ctx: CanvasRenderingContext2D, state: RunState, inView: (x: number, y: number, m: number) => boolean): void {
  ctx.save();
  for (const e of state.enemies) {
    if (!e.alive || !e.armorBroken || !inView(e.x, e.y, e.radius + 8)) continue;
    const r = e.radius;
    ctx.fillStyle = 'rgba(255,90,90,0.35)';
    ctx.beginPath();
    ctx.arc(e.x, e.y, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f4f1ea';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (e.id * 0.7 + i * Math.PI * 0.5) % (Math.PI * 2);
      const x0 = e.x + Math.cos(a) * r * 0.75;
      const y0 = e.y + Math.sin(a) * r * 0.75;
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(a + 0.9) * r * 0.45, y0 + Math.sin(a + 0.9) * r * 0.45);
    }
    ctx.stroke();
  }
  ctx.restore();
}
