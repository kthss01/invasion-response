// 기갑병 능력 효과: 돌진 주먹의 충격, 화염 방사, 유탄 발사, 수리 안개, 기뢰, 전기 충격파.
// 아군이 만든 것이므로 파랑·흰색을 바탕으로 쓴다. 불만 주황이고, 위험 예고의 빨강은 쓰지 않는다.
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

/** 화염 방사의 길이와 반각 (판정 수치를 받지 못했을 때) */
export const FLAME_SHAPE = { range: 130, half: 0.42 };
const FLAME_STEPS = [
  { at: 0, color: '#fff6d0', r: 5 },
  { at: 0.18, color: '#ffd45a', r: 8 },
  { at: 0.42, color: '#ff9a3a', r: 12 },
  { at: 0.68, color: '#d8552a', r: 14 },
  { at: 0.86, color: '#4a3a38', r: 14 },
] as const;

/** 주먹이 닿은 순간: 앞으로 열린 충격 고리와 튀는 파편 */
export function punchHit(kit: FxKit, x: number, y: number, radius: number, angle: number): void {
  kit.flash(x, y, 16, 0.08, '#ffffff');
  kit.ring(x, y, Math.max(34, radius), 0.26, '226, 242, 255', 9);
  kit.later(0.05, () => kit.ring(x, y, Math.max(34, radius) * 0.65, 0.2, '90, 168, 255', 4));
  kit.burst(x, y, { n: 14, colors: ['#ffffff', '#9fd0ff', '#c9c4b8'], speed: [180, 360], life: [0.16, 0.32], size: [4, 2], angle, spread: 1.5, streak: 2, important: true });
  kit.burst(x, y, { n: 6, colors: ['#8c877e', '#6b665e'], speed: [60, 140], life: [0.3, 0.5], size: [4], hop: 90 });
  kit.shake = Math.max(kit.shake, 0.12);
}

/** 어깨 유탄 발사: 뒤로 빠지는 연기 */
export function grenadeLaunch(kit: FxKit, x: number, y: number): void {
  kit.flash(x - 12, y - 44, 7, 0.07, '#ffe9b8');
  for (let i = 0; i < 3; i++) kit.smoke(x - 14 - i * 4, y - 42 + i * 5, 7 + i * 2, 0.5 + i * 0.1, '#8a8880', 0.4, -18, -20);
}

/** 전기 충격파: 땅을 치고 퍼지는 고리와 바깥으로 뻗는 전기 줄기 */
export function shockWave(kit: FxKit, x: number, y: number, radius: number): void {
  kit.flash(x, y + 6, 20, 0.09, '#e2f2ff');
  kit.ring(x, y, radius, 0.34, '127, 196, 255', 11);
  kit.later(0.06, () => kit.ring(x, y, radius * 0.8, 0.28, '255, 255, 255', 4));
  const n = visualSettings().reduceMotion ? 6 : 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.2;
    kit.later((i % 3) * 0.04, () => kit.arc(x + Math.cos(a) * 18, y + Math.sin(a) * 14, x + Math.cos(a) * radius * 0.95, y + Math.sin(a) * radius * 0.95, 0.2, i % 2 ? '#ffffff' : '#7fc4ff'));
  }
  kit.burst(x, y, { n: 12, colors: ['#7fc4ff', '#ffffff'], speed: [140, 300], life: [0.2, 0.4], streak: 2, important: true });
  kit.shake = Math.max(kit.shake, 0.14);
}

export function mineLaid(kit: FxKit, x: number, y: number): void {
  kit.burst(x, y, { n: 4, colors: ['#8c877e', '#5b626a'], speed: [30, 70], life: [0.2, 0.35], size: [3] });
}

