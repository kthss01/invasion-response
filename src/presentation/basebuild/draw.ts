// 기지 단면도 Canvas 그리기 (전략층 설계 04 7.3절, 결정 57 다듬기). 지면을 옆으로 자른 개미굴 같은 단면이다.
// 그리는 순서: 지층(캐시) → 어둠(캐시, 불 켜진 방 둘레만 밝다) → 따뜻한 빛 번짐 → 지상 방 → 통로·승강 갱도
//            → 칸(방·굴·공사·암반 표시) → 배관(인접 보너스) → 승강기 → 순간 연출 → 꼬리표 → 선택 표시.
// 순수 그리기 함수다: 상태(배치·활동·연출 목록·시각 t)만 읽고 캔버스에 그린다.
import { GRID_COLS, GRID_FLOORS, SHAFT_COL } from '../../content/facilities';
import { adjacencyPairList, type BaseLayout } from '../../meta/facilities';
import { canDigCell, cellStatus, pairTag, type BaseActivity, type BaseBuildUiState, type BaseBuildViewModel } from './model';
import { drawFx, lightUp, type BaseFx } from './fx';
import {
  CANVAS_H,
  CANVAS_W,
  CELL_H,
  CELL_W,
  FLOOR_Y,
  GAP,
  GRID_TOP,
  LAMP,
  MONO,
  OUTLINE,
  Pen,
  ROOMS_H,
  SKY_H,
  TOKEN,
  U,
  cellPen,
  cellRect,
  cellX,
  cellY,
  hash,
  label,
} from './pixel';
import {
  PALETTE,
  construction,
  damagedRoom,
  diggableMark,
  digWait,
  digging,
  drawFacilityRoom,
  elevatorCar,
  emptyCave,
  liftShaft,
  thermalCrack,
} from './rooms';
import { drawDarkness, drawStrata, drawStrataGlints, type LightSource } from './strata';
import { drawGroundRooms, drawSky, groundRooms } from './surface';

export { CANVAS_H, CANVAS_W, U, cellRect, hitCell } from './pixel';

/** 지휘실 위젯용 그림의 위쪽 경계(캔버스 픽셀)와 높이: 지하 격자만 그린다 */
export const HUB_TOP = (GRID_TOP - GAP) * U;
export const HUB_H = CANVAS_H - HUB_TOP;
/** 위젯에 지상 줄을 켰을 때(surface)의 위쪽 경계: 지면 바로 위 위장 시설까지 보인다 */
export const SURFACE_TOP = (SKY_H - 16) * U;
/** 지상 줄을 켜면 HUB_TOP 위로 늘어나는 높이 (캔버스 픽셀). 위젯 전체 높이 = HUB_H + SURFACE_H */
export const SURFACE_H = HUB_TOP - SURFACE_TOP;

/** 그리기 추가 입력 */
export interface DrawExtras {
  /** 연구·제작·포로 (없으면 해당 방은 대기 상태) */
  activity?: BaseActivity;
  /** 진행 중인 건설·완공 순간 연출 */
  fx?: BaseFx[];
  /** 위젯에 지상 위장 시설과 고정 방 줄도 그린다 (SURFACE_TOP 부터) */
  surface?: boolean;
  /** 지상 방 이름을 캔버스에 쓴다 (기본 true. 위젯이 DOM 글자를 겹칠 때 끈다) */
  roomLabels?: boolean;
}

const GROUP_COLOR: Record<string, string> = { lab: '#7fd4ff', workshop: TOKEN.action, uplink: TOKEN.safe, power: TOKEN.caution };

interface Tag {
  x: number;
  y: number;
  text: string;
  color: string;
}

/** 승강 통로가 위에서부터 몇 층까지 완공됐나 */
function liftDepth(layout: BaseLayout): number {
  let d = 0;
  while (d < GRID_FLOORS && layout.cells[d * GRID_COLS + SHAFT_COL].facility === 'lift') d++;
  return d;
}

/** 칸이 뚫려 있나 (굴착 끝) */
function open(layout: BaseLayout, floor: number, col: number): boolean {
  return layout.cells[(floor - 1) * GRID_COLS + col]?.excavated === true;
}

// ─── 빛 ───

