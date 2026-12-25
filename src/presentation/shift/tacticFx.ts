// 광역 전술의 전장 효과 (결정 100): 포탄 자리, 불줄기, 번개, 광선, 지뢰, 미사일, 냉각 장막, 덫, 불탄 땅.
// shiftFx.ts 가 부른다. 폭발은 shiftFx 의 한 목록에서 함께 그린다.
// 색 규칙: 적의 위험 예고는 분홍빛 빨강이므로 여기서는 쓰지 않는다. 아군 자리 표시는 호박, 광선은 옅은 옥색, 번개는 흰 하늘, 덫은 남색.
// 모두 적 탄·돌진 예고·대원보다 아래에 그린다. 그라데이션은 쓰지 않는다 (04-performance "첫 사용 끊김").
import { SHIFT } from '../../content/survivorShift';
import { PIXEL } from '../../content/visuals';
import type { GameEvent, RunState } from '../../simulation/state';
import { drawDisc } from '../fx/bake';
import { visualSettings } from '../visualSettings';
import { crowd } from './crowd';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;
type Ctx = CanvasRenderingContext2D;

/** 연출 길이(초)와 동시 상한 [잠정] */
const ARC_SEC = 0.2;
const BEAM_SEC = 0.32;
const MAX_ARCS = 16;
const MAX_BEAMS = 12;

interface Arc { points: number[]; life: number }
interface Beam { x: number; y: number; x2: number; y2: number; width: number; life: number }

const T = SHIFT.tactics;

export class TacticFx {
  private arcs: Arc[] = [];
  private beams: Beam[] = [];

  reset(): void {
    this.arcs.length = this.beams.length = 0;
  }

  counts() {
    return { arcs: this.arcs.length, beams: this.beams.length };
  }

  handle(ev: GameEvent): void {
    if (ev.type === 'tacticArc') {
      if (this.arcs.length >= MAX_ARCS) this.arcs.shift();
      this.arcs.push({ points: ev.points, life: ARC_SEC });
    } else if (ev.type === 'tacticBeam') {
      if (this.beams.length >= MAX_BEAMS) this.beams.shift();
      this.beams.push({ x: ev.x, y: ev.y, x2: ev.x2, y2: ev.y2, width: ev.width, life: BEAM_SEC });
    }
  }

  update(dt: number): void {
    for (const a of this.arcs) a.life -= dt;
    for (const b of this.beams) b.life -= dt;
    this.arcs = this.arcs.filter((a) => a.life > 0);
    this.beams = this.beams.filter((b) => b.life > 0);
  }

  /** 적 아래: 바닥에 깔리는 것 */
  drawUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const { field, tactics } = state.shift!;
    if (tactics.cryoField > 0) drawCryo(ctx, state, T.cryoField.radius[tactics.cryoField - 1], at);
    for (const b of field.burns) {
      ctx.globalAlpha = Math.min(0.32, b.left * 0.4);
      drawDisc(ctx, '#8a3a1c', b.x, b.y, b.radius);
      ctx.globalAlpha = Math.min(0.75, b.left);
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4;
        const d = b.radius * Math.sqrt((i + 0.5) / 14);
        drawDisc(ctx, i % 3 ? '#ff9a3a' : '#ffd36b', b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, 6 + 4 * Math.sin(at * 11 + i * 1.7));
      }
      ctx.globalAlpha = 1;
    }
    for (const w of field.wells) if (inView(w.x, w.y, 200)) drawWell(ctx, w, T.gravityWell.radius[tactics.gravityWell - 1], at);
    for (const m of field.mines) if (inView(m.x, m.y, 20)) drawMine(ctx, m.x, m.y, m.arm <= 0, at);
  }

  /** 적과 탄 위, 적 탄·예고와 대원 아래 */
  drawMid(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const { field, tactics } = state.shift!;
    if (tactics.flameRing > 0) drawFlames(ctx, state, tactics.flameRing - 1, at);
    for (const s of field.shells) if (s.src !== 'squadShell' && inView(s.x, s.y, s.radius)) drawShell(ctx, s, 1 - s.left / Math.max(0.01, s.total));
    this.drawBeams(ctx);
    this.drawArcs(ctx);
    drawMissiles(ctx, field.missiles, inView);
  }

  private drawBeams(ctx: Ctx): void {
    ctx.lineCap = 'butt';
    for (const b of this.beams) {
      const k = b.life / BEAM_SEC;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x2, b.y2);
      for (const [w, color, a] of [[1, '47, 143, 134', 0.4], [0.6, '191, 245, 230', 0.6], [0.2, '255, 255, 255', 0.95]] as const) {
        ctx.strokeStyle = `rgba(${color}, ${(a * k).toFixed(2)})`;
        ctx.lineWidth = Math.max(2, b.width * w * (0.35 + 0.65 * k));
        ctx.stroke();
      }
    }
  }

  /** 번개: 마디마다 꺾인 줄. 모아서 두 번만 긋는다 */
  private drawArcs(ctx: Ctx): void {
    if (this.arcs.length === 0) return;
    ctx.beginPath();
    for (const a of this.arcs) {
      const p = a.points;
      const flip = Math.floor(a.life * 40) % 2 ? 1 : -1;
      ctx.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) {
        const [x0, y0, x1, y1] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
        const j = 0.16 * flip * (i % 4 ? 1 : -1);
        ctx.lineTo(x0 + (x1 - x0) * 0.35 - (y1 - y0) * j, y0 + (y1 - y0) * 0.35 + (x1 - x0) * j);
        ctx.lineTo(x0 + (x1 - x0) * 0.65 + (y1 - y0) * j, y0 + (y1 - y0) * 0.65 - (x1 - x0) * j);
        ctx.lineTo(x1, y1);
      }
    }
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = 'rgba(90, 190, 235, 0.45)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240, 252, 255, 0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** 냉각 장막: 바닥의 옅은 서리와 도는 눈금 */
function drawCryo(ctx: Ctx, state: RunState, r: number, at: number): void {
  const { x, y } = state.player;
  ctx.fillStyle = 'rgba(150, 215, 240, 0.1)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190, 235, 250, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const turn = visualSettings().reduceMotion ? 0 : at * 0.25;
  ctx.fillStyle = 'rgba(225, 247, 255, 0.7)';
  for (let i = 0; i < 18; i++) {
    const a = turn + (i / 18) * Math.PI * 2;
    const d = r - (i % 3) * 9;
    ctx.fillRect(snap(x + Math.cos(a) * d), snap(y + Math.sin(a) * d), PX * 2, PX);
  }
}

