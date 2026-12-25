// 기갑병 능력 효과: 돌진 주먹의 충격, 화염 방사, 수리 안개, 기뢰, 전기 충격파. 움직임이 있는 것(방패·금·유탄·전기 줄기)은 mechMoves.ts.
// 색은 강철색과 주황 불꽃이다(18 문서 0절 9). 수리는 청록, 전기는 파랑이고, 위험 예고의 빨강·노랑은 쓰지 않는다.
// 새 그라데이션은 쓰지 않는다(04-performance "첫 사용 끊김"): 단색 사각형, 구운 원판, 획만 쓴다.
import { PIXEL } from '../../content/visuals';
import type { RunState } from '../../simulation/state';
import { drawDisc } from '../fx/bake';
import { zigzag, type FxKit } from '../fx/kit';
import { visualSettings } from '../visualSettings';
import { chooseRow } from '../aliens/choose';
import { mechPoint, type MechLook } from './mechBody';
import { mechFieldOf, mechOf, type MineState, type MistState } from './sources';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;

/** 정해진 자리 난수 0~1 */
const rnd = (n: number): number => {
  const v = Math.sin(n * 91.7 + 13.1) * 43758.5453;
  return v - Math.floor(v);
};

/** 주먹이 닿은 순간: 묵직한 섬광, 강철빛 충격 고리, 앞으로 쏟아지는 불티와 튀어 오르는 돌 부스러기 */
export function punchHit(kit: FxKit, x: number, y: number, radius: number, angle: number): void {
  kit.flash(x, y, 22, 0.09, '#fff6d0');
  kit.ring(x, y, Math.max(34, radius), 0.3, '196, 206, 215', 10);
  kit.later(0.05, () => kit.ring(x, y, Math.max(34, radius) * 0.6, 0.22, '255, 154, 58', 5));
  kit.burst(x, y, { n: 16, colors: ['#fff6d0', '#ff9a3a', '#c4ced7'], speed: [200, 420], life: [0.16, 0.32], size: [4, 2], angle, spread: 1.7, streak: 2, important: true });
  kit.burst(x, y, { n: 10, colors: ['#8c877e', '#6b665e', '#c9c4b8'], speed: [80, 200], life: [0.35, 0.6], size: [6, 4], hop: 130 });
  kit.shake = Math.max(kit.shake, 0.2);
}

/** 전기 충격파: 땅을 치고 퍼지는 고리와 바깥으로 뻗는 전기 줄기 */
export function shockWave(kit: FxKit, x: number, y: number, radius: number): void {
  kit.flash(x, y + 6, 20, 0.09, '#e2f2ff');
  kit.ring(x, y, radius, 0.3, '127, 196, 255', 7);
  kit.burst(x, y, { n: 12, colors: ['#7fc4ff', '#ffffff'], speed: [140, 300], life: [0.2, 0.4], streak: 2, important: true });
  kit.shake = Math.max(kit.shake, 0.14);
}

/**
 * 기뢰: 땅에 박힌 말뚝과, 파편이 튈 쪽을 보는 쐐기 판. 전술의 둥근 지뢰와 모양부터 다르다.
 * 박히는 0.12초 동안 위에서 내리꽂히고, 켜지면 파란 등이 깜박이며 튈 쪽으로 작은 눈금 셋이 놓인다.
 */
