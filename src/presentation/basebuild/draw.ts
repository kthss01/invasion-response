// 기지 단면도 Canvas 그리기 (전략층 설계 04 7.3절). 지면을 옆으로 자른 단면을 픽셀 단위(U)로 그린다.
// 그림체: 픽셀 + 살짝 카툰(굵은 어두운 외곽선, 둥근 모서리, 큰 머리 인원). 원작 화면·아트는 모사하지 않는다.
// 순수 그리기 함수다: 상태(뷰 모델·UI 상태·시각 t)만 읽고 캔버스에 그린다.
import { GRID_COLS, GRID_FLOORS, SHAFT_COL, facilityDef, type FacilityId } from '../../content/facilities';
import { cellStatus, pairTag, type BaseBuildUiState, type BaseBuildViewModel, type CellStatus } from './model';
import { adjacencyPairList, type BaseLayout } from '../../meta/facilities';

/** 픽셀 한 칸 = 3 CSS 픽셀 */
export const U = 3;
const LEFT = 14;
const CELL_W = 30;
const CELL_H = 22;
const GAP = 2;
const SKY_H = 22;
const ROOMS_H = 18;
const TOPSOIL = 4;
const GRID_TOP = SKY_H + ROOMS_H + TOPSOIL;
const RIGHT_PAD = 6;
export const CANVAS_W = (LEFT + GRID_COLS * CELL_W + (GRID_COLS - 1) * GAP + RIGHT_PAD) * U;
export const CANVAS_H = (GRID_TOP + GRID_FLOORS * (CELL_H + GAP) + 6) * U;

const OUTLINE = '#07090b';
const MONO = "'Cascadia Mono', 'D2Coding', Consolas, ui-monospace, monospace";