/** 덫: 안으로 말려드는 남색 고리와 흰 핵 */
function drawWell(ctx: Ctx, w: { x: number; y: number; left: number }, r: number, at: number): void {
  ctx.fillStyle = 'rgba(16, 28, 58, 0.42)';
  ctx.beginPath();
  ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
  ctx.fill();
  const flow = visualSettings().reduceMotion ? 0.4 : at * 1.4;
  for (let i = 0; i < 3; i++) {
    const s = 1 - ((flow + i / 3) % 1);
    ctx.strokeStyle = `rgba(150, 185, 245, ${(0.25 + 0.5 * (1 - s)).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w.x, w.y, Math.max(4, r * s), at * 3 + i * 2, at * 3 + i * 2 + 4.4);
    ctx.stroke();
  }
  drawDisc(ctx, '#ffffff', w.x, w.y, 5);
}

function drawMine(ctx: Ctx, x: number, y: number, armed: boolean, at: number): void {
  const [cx, cy] = [snap(x), snap(y)];
  ctx.fillStyle = '#0a0f15';
  ctx.fillRect(cx - PX * 5, cy - PX * 2, PX * 10, PX * 5);
  ctx.fillStyle = '#8a99a3';
  ctx.fillRect(cx - PX * 4, cy - PX * 2, PX * 8, PX * 3);
  ctx.fillStyle = armed && Math.floor(at * 4) % 2 === 0 ? '#ffd36b' : '#7a5a2a';
  ctx.fillRect(cx - PX, cy - PX * 3, PX * 2, PX * 2);
}

/** 불줄기: 돌면서 뒤로 휘는 불덩이. 적과 예고가 비치게 옅다 */
function drawFlames(ctx: Ctx, state: RunState, r: number, at: number): void {
  const c = T.flameRing;
  const { x, y } = state.player;
  const n = 8;
  ctx.globalAlpha = 0.62 - 0.2 * crowd();
  for (let i = 0; i < c.arms[r]; i++) {
    const a = state.shift!.field.flameAngle + (i * Math.PI * 2) / c.arms[r];
    for (let j = 0; j < n; j++) {
      const f = j / (n - 1);
      const d = c.from + (c.length[r] - c.from) * f;
      const lag = a - f * 0.22;
      const size = c.width * (0.5 + 0.55 * f) + 3 * Math.sin(at * 19 + j * 2 + i);
      const [px, py] = [x + Math.cos(lag) * d, y + Math.sin(lag) * d];
      drawDisc(ctx, '#d8602a', px, py, size);
      drawDisc(ctx, j % 2 ? '#ffb84a' : '#ffe08a', px, py, size * 0.55);
    }
  }
  ctx.globalAlpha = 1;
}

/** 떨어질 자리: 좁혀 드는 호박색 모서리 넷과 하늘에서 내려오는 줄 */
function drawShell(ctx: Ctx, s: { x: number; y: number; radius: number }, k: number): void {
  const d = s.radius * (1 - 0.45 * k);
  ctx.strokeStyle = 'rgba(255, 190, 90, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(s.x + sx * d, s.y + sy * (d - 12));
    ctx.lineTo(s.x + sx * d, s.y + sy * d);
    ctx.lineTo(s.x + sx * (d - 12), s.y + sy * d);
  }
  ctx.stroke();
  if (k < 0.6) return;
  const drop = (1 - (k - 0.6) / 0.4) * 320;
  ctx.fillStyle = 'rgba(255, 240, 200, 0.9)';
  ctx.fillRect(snap(s.x) - PX, snap(s.y - drop - 46), PX * 2, 46);
}

function drawMissiles(ctx: Ctx, list: readonly { x: number; y: number; vx: number; vy: number }[], inView: InView): void {
  if (list.length === 0) return;
  ctx.beginPath();
  for (const m of list) {
    if (!inView(m.x, m.y, 30)) continue;
    ctx.moveTo(m.x - m.vx * 0.07, m.y - m.vy * 0.07);
    ctx.lineTo(m.x, m.y);
  }
  ctx.strokeStyle = 'rgba(200, 212, 220, 0.5)';
  ctx.lineWidth = 5;
  ctx.stroke();
  for (const m of list) {
    if (!inView(m.x, m.y, 10)) continue;
    ctx.fillStyle = '#0a0f15';
    ctx.fillRect(snap(m.x) - PX * 2, snap(m.y) - PX * 2, PX * 4, PX * 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(snap(m.x) - PX, snap(m.y) - PX, PX * 2, PX * 2);
  }
}
