// 미니맵 그리기 (결정 66): 지형 → 적 밀도 → 전리품 → 표식 → 분대 순서로 겹친다. 층마다 함수 하나이고 서로를 모른다.
import { drawMarkerIcon } from '../guide/markerIcons';
import { MARKER_COLORS, nearestTarget, type MapMarker } from '../guide/markers';
import { DENSITY_CELL, densityAlpha, pinToMap, toMap, type Density, type MapView, type MinimapTerrain } from './minimapModel';

export interface MinimapFrame {
  terrain: MinimapTerrain | null;
  density: Density | null;
  /** 전리품·지휘 개체 (범위 밖이면 그리지 않는다) */
  field: readonly MapMarker[];
  /** 목표·후송·보스·쓰러진 대원 (범위 밖이면 테두리에 붙인다) */
  markers: readonly MapMarker[];
  /** 화면에 보이는 전장의 절반 크기(월드) */
  viewHalfW: number;
  viewHalfH: number;
  /** 야간 시야 반경(월드) */
  visibility?: number;
  /** 분대가 보는 방향 */
  faceX: number;
  faceY: number;
  /** 시뮬레이션 시간. 깜빡임에 쓴다 */
  time: number;
  /** 움직임 줄이기 */
  calm: boolean;
  /** 표식 반지름(px) */
  icon: number;
}

type Pen = CanvasRenderingContext2D;
const GRID = 500; // 눈금 간격(월드)

export function drawMinimap(ctx: Pen, v: MapView, f: MinimapFrame): void {
  ctx.clearRect(0, 0, v.w, v.h);
  ctx.fillStyle = 'rgba(8, 13, 19, 0.8)';
  ctx.fillRect(0, 0, v.w, v.h);
  drawGrid(ctx, v);
  if (f.terrain) drawTerrain(ctx, v, f.terrain);
  if (f.density) drawDensity(ctx, v, f.density);
  drawSight(ctx, v, f);
  for (const m of f.field) {
    const p = toMap(v, m.x, m.y);
    if (p.x < 3 || p.y < 3 || p.x > v.w - 3 || p.y > v.h - 3) continue;
    drawMarkerIcon(ctx, m.kind, p.x, p.y, m.kind === 'loot' ? f.icon * 0.5 : f.icon * 0.9, m.color ?? MARKER_COLORS[m.kind]);
  }
  drawObjectives(ctx, v, f);
  drawSquad(ctx, v, f);
}

function drawGrid(ctx: Pen, v: MapView): void {
  ctx.strokeStyle = 'rgba(120, 160, 180, 0.13)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const hw = v.w / 2 / v.scale;
  const hh = v.h / 2 / v.scale;
  for (let x = Math.ceil((v.px - hw) / GRID) * GRID; x < v.px + hw; x += GRID) {
    const sx = Math.round(toMap(v, x, 0).x) + 0.5;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, v.h);
  }
  for (let y = Math.ceil((v.py - hh) / GRID) * GRID; y < v.py + hh; y += GRID) {
    const sy = Math.round(toMap(v, 0, y).y) + 0.5;
    ctx.moveTo(0, sy);
    ctx.lineTo(v.w, sy);
  }
  ctx.stroke();
}

/** 지형 층: 경계 밖을 어둡게, 벽은 밝은 회청색 덩어리로. 얇은 벽도 1px 아래로 사라지지 않게 한다 */
function drawTerrain(ctx: Pen, v: MapView, t: MinimapTerrain): void {
  if (t.bounds) {
    const a = toMap(v, t.bounds.x0, t.bounds.y0);
    const b = toMap(v, t.bounds.x1, t.bounds.y1);
    ctx.beginPath();
    ctx.rect(0, 0, v.w, v.h);
    ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fill('evenodd');
  }
  ctx.fillStyle = 'rgba(138, 153, 163, 0.75)';
  for (const w of t.walls) {
    const a = toMap(v, w.x0, w.y0);
    const b = toMap(v, w.x1, w.y1);
    if (b.x < 0 || b.y < 0 || a.x > v.w || a.y > v.h) continue;
    ctx.fillRect(a.x, a.y, Math.max(1.5, b.x - a.x), Math.max(1.5, b.y - a.y));
  }
}