/** 칸의 캔버스 픽셀 사각형 */
export function cellRect(floor: number, col: number): { x: number; y: number; w: number; h: number } {
  return {
    x: (LEFT + col * (CELL_W + GAP)) * U,
    y: (GRID_TOP + (floor - 1) * (CELL_H + GAP)) * U,
    w: CELL_W * U,
    h: CELL_H * U,
  };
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

interface Palette {
  wall: string;
  accent: string;
  floor: string;
}

const PALETTE: Record<FacilityId, Palette> = {
  lift: { wall: '#1a2329', accent: '#ffb547', floor: '#11181c' },
  lab: { wall: '#173244', accent: '#7fd4ff', floor: '#0f2230' },
  workshop: { wall: '#3a2d1a', accent: '#ffb547', floor: '#271e11' },
  uplink: { wall: '#16302a', accent: '#6cf08a', floor: '#0e211c' },
  'uplink-large': { wall: '#123a30', accent: '#a6ff4d', floor: '#0b261f' },
  power: { wall: '#33301a', accent: '#ffd166', floor: '#232110' },
  'power-thermal': { wall: '#3d2216', accent: '#ff8a3d', floor: '#29160e' },
  'power-crystal': { wall: '#2c1d40', accent: '#c58bff', floor: '#1d132b' },
  'officer-school': { wall: '#29321f', accent: '#a6ff4d', floor: '#1b2214' },
  foundry: { wall: '#3d1d17', accent: '#ff6b4a', floor: '#29130f' },
  containment: { wall: '#12302d', accent: '#3ff0d2', floor: '#0b211f' },
  'psi-lab': { wall: '#2b1a3d', accent: '#d38bff', floor: '#1c1128' },
  'signal-decoder': { wall: '#18213d', accent: '#5aa8ff', floor: '#0f1529' },
  'gate-chamber': { wall: '#3a1420', accent: '#ff5d6c', floor: '#270c15' },
};

const GROUP_COLOR: Record<string, string> = { lab: '#7fd4ff', workshop: '#ffb547', uplink: '#6cf08a', power: '#ffd166' };

/** 결정적 정수 해시 (흙 얼룩·인원 위상 등) */
function hash(a: number, b: number, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

class Pen {
  constructor(
    readonly g: CanvasRenderingContext2D,
    public ox = 0,
    public oy = 0,
  ) {}
  /** 원점 기준 픽셀 단위 사각형 */
  px(x: number, y: number, w: number, h: number, color: string): void {
    this.g.fillStyle = color;
    this.g.fillRect(this.ox + x * U, this.oy + y * U, w * U, h * U);
  }
  at(x: number, y: number): Pen {
    return new Pen(this.g, x, y);
  }
}

// ─── 배경: 하늘·지상·고정 방·지층 ───

function drawSky(p: Pen, t: number): void {
  const g = p.g;
  const grad = g.createLinearGradient(0, 0, 0, SKY_H * U);
  grad.addColorStop(0, '#0a1424');
  grad.addColorStop(1, '#1a2c40');
  g.fillStyle = grad;
  g.fillRect(0, 0, CANVAS_W, SKY_H * U);
  for (let i = 0; i < 40; i++) {
    const x = hash(i, 1) % (CANVAS_W / U);
    const y = hash(i, 2) % (SKY_H - 8);
    const tw = (Math.floor(t * 2 + i) % 7) === 0 ? '#ffffff' : '#8aa0b8';
    p.px(x, y, 1, 1, tw);
  }
  // 먼 산 실루엣
  for (let x = 0; x < CANVAS_W / U; x++) {
    const h = 3 + ((hash(Math.floor(x / 6), 9) % 4) + Math.round(2 * Math.sin(x / 9)));
    p.px(x, SKY_H - 2 - h, 1, h, '#13202c');
  }
  // 지면
  p.px(0, SKY_H - 2, CANVAS_W / U, 2, '#2f3b2a');
  p.px(0, SKY_H - 2, CANVAS_W / U, 1, '#47583c');
  // 위장 시설: 창고, 안테나, 격납고 문 (승강 통로 위 = 출입구)
  const shaftX = LEFT + SHAFT_COL * (CELL_W + GAP);
  // 출입 건물
  p.px(shaftX + 6, SKY_H - 10, 18, 8, OUTLINE);
  p.px(shaftX + 7, SKY_H - 9, 16, 7, '#3b4a52');
  p.px(shaftX + 7, SKY_H - 9, 16, 1, '#55666e');
  p.px(shaftX + 12, SKY_H - 6, 6, 4, '#1a2329');
  p.px(shaftX + 9, SKY_H - 7, 2, 2, '#ffd166');
  p.px(shaftX + 19, SKY_H - 7, 2, 2, '#ffd166');
  // 안테나 (깜빡이는 표시등)
  const ax = LEFT + 1 * (CELL_W + GAP) + 10;
  p.px(ax, SKY_H - 16, 1, 14, '#6d7c84');
  p.px(ax - 3, SKY_H - 16, 7, 1, '#6d7c84');
  p.px(ax - 2, SKY_H - 13, 5, 1, '#6d7c84');
  p.px(ax, SKY_H - 17, 1, 1, Math.floor(t * 1.5) % 2 ? '#ff5d6c' : '#5a1f26');
  // 접시 안테나
  const dx = LEFT + 5 * (CELL_W + GAP) + 6;
  p.px(dx, SKY_H - 6, 2, 4, '#6d7c84');
  p.px(dx - 4, SKY_H - 10, 10, 2, OUTLINE);
  p.px(dx - 3, SKY_H - 11, 8, 2, '#a7b6bd');
  p.px(dx - 2, SKY_H - 12, 6, 1, '#cfdbe0');
  // 격납고 문 (오른쪽 끝)
  const hx = LEFT + 6 * (CELL_W + GAP) - 4;
  p.px(hx, SKY_H - 9, 30, 7, OUTLINE);
  p.px(hx + 1, SKY_H - 8, 28, 6, '#4b5547');
  for (let i = 0; i < 6; i++) p.px(hx + 2, SKY_H - 7 + i, 26, 1, i % 2 ? '#3d463a' : '#566252');
}

/** 지상 고정 방 (04 1.2절): 승강 통로 왼쪽 2개, 오른쪽 3개 */
const GROUND_ROOMS: { name: string; side: 'left' | 'right' }[] = [
  { name: '지휘실', side: 'left' },
  { name: '격납고', side: 'left' },
  { name: '병영', side: 'right' },
  { name: '연구 본부', side: 'right' },
  { name: '정비 본부', side: 'right' },
];

function drawGroundRooms(p: Pen, t: number): void {
  const top = SKY_H;
  p.px(0, top, CANVAS_W / U, ROOMS_H + TOPSOIL, '#2a2119');
  const sideSpan = SHAFT_COL * CELL_W + (SHAFT_COL - 1) * GAP;
  for (const side of ['left', 'right'] as const) {
    const rooms = GROUND_ROOMS.filter((r) => r.side === side);
    const x0 = side === 'left' ? LEFT : LEFT + (SHAFT_COL + 1) * (CELL_W + GAP);
    const w = Math.floor((sideSpan - (rooms.length - 1) * GAP) / rooms.length);
    rooms.forEach((room, i) => {
      const x = x0 + i * (w + GAP);
      p.px(x, top + 2, w, ROOMS_H - 3, OUTLINE);
      p.px(x + 1, top + 3, w - 2, ROOMS_H - 5, '#1d2a30');
      p.px(x + 1, top + ROOMS_H - 5, w - 2, 2, '#141d21');
      p.px(x + 1, top + 3, w - 2, 1, '#2b3b43');
      // 조명 (가끔 깜빡인다)
      const lit = Math.floor(t * 0.7 + x * 0.13) % 9 !== 0;
      p.px(x + Math.floor(w / 2) - 2, top + 3, 4, 1, lit ? '#ffd166' : '#6b5a33');
      // 책상·화면 실루엣
      p.px(x + w - 9, top + ROOMS_H - 9, 6, 4, '#0f171b');
      p.px(x + w - 8, top + ROOMS_H - 8, 4, 2, '#3f6b5a');
      p.g.font = `bold 10px ${MONO}`;
      p.g.fillStyle = '#c8d3d0';
      p.g.textBaseline = 'top';
      p.g.fillText(room.name, (x + 2) * U, (top + 5) * U);
    });
  }
}

function soilColor(floor: number): string {
  return ['#3b2c20', '#30241b', '#271d17', '#1e1713'][floor - 1] ?? '#1e1713';
}

function drawSoilBackground(p: Pen): void {
  p.px(0, GRID_TOP - GAP, CANVAS_W / U, CANVAS_H / U - GRID_TOP + GAP, soilColor(GRID_FLOORS));
  for (let f = 1; f <= GRID_FLOORS; f++) {
    const y = GRID_TOP + (f - 1) * (CELL_H + GAP) - GAP;
    p.px(0, y, CANVAS_W / U, CELL_H + GAP * 2, soilColor(f));
  }
  // 층 표시
  const g = p.g;
  g.font = `bold 12px ${MONO}`;
  g.textBaseline = 'middle';
  for (let f = 1; f <= GRID_FLOORS; f++) {
    const r = cellRect(f, 0);
    g.fillStyle = '#ffb547';
    g.fillText(`B${f}`, 2 * U, r.y + r.h / 2);
  }
}

// ─── 칸 ───

function drawRock(p: Pen, st: CellStatus, t: number): void {
  const base = soilColor(st.floor);
  p.px(0, 0, CELL_W, CELL_H, base);
  for (let i = 0; i < 26; i++) {
    const h = hash(st.floor * 10 + st.col, i);
    const x = h % CELL_W;
    const y = (h >>> 8) % CELL_H;
    const w = 1 + ((h >>> 16) % 3);
    p.px(x, y, Math.min(w, CELL_W - x), 1, i % 3 ? '#00000033' : '#ffffff10');
  }
  // 바위
  const rh = hash(st.col, st.floor, 7);
  p.px(4 + (rh % 18), 5 + ((rh >>> 5) % 10), 5, 3, '#4a3a2e');
  p.px(5 + (rh % 18), 5 + ((rh >>> 5) % 10), 3, 1, '#5d4b3c');
  if (st.thermal) drawThermalCrack(p, t, false);
}

/** 지열 분출: 주황 균열과 김 */
function drawThermalCrack(p: Pen, t: number, vent: boolean): void {
  const glow = 0.55 + 0.25 * Math.sin(t * 3);
  const crack = `rgba(255, 138, 61, ${glow.toFixed(2)})`;
  if (vent) {
    p.px(10, CELL_H - 4, 10, 2, OUTLINE);
    for (let i = 0; i < 4; i++) p.px(11 + i * 2.25, CELL_H - 4, 1, 2, crack);
  } else {
    const path = [
      [8, 20],
      [10, 17],
      [9, 14],
      [12, 11],
      [14, 13],
      [17, 9],
      [19, 12],
      [22, 8],
    ];
    for (const [x, y] of path) p.px(x, y, 2, 2, crack);
    p.px(13, 11, 6, 1, '#ffd166');
  }
  // 김 3갈래 (위로 오르며 옅어진다)
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.6 + i / 3) % 1;
    const x = 11 + i * 4 + Math.round(Math.sin(t * 2 + i) * 1.5);
    const y = (vent ? CELL_H - 5 : 9) - k * 8;
    p.g.globalAlpha = 0.6 * (1 - k);
    p.px(x, y, 2 + Math.round(k * 2), 2, '#e9e2d6');
    p.g.globalAlpha = 1;
  }
}

