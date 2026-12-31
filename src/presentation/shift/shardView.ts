// 경험치 조각 그리기 (뱀서 전환). 회수 재료와 헷갈리지 않게 한다:
// 재료 = 그림자와 깜박이는 바닥 고리가 있는 뭉툭한 물건, 조각 = 그림자 없이 제자리에서 도는 파란 마름모.
// 그림은 처음 한 번 굽고 drawImage 로만 붙인다. 판정과 무관하다.
import { PIXEL } from '../../content/visuals';
import type { ShiftShard } from '../../simulation/shift';
import type { RunState } from '../../simulation/state';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;

/** 분대 레벨과 조각의 색. HUD(shift.css)와 같다 */
export const SHIFT_BLUE = { light: '#d6ebff', main: '#5aa8ff', dark: '#2563b0', rgb: '90, 168, 255' } as const;

/** 크기별 반높이 (아트 픽셀). 담긴 경험치가 많을수록 크다 */
const HALF = [4, 5, 7] as const;
/** 도는 동작: 프레임마다 마름모의 가로 비율 */
const TURN = [0.62, 0.42, 0.12, 0.42] as const;
const CELL = 18;
const POP_SEC = 0.22;

/** 담긴 경험치 → 크기 [잠정] */
export function shardSize(value: number): 0 | 1 | 2 {
  return value >= 8 ? 2 : value >= 3 ? 1 : 0;
}

/** 프레임 한 칸의 픽셀 (null = 빈칸). 순수 함수 */
export function shardPixels(size: 0 | 1 | 2, frame: number): (string | null)[][] {
  const h = HALF[size];
  const w = Math.max(0.6, h * TURN[frame % TURN.length]);
  const c = CELL / 2;
  const grid: (string | null)[][] = Array.from({ length: CELL }, () => Array<string | null>(CELL).fill(null));
  for (let y = 0; y < CELL; y++) {
    const dy = y + 0.5 - c;
    const span = w * (1 - Math.abs(dy) / h);
    for (let x = 0; x < CELL; x++) {
      const dx = x + 0.5 - c;
      if (Math.abs(dx) > span + 0.3 || Math.abs(dy) > h) continue;
      // 왼쪽 위 빛: 왼쪽 면은 밝고 오른쪽 아래 면은 어둡다
      grid[y][x] = dx < 0 ? (dy < 0 ? '#ffffff' : SHIFT_BLUE.light) : dy < 0 ? SHIFT_BLUE.main : SHIFT_BLUE.dark;
    }
  }
  const out = grid.map((r) => r.slice());
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      if (grid[y][x]) continue;
      if (grid[y - 1]?.[x] || grid[y + 1]?.[x] || grid[y][x - 1] || grid[y][x + 1]) out[y][x] = '#061020';
    }
  }
  return out;
}

let sheet: HTMLCanvasElement | null = null;

function shardSheet(): HTMLCanvasElement {
  if (sheet) return sheet;
  sheet = document.createElement('canvas');
  sheet.width = CELL * TURN.length;
  sheet.height = CELL * HALF.length;
  const ctx = sheet.getContext('2d')!;
  for (const size of [0, 1, 2] as const) {
    TURN.forEach((_, f) =>
      shardPixels(size, f).forEach((row, y) =>
        row.forEach((color, x) => {
          if (!color) return;
          ctx.fillStyle = color;
          ctx.fillRect(f * CELL + x, size * CELL + y, 1, 1);
        }),
      ),
    );
  }
  return sheet;
}

type InView = (x: number, y: number, m: number) => boolean;
const W = CELL * PX;

function stamp(ctx: CanvasRenderingContext2D, s: ShiftShard, x: number, y: number, frame: number): void {
  ctx.drawImage(shardSheet(), frame * CELL, shardSize(s.value) * CELL, CELL, CELL, snap(x) - W / 2, snap(y) - W / 2, W, W);
}

/** 바닥에 놓인 조각 (적 아래) */
export function drawIdleShards(ctx: CanvasRenderingContext2D, state: RunState, shards: readonly ShiftShard[], at: number, inView: InView): void {
  const dt = state.balance.run.fixedDt;
  for (const s of shards) {
    if (!s.alive || s.pulled || !inView(s.x, s.y, 20)) continue;
    const age = (state.tick - s.tick) * dt;
    const hop = age < POP_SEC ? Math.sin((age / POP_SEC) * Math.PI) * 14 : 0;
    stamp(ctx, s, s.x, s.y - hop, Math.floor(at * 7 + s.id * 0.6) % TURN.length);
  }
}

/** 회수 신호기에 끌려오는 조각의 꼬리가 다 길어지는 데 걸리는 시간(초)과 그때의 길이 */
const RUSH_SEC = 0.5;
const RUSH_TAIL = 120;

/**
 * 끌려오는 조각 (적 위): 뒤로 빛줄기를 끌며 빠르게 돈다. 줄기는 모아서 한 번에 긋는다.
 * 회수 신호기(rush)에 끌려오는 조각은 빨라질수록 꼬리가 길어지고, 흰 속줄이 한 겹 더 붙는다.
 */
export function drawPulledShards(ctx: CanvasRenderingContext2D, state: RunState, shards: readonly ShiftShard[], at: number, inView: InView): void {
  let any = false;
  let rushing = false;
  ctx.beginPath();
  for (const s of shards) {
    if (!s.alive || !s.pulled || !inView(s.x, s.y, s.rush === undefined ? 40 : RUSH_TAIL + 40)) continue;
    let dx = 0;
    let dy = 0;
    let near = Infinity;
    for (const m of state.squad) {
      if (m.state !== 'active') continue;
      const d = Math.hypot(m.x - s.x, m.y - s.y);
      if (d >= near) continue;
      near = d;
      dx = m.x - s.x;
      dy = m.y - s.y;
    }
    if (near === Infinity) continue;
    any = true;
    const rush = s.rush === undefined ? 0 : Math.min(1, s.rush / RUSH_SEC);
    if (rush > 0) rushing = true;
    const len = 26 + shardSize(s.value) * 8 + rush * RUSH_TAIL;
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - (dx / (near || 1)) * len, s.y - (dy / (near || 1)) * len);
  }
  if (!any) return;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = `rgba(${SHIFT_BLUE.rgb}, 0.4)`;
  ctx.lineWidth = rushing ? 8 : 6;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214, 235, 255, 0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const s of shards) if (s.alive && s.pulled && inView(s.x, s.y, 20)) stamp(ctx, s, s.x, s.y, Math.floor(at * 18 + s.id) % TURN.length);
}
