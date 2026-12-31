// 시민 그리기 [잠정]: civilianArt.ts 의 픽셀 시트를 캔버스로 굽고, 구조 대상 시민과 전장의 일반인을 그린다.
// 상태를 읽기만 한다. 규칙은 src/simulation/civilians.ts (구조 대상), src/simulation/bystanders.ts (일반인).
// - 구조 대상: 따라오는 사람은 발밑에 옅은 초록 고리, 기다리는 사람은 노란 고리와 이름표, 다치면 머리 위에 체력 칸.
// - 일반인은 같은 그림을 쓰되 고리·이름표·체력 칸이 없다 (bystanderView.ts).
// - 쓰러진 몸은 바닥 단계에서 먼저 그려 다른 것에 덮인다. 피를 그리지 않는다.
import { CIVILIAN_NAME } from '../../content/campaignText';
import { CIVILIANS } from '../../content/civilians';
import { PIXEL } from '../../content/visuals';
import type { Civilian } from '../../simulation/objectives';
import type { RunState } from '../../simulation/state';
import { CIVILIAN_CELL, CIVILIAN_FRAMES, CIVILIAN_ROWS, renderCivilian } from './civilianArt';

/** 구워 두는 시트의 상한. 넘으면 가장 오래된 것부터 버린다 */
const MAX_SHEETS = 96;
const sheets = new Map<number, HTMLCanvasElement>();

/** 검증용 집계 */
export const civilianSheetStats = { built: 0 };

/** 한 사람의 시트 (hurt = 다친 모습, flash = 맞는 순간의 흰색). 캔버스를 만들 수 없으면 null */
export function civilianSheet(look: number, hurt = false, flash = false): HTMLCanvasElement | null {
  const key = (look & 1023) * 4 + (hurt ? 2 : 0) + (flash ? 1 : 0);
  const hit = sheets.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const px = renderCivilian(look & 1023, hurt, flash);
  const canvas = document.createElement('canvas');
  canvas.width = px.width;
  canvas.height = px.height;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.putImageData(new ImageData(px.data, px.width, px.height), 0, 0);
  if (sheets.size >= MAX_SHEETS) sheets.delete(sheets.keys().next().value as number);
  sheets.set(key, canvas);
  civilianSheetStats.built++;
  return canvas;
}

/** 그림 한 변의 월드 길이와, 몸 중심에서 발까지의 거리 */
export const CIVILIAN_SIZE = CIVILIAN_CELL * PIXEL.wuPerPx;
export const CIVILIAN_FOOT = 20;

/** 보는 쪽 → 시트 행 */
export function civilianRow(dirX: number, dirY: number): number {
  if (Math.abs(dirX) > Math.abs(dirY) * 0.8) return dirX < 0 ? CIVILIAN_ROWS.left : CIVILIAN_ROWS.right;
  return dirY < 0 ? CIVILIAN_ROWS.up : CIVILIAN_ROWS.down;
}

export interface CivilianDraw {
  hurt?: boolean;
  flash?: boolean;
  /** 크기 배율 (탑승하며 작아질 때) */
  scale?: number;
}

/** 시트의 한 칸을 (x, y) 를 몸 중심으로 그린다 */
export function drawCivilianFrame(ctx: CanvasRenderingContext2D, look: number, col: number, row: number, x: number, y: number, o: CivilianDraw = {}): void {
  const sheet = civilianSheet(look, o.hurt, o.flash);
  if (!sheet) return;
  const size = CIVILIAN_SIZE * (o.scale ?? 1);
  // 발이 제자리에 남도록 발 기준으로 줄인다
  const top = y + CIVILIAN_FOOT - (CIVILIAN_SIZE / 2 + CIVILIAN_FOOT) * (o.scale ?? 1);
  ctx.drawImage(sheet, col * CIVILIAN_CELL, row * CIVILIAN_CELL, CIVILIAN_CELL, CIVILIAN_CELL, Math.round(x - size / 2), Math.round(top), size, size);
}

