// 응답회 표시 (계획 12). 임시 도형이다: 상아색 외투, 먹색 두건, 구리색 띠 (어두운 전장에서 외투가 먼저 보이게).
// 병과는 색이 아니라 윤곽으로 구분한다: 방패판, 굵은 총과 등짐, 긴 총, 구급 가방, 안테나, 등에 진 큰 신호기.
// 시뮬레이션 상태를 읽기만 하고, 난수를 쓰지 않는다. 정식 그림은 채택이 정해진 뒤 만든다.
import { RIVAL } from '../content/rival';
import { TELEGRAPH } from '../simulation/rival/fire';
import type { Enemy, EnemyShot, RunState } from '../simulation/state';

const IVORY = '#efe6cf';
const INK = '#1d2230';
const IVORY_SHADE = '#b9b3a4';
const COPPER = '#c98550';
/** 치료선·구급 표시 */
const MEDIC = '#7fd6c2';
/** 판정 반지름보다 크게 그리는 배율 (대원과 비슷한 키) */
const SCALE = 1.35;
/** 큰 예고(집중 사격·저격·제압): 진홍 (일반 사격의 상아색과 구분) */
const CRIMSON = '255, 72, 88';

function bar(ctx: CanvasRenderingContext2D, y: number, frac: number, color: string, w = 28): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(-w / 2, y, w, 4);
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2 + 1, y + 1, (w - 2) * Math.max(0, Math.min(1, frac)), 2);
}

/** 총: 병과마다 길이와 굵기가 다르다 */
const GUN: Record<string, readonly [length: number, width: number]> = { gunner: [1.75, 6], marksman: [2.3, 2.5], shield: [1.1, 5], leader: [1.4, 3], chief: [1.5, 6] };

