// 응답회 1단계 표시 (계획 12). 임시 도형이다: 상아색 외투, 먹색 두건, 구리색 띠 (어두운 전장에서 외투가 먼저 보이게). 정식 그림은 채택이 정해진 뒤 만든다.
// 시뮬레이션 상태를 읽기만 하고, 난수를 쓰지 않는다.
import { RIVAL } from '../content/rival';
import type { Enemy, EnemyShot, RunState } from '../simulation/state';

const IVORY = '#efe6cf';
const INK = '#1d2230';
const IVORY_SHADE = '#b9b3a4';
const COPPER = '#c98550';
/** 판정 반지름보다 크게 그리는 배율 (대원과 비슷한 키) */
const SCALE = 1.35;
/** 집중 사격 예고: 진홍 (일반 사격의 상아색과 구분) */
const CRIMSON = '255, 72, 88';

function drawAgent(ctx: CanvasRenderingContext2D, e: Enemy, faceX: number, faceY: number, time: number): void {
  const a = e.rival!;
  const r = e.radius * SCALE;
  const side = faceX < 0 ? -1 : 1;
  const step = a.mode === 'aim' ? 0 : Math.sin(time * 9 + e.id) * 1.5;
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 0.95, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  const flash = e.hitFlash > 0;
  // 무릎까지 오는 외투
  ctx.fillStyle = flash ? '#ffffff' : IVORY;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, -r * 0.6);
  ctx.lineTo(r * 0.55, -r * 0.6);
  ctx.lineTo(r * 0.85 + step * 0.4, r * 0.95);
  ctx.lineTo(-r * 0.85 + step * 0.4, r * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (!flash) {
    ctx.fillStyle = IVORY_SHADE;
    ctx.fillRect(-r * 0.12, -r * 0.5, r * 0.24, r * 1.4);
    ctx.fillStyle = COPPER;
    ctx.fillRect(-r * 0.62, r * 0.05, r * 1.24, r * 0.2);
  }
  // 두건과 얼굴 가리개
  ctx.fillStyle = flash ? '#ffffff' : INK;
  ctx.strokeStyle = IVORY_SHADE;
  ctx.beginPath();
  ctx.arc(0, -r * 0.95, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COPPER;
  ctx.fillRect(side > 0 ? -r * 0.05 : -r * 0.4, -r * 1.05, r * 0.45, r * 0.2);
  // 소총: 쏠 때는 조준 방향, 후퇴할 때는 아래로
  if (!a.fleeing) {
    ctx.strokeStyle = COPPER;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(faceX * r * 0.2, -r * 0.2 + faceY * r * 0.2);
    ctx.lineTo(faceX * r * 1.5, -r * 0.2 + faceY * r * 1.5);
    ctx.stroke();
  }
  // 체력: 다친 사람만
  if (e.hp < e.maxHp) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(-14, -r * 1.9, 28, 4);
    ctx.fillStyle = a.fleeing ? COPPER : IVORY;
    ctx.fillRect(-13, -r * 1.9 + 1, 26 * Math.max(0, e.hp / e.maxHp), 2);
  }
  ctx.restore();
}

/** 조원 몸 (외계인 그림과 같은 층) */
export function drawRivals(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: (x: number, y: number, m: number) => boolean): void {
  if (!state.rival?.cell) return;
  for (const e of state.enemies) {
    const a = e.rival;
    if (!e.alive || !a || !inView(e.x, e.y, 40)) continue;
    let fx = a.dirX;
    let fy = a.dirY;
    if (a.mode !== 'aim') {
      const k = a.fleeing ? -1 : 1;
      const d = Math.hypot(state.player.x - e.x, state.player.y - e.y) || 1;
      fx = (k * (state.player.x - e.x)) / d;
      fy = (k * (state.player.y - e.y)) / d;
    }
    drawAgent(ctx, e, fx, fy, time);
  }
}

/** 조준 예고선: 일반 사격은 가는 상아색 점선, 집중 사격은 굵은 진홍 선. 예고가 찰수록 진해진다 */
export function drawRivalAims(ctx: CanvasRenderingContext2D, state: RunState): void {
  if (!state.rival?.cell) return;
  ctx.save();
  for (const e of state.enemies) {
    const a = e.rival;
    if (!e.alive || !a || a.mode !== 'aim') continue;
    const k = Math.min(1, a.timer / (a.volley ? RIVAL.volley.telegraph : RIVAL.fire.telegraph));
    ctx.setLineDash(a.volley ? [] : [6, 7]);
    ctx.strokeStyle = a.volley ? `rgba(${CRIMSON}, ${0.35 + 0.5 * k})` : `rgba(239, 230, 207, ${0.3 + 0.45 * k})`;
    ctx.lineWidth = a.volley ? 2 + 2.5 * k : 1.5 + k;
    const len = a.volley ? 460 : 360;
    ctx.beginPath();
    ctx.moveTo(e.x + a.dirX * e.radius * 1.5, e.y + a.dirY * e.radius * 1.5);
    ctx.lineTo(e.x + a.dirX * len, e.y + a.dirY * len);
    ctx.stroke();
  }
  ctx.restore();
}

/** 응답회 탄: 상아색 짧은 줄기 */
export function drawRivalShot(ctx: CanvasRenderingContext2D, s: EnemyShot): void {
  const v = Math.hypot(s.vx, s.vy) || 1;
  const ux = s.vx / v;
  const uy = s.vy / v;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(201, 133, 80, 0.55)';
  ctx.lineWidth = s.radius * 1.8;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(s.x - ux * 22, s.y - uy * 22);
  ctx.stroke();
  ctx.strokeStyle = IVORY;
  ctx.lineWidth = s.radius;
  ctx.beginPath();
  ctx.moveTo(s.x + ux * 4, s.y + uy * 4);
  ctx.lineTo(s.x - ux * 9, s.y - uy * 9);
  ctx.stroke();
}