function lightsOf(layout: BaseLayout, surface: boolean): { key: string; lights: LightSource[] } {
  const lights: LightSource[] = [];
  const keys: string[] = [];
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const st = cellStatus(layout, floor, col);
      const cx = cellX(col) + CELL_W / 2;
      const cy = cellY(floor) + CELL_H / 2;
      let r = 0;
      let power = 0;
      if (st.phase === 'built' && st.damaged) [r, power] = [22, 0.4];
      else if (st.phase === 'built') [r, power] = st.shaft ? [22, 0.75] : [36, 1];
      else if (st.phase === 'building' || st.phase === 'buildWait') [r, power] = [28, 0.75];
      else if (st.phase === 'digging') [r, power] = [20, 0.6];
      else if (st.phase === 'empty') [r, power] = [20, 0.5];
      else if (st.thermal) [r, power] = [16, 0.55];
      if (r > 0) {
        lights.push({ x: cx, y: cy, r, power });
        keys.push(`${floor}${col}${st.phase[0]}${st.damaged ? 'd' : ''}`);
      }
    }
  }
  if (surface) for (const room of groundRooms()) lights.push({ x: room.x + room.w / 2, y: SKY_H + ROOMS_H / 2, r: 30, power: 1 });
  return { key: `${surface ? 's' : 'h'}${keys.join('')}`, lights };
}

/** 불 켜진 방과 지열에서 흙으로 번지는 따뜻한 빛 (가산 합성) */
function drawWarmSpill(g: CanvasRenderingContext2D, layout: BaseLayout, t: number): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const st = cellStatus(layout, floor, col);
      const cx = (cellX(col) + CELL_W / 2) * U;
      const cy = (cellY(floor) + CELL_H / 2) * U;
      let color: string | null = null;
      let a = 0;
      let r = 0;
      if (st.phase === 'built' && st.damaged) {
        color = TOKEN.risk;
        a = 0.05 + 0.05 * Math.max(0, Math.sin(t * 6 + col));
        r = 30;
      } else if (st.phase === 'built' && st.facility) {
        color = st.shaft ? LAMP : PALETTE[st.facility].accent;
        a = 0.13;
        r = 40;
      } else if (st.phase === 'building') {
        color = TOKEN.caution;
        a = 0.08 + 0.04 * Math.sin(t * 6 + col);
        r = 30;
      }
      if (color) glow(g, cx, cy, r * U, color, a);
      if (st.thermal) glow(g, cx, cy + 6 * U, 24 * U, '#ff6a2a', 0.16 + 0.06 * Math.sin(t * 2.6 + floor));
    }
  }
  g.restore();
}

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number): void {
  const grad = g.createRadialGradient(x, y, r * 0.15, x, y, r);
  const hex = (v: number): string =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  grad.addColorStop(0, `${color}${hex(a)}`);
  grad.addColorStop(0.55, `${color}${hex(a * 0.45)}`);
  grad.addColorStop(1, `${color}00`);
  g.fillStyle = grad;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

// ─── 통로·승강 갱도 ───

/** 가로로 이웃한 뚫린 칸 사이 통로 (바닥 높이, 작은 등) */
function drawCorridors(root: Pen, layout: BaseLayout, t: number): void {
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS - 1; col++) {
      if (!open(layout, floor, col) || !open(layout, floor, col + 1)) continue;
      const x = cellX(col) + CELL_W - 2;
      const y = cellY(floor) + FLOOR_Y - 11;
      const w = GAP + 4;
      root.px(x, y - 1, w, 13, OUTLINE);
      root.px(x, y, w, 11, '#121a1f');
      root.px(x, y + 10, w, 1, '#2a3439');
      root.px(x, y + 2, w, 1, '#1c262c');
      const lit = (hash(floor, col, 5) + Math.floor(t * 0.5)) % 13 !== 0;
      root.px(x + 2, y, 3, 1, lit ? LAMP : '#5a4a30');
      if (lit) root.alpha(x + 1, y + 1, 5, 9, LAMP, 0.12);
    }
  }
}