/** 기뢰: 낮은 강철 원반. 무장 전에는 회색 등, 무장하면 파란 등과 옅은 십자가 깜박인다 */
export function drawMine(ctx: CanvasRenderingContext2D, m: MineState, time: number): void {
  const x = snap(m.x);
  const y = snap(m.y);
  const armed = m.armLeft <= 0;
  const ending = m.left < 2 && Math.floor(time * 8) % 2 === 0;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.fillRect(x - PX * 6, y + PX * 2, PX * 12, PX * 2);
  const rowsOf = [[-3, 4], [-2, 5], [-1, 6], [0, 6], [1, 5], [2, 4]] as const;
  ctx.fillStyle = '#07070c';
  for (const [dy, w] of rowsOf) ctx.fillRect(x - (w + 1) * PX, y + (dy - 1) * PX, (w * 2 + 2) * PX, PX * 3);
  ctx.fillStyle = '#5d6974';
  for (const [dy, w] of rowsOf) ctx.fillRect(x - w * PX, y + dy * PX, w * 2 * PX, PX);
  ctx.fillStyle = '#c4ced7';
  ctx.fillRect(x - PX * 4, y - PX * 3, PX * 5, PX);
  ctx.fillStyle = '#2b323a';
  ctx.fillRect(x - PX * 5, y + PX, PX * 10, PX);
  // 집게발 넷: 원판이 뚜껑이나 잔해로 보이지 않게
  ctx.fillStyle = '#8d9aa6';
  for (const [dx, dy] of [[-7, 0], [6, 0], [-5, 3], [4, 3]] as const) ctx.fillRect(x + dx * PX, y + dy * PX, PX, PX * 2);
  const on = armed && !ending && Math.floor(time * 3 + m.id * 0.7) % 3 !== 0;
  ctx.fillStyle = on ? '#e2f2ff' : armed ? '#5aa8ff' : '#39434d';
  ctx.fillRect(x - PX, y - PX * 2, PX * 2, PX * 2);
  if (on) {
    ctx.fillStyle = 'rgba(90, 168, 255, 0.55)';
    ctx.fillRect(x - PX * 3, y - PX * 1.5, PX * 6, PX);
    ctx.fillRect(x - PX / 2, y - PX * 4, PX, PX * 6);
  }
}

/** 수리 안개 바닥: 범위를 알리는 점선 고리 */
function mistGround(ctx: CanvasRenderingContext2D, m: MistState, time: number): void {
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
function mistOver(ctx: CanvasRenderingContext2D, m: MistState, time: number): void {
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

/** 화염 방사: 방사구에서 부채꼴로 밀려 나가며 흰빛 → 노랑 → 주황 → 그을음으로 식는 불덩이 */
export function drawFlame(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, range: number, half: number, time: number, left: number): void {
  const n = visualSettings().reduceMotion ? 18 : 34;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let i = 0; i < n; i++) {
    // 먼 것부터 그려 뜨거운 쪽이 위에 온다
    const k = 1 - (((i / n - time * 1.9) % 1) + 1) % 1;
    const step = [...FLAME_STEPS].reverse().find((f) => k >= f.at) ?? FLAME_STEPS[0];
    const seed = i + Math.floor(time * 1.9 + 1 - i / n) * 37;
    const d = k * range;
    const side = (rnd(seed) - 0.5) * 2 * Math.tan(half) * d * 0.85;
    ctx.globalAlpha = Math.min(1, left * 5) * (k > 0.8 ? (1 - k) * 4 : 0.92);
    drawDisc(ctx, step.color, x + c * d - s * side, y + s * d + c * side - k * k * 10, step.r * (0.75 + rnd(seed + 9) * 0.5));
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

/** 대원보다 위: 불길, 안개, 돌진 잔상 */
export function drawMechAir(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView, lookOf: (index: number) => MechLook | null, flame = FLAME_SHAPE): void {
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
      drawFlame(ctx, x0, y0, Math.atan2(ey - y0, ex - x0), Math.hypot(ex - x0, ey - y0), flame.half, time, m.flameLeft);
    }
    if (m.dash) {
      // 뒤로 흐르는 속도선 네 줄
      ctx.fillStyle = '#9fd0ff';
      for (let i = 0; i < 4; i++) {
        const o = (i - 1.5) * 11;
        for (let j = 0; j < 7; j++) {
          ctx.globalAlpha = 0.75 * (1 - j / 7);
          const d = 22 + j * 7 + ((time * 160 + i * 9) % 7);
          ctx.fillRect(snap(s.x - m.dash.dirX * d - m.dash.dirY * o), snap(s.y - 12 - m.dash.dirY * d + m.dash.dirX * o), PX * 2, PX);
        }
      }
      ctx.globalAlpha = 1;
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
  zigzag(ctx, x - 16, y - 44, x + 16, y - 44, 6);
  ctx.stroke();
}