/** 방 틀: 굵은 외곽선 + 둥근 모서리 + 벽·바닥·천장등 */
function drawRoomShell(p: Pen, pal: Palette, lit: boolean): void {
  p.px(0, 0, CELL_W, CELL_H, OUTLINE);
  p.px(1, 1, CELL_W - 2, CELL_H - 2, pal.wall);
  p.px(1, CELL_H - 4, CELL_W - 2, 3, pal.floor);
  p.px(1, CELL_H - 4, CELL_W - 2, 1, '#00000055');
  p.px(1, 1, CELL_W - 2, 1, '#ffffff22');
  // 둥근 모서리
  for (const [x, y] of [
    [1, 1],
    [CELL_W - 2, 1],
    [1, CELL_H - 2],
    [CELL_W - 2, CELL_H - 2],
  ]) {
    p.px(x, y, 1, 1, OUTLINE);
  }
  if (lit) {
    const g = p.g;
    const cx = p.ox + (CELL_W / 2) * U;
    const grad = g.createRadialGradient(cx, p.oy + 2 * U, 2, cx, p.oy + 8 * U, 18 * U);
    grad.addColorStop(0, `${pal.accent}55`);
    grad.addColorStop(1, `${pal.accent}00`);
    g.fillStyle = grad;
    g.fillRect(p.ox + U, p.oy + U, (CELL_W - 2) * U, (CELL_H - 2) * U);
    p.px(CELL_W / 2 - 3, 1, 6, 1, pal.accent);
  }
}