/** 승강 갱도 이음: 칸 사이 틈과 (단면도) 지상까지 */
function drawShaftLinks(root: Pen, layout: BaseLayout, surface: boolean): void {
  const depth = liftDepth(layout);
  const x = cellX(SHAFT_COL);
  const fill = (y0: number, h: number): void => {
    root.px(x, y0, CELL_W, h, OUTLINE);
    root.px(x + 1, y0, CELL_W - 2, h, '#151d22');
    root.px(x + 13, y0, 2, h, '#4a5a62');
    root.px(x + CELL_W - 15, y0, 2, h, '#4a5a62');
    root.px(x + 21, y0, 1, h, '#2a3238');
    root.px(x + 24, y0, 1, h, '#2a3238');
  };
  // 지상 ~ 1층 (단면도) / 위젯 위 가장자리 ~ 1층
  if (surface) fill(SKY_H - 3, GRID_TOP - SKY_H + 3);
  else fill(GRID_TOP - GAP, GAP);
  for (let f = 1; f < depth; f++) fill(cellY(f) + CELL_H, GAP);
  if (surface) {
    // 지상 방 줄 높이의 승강장
    const ly = SKY_H + ROOMS_H - 5;
    root.px(x + 1, ly, CELL_W - 2, 2, '#2a3439');
    for (let k = 1; k < CELL_W - 1; k++) root.px(x + k, ly, 1, 1, Math.floor(k / 2) % 2 ? TOKEN.caution : '#1a1a14');
  }
}

/** 승강기 차량: 층마다 멈췄다가 오르내린다 */
function drawElevator(root: Pen, layout: BaseLayout, t: number, surface: boolean): void {
  const depth = liftDepth(layout);
  const stops: number[] = [];
  if (surface) stops.push(SKY_H + ROOMS_H - 5 - 12);
  for (let f = 1; f <= depth; f++) stops.push(cellY(f) + FLOOR_Y - 12);
  if (stops.length === 0) return;
  let y = stops[0];
  if (stops.length > 1) {
    const order = [...stops.keys(), ...[...stops.keys()].reverse().slice(1, -1)];
    const seg = 2.6; // 멈춤 1.6 + 이동 1.0
    const total = order.length * seg;
    const k = ((t % total) + total) % total;
    const i = Math.floor(k / seg);
    const local = k - i * seg;
    const a = stops[order[i]];
    const b = stops[order[(i + 1) % order.length]];
    if (local < 1.6) y = a;
    else {
      const m = (local - 1.6) / 1.0;
      const ease = m * m * (3 - 2 * m);
      y = Math.round(a + (b - a) * ease);
    }
  }
  elevatorCar(root.at(cellX(SHAFT_COL) + 15, y), t);
}

// ─── 인접 배관과 꼬리표 ───

function drawConduits(root: Pen, layout: BaseLayout, t: number): Tag[] {
  const tags: Tag[] = [];
  const damaged = (c: { floor: number; col: number }): boolean => layout.cells[(c.floor - 1) * GRID_COLS + c.col]?.damaged === true;
  for (const pair of adjacencyPairList(layout)) {
    // 손상된 시설은 인접 보너스가 꺼진다. 발전 시설만 인접 보너스를 포함한 출력을 유지한다 (13-base-defense 4.2절 [잠정])
    const broken = pair.group !== 'power' && (damaged(pair.a) || damaged(pair.b));
    const color = broken ? '#3a3a3a' : GROUP_COLOR[pair.group];
    const pulse = broken ? 0.6 : 0.55 + 0.4 * Math.sin(t * 2.4 + pair.a.col + pair.a.floor);
    if (pair.a.floor === pair.b.floor) {
      const left = Math.min(pair.a.col, pair.b.col);
      const x = cellX(left) + CELL_W - 3;
      const y = cellY(pair.a.floor) + 6;
      root.px(x, y - 1, GAP + 6, 5, OUTLINE);
      root.px(x, y, GAP + 6, 3, '#3a464c');
      root.alpha(x, y + 1, GAP + 6, 1, color, pulse);
      if (broken) {
        // 끊긴 배관: 가운데가 비고 가끔 불꽃이 튄다
        root.px(x + 3, y, 3, 3, OUTLINE);
        if (Math.floor(t * 6 + x) % 7 === 0) root.px(x + 4, y + 1, 1, 1, TOKEN.caution);
        continue;
      }
      // 흐르는 빛 점
      const dot = Math.floor(t * 8) % (GAP + 6);
      root.px(x + dot, y + 1, 1, 1, '#ffffff');
      tags.push({ x: (x + (GAP + 6) / 2) * U, y: (cellY(pair.a.floor) + 14) * U, text: pairTag(pair.group), color });
    } else {
      const upper = Math.min(pair.a.floor, pair.b.floor);
      const x = cellX(pair.a.col) + CELL_W - 10;
      const y = cellY(upper) + CELL_H - 3;
      root.px(x - 1, y, 5, GAP + 6, OUTLINE);
      root.px(x, y, 3, GAP + 6, '#3a464c');
      root.alpha(x + 1, y, 1, GAP + 6, color, pulse);
      if (broken) {
        root.px(x, y + 3, 3, 3, OUTLINE);
        continue;
      }
      root.px(x + 1, y + (Math.floor(t * 8) % (GAP + 6)), 1, 1, '#ffffff');
      tags.push({ x: (x - 12) * U, y: (y + (GAP + 6) / 2) * U, text: pairTag(pair.group), color });
    }
  }
  return tags;
}

