// 기지 단면도 그리기의 공통 바탕: 격자 치수, 픽셀 펜, 결정적 해시, 색.
// 한 그림 안에서 픽셀 크기를 섞지 않는다(아트 디렉션 10). 모든 도형은 U 배수 좌표에 그린다.
import { GRID_COLS, GRID_FLOORS } from '../../content/facilities';

/** 픽셀 한 칸 = 2 CSS 픽셀. (결정 57에서 3 → 2: 같은 화면 크기에 칸 안을 1.5배 자세히 그린다) */
export const U = 2;
export const LEFT = 21;
export const CELL_W = 45;
export const CELL_H = 33;
export const GAP = 3;
export const SKY_H = 33;
export const ROOMS_H = 27;
export const TOPSOIL = 6;
export const GRID_TOP = SKY_H + ROOMS_H + TOPSOIL;
export const RIGHT_PAD = 9;
export const BOTTOM_PAD = 9;
/** 캔버스 CSS 픽셀 크기 (결정 57 전과 같은 726 × 438: 칸 좌표·위젯 비율이 바뀌지 않는다) */
export const CANVAS_W = (LEFT + GRID_COLS * CELL_W + (GRID_COLS - 1) * GAP + RIGHT_PAD) * U;
export const CANVAS_H = (GRID_TOP + GRID_FLOORS * (CELL_H + GAP) + BOTTOM_PAD) * U;
/** 픽셀 단위 폭·높이 */
export const WU = CANVAS_W / U;
export const HU = CANVAS_H / U;
/** 방 바닥 윗면 (칸 안 y) */
export const FLOOR_Y = CELL_H - 5;

/** 칸 왼쪽 위 (픽셀 단위) */
export function cellX(col: number): number {
  return LEFT + col * (CELL_W + GAP);
}
export function cellY(floor: number): number {
  return GRID_TOP + (floor - 1) * (CELL_H + GAP);
}

/** 칸의 캔버스 픽셀 사각형 */
export function cellRect(floor: number, col: number): { x: number; y: number; w: number; h: number } {
  return { x: cellX(col) * U, y: cellY(floor) * U, w: CELL_W * U, h: CELL_H * U };
}

/** 캔버스 픽셀 좌표 → 칸 (없으면 null) */
export function hitCell(px: number, py: number): { floor: number; col: number } | null {
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const r = cellRect(floor, col);
      if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) return { floor, col };
    }
  }
  return null;
}

/** 외곽선(카툰 굵은 선) */
export const OUTLINE = '#06080b';
export const MONO = "'Cascadia Mono', 'D2Coding', Consolas, ui-monospace, monospace";

/** 공용 뜻 색 (style.css 토큰과 같은 값. Canvas 는 CSS 변수를 읽지 않으므로 값을 옮겨 둔다) */
export const TOKEN = {
  action: '#ffb84a',
  actionHi: '#ffcd7a',
  safe: '#6cf08a',
  risk: '#ff6668',
  caution: '#ffd166',
  tech: '#a88bff',
  ally: '#5aa8ff',
  ink1: '#e4e9e9',
  ink2: '#b6c2c6',
  ink3: '#8a99a3',
  surface0: '#0b1119',
} as const;

/** 따뜻한 조명 (차가운 어둠 속의 따뜻한 빛) */
export const LAMP = '#ffd9a0';
export const LAMP_DIM = '#7a6440';

/** 결정적 정수 해시 (흙 무늬·인원 위상 등). 게임 RNG 와 무관한 연출 전용 */
export function hash(a: number, b: number, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 0~1 결정적 난수 */
export function hash01(a: number, b: number, c = 0): number {
  return (hash(a, b, c) % 10000) / 10000;
}

export class Pen {
  constructor(
    readonly g: CanvasRenderingContext2D,
    /** 원점 (픽셀 단위) */
    public ox = 0,
    public oy = 0,
  ) {}
  /** 원점 기준 픽셀 단위 사각형 (정수 픽셀에 맞춘다) */
  px(x: number, y: number, w: number, h: number, color: string): void {
    if (w <= 0 || h <= 0) return;
    this.g.fillStyle = color;
    this.g.fillRect(Math.round(this.ox + x) * U, Math.round(this.oy + y) * U, Math.round(w) * U, Math.round(h) * U);
  }
  /** 외곽선 두른 사각형 */
  box(x: number, y: number, w: number, h: number, fill: string, line = OUTLINE): void {
    this.px(x - 1, y - 1, w + 2, h + 2, line);
    this.px(x, y, w, h, fill);
  }
  /** 반투명 사각형 */
  alpha(x: number, y: number, w: number, h: number, color: string, a: number): void {
    const prev = this.g.globalAlpha;
    this.g.globalAlpha = prev * a;
    this.px(x, y, w, h, color);
    this.g.globalAlpha = prev;
  }
  /** 픽셀 단위 원점 이동 */
  at(x: number, y: number): Pen {
    return new Pen(this.g, this.ox + x, this.oy + y);
  }
}

/** 칸 원점 펜 */
export function cellPen(g: CanvasRenderingContext2D, floor: number, col: number): Pen {
  return new Pen(g, cellX(col), cellY(floor));
}

/** 외곽선 있는 작은 글자 (칸 이름표 등). x·y 는 픽셀 단위 */
export function label(p: Pen, text: string, color: string, x = 2, y = 2, size = 10): void {
  const g = p.g;
  g.font = `bold ${size}px ${MONO}`;
  g.textBaseline = 'top';
  const X = (p.ox + x) * U;
  const Y = (p.oy + y) * U;
  const w = Math.ceil(g.measureText(text).width);
  g.fillStyle = 'rgba(6, 8, 11, 0.72)';
  g.fillRect(X - 2, Y - 1, w + 4, size + 3);
  g.fillStyle = color;
  g.fillText(text, X, Y + 0.5);
}

/** 0 ↔ 1 사이를 부드럽게 오가는 값 */
export function wave(t: number, speed: number, phase = 0): number {
  return 0.5 + 0.5 * Math.sin(t * speed + phase);
}

/** 계단식(픽셀다운) 흔들림: 정수로 끊는다 */
export function step(t: number, fps: number, frames: number, phase = 0): number {
  return Math.floor(t * fps + phase) % frames;
}