/** 시설별 실내 소품 실루엣 (애니메이션 포함) */
function drawProps(p: Pen, id: FacilityId, pal: Palette, t: number, seed: number): void {
  const fy = CELL_H - 4; // 바닥 높이
  const a = pal.accent;
  const dark = '#0b1114';
  switch (id) {
    case 'lab': {
      // 실험대 2개 + 표본 관(거품)
      p.px(3, fy - 4, 9, 1, dark);
      p.px(4, fy - 3, 1, 3, dark);
      p.px(10, fy - 3, 1, 3, dark);
      for (let i = 0; i < 3; i++) {
        p.px(5 + i * 2, fy - 7, 1, 3, '#cfe9f5');
        p.px(5 + i * 2, fy - 5, 1, 1, i === 1 ? '#a6ff4d' : a);
      }
      p.px(19, fy - 11, 5, 11, OUTLINE);
      p.px(20, fy - 10, 3, 9, '#2a6b6a');
      const b = Math.floor(t * 3 + seed) % 8;
      p.px(21, fy - 3 - b, 1, 1, '#c8fff0');
      break;
    }
    case 'workshop': {
      // 작업대 + 움직이는 크레인
      p.px(3, fy - 4, 12, 1, '#5a4630');
      p.px(4, fy - 3, 2, 3, dark);
      p.px(12, fy - 3, 2, 3, dark);
      p.px(6, fy - 6, 4, 2, '#8d9aa0');
      p.px(2, 3, CELL_W - 4, 1, '#6d5a3c');
      const cx = 14 + Math.round(Math.sin(t * 0.8 + seed) * 8);
      p.px(cx, 4, 1, 6, '#8d9aa0');
      p.px(cx - 1, 10, 3, 1, a);
      p.px(22, fy - 6, 5, 6, '#4a3b28');
      p.px(22, fy - 6, 5, 1, '#6d5a3c');
      break;
    }
    case 'uplink':
    case 'uplink-large': {
      // 화면 벽 + 케이블
      const n = id === 'uplink-large' ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const sx = 3 + i * 6;
        p.px(sx, 4, 5, 5, OUTLINE);
        // 화면: 어두운 바탕에 신호 점 하나가 깜빡인다
        p.px(sx + 1, 5, 3, 3, '#1e3b30');
        const blip = hash(i, Math.floor(t * 2), seed);
        if (blip % 4 !== 0) p.px(sx + 1 + (blip % 3), 5 + ((blip >>> 3) % 3), 1, 1, a);
        p.px(sx + 2, 9, 1, 1, '#0b1a14');
      }
      p.px(3, fy - 3, CELL_W - 6, 1, '#0b1a14');
      p.px(4, fy - 2, 1, 2, dark);
      p.px(CELL_W - 5, fy - 2, 1, 2, dark);
      for (let x = 2; x < CELL_W - 2; x += 3) p.px(x, 11 + ((x / 3) % 2), 2, 1, '#2f5a48');
      break;
    }
    case 'power':
    case 'power-thermal':
    case 'power-crystal': {
      // 터빈(회전 날개) 또는 결정
      const cx = 9;
      const cy = fy - 7;
      p.px(cx - 6, cy - 6, 13, 13, OUTLINE);
      p.px(cx - 5, cy - 5, 11, 11, '#2b2a22');
      const f = Math.floor(t * 8) % 2;
      if (f) {
        p.px(cx - 4, cy, 9, 1, a);
        p.px(cx, cy - 4, 1, 9, a);
      } else {
        for (let i = -3; i <= 3; i++) {
          p.px(cx + i, cy + i, 1, 1, a);
          p.px(cx + i, cy - i, 1, 1, a);
        }
      }
      p.px(cx - 1, cy - 1, 3, 3, '#ffffff');
      if (id === 'power-crystal') {
        p.px(20, fy - 10, 4, 10, OUTLINE);
        p.px(21, fy - 9, 2, 9, a);
        p.px(21, fy - 9, 1, 3, '#f0dcff');
      } else {
        // 배전반 표시등
        for (let i = 0; i < 3; i++) p.px(19 + i * 2, fy - 8, 1, 1, (Math.floor(t * 3) + i) % 3 ? a : '#3a3a22');
        p.px(18, fy - 6, 7, 6, '#24231a');
      }
      if (id === 'power-thermal') drawThermalCrack(p, t, true);
      break;
    }
    case 'officer-school': {
      // 깃발 + 책상 줄 + 칠판
      p.px(3, 4, 1, 12, '#8d9aa0');
      p.px(4, 4, 6, 4, a);
      p.px(4, 5, 6, 1, '#4f7a22');
      p.px(14, 4, 12, 6, '#1d2a1b');
      p.px(15, 5, 6, 1, '#a7b6bd');
      p.px(15, 7, 9, 1, '#a7b6bd');
      for (let i = 0; i < 3; i++) p.px(12 + i * 5, fy - 3, 4, 1, '#5a4630');
      break;
    }
    case 'foundry': {
      // 용광로 불빛
      p.px(4, fy - 11, 10, 11, OUTLINE);
      p.px(5, fy - 10, 8, 10, '#4a2a1f');
      const fl = Math.floor(t * 6) % 3;
      p.px(7, fy - 5, 4, 4, fl === 0 ? '#ffd166' : a);
      p.px(8, fy - 6 - fl, 2, 1, '#ffd166');
      p.px(18, fy - 4, 8, 1, '#6d5a3c');
      p.px(19, fy - 6, 3, 2, '#a7b6bd');
      break;
    }
    case 'containment': {
      // 수용 칸: 창살과 빛
      p.px(10, 3, 12, fy - 3, OUTLINE);
      p.px(11, 4, 10, fy - 5, '#0f2a27');
      const pulse = 0.4 + 0.3 * Math.sin(t * 2 + seed);
      p.g.globalAlpha = pulse;
      p.px(12, 5, 8, fy - 7, a);
      p.g.globalAlpha = 1;
      for (let i = 0; i < 4; i++) p.px(12 + i * 2.5, 4, 1, fy - 5, '#8d9aa0');
      break;
    }
    case 'psi-lab': {
      p.px(10, fy - 3, 10, 2, '#3a2a4d');
      p.px(13, fy - 10, 4, 4, a);
      p.g.globalAlpha = 0.35 + 0.25 * Math.sin(t * 2);
      p.px(11, fy - 12, 8, 8, a);
      p.g.globalAlpha = 1;
      break;
    }
    case 'signal-decoder': {
      // 해독 콘솔 + 파형
      p.px(3, 4, CELL_W - 6, 7, OUTLINE);
      p.px(4, 5, CELL_W - 8, 5, '#0b1530');
      for (let x = 0; x < CELL_W - 8; x++) {
        const y = 7 + Math.round(Math.sin(x * 0.7 + t * 4) * 1.5);
        p.px(4 + x, y, 1, 1, a);
      }
      p.px(5, fy - 3, CELL_W - 10, 1, '#2a3550');
      break;
    }
    case 'gate-chamber': {
      // 고리 관문
      const cx = CELL_W / 2;
      const cy = fy - 8;
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2;
        p.px(Math.round(cx + Math.cos(ang) * 7), Math.round(cy + Math.sin(ang) * 6), 1, 1, a);
      }
      p.g.globalAlpha = 0.3 + 0.2 * Math.sin(t * 3);
      p.px(cx - 4, cy - 4, 8, 8, '#ff9aa5');
      p.g.globalAlpha = 1;
      break;
    }
    case 'lift':
      break;
  }
}