export function drawMine(ctx: CanvasRenderingContext2D, m: MineState, time: number): void {
  const armed = m.armLeft <= 0;
  const drop = armed ? 0 : Math.max(0, (m.armLeft - 0.38) / 0.12);
  const dx = m.dirX ?? 1;
  const dy = m.dirY ?? 0;
  const x = snap(m.x);
  const gy = snap(m.y);
  const y = gy - snap(drop * 30);
  const ending = m.left < 2 && Math.floor(time * 8) % 2 === 0;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(x - PX * 4, gy + PX, PX * 8, PX * 2);
  if (armed && !ending) {
    // 튈 쪽 눈금: 가까운 것부터 차례로 밝아진다
    const lit = Math.floor(time * 4 + m.id) % 4;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === lit ? '#e2f2ff' : 'rgba(196, 206, 215, 0.55)';
      ctx.fillRect(snap(m.x + dx * (13 + i * 8)) - PX, snap(m.y + dy * (13 + i * 8)), PX * 2, PX);
    }
  }
  // 말뚝
  ctx.fillStyle = '#07070c';
  ctx.fillRect(x - PX * 2, y - PX * 8, PX * 4, PX * 10);
  ctx.fillStyle = '#5d6974';
  ctx.fillRect(x - PX, y - PX * 7, PX * 2, PX * 8);
  ctx.fillStyle = '#c4ced7';
  ctx.fillRect(x - PX, y - PX * 7, PX, PX * 6);
  // 쐐기 판: 튈 쪽으로 내민 넓은 머리
  const hx = x + Math.round(dx * 2) * PX;
  const hy = y - PX * 7 + Math.round(dy * 1) * PX;
  ctx.fillStyle = '#07070c';
  ctx.fillRect(hx - PX * 4, hy - PX * 3, PX * 8, PX * 5);
  ctx.fillStyle = '#8d9aa6';
  ctx.fillRect(hx - PX * 3, hy - PX * 2, PX * 6, PX * 3);
  ctx.fillStyle = '#c4ced7';
  ctx.fillRect(hx - PX * 3, hy - PX * 2, PX * 6, PX);
  const on = armed && !ending && Math.floor(time * 3 + m.id * 0.7) % 3 !== 0;
  ctx.fillStyle = on ? '#e2f2ff' : armed ? '#5aa8ff' : '#39434d';
  ctx.fillRect(hx - PX + Math.round(dx * 2) * PX, hy - PX, PX * 2, PX * 2);
}

/** 수리 안개 바닥: 범위를 알리는 점선 고리 */
export function mistGround(ctx: CanvasRenderingContext2D, m: MistState, time: number): void {
  ctx.globalAlpha = 0.8 * Math.min(1, m.left);
  ctx.fillStyle = '#7fd9e8';
  const n = Math.round(m.radius / 4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + time * 0.2;
    ctx.fillRect(snap(m.x + Math.cos(a) * m.radius), snap(m.y + Math.sin(a) * m.radius), PX * 2, PX);
  }
  ctx.globalAlpha = 1;
}

/** 수리 안개: 옅은 청백 김과 그 속에서 떠오르는 작은 톱니·십자. 연막(회색, 짙음)과 달리 속이 비친다 */
export function mistOver(ctx: CanvasRenderingContext2D, m: MistState, time: number): void {
  const fade = Math.min(1, m.left);
  const t = visualSettings().reduceMotion ? 0 : time;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + t * (i % 2 ? 0.25 : -0.2);
    const d = i === 0 ? 0 : m.radius * (0.42 + rnd(i) * 0.28);
    ctx.globalAlpha = 0.13 * fade;
    drawDisc(ctx, i % 3 ? '#7fd9e8' : '#eafcff', m.x + Math.cos(a) * d, m.y + Math.sin(a) * d * 0.9, m.radius * (0.3 + rnd(i + 5) * 0.14));
  }
  for (let i = 0; i < 7; i++) {
    const k = (time * 0.55 + rnd(i * 3)) % 1;
    const x = snap(m.x + (rnd(i * 7 + 1) - 0.5) * m.radius * 1.5);
    const y = snap(m.y + (rnd(i * 5 + 2) - 0.3) * m.radius - k * 30);
    ctx.globalAlpha = fade * Math.min(1, k * 4) * (1 - k);
    ctx.fillStyle = '#0e2a33';
    ctx.fillRect(x - PX * 2, y - PX, PX * 5, PX * 3);
    ctx.fillRect(x - PX, y - PX * 2, PX * 3, PX * 5);
    ctx.fillStyle = '#eafcff';
    ctx.fillRect(x - PX, y, PX * 3, PX);
    ctx.fillRect(x, y - PX, PX, PX * 3);
  }
  ctx.globalAlpha = 1;
}