export function drawCivilianShadow(ctx: CanvasRenderingContext2D, x: number, y: number, flat: boolean, alpha = 1): void {
  ctx.globalAlpha = 0.3 * alpha;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(x, y + (flat ? 16 : CIVILIAN_FOOT), flat ? 20 : 11, flat ? 5 : 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

const pickFrame = (frames: readonly number[], t: number, rate: number): number => frames[Math.floor(Math.max(0, t) * rate) % frames.length];

/** 쓰러진 뒤 누운 몸만 남았는가 */
const isLaidOut = (c: Civilian): boolean => c.state === 'dead' && c.poseTime >= CIVILIANS.fallTime;

/** 넘어가고 누운 그림의 방향: 보던 쪽의 반대로 넘어간다 */
function flatRow(c: Civilian): number {
  const right = Math.abs(c.dirX) > 0.2 ? c.dirX > 0 : (c.look & 1) === 0;
  return right ? CIVILIAN_ROWS.right : CIVILIAN_ROWS.left;
}

/** 살아 있는 시민의 자세 → 시트 열 */
function columnOf(c: Civilian, time: number): number {
  const t = time + (c.look % 16) * 0.11;
  switch (c.pose) {
    case 'wave':
      return pickFrame([2, 3, 4, 3], t, 7);
    case 'run':
    case 'board':
      return pickFrame(CIVILIAN_FRAMES.run, t, 11);
    case 'sneak':
      return pickFrame(CIVILIAN_FRAMES.sneak, t, 8);
    case 'cower':
      return pickFrame(CIVILIAN_FRAMES.cower, t, 5);
    case 'hit':
      return CIVILIAN_FRAMES.hit;
    case 'fall':
      return c.poseTime < CIVILIANS.fallTime * 0.45 ? CIVILIAN_FRAMES.fall[0] : CIVILIAN_FRAMES.fall[1];
    default:
      return pickFrame(CIVILIAN_FRAMES.idle, t, 1.6);
  }
}

function footRing(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, y + CIVILIAN_FOOT, 14, 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

const FOLLOW = '#6cf08a';
const WAIT = '#ffd166';

/** 바닥 단계: 쓰러져 남은 몸 (작전이 끝날 때까지 남는다). 감염된 사람은 그 자리에 숙주가 있어 그리지 않는다 */
export function drawCivilianBodiesDown(ctx: CanvasRenderingContext2D, state: RunState): void {
  const o = state.objective;
  if (o.kind !== 'rescue') return;
  for (const c of o.civilians) {
    if (!isLaidOut(c) || c.infected) continue;
    drawCivilianShadow(ctx, c.x, c.y, true, 0.7);
    drawCivilianFrame(ctx, c.look, CIVILIAN_FRAMES.lying, flatRow(c), c.x, c.y, { hurt: true });
  }
}

/** 몸 단계: 살아 있는 시민, 쓰러지는 중인 시민, 수송기에 오르는 시민. 대원보다 먼저 그려 대원을 가리지 않는다 */
export function drawCivilians(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const o = state.objective;
  if (o.kind !== 'rescue') return;
  // 아래쪽 사람이 위쪽 사람을 덮도록 y 순서로 그린다
  const order = o.civilians.filter((c) => !isLaidOut(c)).sort((a, b) => a.y - b.y);
  for (const c of order) {
    if (c.state === 'dead') {
      if (c.infected) continue;
      const col = columnOf(c, time);
      drawCivilianShadow(ctx, c.x, c.y, col !== CIVILIAN_FRAMES.fall[0]);
      drawCivilianFrame(ctx, c.look, col, col === CIVILIAN_FRAMES.fall[0] ? civilianRow(c.dirX, c.dirY) : flatRow(c), c.x, c.y, { hurt: true, flash: c.poseTime < 0.09 });
      continue;
    }
    if (c.state === 'boarded') {
      // 램프로 뛰어 올라 작아지며 흐려진다
      const k = c.poseTime / CIVILIANS.boardTime;
      if (k >= 1) continue;
      const ship = state.dropship;
      const x = ship ? c.x + (ship.x - c.x) * k : c.x;
      const y = ship ? c.y + (ship.y - c.y) * k : c.y - 10 * k;
      const row = ship ? civilianRow(ship.x - c.x, ship.y - c.y) : civilianRow(c.dirX, c.dirY);
      ctx.globalAlpha = 1 - k * k;
      drawCivilianFrame(ctx, c.look, pickFrame(CIVILIAN_FRAMES.run, time, 11), row, x, y, { hurt: c.hp < c.maxHp, scale: 1 - 0.4 * k });
      ctx.globalAlpha = 1;
      continue;
    }
    const following = c.state === 'following';
    drawCivilianShadow(ctx, c.x, c.y, false);
    footRing(ctx, c.x, c.y, following ? FOLLOW : WAIT, following ? 0.5 : 0.85);
    // 맞은 뒤 다시 다치지 않는 동안 깜빡인다
    const blink = c.invuln > 0 && Math.floor(time * 12) % 2 === 0;
    ctx.globalAlpha = blink ? 0.45 : 1;
    drawCivilianFrame(ctx, c.look, columnOf(c, time), civilianRow(c.dirX, c.dirY), c.x, c.y, { hurt: c.hp < c.maxHp, flash: c.pose === 'hit' && c.poseTime < 0.09 });
    ctx.globalAlpha = 1;
  }
}

/** 머리 위의 작은 체력 칸 (대원의 체력 칸 cellsView.ts 와 같은 색). 마지막 한 칸은 빨갛게 깜박인다 */
function hpCells(ctx: CanvasRenderingContext2D, c: Civilian, time: number): void {
  const w = 7;
  const h = 6;
  const gap = 2;
  const total = c.maxHp * w + (c.maxHp - 1) * gap;
  const x0 = Math.round(c.x - total / 2);
  const y0 = Math.round(c.y - CIVILIAN_SIZE / 2 - (c.pose === 'cower' || c.pose === 'sneak' ? 0 : 6));
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x0 - 2, y0 - 2, total + 4, h + 4);
  for (let i = 0; i < c.maxHp; i++) {
    const on = i < c.hp;
    const last = c.hp === 1 && Math.floor(time * 5) % 2 === 0;
    ctx.fillStyle = on ? (c.hp === 1 ? (last ? '#ff465a' : '#ff8a96') : FOLLOW) : '#3a1a20';
    ctx.fillRect(x0 + i * (w + gap), y0, w, h);
  }
}

/** 위 단계: 이름표, 꺼내는 진행 고리, 체력 칸 */
export function drawCivilianMarks(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const o = state.objective;
  if (o.kind !== 'rescue') return;
  const need = Math.round((o.def.freeTime ?? 0) / state.balance.run.fixedDt);
  for (const c of o.civilians) {
    if (c.state === 'following' && c.hp < c.maxHp) hpCells(ctx, c, time);
    if (c.state !== 'waiting') continue;
    const top = c.y - CIVILIAN_SIZE / 2 - (c.pose === 'cower' ? -6 : 8);
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(CIVILIAN_NAME, c.x, top);
    ctx.fillStyle = WAIT;
    ctx.fillText(CIVILIAN_NAME, c.x, top);
    if (need <= 0) continue;
    // 꺼내는 중: 곁에 머물러야 하는 범위와, 머문 시간만큼 차는 고리
    ctx.beginPath();
    ctx.arc(c.x, c.y, o.def.findRadius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,209,102,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (c.freeTicks > 0) {
      const k = Math.min(1, c.freeTicks / need);
      for (const [color, width] of [['rgba(0,0,0,0.7)', 7], [WAIT, 4]] as const) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
  }
}

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (globalThis as unknown as { __slCivilianArt: unknown }).__slCivilianArt = { stats: civilianSheetStats, sheets };
}