/** 큰 머리 인원 (살짝 카툰). 방 안을 오간다 */
function drawCrew(p: Pen, pal: Palette, t: number, seed: number): void {
  const fy = CELL_H - 4;
  const count = 1 + (seed % 2);
  for (let i = 0; i < count; i++) {
    const ph = (hash(seed, i) % 628) / 100;
    const sp = 0.35 + (hash(seed, i, 3) % 30) / 100;
    const s = Math.sin(t * sp + ph);
    const x = Math.round(4 + (0.5 + 0.45 * s) * (CELL_W - 12));
    const walking = Math.abs(Math.cos(t * sp + ph)) > 0.15;
    const step = walking ? Math.floor(t * 6 + i) % 2 : 0;
    const skin = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69'][hash(seed, i, 5) % 4];
    const suit = i === 0 ? '#3d5a4a' : '#4a4f63';
    // 외곽선 덩어리
    p.px(x - 1, fy - 8, 5, 5, OUTLINE);
    p.px(x, fy - 7, 3, 3, skin); // 큰 머리
    p.px(x + (Math.cos(t * sp + ph) > 0 ? 2 : 0), fy - 6, 1, 1, OUTLINE); // 눈
    p.px(x, fy - 8, 3, 1, pal.accent === '#ffb547' ? '#ffd166' : '#2a3a33'); // 모자
    p.px(x, fy - 4, 3, 2, suit);
    p.px(x + (step ? 0 : 0), fy - 2, 1, 2, OUTLINE);
    p.px(x + 2, fy - 2 + (step ? -1 : 0), 1, step ? 1 : 2, OUTLINE);
  }
}