function drawTags(g: CanvasRenderingContext2D, tags: Tag[]): void {
  g.font = `bold 10px ${MONO}`;
  g.textBaseline = 'middle';
  for (const tag of tags) {
    const w = Math.ceil(g.measureText(tag.text).width) + 9;
    const x = Math.round(tag.x - w / 2);
    const y = Math.round(tag.y);
    g.fillStyle = OUTLINE;
    g.fillRect(x - 2, y - 8, w + 4, 16);
    g.fillStyle = '#0d1418';
    g.fillRect(x, y - 6, w, 12);
    g.fillStyle = tag.color;
    g.fillRect(x, y - 6, 2, 12);
    g.fillText(tag.text, x + 5, y + 0.5);
  }
}

function drawSelection(g: CanvasRenderingContext2D, floor: number, col: number, t: number): void {
  const r = cellRect(floor, col);
  const k = 2 * U;
  const off = Math.round((1 + Math.sin(t * 5)) * 1.5);
  g.fillStyle = TOKEN.action;
  const L = 8 * U;
  const x0 = r.x - off - U;
  const y0 = r.y - off - U;
  const x1 = r.x + r.w + off + U;
  const y1 = r.y + r.h + off + U;
  g.fillRect(x0, y0, L, k);
  g.fillRect(x0, y0, k, L);
  g.fillRect(x1 - L, y0, L, k);
  g.fillRect(x1 - k, y0, k, L);
  g.fillRect(x0, y1 - k, L, k);
  g.fillRect(x0, y1 - L, k, L);
  g.fillRect(x1 - L, y1 - k, L, k);
  g.fillRect(x1 - k, y1 - L, k, L);
}

// ─── 칸 ───

function drawCells(g: CanvasRenderingContext2D, layout: BaseLayout, t: number, extras: DrawExtras): void {
  const fx = extras.fx ?? [];
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const st = cellStatus(layout, floor, col);
      const p = cellPen(g, floor, col);
      const seed = hash(floor, col, 11);
      if (st.shaft && st.phase !== 'rock' && st.phase !== 'digWait' && st.phase !== 'digging') {
        liftShaft(p, floor, st.phase === 'built', t);
        if (st.phase === 'building' || st.phase === 'buildWait') {
          p.alpha(1, 1, CELL_W - 2, CELL_H - 2, '#000000', 0.35);
          for (let y = 3; y < CELL_H - 3; y += 6) p.px(16, y, 13, 1, '#b8913a');
          if (st.phase === 'building') {
            p.px(2, CELL_H - 3, CELL_W - 4, 2, '#000000b0');
            p.px(2, CELL_H - 3, Math.round((CELL_W - 4) * st.progress), 2, TOKEN.action);
          }
          label(p, st.phase === 'building' ? `승강 ${st.job?.daysLeft ?? 0}일` : '승강 대기', TOKEN.caution);
        } else if (st.phase === 'empty') label(p, '통로 칸', TOKEN.ink3);
        continue;
      }
      switch (st.phase) {
        case 'rock':
          if (st.thermal) thermalCrack(p, t);
          if (canDigCell(layout, floor, col)) diggableMark(p, t);
          break;
        case 'digWait':
          if (st.thermal) thermalCrack(p, t);
          digWait(p);
          break;
        case 'digging':
          if (st.thermal) thermalCrack(p, t);
          digging(p, st, t, seed);
          break;
        case 'empty':
          emptyCave(p, t, seed, st.thermal);
          break;
        case 'buildWait':
        case 'building':
          construction(p, st, t, seed, extras.activity);
          break;
        case 'built': {
          if (st.damaged && st.facility !== 'lift') damagedRoom(p, st.facility!, st, { t, seed, activity: extras.activity, thermal: st.thermal });
          else drawFacilityRoom(p, st.facility!, { t, seed, activity: extras.activity, thermal: st.thermal });
          const on = lightUp(fx, floor, col, t);
          if (on < 1) p.alpha(1, 1, CELL_W - 2, CELL_H - 2, '#020407', 0.8 * (1 - on));
          break;
        }
      }
    }
  }
}

