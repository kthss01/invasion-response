// 응답회의 덧그림 (계획 12). 몸과 켜진 신호기는 외계인과 같은 순서로 aliens/alienView.ts 가 그린다 (그림은 rivals/people.ts·devices.ts).
// 여기서는 신호 고리, 꺼진 신호기, 회복선, 방패가 막는 쪽, 체력, 연막, 조준 예고, 탄을 그린다.
// 시뮬레이션 상태를 읽기만 하고, 난수를 쓰지 않는다.
import { RIVAL } from '../content/rival';
import { PIXEL } from '../content/visuals';
import { TELEGRAPH } from '../simulation/rival/fire';
import type { Enemy, EnemyShot, RunState } from '../simulation/state';
import { healTarget, signalJammed } from './rivals/choose';
import { drawStill } from './rivals/stills';

const P = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / P) * P;
const IVORY = '#efe6cf';
const INK = '#07070c';
const COPPER = '#c98550';
/** 큰 예고(집중 사격·저격·제압)와 켜진 신호기: 진홍 (일반 사격의 상아색과 구분) */
const CRIMSON = '255, 72, 88';
type InView = (x: number, y: number, m: number) => boolean;

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, frac: number, color: string, w = 28): void {
  ctx.fillStyle = INK;
  ctx.fillRect(snap(x - w / 2) - P, snap(y) - P, w + P * 2, P * 4);
  ctx.fillStyle = '#39332a';
  ctx.fillRect(snap(x - w / 2), snap(y), w, P * 2);
  ctx.fillStyle = color;
  ctx.fillRect(snap(x - w / 2), snap(y), snap(w * Math.max(0, Math.min(1, frac))), P * 2);
}

/** 작은 더하기 표시 (검은 테) */
function plus(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  const cx = snap(x);
  const cy = snap(y);
  ctx.fillStyle = INK;
  ctx.fillRect(cx - r * P - P, cy - P, (r * 2 + 3) * P, P * 3);
  ctx.fillRect(cx - P, cy - r * P - P, P * 3, (r * 2 + 3) * P);
  ctx.fillStyle = color;
  ctx.fillRect(cx - r * P, cy, (r * 2 + 1) * P, P);
  ctx.fillRect(cx, cy - r * P, P, (r * 2 + 1) * P);
}

/** 켜진 신호기에서 바닥으로 퍼지는 끊긴 고리 */
function signalRings(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, reach = 64): void {
  for (let i = 0; i < 2; i++) {
    const v = (time * 0.6 + i * 0.5) % 1;
    const r = 14 + v * reach;
    const n = Math.max(12, Math.round((Math.PI * 2 * r) / 9));
    ctx.fillStyle = `rgba(${CRIMSON}, ${0.7 * (1 - v)})`;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      ctx.fillRect(snap(x + Math.cos(a) * r), snap(y + Math.sin(a) * r * 0.6), P * 2, P);
    }
  }
}

/** 몸보다 아래: 신호 고리, 꺼졌거나 부술 수 없는 신호기 */
export function drawRivalGround(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView): void {
  const run = state.rival;
  if (!run) return;
  for (const b of run.beacons) {
    if (!inView(b.x, b.y, 80)) continue;
    const calling = b.on && !signalJammed(state);
    if (calling) signalRings(ctx, b.x, b.y + 14, time);
    // 부술 수 있는 신호기는 켜져 있는 동안 적으로 그려진다
    if (b.enemyId < 0) drawStill(ctx, 'beacon', b.x, b.y + 14, calling ? 0 : 1, time, calling ? 0.35 : 0);
    else if (!b.on) drawStill(ctx, 'beacon', b.x, b.y + 14, 2);
  }
  if (signalJammed(state)) return;
  for (const e of state.enemies) if (e.alive && e.rival?.channel && inView(e.x, e.y, 120)) signalRings(ctx, e.x, e.y + 12, time * 1.4, 110);
}

/** 회복선: 가는 상아색 줄 위로 더하기 표시가 동료 쪽으로 흐른다 (점선인 사격 예고와 구분) */
function healLine(ctx: CanvasRenderingContext2D, e: Enemy, to: Enemy, time: number): void {
  const dx = to.x - e.x;
  const dy = to.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  ctx.strokeStyle = 'rgba(239, 230, 207, 0.45)';
  ctx.lineWidth = P;
  ctx.beginPath();
  ctx.moveTo(e.x + (dx / d) * 12, e.y - 8 + (dy / d) * 12);
  ctx.lineTo(to.x, to.y - 8);
  ctx.stroke();
  for (let s = 16 + ((time * 70) % 30); s < d - 8; s += 30) plus(ctx, e.x + (dx / d) * s, e.y - 8 + (dy / d) * s, 1, '#ffffff');
}

