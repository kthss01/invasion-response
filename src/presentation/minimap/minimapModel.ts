// 미니맵 자료 (결정 66): 좌표 변환, 적 밀도, 지형 층. DOM·캔버스를 모르는 순수 함수다.
// 층 순서는 지형 → 적 밀도 → 전리품 → 표식이고 서로를 모른다. 실내 맵은 minimapTerrain 만 채우면 벽이 그려진다.
import { CELL } from '../../interior/layout';
import type { RunState } from '../../simulation/state';
import { wallBoxes } from '../interiorView';

export type MinimapMode = 'small' | 'large' | 'hidden';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 지형 층 입력. 끝없는 열린 전장은 null 이다. 좌표는 모두 월드 단위 */
export interface MinimapTerrain {
  /** 맵의 바깥 경계. 밖은 어둡게 칠한다 */
  bounds?: Box;
  /** 지나갈 수 없는 벽 */
  walls: readonly Box[];
}

/** 이번 작전의 지형. 실내 맵(결정 61)이면 벽과 맵 경계, 끝없는 열린 전장은 null */
export function minimapTerrain(state: RunState): MinimapTerrain | null {
  const w = state.walls;
  if (!w) return null;
  const { originX, originY, cols, rows } = w.layout;
  return { bounds: { x0: originX, y0: originY, x1: originX + cols * CELL, y1: originY + rows * CELL }, walls: wallBoxes(w) };
}

/** 미니맵 투영: 분대가 늘 가운데다. 크기는 CSS 픽셀 */
export interface MapView {
  w: number;
  h: number;
  /** 월드 단위당 픽셀 */
  scale: number;
  px: number;
  py: number;
}

/** 가로 절반이 덮는 월드 거리 [잠정]. 첫 잔해(800~1900)가 대부분 들어오는 넓이 */
const HALF_RANGE = { small: 1700, large: 2300 } as const;

/** 가운데 목표 줄의 너비(style.css .op-objective)와, 그 오른쪽 끝에서 띄울 간격 */
const GOAL_LINE = 600;
const GOAL_GAP = 20;

/** 창 크기별 미니맵 크기. 가운데 목표 줄과 아래 무전·일시정지 버튼 자리를 침범하지 않게 줄인다. taken = 위쪽에 다른 칸이 더 차지한 높이 */
export function minimapSize(mode: 'small' | 'large', winW: number, winH: number, taken = 0): { w: number; h: number } {
  const wide = winW >= 1600;
  const room = Math.max(160, Math.floor((winW - GOAL_LINE) / 2) - GOAL_GAP);
  if (mode === 'small') {
    const w = Math.min(wide ? 264 : 200, room);
    return { w, h: Math.round(w * 0.75) };
  }
  const w = Math.min(wide ? 480 : 336, room);
  return { w, h: Math.max(150, Math.min(Math.round(w * 0.85), winH - 440 - taken)) };
}

export function mapView(mode: 'small' | 'large', size: { w: number; h: number }, px: number, py: number): MapView {
  return { ...size, scale: size.w / 2 / HALF_RANGE[mode], px, py };
}

export function toMap(v: MapView, x: number, y: number): { x: number; y: number } {
  return { x: v.w / 2 + (x - v.px) * v.scale, y: v.h / 2 + (y - v.py) * v.scale };
}

export interface MapPoint {
  x: number;
  y: number;
  /** 범위 밖이라 테두리에 붙였으면 true. angle 은 목표 쪽 방향 */
  pinned: boolean;
  angle: number;
}

/** 표식 자리. 범위 밖이면 분대에서 목표로 가는 선이 테두리(inset 안쪽)와 만나는 점에 붙인다 */
export function pinToMap(v: MapView, x: number, y: number, inset: number): MapPoint {
  const dx = (x - v.px) * v.scale;
  const dy = (y - v.py) * v.scale;
  const hw = v.w / 2 - inset;
  const hh = v.h / 2 - inset;
  const angle = Math.atan2(dy, dx);
  const k = Math.min(hw / Math.max(1e-6, Math.abs(dx)), hh / Math.max(1e-6, Math.abs(dy)));
  if (k >= 1) return { x: v.w / 2 + dx, y: v.h / 2 + dy, pinned: false, angle };
  return { x: v.w / 2 + dx * k, y: v.h / 2 + dy * k, pinned: true, angle };
}

/** 적 밀도 격자 한 칸의 크기(월드) */
export const DENSITY_CELL = 120;

export interface Density {
  cols: number;
  rows: number;
  /** 왼쪽 위 칸의 월드 좌표. 칸이 월드에 붙어 있어 분대가 움직여도 얼룩이 떨리지 않는다 */
  x0: number;
  y0: number;
  counts: Uint16Array;
}

/**
 * 일반 적의 밀도. 점을 하나씩 찍지 않는다. 야간 작전에서는 null 이다: 미니맵으로 어둠 속 적을 미리 보면
 * 시야 규칙이 뜻을 잃는다. buffer 를 주면 다시 쓴다
 */
export function enemyDensity(state: RunState, v: MapView, buffer?: Uint16Array): Density | null {
  if (state.chapter.visibility !== undefined) return null;
  const hw = v.w / 2 / v.scale;
  const hh = v.h / 2 / v.scale;
  const i0 = Math.floor((v.px - hw) / DENSITY_CELL);
  const j0 = Math.floor((v.py - hh) / DENSITY_CELL);
  const cols = Math.floor((v.px + hw) / DENSITY_CELL) - i0 + 1;
  const rows = Math.floor((v.py + hh) / DENSITY_CELL) - j0 + 1;
  const n = cols * rows;
  const counts = buffer && buffer.length >= n ? buffer.fill(0) : new Uint16Array(n);
  for (const e of state.enemies) {
    // 구조물·지휘 개체·보스·포획 대상은 표식으로 따로 나온다
    if (!e.alive || e.fixed || e.commander || e.elite || e.kind === 'boss') continue;
    const i = Math.floor(e.x / DENSITY_CELL) - i0;
    const j = Math.floor(e.y / DENSITY_CELL) - j0;
    if (i >= 0 && i < cols && j >= 0 && j < rows) counts[j * cols + i] += 1;
  }
  return { cols, rows, x0: i0 * DENSITY_CELL, y0: j0 * DENSITY_CELL, counts };
}

/** 밀도 → 진하기. 한 마리도 흐리게 보이고, 여섯 마리부터 가장 진하다 */
export function densityAlpha(count: number): number {
  return count <= 0 ? 0 : Math.min(0.7, 0.16 + count * 0.09);
}

const NEXT: Record<MinimapMode, MinimapMode> = { small: 'large', large: 'hidden', hidden: 'small' };
export function nextMode(m: MinimapMode): MinimapMode {
  return NEXT[m];
}

/** 저장값 정리: 모르는 값은 작은 지도 */
export function normalizeMode(raw: unknown): MinimapMode {
  return raw === 'large' || raw === 'hidden' ? raw : 'small';
}