/** 등에 진 것 (몸보다 먼저 그린다) */
function drawBack(ctx: CanvasRenderingContext2D, e: Enemy, r: number, side: number, time: number): void {
  const a = e.rival!;
  ctx.strokeStyle = COPPER;
  ctx.fillStyle = INK;
  ctx.lineWidth = 2;
  if (a.branch === 'gunner') {
    ctx.fillRect(-side * r * 1.15 - r * 0.3, -r * 0.7, r * 0.6, r * 1.2);
    ctx.strokeRect(-side * r * 1.15 - r * 0.3, -r * 0.7, r * 0.6, r * 1.2);
  } else if (a.branch === 'leader' || a.branch === 'chief') {
    const h = a.branch === 'chief' ? 2.7 : 2.2;
    ctx.beginPath();
    ctx.moveTo(-side * r * 0.6, 0);
    ctx.lineTo(-side * r * 0.75, -r * h);
    ctx.stroke();
    ctx.fillStyle = a.channel ? `rgba(${CRIMSON}, ${0.6 + 0.4 * Math.sin(time * 14)})` : COPPER;
    ctx.beginPath();
    ctx.arc(-side * r * 0.75, -r * h, a.branch === 'chief' ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawAgent(ctx: CanvasRenderingContext2D, e: Enemy, faceX: number, faceY: number, time: number): void {
  const a = e.rival!;
  const r = e.radius * SCALE;
  const side = faceX < 0 ? -1 : 1;
  const step = a.mode === 'move' && !a.channel ? Math.sin(time * 9 + e.id) * 1.5 : 0;
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 0.95, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  const flash = e.hitFlash > 0;
  drawBack(ctx, e, r, side, time);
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
    if (a.branch === 'medic') {
      // 허리에 멘 구급 가방
      ctx.fillStyle = INK;
      ctx.fillRect(-side * r * 0.95 - r * 0.35, r * 0.1, r * 0.7, r * 0.6);
      ctx.fillStyle = MEDIC;
      ctx.fillRect(-side * r * 0.95 - r * 0.22, r * 0.34, r * 0.44, r * 0.12);
      ctx.fillRect(-side * r * 0.95 - r * 0.06, r * 0.18, r * 0.12, r * 0.44);
    }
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
  // 총: 쏠 때는 조준 방향. 후퇴하거나 신호기를 켠 동안과 응급수는 들지 않는다
  if (!a.fleeing && !a.channel && a.branch !== 'medic') {
    const [len, w] = GUN[a.branch] ?? [1.5, 3];
    ctx.strokeStyle = COPPER;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(faceX * r * 0.2, -r * 0.2 + faceY * r * 0.2);
    ctx.lineTo(faceX * r * len, -r * 0.2 + faceY * r * len);
    ctx.stroke();
  }
  // 방패: 막는 각도만큼의 호. 닳으면 얇아진다
  if (a.shieldHp > 0) {
    const half = RIVAL.shield.arc / 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, a.guard - half, a.guard + half);
    ctx.stroke();
    ctx.strokeStyle = IVORY;
    ctx.lineWidth = 2 + 3 * Math.min(1, a.shieldHp / RIVAL.shield.hp);
    ctx.stroke();
  }
  // 체력: 다친 사람만. 수석 응답자는 늘 보인다
  if (e.hp < e.maxHp || a.branch === 'chief') bar(ctx, -r * 1.9, e.hp / e.maxHp, a.fleeing ? COPPER : IVORY, a.branch === 'chief' ? 64 : 28);
  if (a.branch === 'medic' && !a.fleeing) {
    ctx.fillStyle = MEDIC;
    ctx.fillRect(-5, -r * 2.25 - 1.5, 10, 3);
    ctx.fillRect(-1.5, -r * 2.25 - 5, 3, 10);
  }
  ctx.restore();
}

/** 유인 신호기: 삼각 다리 위의 접시와 깜빡이는 등. 꺼지면 어둡다 */
export function drawBeacon(ctx: CanvasRenderingContext2D, x: number, y: number, on: boolean, time: number, hpFrac = 1, hit = false): void {
  ctx.save();
  ctx.translate(x, y);
  if (on) {
    // 부르는 신호: 바깥으로 퍼지는 고리
    for (let i = 0; i < 2; i++) {
      const v = (time * 0.6 + i * 0.5) % 1;
      ctx.strokeStyle = `rgba(${CRIMSON}, ${0.5 * (1 - v)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -26, 12 + v * 60, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 16, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = hit ? '#ffffff' : on ? COPPER : '#5b5349';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (const dx of [-18, 0, 18]) {
    ctx.moveTo(0, -20);
    ctx.lineTo(dx, dx === 0 ? 20 : 14);
  }
  ctx.stroke();
  ctx.fillStyle = hit ? '#ffffff' : on ? IVORY : '#6f6a5f';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -28, 17, 11, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = on ? `rgba(${CRIMSON}, ${0.55 + 0.45 * Math.sin(time * 6)})` : INK;
  ctx.beginPath();
  ctx.arc(0, -28, 4.5, 0, Math.PI * 2);
  ctx.fill();
  if (hpFrac < 1) bar(ctx, -52, hpFrac, IVORY, 40);
  ctx.restore();
}

/** 조원 몸과 신호기 (외계인 그림과 같은 층) */
export function drawRivals(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: (x: number, y: number, m: number) => boolean): void {
  const run = state.rival;
  if (!run) return;
  for (const b of run.beacons) {
    if (!inView(b.x, b.y, 80)) continue;
    const e = b.enemyId >= 0 ? state.enemies.find((q) => q.id === b.enemyId && q.alive) : undefined;
    drawBeacon(ctx, b.x, b.y, b.on && run.hackLeft <= 0, time, e ? e.hp / e.maxHp : 1, (e?.hitFlash ?? 0) > 0);
  }
  for (const e of state.enemies) {
    const a = e.rival;
    if (!e.alive || !a || !inView(e.x, e.y, 60)) continue;
    let fx = a.dirX;
    let fy = a.dirY;
    if (a.mode === 'move') {
      const k = a.fleeing ? -1 : 1;
      const d = Math.hypot(state.player.x - e.x, state.player.y - e.y) || 1;
      fx = (k * (state.player.x - e.x)) / d;
      fy = (k * (state.player.y - e.y)) / d;
    }
    // 회복선
    const m = a.healId >= 0 ? state.enemies.find((q) => q.id === a.healId && q.alive) : undefined;
    if (m) {
      ctx.save();
      ctx.strokeStyle = MEDIC;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -time * 40;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y - 6);
      ctx.lineTo(m.x, m.y - 6);
      ctx.stroke();
      ctx.restore();
    }
    drawAgent(ctx, e, fx, fy, time);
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