/** 몸 위의 덧그림. */
export function drawRivals(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView): void {
  const run = state.rival;
  if (!run) return;
  for (const e of state.enemies) {
    if (!e.alive || !inView(e.x, e.y, 60)) continue;
    if (e.role === 'rival_beacon' && e.hp < e.maxHp) bar(ctx, e.x, e.y - 48, e.hp / e.maxHp, IVORY, 40);
    const a = e.rival;
    if (!a) continue;
    const healId = healTarget(state, e);
    const m = healId >= 0 ? state.enemies.find((q) => q.id === healId && q.alive) : undefined;
    if (m) healLine(ctx, e, m, time);
    if (a.shieldHp > 0) {
      // 방패가 막는 각도만큼의 호. 닳으면 짧은 토막이 된다
      const half = RIVAL.shield.arc / 2;
      const r = e.radius * 2;
      const left = Math.min(1, a.shieldHp / RIVAL.shield.hp);
      for (let i = -9; i <= 9; i++) {
        const q = a.guard + (i / 9) * half;
        ctx.fillStyle = Math.abs(i) / 9 <= left ? IVORY : 'rgba(239, 230, 207, 0.25)';
        ctx.fillRect(snap(e.x + Math.cos(q) * r), snap(e.y + Math.sin(q) * r), P, P);
      }
    }
    const chief = a.branch === 'chief';
    const top = e.y - (chief ? 66 : 42);
    // 체력: 다친 사람만. 수석 응답자는 늘 보인다
    if (e.hp < e.maxHp || chief) bar(ctx, e.x, top, e.hp / e.maxHp, a.fleeing ? COPPER : IVORY, chief ? 64 : 28);
    if (a.branch === 'medic' && !a.fleeing) plus(ctx, e.x, top - 10, 2, IVORY); // 먼저 쏠 사람
  }
  // 연막은 사람 위에: 안에 있으면 잘 보이지 않는다
  for (const z of run.smokes) {
    if (!inView(z.x, z.y, z.radius)) continue;
    const k = Math.min(1, z.left / 1.2);
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const t = i * 0.9 + time * 0.15;
      const d = i === 0 ? 0 : z.radius * 0.5;
      ctx.fillStyle = `rgba(205, 200, 188, ${0.22 * k})`;
      ctx.beginPath();
      ctx.arc(z.x + Math.cos(t) * d, z.y + Math.sin(t) * d, z.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(205, 200, 188, ${0.5 * k})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** 부채꼴 예고: 제압 사격(이어 쏘는 동안에도 남는다)과 산탄 */
function drawCone(ctx: CanvasRenderingContext2D, e: Enemy, half: number, range: number, k: number, rgb: string): void {
  const base = Math.atan2(e.rival!.dirY, e.rival!.dirX);
  ctx.setLineDash([]);
  ctx.fillStyle = `rgba(${rgb}, ${0.06 + 0.12 * k})`;
  ctx.strokeStyle = `rgba(${rgb}, ${0.3 + 0.4 * k})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(e.x, e.y);
  ctx.arc(e.x, e.y, range, base - half, base + half);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** 조준 예고: 일반 사격은 가는 상아색 점선, 집중 사격은 굵은 진홍 선, 저격은 화면을 가로지르는 가는 진홍 선. 예고가 찰수록 진해진다 */
export function drawRivalAims(ctx: CanvasRenderingContext2D, state: RunState): void {
  if (!state.rival) return;
  ctx.save();
  for (const e of state.enemies) {
    const a = e.rival;
    if (!e.alive || !a || a.mode === 'move') continue;
    const k = a.mode === 'burst' ? 1 : Math.min(1, a.timer / TELEGRAPH[a.attack]);
    if (a.attack === 'suppress') {
      drawCone(ctx, e, RIVAL.suppress.cone / 2, RIVAL.suppress.range, k, CRIMSON);
      continue;
    }
    if (a.attack === 'shotgun') {
      drawCone(ctx, e, RIVAL.shotgun.cone / 2, RIVAL.shotgun.range, k, '239, 230, 207');
      continue;
    }
    const volley = a.attack === 'volley';
    const snipe = a.attack === 'snipe';
    ctx.setLineDash(a.attack === 'rifle' ? [6, 7] : []);
    ctx.strokeStyle = a.attack === 'rifle' ? `rgba(239, 230, 207, ${0.3 + 0.45 * k})` : `rgba(${CRIMSON}, ${0.35 + 0.5 * k})`;
    ctx.lineWidth = volley ? 2 + 2.5 * k : snipe ? 1.5 + 1.5 * k : 1.5 + k;
    const len = volley ? 460 : snipe ? RIVAL.snipe.range : 360;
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
  const tail = v > 700 ? 48 : 22; // 저격탄은 꼬리가 길다
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(201, 133, 80, 0.55)';
  ctx.lineWidth = s.radius * 1.8;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(s.x - ux * tail, s.y - uy * tail);
  ctx.stroke();
  ctx.strokeStyle = IVORY;
  ctx.lineWidth = s.radius;
  ctx.beginPath();
  ctx.moveTo(s.x + ux * 4, s.y + uy * 4);
  ctx.lineTo(s.x - ux * 9, s.y - uy * 9);
  ctx.stroke();
}