function drawLabel(p: Pen, text: string, color = '#e4ebe6', y = 2): void {
  const g = p.g;
  g.font = `bold 10px ${MONO}`;
  g.textBaseline = 'top';
  g.fillStyle = OUTLINE;
  g.fillText(text, p.ox + 2 * U + 1, p.oy + y * U + 1);
  g.fillStyle = color;
  g.fillText(text, p.ox + 2 * U, p.oy + y * U);
}

function drawProgress(p: Pen, frac: number, color: string): void {
  p.px(2, CELL_H - 2, CELL_W - 4, 1, '#000000aa');
  p.px(2, CELL_H - 2, Math.max(0, Math.round((CELL_W - 4) * frac)), 1, color);
}

/** 완공된 시설 방 */
function drawBuilt(p: Pen, id: FacilityId, t: number, seed: number, thermal: boolean): void {
  const pal = PALETTE[id];
  drawRoomShell(p, pal, true);
  if (thermal && id !== 'power-thermal') drawThermalCrack(p, t, true);
  drawProps(p, id, pal, t, seed);
  if (id !== 'power' && id !== 'power-thermal' && id !== 'power-crystal') drawCrew(p, pal, t, seed);
  drawLabel(p, facilityDef(id).short, pal.accent);
}

/** 굴착 중: 흙을 깎아 낸 부분 + 비계 + 드릴 불꽃 */
function drawDigging(p: Pen, st: CellStatus, t: number): void {
  drawRock(p, st, t);
  const cut = Math.max(4, Math.round(CELL_W * Math.max(0.15, st.progress)));
  const fromLeft = st.col > SHAFT_COL;
  const x0 = fromLeft ? 0 : CELL_W - cut;
  p.px(x0, 1, cut, CELL_H - 2, '#151b1f');
  p.px(x0, CELL_H - 4, cut, 3, '#0f1316');
  // 비계
  for (let x = x0 + 2; x < x0 + cut - 1; x += 6) {
    p.px(x, 3, 1, CELL_H - 6, '#8a6a3a');
    p.px(x, 8, Math.min(6, x0 + cut - x - 1), 1, '#8a6a3a');
  }
  // 드릴 끝 불꽃
  const ex = fromLeft ? x0 + cut - 1 : x0;
  if (Math.floor(t * 10) % 2) p.px(ex, 10 + (Math.floor(t * 7) % 5), 1, 1, '#ffd166');
  p.px(ex - (fromLeft ? 2 : -1), 12, 2, 2, '#ffb547');
  drawProgress(p, st.progress, '#ffb547');
  drawLabel(p, `굴착 ${st.job?.daysLeft ?? 0}일`, '#ffd166');
}

/** 대기 중인 굴착: 흙 위에 점선 표시 */
function drawDigWait(p: Pen, st: CellStatus, t: number): void {
  drawRock(p, st, t);
  dashedRect(p, '#ffb547');
  drawLabel(p, '굴착 대기', '#ffb547');
}

function dashedRect(p: Pen, color: string): void {
  for (let x = 1; x < CELL_W - 1; x += 3) {
    p.px(x, 1, 2, 1, color);
    p.px(x, CELL_H - 2, 2, 1, color);
  }
  for (let y = 1; y < CELL_H - 1; y += 3) {
    p.px(1, y, 1, 2, color);
    p.px(CELL_W - 2, y, 1, 2, color);
  }
}

/** 빈 굴착 칸: 어두운 굴, 콘크리트 틀 */
function drawEmpty(p: Pen, st: CellStatus, t: number): void {
  drawRoomShell(p, { wall: '#161d21', accent: '#3a4a52', floor: '#0f1417' }, false);
  for (let x = 3; x < CELL_W - 3; x += 7) p.px(x, 2, 1, CELL_H - 6, '#1f282d');
  p.px(CELL_W / 2 - 1, 2, 2, 1, '#4a5a62');
  if (st.thermal) drawThermalCrack(p, t, true);
  drawLabel(p, '빈 칸', '#7d8c90');
}