/** 지층 + 어둠 + 빛 + 통로 + 칸 + 승강기 + 배관 + 연출. 인접 꼬리표 목록을 돌려준다(맨 위에 그리도록) */
function drawUnderground(g: CanvasRenderingContext2D, layout: BaseLayout, t: number, extras: DrawExtras, surface: boolean): Tag[] {
  const root = new Pen(g);
  drawStrata(g);
  const { key, lights } = lightsOf(layout, surface);
  drawDarkness(g, key, lights, SKY_H);
  drawStrataGlints(root, t);
  drawWarmSpill(g, layout, t);
  if (surface) drawGroundRooms(root, t, extras.roomLabels !== false);
  drawShaftLinks(root, layout, surface);
  drawCells(g, layout, t, extras);
  drawCorridors(root, layout, t);
  const tags = drawConduits(root, layout, t);
  drawElevator(root, layout, t, surface);
  for (const f of extras.fx ?? []) drawFx(cellPen(g, f.floor, f.col), f, t);
  // 층 표시 (왼쪽 여백)
  g.font = `bold 12px ${MONO}`;
  g.textBaseline = 'middle';
  for (let f = 1; f <= GRID_FLOORS; f++) {
    const y = (cellY(f) + CELL_H / 2) * U;
    g.fillStyle = OUTLINE;
    g.fillText(`B${f}`, 4 * U + 1, y + 1);
    g.fillStyle = TOKEN.action;
    g.fillText(`B${f}`, 4 * U, y);
  }
  return tags;
}

/**
 * 지휘실 위젯용: 지하 격자만 (0, 0)부터 CANVAS_W × HUB_H 로 그린다.
 * extras.surface 면 지상 위장 시설·고정 방 줄까지 CANVAS_W × (SURFACE_H + HUB_H) 로 그린다.
 */
export function drawBaseGrid(g: CanvasRenderingContext2D, layout: BaseLayout, t: number, extras: DrawExtras = {}): void {
  const surface = extras.surface === true;
  const top = surface ? SURFACE_TOP : HUB_TOP;
  g.imageSmoothingEnabled = false;
  g.save();
  g.clearRect(0, 0, CANVAS_W, CANVAS_H - top);
  g.translate(0, -top);
  if (surface) drawSky(new Pen(g), t);
  const tags = drawUnderground(g, layout, t, extras, surface);
  drawTags(g, tags);
  g.restore();
}

/** 기지 건설 화면 전체 단면도 (하늘·지상 방·지하) */
export function drawBaseCrossSection(
  g: CanvasRenderingContext2D,
  vm: BaseBuildViewModel,
  ui: BaseBuildUiState,
  t: number,
  fx: BaseFx[] = [],
): void {
  const layout = vm.layout;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, CANVAS_W, CANVAS_H);
  drawSky(new Pen(g), t);
  const tags = drawUnderground(g, layout, t, { activity: vm.activity, fx }, true);
  // 미리보기: 선택한 칸에 반투명 시설
  if (ui.selected && ui.preview) {
    const p = cellPen(g, ui.selected.floor, ui.selected.col);
    g.save();
    g.globalAlpha = 0.7;
    drawFacilityRoom(p, ui.preview, { t, seed: hash(ui.selected.floor, ui.selected.col, 11), activity: { research: true, engineering: true, enhancing: ['gene', 'mech', 'psi'] }, thermal: false });
    g.restore();
    label(p, '미리보기', TOKEN.ink1, 2, CELL_H - 9);
  }
  drawTags(g, tags);
  if (ui.selected) drawSelection(g, ui.selected.floor, ui.selected.col, t);
}