function drawDensity(ctx: Pen, v: MapView, d: Density): void {
  const size = DENSITY_CELL * v.scale;
  ctx.fillStyle = '#ff6668';
  for (let j = 0; j < d.rows; j++) {
    for (let i = 0; i < d.cols; i++) {
      const n = d.counts[j * d.cols + i];
      if (n === 0) continue;
      const p = toMap(v, d.x0 + i * DENSITY_CELL, d.y0 + j * DENSITY_CELL);
      ctx.globalAlpha = densityAlpha(n);
      ctx.fillRect(p.x + 0.5, p.y + 0.5, size - 1, size - 1);
    }
  }
  ctx.globalAlpha = 1;
}

/** 지금 화면에 보이는 범위. 야간에는 네모 대신 시야 원을 그린다 */
function drawSight(ctx: Pen, v: MapView, f: MinimapFrame): void {
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(182, 194, 198, 0.45)';
  if (f.visibility !== undefined) {
    ctx.beginPath();
    ctx.arc(v.w / 2, v.h / 2, f.visibility * v.scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(182, 194, 198, 0.1)';
    ctx.fill();
    ctx.stroke();
    return;
  }
  const w = f.viewHalfW * v.scale;
  const h = f.viewHalfH * v.scale;
  ctx.strokeRect(Math.round(v.w / 2 - w) + 0.5, Math.round(v.h / 2 - h) + 0.5, Math.round(w * 2), Math.round(h * 2));
}

/** 표식의 겹침 순서: 뒤에 그릴수록 위에 온다 */
function weight(m: MapMarker, main: MapMarker | null): number {
  return m === main ? 3 : m.kind === 'downed' ? 2 : m.dim || m.guide === 'none' ? 0 : 1;
}

function drawObjectives(ctx: Pen, v: MapView, f: MinimapFrame): void {
  const main = nearestTarget(f.markers, v.px, v.py);
  const inset = f.icon + 5;
  if (main) {
    // 분대에서 지금 갈 곳까지 점선
    const p = pinToMap(v, main.x, main.y, inset);
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = main.color ?? MARKER_COLORS[main.kind];
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(v.w / 2, v.h / 2);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  const order = f.markers.slice().sort((a, b) => weight(a, main) - weight(b, main));
  for (const m of order) {
    const p = pinToMap(v, m.x, m.y, inset);
    const color = m.color ?? MARKER_COLORS[m.kind];
    if (p.pinned) {
      // 테두리에 붙은 표식: 바깥쪽을 가리키는 작은 세모
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.beginPath();
      ctx.moveTo(f.icon + 5.5, 0);
      ctx.lineTo(f.icon + 1, -4);
      ctx.lineTo(f.icon + 1, 4);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
    if (m === main || m.urgent) {
      const k = f.calm ? 0.5 : (f.time * (m.urgent ? 1.6 : 0.9)) % 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, f.icon + 1 + k * 5, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 1 - k * 0.8;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    drawMarkerIcon(ctx, m.kind, p.x, p.y, m === main ? f.icon * 1.15 : f.icon, color, m.dim);
  }
}

/** 분대: 보는 쪽을 가리키는 파란 화살촉 */
function drawSquad(ctx: Pen, v: MapView, f: MinimapFrame): void {
  const r = Math.max(5, f.icon * 0.95);
  ctx.save();
  ctx.translate(v.w / 2, v.h / 2);
  ctx.rotate(Math.atan2(f.faceY, f.faceX));
  ctx.beginPath();
  ctx.moveTo(r * 1.25, 0);
  ctx.lineTo(-r * 0.85, -r * 0.85);
  ctx.lineTo(-r * 0.35, 0);
  ctx.lineTo(-r * 0.85, r * 0.85);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.stroke();
  ctx.fillStyle = '#5aa8ff';
  ctx.fill();
  ctx.restore();
}
