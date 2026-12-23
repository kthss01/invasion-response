// 임무 물체 그리기: 필요한 칸만 처음 쓸 때 한 번 굽고, 그 뒤로는 칸마다 drawImage 한 번이다.
// 카메라 변환이 걸린 상태에서 부른다. 상태를 바꾸지 않고, 애니메이션은 시뮬레이션 시간을 쓴다.
import { PIXEL } from '../../content/visuals';
import type { Pixels } from '../aliens/raster';
import { visualSettings } from '../visualSettings';
import { bakeBeam, bakeIcon, bakeShield, type IconId, type Mark } from './marks';
import { bakeModel, MODELS, type Model, type ModelId } from './models';
import { bakeBreach, bakeDoor, type BreachLook, type DoorSpec, type Plate } from './wallParts';

const P = PIXEL.wuPerPx;

function toCanvas(px: Pixels, w: number, h = w): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('임무 물체 그림용 2D 컨텍스트를 만들 수 없습니다');
  ctx.putImageData(new ImageData(px, w, h), 0, 0);
  return canvas;
}

const cells = new Map<ModelId, HTMLCanvasElement[]>();
const marks = new Map<string, HTMLCanvasElement>();

function mark(key: string, bake: () => Mark): HTMLCanvasElement {
  let c = marks.get(key);
  if (!c) {
    const m = bake();
    marks.set(key, (c = toCanvas(m.px, m.size)));
  }
  return c;
}

function plate(key: string, bake: () => Plate): HTMLCanvasElement {
  let c = marks.get(key);
  if (!c) {
    const m = bake();
    marks.set(key, (c = toCanvas(m.px, m.w, m.h)));
  }
  return c;
}

function blit(ctx: CanvasRenderingContext2D, c: HTMLCanvasElement, x: number, y: number): void {
  const s = c.width * P;
  ctx.drawImage(c, x - s / 2, y - s / 2, s, s);
}

/** 방향 벡터(축에 나란함) → 0 오른쪽, 1 아래, 2 왼쪽, 3 위 */
export function quarterOf(dx: number, dy: number): number {
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 2) : dy > 0 ? 1 : 3;
}

/** rate = 초당 동작 반복 수. 움직임 줄이기에서는 첫 장에 멈춘다 */
export function drawModel(ctx: CanvasRenderingContext2D, id: ModelId, x: number, y: number, time = 0, rate = 0, quarter = 0): void {
  const m: Model = MODELS[id];
  const frame = m.frames > 1 && !visualSettings().reduceMotion ? Math.floor(time * rate * m.frames) % m.frames : 0;
  let list = cells.get(id);
  if (!list) cells.set(id, (list = []));
  const at = frame * 4 + quarter;
  blit(ctx, (list[at] ??= toCanvas(bakeModel(id, frame, quarter), m.cell)), x, y);
}

export function drawIcon(ctx: CanvasRenderingContext2D, id: IconId, x: number, y: number): void {
  blit(ctx, mark(id, () => bakeIcon(id)), x, y);
}

export function drawShield(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  const phase = visualSettings().reduceMotion ? 0 : Math.floor(time * 6) % 4;
  blit(ctx, mark(`shield${phase}`, () => bakeShield(29, 27, phase)), x, y);
}

export function drawBeam(ctx: CanvasRenderingContext2D, x: number, y: number, quarter: number): void {
  const d = 30; // 앞범퍼
  blit(ctx, mark(`beam${quarter}`, () => bakeBeam(quarter)), x + (quarter === 0 ? d : quarter === 2 ? -d : 0), y + 8 + (quarter === 1 ? d - 8 : quarter === 3 ? -d : 0));
}

/** 문: (x, y) = 왼쪽 위 모서리. 크기는 문 자리와 같다 */
export function drawDoorPlate(ctx: CanvasRenderingContext2D, spec: DoorSpec, x: number, y: number): void {
  const c = plate(`door:${spec.skin}:${spec.w}x${spec.h}:${spec.locked}:${spec.step}:${spec.blink}`, () => bakeDoor(spec));
  ctx.drawImage(c, x, y, spec.w * P, spec.h * P);
}

export function drawBreachPlate(ctx: CanvasRenderingContext2D, look: BreachLook, x: number, y: number, quarter: number, time: number): void {
  const phase = look === 'done' || visualSettings().reduceMotion ? 0 : Math.floor(time * 6) % 4;
  blit(ctx, plate(`breach:${look}:${quarter}:${phase}`, () => bakeBreach(look, quarter, phase)), x, y);
}

/** 손상 연기: 픽셀 격자에 맞춘 네모 연기가 피어오른다. amount = 덩이 수 */
export function drawSmoke(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, amount: number, fire: boolean): void {
  const still = visualSettings().reduceMotion;
  for (let i = 0; i < amount; i++) {
    const t = (still ? 0 : time * 0.7) + i / amount;
    const k = t - Math.floor(t);
    const lane = (Math.floor(t) * 7 + i * 5) % 9;
    const s = Math.round(2 + k * 4) * P;
    ctx.globalAlpha = 0.5 * (1 - k);
    ctx.fillStyle = fire && k < 0.18 ? '#ff9a4a' : k < 0.5 ? '#2a2a2e' : '#4a4c52';
    ctx.fillRect(Math.round((x - 8 + lane * 2 + k * 10 - s / 2) / P) * P, Math.round((y - k * 46 - s / 2) / P) * P, s, s);
  }
  ctx.globalAlpha = 1;
}

/** 체력 막대 + 할 일 표지. 막대 왼쪽 표지 모양이 부술 것(꺾쇠)과 지킬 것(방패)을 가른다 */
export function drawMarkedBar(ctx: CanvasRenderingContext2D, icon: IconId, x: number, y: number, w: number, frac: number, color: string): void {
  const f = Math.max(0, Math.min(1, frac));
  ctx.fillStyle = '#07070c';
  ctx.fillRect(x - w / 2 - 2, y - 2, w + 4, 10);
  ctx.fillStyle = '#2a2f3a';
  ctx.fillRect(x - w / 2, y, w, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, Math.ceil((w * f) / P) * P, 6);
  drawIcon(ctx, icon, x - w / 2 - 14, y + 3);
}