/** 건설 중: 골조 + 흐릿한 시설 + 남은 일수 */
function drawBuilding(p: Pen, st: CellStatus, t: number, seed: number): void {
  const id = st.facility!;
  const pal = PALETTE[id];
  drawRoomShell(p, { wall: '#1a2125', accent: pal.accent, floor: '#12181b' }, false);
  p.g.globalAlpha = 0.35;
  drawProps(p, id, pal, 0, seed);
  p.g.globalAlpha = 1;
  // 철골 가새
  for (let x = 2; x < CELL_W - 2; x += 9) {
    p.px(x, 2, 1, CELL_H - 5, '#c9a43c');
    for (let k = 0; k < 8 && x + k < CELL_W - 2; k++) p.px(x + k, 3 + k * 2, 1, 1, '#8a6a3a');
  }
  p.px(2, 2, CELL_W - 4, 1, '#c9a43c');
  if (st.phase === 'building') {
    // 용접 불꽃
    if (Math.floor(t * 8 + seed) % 3 === 0) p.px(6 + (seed % 16), 12, 1, 1, '#ffffff');
    drawProgress(p, st.progress, pal.accent);
    drawLabel(p, `${facilityDef(id).short} ${st.job?.daysLeft ?? 0}일`, pal.accent);
  } else {
    dashedRect(p, pal.accent);
    drawLabel(p, `${facilityDef(id).short} 대기`, pal.accent);
  }
  if (st.thermal) drawThermalCrack(p, t, true);
}

/** 승강 통로 칸: 수직 갱도와 레일 */
function drawLiftShaft(p: Pen, built: boolean): void {
  p.px(0, 0, CELL_W, CELL_H, OUTLINE);
  p.px(1, 0, CELL_W - 2, CELL_H, built ? '#1a2329' : '#151b1f');
  p.px(9, 0, 1, CELL_H, '#6d7c84');
  p.px(CELL_W - 10, 0, 1, CELL_H, '#6d7c84');
  for (let y = 2; y < CELL_H; y += 4) p.px(3, y, 4, 1, '#3a4a52');
  if (built) {
    p.px(CELL_W - 7, 3, 3, 2, '#ffb547');
    p.px(CELL_W - 7, CELL_H - 6, 3, 2, '#3a4a52');
  }
}

// ─── 인접 연결과 꼬리표 ───

function drawConnectors(g: CanvasRenderingContext2D, layout: BaseLayout, t: number): { x: number; y: number; text: string; color: string }[] {
  const tags: { x: number; y: number; text: string; color: string }[] = [];
  for (const pair of adjacencyPairList(layout)) {
    const a = cellRect(pair.a.floor, pair.a.col);
    const color = GROUP_COLOR[pair.group];
    const pulse = 0.55 + 0.35 * Math.sin(t * 2.4 + pair.a.col + pair.a.floor);
    g.fillStyle = OUTLINE;
    if (pair.a.floor === pair.b.floor) {
      const x = a.x + a.w;
      const y = a.y + a.h / 2 - 3 * U;
      g.fillRect(x - U, y - U, GAP * U + 2 * U, 8 * U);
      g.fillStyle = '#2a3439';
      g.fillRect(x - U, y, GAP * U + 2 * U, 6 * U);
      g.globalAlpha = pulse;
      g.fillStyle = color;
      g.fillRect(x - U, y + 2 * U, GAP * U + 2 * U, 2 * U);
      g.globalAlpha = 1;
      tags.push({ x: x + (GAP * U) / 2, y: a.y + a.h - 8 * U, text: pairTag(pair.group), color });
    } else {
      const x = a.x + a.w / 2 - 4 * U;
      const y = a.y + a.h;
      g.fillRect(x - U, y - U, 10 * U, GAP * U + 2 * U);
      g.fillStyle = '#2a3439';
      g.fillRect(x, y - U, 8 * U, GAP * U + 2 * U);
      g.globalAlpha = pulse;
      g.fillStyle = color;
      g.fillRect(x + 3 * U, y - U, 2 * U, GAP * U + 2 * U);
      g.globalAlpha = 1;
      tags.push({ x: x + 18 * U, y: y + (GAP * U) / 2, text: pairTag(pair.group), color });
    }
  }
  return tags;
}