/** 불줄기의 세 겹: 그을린 겉불(넓다) → 주황 몸통 → 흰 심(좁고 짧다). 겹마다 먼 쪽으로 식는 색 넷 */
const FLAME_LAYERS = [
  { n: 15, wide: 1, size: 1.3, reach: 1, colors: ['#d8552a', '#d8552a', '#8a3a22', '#4a3a38'] },
  { n: 13, wide: 0.62, size: 0.95, reach: 0.94, colors: ['#ffd45a', '#ffb04a', '#ff9a3a', '#d8552a'] },
  { n: 9, wide: 0.26, size: 0.6, reach: 0.74, colors: ['#fff6d0', '#fff6d0', '#ffe9a0', '#ffd45a'] },
] as const;

/** 화염 방사: 방사구에서 앞으로 뿜는 굵은 불줄기. 세 겹을 겉에서 속으로 겹쳐 그려 한 덩어리 줄기로 보인다 */
export function drawFlame(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, range: number, half: number, time: number, left: number): void {
  const few = visualSettings().reduceMotion;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const fade = Math.min(1, left * 5);
  const tan = Math.tan(half);
  for (const [li, layer] of FLAME_LAYERS.entries()) {
    const n = few ? Math.ceil(layer.n / 2) : layer.n;
    for (let i = 0; i < n; i++) {
      // 먼 것부터 그려 뜨거운 쪽이 위에 온다
      const k = 1 - (((i / n - time * 1.9) % 1) + 1) % 1;
      const seed = li * 101 + i + Math.floor(time * 1.9 + 1 - i / n) * 37;
      const d = k * range * layer.reach;
      const side = (rnd(seed) - 0.5) * 2 * tan * d * 0.85 * layer.wide;
      ctx.globalAlpha = fade * (k > 0.8 ? (1 - k) * 4.4 : 0.9);
      drawDisc(ctx, layer.colors[Math.min(3, Math.floor(k * 4))], x + c * d - s * side, y + s * d + c * side - k * k * 10, (6 + k * 15) * layer.size * (0.8 + rnd(seed + 9) * 0.4));
    }
  }
  ctx.globalAlpha = 1;
}

/** 적보다 아래: 기뢰와 안개 고리 */
export function drawMechGround(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView): void {
  const f = mechFieldOf(state);
  if (!f) return;
  for (const m of f.mists) if (inView(m.x, m.y, m.radius)) mistGround(ctx, m, time);
  for (const m of f.mines) if (inView(m.x, m.y, 20)) drawMine(ctx, m, time);
}

/** 대원보다 위: 불길과 안개. 돌진의 분사 불꽃과 잔상은 mechMoves.ts */
export function drawMechAir(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView, lookOf: (index: number) => MechLook | null): void {
  const flame = state.balance.mech.flamer; // 불길의 길이와 폭은 실제 판정 그대로
  for (const s of state.squad) {
    const m = mechOf(s);
    if (!m || m.lost || s.state !== 'active' || !inView(s.x, s.y, 180)) continue;
    if (m.flameLeft > 0 && lookOf(s.index)) {
      const a = Math.atan2(m.flameY, m.flameX);
      const [hx, hy] = mechPoint('hand', chooseRow(a, -1));
      // 불은 손에서 나와 판정 부채꼴의 끝으로 모인다
      const ex = s.x + m.flameX * flame.range;
      const ey = s.y + m.flameY * flame.range;
      const x0 = s.x + hx * PX;
      const y0 = s.y + hy * PX;
      drawFlame(ctx, x0, y0, Math.atan2(ey - y0, ex - x0), Math.hypot(ex - x0, ey - y0), flame.halfAngle, time, m.flameLeft);
    }
  }
  const f = mechFieldOf(state);
  if (f) for (const m of f.mists) if (inView(m.x, m.y, m.radius)) mistOver(ctx, m, time);
}

/** 방전 기둥 사이를 잇는 줄기 (충격파 직전과 직후) */
export function drawCoilArc(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.strokeStyle = '#e2f2ff';
  ctx.lineWidth = PX;
  ctx.beginPath();
  zigzag(ctx, x - 19, y - 52, x + 19, y - 52, 6);
  ctx.stroke();
}