function drawTags(g: CanvasRenderingContext2D, tags: { x: number; y: number; text: string; color: string }[]): void {
  g.font = `bold 9px ${MONO}`;
  g.textBaseline = 'middle';
  for (const tag of tags) {
    const w = Math.ceil(g.measureText(tag.text).width) + 8;
    const x = Math.round(tag.x - w / 2);
    const y = Math.round(tag.y);
    g.fillStyle = OUTLINE;
    g.fillRect(x - 1, y - 7, w + 2, 14);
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
  g.fillStyle = '#ffb547';
  const L = 6 * U;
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

/** 승강기 차량: 완공된 통로 사이를 오르내린다 */
function drawElevator(p: Pen, layout: BaseLayout, t: number): void {
  let deepest = 0;
  while (deepest < GRID_FLOORS && layout.cells[deepest * GRID_COLS + SHAFT_COL].facility === 'lift') deepest++;
  const top = SKY_H + 2;
  const bottom = GRID_TOP + (deepest - 1) * (CELL_H + GAP) + CELL_H - 9;
  const x = LEFT + SHAFT_COL * (CELL_W + GAP);
  // 지상 ~ 1층 갱도 (고정 방 줄을 지난다)
  p.px(x, SKY_H - 2, CELL_W, GRID_TOP - SKY_H + 2, OUTLINE);
  p.px(x + 1, SKY_H - 2, CELL_W - 2, GRID_TOP - SKY_H + 2, '#1a2329');
  p.px(x + 9, SKY_H - 2, 1, GRID_TOP - SKY_H + 2, '#6d7c84');
  p.px(x + CELL_W - 10, SKY_H - 2, 1, GRID_TOP - SKY_H + 2, '#6d7c84');
  const span = Math.max(1, bottom - top);
  const k = (Math.sin(t * 0.5) + 1) / 2;
  const y = Math.round(top + k * span);
  p.px(x + 10, y - 1, CELL_W - 20, 9, OUTLINE);
  p.px(x + 11, y, CELL_W - 22, 7, '#55666e');
  p.px(x + 12, y + 1, CELL_W - 24, 3, '#ffd166');
  p.px(x + 14, y + 2, 2, 2, '#f1c27d');
}

// ─── 전체 ───

/** 지층 + 칸 + 승강기 + 인접 연결. 인접 꼬리표 목록을 돌려준다(맨 위에 그리도록) */
function drawUnderground(g: CanvasRenderingContext2D, root: Pen, layout: BaseLayout, t: number): { x: number; y: number; text: string; color: string }[] {
  drawSoilBackground(root);
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const st = cellStatus(layout, floor, col);
      const r = cellRect(floor, col);
      const p = root.at(r.x, r.y);
      const seed = hash(floor, col, 11);
      if (st.shaft && (st.phase === 'built' || st.phase === 'empty' || st.phase === 'buildWait' || st.phase === 'building')) {
        drawLiftShaft(p, st.phase === 'built');
        if (st.phase !== 'built') {
          if (st.phase === 'building' || st.phase === 'buildWait') {
            drawProgress(p, st.progress, '#ffb547');
            drawLabel(p, st.phase === 'building' ? `승강 ${st.job?.daysLeft ?? 0}일` : '승강 대기', '#ffb547');
          } else drawLabel(p, '통로 칸', '#7d8c90');
        }
        continue;
      }
      switch (st.phase) {
        case 'rock':
          drawRock(p, st, t);
          break;
        case 'digWait':
          drawDigWait(p, st, t);
          break;
        case 'digging':
          drawDigging(p, st, t);
          break;
        case 'empty':
          drawEmpty(p, st, t);
          break;
        case 'buildWait':
        case 'building':
          drawBuilding(p, st, t, seed);
          break;
        case 'built':
          drawBuilt(p, st.facility!, t, seed, st.thermal);
          break;
      }
    }
  }
  drawElevator(root, layout, t);
  return drawConnectors(g, layout, t);
}

/** 지휘실 위젯용 그림의 위쪽 경계(캔버스 픽셀)와 높이: 지하 격자만 그린다 */
export const HUB_TOP = (GRID_TOP - GAP) * U;
export const HUB_H = CANVAS_H - HUB_TOP;

/** 지휘실 위젯용: 지상·고정 방 없이 지하 격자만 (0, 0)부터 CANVAS_W × HUB_H 로 그린다 */
export function drawBaseGrid(g: CanvasRenderingContext2D, layout: BaseLayout, t: number): void {
  g.imageSmoothingEnabled = false;
  g.save();
  g.clearRect(0, 0, CANVAS_W, HUB_H);
  g.translate(0, -HUB_TOP);
  const tags = drawUnderground(g, new Pen(g), layout, t);
  drawTags(g, tags);
  g.restore();
}

export function drawBaseCrossSection(g: CanvasRenderingContext2D, vm: BaseBuildViewModel, ui: BaseBuildUiState, t: number): void {
  const layout = vm.layout;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const root = new Pen(g);
  drawSky(root, t);
  drawGroundRooms(root, t);
  const tags = drawUnderground(g, root, layout, t);
  // 미리보기: 선택한 칸에 반투명 시설
  if (ui.selected && ui.preview) {
    const r = cellRect(ui.selected.floor, ui.selected.col);
    g.globalAlpha = 0.6;
    drawBuilt(root.at(r.x, r.y), ui.preview, t, hash(ui.selected.floor, ui.selected.col, 11), false);
    g.globalAlpha = 1;
    drawLabel(root.at(r.x, r.y), '미리보기', '#ffffff', CELL_H - 7);
  }
  drawTags(g, tags);
  if (ui.selected) drawSelection(g, ui.selected.floor, ui.selected.col, t);
}
